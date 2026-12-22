import { MOB_PROMPTS } from './prompts-mobs.js';
import { BLOCK_PROMPTS } from './prompts-blocks.js';
import { WORLD_PROMPTS } from './prompts-world.js';
import { TECH_PROMPTS } from './prompts-tech.js';

export const PACKS = [
  { id: 'all', name: 'ALL MINECRAFT', short: 'ALL' },
  { id: 'mobs', name: 'MOBS & BOSSES', short: 'MOBS' },
  { id: 'blocks', name: 'BLOCKS & ITEMS', short: 'BLOCKS' },
  { id: 'world', name: 'BIOMES & WORLD', short: 'WORLD' },
  { id: 'tech', name: 'MAGIC & TECH', short: 'TECH' }
];

export const ALL_PROMPTS = [
  ...MOB_PROMPTS,
  ...BLOCK_PROMPTS,
  ...WORLD_PROMPTS,
  ...TECH_PROMPTS
];

export const PROMPT_MAP = Object.fromEntries(ALL_PROMPTS.map(p => [p.id, p]));

export function getPromptsByPack(packId = 'all') {
  if (!packId || packId === 'all') return ALL_PROMPTS;
  const filtered = ALL_PROMPTS.filter(p => p.pack === packId);
  return filtered.length ? filtered : ALL_PROMPTS;
}

export const TIER_META = {
  miss:      { label: 'MISS',              points: 0,   meter: 0,   color: '#3d4f6e', badge: '⬜' },
  plankton:  { label: 'PLANKTON',          points: 10,  meter: 12,  color: '#7d93b8', badge: '🟦' },
  tooclever: { label: 'TOO CLEVER',        points: 15,  meter: 18,  color: '#ff9f43', badge: '🟧' },
  schooler:  { label: 'SCHOOLER',          points: 30,  meter: 28,  color: '#6ee7b7', badge: '🟩' },
  rare:      { label: 'RARE',              points: 60,  meter: 48,  color: '#4de3ff', badge: '💎' },
  deepcut:   { label: 'DEEP CUT',          points: 85,  meter: 72,  color: '#ff5d8f', badge: '🌸' },
  krillion:  { label: 'ONE IN A KRILLION', points: 100, meter: 100, color: '#ffd166', badge: '⭐' }
};
