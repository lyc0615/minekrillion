import { BUDDIES, renderBuddySvg } from '../data/buddies.js';
import { ALL_PROMPTS, TOTAL_ANSWERS } from '../data/prompts.js';
import { renderPufferStage } from './puffer.js';
import { getBrowserRating } from '../game/engine.js';
import { sanitizeRoomCode } from '../net/transport.js';

const TABLE_SIZES = [
  { id: '2', label: '1V1', max: 2, caption: '2 players · quick duel' },
  { id: '3', label: '3S',  max: 3, caption: '3 players' },
  { id: '6', label: '4–6', max: 6, caption: '4 to 6 players' },
  { id: '10', label: '8–10', max: 10, caption: '8 to 10 players' }
];

const PRACTICE_TABLES = [
  { code: 'PHYS', host: 'IAL Physics U1',  pack: 'physics',    max: 4, info: '4P · Physics Unit 1' },
  { code: 'CHEM', host: 'IAL Chem U1',     pack: 'chemistry',  max: 4, info: '4P · Chemistry Unit 1' },
  { code: 'BIOL', host: 'IAL Biology U1',  pack: 'biology',    max: 4, info: '4P · Biology Unit 1' },
  { code: 'SCIE', host: 'All Science Mix', pack: 'all',        max: 6, info: '6P · General & IAL U1' },
  { code: 'ERTH', host: 'Earth & Space',   pack: 'earth',      max: 6, info: '6P · Earth & Space' },
  { code: 'LABX', host: 'Lab & Scientists',pack: 'lab',        max: 6, info: '6P · Lab & Scientists' },
  { code: 'CHAL', host: 'Science Twists',  pack: 'challenges', max: 6, info: '6P · Challenges' }
];

export function renderLobbyView(container, {
  profile,
  localRooms = [],
  inviteCode = null,
  onProfileChange,
  onHostRoom,
  onJoinCode,
  onPlayBots,
  onOpenDaily,
  onOpenHowToPlay,
  onOpenCodex,
  onDismissInvite
}) {
  let selectedSize = '6';
  let privacy = 'private'; // 'private' | 'public'
  let nameError = '';
  let codeError = '';

  const rating = getBrowserRating();

  const validateName = () => {
    const clean = (profile.name || '').trim();
    if (!clean || clean.length > 16 || /[<>]|[\u0000-\u001f\u007f]/.test(clean)) {
      nameError = '1 to 16 characters (no < or >)';
      const errEl = container.querySelector('#name-err');
      if (errEl) errEl.textContent = nameError;
      container.querySelector('#player-name')?.focus();
      return false;
    }
    nameError = '';
    const errEl = container.querySelector('#name-err');
    if (errEl) errEl.textContent = '';
    return true;
  };

  const renderRoomsHtml = () => {
    const liveRows = localRooms.map(r => `
      <button class="pf-room-row" data-join-live="${r.code}">
        <span class="pf-room-code">${r.code}</span>
        <span class="pf-room-info">
          <div class="pf-room-host">${escapeHtml(r.hostName)}</div>
          <div class="pf-room-meta">
            ${r.players}/${r.maxPlayers} · <span class="${r.phase === 'lobby' ? 'is-live' : 'is-playing'}">${r.phase === 'lobby' ? 'IN THE LOBBY' : 'PLAYING'}</span>
          </div>
        </span>
        <span class="pf-room-join">${r.players >= r.maxPlayers ? 'FULL' : 'JOIN ▸'}</span>
      </button>
    `).join('');

    const practiceRows = PRACTICE_TABLES.map(t => `
      <button class="pf-room-row" data-practice-pack="${t.pack}" data-practice-max="${t.max}">
        <span class="pf-room-code">${t.code}</span>
        <span class="pf-room-info">
          <div class="pf-room-host">${t.host}</div>
          <div class="pf-room-meta">${t.info} · BOT TABLE</div>
        </span>
        <span class="pf-room-join">PLAY ▸</span>
      </button>
    `).join('');

    return liveRows + practiceRows;
  };

  container.innerHTML = `
    <main class="pf-lobby-page">
      <header class="pf-lobby-hero">
        <div class="eyebrow">S · C · I · K · R · I · L · L · I · O · N</div>
        <h1 class="ds-title">PUFFER PARTY</h1>
        <p class="pf-lobby-tagline">pass the puffer · don't let it pop on you</p>
        <p class="pf-lobby-subtitle">
          General Science multiplayer trivia up to IAL Unit 1. Name a rare element, law, or organelle and pass the puffer before it pops. Last one floating wins.
        </p>
      </header>

      ${inviteCode ? `
        <div class="invite-banner" id="invite-banner">
          <div>INVITED TO ROOM <strong>${escapeHtml(inviteCode)}</strong></div>
          <div style="display:flex; gap:8px;">
            <button class="ds-dive-btn" id="btn-join-invite">JOIN ${escapeHtml(inviteCode)}</button>
            <button class="btn-flat" id="btn-dismiss-invite">×</button>
          </div>
        </div>
      ` : ''}

      <div class="pf-door-cols">
        <!-- LEFT COLUMN: Player, Play Now, Host, Join by Code -->
        <div class="pf-col">
          <section class="pf-panel" aria-label="Player setup">
            <div class="pf-panel-head">
              <h2>WHO'S PLAYING</h2>
              <button class="pf-link-btn" id="btn-howto">HOW TO PLAY</button>
            </div>
            <label class="field-label" for="player-name">YOUR NAME</label>
            <input
              id="player-name"
              class="ds-input"
              maxlength="16"
              autocomplete="nickname"
              placeholder="your nickname"
              value="${escapeHtml(profile.name)}"
            />
            <div class="pf-err" id="name-err">${nameError}</div>

            <div class="field-label" style="margin-top:8px;">YOUR BUDDY</div>
            <div class="pf-keys" role="radiogroup" aria-label="Science buddy">
              ${BUDDIES.map(b => `
                <button
                  type="button"
                  class="pf-key ${profile.buddy === b.id ? 'is-selected' : ''}"
                  data-buddy="${b.id}"
                  role="radio"
                  aria-checked="${profile.buddy === b.id}"
                  title="${b.name}"
                >
                  ${renderBuddySvg(b.id, 38)}
                  <span>${b.name.split(' ')[0]}</span>
                </button>
              `).join('')}
            </div>
          </section>

          <section class="pf-panel" aria-label="Quick play">
            <div class="pf-panel-head">
              <h3>PLAY NOW</h3>
              <span class="meta-pill meta-pill--cyan">RATING ${rating}</span>
            </div>
            <div class="field-label">TABLE SIZE</div>
            <div class="pf-sizes" role="radiogroup" aria-label="Table size">
              ${TABLE_SIZES.map(sz => `
                <button
                  type="button"
                  class="pf-size ${sz.id === selectedSize ? 'is-checked' : ''}"
                  data-size="${sz.id}"
                  role="radio"
                  aria-checked="${sz.id === selectedSize}"
                >${sz.label}</button>
              `).join('')}
            </div>
            <div class="pf-caption" id="size-caption">4 to 6 players</div>

            <div class="pf-modes">
              <div class="pf-mode-col">
                <button class="ds-begin-btn ds-begin-btn--compact" id="btn-play-bots">▶ PLAY BOTS ◀</button>
                <div class="pf-caption">moves your rating</div>
              </div>
              <div class="pf-mode-col">
                <button class="ds-begin-btn ds-begin-btn--compact ds-begin-btn--muted" id="btn-open-daily">DAILY DIVE</button>
                <div class="pf-caption">7 prompts · 25s clock</div>
              </div>
            </div>
          </section>

          <section class="pf-panel" aria-label="Host a room">
            <div class="pf-panel-head">
              <h3>HOST</h3>
            </div>
            <button class="ds-begin-btn ds-begin-btn--muted" id="btn-host-room">▼ HOST A ROOM ▼</button>
            <div class="pf-host-row">
              <button type="button" class="btn-flat ${privacy === 'public' ? 'btn-flat--active' : ''}" id="btn-privacy-toggle" aria-pressed="false">
                PRIVATE · CODE ONLY
              </button>
              <span class="pf-caption" id="privacy-hint" style="margin:0;">friends join with the code</span>
            </div>
          </section>

          <section class="pf-panel" aria-label="Join by room code">
            <div class="pf-panel-head">
              <h3>JOIN BY CODE</h3>
            </div>
            <div class="pf-join-row">
              <input
                id="join-code-input"
                class="ds-input ds-input--code"
                maxlength="120"
                placeholder="ATOM"
                value="${inviteCode ? escapeHtml(inviteCode) : ''}"
                aria-label="4-letter room code"
              />
              <button class="ds-dive-btn" id="btn-join-code" ${inviteCode ? '' : 'disabled'}>JOIN</button>
            </div>
            <div class="pf-err" id="code-err">${codeError}</div>
          </section>
        </div>

        <!-- CENTER COLUMN: Sleeping Custom Puffer -->
        <div class="pf-center-stage">
          ${renderPufferStage({ mode: 'sleep', size: 176 })}
          <div class="pf-center-hint">${ALL_PROMPTS.length} science categories · ${TOTAL_ANSWERS.toLocaleString()}+ answers</div>
          <div class="pf-center-pills">
            <span class="meta-pill meta-pill--cyan">NO SIGN-UP</span>
            <span class="meta-pill">2–16 PLAYERS</span>
            <span class="meta-pill">LIVE TIMER</span>
          </div>
        </div>

        <!-- RIGHT COLUMN: Rooms & Practice Tables -->
        <div class="pf-col">
          <section class="pf-panel" aria-label="Rooms and practice tables">
            <div class="pf-panel-head">
              <h3>ROOMS &amp; TABLES</h3>
              <span class="pf-caption" style="margin:0;" id="rooms-count">${localRooms.length + PRACTICE_TABLES.length}</span>
            </div>
            <div class="pf-rooms" id="rooms-list">
              ${renderRoomsHtml()}
            </div>
            <button class="btn-flat" id="btn-open-codex" style="width:100%; margin-top:10px;">
              BROWSE ALL ${ALL_PROMPTS.length} CATEGORIES
            </button>
          </section>
        </div>
      </div>

      <footer class="pf-lobby-footer">
        <span>SCIKRILLION · GENERAL SCIENCE TO IAL UNIT 1</span>
        <span>·</span>
        <span>SHARE A 4-LETTER CODE OR INVITE LINK TO PLAY ONLINE</span>
      </footer>
    </main>
  `;

  // Wire events
  const nameInput = container.querySelector('#player-name');
  nameInput.addEventListener('input', () => {
    profile.name = nameInput.value;
    onProfileChange(profile);
    if (nameError) validateName();
  });

  container.querySelectorAll('[data-buddy]').forEach(btn => {
    btn.onclick = () => {
      profile.buddy = btn.dataset.buddy;
      onProfileChange(profile);
      container.querySelectorAll('[data-buddy]').forEach(b => {
        const active = b.dataset.buddy === profile.buddy;
        b.classList.toggle('is-selected', active);
        b.setAttribute('aria-checked', String(active));
      });
    };
  });

  container.querySelectorAll('[data-size]').forEach(btn => {
    btn.onclick = () => {
      selectedSize = btn.dataset.size;
      const meta = TABLE_SIZES.find(x => x.id === selectedSize);
      container.querySelector('#size-caption').textContent = meta?.caption || '';
      container.querySelectorAll('[data-size]').forEach(b => {
        const active = b.dataset.size === selectedSize;
        b.classList.toggle('is-checked', active);
        b.setAttribute('aria-checked', String(active));
      });
    };
  });

  const privacyBtn = container.querySelector('#btn-privacy-toggle');
  const privacyHint = container.querySelector('#privacy-hint');
  privacyBtn.onclick = () => {
    privacy = privacy === 'private' ? 'public' : 'private';
    const isPub = privacy === 'public';
    privacyBtn.textContent = isPub ? 'PUBLIC · LISTED' : 'PRIVATE · CODE ONLY';
    privacyBtn.classList.toggle('btn-flat--active', isPub);
    privacyBtn.setAttribute('aria-pressed', String(isPub));
    privacyHint.textContent = isPub ? 'listed for open tabs' : 'friends join with the code';
  };

  container.querySelector('#btn-howto').onclick = onOpenHowToPlay;
  container.querySelector('#btn-open-codex').onclick = onOpenCodex;
  container.querySelector('#btn-open-daily').onclick = onOpenDaily;

  container.querySelector('#btn-play-bots').onclick = () => {
    if (!validateName()) return;
    const max = Number(selectedSize) || 6;
    onPlayBots({ maxPlayers: max, pack: 'all' });
  };

  container.querySelector('#btn-host-room').onclick = () => {
    if (!validateName()) return;
    const max = Number(selectedSize) || 6;
    onHostRoom({ maxPlayers: max, privacy });
  };

  const codeInput = container.querySelector('#join-code-input');
  const joinBtn = container.querySelector('#btn-join-code');
  codeInput.addEventListener('input', () => {
    codeInput.value = sanitizeRoomCode(codeInput.value);
    joinBtn.disabled = codeInput.value.length < 4;
    container.querySelector('#code-err').textContent = '';
  });

  const triggerJoin = (code) => {
    if (!validateName()) return;
    const clean = sanitizeRoomCode(code);
    if (clean.length !== 4) {
      container.querySelector('#code-err').textContent = 'Enter a 4-letter room code';
      return;
    }
    onJoinCode(clean);
  };

  joinBtn.onclick = () => triggerJoin(codeInput.value);
  codeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') triggerJoin(codeInput.value);
  });

  const inviteBtn = container.querySelector('#btn-join-invite');
  if (inviteBtn) inviteBtn.onclick = () => triggerJoin(inviteCode);
  const dismissInvite = container.querySelector('#btn-dismiss-invite');
  if (dismissInvite) dismissInvite.onclick = () => onDismissInvite();

  const wireRoomRows = () => {
    container.querySelectorAll('[data-join-live]').forEach(btn => {
      btn.onclick = () => triggerJoin(btn.dataset.joinLive);
    });
    container.querySelectorAll('[data-practice-pack]').forEach(btn => {
      btn.onclick = () => {
        if (!validateName()) return;
        onPlayBots({
          maxPlayers: Number(btn.dataset.practiceMax) || 4,
          pack: btn.dataset.practicePack || 'all'
        });
      };
    });
  };
  wireRoomRows();

  return {
    updateLocalRooms(rooms) {
      localRooms = rooms;
      const list = container.querySelector('#rooms-list');
      const count = container.querySelector('#rooms-count');
      if (list) {
        list.innerHTML = renderRoomsHtml();
        wireRoomRows();
      }
      if (count) count.textContent = String(localRooms.length + PRACTICE_TABLES.length);
    }
  };
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
