import { ALL_PROMPTS, PACKS, PROMPT_MAP, TOTAL_ANSWERS } from '../src/data/prompts.js';
import { getSuggestions, matchAnswer, normalizeAnswer } from '../src/game/matcher.js';

let errors = 0;
let totalAnswers = 0;
const validTiers = new Set(['plankton', 'tooclever', 'schooler', 'rare', 'deepcut', 'krillion']);
const validPacks = new Set(PACKS.map(p => p.id).filter(id => id !== 'all'));
const promptIds = new Set();

function fail(msg) {
  console.error('✗', msg);
  errors++;
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

console.log(`Validating ${ALL_PROMPTS.length} General Science / IAL Unit 1 categories...`);
assert(ALL_PROMPTS.length >= 90, `Expected >= 90 categories, got ${ALL_PROMPTS.length}`);

for (const p of ALL_PROMPTS) {
  assert(!promptIds.has(p.id), `Duplicate prompt id: ${p.id}`);
  promptIds.add(p.id);
  assert(validPacks.has(p.pack), `Invalid pack "${p.pack}" on ${p.id}`);
  assert(p.answers.length >= 20, `Prompt "${p.id}" has only ${p.answers.length} answers (min 20)`);
  totalAnswers += p.answers.length;

  const seenCanonical = new Set();
  const seenNormalized = new Map();
  const tierCounts = {};

  for (const ans of p.answers) {
    assert(validTiers.has(ans.tier), `Invalid tier "${ans.tier}" for "${ans.name}" in ${p.id}`);
    tierCounts[ans.tier] = (tierCounts[ans.tier] || 0) + 1;

    const cKey = normalizeAnswer(ans.name);
    if (seenCanonical.has(cKey)) {
      fail(`Duplicate canonical "${ans.name}" in ${p.id}`);
    }
    seenCanonical.add(cKey);

    for (const form of [ans.name, ...(ans.aliases || [])]) {
      const n = normalizeAnswer(form);
      if (seenNormalized.has(n) && seenNormalized.get(n) !== ans.name) {
        fail(`Alias overlap in ${p.id}: "${form}" maps to both "${seenNormalized.get(n)}" and "${ans.name}"`);
      } else {
        seenNormalized.set(n, ans.name);
      }
    }
  }

  for (const req of ['plankton', 'schooler', 'rare', 'deepcut', 'krillion']) {
    assert((tierCounts[req] || 0) >= 1, `Prompt "${p.id}" missing required tier "${req}"`);
  }
}

assert(totalAnswers === TOTAL_ANSWERS, `TOTAL_ANSWERS mismatch: ${TOTAL_ANSWERS} vs ${totalAnswers}`);
assert(TOTAL_ANSWERS >= 4500, `Expected >= 4500 total answers, got ${TOTAL_ANSWERS}`);

// Exhaustive closed-set size assertions
assert(PROMPT_MAP['periodic-elements-common']?.answers.length === 118,
  `Expected exact 118 elements, got ${PROMPT_MAP['periodic-elements-common']?.answers.length}`);
assert(PROMPT_MAP['elements-in-first-20']?.answers.length === 20,
  `Expected exact 20 first elements, got ${PROMPT_MAP['elements-in-first-20']?.answers.length}`);
assert(PROMPT_MAP['metric-si-prefixes']?.answers.length === 24,
  `Expected exact 24 official SI prefixes, got ${PROMPT_MAP['metric-si-prefixes']?.answers.length}`);
assert(PROMPT_MAP['metals-periodic-table']?.answers.length >= 90,
  `Expected >= 90 metallic elements, got ${PROMPT_MAP['metals-periodic-table']?.answers.length}`);
assert(PROMPT_MAP['elements-ending-in-um']?.answers.length === 83,
  `Expected exact 83 elements ending in -um, got ${PROMPT_MAP['elements-ending-in-um']?.answers.length}`);

// Core matcher unit assertions for General Science / IAL Unit 1
const vectors = PROMPT_MAP['vector-quantities'];
const materials = PROMPT_MAP['materials-properties-ial'];
const laws = PROMPT_MAP['physics-laws-principles'];
const units = PROMPT_MAP['si-units'];
const fluids = PROMPT_MAP['fluids-viscosity-ial'];
const elements = PROMPT_MAP['periodic-elements-common'];
const atomic = PROMPT_MAP['atomic-structure-ial'];
const energetics = PROMPT_MAP['energetics-stoichiometry-ial'];
const organelles = PROMPT_MAP['cell-organelles'];
const transport = PROMPT_MAP['membrane-transport-ial'];
const heart = PROMPT_MAP['heart-circulatory-ial'];
const respiration = PROMPT_MAP['respiration-gas-exchange'];
const microbes = PROMPT_MAP['microbes-ecosystems'];
const bioMol = PROMPT_MAP['biological-molecules-ial'];
const mechanics = PROMPT_MAP['mechanics-kinematics-terms'];
const energy = PROMPT_MAP['energy-stores-transfers'];

// 1. Direct matches (exact, UK <-> US scientific spellings, apostrophes, aliases, scientific plurals)
assert(matchAnswer(vectors, 'Velocity').matched, 'Exact match failed: Velocity');
assert(matchAnswer(materials, 'Young Modulus').matched, 'Exact match failed: Young Modulus');
assert(matchAnswer(heart, 'Haemoglobin').displayName === 'Hemoglobin', 'UK spelling failed: Haemoglobin');
assert(matchAnswer(elements, 'aluminium').displayName === 'Aluminum', 'UK spelling failed: aluminium');
assert(matchAnswer(elements, 'sulphur').displayName === 'Sulfur', 'UK spelling failed: sulphur');
assert(matchAnswer(elements, 'Rutherfordium').tier === 'krillion', 'Element lookup failed: Rutherfordium');
assert(matchAnswer(elements, 'Beryllium').matched, 'Element lookup failed: Beryllium');
assert(matchAnswer(elements, 'Tungsten').matched, 'Element lookup failed: Tungsten');
assert(matchAnswer(elements, 'wolfram').displayName === 'Tungsten', 'Element alias failed: wolfram -> Tungsten');
assert(matchAnswer(units, 'metre').displayName === 'Meter', 'UK spelling failed: metre');
assert(matchAnswer(atomic, 'ionisation energy').displayName === 'Ionization Energy', 'UK spelling failed: ionisation energy');
assert(matchAnswer(laws, "Hooke's Law").displayName === 'Hooke Law', 'Apostrophe/alias failed: Hooke\'s Law');
assert(matchAnswer(laws, 'Hookes Law').displayName === 'Hooke Law', 'Alias failed: Hookes Law');
assert(matchAnswer(units, 'Newton').matched, 'Exact match failed: Newton');
assert(matchAnswer(energy, 'gpe').displayName === 'Gravitational Potential Energy', 'Alias failed: gpe');
assert(matchAnswer(transport, 'atp').displayName === 'ATP', 'Alias failed: atp');
assert(matchAnswer(organelles, 'mitochondria').displayName === 'Mitochondrion', 'Scientific plural failed: mitochondria');
assert(matchAnswer(respiration, 'alveoli').displayName === 'Alveoli', 'Scientific plural/exact failed: alveoli');
assert(matchAnswer(respiration, 'alveolus').displayName === 'Alveoli', 'Scientific singular alias failed: alveolus');
assert(matchAnswer(microbes, 'bacteria').displayName === 'Bacterium', 'Scientific plural failed: bacteria');
assert(matchAnswer(organelles, 'nuclei').displayName === 'Nucleus', 'Scientific plural failed: nuclei');
assert(matchAnswer(bioMol, 'haemoglobin').displayName === 'Hemoglobin', 'UK spelling in bioMol failed: haemoglobin');

// Spot-check newly added categories
assert(matchAnswer(PROMPT_MAP['graphs-in-physics'], 'v-t graph').displayName === 'Velocity-Time Graph', 'New physics category check failed');
assert(matchAnswer(PROMPT_MAP['ions-polyatomic-ial'], 'sulphate').displayName === 'Sulfate Ion', 'New chemistry category check failed');
assert(matchAnswer(PROMPT_MAP['human-bones-muscles'], 'vertebrae').displayName === 'Vertebra', 'New biology category plural check failed');
assert(matchAnswer(PROMPT_MAP['elements-ending-in-um'], 'Platinum').matched, 'New challenges category check failed');

// 2. Non-auto-entered hints (must NOT match directly, must suggest expected canonical answer without leaking tier/points)
const hintCases = [
  [organelles, 'mitocondria', 'Mitochondrion'],
  [atomic, 'elecron', 'Electron'],
  [vectors, 'velocty', 'Velocity'],
  [fluids, 'viscocity', 'Viscosity'],
  [energetics, 'enthapy', 'Enthalpy Change'],
  [transport, 'osmosi', 'Osmosis'],
  [materials, 'youngmodulus', 'Young Modulus'],
  [mechanics, 'conservation momentum', 'Conservation of Momentum'],
  [materials, 'modulus young', 'Young Modulus'],
  [energy, 'gravitational potentil enrgy', 'Gravitational Potential Energy'],
  [organelles, 'cloroplast', 'Chloroplast'],
  [vectors, 'momentm', 'Momentum']
];

for (const [promptObj, typo, expected] of hintCases) {
  const res = matchAnswer(promptObj, typo, { fuzzyMode: 'lenient' });
  assert(!res.matched, `Typo "${typo}" must NOT auto-match directly`);
  assert(res.reason === 'suggest', `Typo "${typo}" expected reason='suggest', got '${res.reason}'`);
  assert(res.suggestions?.[0]?.displayName === expected, `Typo "${typo}" expected first hint "${expected}", got "${res.suggestions?.[0]?.displayName}"`);
  assert(!('tier' in (res.suggestions?.[0] || {})), `Suggestion for "${typo}" must not leak tier`);
  assert(!('points' in (res.suggestions?.[0] || {})), `Suggestion for "${typo}" must not leak points`);
}

// Check photosynthesis hint in chemical-reactions-types
const reactions = PROMPT_MAP['chemical-reactions-types'];
const photoRes = matchAnswer(reactions, 'photosynthisis', { fuzzyMode: 'lenient' });
assert(!photoRes.matched && photoRes.reason === 'suggest' && photoRes.suggestions?.[0]?.displayName === 'Photosynthesis',
  `Expected Photosynthesis hint for photosynthisis, got ${JSON.stringify(photoRes)}`);

// Check gravty hint in types-of-forces
const forces = PROMPT_MAP['types-of-forces'];
const gravRes = matchAnswer(forces, 'gravty', { fuzzyMode: 'lenient' });
assert(!gravRes.matched && gravRes.reason === 'suggest' && gravRes.suggestions?.[0]?.displayName === 'Gravity',
  `Expected Gravity hint for gravty, got ${JSON.stringify(gravRes)}`);

// 3. excludeIds handling
const velIdx = vectors.answers.findIndex(x => x.name === 'Velocity');
const velId = `${vectors.id}:${velIdx}`;
const usedRes = matchAnswer(vectors, 'velocty', { fuzzyMode: 'lenient', excludeIds: new Set([velId]) });
assert(!usedRes.matched && usedRes.reason === 'used_suggest' && usedRes.usedSuggestion?.displayName === 'Velocity',
  `Expected used_suggest for excluded Velocity, got ${JSON.stringify(usedRes)}`);
assert(getSuggestions(vectors, 'Velocity').length === 0, 'Exact match should not show suggestions');

// 4. Strict mode returns no suggestions for typos/swaps
const strictTypo = matchAnswer(vectors, 'velocty', { fuzzyMode: 'strict' });
assert(!strictTypo.matched && strictTypo.reason === 'not_found' && strictTypo.suggestions.length === 0,
  'Strict mode should reject velocty with no suggestions');
const strictSwap = matchAnswer(materials, 'modulus young', { fuzzyMode: 'strict' });
assert(!strictSwap.matched && strictSwap.reason === 'not_found' && strictSwap.suggestions.length === 0,
  'Strict mode should reject word-order swap with no suggestions');

// 5. Short gibberish & non-science answers return not_found with no suggestions
for (const junk of ['zox', 'abc', 'pikachu', 'creeper']) {
  const jr = matchAnswer(vectors, junk, { fuzzyMode: 'lenient' });
  assert(!jr.matched && jr.reason === 'not_found' && jr.suggestions.length === 0,
    `Junk "${junk}" should return not_found with no suggestions`);
}

// 6. Verify -is/-cs/-as words do not silently drop trailing 's'
assert(!matchAnswer(transport, 'osmosi', { fuzzyMode: 'strict' }).matched, 'osmosi must not direct-match Osmosis');
assert(!matchAnswer(PROMPT_MAP['science-branches'], 'physic', { fuzzyMode: 'strict' }).matched, 'physic must not direct-match Physics');

if (errors > 0) {
  console.error(`\nValidation FAILED with ${errors} error(s).`);
  process.exit(1);
}

console.log(`✓ All ${ALL_PROMPTS.length} categories valid (${totalAnswers} total entries across ${validPacks.size} packs, 0 alias overlaps).`);
console.log('✓ All closed-set counts, Science & IAL Unit 1 direct-match, and hint assertions passed.');
