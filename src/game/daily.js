import { ALL_PROMPTS, PROMPT_MAP, TIER_META } from '../data/prompts.js';
import { matchAnswer } from './matcher.js';

const DAILY_STORAGE_KEY = 'scikrillion_daily_history';

export const TIER_ORDER = ['krillion', 'deepcut', 'rare', 'schooler', 'tooclever', 'plankton'];

export const TIER_FLAVOR = {
  miss:      'No hit — you stayed floating on the surface.',
  plankton:  'Safe & textbook! Everyone had that one in their notes.',
  tooclever: 'Cheeky pick — turns out plenty of scientists think alike!',
  schooler:  'Solid dive past the shallow reef.',
  rare:      'Nice cut! Most students missed that one.',
  deepcut:   'Deep cut! Straight into the abyssal lab!',
  krillion:  'ONE IN A KRILLION! Nobel-worthy legend!'
};

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTodayKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDiveNumber(dateKey = getTodayKey()) {
  const start = new Date('2026-07-15T00:00:00Z').getTime();
  const cur = new Date(`${dateKey}T00:00:00Z`).getTime();
  return Math.max(1, Math.floor((cur - start) / 86400000) + 1);
}

export function getDailyPrompts(dateKey = getTodayKey()) {
  const rng = mulberry32(hashString(`scikrillion-daily-${dateKey}`));
  const pool = [...ALL_PROMPTS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 7);
}

export function getDepthBand(totalPoints) {
  if (totalPoints >= 480) return { label: 'ONE IN A KRILLION', zone: 'HADAL TRENCH' };
  if (totalPoints >= 360) return { label: 'DEEP CUT DIVER',    zone: 'ABYSSAL PLAIN' };
  if (totalPoints >= 240) return { label: 'RARE EXPLORER',     zone: 'MIDNIGHT ZONE' };
  if (totalPoints >= 140) return { label: 'SCHOOLER',          zone: 'TWILIGHT ZONE' };
  return                         { label: 'PLANKTON',          zone: 'SUNLIGHT ZONE' };
}

export function groupAnswersByTier(promptObj) {
  if (!promptObj) return [];
  return TIER_ORDER.map(tier => {
    const entries = promptObj.answers
      .map((ans, idx) => ({ name: ans.name, canonicalId: `${promptObj.id}:${idx}` }))
      .filter((_, i) => promptObj.answers[i].tier === tier);
    return {
      tier,
      meta: TIER_META[tier],
      items: entries
    };
  }).filter(g => g.items.length > 0);
}

export function resolvePromptForResult(res) {
  if (!res) return null;
  if (res.promptId && PROMPT_MAP[res.promptId]) return PROMPT_MAP[res.promptId];
  return ALL_PROMPTS.find(p => p.prompt === res.prompt) || null;
}

export function getDailyHistory() {
  try {
    return JSON.parse(localStorage.getItem(DAILY_STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

export function saveDailyResult(dateKey, results, totalPoints) {
  const history = getDailyHistory();
  history[dateKey] = { dateKey, results, totalPoints, ts: Date.now() };
  localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(history));
}

export function buildDailyShareCard(dateKey, results, totalPoints) {
  const num = getDiveNumber(dateKey);
  const meters = totalPoints * 10;
  const emojis = results.map(r => TIER_META[r.tier]?.badge || '⬜').join('');
  const band = getDepthBand(totalPoints);
  return `SciKrillion #${num} · ${meters}m (${totalPoints} pts)\n${emojis}\n${band.label} · ${band.zone}`;
}

export function makeDailyMiss(rawInput = '') {
  return {
    valid: false,
    tier: 'miss',
    points: 0,
    displayName: '—',
    rawInput: String(rawInput ?? '').trim(),
    canonicalId: null,
    reason: 'miss',
    suggestions: []
  };
}

export function scoreDailyAnswer(promptObj, inputText) {
  const rawInput = String(inputText ?? '').trim();
  const match = matchAnswer(promptObj, rawInput, { fuzzyMode: 'lenient' });
  if (!match.matched) {
    return {
      valid: false,
      tier: 'miss',
      points: 0,
      displayName: rawInput || '—',
      rawInput,
      canonicalId: null,
      reason: match.reason || 'not_found',
      suggestions: match.suggestions || []
    };
  }
  return {
    valid: true,
    tier: match.tier,
    points: match.points,
    displayName: match.displayName,
    rawInput,
    canonicalId: match.canonicalId,
    reason: 'exact',
    suggestions: []
  };
}
