import { getPromptsByPack, PROMPT_MAP, TIER_META } from '../data/prompts.js';
import { matchAnswer, getRecapHighlights } from './matcher.js';
import { createBotPlayer, pickBotAnswer, getBotThinkDelayMs } from './bots.js';

export const FUSE_PRESETS = {
  classic: { label: '10–30s', min: 10, max: 30, floor: 8 },
  fast:    { label: '8–18s',  min: 8,  max: 18, floor: 6 },
  chill:   { label: '15–40s', min: 15, max: 40, floor: 10 }
};

export const MAX_HEARTS_CAP = 5;
const RATING_KEY = 'minekrillion_rating';

export function getBrowserRating() {
  const raw = Number(localStorage.getItem(RATING_KEY));
  return Number.isFinite(raw) && raw >= 400 ? Math.round(raw) : 1200;
}

export function updateBrowserRating(delta) {
  const next = Math.max(400, getBrowserRating() + delta);
  localStorage.setItem(RATING_KEY, String(next));
  return next;
}

// Host-authoritative Puffer Party engine.
// Manages lobby state, shared hidden random fuse with floor, extra-heart rarity meter,
// prompt shifts, pop recaps, elimination, victory, live typing previews, chat & bots.
export class PufferPartyEngine {
  constructor({ transport, localPlayer, initialSettings = {}, onState, onEvent }) {
    this.transport = transport;
    this.localPlayer = localPlayer;
    this.onState = onState || (() => {});
    this.onEvent = onEvent || (() => {});

    this.isHost = transport.role === 'host';
    this.tickTimer = null;
    this.botTimer = null;
    this.botTypeTimer = null;
    this.recapTimer = null;
    this.countdownTimer = null;
    this.promptDeck = [];
    this.currentPromptObj = null;
    this.usedIds = new Set();
    this.usedList = []; // [{ text, tier, byName }]
    this.passesThisPrompt = 0;

    this.fuseTotalMs = 20000;
    this.fuseRemainingMs = 20000;
    this.lastTickMs = 0;
    this.lastDangerSent = -1;
    this.lastTimerEmit = 0;

    this.state = {
      code: transport.code,
      phase: 'lobby', // 'lobby' | 'countdown' | 'playing' | 'recap' | 'victory'
      privacy: initialSettings.privacy || 'private', // 'private' | 'public'
      settings: {
        maxPlayers: initialSettings.maxPlayers || 6,
        startingHearts: initialSettings.startingHearts || 2,
        fuseMode: initialSettings.fuseMode || 'classic',
        pack: initialSettings.pack || 'all',
        fuzzyMode: initialSettings.fuzzyMode || 'lenient',
        showTimer: !!initialSettings.showTimer
      },
      players: [],
      turnPlayerId: null,
      roundNumber: 0,
      prompt: null, // { id, pack, prompt, totalAnswers }
      usedList: [],
      passes: 0,
      fuseDangerLevel: 0, // 0 calm, 1 half, 2 frantic
      fuseRemainingSec: null, // only populated when showTimer is true
      countdown: 0,
      lastAction: null, // { type: 'pass'|'reject'|'shift'|'pop'|'heart', playerId, name, text, tier, points, wasCorrected, reason }
      recap: null, // { poppedId, poppedName, krillion: [], deepcuts: [], prompt }
      winner: null, // player summary
      chat: [], // [{ id, sender, buddy, text, ts, system }]
      isBotMatch: !!initialSettings.isBotMatch,
      ratingDelta: null,
      hostStatus: { state: 'connecting', detail: '' }
    };

    if (this.isHost) {
      this.state.players = [this._makePlayerRecord({ ...localPlayer, isHost: true, isBot: false })];
      this._shuffleDeck();
      this._syncDirectory();
    }
  }

  _makePlayerRecord({ id, name, buddy, isHost = false, isBot = false }) {
    const startHearts = this.state.settings.startingHearts;
    return {
      id,
      name,
      buddy,
      isHost,
      isBot,
      hearts: startHearts,
      meter: 0,
      eliminated: false,
      connected: true,
      typingText: '',
      lastAnswer: null, // { text, tier, points }
      score: 0,
      passes: 0,
      bestTier: null
    };
  }

  _shuffleDeck() {
    const pool = [...getPromptsByPack(this.state.settings.pack)];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    this.promptDeck = pool;
  }

  _drawPrompt() {
    if (!this.promptDeck.length) this._shuffleDeck();
    const p = this.promptDeck.pop();
    this.currentPromptObj = p;
    this.usedIds = new Set();
    this.usedList = [];
    this.passesThisPrompt = 0;
    this.state.usedList = [];
    this.state.passes = 0;
    this.state.prompt = {
      id: p.id,
      pack: p.pack,
      prompt: p.prompt,
      totalAnswers: p.answers.length
    };
    return p;
  }

  _rollFuse() {
    const preset = FUSE_PRESETS[this.state.settings.fuseMode] || FUSE_PRESETS.classic;
    const sec = preset.min + Math.random() * (preset.max - preset.min);
    this.fuseTotalMs = Math.round(sec * 1000);
    this.fuseRemainingMs = this.fuseTotalMs;
    this.lastDangerSent = -1;
    this._updateFuseDanger();
  }

  _updateFuseDanger() {
    const ratio = this.fuseRemainingMs / Math.max(1, this.fuseTotalMs);
    let level = 0;
    if (this.fuseRemainingMs <= 5500 || ratio <= 0.28) level = 2;
    else if (this.fuseRemainingMs <= 12000 || ratio <= 0.6) level = 1;
    this.state.fuseDangerLevel = level;
    this.state.fuseRemainingSec = this.state.settings.showTimer
      ? Math.max(0, Math.ceil(this.fuseRemainingMs / 1000))
      : null;
    return level;
  }

  _syncDirectory() {
    if (!this.isHost) return;
    this.transport.setDirectoryMeta({
      privacy: this.state.privacy,
      hostName: this.localPlayer.name,
      players: this.state.players.length,
      maxPlayers: this.state.settings.maxPlayers,
      phase: this.state.phase,
      pack: this.state.settings.pack
    });
  }

  emitSnapshot(broadcast = true) {
    this.state.code = this.transport.code;
    const snap = JSON.parse(JSON.stringify(this.state));
    this.onState(snap);
    if (this.isHost && broadcast) {
      this.transport.broadcast({ type: 'state', state: snap });
      this._syncDirectory();
    }
  }

  emitEvent(evt, broadcast = true) {
    this.onEvent(evt);
    if (this.isHost && broadcast) {
      this.transport.broadcast({ type: 'event', event: evt });
    }
  }

  // ---- Transport hooks ----
  handleStatus(status) {
    this.state.hostStatus = status;
    this.state.code = this.transport.code;
    this.onState(JSON.parse(JSON.stringify(this.state)));
    if (this.isHost) this._syncDirectory();
  }

  handlePeerJoin(peerId) {
    if (!this.isHost) {
      // Guest introduces itself
      this.transport.sendToHost({
        type: 'join',
        player: this.localPlayer
      });
    } else {
      // Wait for guest 'join' payload
      void peerId;
    }
  }

  handlePeerLeave(peerId) {
    if (!this.isHost) {
      this.emitEvent({ type: 'toast', text: 'Disconnected from room host.' }, false);
      return;
    }
    const idx = this.state.players.findIndex(p => p.id === peerId);
    if (idx === -1) return;
    const left = this.state.players[idx];
    this._addSystemChat(`${left.name} left the reef.`);

    if (this.state.phase === 'lobby') {
      this.state.players.splice(idx, 1);
      this.emitSnapshot();
      return;
    }

    // During active match, mark eliminated & disconnected, advance turn if needed
    left.connected = false;
    left.eliminated = true;
    left.hearts = 0;
    const alive = this._alivePlayers();
    if (alive.length <= 1 && this.state.phase !== 'victory') {
      this._finishMatch(alive[0] || null);
      return;
    }
    if (this.state.turnPlayerId === peerId && this.state.phase === 'playing') {
      this._advanceTurn();
    }
    this.emitSnapshot();
  }

  handleMessage(msg, fromPeerId) {
    if (!msg || typeof msg !== 'object') return;

    if (!this.isHost) {
      if (msg.type === 'state') {
        this.state = { ...msg.state, hostStatus: this.state.hostStatus };
        this.onState(JSON.parse(JSON.stringify(this.state)));
      } else if (msg.type === 'event') {
        this.onEvent(msg.event);
      } else if (msg.type === 'kicked') {
        this.emitEvent({ type: 'kicked' }, false);
      }
      return;
    }

    // Host receives guest messages
    switch (msg.type) {
      case 'join': {
        const gp = msg.player;
        if (!gp?.id) return;
        const existing = this.state.players.find(p => p.id === gp.id);
        if (existing) {
          existing.connected = true;
          this.transport.sendToPeer(fromPeerId, { type: 'state', state: this.state });
          this.emitSnapshot();
          return;
        }
        if (this.state.players.length >= this.state.settings.maxPlayers) {
          this.transport.sendToPeer(fromPeerId, { type: 'event', event: { type: 'toast', text: 'Room is full!' } });
          return;
        }
        // Remap peer lookup key to match player id if different
        if (fromPeerId !== gp.id && this.transport.conns.has(fromPeerId)) {
          const c = this.transport.conns.get(fromPeerId);
          this.transport.conns.delete(fromPeerId);
          this.transport.conns.set(gp.id, c);
        }
        if (fromPeerId !== gp.id && this.transport.bcPeers.has(fromPeerId)) {
          this.transport.bcPeers.delete(fromPeerId);
          this.transport.bcPeers.add(gp.id);
        }
        const safeName = String(gp.name || 'Diver').replace(/[^\w\s-]/g, '').trim().slice(0, 16) || 'Diver';
        const rec = this._makePlayerRecord({
          id: gp.id,
          name: safeName,
          buddy: gp.buddy || 'axolotl',
          isHost: false,
          isBot: false
        });
        if (this.state.phase !== 'lobby') {
          rec.eliminated = true;
          rec.hearts = 0;
        }
        this.state.players.push(rec);
        this._addSystemChat(`${safeName} swam in!`);
        this.emitSnapshot();
        break;
      }
      case 'submit':
        this._hostHandleSubmit(fromPeerId, msg.text);
        break;
      case 'typing':
        this._hostHandleTyping(fromPeerId, msg.text);
        break;
      case 'chat':
        this._hostHandleChat(fromPeerId, msg.text);
        break;
      default:
        break;
    }
  }

  // ---- Actions invoked by UI ----
  updateSettings(patch) {
    if (!this.isHost || this.state.phase !== 'lobby') return;
    if (patch.privacy) this.state.privacy = patch.privacy === 'public' ? 'public' : 'private';
    Object.assign(this.state.settings, patch.settings || patch);
    // Keep maxPlayers within 2..16
    this.state.settings.maxPlayers = Math.max(2, Math.min(16, Number(this.state.settings.maxPlayers) || 6));
    this.state.settings.startingHearts = Math.max(1, Math.min(5, Number(this.state.settings.startingHearts) || 2));
    // Update lobby preview hearts
    for (const p of this.state.players) {
      p.hearts = this.state.settings.startingHearts;
    }
    if (patch.pack || patch.settings?.pack) {
      this._shuffleDeck();
    }
    this.emitSnapshot();
  }

  addBot() {
    if (!this.isHost || this.state.phase !== 'lobby') return;
    if (this.state.players.length >= this.state.settings.maxPlayers) return;
    const names = new Set(this.state.players.map(p => p.name));
    const bot = createBotPlayer(names);
    this.state.players.push(this._makePlayerRecord(bot));
    this.emitSnapshot();
  }

  removeBot(botId = null) {
    if (!this.isHost || this.state.phase !== 'lobby') return;
    const idx = botId
      ? this.state.players.findIndex(p => p.id === botId && p.isBot)
      : [...this.state.players].reverse().findIndex(p => p.isBot);
    if (idx === -1) return;
    const realIdx = botId ? idx : this.state.players.length - 1 - idx;
    this.state.players.splice(realIdx, 1);
    this.emitSnapshot();
  }

  kickPlayer(playerId) {
    if (!this.isHost || playerId === this.localPlayer.id) return;
    const idx = this.state.players.findIndex(p => p.id === playerId);
    if (idx === -1) return;
    const p = this.state.players[idx];
    this.state.players.splice(idx, 1);
    if (!p.isBot) {
      this.transport.sendToPeer(playerId, { type: 'kicked' });
    }
    this._addSystemChat(`${p.name} was kicked.`);
    this.emitSnapshot();
  }

  fillWithBots(targetCount) {
    if (!this.isHost || this.state.phase !== 'lobby') return;
    const goal = Math.min(this.state.settings.maxPlayers, Math.max(2, targetCount));
    while (this.state.players.length < goal) {
      const names = new Set(this.state.players.map(p => p.name));
      const bot = createBotPlayer(names);
      this.state.players.push(this._makePlayerRecord(bot));
    }
    this.emitSnapshot();
  }

  startMatch() {
    if (!this.isHost) return;
    if (this.state.players.length < 2) {
      this.emitEvent({ type: 'toast', text: 'Need at least 2 players — add a bot or invite a friend!' }, false);
      return;
    }
    this._clearTimers();
    this._shuffleDeck();
    for (const p of this.state.players) {
      p.hearts = this.state.settings.startingHearts;
      p.meter = 0;
      p.eliminated = false;
      p.typingText = '';
      p.lastAnswer = null;
      p.score = 0;
      p.passes = 0;
      p.bestTier = null;
    }
    this.state.roundNumber = 0;
    this.state.winner = null;
    this.state.recap = null;
    this.state.ratingDelta = null;
    this.state.lastAction = null;
    this.state.phase = 'countdown';
    this.state.countdown = 3;
    this.emitSnapshot();
    this.emitEvent({ type: 'countdown', value: 3 });

    this.countdownTimer = setInterval(() => {
      this.state.countdown -= 1;
      if (this.state.countdown <= 0) {
        clearInterval(this.countdownTimer);
        this.countdownTimer = null;
        this._startRound(true);
      } else {
        this.emitEvent({ type: 'countdown', value: this.state.countdown });
        this.emitSnapshot();
      }
    }, 850);
  }

  returnToLobby() {
    if (!this.isHost) return;
    this._clearTimers();
    this.state.phase = 'lobby';
    this.state.recap = null;
    this.state.winner = null;
    this.state.lastAction = null;
    this.state.usedList = [];
    this.state.prompt = null;
    for (const p of this.state.players) {
      p.hearts = this.state.settings.startingHearts;
      p.meter = 0;
      p.eliminated = false;
      p.typingText = '';
      p.lastAnswer = null;
    }
    this.emitSnapshot();
  }

  submitAnswer(text) {
    if (this.isHost) {
      this._hostHandleSubmit(this.localPlayer.id, text);
    } else {
      this.transport.sendToHost({ type: 'submit', text });
    }
  }

  sendTyping(text) {
    const clean = String(text || '').slice(0, 48);
    if (this.isHost) {
      this._hostHandleTyping(this.localPlayer.id, clean);
    } else {
      this.transport.sendToHost({ type: 'typing', text: clean });
    }
  }

  sendChat(text) {
    const clean = String(text || '').trim().slice(0, 160);
    if (!clean) return;
    if (this.isHost) {
      this._hostHandleChat(this.localPlayer.id, clean);
    } else {
      this.transport.sendToHost({ type: 'chat', text: clean });
    }
  }

  // ---- Internal Host Game Loop ----
  _alivePlayers() {
    return this.state.players.filter(p => !p.eliminated && p.hearts > 0);
  }

  _startRound(pickRandomStarter = false) {
    const alive = this._alivePlayers();
    if (alive.length <= 1) {
      this._finishMatch(alive[0] || null);
      return;
    }
    this.state.roundNumber += 1;
    this._drawPrompt();
    this._rollFuse();
    this.state.phase = 'playing';
    this.state.recap = null;
    this.state.lastAction = null;

    if (pickRandomStarter || !alive.some(p => p.id === this.state.turnPlayerId)) {
      this.state.turnPlayerId = alive[Math.floor(Math.random() * alive.length)].id;
    }
    for (const p of this.state.players) p.typingText = '';

    this.lastTickMs = performance.now();
    this._startFuseLoop();
    this.emitSnapshot();
    this._scheduleBotIfActive();
  }

  _startFuseLoop() {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => {
      if (this.state.phase !== 'playing') return;
      const now = performance.now();
      const dt = now - this.lastTickMs;
      this.lastTickMs = now;
      this.fuseRemainingMs -= dt;

      const prevDanger = this.lastDangerSent;
      const newDanger = this._updateFuseDanger();
      if (newDanger !== prevDanger) {
        this.lastDangerSent = newDanger;
        if (newDanger > 0) this.emitEvent({ type: 'puff', stage: newDanger });
        this.emitSnapshot();
      } else if (this.state.settings.showTimer && now - this.lastTimerEmit >= 500) {
        this.lastTimerEmit = now;
        this.emitSnapshot();
      }

      if (this.fuseRemainingMs <= 0) {
        this._handlePop();
      }
    }, 120);
  }

  _hostHandleTyping(playerId, text) {
    if (this.state.phase !== 'playing' || this.state.turnPlayerId !== playerId) return;
    const p = this.state.players.find(pl => pl.id === playerId);
    if (!p) return;
    p.typingText = String(text || '').slice(0, 48);
    this.emitSnapshot();
  }

  _hostHandleChat(playerId, rawText) {
    const p = this.state.players.find(pl => pl.id === playerId);
    if (!p) return;
    const text = String(rawText || '').trim().slice(0, 160);
    if (!text) return;
    this.state.chat.push({
      id: Math.random().toString(36).slice(2, 9),
      sender: p.name,
      buddy: p.buddy,
      text,
      ts: Date.now(),
      system: false
    });
    if (this.state.chat.length > 40) this.state.chat.shift();
    this.emitSnapshot();
  }

  _addSystemChat(text) {
    this.state.chat.push({
      id: Math.random().toString(36).slice(2, 9),
      sender: 'REEF',
      buddy: 'puffer',
      text,
      ts: Date.now(),
      system: true
    });
    if (this.state.chat.length > 40) this.state.chat.shift();
  }

  _hostHandleSubmit(playerId, rawText) {
    if (this.state.phase !== 'playing') return;
    if (this.state.turnPlayerId !== playerId) return;
    const player = this.state.players.find(p => p.id === playerId);
    if (!player || player.eliminated) return;

    const clean = String(rawText || '').trim();
    if (!clean) return;

    const res = matchAnswer(this.currentPromptObj, clean, {
      fuzzyMode: this.state.settings.fuzzyMode
    });

    if (!res.matched) {
      this.state.lastAction = {
        type: 'reject',
        playerId,
        name: player.name,
        text: clean,
        reason: 'Not in this category!'
      };
      this.emitEvent({ type: 'reject', playerId, reason: 'Not in this category!' });
      this.emitSnapshot();
      return;
    }

    if (this.usedIds.has(res.canonicalId)) {
      this.state.lastAction = {
        type: 'reject',
        playerId,
        name: player.name,
        text: res.displayName,
        reason: 'Already used this round!'
      };
      this.emitEvent({ type: 'reject', playerId, reason: 'Already used this round!' });
      this.emitSnapshot();
      return;
    }

    // Accepted valid unused answer!
    this._clearBotTimers();
    this.usedIds.add(res.canonicalId);
    this.passesThisPrompt += 1;
    this.state.passes = this.passesThisPrompt;
    this.usedList.unshift({ text: res.displayName, tier: res.tier, byName: player.name });
    this.state.usedList = this.usedList.slice(0, 24);

    player.typingText = '';
    player.passes += 1;
    player.score += res.points;
    player.lastAnswer = { text: res.displayName, tier: res.tier, points: res.points };

    const tierRank = { plankton: 1, tooclever: 2, schooler: 3, rare: 4, deepcut: 5, krillion: 6 };
    if (!player.bestTier || (tierRank[res.tier] || 0) > (tierRank[player.bestTier] || 0)) {
      player.bestTier = res.tier;
    }

    // Extra-heart rarity meter progression
    let gainedHeart = false;
    player.meter += res.meterGain;
    while (player.meter >= 100) {
      if (player.hearts < MAX_HEARTS_CAP) {
        player.hearts += 1;
        gainedHeart = true;
        player.meter -= 100;
      } else {
        player.meter = 100;
        break;
      }
    }

    this.state.lastAction = {
      type: gainedHeart ? 'heart' : 'pass',
      playerId,
      name: player.name,
      text: res.displayName,
      tier: res.tier,
      points: res.points,
      wasCorrected: res.wasCorrected,
      gainedHeart
    };

    this.emitEvent({
      type: 'pass',
      tier: res.tier,
      gainedHeart,
      playerId,
      text: res.displayName
    });

    // Apply Krillion shared fuse floor rule when passing!
    const preset = FUSE_PRESETS[this.state.settings.fuseMode] || FUSE_PRESETS.classic;
    const floorMs = preset.floor * 1000;
    if (this.fuseRemainingMs < floorMs) {
      this.fuseRemainingMs = floorMs;
      this.lastDangerSent = -1;
    }
    this._updateFuseDanger();

    // Prompt Shift if >= 85% answers used or 20 passes on a single prompt so games never stall
    const usedRatio = this.usedIds.size / Math.max(1, this.currentPromptObj.answers.length);
    if (usedRatio >= 0.85 || this.passesThisPrompt >= 20) {
      this._drawPrompt();
      this._addSystemChat('PROMPT SHIFT! New category unlocked!');
      this.emitEvent({ type: 'shift' });
    }

    this._advanceTurn();
    this.emitSnapshot();
  }

  _advanceTurn() {
    const alive = this._alivePlayers();
    if (alive.length <= 1) {
      this._finishMatch(alive[0] || null);
      return;
    }
    const idx = this.state.players.findIndex(p => p.id === this.state.turnPlayerId);
    let nextIdx = idx;
    for (let i = 1; i <= this.state.players.length; i++) {
      const candidateIdx = (idx + i) % this.state.players.length;
      const cand = this.state.players[candidateIdx];
      if (!cand.eliminated && cand.hearts > 0) {
        nextIdx = candidateIdx;
        break;
      }
    }
    this.state.turnPlayerId = this.state.players[nextIdx].id;
    this._scheduleBotIfActive();
  }

  _scheduleBotIfActive() {
    this._clearBotTimers();
    if (this.state.phase !== 'playing') return;
    const active = this.state.players.find(p => p.id === this.state.turnPlayerId);
    if (!active || !active.isBot || active.eliminated) return;

    const answer = pickBotAnswer(this.currentPromptObj, this.usedIds);
    if (!answer) {
      // Bot draws a blank and panic-types nonsense before fuse pops
      active.typingText = '...';
      this.botTimer = setTimeout(() => {
        if (this.state.phase === 'playing' && this.state.turnPlayerId === active.id) {
          active.typingText = 'uhh??';
          this.emitSnapshot();
        }
      }, 1500);
      return;
    }

    const delay = getBotThinkDelayMs(this.fuseRemainingMs);
    const typeStart = Math.max(350, delay - Math.min(1800, answer.length * 95));

    let charIdx = 0;
    this.botTypeTimer = setTimeout(() => {
      const step = () => {
        if (this.state.phase !== 'playing' || this.state.turnPlayerId !== active.id) return;
        charIdx++;
        active.typingText = answer.slice(0, charIdx);
        this.emitSnapshot();
        if (charIdx < answer.length) {
          this.botTypeTimer = setTimeout(step, 85 + Math.random() * 65);
        }
      };
      step();
    }, typeStart);

    this.botTimer = setTimeout(() => {
      if (this.state.phase === 'playing' && this.state.turnPlayerId === active.id) {
        this._hostHandleSubmit(active.id, answer);
      }
    }, delay);
  }

  _handlePop() {
    this._clearBotTimers();
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }

    const victim = this.state.players.find(p => p.id === this.state.turnPlayerId);
    if (victim) {
      victim.hearts = Math.max(0, victim.hearts - 1);
      victim.typingText = '';
      if (victim.hearts === 0) victim.eliminated = true;
    }

    const highlights = getRecapHighlights(this.currentPromptObj, this.usedIds);
    this.state.phase = 'recap';
    this.state.recap = {
      poppedId: victim?.id || null,
      poppedName: victim?.name || 'Unknown',
      poppedEliminated: !!victim?.eliminated,
      prompt: this.currentPromptObj.prompt,
      krillion: highlights.krillion,
      deepcuts: highlights.deepcuts
    };
    this.state.lastAction = {
      type: 'pop',
      playerId: victim?.id,
      name: victim?.name || 'Unknown'
    };

    this.emitEvent({ type: 'pop', playerId: victim?.id, name: victim?.name });
    this.emitSnapshot();

    this.recapTimer = setTimeout(() => {
      this.recapTimer = null;
      const alive = this._alivePlayers();
      if (alive.length <= 1) {
        this._finishMatch(alive[0] || null);
      } else {
        // Pick next player after the popped victim if still alive, else next alive
        const idx = this.state.players.findIndex(p => p.id === victim?.id);
        let next = alive[0];
        if (idx >= 0) {
          for (let i = 1; i <= this.state.players.length; i++) {
            const c = this.state.players[(idx + i) % this.state.players.length];
            if (!c.eliminated && c.hearts > 0) {
              next = c;
              break;
            }
          }
        }
        this.state.turnPlayerId = next.id;
        this._startRound(false);
      }
    }, 3200);
  }

  _finishMatch(winner) {
    this._clearTimers();
    this.state.phase = 'victory';
    this.state.winner = winner ? {
      id: winner.id,
      name: winner.name,
      buddy: winner.buddy,
      score: winner.score,
      passes: winner.passes,
      hearts: winner.hearts,
      bestTier: winner.bestTier
    } : null;

    if (this.state.isBotMatch) {
      const won = winner?.id === this.localPlayer.id;
      const delta = won ? 18 + Math.min(12, this.state.players.length * 2) : -12;
      updateBrowserRating(delta);
      this.state.ratingDelta = delta;
    }

    this.emitEvent({ type: 'win', winnerId: winner?.id, winnerName: winner?.name });
    this.emitSnapshot();
  }

  _clearBotTimers() {
    if (this.botTimer) { clearTimeout(this.botTimer); this.botTimer = null; }
    if (this.botTypeTimer) { clearTimeout(this.botTypeTimer); this.botTypeTimer = null; }
  }

  _clearTimers() {
    this._clearBotTimers();
    if (this.tickTimer) { clearInterval(this.tickTimer); this.tickTimer = null; }
    if (this.recapTimer) { clearTimeout(this.recapTimer); this.recapTimer = null; }
    if (this.countdownTimer) { clearInterval(this.countdownTimer); this.countdownTimer = null; }
  }

  destroy() {
    this._clearTimers();
  }
}

export function getTierColor(tier) {
  return TIER_META[tier]?.color || '#e8f1ff';
}

export function getTierLabel(tier) {
  return TIER_META[tier]?.label || tier;
}

export { PROMPT_MAP };
