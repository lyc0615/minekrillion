import { PHYSICS_PROMPTS } from './prompts-physics.js';
import { CHEMISTRY_PROMPTS } from './prompts-chemistry.js';
import { BIOLOGY_PROMPTS } from './prompts-biology.js';
import { EARTH_PROMPTS } from './prompts-earth.js';
import { LAB_PROMPTS } from './prompts-lab.js';
import { CHALLENGE_PROMPTS } from './prompts-challenges.js';

export const PACKS = [
  { id: 'all',        name: 'ALL SCIENCE',       short: 'ALL' },
  { id: 'physics',    name: 'PHYSICS · IAL U1',  short: 'PHYS' },
  { id: 'chemistry',  name: 'CHEM · IAL U1',     short: 'CHEM' },
  { id: 'biology',    name: 'BIOLOGY · IAL U1',  short: 'BIO' },
  { id: 'earth',      name: 'EARTH & SPACE',     short: 'EARTH' },
  { id: 'lab',        name: 'LAB & SCIENTISTS',  short: 'LAB' },
  { id: 'challenges', name: 'CHALLENGES',        short: 'CHAL' }
];

export const ALL_PROMPTS = [
  ...PHYSICS_PROMPTS,
  ...CHEMISTRY_PROMPTS,
  ...BIOLOGY_PROMPTS,
  ...EARTH_PROMPTS,
  ...LAB_PROMPTS,
  ...CHALLENGE_PROMPTS
];

export const TOTAL_ANSWERS = ALL_PROMPTS.reduce((sum, p) => sum + p.answers.length, 0);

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
