import { renderBuddySvg, renderHeartsRow } from '../data/buddies.js';
import { PACKS, PROMPT_MAP, TIER_META } from '../data/prompts.js';
import { getSuggestions } from '../game/matcher.js';
import {
  PTS_PER_HEART_STEPS,
  FUSE_MIN_STEPS,
  FUSE_MAX_STEPS,
  TURN_TIME_STEPS,
  MAX_HEARTS_CAP,
  getBrowserRating
} from '../game/engine.js';
import { renderPufferStage } from './puffer.js';

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function makeInviteUrl(code) {
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('room', code);
  return url.toString();
}

function stepArray(arr, current, dir) {
  const idx = arr.indexOf(current);
  const start = idx === -1 ? 0 : idx;
  return arr[(start + dir + arr.length) % arr.length];
}

export function createRoomView(container, { engine, localPlayerId, onLeave, onToast }) {
  let renderedPhase = null;
  let lastActionKey = null;
  let lastTurnKey = null;
  let typingDebounce = null;
  let hintDebounce = null;
  let currentHints = []; // string[] display names (no tier leakage)
  let currentAnswerText = '';
  let currentChatText = '';
  let fuseTickInterval = null;
  let latestState = null;

  const renderArenaHints = (names) => {
    currentHints = Array.isArray(names) ? names : [];
    const hintsEl = container.querySelector('#arena-hints');
    const ansInput = container.querySelector('#arena-answer-input');
    if (!hintsEl) return;
    if (!currentHints.length) {
      hintsEl.innerHTML = '';
      return;
    }
    hintsEl.innerHTML = `
      <span class="hint-label">DID YOU MEAN:</span>
      ${currentHints.map((name, i) => `
        <button type="button" class="hint-chip" data-hint-name="${escapeHtml(name)}">
          ${escapeHtml(name)}${i === 0 ? '<span class="hint-kbd">TAB</span>' : ''}
        </button>
      `).join('')}
    `;
    hintsEl.querySelectorAll('.hint-chip').forEach(btn => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
      });
      btn.onclick = () => {
        if (!ansInput || ansInput.disabled) return;
        const picked = btn.dataset.hintName;
        ansInput.value = picked;
        currentAnswerText = picked;
        renderArenaHints([]);
        engine.sendTyping(picked);
        ansInput.focus();
      };
    });
  };

  const stopFuseDisplayTimer = () => {
    if (fuseTickInterval) {
      clearInterval(fuseTickInterval);
      fuseTickInterval = null;
    }
  };

  const updateFuseDisplay = () => {
    const state = latestState;
    if (!state || state.phase !== 'playing' || !state.settings.showTimer) return;
    if (state.fuseRemainingMs == null || state.fuseSyncAt == null) return;

    const elapsed = Math.max(0, Date.now() - state.fuseSyncAt);
    const remMs = Math.max(0, state.fuseRemainingMs - elapsed);
    const totalMs = Math.max(1000, state.fuseTotalMs || remMs || 1000);
    const pct = Math.max(0, Math.min(100, (remMs / totalMs) * 100));
    const secStr = (remMs / 1000).toFixed(1) + 's';

    const box = container.querySelector('#puffer-timer-box');
    const numEl = container.querySelector('#puffer-timer-num');
    const fillEl = container.querySelector('#puffer-fuse-fill');

    if (numEl) numEl.textContent = secStr;
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (box) {
      box.classList.toggle('is-warn', remMs <= 8000 && remMs > 4000);
      box.classList.toggle('is-urgent', remMs <= 4000);
    }
  };

  const startFuseDisplayTimer = () => {
    if (fuseTickInterval) return;
    fuseTickInterval = setInterval(updateFuseDisplay, 100);
  };

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`${label} copied!`);
    } catch {
      onToast(`${label}: ${text}`);
    }
  };

  const renderChatBlock = (chat = []) => {
    const msgs = chat.map(m => {
      if (m.system) {
        return `<div class="chat-msg is-system">▸ ${escapeHtml(m.text)}</div>`;
      }
      return `<div class="chat-msg"><span class="who">${escapeHtml(m.sender)}:</span>${escapeHtml(m.text)}</div>`;
    }).join('');

    return `
      <div class="chat-log" id="chat-log">${msgs || '<div class="chat-msg" style="color:var(--color-drift)">say hi to the reef…</div>'}</div>
      <div class="quick-reacts">
        ${['GG!', 'NICE!', 'OH NO', 'RARE!'].map(r => `<button type="button" data-react="${r}">${r}</button>`).join('')}
      </div>
      <form class="chat-form" id="chat-form">
        <input class="ds-input" id="chat-input" maxlength="160" placeholder="chat…" value="${escapeHtml(currentChatText)}" style="font-size:18px; padding:5px 9px;" />
        <button class="ds-dive-btn" type="submit" style="font-size:17px; padding:5px 12px;">SEND</button>
      </form>
    `;
  };

  const wireChat = () => {
    const form = container.querySelector('#chat-form');
    const inp = container.querySelector('#chat-input');
    const log = container.querySelector('#chat-log');
    if (log) log.scrollTop = log.scrollHeight;
    if (!form || !inp) return;

    inp.oninput = () => { currentChatText = inp.value; };
    form.onsubmit = (e) => {
      e.preventDefault();
      const val = inp.value.trim();
      if (!val) return;
      engine.sendChat(val);
      currentChatText = '';
      inp.value = '';
    };
    container.querySelectorAll('[data-react]').forEach(btn => {
      btn.onclick = () => engine.sendChat(btn.dataset.react);
    });
  };

  const renderWaitingLobby = (state) => {
    stopFuseDisplayTimer();
    const isHost = engine.isHost;
    const s = state.settings;
    const status = state.hostStatus || { state: 'connecting', detail: '' };
    const statusLabel = status.state === 'online'
      ? 'ROOM LIVE · ONLINE'
      : status.state === 'local'
        ? 'LOCAL TAB READY'
        : status.state === 'offline'
          ? (status.detail || 'OFFLINE')
          : 'CONNECTING…';

    const emptySlots = Math.max(0, Math.min(8, s.maxPlayers - state.players.length));
    const packObj = PACKS.find(p => p.id === s.pack) || PACKS[0];
    const hasBot = state.players.some(p => p.isBot);
    const ptsLabel = s.pointsPerHeart > 0 ? `${s.pointsPerHeart}` : 'OFF';
    const fuseRangeLabel = s.fuseMinSec === s.fuseMaxSec
      ? `${s.fuseMinSec}s fixed`
      : `${s.fuseMinSec}–${s.fuseMaxSec}s`;
    const heartSummary = s.pointsPerHeart > 0
      ? `+1 ♥ every ${s.pointsPerHeart} pts (max ${MAX_HEARTS_CAP})`
      : 'Extra hearts OFF';
    const showRetry = status.state === 'offline';
    const guestStatusMsg = status.state === 'offline'
      ? (status.detail || 'Disconnected from host — tap Retry.')
      : state.players.length === 0
        ? (status.detail || `Connecting to room ${state.code}…`)
        : 'Waiting for host to start the round…';

    container.innerHTML = `
      <main class="room-shell">
        <div class="room-topbar">
          <div class="room-code-card">
            <div>
              <div class="field-label" style="margin:0;">ROOM CODE</div>
              <div class="room-code-big">${escapeHtml(state.code)}</div>
            </div>
            <button class="btn-flat" id="btn-copy-code">COPY CODE</button>
            <button class="ds-dive-btn ds-dive-btn--cyan" id="btn-copy-link" style="font-size:17px; padding:6px 12px;">COPY INVITE LINK</button>
            <span class="status-badge status-badge--${status.state}">${escapeHtml(statusLabel)}</span>
            ${showRetry ? `<button class="btn-flat btn-flat--active" id="btn-retry-conn">↻ RETRY</button>` : ''}
          </div>
          <button class="btn-flat" id="btn-leave-room">← LEAVE</button>
        </div>

        <div class="waiting-grid">
          <div style="display:flex; flex-direction:column; gap:16px;">
            <section class="pf-panel">
              <div class="pf-panel-head">
                <h2>PLAYERS (${state.players.length}/${s.maxPlayers})</h2>
                <span class="meta-pill ${state.privacy === 'public' ? 'meta-pill--cyan' : ''}">${state.privacy === 'public' ? 'PUBLIC' : 'PRIVATE'}</span>
              </div>
              <div class="seats-grid">
                ${state.players.map(p => `
                  <div class="seat-card ${p.id === localPlayerId ? 'seat-card--self' : ''}">
                    ${isHost && p.id !== localPlayerId ? `<button class="seat-kick" data-kick="${p.id}" title="Remove">×</button>` : ''}
                    ${renderBuddySvg(p.buddy, 52)}
                    <div class="seat-name">${escapeHtml(p.name)}</div>
                    <div class="seat-tag ${p.isHost ? 'seat-tag--host' : p.isBot ? 'seat-tag--bot' : ''}">
                      ${p.isHost ? '★ HOST' : p.isBot ? 'BOT' : 'DIVER'}
                    </div>
                  </div>
                `).join('')}
                ${Array.from({ length: emptySlots }, () => `
                  <div class="seat-card seat-card--empty">OPEN SEAT</div>
                `).join('')}
              </div>

              ${isHost ? `
                <div class="waiting-actions">
                  <button class="btn-flat" id="btn-add-bot" ${state.players.length >= s.maxPlayers ? 'disabled' : ''}>+ ADD BOT</button>
                  <button class="btn-flat" id="btn-rem-bot" ${hasBot ? '' : 'disabled'}>− REMOVE BOT</button>
                  <button class="ds-begin-btn" id="btn-start-match" style="flex:1; min-width:200px;" ${state.players.length < 2 ? 'disabled' : ''}>
                    ▼ START GAME ▼
                  </button>
                </div>
              ` : `
                <div class="pf-caption" style="margin-top:14px; font-size:18px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                  <span>${escapeHtml(guestStatusMsg)}</span>
                  ${showRetry ? `<button class="ds-dive-btn ds-dive-btn--cyan" id="btn-retry-conn-panel" style="font-size:16px; padding:6px 14px;">↻ RETRY</button>` : ''}
                </div>
              `}
            </section>

            <section class="pf-panel">
              <div class="pf-panel-head">
                <h3>ROOM RULES</h3>
                ${isHost ? '' : '<span class="pf-caption" style="margin:0;">host controls</span>'}
              </div>
              <div class="pf-settings">
                <div class="pf-set">
                  <div class="label">MAX SEATS</div>
                  <div class="val-row">
                    <button class="step-btn" id="st-seats-dn" ${isHost && s.maxPlayers > Math.max(2, state.players.length) ? '' : 'disabled'}>‹</button>
                    <span class="val">${s.maxPlayers}</span>
                    <button class="step-btn" id="st-seats-up" ${isHost && s.maxPlayers < 16 ? '' : 'disabled'}>›</button>
                  </div>
                </div>
                <div class="pf-set">
                  <div class="label">START HEARTS</div>
                  <div class="val-row">
                    <button class="step-btn" id="st-hearts-dn" ${isHost && s.startingHearts > 1 ? '' : 'disabled'}>‹</button>
                    <span class="val">${s.startingHearts}</span>
                    <button class="step-btn" id="st-hearts-up" ${isHost && s.startingHearts < 5 ? '' : 'disabled'}>›</button>
                  </div>
                </div>
                <div class="pf-set">
                  <div class="label">PTS / EXTRA ♥</div>
                  <div class="val-row">
                    <button class="step-btn" id="st-pts-dn" ${isHost ? '' : 'disabled'}>‹</button>
                    <span class="val">${ptsLabel}</span>
                    <button class="step-btn" id="st-pts-up" ${isHost ? '' : 'disabled'}>›</button>
                  </div>
                </div>
                <div class="pf-set">
                  <div class="label">PACK</div>
                  <div class="val-row">
                    <button class="step-btn" id="st-pack-dn" ${isHost ? '' : 'disabled'}>‹</button>
                    <span class="val">${packObj.short}</span>
                    <button class="step-btn" id="st-pack-up" ${isHost ? '' : 'disabled'}>›</button>
                  </div>
                </div>

                <div class="pf-set">
                  <div class="label">MIN FUSE</div>
                  <div class="val-row">
                    <button class="step-btn" id="st-fmin-dn" ${isHost ? '' : 'disabled'}>‹</button>
                    <span class="val">${s.fuseMinSec}s</span>
                    <button class="step-btn" id="st-fmin-up" ${isHost ? '' : 'disabled'}>›</button>
                  </div>
                </div>
                <div class="pf-set">
                  <div class="label">MAX FUSE</div>
                  <div class="val-row">
                    <button class="step-btn" id="st-fmax-dn" ${isHost ? '' : 'disabled'}>‹</button>
                    <span class="val">${s.fuseMaxSec}s</span>
                    <button class="step-btn" id="st-fmax-up" ${isHost ? '' : 'disabled'}>›</button>
                  </div>
                </div>
                <div class="pf-set">
                  <div class="label">TURN TIME</div>
                  <div class="val-row">
                    <button class="step-btn" id="st-turn-dn" ${isHost ? '' : 'disabled'}>‹</button>
                    <span class="val">${s.turnTimeSec}s</span>
                    <button class="step-btn" id="st-turn-up" ${isHost ? '' : 'disabled'}>›</button>
                  </div>
                </div>
                <div class="pf-set">
                  <div class="label">TIMER</div>
                  <div class="val-row">
                    <button class="step-btn" id="st-timer-dn" ${isHost ? '' : 'disabled'}>‹</button>
                    <span class="val">${s.showTimer ? 'ON' : 'OFF'}</span>
                    <button class="step-btn" id="st-timer-up" ${isHost ? '' : 'disabled'}>›</button>
                  </div>
                </div>
              </div>

              <div class="pf-rules-summary">
                Fuse ${fuseRangeLabel} · Min ${s.turnTimeSec}s to answer · ${heartSummary} · Timer ${s.showTimer ? 'visible' : 'hidden'}
              </div>

              <div class="pf-rules-row">
                <button class="btn-flat ${s.fuzzyMode === 'lenient' ? 'btn-flat--active' : ''}" id="btn-toggle-fuzzy" ${isHost ? '' : 'disabled'}>
                  TYPO HINTS: ${s.fuzzyMode === 'lenient' ? 'ON' : 'OFF'}
                </button>
                <button class="btn-flat ${state.privacy === 'public' ? 'btn-flat--active' : ''}" id="btn-toggle-priv" ${isHost ? '' : 'disabled'}>
                  ${state.privacy === 'public' ? 'PUBLIC · LISTED' : 'PRIVATE · CODE ONLY'}
                </button>
              </div>
            </section>
          </div>

          <section class="pf-panel chat-panel">
            <div class="pf-panel-head"><h3>ROOM CHAT</h3></div>
            ${renderChatBlock(state.chat)}
          </section>
        </div>
      </main>
    `;

    container.querySelector('#btn-copy-code').onclick = () => copyText(state.code, 'Code');
    container.querySelector('#btn-copy-link').onclick = () => copyText(makeInviteUrl(state.code), 'Invite link');
    container.querySelector('#btn-leave-room').onclick = onLeave;
    const retryTop = container.querySelector('#btn-retry-conn');
    if (retryTop) retryTop.onclick = () => engine.retryConnection();
    const retryPanel = container.querySelector('#btn-retry-conn-panel');
    if (retryPanel) retryPanel.onclick = () => engine.retryConnection();

    if (isHost) {
      container.querySelector('#btn-add-bot').onclick = () => engine.addBot();
      container.querySelector('#btn-rem-bot').onclick = () => engine.removeBot();
      container.querySelector('#btn-start-match').onclick = () => engine.startMatch();

      container.querySelectorAll('[data-kick]').forEach(btn => {
        btn.onclick = () => engine.kickPlayer(btn.dataset.kick);
      });

      container.querySelector('#st-seats-dn').onclick = () => engine.updateSettings({ maxPlayers: s.maxPlayers - 1 });
      container.querySelector('#st-seats-up').onclick = () => engine.updateSettings({ maxPlayers: s.maxPlayers + 1 });
      container.querySelector('#st-hearts-dn').onclick = () => engine.updateSettings({ startingHearts: s.startingHearts - 1 });
      container.querySelector('#st-hearts-up').onclick = () => engine.updateSettings({ startingHearts: s.startingHearts + 1 });

      container.querySelector('#st-pts-dn').onclick = () =>
        engine.updateSettings({ pointsPerHeart: stepArray(PTS_PER_HEART_STEPS, s.pointsPerHeart, -1) });
      container.querySelector('#st-pts-up').onclick = () =>
        engine.updateSettings({ pointsPerHeart: stepArray(PTS_PER_HEART_STEPS, s.pointsPerHeart, 1) });

      const packKeys = PACKS.map(p => p.id);
      container.querySelector('#st-pack-dn').onclick = () =>
        engine.updateSettings({ pack: stepArray(packKeys, s.pack, -1) });
      container.querySelector('#st-pack-up').onclick = () =>
        engine.updateSettings({ pack: stepArray(packKeys, s.pack, 1) });

      container.querySelector('#st-fmin-dn').onclick = () =>
        engine.updateSettings({ fuseMinSec: stepArray(FUSE_MIN_STEPS, s.fuseMinSec, -1) });
      container.querySelector('#st-fmin-up').onclick = () =>
        engine.updateSettings({ fuseMinSec: stepArray(FUSE_MIN_STEPS, s.fuseMinSec, 1) });

      container.querySelector('#st-fmax-dn').onclick = () =>
        engine.updateSettings({ fuseMaxSec: stepArray(FUSE_MAX_STEPS, s.fuseMaxSec, -1) });
      container.querySelector('#st-fmax-up').onclick = () =>
        engine.updateSettings({ fuseMaxSec: stepArray(FUSE_MAX_STEPS, s.fuseMaxSec, 1) });

      container.querySelector('#st-turn-dn').onclick = () =>
        engine.updateSettings({ turnTimeSec: stepArray(TURN_TIME_STEPS, s.turnTimeSec, -1) });
      container.querySelector('#st-turn-up').onclick = () =>
        engine.updateSettings({ turnTimeSec: stepArray(TURN_TIME_STEPS, s.turnTimeSec, 1) });

      const flipTimer = () => engine.updateSettings({ showTimer: !s.showTimer });
      container.querySelector('#st-timer-dn').onclick = flipTimer;
      container.querySelector('#st-timer-up').onclick = flipTimer;

      container.querySelector('#btn-toggle-fuzzy').onclick = () =>
        engine.updateSettings({ fuzzyMode: s.fuzzyMode === 'lenient' ? 'strict' : 'lenient' });
      container.querySelector('#btn-toggle-priv').onclick = () =>
        engine.updateSettings({ privacy: state.privacy === 'public' ? 'private' : 'public' });
    }

    wireChat();
  };

  const computeSeatPositions = (count) => {
    if (count === 2) {
      return [
        { left: 17, top: 50 },
        { left: 83, top: 50 }
      ];
    }
    if (count === 1) {
      return [{ left: 50, top: 18 }];
    }
    if (count === 4) {
      return Array.from({ length: 4 }, (_, i) => {
        const angle = (Math.PI * 2 * i) / 4 - (Math.PI * 3) / 4;
        return {
          left: 50 + Math.cos(angle) * 37,
          top: 50 + Math.sin(angle) * 35
        };
      });
    }
    if (count === 6) {
      return Array.from({ length: 6 }, (_, i) => {
        const angle = (Math.PI * 2 * i) / 6 - (Math.PI * 2) / 3;
        return {
          left: 50 + Math.cos(angle) * 40,
          top: 50 + Math.sin(angle) * 38
        };
      });
    }
    return Array.from({ length: count }, (_, i) => {
      const angle = (Math.PI * 2 * i) / count - Math.PI / 2;
      return {
        left: 50 + Math.cos(angle) * 40,
        top: 50 + Math.sin(angle) * 38
      };
    });
  };

  const renderArena = (state) => {
    const isMyTurn = state.phase === 'playing' && state.turnPlayerId === localPlayerId;
    const activePlayer = state.players.find(p => p.id === state.turnPlayerId);
    const positions = computeSeatPositions(state.players.length);
    const ptsGoal = state.settings.pointsPerHeart;

    let fbClass = '';
    let fbText = '';
    const act = state.lastAction;
    if (act) {
      if (act.type === 'reject') {
        fbClass = 'is-error';
        fbText = `${act.name}: "${act.text}" — ${act.reason}`;
      } else if (act.type === 'pass' || act.type === 'heart') {
        const meta = TIER_META[act.tier] || TIER_META.plankton;
        fbClass = act.tier === 'krillion' || act.gainedHeart ? 'is-krill' : 'is-good';
        const extra = act.gainedHeart ? ' · +1 ♥ EXTRA HEART!' : '';
        fbText = `${act.name}: ${act.text} — ${meta.label} (+${act.points})${extra}`;
      } else if (act.type === 'pop') {
        fbClass = 'is-error';
        fbText = `POP! The puffer burst on ${act.name}!`;
      }
    }

    const packLabel = state.prompt?.pack ? state.prompt.pack.toUpperCase() : 'SCIENCE';
    const isPopped = state.phase === 'recap';

    const existingInput = container.querySelector('#arena-answer-input');
    const keepShell = existingInput && (renderedPhase === 'playing' || renderedPhase === 'recap' || renderedPhase === 'countdown');

    if (!keepShell) {
      container.innerHTML = `
        <main class="arena-shell">
          <header class="arena-header">
            <div class="prompt-banner">
              <div class="prompt-meta" id="prompt-meta"></div>
              <h1 class="prompt-text" id="prompt-text"></h1>
            </div>
            <button class="btn-flat" id="btn-arena-leave" style="flex-shrink:0;">← LEAVE</button>
          </header>

          <div class="arena-main">
            <div class="arena-table-wrap">
              <div class="ring-table" id="ring-table"></div>
              <div id="arena-countdown"></div>
            </div>
            <section class="pf-panel chat-panel arena-chat-col">
              <div class="pf-panel-head"><h3>ROOM CHAT</h3></div>
              <div id="arena-chat-mount" style="display:flex; flex-direction:column; flex:1; min-height:0;"></div>
            </section>
          </div>

          <div class="used-ribbon" id="used-ribbon"></div>

          <div class="answer-bar">
            <div class="answer-feedback" id="answer-feedback"></div>
            <div id="arena-hints" class="hint-bar" aria-live="polite"></div>
            <form class="answer-form" id="answer-form">
              <input
                id="arena-answer-input"
                class="ds-input"
                autocomplete="off"
                spellcheck="false"
                placeholder="Wait for your turn…"
              />
              <button class="ds-dive-btn" type="submit" id="answer-submit">PASS</button>
            </form>
          </div>
          <div id="arena-overlay-mount"></div>
        </main>
      `;

      container.querySelector('#btn-arena-leave').onclick = onLeave;

      const ansForm = container.querySelector('#answer-form');
      const ansInput = container.querySelector('#arena-answer-input');
      ansInput.addEventListener('input', () => {
        currentAnswerText = ansInput.value;
        clearTimeout(typingDebounce);
        typingDebounce = setTimeout(() => {
          engine.sendTyping(ansInput.value);
        }, 70);

        clearTimeout(hintDebounce);
        hintDebounce = setTimeout(() => {
          const st = latestState;
          const myTurnNow = st && st.phase === 'playing' && st.turnPlayerId === localPlayerId;
          if (!myTurnNow || st.settings.fuzzyMode !== 'lenient' || !st.prompt?.id) {
            renderArenaHints([]);
            return;
          }
          const promptObj = PROMPT_MAP[st.prompt.id];
          const usedSet = new Set(st.usedIds || []);
          const hints = getSuggestions(promptObj, ansInput.value, { excludeIds: usedSet, limit: 3 });
          renderArenaHints(hints.filter(h => !h.alreadyUsed).map(h => h.displayName));
        }, 80);
      });

      ansInput.addEventListener('keydown', (e) => {
        if (e.key === 'Tab' && currentHints.length > 0 && !ansInput.disabled) {
          e.preventDefault();
          const picked = currentHints[0];
          ansInput.value = picked;
          currentAnswerText = picked;
          renderArenaHints([]);
          engine.sendTyping(picked);
          ansInput.focus();
        }
      });

      ansForm.onsubmit = (e) => {
        e.preventDefault();
        const val = ansInput.value.trim();
        if (!val) return;
        clearTimeout(hintDebounce);
        // Do NOT clear input here: accepted answers clear when turnKey advances;
        // rejected answers stay selected so player can press Tab or retype immediately.
        lastActionKey = null;
        engine.submitAnswer(val);
      };
    }

    container.querySelector('#prompt-meta').textContent =
      `ROUND ${state.roundNumber || 1} · ${packLabel} · ROOM ${state.code}`;
    container.querySelector('#prompt-text').textContent =
      state.prompt ? state.prompt.prompt : 'GET READY…';

    const ringEl = container.querySelector('#ring-table');
    const playersHtml = state.players.map((p, i) => {
      const pos = positions[i];
      const isAct = p.id === state.turnPlayerId && state.phase === 'playing';
      const isSelf = p.id === localPlayerId;
      const last = p.lastAnswer;
      const lastHtml = last
        ? `<div class="rp-last"><span class="txt">${escapeHtml(last.text)}</span><span class="tier-tag tier-tag--${last.tier}">${TIER_META[last.tier]?.label.split(' ')[0] || last.tier}</span></div>`
        : `<div class="rp-last"><span class="txt">${p.eliminated ? 'SUNK' : 'WAITING…'}</span></div>`;
      const typingHtml = isAct && p.typingText
        ? `<div class="rp-typing">“${escapeHtml(p.typingText)}”</div>`
        : '';

      let meterHtml = '';
      if (ptsGoal > 0) {
        const pct = Math.min(100, (p.meter / ptsGoal) * 100);
        const isMax = p.hearts >= MAX_HEARTS_CAP;
        const meterLabel = isMax ? 'MAX ♥' : `${p.meter}/${ptsGoal} ♥`;
        meterHtml = `
          <div class="meter-row" title="Extra heart progress: ${meterLabel}">
            <div class="meter-track"><div class="meter-fill" style="width:${pct}%"></div></div>
            <span class="meter-num">${meterLabel}</span>
          </div>
        `;
      }

      return `
        <div class="ring-player ${isAct ? 'is-active' : ''} ${isSelf ? 'is-self' : ''} ${p.eliminated ? 'is-eliminated' : ''}"
             style="left:${pos.left}%; top:${pos.top}%;">
          <div class="rp-top">
            ${renderBuddySvg(p.buddy, 34)}
            <div class="rp-name-col">
              <div class="rp-name">${escapeHtml(p.name)}${p.isBot ? ' · BOT' : ''}</div>
              ${renderHeartsRow(p.hearts, Math.max(state.settings.startingHearts, p.hearts), 13)}
            </div>
          </div>
          ${meterHtml}
          ${typingHtml}
          ${lastHtml}
        </div>
      `;
    }).join('');

    let timerHtml = '';
    if (state.phase === 'playing') {
      if (state.settings.showTimer && state.fuseRemainingMs != null) {
        timerHtml = `
          <div class="puffer-timer-box" id="puffer-timer-box">
            <div class="puffer-timer-label">POPS IN</div>
            <div class="puffer-timer-num" id="puffer-timer-num">${(state.fuseRemainingMs / 1000).toFixed(1)}s</div>
            <div class="puffer-fuse-track">
              <div class="puffer-fuse-fill" id="puffer-fuse-fill" style="width:100%"></div>
            </div>
          </div>
        `;
      } else {
        timerHtml = `<div class="timer-pill timer-pill--hidden">HIDDEN FUSE</div>`;
      }
    }

    const centerHtml = `
      <div class="ring-center">
        ${renderPufferStage({
          mode: state.phase === 'countdown' ? 'sleep' : 'active',
          dangerLevel: state.fuseDangerLevel,
          popped: isPopped,
          size: 112
        })}
        ${timerHtml}
        <div class="turn-badge-center">
          ${state.phase === 'playing' && activePlayer
            ? `HOLDING: <strong>${escapeHtml(activePlayer.id === localPlayerId ? 'YOU!' : activePlayer.name)}</strong>`
            : state.phase === 'recap' ? 'ROUND OVER' : 'STAND BY'}
        </div>
      </div>
    `;
    ringEl.innerHTML = centerHtml + playersHtml;

    if (state.phase === 'playing' && state.settings.showTimer) {
      updateFuseDisplay();
      startFuseDisplayTimer();
    } else {
      stopFuseDisplayTimer();
    }

    const cdEl = container.querySelector('#arena-countdown');
    cdEl.innerHTML = state.phase === 'countdown'
      ? `<div class="countdown-overlay"><div class="eyebrow">GET READY</div><div class="countdown-num">${state.countdown || 'GO!'}</div></div>`
      : '';

    const chatMount = container.querySelector('#arena-chat-mount');
    const focusedChat = document.activeElement?.id === 'chat-input';
    if (!focusedChat) {
      chatMount.innerHTML = renderChatBlock(state.chat);
      wireChat();
    } else {
      const log = chatMount.querySelector('#chat-log');
      if (log) {
        log.innerHTML = state.chat.map(m => m.system
          ? `<div class="chat-msg is-system">▸ ${escapeHtml(m.text)}</div>`
          : `<div class="chat-msg"><span class="who">${escapeHtml(m.sender)}:</span>${escapeHtml(m.text)}</div>`).join('');
        log.scrollTop = log.scrollHeight;
      }
    }

    const usedEl = container.querySelector('#used-ribbon');
    if (state.usedList.length === 0) {
      usedEl.innerHTML = `<span class="used-label">USED (0):</span><span style="color:var(--color-drift); font-size:15px;">be the first to answer!</span>`;
    } else {
      usedEl.innerHTML = `<span class="used-label">USED (${state.usedList.length}):</span>` +
        state.usedList.map(u => `<span class="used-chip" style="color:${TIER_META[u.tier]?.color || '#e8f1ff'}">${escapeHtml(u.text)}</span>`).join('');
    }

    const fbEl = container.querySelector('#answer-feedback');
    fbEl.className = `answer-feedback ${fbClass}`;
    fbEl.textContent = fbText;

    const ansForm = container.querySelector('#answer-form');
    const ansInput = container.querySelector('#arena-answer-input');
    const ansBtn = container.querySelector('#answer-submit');
    ansForm.classList.toggle('is-my-turn', isMyTurn);
    ansInput.disabled = !isMyTurn;
    ansBtn.disabled = !isMyTurn;
    ansInput.placeholder = isMyTurn
      ? 'Type a science answer & press Enter…'
      : (activePlayer ? `${activePlayer.name} is holding the puffer…` : 'Waiting…');

    const turnKey = `${state.roundNumber}-${state.turnPlayerId}-${state.passes}-${state.prompt?.id || ''}`;
    if (turnKey !== lastTurnKey) {
      lastTurnKey = turnKey;
      clearTimeout(hintDebounce);
      renderArenaHints([]);
      if (ansInput.value) {
        ansInput.value = '';
        currentAnswerText = '';
      }
    }

    if (isMyTurn && document.activeElement?.id !== 'chat-input') {
      ansInput.focus();
    }

    const actionKey = act ? `${state.roundNumber}-${act.type}-${act.playerId}-${act.text}-${state.passes}` : null;
    if (actionKey && actionKey !== lastActionKey && act?.type === 'reject' && act.playerId === localPlayerId) {
      ansForm.classList.remove('shake-x');
      void ansForm.offsetWidth;
      ansForm.classList.add('shake-x');
      if (Array.isArray(act.suggestions) && act.suggestions.length > 0) {
        renderArenaHints(act.suggestions);
      } else {
        renderArenaHints([]);
      }
      if (isMyTurn && document.activeElement?.id !== 'chat-input') {
        ansInput.focus();
        ansInput.select();
      }
    }
    lastActionKey = actionKey;

    const ov = container.querySelector('#arena-overlay-mount');
    if (state.phase === 'recap' && state.recap) {
      const r = state.recap;
      ov.innerHTML = `
        <div class="overlay-card" style="background:rgba(2,5,11,0.52);">
          <div class="dialog-box" style="text-align:center;">
            <div class="eyebrow">PUFFER EXPLODED!</div>
            <h2 class="dialog-title">${escapeHtml(r.poppedName)} POPPED</h2>
            <p style="font-size:20px; color:${r.poppedEliminated ? 'var(--color-lumen-pink)' : 'var(--color-foam)'}; margin:8px 0;">
              ${r.poppedEliminated ? 'OUT OF HEARTS — SUNK!' : '−1 HEART · NEXT ROUND INCOMING…'}
            </p>
            <div class="recap-gem-box">
              <div class="field-label" style="color:var(--color-tier-krillion); margin:0;">⭐ ONE IN A KRILLION</div>
              <div style="font-size:28px; color:var(--color-tier-krillion); margin-top:4px;">
                ${escapeHtml(r.krillion.join(' · ') || '—')}
              </div>
            </div>
            <div class="field-label" style="margin:6px 0 0;">DEEP CUTS YOU COULD HAVE USED</div>
            <div class="recap-deepcuts">
              ${r.deepcuts.map(d => `<span class="tier-tag tier-tag--deepcut" style="font-size:17px; padding:3px 9px;">${escapeHtml(d)}</span>`).join('')}
            </div>
          </div>
        </div>
      `;
    } else if (state.phase === 'victory') {
      const w = state.winner;
      const sorted = [...state.players].sort((a, b) => (b.hearts - a.hearts) || (b.score - a.score));
      const ratingNote = state.ratingDelta != null
        ? `<div class="meta-pill meta-pill--cyan">RATING ${state.ratingDelta >= 0 ? '+' : ''}${state.ratingDelta} → ${getBrowserRating()}</div>`
        : '';
      ov.innerHTML = `
        <div class="overlay-card">
          <div class="dialog-box" style="text-align:center;">
            <div class="eyebrow">LAST ONE FLOATING</div>
            <h2 class="dialog-title">${w ? escapeHtml(w.name) + ' WINS!' : 'GAME OVER'}</h2>
            <div class="victory-podium">
              ${w ? renderBuddySvg(w.buddy, 76) : ''}
              ${ratingNote}
            </div>
            <ul class="standings-list">
              ${sorted.map((p, i) => `
                <li>
                  <span>#${i + 1} ${escapeHtml(p.name)}</span>
                  <span style="color:var(--color-lumen-cyan);">${p.passes} ${p.passes === 1 ? 'pass' : 'passes'} · ${p.score} pts</span>
                </li>
              `).join('')}
            </ul>
            <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
              ${engine.isHost ? `
                <button class="ds-begin-btn" id="btn-play-again" style="width:auto; padding:10px 26px;">▶ PLAY AGAIN</button>
                <button class="btn-flat" id="btn-back-waiting">ROOM SETTINGS</button>
              ` : `<div class="pf-caption" style="font-size:18px;">Waiting for host to rematch…</div>`}
              <button class="btn-flat" id="btn-victory-lobby">LEAVE ROOM</button>
            </div>
          </div>
        </div>
      `;
      const pa = ov.querySelector('#btn-play-again');
      if (pa) pa.onclick = () => engine.startMatch();
      const bw = ov.querySelector('#btn-back-waiting');
      if (bw) bw.onclick = () => engine.returnToLobby();
      ov.querySelector('#btn-victory-lobby').onclick = onLeave;
    } else {
      ov.innerHTML = '';
    }
  };

  return {
    update(state) {
      latestState = state;
      if (state.phase === 'lobby') {
        renderWaitingLobby(state);
      } else {
        renderArena(state);
      }
      renderedPhase = state.phase;
    },
    destroy() {
      stopFuseDisplayTimer();
      clearTimeout(typingDebounce);
      clearTimeout(hintDebounce);
    }
  };
}
