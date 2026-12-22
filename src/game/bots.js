// Smart Minecraft bots for solo/fill play with realistic typing simulation & rarity picks.
export const BOT_ROSTER = [
  { name: 'Steve',    buddy: 'creeper' },
  { name: 'Alex',     buddy: 'axolotl' },
  { name: 'Piglin',   buddy: 'puffer' },
  { name: 'Villager', buddy: 'turtle' },
  { name: 'Allay',    buddy: 'glow_squid' },
  { name: 'Ender',    buddy: 'enderman' },
  { name: 'Warden',   buddy: 'warden' },
  { name: 'Elder',    buddy: 'guardian' },
  { name: 'Squiddy',  buddy: 'squid' },
  { name: 'Sniffer',  buddy: 'axolotl' },
  { name: 'Breeze',   buddy: 'glow_squid' },
  { name: 'Golem',    buddy: 'guardian' },
  { name: 'Strider',  buddy: 'puffer' },
  { name: 'Drowned',  buddy: 'squid' },
  { name: 'Blaze',    buddy: 'creeper' }
];

export function createBotPlayer(existingNames = new Set()) {
  const available = BOT_ROSTER.filter(b => !existingNames.has(b.name));
  const pick = available.length
    ? available[Math.floor(Math.random() * available.length)]
    : { name: `Miner${Math.floor(Math.random() * 90 + 10)}`, buddy: 'creeper' };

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
  const safeMax = Math.max(1400, Math.min(5400, fuseRemainingMs - 1400));
  const min = Math.min(1300, safeMax - 200);
  return Math.max(900, min + Math.random() * Math.max(300, safeMax - min));
}
