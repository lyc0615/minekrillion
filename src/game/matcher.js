import { TIER_META } from '../data/prompts.js';

// UK/US spelling & common Minecraft shorthand token normalization
const TOKEN_CANON = {
  grey: 'gray',
  armour: 'armor',
  armoured: 'armored',
  armourer: 'armorer',
  colour: 'color',
  coloured: 'colored',
  sulfur: 'sulfur',
  sulphur: 'sulfur',
  centre: 'center',
  defence: 'defense',
  customised: 'customized',
  ax: 'axe',
  obbi: 'obsidian',
  obby: 'obsidian',
  skelly: 'skeleton',
  skelton: 'skeleton',
  nethrite: 'netherite',
  netherrite: 'netherite',
  dimond: 'diamond',
  diamnd: 'diamond',
  prot: 'protection',
  sharp: 'sharpness',
  eff: 'efficiency',
  unb: 'unbreaking',
  axolotol: 'axolotl',
  prismrine: 'prismarine',
  shulkr: 'shulker',
  villger: 'villager',
  creepr: 'creeper',
  zombe: 'zombie',
  endrmn: 'enderman',
  elytr: 'elytra',
  tridnt: 'trident',
  regen: 'regeneration',
  swift: 'swiftness',
  totm: 'totem'
};

const STOPWORDS = new Set(['of', 'the', 'a', 'an', 'o', 'with', 'in', 'on']);

const IRREGULAR_SINGULAR = {
  wolves: 'wolf',
  leaves: 'leaf',
  endermen: 'enderman',
  pigmen: 'pigman',
  snowmen: 'snowman',
  cacti: 'cactus',
  fungi: 'fungus',
  potatoes: 'potato',
  berries: 'berry',
  torches: 'torch',
  fishes: 'fish',
  pickaxes: 'pickaxe',
  axes: 'axe',
  dyes: 'dye',
  knives: 'knife',
  elves: 'elf',
  loaves: 'loaf',
  beehives: 'beehive'
};

export function normalizeAnswer(str) {
  let s = String(str ?? '')
    .toLowerCase()
    .trim()
    .replace(/^\/+/, '') // /gamemode -> gamemode
    .replace(/['"`’‘]/g, '')
    .replace(/[-_/.,!?;:()]/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/\s+/g, ' ')
    .replace(/^(a|an|the)\s+/, '')
    .trim();

  if (!s) return '';
  s = s.split(' ').map(t => TOKEN_CANON[t] || t).join(' ');
  return s;
}

function singularize(word) {
  if (IRREGULAR_SINGULAR[word]) return IRREGULAR_SINGULAR[word];
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y';
  if (word.endsWith('es') && /(ches|shes|sses|xes|zes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function singularPhrase(norm) {
  return norm.split(' ').map(singularize).join(' ');
}

function corePhrase(norm) {
  const parts = singularPhrase(norm).split(' ');
  const kept = parts.filter(w => !STOPWORDS.has(w));
  return kept.length >= 1 ? kept.join(' ') : norm;
}

function sortedPhrase(norm) {
  const parts = singularPhrase(norm).split(' ').filter(Boolean);
  if (parts.length < 2 || parts.length > 4) return '';
  return [...parts].sort().join(' ');
}

function squash(norm) {
  return norm.replace(/\s+/g, '');
}

// True Damerau-Levenshtein (optimal string alignment: adjacent transposition costs 1)
function damerauLevenshtein(a, b, maxAllowed = 4) {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;
  if (Math.abs(la - lb) > maxAllowed) return 99;

  const dp = Array.from({ length: la + 1 }, () => new Array(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    let rowMin = 99;
    for (let j = 1; j <= lb; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (
        i > 1 && j > 1 &&
        a.charCodeAt(i - 1) === b.charCodeAt(j - 2) &&
        a.charCodeAt(i - 2) === b.charCodeAt(j - 1)
      ) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxAllowed) return 99;
  }
  return dp[la][lb];
}

function isPureAdjacentTransposition(a, b) {
  if (a.length !== b.length || a.length < 4) return false;
  const diffs = [];
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) diffs.push(i);
    if (diffs.length > 2) return false;
  }
  if (diffs.length !== 2) return false;
  const [i, j] = diffs;
  return j === i + 1 && a[i] === b[j] && a[j] === b[i];
}

function maxFuzzyDistance(len) {
  if (len >= 13) return 3;
  if (len >= 8) return 2;
  if (len >= 5) return 1;
  return 0;
}

// Build a fast multi-index map for a prompt object (cached weakly).
const indexCache = new WeakMap();

function getIndex(promptObj) {
  if (indexCache.has(promptObj)) return indexCache.get(promptObj);
  const exactMap = new Map();
  const singularMap = new Map();
  const coreMap = new Map();
  const squashMap = new Map();
  const sortedMap = new Map();
  const fuzzyList = [];

  promptObj.answers.forEach((ans, idx) => {
    const canonicalId = `${promptObj.id}:${idx}`;
    const entry = {
      canonicalId,
      displayName: ans.name,
      tier: ans.tier,
      points: TIER_META[ans.tier]?.points ?? 10,
      meterGain: TIER_META[ans.tier]?.meter ?? 12
    };
    const forms = [ans.name, ...(ans.aliases || [])];
    for (const f of forms) {
      const norm = normalizeAnswer(f);
      if (!norm) continue;
      if (!exactMap.has(norm)) exactMap.set(norm, entry);

      const sing = singularPhrase(norm);
      if (sing && !singularMap.has(sing)) singularMap.set(sing, entry);

      const core = corePhrase(norm);
      if (core && !coreMap.has(core)) coreMap.set(core, entry);

      const sq = squash(sing);
      if (sq && !squashMap.has(sq)) squashMap.set(sq, entry);

      const srt = sortedPhrase(norm);
      if (srt && !sortedMap.has(srt)) sortedMap.set(srt, entry);

      if (norm.length >= 4) {
        fuzzyList.push({
          norm: sing,
          sq,
          tokens: sing.split(' ').filter(Boolean),
          entry
        });
      }
    }
  });

  const idxObj = { exactMap, singularMap, coreMap, squashMap, sortedMap, fuzzyList };
  indexCache.set(promptObj, idxObj);
  return idxObj;
}

function rawDiffersFromCanonical(rawInput, entry) {
  const cleanRaw = String(rawInput ?? '').toLowerCase().trim().replace(/^\/+/, '').replace(/\s+/g, ' ');
  const cleanDisp = entry.displayName.toLowerCase().trim().replace(/\s+/g, ' ');
  return cleanRaw !== cleanDisp;
}

export function matchAnswer(promptObj, rawInput, { fuzzyMode = 'lenient' } = {}) {
  const rawLower = String(rawInput ?? '').toLowerCase().trim().replace(/^\/+/, '').replace(/['"`’‘]/g, '').replace(/\s+/g, ' ');
  const norm = normalizeAnswer(rawInput);
  if (!norm) {
    return { matched: false, reason: 'empty' };
  }
  const { exactMap, singularMap, coreMap, squashMap, sortedMap, fuzzyList } = getIndex(promptObj);

  // 1. Exact canonical or alias (still flag shorthand/UK-US normalization if noticeably different)
  if (exactMap.has(norm)) {
    const hit = exactMap.get(norm);
    return { matched: true, wasCorrected: rawLower !== norm && !hit.displayName.toLowerCase().includes(rawLower), ...hit };
  }

  // 2. Safe singular/plural match (irregular + regular)
  const sing = singularPhrase(norm);
  if (singularMap.has(sing)) {
    const hit = singularMap.get(sing);
    return { matched: true, wasCorrected: false, ...hit };
  }

  // 3. Space-squashed match ("deep slate" -> "Deepslate", "red stone" -> "Redstone Dust")
  const sq = squash(sing);
  if (squashMap.has(sq)) {
    const hit = squashMap.get(sq);
    return { matched: true, wasCorrected: rawDiffersFromCanonical(rawInput, hit), ...hit };
  }

  // 4. Stopword-stripped core match ("totem undying" -> "Totem of Undying", "heart sea" -> "Heart of the Sea")
  const core = corePhrase(norm);
  if (coreMap.has(core)) {
    const hit = coreMap.get(core);
    return { matched: true, wasCorrected: true, ...hit };
  }

  // Strict mode stops before word-order swaps and edit-distance fuzzy matching
  if (fuzzyMode !== 'lenient') {
    return { matched: false, reason: 'not_found' };
  }

  // 5. Reordered multi-word tokens ("piglin zombie" -> "Zombified Piglin", "oak dark" -> "Dark Oak")
  const srt = sortedPhrase(norm);
  if (srt && sortedMap.has(srt)) {
    const hit = sortedMap.get(srt);
    return { matched: true, wasCorrected: true, ...hit };
  }

  // Never fuzzy-match 1-3 character junk ("zox", "abc")
  if (norm.length < 4) {
    return { matched: false, reason: 'not_found' };
  }

  // 6. Damerau-Levenshtein + safe 4-char rules + multi-word per-token fuzzy match
  const inTokens = sing.split(' ').filter(Boolean);
  let best = null;
  let bestScore = Infinity;

  for (const cand of fuzzyList) {
    let dist = 99;
    let maxLen = Math.max(sing.length, cand.norm.length);

    if (sing.length === 4) {
      // Safe 4-char typo handling: pure transposition vs 4-char target (wofl->wolf, irno->iron)
      // OR distance 1 vs 5-char target sharing the same first letter (blze->blaze, gast->ghast)
      if (cand.norm.length === 4 && isPureAdjacentTransposition(sing, cand.norm)) {
        dist = 1;
        maxLen = 4;
      } else if (cand.norm.length === 5 && cand.norm[0] === sing[0]) {
        const d5 = damerauLevenshtein(sing, cand.norm, 1);
        if (d5 === 1) {
          dist = 1;
          maxLen = 5;
        }
      }
    } else {
      const allowed = maxFuzzyDistance(Math.min(sing.length, cand.norm.length));
      if (allowed > 0) {
        dist = damerauLevenshtein(sing, cand.norm, allowed);
      }
      const sqAllowed = maxFuzzyDistance(Math.min(sq.length, cand.sq.length));
      if (sqAllowed > 0 && sq.length >= 5) {
        const dSq = damerauLevenshtein(sq, cand.sq, sqAllowed);
        if (dSq < dist) {
          dist = dSq;
          maxLen = Math.max(sq.length, cand.sq.length);
        }
      }

      // Per-token fuzzy match for multi-word phrases ("calibratd sculk senor", "withr skelton")
      if (dist > allowed && inTokens.length >= 2 && inTokens.length === cand.tokens.length) {
        let sumDist = 0;
        let ok = true;
        for (let k = 0; k < inTokens.length; k++) {
          const it = inTokens[k];
          const ct = cand.tokens[k];
          if (it === ct) continue;
          const tMax = Math.max(it.length, ct.length);
          const tAllow = tMax >= 8 ? 2 : tMax >= 4 ? 1 : 0;
          if (tAllow === 0) { ok = false; break; }
          const td = damerauLevenshtein(it, ct, tAllow);
          if (td > tAllow) { ok = false; break; }
          sumDist += td;
        }
        const totalCap = Math.min(4, inTokens.length + 1);
        if (ok && sumDist > 0 && sumDist <= totalCap) {
          dist = sumDist;
          maxLen = Math.max(sing.length, cand.norm.length);
        }
      }
    }

    if (dist < 99) {
      const ratio = dist / Math.max(1, maxLen);
      if (ratio < bestScore) {
        bestScore = ratio;
        best = cand.entry;
      }
    }
  }

  if (best) {
    return { matched: true, wasCorrected: true, ...best };
  }

  return { matched: false, reason: 'not_found' };
}

export function getRecapHighlights(promptObj, usedIdsSet = new Set()) {
  const krillions = promptObj.answers.filter(x => x.tier === 'krillion');
  const deepcuts = promptObj.answers.filter((x, i) => x.tier === 'deepcut' && !usedIdsSet.has(`${promptObj.id}:${i}`));
  const rares = promptObj.answers.filter(x => x.tier === 'rare');
  const fallbackPool = deepcuts.length >= 3 ? deepcuts : [...deepcuts, ...rares];
  return {
    krillion: krillions.slice(0, 2).map(x => x.name),
    deepcuts: fallbackPool.slice(0, 3).map(x => x.name)
  };
}
