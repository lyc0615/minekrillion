import { TIER_META } from '../data/prompts.js';

export function normalizeAnswer(str) {
  return String(str ?? '')
    .toLowerCase()
    .trim()
    .replace(/['"`’‘]/g, '')
    .replace(/[-_/.,!?;:()]/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/\s+/g, ' ')
    .replace(/^(a|an|the)\s+/, '')
    .trim();
}

function singularize(word) {
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y';
  if (word.endsWith('es') && /(ches|shes|sses|xes|zes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function singularPhrase(norm) {
  return norm.split(' ').map(singularize).join(' ');
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;
  if (Math.abs(la - lb) > 2) return 99;

  const dp = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) dp[j] = j;

  for (let i = 1; i <= la; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= lb; j++) {
      const temp = dp[j];
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[lb];
}

// Build a fast index map for a prompt object (cached weakly).
const indexCache = new WeakMap();

function getIndex(promptObj) {
  if (indexCache.has(promptObj)) return indexCache.get(promptObj);
  const exactMap = new Map();
  const singularMap = new Map();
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
      if (norm.length >= 5) fuzzyList.push({ norm, entry });
    }
  });

  const idxObj = { exactMap, singularMap, fuzzyList };
  indexCache.set(promptObj, idxObj);
  return idxObj;
}

export function matchAnswer(promptObj, rawInput, { fuzzyMode = 'lenient' } = {}) {
  const norm = normalizeAnswer(rawInput);
  if (!norm) {
    return { matched: false, reason: 'empty' };
  }
  const { exactMap, singularMap, fuzzyList } = getIndex(promptObj);

  // 1. Exact canonical or alias
  if (exactMap.has(norm)) {
    return { matched: true, wasCorrected: false, ...exactMap.get(norm) };
  }

  // 2. Safe singular/plural match
  const sing = singularPhrase(norm);
  if (singularMap.has(sing)) {
    const hit = singularMap.get(sing);
    return { matched: true, wasCorrected: false, ...hit };
  }

  // 3. Safe Levenshtein typo tolerance (lenient mode only, disabled for <= 4 chars)
  if (fuzzyMode === 'lenient' && norm.length >= 5) {
    const maxDist = norm.length >= 8 ? 2 : 1;
    let best = null;
    let bestDist = maxDist + 1;
    for (const candidate of fuzzyList) {
      const d = levenshtein(norm, candidate.norm);
      if (d < bestDist) {
        bestDist = d;
        best = candidate.entry;
        if (d === 1 && norm.length < 8) break;
      }
    }
    if (best) {
      return { matched: true, wasCorrected: true, ...best };
    }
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
