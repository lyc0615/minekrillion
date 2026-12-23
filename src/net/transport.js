import Peer from 'peerjs';
import { MqttRelayChannel } from './mqttRelay.js';

// Krillion 4-letter room alphabet (drops I and O to avoid confusion with 1 and 0)
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const PEER_PREFIX = 'scikrillion-v1-';
const DIR_CHANNEL_NAME = 'scikrillion-directory';
const ROOM_CHANNEL_PREFIX = 'scikrillion-room-';

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:openrelay.metered.ca:80' },
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' }
];

export function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export function sanitizeRoomCode(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';
  const urlMatch = str.match(/[?&]room=([^&#\s]+)/i);
  const candidate = urlMatch ? decodeURIComponent(urlMatch[1]) : str;
  return candidate
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 4);
}

function makeClientId() {
  return 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function readPeerConfig() {
  try {
    const raw = localStorage.getItem('scikrillion_settings');
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (s.peerHost && s.peerHost.trim()) {
      const cfg = {
        host: s.peerHost.trim(),
        port: s.peerPort ? Number(s.peerPort) : 443,
        path: s.peerPath ? s.peerPath.trim() : '/',
        secure: s.peerSecure !== false
      };
      return cfg;
    }
  } catch {
    // ignore invalid settings
  }
  return null;
}

// Host-authoritative serverless transport combining:
// 1. BroadcastChannel twin layer for instant same-browser multi-tab sync & local room directory
// 2. PeerJS WebRTC DataChannels (JSON serialization + global STUN) for fast P2P internet play
// 3. Zero-dependency MQTT-over-WSS multi-broker relay fallback (incl. port 443) for strict NAT/firewalls
export class RoomTransport {
  constructor({ role, code = null, playerId = null, onStatus, onMessage, onPeerJoin, onPeerLeave }) {
    this.role = role; // 'host' | 'guest'
    this.code = sanitizeRoomCode(code) || generateRoomCode();
    this.playerId = playerId || makeClientId();
    this.onStatus = onStatus || (() => {});
    this.onMessage = onMessage || (() => {});
    this.onPeerJoin = onPeerJoin || (() => {});
    this.onPeerLeave = onPeerLeave || (() => {});

    this.destroyed = false;
    this.peer = null;
    this.peerReady = false;
    this.peerRetryMs = 3000;
    this.peerRetryTimer = null;
    this.hostRetriesLeft = 3;

    this.conns = new Map();      // peerId -> DataConnection (host side)
    this.bcPeers = new Set();    // same-tab peerIds via BroadcastChannel (host side)
    this.relayPeers = new Map(); // peerId -> lastSeenMs (host side)
    this.relaySweepTimer = null;

    this.hostConn = null;        // DataConnection (guest side)
    this.relay = null;           // MqttRelayChannel
    this.relayReady = false;

    this.activeGuestPath = null; // null | 'broadcast' | 'webrtc' | 'relay'
    this.guestAttempt = 0;
    this.guestFallbackTimer = null;
    this.guestTimeoutTimer = null;
    this.guestGen = 0;           // cancels stale async guest connection attempts

    this.bc = null;
    this.dirBc = null;
    this.dirTimer = null;
    this.mode = 'connecting'; // 'online' | 'local' | 'offline' | 'connecting'
    this.usedLocalHost = false;
    this.metaSummary = null;

    this._onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        this._handleNetworkWake();
      }
    };
    this._onOnline = () => this._handleNetworkWake();
    this._onPageHide = () => {
      if (!this.destroyed && this.role === 'guest' && this.activeGuestPath === 'relay' && this.relay) {
        this.relay.sendSystemToHost('relay_leave');
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibility);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this._onOnline);
      window.addEventListener('pagehide', this._onPageHide);
    }
  }

  _handleNetworkWake() {
    if (this.destroyed) return;
    if (this.role === 'host') {
      this.reconnectHost();
    } else if (this.activeGuestPath === 'relay' && this.relay) {
      this.relay.reconnectAll();
    } else if (this.mode === 'offline') {
      this.connectGuest();
    }
  }

  emitStatus(state, detail = '') {
    this.mode = state;
    this.onStatus({ state, detail, code: this.code });
  }

  rebindPeerId(oldId, newId) {
    if (!oldId || !newId || oldId === newId) return;
    if (this.conns.has(oldId)) {
      const c = this.conns.get(oldId);
      this.conns.delete(oldId);
      c.__activeId = newId;
      this.conns.set(newId, c);
    }
    if (this.bcPeers.has(oldId)) {
      this.bcPeers.delete(oldId);
      this.bcPeers.add(newId);
    }
    if (this.relayPeers.has(oldId)) {
      const ts = this.relayPeers.get(oldId);
      this.relayPeers.delete(oldId);
      this.relayPeers.set(newId, ts);
    }
    if (this.relay) {
      this.relay.rebindPeer(oldId, newId);
    }
  }

  _peerStillConnected(peerId) {
    const conn = this.conns.get(peerId);
    return !!(
      (conn && conn.open) ||
      this.bcPeers.has(peerId) ||
      this.relayPeers.has(peerId)
    );
  }

  // Listen for local-tab directory announcements (used by Lobby screen)
  static listenLocalDirectory(onUpdate) {
    if (typeof BroadcastChannel === 'undefined') return () => {};
    const bc = new BroadcastChannel(DIR_CHANNEL_NAME);
    const rooms = new Map();

    const prune = () => {
      const now = Date.now();
      let changed = false;
      for (const [code, info] of rooms) {
        if (now - info.ts > 6500) {
          rooms.delete(code);
          changed = true;
        }
      }
      if (changed) onUpdate([...rooms.values()]);
    };

    bc.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || !msg.code) return;
      if (msg.type === 'announce') {
        rooms.set(msg.code, { ...msg, ts: Date.now() });
        onUpdate([...rooms.values()]);
      } else if (msg.type === 'remove') {
        rooms.delete(msg.code);
        onUpdate([...rooms.values()]);
      }
    };

    bc.postMessage({ type: 'query' });
    const interval = setInterval(prune, 2500);

    return () => {
      clearInterval(interval);
      bc.close();
    };
  }

  setDirectoryMeta(summary) {
    this.metaSummary = summary;
    this._announceDirectory();
  }

  _announceDirectory() {
    if (this.role !== 'host' || !this.dirBc || !this.metaSummary) return;
    if (this.metaSummary.privacy === 'public') {
      this.dirBc.postMessage({
        type: 'announce',
        code: this.code,
        hostName: this.metaSummary.hostName,
        players: this.metaSummary.players,
        maxPlayers: this.metaSummary.maxPlayers,
        phase: this.metaSummary.phase,
        pack: this.metaSummary.pack,
        ts: Date.now()
      });
    } else {
      this.dirBc.postMessage({ type: 'remove', code: this.code });
    }
  }

  _updateHostOnlineStatus() {
    if (this.destroyed || this.role !== 'host') return;
    if (this.peerReady) {
      this.emitStatus('online', this.relayReady ? 'Room live · P2P + Relay' : 'Room live');
    } else if (this.relayReady) {
      this.emitStatus('online', 'Room live (relay ready)');
    }
  }

  async startHost(maxRetries = 3) {
    this.hostRetriesLeft = maxRetries;
    this._openBroadcastChannel();
    if (typeof BroadcastChannel !== 'undefined') {
      this.dirBc = new BroadcastChannel(DIR_CHANNEL_NAME);
      this.dirBc.onmessage = (ev) => {
        if (ev.data?.type === 'query') this._announceDirectory();
      };
      this.dirTimer = setInterval(() => this._announceDirectory(), 2500);
    }

    this.emitStatus('connecting', 'Opening room...');
    this._initHostPeer();
    this._initHostRelay();
  }

  reconnectHost() {
    if (this.destroyed || this.role !== 'host') return;
    if (this.relay) {
      this.relay.reconnectAll();
    } else {
      this._initHostRelay();
    }
    if (!this.peer || this.peer.destroyed) {
      this._initHostPeer();
    } else if (this.peer.disconnected) {
      try { this.peer.reconnect(); } catch { this._initHostPeer(); }
    }
  }

  _initHostRelay() {
    if (this.destroyed) return;
    if (this.relay) {
      this.relay.destroy();
      this.relay = null;
    }
    this.relayReady = false;
    this.relay = new MqttRelayChannel({
      role: 'host',
      code: this.code,
      playerId: this.playerId,
      onOpen: () => {
        if (this.destroyed) return;
        this.relayReady = true;
        this._updateHostOnlineStatus();
      },
      onMessage: (env, fromId) => {
        if (this.destroyed) return;
        if (env.__sys === 'relay_leave') {
          this.relayPeers.delete(fromId);
          this.relay?.removePeer(fromId);
          if (!this._peerStillConnected(fromId)) {
            this.onPeerLeave(fromId);
          }
          return;
        }
        const isNew = !this.relayPeers.has(fromId);
        this.relayPeers.set(fromId, Date.now());
        if (env.__sys === 'relay_hb') return;
        if (isNew) {
          this.onPeerJoin(fromId, 'relay');
        }
        if (env.payload !== undefined) {
          this.onMessage(env.payload, fromId);
        }
      },
      onClose: () => {
        if (this.destroyed) return;
        this.relayReady = this.relay?.hasReadyBroker() || false;
        if (!this.peerReady && !this.relayReady) {
          this.emitStatus('local', 'Reconnecting...');
        }
      }
    });
    this.relay.start();

    if (this.relaySweepTimer) clearInterval(this.relaySweepTimer);
    this.relaySweepTimer = setInterval(() => {
      if (this.destroyed) return;
      const now = Date.now();
      for (const [pid, ts] of [...this.relayPeers.entries()]) {
        if (now - ts > 24000) {
          this.relayPeers.delete(pid);
          this.relay?.removePeer(pid);
          if (!this._peerStillConnected(pid)) {
            this.onPeerLeave(pid);
          }
        }
      }
    }, 5000);
  }

  _initHostPeer() {
    if (this.destroyed) return;
    if (this.peerRetryTimer) {
      clearTimeout(this.peerRetryTimer);
      this.peerRetryTimer = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch { /* ignore */ }
      this.peer = null;
    }
    this.peerReady = false;

    const customCfg = readPeerConfig();
    const peerOpts = {
      ...(customCfg || {}),
      config: { iceServers: DEFAULT_ICE_SERVERS },
      debug: 0
    };

    try {
      this.peer = new Peer(`${PEER_PREFIX}${this.code}`, peerOpts);
    } catch {
      this._scheduleHostPeerRetry();
      if (!this.relayReady) this.emitStatus('local', 'Local tab room ready');
      return;
    }

    const fallbackTimer = setTimeout(() => {
      if (!this.destroyed && this.mode === 'connecting' && !this.relayReady) {
        this.emitStatus('local', 'Room ready (connecting online...)');
      }
    }, 3500);

    this.peer.on('open', () => {
      clearTimeout(fallbackTimer);
      if (this.destroyed) return;
      this.peerReady = true;
      this.peerRetryMs = 3000;
      this._updateHostOnlineStatus();
    });

    this.peer.on('connection', (conn) => {
      if (this.destroyed) {
        try { conn.close(); } catch { /* ignore */ }
        return;
      }
      const remoteId = conn.metadata?.playerId || conn.peer;
      conn.__activeId = remoteId;
      this.conns.set(remoteId, conn);

      conn.on('open', () => {
        if (this.destroyed) return;
        const id = conn.__activeId || remoteId;
        this.conns.set(id, conn);
        this.onPeerJoin(id, 'webrtc');
      });
      conn.on('data', (data) => {
        if (this.destroyed) return;
        const id = conn.__activeId || remoteId;
        if (this.conns.get(id) !== conn) {
          this.conns.set(id, conn);
        }
        this.onMessage(data, id);
      });
      const handleClose = () => {
        const id = conn.__activeId || remoteId;
        if (this.conns.get(id) === conn) {
          this.conns.delete(id);
          if (!this._peerStillConnected(id)) {
            this.onPeerLeave(id);
          }
        }
      };
      conn.on('close', handleClose);
      conn.on('error', handleClose);
    });

    this.peer.on('error', (err) => {
      clearTimeout(fallbackTimer);
      if (this.destroyed) return;
      if (err?.type === 'unavailable-id' && this.hostRetriesLeft > 0) {
        this.hostRetriesLeft -= 1;
        try { this.peer.destroy(); } catch { /* ignore */ }
        this.peer = null;
        this.code = generateRoomCode();
        this._openBroadcastChannel();
        this._initHostRelay();
        this._initHostPeer();
        return;
      }
      this.peerReady = false;
      this._scheduleHostPeerRetry();
      if (!this.relayReady) {
        this.emitStatus('local', 'Local tab mode (retrying online...)');
      }
    });

    this.peer.on('disconnected', () => {
      this.peerReady = false;
      if (!this.destroyed && this.peer && !this.peer.destroyed) {
        try { this.peer.reconnect(); } catch { this._scheduleHostPeerRetry(); }
      }
    });
  }

  _scheduleHostPeerRetry() {
    if (this.destroyed || this.peerRetryTimer) return;
    const wait = this.peerRetryMs;
    this.peerRetryMs = Math.min(12000, this.peerRetryMs * 2);
    this.peerRetryTimer = setTimeout(() => {
      this.peerRetryTimer = null;
      if (!this.destroyed && !this.peerReady) {
        this._initHostPeer();
      }
    }, wait);
  }

  _clearGuestHandles() {
    if (this.guestFallbackTimer) {
      clearTimeout(this.guestFallbackTimer);
      this.guestFallbackTimer = null;
    }
    if (this.guestTimeoutTimer) {
      clearTimeout(this.guestTimeoutTimer);
      this.guestTimeoutTimer = null;
    }
    if (this.hostConn) {
      try { this.hostConn.close(); } catch { /* ignore */ }
      this.hostConn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch { /* ignore */ }
      this.peer = null;
    }
    if (this.relay) {
      this.relay.destroy();
      this.relay = null;
    }
    this.relayReady = false;
    this.activeGuestPath = null;
    this.usedLocalHost = false;
  }

  async connectGuest(isRetry = false) {
    if (this.destroyed) return;
    const gen = ++this.guestGen;
    this._clearGuestHandles();
    this._openBroadcastChannel();

    this.guestAttempt = isRetry ? 2 : 1;
    this.emitStatus(
      'connecting',
      isRetry ? `Retrying connection to ${this.code}...` : `Joining ${this.code}...`
    );

    // 1. Probe same-origin BroadcastChannel first (fast 280ms local handshake)
    const foundLocal = await new Promise((resolve) => {
      if (!this.bc) return resolve(false);
      let resolved = false;
      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          resolve(false);
        }
      }, 280);

      const onProbeReply = (ev) => {
        const msg = ev.data;
        if (msg && msg.__sys === 'pong_host' && msg.to === this.playerId) {
          if (!resolved) {
            resolved = true;
            clearTimeout(timer);
            resolve(true);
          }
        }
      };
      this.bc.addEventListener('message', onProbeReply);
      this.bc.postMessage({ __sys: 'ping_host', from: this.playerId });
      setTimeout(() => this.bc?.removeEventListener('message', onProbeReply), 320);
    });

    if (this.destroyed || gen !== this.guestGen) return;

    if (foundLocal) {
      this.activeGuestPath = 'broadcast';
      this.usedLocalHost = true;
      this.bc.postMessage({ __sys: 'bc_join', from: this.playerId });
      this.emitStatus('local', 'Connected to local tab');
      this.onPeerJoin('host', 'broadcast');
      return;
    }

    // 2. Dual-path internet join: start PeerJS WebRTC AND warm up WSS Relay in parallel
    let webrtcFailed = false;
    const startRelayProbe = () => {
      if (this.destroyed || gen !== this.guestGen || this.activeGuestPath) return;
      this.relay?.probeHost();
    };

    const relay = new MqttRelayChannel({
      role: 'guest',
      code: this.code,
      playerId: this.playerId,
      onOpen: () => {
        if (this.destroyed || gen !== this.guestGen || this.activeGuestPath) return;
        this.activeGuestPath = 'relay';
        this.relayReady = true;
        if (this.guestFallbackTimer) { clearTimeout(this.guestFallbackTimer); this.guestFallbackTimer = null; }
        if (this.guestTimeoutTimer) { clearTimeout(this.guestTimeoutTimer); this.guestTimeoutTimer = null; }
        // Tear down WebRTC so messages never double-deliver
        if (this.hostConn) {
          try { this.hostConn.close(); } catch { /* ignore */ }
          this.hostConn = null;
        }
        if (this.peer) {
          try { this.peer.destroy(); } catch { /* ignore */ }
          this.peer = null;
        }
        this.emitStatus('online', 'Connected (relay)');
        this.onPeerJoin('host', 'relay');
      },
      onMessage: (env) => {
        if (this.destroyed || gen !== this.guestGen || this.activeGuestPath !== 'relay') return;
        if (env.payload !== undefined) {
          this.onMessage(env.payload, 'host');
        }
      },
      onClose: () => {
        if (this.destroyed || gen !== this.guestGen || this.activeGuestPath !== 'relay') return;
        this.emitStatus('offline', 'Relay disconnected — tap Retry');
      }
    });
    this.relay = relay;
    relay.start();

    // If WebRTC hasn't connected within 2.5s, actively probe WSS relay
    this.guestFallbackTimer = setTimeout(startRelayProbe, 2500);

    // If neither path connects after 10s, auto-retry once before reporting offline
    this.guestTimeoutTimer = setTimeout(() => {
      if (this.destroyed || gen !== this.guestGen || this.activeGuestPath) return;
      if (this.guestAttempt < 2) {
        this.connectGuest(true);
      } else {
        this._clearGuestHandles();
        this.emitStatus(
          'offline',
          `Room ${this.code} unreachable — make sure the host's tab is open, then tap Retry`
        );
      }
    }, 10000);

    const customCfg = readPeerConfig();
    const peerOpts = {
      ...(customCfg || {}),
      config: { iceServers: DEFAULT_ICE_SERVERS },
      debug: 0
    };

    try {
      this.peer = new Peer(undefined, peerOpts);
    } catch {
      webrtcFailed = true;
      startRelayProbe();
      return;
    }

    const onWebRtcFail = () => {
      if (this.destroyed || gen !== this.guestGen || this.activeGuestPath) return;
      if (webrtcFailed) return;
      webrtcFailed = true;
      if (this.hostConn) {
        try { this.hostConn.close(); } catch { /* ignore */ }
        this.hostConn = null;
      }
      startRelayProbe();
    };

    this.peer.on('open', () => {
      if (this.destroyed || gen !== this.guestGen || this.activeGuestPath || webrtcFailed) return;
      const conn = this.peer.connect(`${PEER_PREFIX}${this.code}`, {
        reliable: true,
        serialization: 'json',
        metadata: { playerId: this.playerId }
      });
      this.hostConn = conn;
      conn.on('open', () => {
        if (this.destroyed || gen !== this.guestGen || this.activeGuestPath) return;
        this.activeGuestPath = 'webrtc';
        if (this.guestFallbackTimer) { clearTimeout(this.guestFallbackTimer); this.guestFallbackTimer = null; }
        if (this.guestTimeoutTimer) { clearTimeout(this.guestTimeoutTimer); this.guestTimeoutTimer = null; }
        // Tear down relay so messages never double-deliver
        if (this.relay) {
          this.relay.destroy();
          this.relay = null;
        }
        this.emitStatus('online', 'Connected');
        this.onPeerJoin('host', 'webrtc');
      });
      conn.on('data', (data) => {
        if (this.destroyed || gen !== this.guestGen || this.activeGuestPath !== 'webrtc') return;
        this.onMessage(data, 'host');
      });
      conn.on('close', () => {
        if (this.destroyed || gen !== this.guestGen) return;
        if (this.activeGuestPath === 'webrtc') {
          this.emitStatus('offline', 'Host closed the room');
          this.onPeerLeave('host');
        } else {
          onWebRtcFail();
        }
      });
      conn.on('error', () => {
        if (this.destroyed || gen !== this.guestGen) return;
        if (this.activeGuestPath === 'webrtc') {
          this.emitStatus('offline', 'Disconnected from host — tap Retry');
          this.onPeerLeave('host');
        } else {
          onWebRtcFail();
        }
      });
    });

    this.peer.on('error', () => {
      onWebRtcFail();
    });
  }

  _openBroadcastChannel() {
    if (this.bc) {
      this.bc.close();
      this.bc = null;
    }
    if (typeof BroadcastChannel === 'undefined') return;
    this.bc = new BroadcastChannel(`${ROOM_CHANNEL_PREFIX}${this.code}`);
    this.bc.onmessage = (ev) => {
      if (this.destroyed) return;
      const data = ev.data;
      if (!data) return;

      if (this.role === 'host') {
        if (data.__sys === 'ping_host') {
          this.bc.postMessage({ __sys: 'pong_host', to: data.from });
          return;
        }
        if (data.__sys === 'bc_join') {
          this.bcPeers.add(data.from);
          this.onPeerJoin(data.from, 'broadcast');
          return;
        }
        if (data.__sys === 'bc_leave') {
          this.bcPeers.delete(data.from);
          if (!this._peerStillConnected(data.from)) {
            this.onPeerLeave(data.from);
          }
          return;
        }
        if (data.__sys === 'to_host') {
          this.onMessage(data.payload, data.from);
        }
      } else {
        if (data.__sys === 'to_guest' && (!data.to || data.to === this.playerId)) {
          this.onMessage(data.payload, 'host');
        } else if (data.__sys === 'host_left') {
          this.emitStatus('offline', 'Host closed the room');
          this.onPeerLeave('host');
        }
      }
    };
  }

  sendToHost(payload) {
    if (this.destroyed) return;
    if (this.activeGuestPath === 'broadcast' && this.bc) {
      this.bc.postMessage({ __sys: 'to_host', from: this.playerId, payload });
    } else if (this.activeGuestPath === 'webrtc' && this.hostConn && this.hostConn.open) {
      this.hostConn.send(payload);
    } else if (this.activeGuestPath === 'relay' && this.relay) {
      this.relay.sendToHost(payload);
    }
  }

  sendToPeer(peerId, payload) {
    if (this.destroyed) return;
    if (this.bcPeers.has(peerId) && this.bc) {
      this.bc.postMessage({ __sys: 'to_guest', to: peerId, payload });
      return;
    }
    const conn = this.conns.get(peerId);
    if (conn && conn.open) {
      try { conn.send(payload); } catch { /* fall through to relay if present */ }
      return;
    }
    if (this.relayPeers.has(peerId) && this.relay) {
      this.relay.sendToPeer(peerId, payload);
    }
  }

  broadcast(payload) {
    if (this.destroyed) return;
    if (this.role === 'host') {
      if (this.bc && this.bcPeers.size > 0) {
        this.bc.postMessage({ __sys: 'to_guest', to: null, payload });
      }
      const rtcDelivered = new Set();
      for (const [pid, conn] of this.conns.entries()) {
        if (conn.open) {
          try {
            conn.send(payload);
            rtcDelivered.add(pid);
          } catch { /* ignore closed */ }
        }
      }
      if (this.relay && this.relayPeers.size > 0) {
        const relayOnly = [];
        for (const pid of this.relayPeers.keys()) {
          if (!this.bcPeers.has(pid) && !rtcDelivered.has(pid)) {
            relayOnly.push(pid);
          }
        }
        if (relayOnly.length > 0) {
          this.relay.broadcast(payload, relayOnly);
        }
      }
    } else {
      this.sendToHost(payload);
    }
  }

  destroy() {
    if (this.destroyed) return;
    if (this.role === 'guest' && this.activeGuestPath === 'relay' && this.relay) {
      this.relay.sendSystemToHost('relay_leave');
    }
    this.destroyed = true;
    this.guestGen += 1;

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibility);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this._onOnline);
      window.removeEventListener('pagehide', this._onPageHide);
    }

    if (this.dirTimer) clearInterval(this.dirTimer);
    if (this.peerRetryTimer) clearTimeout(this.peerRetryTimer);
    if (this.relaySweepTimer) clearInterval(this.relaySweepTimer);
    if (this.guestFallbackTimer) clearTimeout(this.guestFallbackTimer);
    if (this.guestTimeoutTimer) clearTimeout(this.guestTimeoutTimer);

    if (this.role === 'host') {
      if (this.dirBc) {
        try { this.dirBc.postMessage({ type: 'remove', code: this.code }); } catch { /* ignore */ }
      }
      if (this.bc) {
        try { this.bc.postMessage({ __sys: 'host_left' }); } catch { /* ignore */ }
      }
    } else if (this.usedLocalHost && this.bc) {
      try { this.bc.postMessage({ __sys: 'bc_leave', from: this.playerId }); } catch { /* ignore */ }
    }

    this.dirBc?.close();
    this.bc?.close();
    for (const conn of this.conns.values()) {
      try { conn.close(); } catch { /* ignore */ }
    }
    this.conns.clear();
    this.bcPeers.clear();
    this.relayPeers.clear();
    try { this.hostConn?.close(); } catch { /* ignore */ }
    try { this.peer?.destroy(); } catch { /* ignore */ }
    this.peer = null;
    if (this.relay) {
      this.relay.destroy();
      this.relay = null;
    }
  }
}
