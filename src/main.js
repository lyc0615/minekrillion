import '@fontsource/vt323/400.css';
import './styles/main.css';
import { BackgroundCanvas } from './ui/background.js';
import { sfx } from './audio/sfx.js';
import { RoomTransport, sanitizeRoomCode } from './net/transport.js';
import { PufferPartyEngine } from './game/engine.js';
import { renderLobbyView } from './ui/lobby.js';
import { createRoomView } from './ui/room.js';
import { createDailyView } from './ui/dailyView.js';
import {
  openMenuModal,
  openHowToPlayModal,
  openSettingsModal,
  openCodexModal,
  closeModals
} from './ui/modals.js';

import { BUDDY_MAP } from './data/buddies.js';

const PROFILE_KEY = 'scikrillion_profile';
const TAB_ID_KEY = 'scikrillion_tab_id';
const SETTINGS_KEY = 'scikrillion_settings';

function getTabPlayerId() {
  try {
    let tid = sessionStorage.getItem(TAB_ID_KEY);
    if (!tid) {
      tid = 'u_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      sessionStorage.setItem(TAB_ID_KEY, tid);
    }
    return tid;
  } catch {
    return 'u_' + Math.random().toString(36).slice(2, 10);
  }
}

function loadProfile() {
  const id = getTabPlayerId();
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}');
    const buddy = typeof p.buddy === 'string' && BUDDY_MAP[p.buddy] ? p.buddy : 'atom';
    return {
      id,
      name: typeof p.name === 'string' ? p.name : '',
      buddy
    };
  } catch {
    return {
      id,
      name: '',
      buddy: 'atom'
    };
  }
}

function saveProfile(p) {
  localStorage.setItem(PROFILE_KEY, JSON.stringify({ name: p.name, buddy: p.buddy }));
}

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    return {
      sfx: s.sfx !== false,
      crt: s.crt !== false,
      reducedMotion: !!s.reducedMotion,
      peerHost: s.peerHost || '',
      peerPort: s.peerPort || '',
      peerPath: s.peerPath || ''
    };
  } catch {
    return { sfx: true, crt: true, reducedMotion: false, peerHost: '', peerPort: '', peerPath: '' };
  }
}

function saveSettings(s) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

function toast(text) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 2600);
}

// App State
const appEl = document.getElementById('app');
const bgCanvas = new BackgroundCanvas(document.getElementById('bg-canvas'));
const crtOverlay = document.getElementById('crt-overlay');

let profile = loadProfile();
saveProfile(profile);
let settings = loadSettings();

function applyVisualSettings() {
  sfx.setMuted(!settings.sfx);
  crtOverlay.classList.toggle('is-off', !settings.crt);
  bgCanvas.setReducedMotion(settings.reducedMotion);
}
applyVisualSettings();
bgCanvas.start();

let route = 'party'; // 'party' | 'room' | 'daily'
let activeTransport = null;
let activeEngine = null;
let activeView = null;
let dirCleanup = null;
let localRooms = [];

// Read ?room=XXXX invite link parameter if present
const urlParams = new URLSearchParams(window.location.search);
let pendingInvite = sanitizeRoomCode(urlParams.get('room') || '');
if (pendingInvite.length !== 4) pendingInvite = null;

// Floating Krillion Corner Chrome (Hamburger Menu + Sound/Settings/Help)
function mountChrome() {
  const menuBtn = document.createElement('button');
  menuBtn.className = 'top-left-btn';
  menuBtn.id = 'btn-open-menu';
  menuBtn.setAttribute('aria-label', 'Open menu');
  menuBtn.innerHTML = `<span class="bar"></span><span class="bar"></span><span class="bar"></span>`;
  menuBtn.onclick = () => {
    sfx.click();
    openMenuModal({
      currentRoute: route === 'room' ? 'party' : route,
      onNavigate: (target) => {
        if (target === 'daily') showDaily();
        else showLobby();
      },
      onOpenHowToPlay: openHowToPlayModal,
      onOpenCodex: openCodexModal,
      onOpenSettings: () => openSettingsModal({
        settings,
        onChange: (next) => {
          settings = next;
          saveSettings(settings);
          applyVisualSettings();
          syncMuteBtn();
        }
      })
    });
  };
  document.body.appendChild(menuBtn);

  const stack = document.createElement('div');
  stack.className = 'top-right-stack';
  stack.innerHTML = `
    <button class="icon-sq-btn" id="btn-mute-toggle" aria-label="Toggle sound" title="Sound">♪</button>
    <button class="icon-sq-btn" id="btn-quick-settings" aria-label="Open settings" title="Settings">⚙</button>
    <button class="icon-sq-btn" id="btn-quick-help" aria-label="How to play" title="How to Play">?</button>
  `;
  document.body.appendChild(stack);

  const muteBtn = stack.querySelector('#btn-mute-toggle');
  window.__syncMuteBtn = () => {
    const muted = sfx.isMuted();
    muteBtn.textContent = muted ? '✕' : '♪';
    muteBtn.classList.toggle('is-muted', muted);
  };
  window.__syncMuteBtn();

  muteBtn.onclick = () => {
    const muted = sfx.toggle();
    settings.sfx = !muted;
    saveSettings(settings);
    window.__syncMuteBtn();
  };
  stack.querySelector('#btn-quick-settings').onclick = () => {
    sfx.click();
    openSettingsModal({
      settings,
      onChange: (next) => {
        settings = next;
        saveSettings(settings);
        applyVisualSettings();
        window.__syncMuteBtn();
      }
    });
  };
  stack.querySelector('#btn-quick-help').onclick = () => {
    sfx.click();
    openHowToPlayModal();
  };
}
function syncMuteBtn() { window.__syncMuteBtn?.(); }

function teardownActive() {
  if (activeView?.destroy) activeView.destroy();
  activeView = null;
  if (activeEngine) {
    activeEngine.destroy();
    activeEngine = null;
  }
  if (activeTransport) {
    activeTransport.destroy();
    activeTransport = null;
  }
  if (dirCleanup) {
    dirCleanup();
    dirCleanup = null;
  }
}

function handleGameEvent(evt) {
  if (!evt) return;
  switch (evt.type) {
    case 'pass':
      if (evt.gainedHeart) sfx.heart();
      else sfx.pass(evt.tier);
      break;
    case 'reject':
      if (evt.playerId === profile.id) sfx.wrong();
      break;
    case 'puff':
      sfx.puff(evt.stage);
      break;
    case 'pop':
      sfx.pop();
      break;
    case 'countdown':
      sfx.tick(evt.value === 1);
      break;
    case 'fuse_tick':
      sfx.tick(true);
      break;
    case 'win':
      sfx.win();
      break;
    case 'shift':
      toast('PROMPT SHIFT! New category!');
      break;
    case 'toast':
      toast(evt.text);
      break;
    case 'kicked':
      toast('You were removed from the room.');
      showLobby();
      break;
    default:
      break;
  }
}

function showLobby() {
  teardownActive();
  closeModals();
  route = 'party';
  document.body.classList.remove('surface-mode');
  bgCanvas.setTheme('reef');
  window.scrollTo(0, 0);

  const view = renderLobbyView(appEl, {
    profile,
    localRooms,
    inviteCode: pendingInvite,
    onProfileChange: (next) => {
      profile = { ...profile, ...next };
      saveProfile(profile);
    },
    onHostRoom: ({ maxPlayers, privacy }) => {
      sfx.click();
      enterRoom({ role: 'host', maxPlayers, privacy });
    },
    onJoinCode: (code) => {
      sfx.click();
      pendingInvite = null;
      enterRoom({ role: 'guest', code });
    },
    onPlayBots: ({ maxPlayers, pack }) => {
      sfx.click();
      enterRoom({ role: 'host', maxPlayers, pack, privacy: 'private', isBotMatch: true, autoStartBots: true });
    },
    onOpenDaily: () => {
      sfx.click();
      showDaily();
    },
    onOpenHowToPlay: openHowToPlayModal,
    onOpenCodex: openCodexModal,
    onDismissInvite: () => {
      pendingInvite = null;
      const u = new URL(window.location.href);
      u.searchParams.delete('room');
      window.history.replaceState({}, '', u.toString());
      showLobby();
    }
  });

  dirCleanup = RoomTransport.listenLocalDirectory((rooms) => {
    localRooms = rooms;
    view.updateLocalRooms(rooms);
  });
}

function enterRoom({ role, code = null, maxPlayers = 6, pack = 'all', privacy = 'private', isBotMatch = false, autoStartBots = false }) {
  teardownActive();
  closeModals();
  route = 'room';
  document.body.classList.remove('surface-mode');
  bgCanvas.setTheme('reef');
  window.scrollTo(0, 0);

  const localPlayer = {
    id: profile.id,
    name: profile.name.trim() || 'Scientist',
    buddy: profile.buddy || 'atom'
  };

  let engine = null;
  let roomView = null;

  const transport = new RoomTransport({
    role,
    code,
    playerId: localPlayer.id,
    onStatus: (st) => engine?.handleStatus(st),
    onMessage: (msg, from) => engine?.handleMessage(msg, from),
    onPeerJoin: (peerId) => engine?.handlePeerJoin(peerId),
    onPeerLeave: (peerId) => engine?.handlePeerLeave(peerId)
  });

  engine = new PufferPartyEngine({
    transport,
    localPlayer,
    initialSettings: { maxPlayers, pack, privacy, isBotMatch },
    onState: (snap) => roomView?.update(snap),
    onEvent: handleGameEvent
  });

  roomView = createRoomView(appEl, {
    engine,
    localPlayerId: localPlayer.id,
    onLeave: () => {
      sfx.click();
      showLobby();
    },
    onToast: toast
  });

  activeTransport = transport;
  activeEngine = engine;
  activeView = roomView;

  if (role === 'host') {
    engine.emitSnapshot(false);
    if (autoStartBots) {
      engine.fillWithBots(maxPlayers);
      engine.startMatch();
    } else {
      transport.startHost();
    }
  } else {
    roomView.update(engine.state);
    transport.connectGuest();
  }
}

function showDaily() {
  teardownActive();
  closeModals();
  route = 'daily';
  document.body.classList.add('surface-mode');
  bgCanvas.setTheme('surface');
  window.scrollTo(0, 0);

  activeView = createDailyView(appEl, {
    onBackToParty: () => {
      sfx.click();
      showLobby();
    },
    onToast: toast
  });
}

mountChrome();
showLobby();
