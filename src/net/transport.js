import Peer from 'peerjs';

// Krillion 4-letter room alphabet (drops I and O to avoid confusion with 1 and 0)
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const PEER_PREFIX = 'minekrillion-v1-';
const DIR_CHANNEL_NAME = 'minekrillion-directory';
const ROOM_CHANNEL_PREFIX = 'minekrillion-room-';

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

export function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export function sanitizeRoomCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 4);
}

function makeClientId() {
  return 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function readPeerConfig() {
  try {
    const raw = localStorage.getItem('minekrillion_settings');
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
// 1. PeerJS WebRTC DataChannels for cross-device internet multiplayer (GitHub Pages friendly)
// 2. BroadcastChannel twin layer for instant same-browser multi-tab sync & local room directory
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
    this.conns = new Map(); // peerId -> DataConnection (host side)
    this.hostConn = null;   // DataConnection (guest side)
    this.bcPeers = new Set(); // same-tab peerIds via BroadcastChannel
    this.bc = null;
    this.dirBc = null;
    this.dirTimer = null;
    this.mode = 'connecting'; // 'online' | 'local' | 'offline' | 'connecting'
    this.usedLocalHost = false;
    this.metaSummary = null;
  }

  emitStatus(state, detail = '') {
    this.mode = state;
    this.onStatus({ state, detail, code: this.code });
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

  async startHost(maxRetries = 3) {
    this._openBroadcastChannel();
    if (typeof BroadcastChannel !== 'undefined') {
      this.dirBc = new BroadcastChannel(DIR_CHANNEL_NAME);
      this.dirBc.onmessage = (ev) => {
        if (ev.data?.type === 'query') this._announceDirectory();
      };
      this.dirTimer = setInterval(() => this._announceDirectory(), 2500);
    }

    this.emitStatus('connecting', 'Opening room...');
    this._initHostPeer(maxRetries);
  }

  _initHostPeer(retriesLeft) {
    if (this.destroyed) return;
    const customCfg = readPeerConfig();
    const peerOpts = {
      ...(customCfg || {}),
      config: { iceServers: DEFAULT_ICE_SERVERS },
      debug: 0
    };

    try {
      this.peer = new Peer(`${PEER_PREFIX}${this.code}`, peerOpts);
    } catch {
      this.emitStatus('local', 'Local tab room ready');
      return;
    }

    const fallbackTimer = setTimeout(() => {
      if (!this.destroyed && this.mode === 'connecting') {
        this.emitStatus('local', 'Room ready (local & retry pending)');
      }
    }, 3500);

    this.peer.on('open', () => {
      clearTimeout(fallbackTimer);
      if (this.destroyed) return;
      this.emitStatus('online', 'Room live');
    });

    this.peer.on('connection', (conn) => {
      if (this.destroyed) {
        conn.close();
        return;
      }
      const remoteId = conn.metadata?.playerId || conn.peer;
      conn.on('open', () => {
        this.conns.set(remoteId, conn);
        this.onPeerJoin(remoteId, 'webrtc');
      });
      conn.on('data', (data) => {
        this.onMessage(data, remoteId);
      });
      conn.on('close', () => {
        this.conns.delete(remoteId);
        this.onPeerLeave(remoteId);
      });
      conn.on('error', () => {
        this.conns.delete(remoteId);
        this.onPeerLeave(remoteId);
      });
    });

    this.peer.on('error', (err) => {
      clearTimeout(fallbackTimer);
      if (this.destroyed) return;
      if (err?.type === 'unavailable-id' && retriesLeft > 0) {
        this.peer.destroy();
        this.peer = null;
        this.code = generateRoomCode();
        this._openBroadcastChannel();
        this._initHostPeer(retriesLeft - 1);
        return;
      }
      // Graceful fallback to local BroadcastChannel so room stays usable even offline
      this.emitStatus('local', 'Local tab mode');
    });

    this.peer.on('disconnected', () => {
      if (!this.destroyed && this.peer && !this.peer.destroyed) {
        try { this.peer.reconnect(); } catch { /* ignore */ }
      }
    });
  }

  async connectGuest() {
    this._openBroadcastChannel();
    this.emitStatus('connecting', `Joining ${this.code}...`);

    // 1. Probe same-origin BroadcastChannel first (fast 250ms local handshake)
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

    if (this.destroyed) return;

    if (foundLocal) {
      this.usedLocalHost = true;
      this.bc.postMessage({ __sys: 'bc_join', from: this.playerId });
      this.emitStatus('local', 'Connected to local tab');
      this.onPeerJoin('host', 'broadcast');
      return;
    }

    // 2. Connect over the internet via PeerJS WebRTC
    const customCfg = readPeerConfig();
    const peerOpts = {
      ...(customCfg || {}),
      config: { iceServers: DEFAULT_ICE_SERVERS },
      debug: 0
    };

    try {
      this.peer = new Peer(undefined, peerOpts);
    } catch {
      this.emitStatus('offline', 'Connection unavailable');
      return;
    }

    const connectTimeout = setTimeout(() => {
      if (!this.destroyed && !this.hostConn?.open) {
        this.emitStatus('offline', `Room ${this.code} not found`);
      }
    }, 9000);

    this.peer.on('open', () => {
      if (this.destroyed) return;
      const conn = this.peer.connect(`${PEER_PREFIX}${this.code}`, {
        reliable: true,
        metadata: { playerId: this.playerId }
      });
      this.hostConn = conn;
      conn.on('open', () => {
        clearTimeout(connectTimeout);
        this.emitStatus('online', 'Connected');
        this.onPeerJoin('host', 'webrtc');
      });
      conn.on('data', (data) => {
        this.onMessage(data, 'host');
      });
      conn.on('close', () => {
        if (!this.destroyed) {
          this.emitStatus('offline', 'Host closed the room');
          this.onPeerLeave('host');
        }
      });
      conn.on('error', () => {
        clearTimeout(connectTimeout);
        if (!this.destroyed) {
          this.emitStatus('offline', `Could not reach ${this.code}`);
        }
      });
    });

    this.peer.on('error', (err) => {
      clearTimeout(connectTimeout);
      if (this.destroyed) return;
      const msg = err?.type === 'peer-unavailable'
        ? `Room ${this.code} not found`
        : 'Connection failed — check network or code';
      this.emitStatus('offline', msg);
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
          this.onPeerLeave(data.from);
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
    if (this.usedLocalHost && this.bc) {
      this.bc.postMessage({ __sys: 'to_host', from: this.playerId, payload });
    } else if (this.hostConn && this.hostConn.open) {
      this.hostConn.send(payload);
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
      conn.send(payload);
    }
  }

  broadcast(payload) {
    if (this.destroyed) return;
    if (this.role === 'host') {
      if (this.bc && this.bcPeers.size > 0) {
        this.bc.postMessage({ __sys: 'to_guest', to: null, payload });
      }
      for (const conn of this.conns.values()) {
        if (conn.open) {
          try { conn.send(payload); } catch { /* ignore closed */ }
        }
      }
    } else {
      this.sendToHost(payload);
    }
  }

  destroy() {
    this.destroyed = true;
    if (this.dirTimer) clearInterval(this.dirTimer);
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
    try { this.hostConn?.close(); } catch { /* ignore */ }
    try { this.peer?.destroy(); } catch { /* ignore */ }
    this.peer = null;
  }
}
