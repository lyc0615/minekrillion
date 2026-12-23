import { ALL_PROMPTS, PACKS } from '../data/prompts.js';
import { renderPufferThumb } from './puffer.js';

function el(html) {
  const wrap = document.createElement('div');
  wrap.innerHTML = html.trim();
  return wrap.firstElementChild;
}

export function closeModals() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

function mountModal(node, onClose = null) {
  const root = document.getElementById('modal-root');
  root.innerHTML = '';
  const overlay = document.createElement('div');
  overlay.className = 'overlay-card';
  overlay.appendChild(node);

  const dismiss = () => {
    closeModals();
    if (onClose) onClose();
  };

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) dismiss();
  });
  overlay.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', dismiss);
  });

  const onKey = (e) => {
    if (e.key === 'Escape') {
      document.removeEventListener('keydown', onKey);
      dismiss();
    }
  };
  document.addEventListener('keydown', onKey);

  root.appendChild(overlay);
  return { overlay, dismiss };
}

export function openMenuModal({ currentRoute, onNavigate, onOpenHowToPlay, onOpenSettings, onOpenCodex }) {
  const box = el(`
    <div class="dialog-box" role="dialog" aria-modal="true" aria-label="Menu">
      <div class="dialog-head">
        <div>
          <div class="eyebrow">SCIKRILLION</div>
          <h2 class="dialog-title">MENU</h2>
        </div>
        <button class="dialog-close" data-close aria-label="Close">×</button>
      </div>
      <div class="field-label">DIVE IN</div>
      <div class="menu-grid">
        <button class="menu-tile ${currentRoute === 'party' ? 'is-active' : ''}" id="nav-party">
          <span class="sym">${renderPufferThumb(24)}</span>
          <span>Puffer Party</span>
        </button>
        <button class="menu-tile ${currentRoute === 'daily' ? 'is-active' : ''}" id="nav-daily">
          <span class="sym">⚗</span>
          <span>Daily Dive</span>
        </button>
        <button class="menu-tile" id="nav-codex">
          <span class="sym">▤</span>
          <span>Pack Codex</span>
        </button>
        <button class="menu-tile" id="nav-howto">
          <span class="sym">?</span>
          <span>How to Play</span>
        </button>
        <button class="menu-tile" id="nav-settings">
          <span class="sym">⚙</span>
          <span>Settings</span>
        </button>
      </div>
      <div class="menu-footer-sign">one in a scikrillion.</div>
    </div>
  `);

  const { dismiss } = mountModal(box);
  box.querySelector('#nav-party').onclick = () => { dismiss(); onNavigate('party'); };
  box.querySelector('#nav-daily').onclick = () => { dismiss(); onNavigate('daily'); };
  box.querySelector('#nav-codex').onclick = () => { dismiss(); onOpenCodex(); };
  box.querySelector('#nav-howto').onclick = () => { dismiss(); onOpenHowToPlay(); };
  box.querySelector('#nav-settings').onclick = () => { dismiss(); onOpenSettings(); };
}

export function openHowToPlayModal() {
  const box = el(`
    <div class="dialog-box" role="dialog" aria-modal="true" aria-label="How to play Puffer Party">
      <div class="dialog-head">
        <div>
          <div class="eyebrow">PUFFER PARTY</div>
          <h2 class="dialog-title">HOW TO PLAY</h2>
        </div>
        <button class="dialog-close" data-close aria-label="Close">×</button>
      </div>
      <ol class="htp-list">
        <li>
          <span class="htp-num">1</span>
          <span>Answer the science prompt (up to IAL Unit 1) before the puffer explodes! Watch the live explosion fuse timer — hosts can customize min/max fuse length, turn time, or switch to classic hidden mode.</span>
        </li>
        <li>
          <span class="htp-num">2</span>
          <span>Every valid answer earns rarity points toward an extra heart (100 pts by default, customizable by host up to max 5 hearts). Close spellings show a <strong>Did you mean</strong> hint — press <strong>Tab</strong> or click to fill (never auto-submitted).</span>
        </li>
        <li>
          <span class="htp-num">3</span>
          <span>No reusing answers for the current question. Last player floating wins!</span>
        </li>
      </ol>
      <button class="ds-begin-btn" style="width:auto; padding:10px 28px 8px;" data-close>GOT IT</button>
    </div>
  `);
  mountModal(box);
}

export function openSettingsModal({ settings, onChange }) {
  const s = { ...settings };
  const box = el(`
    <div class="dialog-box" role="dialog" aria-modal="true" aria-label="Settings">
      <div class="dialog-head">
        <div>
          <div class="eyebrow">SCIKRILLION</div>
          <h2 class="dialog-title">SETTINGS</h2>
        </div>
        <button class="dialog-close" data-close aria-label="Close">×</button>
      </div>

      <div class="setting-row">
        <div>
          <div>Sound Effects</div>
          <div class="desc">Retro 8-bit pops, chimes, and fanfares</div>
        </div>
        <button class="btn-flat ${s.sfx ? 'btn-flat--active' : ''}" id="set-sfx">${s.sfx ? 'ON' : 'OFF'}</button>
      </div>

      <div class="setting-row">
        <div>
          <div>CRT Scanlines</div>
          <div class="desc">Subtle horizontal ocean monitor scanlines</div>
        </div>
        <button class="btn-flat ${s.crt ? 'btn-flat--active' : ''}" id="set-crt">${s.crt ? 'ON' : 'OFF'}</button>
      </div>

      <div class="setting-row">
        <div>
          <div>Reduced Motion</div>
          <div class="desc">Calm animations & static ocean reef</div>
        </div>
        <button class="btn-flat ${s.reducedMotion ? 'btn-flat--active' : ''}" id="set-motion">${s.reducedMotion ? 'ON' : 'OFF'}</button>
      </div>

      <div style="margin-top:14px;">
        <label class="field-label" for="set-peer-host">Optional Custom Signaling Host (leave blank for default)</label>
        <input class="ds-input" id="set-peer-host" placeholder="default cloud broker" value="${s.peerHost || ''}" />
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:8px;">
          <input class="ds-input" id="set-peer-port" placeholder="port (443)" value="${s.peerPort || ''}" />
          <input class="ds-input" id="set-peer-path" placeholder="path (/)" value="${s.peerPath || ''}" />
        </div>
      </div>

      <div style="margin-top:18px; display:flex; gap:10px;">
        <button class="ds-dive-btn ds-dive-btn--cyan" id="set-save">SAVE</button>
        <button class="btn-flat" data-close>CLOSE</button>
      </div>
    </div>
  `);

  const { dismiss } = mountModal(box);
  const toggle = (id, key) => {
    const btn = box.querySelector(id);
    btn.onclick = () => {
      s[key] = !s[key];
      btn.textContent = s[key] ? 'ON' : 'OFF';
      btn.classList.toggle('btn-flat--active', s[key]);
      onChange({ ...s });
    };
  };
  toggle('#set-sfx', 'sfx');
  toggle('#set-crt', 'crt');
  toggle('#set-motion', 'reducedMotion');

  box.querySelector('#set-save').onclick = () => {
    s.peerHost = box.querySelector('#set-peer-host').value.trim();
    s.peerPort = box.querySelector('#set-peer-port').value.trim();
    s.peerPath = box.querySelector('#set-peer-path').value.trim();
    onChange({ ...s });
    dismiss();
  };
}

export function openCodexModal() {
  let activePack = 'all';
  const box = el(`
    <div class="dialog-box" role="dialog" aria-modal="true" aria-label="Pack Codex" style="width:min(680px, 100%);">
      <div class="dialog-head">
        <div>
          <div class="eyebrow">${ALL_PROMPTS.length} SCIENCE &amp; IAL U1 CATEGORIES</div>
          <h2 class="dialog-title">PACK CODEX</h2>
        </div>
        <button class="dialog-close" data-close aria-label="Close">×</button>
      </div>
      <div class="codex-tabs" id="codex-tabs">
        ${PACKS.map(p => `<button class="btn-flat ${p.id === activePack ? 'btn-flat--active' : ''}" data-pack="${p.id}">${p.short}</button>`).join('')}
      </div>
      <div class="codex-list" id="codex-list"></div>
    </div>
  `);

  const renderList = () => {
    const items = activePack === 'all' ? ALL_PROMPTS : ALL_PROMPTS.filter(p => p.pack === activePack);
    box.querySelector('#codex-list').innerHTML = items.map(p => {
      const sample = p.answers.filter(x => x.tier === 'plankton').slice(0, 3).map(x => x.name).join(', ');
      return `
        <div class="codex-item">
          <div class="q">${p.prompt}</div>
          <div class="m">${p.pack.toUpperCase()} · ${p.answers.length} valid answers · Common: ${sample}</div>
        </div>
      `;
    }).join('');
  };

  box.querySelectorAll('[data-pack]').forEach(btn => {
    btn.onclick = () => {
      activePack = btn.dataset.pack;
      box.querySelectorAll('[data-pack]').forEach(b => b.classList.toggle('btn-flat--active', b.dataset.pack === activePack));
      renderList();
    };
  });

  renderList();
  mountModal(box);
}
