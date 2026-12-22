import { ALL_PROMPTS, PACKS } from '../src/data/prompts.js';
import { matchAnswer, normalizeAnswer } from '../src/game/matcher.js';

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

console.log(`Validating ${ALL_PROMPTS.length} Minecraft trivia categories...`);

for (const p of ALL_PROMPTS) {
  assert(!promptIds.has(p.id), `Duplicate prompt id: ${p.id}`);
  promptIds.add(p.id);
  assert(validPacks.has(p.pack), `Invalid pack "${p.pack}" on ${p.id}`);
  assert(p.answers.length >= 16, `Prompt "${p.id}" has only ${p.answers.length} answers (min 16)`);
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
        console.warn(`! Alias overlap in ${p.id}: "${form}" maps to both "${seenNormalized.get(n)}" and "${ans.name}"`);
      } else {
        seenNormalized.set(n, ans.name);
      }
    }
  }

  for (const req of ['plankton', 'schooler', 'rare', 'deepcut', 'krillion']) {
    assert((tierCounts[req] || 0) >= 1, `Prompt "${p.id}" missing required tier "${req}"`);
  }
}

// Matcher unit assertions
const mobs = ALL_PROMPTS.find(p => p.id === 'hostile-mobs');
assert(matchAnswer(mobs, 'Zombie').matched, 'Exact match failed: Zombie');
assert(matchAnswer(mobs, '  the zombies! ').matched, 'Normalization + plural failed: the zombies!');
assert(matchAnswer(mobs, 'zombie pigman').displayName === 'Zombified Piglin', 'Alias match failed: zombie pigman');
assert(matchAnswer(mobs, 'enderma').matched && matchAnswer(mobs, 'enderma').wasCorrected, 'Lenient fuzzy match failed: enderma');
assert(!matchAnswer(mobs, 'enderma', { fuzzyMode: 'strict' }).matched, 'Strict mode should reject typo: enderma');
assert(!matchAnswer(mobs, 'zox').matched, 'Short-word safety failed: zox');
assert(!matchAnswer(mobs, 'pikachu').matched, 'Rejection failed: pikachu');
assert(matchAnswer(mobs, 'Illusioner').tier === 'krillion', 'Krillion tier lookup failed');

const biomes = ALL_PROMPTS.find(p => p.id === 'overworld-biomes');
assert(matchAnswer(biomes, 'mesa').displayName === 'Badlands', 'Biome alias failed: mesa -> Badlands');

const light = ALL_PROMPTS.find(p => p.id === 'light-blocks');
assert(matchAnswer(light, "jack o'lantern").matched, 'Apostrophe match failed');

const copper = ALL_PROMPTS.find(p => p.id === 'copper-variants');
assert(matchAnswer(copper, 'waxed lightly weathered cut copper stairs').tier === 'krillion', 'Copper Krillion alias failed');

if (errors > 0) {
  console.error(`\nValidation FAILED with ${errors} error(s).`);
  process.exit(1);
}

console.log(`✓ All ${ALL_PROMPTS.length} categories valid (${totalAnswers} total entries).`);
console.log('✓ All matcher assertions passed.');
