// Smart science bots for solo/fill play with realistic typing simulation & rarity picks.
export const BOT_ROSTER = [
  { name: 'Newton',   buddy: 'atom' },
  { name: 'Curie',    buddy: 'flask' },
  { name: 'Darwin',   buddy: 'cell' },
  { name: 'Faraday',  buddy: 'magnet' },
  { name: 'Franklin', buddy: 'dna' },
  { name: 'Hooke',    buddy: 'scope' },
  { name: 'Stokes',   buddy: 'prism' },
  { name: 'Galileo',  buddy: 'planet' },
  { name: 'Tesla',    buddy: 'volt' },
  { name: 'Mendel',   buddy: 'cell' },
  { name: 'Bohr',     buddy: 'atom' },
  { name: 'Avogadro', buddy: 'flask' },
  { name: 'Maxwell',  buddy: 'magnet' },
  { name: 'Joule',    buddy: 'volt' },
  { name: 'Kepler',   buddy: 'planet' }
];

export function createBotPlayer(existingNames = new Set()) {
  const available = BOT_ROSTER.filter(b => !existingNames.has(b.name));
  const pick = available.length
    ? available[Math.floor(Math.random() * available.length)]
    : { name: `Scholar${Math.floor(Math.random() * 90 + 10)}`, buddy: 'atom' };

  return {
    id: 'bot_' + Math.random().toString(36).slice(2, 9),
    name: pick.name,
    buddy: pick.buddy,
    isBot: true,
    isHost: false
  };
}

export function pickBotAnswer(promptObj, usedIdsSet) {
  const unused = promptObj.answers
    .map((ans, idx) => ({ ans, id: `${promptObj.id}:${idx}` }))
    .filter(item => !usedIdsSet.has(item.id));

  if (unused.length === 0) return null;

  // Natural bot stumble probability when few answers remain
  const usedRatio = usedIdsSet.size / Math.max(1, promptObj.answers.length);
  const missChance = usedRatio > 0.72 ? 0.45 : usedRatio > 0.5 ? 0.2 : 0.06;
  if (Math.random() < missChance) return null;

  // Weight toward Plankton/Schooler/Rare with occasional Deep Cut / Krillion
  const weights = {
    plankton: 5,
    tooclever: 4,
    schooler: 4,
    rare: 2.5,
    deepcut: 0.9,
    krillion: 0.25
  };

  let total = 0;
  for (const item of unused) {
    total += weights[item.ans.tier] || 1;
  }
  let r = Math.random() * total;
  for (const item of unused) {
    r -= weights[item.ans.tier] || 1;
    if (r <= 0) return item.ans.name;
  }
  return unused[0].ans.name;
}

export function getBotThinkDelayMs(fuseRemainingMs) {
  const safeMax = Math.max(1000, Math.min(5000, fuseRemainingMs - 1100));
  const min = Math.min(700, safeMax - 200);
  return Math.max(700, min + Math.random() * Math.max(250, safeMax - min));
}
