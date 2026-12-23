import { sanitizeRoomCode } from '../src/net/transport.js';
import {
  encodeConnect,
  encodeSubscribe,
  encodePublish,
  encodePingReq,
  encodeDisconnect,
  encodeRemainingLength,
  decodeRemainingLength,
  MqttPacketParser
} from '../src/net/mqttRelay.js';
import { PufferPartyEngine } from '../src/game/engine.js';

let errors = 0;

function fail(msg) {
  console.error('✗', msg);
  errors++;
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

console.log('Validating room code sanitization, MQTT WSS codec, and PufferPartyEngine join flows...');

// 1. sanitizeRoomCode tests (incl. full URLs and query strings)
const codeCases = [
  [' abcd ', 'ABCD'],
  ['https://lyc0615.github.io/minekrillion/?room=PHYS', 'PHYS'],
  ['?room=chem&foo=1', 'CHEM'],
  ['http://127.0.0.1:8080/index.html?x=1&room=biol#top', 'BIOL'],
  ['k1r2l3p4', 'KRLP'],
  ['', '']
];
for (const [inp, expected] of codeCases) {
  const got = sanitizeRoomCode(inp);
  assert(got === expected, `sanitizeRoomCode(${JSON.stringify(inp)}) expected "${expected}", got "${got}"`);
}

// 2. Remaining length encoding / decoding
for (const len of [0, 1, 127, 128, 300, 16383, 16384, 24000]) {
  const enc = new Uint8Array(encodeRemainingLength(len));
  const dec = decodeRemainingLength(enc, 0);
  assert(dec && dec.length === len && dec.nextOffset === enc.length,
    `Remaining length roundtrip failed for ${len}`);
}

// 3. MQTT packet codecs + fragmented / coalesced streaming parser
const connectPkt = encodeConnect('skh_ABCD_1234', 25);
assert(connectPkt[0] === 0x10, 'CONNECT packet header should be 0x10');
const subPkt = encodeSubscribe(7, 'scikrillion/v2/ABCD/h');
assert(subPkt[0] === 0x82, 'SUBSCRIBE packet header should be 0x82');
assert(encodePingReq()[0] === 0xc0 && encodePingReq()[1] === 0x00, 'PINGREQ bytes invalid');
assert(encodeDisconnect()[0] === 0xe0 && encodeDisconnect()[1] === 0x00, 'DISCONNECT bytes invalid');

const payloads = [
  JSON.stringify({ type: 'ping' }),
  JSON.stringify({ type: 'chat', text: '小明 joined! 🧪🔥 ' + 'a'.repeat(300) }),
  JSON.stringify({ type: 'state', blob: '科学测验'.repeat(4000) }) // >20KB UTF-8 payload
];

const topic = 'scikrillion/v2/TEST/g';
const encodedPubs = payloads.map(p => encodePublish(topic, p));

// Combine CONNACK + SUBACK + PINGRESP + all 3 PUBLISH frames into one stream
const connack = new Uint8Array([0x20, 0x02, 0x00, 0x00]);
const suback = new Uint8Array([0x90, 0x03, 0x00, 0x07, 0x00]);
const pingresp = new Uint8Array([0xd0, 0x00]);
const allParts = [connack, suback, pingresp, ...encodedPubs];
const totalBytes = allParts.reduce((s, a) => s + a.length, 0);
const stream = new Uint8Array(totalBytes);
let cursor = 0;
for (const part of allParts) {
  stream.set(part, cursor);
  cursor += part.length;
}

// Feed in irregular tiny chunks (including splitting multi-byte headers and UTF-8 chars)
const parser = new MqttPacketParser();
const decoded = [];
const chunkSizes = [1, 2, 1, 3, 7, 13, 5, 64, 511, 1024];
let pos = 0;
let ci = 0;
while (pos < stream.length) {
  const step = chunkSizes[ci % chunkSizes.length];
  ci++;
  decoded.push(...parser.push(stream.subarray(pos, pos + step)));
  pos += step;
}

assert(decoded.length === 6, `Expected 6 decoded packets, got ${decoded.length}`);
assert(decoded[0]?.type === 2 && decoded[0]?.returnCode === 0, 'Expected CONNACK ok');
assert(decoded[1]?.type === 9, 'Expected SUBACK');
assert(decoded[2]?.type === 13, 'Expected PINGRESP');
for (let i = 0; i < payloads.length; i++) {
  const pkt = decoded[3 + i];
  assert(pkt?.type === 3 && pkt.topic === topic && pkt.payload === payloads[i],
    `PUBLISH #${i} mismatch after fragmented parse (len ${pkt?.payload?.length} vs ${payloads[i].length})`);
}

// 4. Engine join race, reconnect dedup, room-full rejection, mid-game spectator, Unicode nickname
function makeMockHostTransport(code = 'TEST') {
  const sentToPeer = [];
  const broadcasts = [];
  const rebound = [];
  return {
    role: 'host',
    code,
    sentToPeer,
    broadcasts,
    rebound,
    setDirectoryMeta() {},
    rebindPeerId(oldId, newId) { rebound.push([oldId, newId]); },
    sendToPeer(pid, payload) { sentToPeer.push({ pid, payload }); },
    broadcast(payload) { broadcasts.push(payload); }
  };
}

const mockHostTx = makeMockHostTransport('LABS');
const engine = new PufferPartyEngine({
  transport: mockHostTx,
  localPlayer: { id: 'host_1', name: 'Alice', buddy: 'atom' },
  initialSettings: { maxPlayers: 2, pack: 'physics' },
  onState() {},
  onEvent() {}
});

// (a) Guest join arrives BEFORE onPeerJoin with a different transport peerId and Unicode name
engine.handleMessage({ type: 'join', player: { id: 'guest_u1', name: '小明', buddy: 'flask' } }, 'raw_peer_99');
assert(mockHostTx.rebound.some(([o, n]) => o === 'raw_peer_99' && n === 'guest_u1'),
  'Host must rebind rawPeerId to gp.id on join');
assert(engine.state.players.length === 2, 'Expected 2 players after guest join');
assert(engine.state.players[1].name === '小明', `Unicode name should be preserved, got "${engine.state.players[1].name}"`);
assert(mockHostTx.sentToPeer.some(m => m.pid === 'guest_u1' && m.payload?.type === 'state'),
  'Host must send direct state snapshot to newly joined guest');

// (b) Reconnecting guest with same id updates existing record without duplicating
engine.handleMessage({ type: 'join', player: { id: 'guest_u1', name: '小明Pro', buddy: 'dna' } }, 'raw_peer_100');
assert(engine.state.players.length === 2, 'Reconnect must not duplicate player');
assert(engine.state.players[1].name === '小明Pro' && engine.state.players[1].buddy === 'dna',
  'Reconnect must update name and buddy');

// (c) Room full sends join_rejected
engine.handleMessage({ type: 'join', player: { id: 'guest_extra', name: 'Bob', buddy: 'volt' } }, 'raw_peer_101');
assert(engine.state.players.length === 2, 'Full room must reject 3rd player');
assert(mockHostTx.sentToPeer.some(m => m.pid === 'guest_extra' && m.payload?.type === 'join_rejected'),
  'Full room must send join_rejected to guest');

// (d) Mid-game join joins as spectator with toast
const mockMidTx = makeMockHostTransport('MIDG');
const midEngine = new PufferPartyEngine({
  transport: mockMidTx,
  localPlayer: { id: 'host_2', name: 'Host', buddy: 'atom' },
  initialSettings: { maxPlayers: 4 },
  onState() {},
  onEvent() {}
});
midEngine.state.phase = 'playing';
midEngine.handleMessage({ type: 'join', player: { id: 'spec_1', name: 'Spec', buddy: 'scope' } }, 'raw_spec');
const specPlayer = midEngine.state.players.find(p => p.id === 'spec_1');
assert(specPlayer && specPlayer.eliminated === true && specPlayer.hearts === 0,
  'Mid-round joiner must be added as eliminated spectator');
assert(mockMidTx.sentToPeer.some(m => m.pid === 'spec_1' && m.payload?.type === 'event' && m.payload.event?.type === 'toast'),
  'Mid-round joiner must receive spectator toast');

engine.destroy();
midEngine.destroy();

// (e) Guest join_rejected clears retry state & updates hostStatus
let latestGuestState = null;
const guestTx = {
  role: 'guest',
  code: 'FULL',
  sent: [],
  sendToHost(p) { this.sent.push(p); }
};
const guestEngine = new PufferPartyEngine({
  transport: guestTx,
  localPlayer: { id: 'g_1', name: 'Guest', buddy: 'atom' },
  onState(s) { latestGuestState = s; },
  onEvent() {}
});
guestEngine.handlePeerJoin('host');
assert(guestTx.sent.length === 1 && guestTx.sent[0].type === 'join', 'Guest must send join immediately on connect');
assert(guestEngine.joinRetryTimer !== null, 'Guest must start join retry timer until state arrives');
guestEngine.handleMessage({ type: 'join_rejected', reason: 'Room is full!' }, 'host');
assert(guestEngine.joinRetryTimer === null, 'join_rejected must clear join retry timer');
assert(latestGuestState?.hostStatus?.state === 'offline' && latestGuestState?.hostStatus?.detail === 'Room is full!',
  'join_rejected must update hostStatus offline detail');
guestEngine.destroy();

if (errors > 0) {
  console.error(`\nTransport validation FAILED with ${errors} error(s).`);
  process.exit(1);
}

console.log('✓ sanitizeRoomCode, MQTT 3.1.1 WSS codec/parser, and PufferPartyEngine join flows all passed.');
