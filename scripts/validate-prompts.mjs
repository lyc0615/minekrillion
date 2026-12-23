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
const plants = PROMPT_MAP['flowers-plants-crops'];

// 1. Direct matches (exact, curated alias, UK/US spelling, slash command, regular & irregular plurals)
assert(matchAnswer(mobs, 'Zombie').matched, 'Exact match failed: Zombie');
assert(matchAnswer(mobs, '  the zombies! ').matched, 'Normalization + plural failed: the zombies!');
assert(matchAnswer(mobs, 'zombie pigman').displayName === 'Zombified Piglin', 'Alias match failed: zombie pigman');
assert(matchAnswer(mobs, 'endermen').displayName === 'Enderman', 'Irregular plural failed: endermen');
assert(matchAnswer(neutral, 'wolves').displayName === 'Wolf', 'Irregular plural failed: wolves');
assert(matchAnswer(plants, 'cacti').displayName === 'Cactus', 'Irregular plural failed: cacti -> Cactus');
assert(matchAnswer(biomes, 'mesa').displayName === 'Badlands', 'Biome alias failed: mesa -> Badlands');
assert(matchAnswer(light, "jack o'lantern").matched, 'Apostrophe match failed');
assert(matchAnswer(copper, 'waxed lightly weathered cut copper stairs').tier === 'krillion', 'Copper Krillion alias failed');
assert(matchAnswer(mobs, 'Illusioner').tier === 'krillion', 'Krillion tier lookup failed');
assert(matchAnswer(cmds, '/gamemode').displayName === 'gamemode', 'Slash command prefix failed: /gamemode');
assert(matchAnswer(cmds, 'gamemode').matched, 'Command exact match failed: gamemode');
assert(matchAnswer(dyes, 'grey dye').displayName === 'Gray Dye', 'UK spelling failed: grey dye');
assert(matchAnswer(tools, 'chainmail armour').displayName === 'Chainmail Chestplate', 'UK spelling failed: chainmail armour');

// 2. Non-auto-entered hints (must NOT match directly, must suggest expected canonical answer without leaking tier)
const hintCases = [
  [ores, 'diamnod', 'Diamond'],
  [passive, 'axoltol', 'Axolotl'],
  [neutral, 'wofl', 'Wolf'],
  [mobs, 'blze', 'Blaze'],
  [mobs, 'gast', 'Ghast'],
  [mobs, 'zombe', 'Zombie'],
  [mobs, 'enderma', 'Enderman'],
  [stones, 'deep slate', 'Deepslate'],
  [ores, 'red stone', 'Redstone'],
  [tools, 'totem undying', 'Totem of Undying'],
  [ores, 'heart sea', 'Heart of the Sea'],
  [woods, 'oak dark', 'Dark Oak'],
  [redstone, 'calibratd sculk senor', 'Calibrated Sculk Sensor'],
  [mobs, 'withr skelton', 'Wither Skeleton'],
  [stones, 'obby', 'Obsidian']
];

for (const [promptObj, typo, expected] of hintCases) {
  const res = matchAnswer(promptObj, typo, { fuzzyMode: 'lenient' });
  assert(!res.matched, `Typo "${typo}" must NOT auto-match directly`);
  assert(res.reason === 'suggest', `Typo "${typo}" expected reason='suggest', got '${res.reason}'`);
  assert(res.suggestions?.[0]?.displayName === expected, `Typo "${typo}" expected first hint "${expected}", got "${res.suggestions?.[0]?.displayName}"`);
  assert(!('tier' in (res.suggestions?.[0] || {})), `Suggestion for "${typo}" must not leak tier`);
  assert(!('points' in (res.suggestions?.[0] || {})), `Suggestion for "${typo}" must not leak points`);
}

// 3. excludeIds handling (filters used answers & returns used_suggest when only a used answer matches)
const zombieIdx = mobs.answers.findIndex(x => x.name === 'Zombie');
const zombieId = `${mobs.id}:${zombieIdx}`;
const usedRes = matchAnswer(mobs, 'zombe', { fuzzyMode: 'lenient', excludeIds: new Set([zombieId]) });
assert(!usedRes.matched && usedRes.reason === 'used_suggest' && usedRes.usedSuggestion?.displayName === 'Zombie',
  `Expected used_suggest for excluded Zombie, got ${JSON.stringify(usedRes)}`);
assert(getSuggestions(mobs, 'Zombie').length === 0, 'Exact match should not show suggestions');

// 4. Strict mode returns no suggestions for typos/swaps
const strictTypo = matchAnswer(mobs, 'enderma', { fuzzyMode: 'strict' });
assert(!strictTypo.matched && strictTypo.reason === 'not_found' && strictTypo.suggestions.length === 0,
  'Strict mode should reject enderma with no suggestions');
const strictSwap = matchAnswer(woods, 'oak dark', { fuzzyMode: 'strict' });
assert(!strictSwap.matched && strictSwap.reason === 'not_found' && strictSwap.suggestions.length === 0,
  'Strict mode should reject word-order swap with no suggestions');

// 5. Short gibberish & non-Minecraft answers return not_found with no suggestions
for (const junk of ['zox', 'abc', 'pikachu']) {
  const jr = matchAnswer(mobs, junk, { fuzzyMode: 'lenient' });
  assert(!jr.matched && jr.reason === 'not_found' && jr.suggestions.length === 0,
    `Junk "${junk}" should return not_found with no suggestions`);
}

if (errors > 0) {
  console.error(`\nValidation FAILED with ${errors} error(s).`);
  process.exit(1);
}

console.log(`✓ All ${ALL_PROMPTS.length} categories valid (${totalAnswers} total entries across ${validPacks.size} packs).`);
console.log('✓ All direct-match and non-auto-entered hint assertions passed.');
