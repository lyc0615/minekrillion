import { TIER_META } from '../data/prompts.js';

// Pure UK <-> US scientific orthographic equivalences applied during normalization (accepted as exact).
const SPELLING_EQUIV = {
  aluminium: 'aluminum',
  sulphur: 'sulfur',
  sulphate: 'sulfate',
  sulphide: 'sulfide',
  sulphuric: 'sulfuric',
  caesium: 'cesium',
  haemoglobin: 'hemoglobin',
  oxyhaemoglobin: 'oxyhemoglobin',
  oesophagus: 'esophagus',
  foetal: 'fetal',
  oestrogen: 'estrogen',
  metre: 'meter',
  metres: 'meters',
  centimetre: 'centimeter',
  millimetre: 'millimeter',
  kilometre: 'kilometer',
  micrometre: 'micrometer',
  nanometre: 'nanometer',
  litre: 'liter',
  litres: 'liters',
  millilitre: 'milliliter',
  centre: 'center',
  fibre: 'fiber',
  fibreglass: 'fiberglass',
  vapour: 'vapor',
  colour: 'color',
  odour: 'odor',
  grey: 'gray',
  calliper: 'caliper',
  callipers: 'calipers',
  ionisation: 'ionization',
  polarisation: 'polarization',
  polymerisation: 'polymerization',
  neutralisation: 'neutralization',
  crystallisation: 'crystallization',
  vaporisation: 'vaporization',
  oxidising: 'oxidizing',
  ionising: 'ionizing',
  delocalised: 'delocalized',
  catalyse: 'catalyze',
  hydrolyse: 'hydrolyze',
  behaviour: 'behavior',
  glycerine: 'glycerin',
  palaeontology: 'paleontology',
  haematite: 'hematite',
  haemolysis: 'hemolysis',
  leucocyte: 'leukocyte',
  mould: 'mold',
  purkyne: 'purkinje',
  anaemia: 'anemia',
  leukaemia: 'leukemia',
  diarrhoea: 'diarrhea',
  faeces: 'feces',
  neurone: 'neuron',
  neurones: 'neurons',
  sulphite: 'sulfite',
  sulphurous: 'sulfurous',
  decolourise: 'decolorize',
  homogenise: 'homogenize',
  pasteurisation: 'pasteurization',
  fertilisation: 'fertilization',
  specialisation: 'specialization',
  immunisation: 'immunization',
  sterilisation: 'sterilization',
  fossilisation: 'fossilization',
  photosynthesise: 'photosynthesize',
  repolarisation: 'repolarization',
  depolarisation: 'depolarization',
  characterise: 'characterize',
  organelle: 'organelle',
  vapourise: 'vaporize',
  defence: 'defense'
};

// Common science shorthand / typo tokens used ONLY to generate "Did you mean?" hints
// (never silently accepted or auto-entered).
const SHORTHAND_HINTS = {
  mitocondria: 'mitochondria',
  mitocondrion: 'mitochondrion',
  photosynthisis: 'photosynthesis',
  elecron: 'electron',
  elctron: 'electron',
  velocty: 'velocity',
  aceleration: 'acceleration',
  accelaration: 'acceleration',
  viscocity: 'viscosity',
  enthapy: 'enthalpy',
  isotop: 'isotope',
  cromosome: 'chromosome',
  chromosone: 'chromosome',
  cloroplast: 'chloroplast',
  cholorplast: 'chloroplast',
  ribozome: 'ribosome',
  cytoplsm: 'cytoplasm',
  gravty: 'gravity',
  momentm: 'momentum',
  frecuency: 'frequency',
  wavelenth: 'wavelength',
  athrosclerosis: 'atherosclerosis',
  electronegitivity: 'electronegativity',
  temp: 'temperature',
  accel: 'acceleration',
  conc: 'concentration',
  thermo: 'thermometer',
  micro: 'microscope'
};

const STOPWORDS = new Set(['of', 'the', 'a', 'an', 'o', 'with', 'in', 'on']);

const IRREGULAR_SINGULAR = {
  mitochondria: 'mitochondrion',
  bacteria: 'bacterium',
  alveoli: 'alveolus',
  bronchi: 'bronchus',
  villi: 'villus',
  microvilli: 'microvillus',
  stomata: 'stoma',
  nuclei: 'nucleus',
  radii: 'radius',
  fungi: 'fungus',
  algae: 'alga',
  cilia: 'cilium',
  flagella: 'flagellum',
  spectra: 'spectrum',
  phenomena: 'phenomenon',
  formulae: 'formula',
  nebulae: 'nebula',
  gases: 'gas',
  lenses: 'lens',
  viruses: 'virus',
  leaves: 'leaf',
  arteries: 'artery',
  capillaries: 'capillary',
  calories: 'calorie',
  bodies: 'body',
  bases: 'base',
  waves: 'wave',
  forces: 'force',
  phases: 'phase',
  ovaries: 'ovary',
  testes: 'testis',
  pili: 'pilus',
  mycorrhizae: 'mycorrhiza',
  vertebrae: 'vertebra',
  phalanges: 'phalanx',
  ganglia: 'ganglion',
  stimuli: 'stimulus',
  taxa: 'taxon',
  protozoa: 'protozoan',
  crania: 'cranium',
  scapulae: 'scapula',
  clavicles: 'clavicle'
};

export function normalizeAnswer(str) {
  let s = String(str ?? '')
    .toLowerCase()
    .trim()
    .replace(/^\/+/, '')
    .replace(/['"`’‘]/g, '')
    .replace(/[-_/.,!?;:()]/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/\s+/g, ' ')
    .replace(/^(a|an|the)\s+/, '')
    .trim();

  if (!s) return '';
  s = s.split(' ').map(t => SPELLING_EQUIV[t] || t).join(' ');
  return s;
}

function expandShorthandPhrase(norm) {
  const parts = norm.split(' ');
  let changed = false;
  const expanded = parts.map(t => {
    if (SHORTHAND_HINTS[t]) {
      changed = true;
      return SHORTHAND_HINTS[t];
    }
    return t;
  });
  return changed ? expanded.join(' ') : null;
}

function singularize(word) {
  if (IRREGULAR_SINGULAR[word]) return IRREGULAR_SINGULAR[word];
  if (word.length <= 3) return word;
  if (word.endsWith('us') || word.endsWith('ss') || word.endsWith('is') || word.endsWith('cs') || word.endsWith('as')) return word;
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y';
  if (word.endsWith('es') && /(ches|shes|sses|xes|zes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s')) return word.slice(0, -1);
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

// Compute ranked "Did you mean?" suggestion hints WITHOUT exposing rarity tier or points.
// Returns [] if input is empty, already an exact/plural match, or shorter than 4 characters.
export function getSuggestions(promptObj, rawInput, { excludeIds = null, limit = 3 } = {}) {
  if (!promptObj) return [];
  const norm = normalizeAnswer(rawInput);
  if (!norm || norm.length < 4) return [];

  const { exactMap, singularMap, coreMap, squashMap, sortedMap, fuzzyList } = getIndex(promptObj);
  const sing = singularPhrase(norm);

  // Already a valid direct match — no hint needed.
  if (exactMap.has(norm) || singularMap.has(sing)) {
    return [];
  }

  const ranked = new Map(); // canonicalId -> { entry, score }
  const record = (entry, score) => {
    if (!entry) return;
    const prev = ranked.get(entry.canonicalId);
    if (!prev || score < prev.score) {
      ranked.set(entry.canonicalId, { entry, score });
    }
  };

  // 1. Shorthand-expanded exact/singular match (SHORTHAND_HINTS)
  const expanded = expandShorthandPhrase(norm);
  if (expanded) {
    const expSing = singularPhrase(expanded);
    if (exactMap.has(expanded)) record(exactMap.get(expanded), 0.01);
    else if (singularMap.has(expSing)) record(singularMap.get(expSing), 0.01);
    const expCore = corePhrase(expanded);
    if (coreMap.has(expCore)) record(coreMap.get(expCore), 0.03);
    const expSq = squash(expSing);
    if (squashMap.has(expSq)) record(squashMap.get(expSq), 0.02);
  }

  // 2. Space-squashed match ("young modulus" -> "Young Modulus", "high voltage" -> "HighVoltage")
  const sq = squash(sing);
  if (squashMap.has(sq)) {
    record(squashMap.get(sq), 0.02);
  }

  // 3. Stopword-stripped core match ("conservation momentum" -> "Conservation of Momentum", "speed light" -> "Speed of Light")
  const core = corePhrase(norm);
  if (coreMap.has(core)) {
    record(coreMap.get(core), 0.04);
  }

  // 4. Reordered multi-word tokens ("modulus young" -> "Young Modulus", "cell red blood" -> "Red Blood Cell")
  const srt = sortedPhrase(norm);
  if (srt && sortedMap.has(srt)) {
    record(sortedMap.get(srt), 0.05);
  }

  // 5. Damerau-Levenshtein + safe 4-char rules + multi-word per-token fuzzy match
  const probeSing = expanded ? singularPhrase(expanded) : sing;
  const probeSq = squash(probeSing);
  const inTokens = probeSing.split(' ').filter(Boolean);

  for (const cand of fuzzyList) {
    let dist = 99;
    let maxLen = Math.max(probeSing.length, cand.norm.length);

    if (probeSing.length === 4) {
      // Pure adjacent transposition vs 4-char target (zink->zinc, irno->iron)
      // OR distance 1 vs 5-char target sharing the same first letter (joul->joule, forc->force)
      if (cand.norm.length === 4 && isPureAdjacentTransposition(probeSing, cand.norm)) {
        dist = 1;
        maxLen = 4;
      } else if (cand.norm.length === 5 && cand.norm[0] === probeSing[0]) {
        const d5 = damerauLevenshtein(probeSing, cand.norm, 1);
        if (d5 === 1) {
          dist = 1;
          maxLen = 5;
        }
      }
    } else {
      const allowed = maxFuzzyDistance(Math.min(probeSing.length, cand.norm.length));
      if (allowed > 0) {
        dist = damerauLevenshtein(probeSing, cand.norm, allowed);
      }
      const sqAllowed = maxFuzzyDistance(Math.min(probeSq.length, cand.sq.length));
      if (sqAllowed > 0 && probeSq.length >= 5) {
        const dSq = damerauLevenshtein(probeSq, cand.sq, sqAllowed);
        if (dSq < dist) {
          dist = dSq;
          maxLen = Math.max(probeSq.length, cand.sq.length);
        }
      }

      // Per-token fuzzy match for multi-word phrases ("gravitational potentil enrgy")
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
          maxLen = Math.max(probeSing.length, cand.norm.length);
        }
      }
    }

    if (dist < 99) {
      record(cand.entry, 0.1 + dist / Math.max(1, maxLen));
    }
  }

  const list = [...ranked.values()].map(({ entry, score }) => ({
    canonicalId: entry.canonicalId,
    displayName: entry.displayName,
    alreadyUsed: !!(excludeIds && excludeIds.has(entry.canonicalId)),
    score
  }));

  // Prefer unused answers first, then lowest normalized distance ratio
  list.sort((a, b) => {
    if (a.alreadyUsed !== b.alreadyUsed) return a.alreadyUsed ? 1 : -1;
    return a.score - b.score;
  });

  return list.slice(0, limit).map(({ canonicalId, displayName, alreadyUsed }) => ({
    canonicalId,
    displayName,
    alreadyUsed
  }));
}

// Strict direct match only (exact canonical, curated alias, UK/US spelling, regular/irregular plural).
// Close typos, shorthands, spacing, and word-order swaps are NEVER auto-entered; they are returned
// as suggestions so players explicitly confirm via Tab or click.
export function matchAnswer(promptObj, rawInput, { fuzzyMode = 'lenient', excludeIds = null } = {}) {
  const norm = normalizeAnswer(rawInput);
  if (!norm) {
    return { matched: false, reason: 'empty', suggestions: [], usedSuggestion: null };
  }
  const { exactMap, singularMap } = getIndex(promptObj);

  // 1. Exact canonical or curated alias (after pure UK/US spelling & prefix/punctuation normalization)
  if (exactMap.has(norm)) {
    return { matched: true, wasCorrected: false, ...exactMap.get(norm) };
  }

  // 2. Safe singular/plural match (irregular + regular)
  const sing = singularPhrase(norm);
  if (singularMap.has(sing)) {
    return { matched: true, wasCorrected: false, ...singularMap.get(sing) };
  }

  // Unmatched: return hints only when fuzzyMode === 'lenient'
  if (fuzzyMode !== 'lenient') {
    return { matched: false, reason: 'not_found', suggestions: [], usedSuggestion: null };
  }

  const all = getSuggestions(promptObj, rawInput, { excludeIds, limit: 3 });
  const unused = all.filter(s => !s.alreadyUsed);
  const usedMatch = all.find(s => s.alreadyUsed) || null;

  if (unused.length > 0) {
    return { matched: false, reason: 'suggest', suggestions: unused, usedSuggestion: null };
  }
  if (usedMatch) {
    return { matched: false, reason: 'used_suggest', suggestions: [], usedSuggestion: usedMatch };
  }
  return { matched: false, reason: 'not_found', suggestions: [], usedSuggestion: null };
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
