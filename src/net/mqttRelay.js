// Zero-dependency MQTT 3.1.1 over WSS relay fallback for reliable cross-network multiplayer.
// Uses native WebSocket, Uint8Array, TextEncoder, and TextDecoder so no npm packages are needed.

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const DEFAULT_RELAY_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://mqtt.eclipseprojects.io:443/mqtt',
  'wss://test.mosquitto.org:8081/mqtt'
];

const MAX_PACKET_SIZE = 256 * 1024;

export function encodeRemainingLength(length) {
  const bytes = [];
  let x = length;
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encodedByte |= 128;
    bytes.push(encodedByte);
  } while (x > 0);
  return bytes;
}

export function decodeRemainingLength(buf, offset = 1) {
  let multiplier = 1;
  let value = 0;
  let idx = offset;
  let encodedByte;
  do {
    if (idx >= buf.length) return null; // need more bytes
    encodedByte = buf[idx++];
    value += (encodedByte & 127) * multiplier;
    if (multiplier > 128 * 128 * 128) {
      throw new Error('Malformed MQTT remaining length');
    }
    multiplier *= 128;
  } while ((encodedByte & 128) !== 0);
  return { length: value, nextOffset: idx };
}

function encodeUtf8String(str) {
  const data = textEncoder.encode(String(str ?? ''));
  const out = new Uint8Array(2 + data.length);
  out[0] = (data.length >> 8) & 0xff;
  out[1] = data.length & 0xff;
  out.set(data, 2);
  return out;
}

function concatBytes(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function makePacket(headerByte, variableAndPayload) {
  const rem = encodeRemainingLength(variableAndPayload.length);
  const out = new Uint8Array(1 + rem.length + variableAndPayload.length);
  out[0] = headerByte;
  out.set(rem, 1);
  out.set(variableAndPayload, 1 + rem.length);
  return out;
}

export function encodeConnect(clientId, keepAliveSec = 25) {
  const protocolName = encodeUtf8String('MQTT');
  const protocolLevel = new Uint8Array([4]); // MQTT 3.1.1
  const connectFlags = new Uint8Array([0x02]); // Clean Session
  const keepAlive = new Uint8Array([(keepAliveSec >> 8) & 0xff, keepAliveSec & 0xff]);
  const cid = encodeUtf8String(clientId);
  return makePacket(0x10, concatBytes([protocolName, protocolLevel, connectFlags, keepAlive, cid]));
}

export function encodeSubscribe(packetId, topic) {
  const pid = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const topicBytes = encodeUtf8String(topic);
  const qos = new Uint8Array([0x00]); // QoS 0
  return makePacket(0x82, concatBytes([pid, topicBytes, qos]));
}

export function encodePublish(topic, payloadStr) {
  const topicBytes = encodeUtf8String(topic);
  const payloadBytes = textEncoder.encode(String(payloadStr ?? ''));
  return makePacket(0x30, concatBytes([topicBytes, payloadBytes]));
}

export function encodePingReq() {
  return new Uint8Array([0xc0, 0x00]);
}

export function encodeDisconnect() {
  return new Uint8Array([0xe0, 0x00]);
}

export class MqttPacketParser {
  constructor() {
    this.buffer = new Uint8Array(0);
  }

  push(chunk) {
    if (!chunk || chunk.length === 0) return [];
    const incoming = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
    if (this.buffer.length === 0) {
      this.buffer = incoming.slice();
    } else {
      const merged = new Uint8Array(this.buffer.length + incoming.length);
      merged.set(this.buffer, 0);
      merged.set(incoming, this.buffer.length);
      this.buffer = merged;
    }

    const packets = [];
    let offset = 0;

    while (offset < this.buffer.length) {
      const header = this.buffer[offset];
      const type = (header >> 4) & 0x0f;
      const flags = header & 0x0f;
      let rem;
      try {
        rem = decodeRemainingLength(this.buffer, offset + 1);
      } catch {
        // Reset buffer on malformed stream
        this.buffer = new Uint8Array(0);
        break;
      }
      if (!rem) break; // incomplete header
      if (rem.length > MAX_PACKET_SIZE) {
        this.buffer = new Uint8Array(0);
        break;
      }
      const totalLen = rem.nextOffset - offset + rem.length;
      if (offset + totalLen > this.buffer.length) break; // wait for rest of packet

      const bodyStart = rem.nextOffset;
      const bodyEnd = bodyStart + rem.length;
      const body = this.buffer.subarray(bodyStart, bodyEnd);

      if (type === 2 && body.length >= 2) {
        // CONNACK
        packets.push({ type: 2, sessionPresent: (body[0] & 1) === 1, returnCode: body[1] });
      } else if (type === 3 && body.length >= 2) {
        // PUBLISH
        const topicLen = (body[0] << 8) | body[1];
        const topicStart = 2;
        const topicEnd = topicStart + topicLen;
        if (topicEnd <= body.length) {
          const topic = textDecoder.decode(body.subarray(topicStart, topicEnd));
          const qos = (flags >> 1) & 0x03;
          let payloadStart = topicEnd;
          if (qos > 0) payloadStart += 2; // skip packet identifier if QoS > 0
          const payload = payloadStart <= body.length
            ? textDecoder.decode(body.subarray(payloadStart, body.length))
            : '';
          packets.push({ type: 3, topic, payload });
        }
      } else if (type === 9) {
        // SUBACK
        packets.push({ type: 9 });
      } else if (type === 13) {
        // PINGRESP
        packets.push({ type: 13 });
      } else {
        packets.push({ type });
      }

      offset += totalLen;
    }

    if (offset > 0) {
      this.buffer = this.buffer.slice(offset);
    }
    return packets;
  }
}

export class MqttRelayChannel {
  constructor({
    role,
    code,
    playerId,
    brokers = DEFAULT_RELAY_BROKERS,
    onOpen = () => {},
    onMessage = () => {},
    onClose = () => {}
  }) {
    this.role = role; // 'host' | 'guest'
    this.code = code;
    this.playerId = playerId;
    this.brokers = brokers;
    this.onOpen = onOpen;
    this.onMessage = onMessage;
    this.onClose = onClose;

    this.destroyed = false;
    this.hostTopic = `scikrillion/v2/${this.code}/h`;
    this.guestTopic = `scikrillion/v2/${this.code}/g`;
    this.subTopic = this.role === 'host' ? this.hostTopic : this.guestTopic;
    this.pubTopic = this.role === 'host' ? this.guestTopic : this.hostTopic;

    this.slots = this.brokers.map((url, idx) => ({
      idx,
      url,
      ws: null,
      parser: new MqttPacketParser(),
      ready: false,
      retryMs: 3000,
      retryTimer: null,
      pingTimer: null,
      packetSeq: 1
    }));

    this.peerBrokerMap = new Map(); // host side: peerId -> brokerIndex
    this.activeBrokerIdx = null;    // guest side: locked brokerIndex once host replies
    this.probing = false;
    this.probeTimer = null;
    this.hbTimer = null;
    this.notifiedOpen = false;
  }

  start() {
    if (this.destroyed) return;
    for (const slot of this.slots) {
      if (this.role === 'guest' && this.activeBrokerIdx !== null && slot.idx !== this.activeBrokerIdx) {
        continue;
      }
      this._connectSlot(slot);
    }
  }

  reconnectAll() {
    if (this.destroyed) return;
    for (const slot of this.slots) {
      if (this.role === 'guest' && this.activeBrokerIdx !== null && slot.idx !== this.activeBrokerIdx) {
        continue;
      }
      if (!slot.ws || slot.ws.readyState === WebSocket.CLOSED || slot.ws.readyState === WebSocket.CLOSING) {
        if (slot.retryTimer) {
          clearTimeout(slot.retryTimer);
          slot.retryTimer = null;
        }
        slot.retryMs = 3000;
        this._connectSlot(slot);
      }
    }
  }

  hasReadyBroker() {
    return this.slots.some(s => s.ready && s.ws && s.ws.readyState === WebSocket.OPEN);
  }

  _connectSlot(slot) {
    if (this.destroyed) return;
    this._closeSlotSocket(slot);
    slot.parser = new MqttPacketParser();
    slot.ready = false;

    if (typeof WebSocket === 'undefined') return;

    let ws;
    try {
      ws = new WebSocket(slot.url, 'mqtt');
      ws.binaryType = 'arraybuffer';
    } catch {
      this._scheduleRetry(slot);
      return;
    }
    slot.ws = ws;

    const cidPrefix = this.role === 'host' ? 'skh' : 'skg';
    const rand = Math.random().toString(36).slice(2, 8);
    const clientId = `${cidPrefix}_${this.code}_${rand}`.slice(0, 23);

    ws.onopen = () => {
      if (this.destroyed || slot.ws !== ws) return;
      try {
        ws.send(encodeConnect(clientId, 25));
      } catch {
        this._closeSlotSocket(slot);
        this._scheduleRetry(slot);
      }
    };

    ws.onmessage = (ev) => {
      if (this.destroyed || slot.ws !== ws) return;
      let bytes;
      if (ev.data instanceof ArrayBuffer) {
        bytes = new Uint8Array(ev.data);
      } else if (ev.data instanceof Uint8Array) {
        bytes = ev.data;
      } else {
        return;
      }
      const packets = slot.parser.push(bytes);
      for (const pkt of packets) {
        if (pkt.type === 2) {
          // CONNACK
          if (pkt.returnCode === 0) {
            slot.retryMs = 3000;
            try {
              const pid = slot.packetSeq++;
              if (slot.packetSeq > 65000) slot.packetSeq = 1;
              ws.send(encodeSubscribe(pid, this.subTopic));
            } catch {
              this._closeSlotSocket(slot);
              this._scheduleRetry(slot);
            }
          } else {
            this._closeSlotSocket(slot);
            this._scheduleRetry(slot);
          }
        } else if (pkt.type === 9) {
          // SUBACK — ready for pub/sub traffic
          slot.ready = true;
          this._startKeepAlive(slot);
          if (this.role === 'host') {
            if (!this.notifiedOpen) {
              this.notifiedOpen = true;
              this.onOpen(slot.url);
            }
          } else if (this.probing && this.activeBrokerIdx === null) {
            this._sendRawToSlot(slot, { __sys: 'relay_ping', from: this.playerId });
          }
        } else if (pkt.type === 3 && pkt.payload) {
          this._handlePublish(slot, pkt.payload);
        }
      }
    };

    ws.onerror = () => {
      // Fail silently — WebRTC or sibling brokers handle fallback without console noise
    };

    ws.onclose = () => {
      if (slot.ws === ws) {
        slot.ws = null;
        slot.ready = false;
        this._stopKeepAlive(slot);
      }
      if (this.destroyed) return;
      if (this.role === 'guest' && this.activeBrokerIdx === slot.idx) {
        this._scheduleRetry(slot);
        if (!this.hasReadyBroker()) this.onClose(slot.url);
      } else if (this.role === 'host' || this.activeBrokerIdx === null) {
        this._scheduleRetry(slot);
      }
    };
  }

  _handlePublish(slot, payloadStr) {
    let env;
    try {
      env = JSON.parse(payloadStr);
    } catch {
      return;
    }
    if (!env || typeof env !== 'object') return;

    if (this.role === 'host') {
      const from = env.from;
      if (!from || typeof from !== 'string') return;
      this.peerBrokerMap.set(from, slot.idx);
      if (env.__sys === 'relay_ping') {
        this._sendRawToSlot(slot, { __sys: 'relay_pong', to: from, from: 'host' });
        return;
      }
      this.onMessage(env, from, slot.idx);
    } else {
      if (env.to && env.to !== this.playerId) return;
      if (env.__sys === 'relay_pong' && env.to === this.playerId) {
        if (this.activeBrokerIdx === null) {
          this.activeBrokerIdx = slot.idx;
          this.stopProbing();
          // Close unused sibling sockets cleanly
          for (const other of this.slots) {
            if (other.idx !== slot.idx) {
              if (other.retryTimer) {
                clearTimeout(other.retryTimer);
                other.retryTimer = null;
              }
              this._closeSlotSocket(other, true);
            }
          }
          this._startGuestHeartbeat();
          if (!this.notifiedOpen) {
            this.notifiedOpen = true;
            this.onOpen(slot.url);
          }
        }
        return;
      }
      if (this.activeBrokerIdx !== null && slot.idx !== this.activeBrokerIdx) return;
      this.onMessage(env, 'host', slot.idx);
    }
  }

  _startKeepAlive(slot) {
    this._stopKeepAlive(slot);
    slot.pingTimer = setInterval(() => {
      if (this.destroyed || !slot.ready || !slot.ws || slot.ws.readyState !== WebSocket.OPEN) return;
      try {
        slot.ws.send(encodePingReq());
      } catch {
        // close event handles reconnect
      }
    }, 20000);
  }

  _stopKeepAlive(slot) {
    if (slot.pingTimer) {
      clearInterval(slot.pingTimer);
      slot.pingTimer = null;
    }
  }

  _scheduleRetry(slot) {
    if (this.destroyed || slot.retryTimer) return;
    if (this.role === 'guest' && this.activeBrokerIdx !== null && slot.idx !== this.activeBrokerIdx) return;
    const wait = slot.retryMs;
    slot.retryMs = Math.min(12000, slot.retryMs * 2);
    slot.retryTimer = setTimeout(() => {
      slot.retryTimer = null;
      this._connectSlot(slot);
    }, wait);
  }

  _closeSlotSocket(slot, sendDisc = false) {
    this._stopKeepAlive(slot);
    const ws = slot.ws;
    slot.ws = null;
    slot.ready = false;
    if (!ws) return;
    if (sendDisc && ws.readyState === WebSocket.OPEN) {
      try { ws.send(encodeDisconnect()); } catch { /* ignore */ }
    }
    try { ws.close(); } catch { /* ignore */ }
  }

  _sendRawToSlot(slot, envelope) {
    if (this.destroyed || !slot || !slot.ready || !slot.ws || slot.ws.readyState !== WebSocket.OPEN) return false;
    try {
      const json = JSON.stringify(envelope);
      slot.ws.send(encodePublish(this.pubTopic, json));
      return true;
    } catch {
      return false;
    }
  }

  probeHost() {
    if (this.destroyed || this.role !== 'guest' || this.activeBrokerIdx !== null) return;
    if (this.probing) return;
    this.probing = true;
    const sendProbe = () => {
      if (this.destroyed || !this.probing || this.activeBrokerIdx !== null) return;
      for (const slot of this.slots) {
        if (slot.ready) {
          this._sendRawToSlot(slot, { __sys: 'relay_ping', from: this.playerId });
        }
      }
    };
    sendProbe();
    this.probeTimer = setInterval(sendProbe, 2000);
  }

  stopProbing() {
    this.probing = false;
    if (this.probeTimer) {
      clearInterval(this.probeTimer);
      this.probeTimer = null;
    }
  }

  _startGuestHeartbeat() {
    if (this.hbTimer) clearInterval(this.hbTimer);
    this.hbTimer = setInterval(() => {
      if (this.destroyed || this.activeBrokerIdx === null) return;
      this._sendRawToSlot(this.slots[this.activeBrokerIdx], { __sys: 'relay_hb', from: this.playerId });
    }, 7000);
  }

  sendToHost(payload) {
    if (this.destroyed || this.role !== 'guest' || this.activeBrokerIdx === null) return false;
    return this._sendRawToSlot(this.slots[this.activeBrokerIdx], { from: this.playerId, payload });
  }

  sendToPeer(peerId, payload) {
    if (this.destroyed || this.role !== 'host') return false;
    const idx = this.peerBrokerMap.get(peerId);
    if (idx === undefined) return false;
    return this._sendRawToSlot(this.slots[idx], { to: peerId, from: 'host', payload });
  }

  sendSystemToHost(sysTag) {
    if (this.destroyed || this.role !== 'guest' || this.activeBrokerIdx === null) return false;
    return this._sendRawToSlot(this.slots[this.activeBrokerIdx], { __sys: sysTag, from: this.playerId });
  }

  broadcast(payload, targetPeerIds = null) {
    if (this.destroyed || this.role !== 'host') return;
    const brokerIndices = new Set();
    if (targetPeerIds) {
      for (const pid of targetPeerIds) {
        const idx = this.peerBrokerMap.get(pid);
        if (idx !== undefined) brokerIndices.add(idx);
      }
    } else {
      for (const idx of this.peerBrokerMap.values()) brokerIndices.add(idx);
    }
    for (const idx of brokerIndices) {
      this._sendRawToSlot(this.slots[idx], { to: null, from: 'host', payload });
    }
  }

  rebindPeer(oldId, newId) {
    if (!oldId || !newId || oldId === newId) return;
    if (this.peerBrokerMap.has(oldId)) {
      const idx = this.peerBrokerMap.get(oldId);
      this.peerBrokerMap.delete(oldId);
      this.peerBrokerMap.set(newId, idx);
    }
  }

  removePeer(peerId) {
    this.peerBrokerMap.delete(peerId);
  }

  destroy() {
    if (this.destroyed) return;
    if (this.role === 'guest' && this.activeBrokerIdx !== null) {
      this._sendRawToSlot(this.slots[this.activeBrokerIdx], { __sys: 'relay_leave', from: this.playerId });
    }
    this.destroyed = true;
    this.stopProbing();
    if (this.hbTimer) {
      clearInterval(this.hbTimer);
      this.hbTimer = null;
    }
    for (const slot of this.slots) {
      if (slot.retryTimer) {
        clearTimeout(slot.retryTimer);
        slot.retryTimer = null;
      }
      this._closeSlotSocket(slot, true);
    }
    this.peerBrokerMap.clear();
  }
}
