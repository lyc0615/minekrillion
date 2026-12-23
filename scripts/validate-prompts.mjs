import { ALL_PROMPTS, PACKS, PROMPT_MAP, TOTAL_ANSWERS } from '../src/data/prompts.js';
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
assert(ALL_PROMPTS.length >= 60, `Expected >= 60 categories, got ${ALL_PROMPTS.length}`);

for (const p of ALL_PROMPTS) {
  assert(!promptIds.has(p.id), `Duplicate prompt id: ${p.id}`);
  promptIds.add(p.id);
  assert(validPacks.has(p.pack), `Invalid pack "${p.pack}" on ${p.id}`);
  assert(p.answers.length >= 18, `Prompt "${p.id}" has only ${p.answers.length} answers (min 18)`);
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

assert(totalAnswers === TOTAL_ANSWERS, `TOTAL_ANSWERS mismatch: ${TOTAL_ANSWERS} vs ${totalAnswers}`);

// Core matcher unit assertions
const mobs = PROMPT_MAP['hostile-mobs'];
const neutral = PROMPT_MAP['neutral-mobs'];
const biomes = PROMPT_MAP['overworld-biomes'];
const light = PROMPT_MAP['light-blocks'];
const copper = PROMPT_MAP['copper-variants'];
const dyes = PROMPT_MAP['dye-colors'];
const tools = PROMPT_MAP['tools-weapons-combat'];
const stones = PROMPT_MAP['stone-building-blocks'];
const ores = PROMPT_MAP['ores-minerals'];
const redstone = PROMPT_MAP['redstone-components'];
const woods = PROMPT_MAP['wood-types'];
const cmds = PROMPT_MAP['slash-commands'];
const passive = PROMPT_MAP['passive-mobs'];

// Exact, alias, plural
assert(matchAnswer(mobs, 'Zombie').matched, 'Exact match failed: Zombie');
assert(matchAnswer(mobs, '  the zombies! ').matched, 'Normalization + plural failed: the zombies!');
assert(matchAnswer(mobs, 'zombie pigman').displayName === 'Zombified Piglin', 'Alias match failed: zombie pigman');
assert(matchAnswer(mobs, 'endermen').displayName === 'Enderman', 'Irregular plural failed: endermen');
assert(matchAnswer(neutral, 'wolves').displayName === 'Wolf', 'Irregular plural failed: wolves');
assert(matchAnswer(biomes, 'mesa').displayName === 'Badlands', 'Biome alias failed: mesa -> Badlands');
assert(matchAnswer(light, "jack o'lantern").matched, 'Apostrophe match failed');
assert(matchAnswer(copper, 'waxed lightly weathered cut copper stairs').tier === 'krillion', 'Copper Krillion alias failed');
assert(matchAnswer(mobs, 'Illusioner').tier === 'krillion', 'Krillion tier lookup failed');

// Slash commands & UK/US spellings
assert(matchAnswer(cmds, '/gamemode').displayName === 'gamemode', 'Slash command prefix failed: /gamemode');
assert(matchAnswer(cmds, 'gamemode').matched, 'Command exact match failed: gamemode');
assert(matchAnswer(dyes, 'grey dye').displayName === 'Gray Dye', 'UK spelling failed: grey dye');
assert(matchAnswer(tools, 'chainmail armour').displayName === 'Chainmail Chestplate', 'UK spelling failed: chainmail armour');

// Stopword stripping & space squashing
assert(matchAnswer(tools, 'totem undying').displayName === 'Totem of Undying', 'Stopword stripping failed: totem undying');
assert(matchAnswer(ores, 'heart sea').displayName === 'Heart of the Sea', 'Stopword stripping failed: heart sea');
assert(matchAnswer(stones, 'deep slate').displayName === 'Deepslate', 'Space-squashing failed: deep slate');
assert(matchAnswer(ores, 'red stone').displayName === 'Redstone', 'Space-squashing failed: red stone');

// Word-order swap (lenient only)
assert(matchAnswer(woods, 'oak dark').displayName === 'Dark Oak', 'Word-order swap failed: oak dark');
assert(!matchAnswer(woods, 'oak dark', { fuzzyMode: 'strict' }).matched, 'Strict mode should reject word-order swap');

// Damerau-Levenshtein transpositions & safe 4-char typos
assert(matchAnswer(ores, 'diamnod').displayName === 'Diamond' && matchAnswer(ores, 'diamnod').wasCorrected, 'Transposition failed: diamnod');
assert(matchAnswer(passive, 'axoltol').displayName === 'Axolotl' && matchAnswer(passive, 'axoltol').wasCorrected, 'Transposition failed: axoltol');
assert(matchAnswer(neutral, 'wofl').displayName === 'Wolf' && matchAnswer(neutral, 'wofl').wasCorrected, '4-char transposition failed: wofl');
assert(matchAnswer(mobs, 'blze').displayName === 'Blaze' && matchAnswer(mobs, 'blze').wasCorrected, '4-char prefix typo failed: blze');
assert(matchAnswer(mobs, 'gast').displayName === 'Ghast' && matchAnswer(mobs, 'gast').wasCorrected, '4-char prefix typo failed: gast');
assert(matchAnswer(mobs, 'zombe').displayName === 'Zombie', 'Shorthand/typo failed: zombe');
assert(matchAnswer(mobs, 'enderma').matched && matchAnswer(mobs, 'enderma').wasCorrected, 'Lenient fuzzy match failed: enderma');
assert(!matchAnswer(mobs, 'enderma', { fuzzyMode: 'strict' }).matched, 'Strict mode should reject typo: enderma');

// Multi-word per-token fuzzy match
assert(matchAnswer(redstone, 'calibratd sculk senor').displayName === 'Calibrated Sculk Sensor', 'Multi-word fuzzy failed: calibratd sculk senor');
assert(matchAnswer(mobs, 'withr skelton').displayName === 'Wither Skeleton', 'Multi-word fuzzy failed: withr skelton');

// Reject short gibberish and non-Minecraft answers
assert(!matchAnswer(mobs, 'zox').matched, 'Short-word safety failed: zox');
assert(!matchAnswer(mobs, 'abc').matched, 'Short-word safety failed: abc');
assert(!matchAnswer(mobs, 'pikachu').matched, 'Rejection failed: pikachu');

// Check irregular plural cacti in flowers-plants-crops
const plants = PROMPT_MAP['flowers-plants-crops'];
assert(matchAnswer(plants, 'cacti').displayName === 'Cactus', 'Irregular plural failed: cacti -> Cactus');

if (errors > 0) {
  console.error(`\nValidation FAILED with ${errors} error(s).`);
  process.exit(1);
}

console.log(`✓ All ${ALL_PROMPTS.length} categories valid (${totalAnswers} total entries across ${validPacks.size} packs).`);
console.log('✓ All enhanced matcher assertions passed.');
