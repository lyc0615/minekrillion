// Hand-crafted 16x16 pixel-art Science buddies and pixel heart icons.
// Rendered as crisp SVG rects with zero external image dependencies.

function matrixToSvg(grid, palette, { className = '', size = null, viewBox = null, label = '' } = {}) {
  const h = grid.length;
  const w = grid[0].length;
  const rects = [];
  for (let y = 0; y < h; y++) {
    const row = grid[y];
    let x = 0;
    while (x < w) {
      const ch = row[x];
      const color = palette[ch];
      if (!color) {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < w && row[x + run] === ch) run++;
      rects.push(`<rect x="${x}" y="${y}" width="${run}" height="1" fill="${color}"/>`);
      x += run;
    }
  }
  const vb = viewBox || `0 0 ${w} ${h}`;
  const sizeAttr = size ? ` width="${size}" height="${size}"` : '';
  const clsAttr = className ? ` class="${className}"` : '';
  const aria = label ? ` role="img" aria-label="${label}"` : ` aria-hidden="true"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" shape-rendering="crispEdges"${sizeAttr}${clsAttr}${aria}>${rects.join('')}</svg>`;
}

export const BUDDIES = [
  {
    id: 'atom',
    name: 'ATOM',
    tag: 'PHYS',
    grid: [
      '................',
      '..cc........pp..',
      '.c..cc....pp..p.',
      '.c...cc..pp...p.',
      '..cc..c..p..pp..',
      '...cc.cggp.pp...',
      '....ccgGGgpp....',
      '.....cgGGgp.....',
      '.....pgGGgc.....',
      '....ppgGGgcc....',
      '...pp.pggc.cc...',
      '..pp..p..c..cc..',
      '.p...pp..cc...c.',
      '.p..pp....cc..c.',
      '..pp........cc..',
      '................'
    ],
    palette: {
      c: '#4de3ff',
      p: '#ff5d8f',
      g: '#d4921e',
      G: '#ffd166'
    }
  },
  {
    id: 'flask',
    name: 'FLASK',
    tag: 'CHEM',
    grid: [
      '.....wwwwww.....',
      '......w..w......',
      '......w..w..c...',
      '......w..w......',
      '.....w....w..C..',
      '.....w.c..w.....',
      '....w..C...w....',
      '....w.ggg..w....',
      '...w.gGGgG..w...',
      '...w.gGgGGg.w...',
      '..w.gggggggg.w..',
      '..w.gGgggGGg.w..',
      '..w.gggggggg.w..',
      '..w..GGGGGG..w..',
      '...wwwwwwwwww...',
      '................'
    ],
    palette: {
      w: '#e8f1ff',
      g: '#259e7a',
      G: '#6ee7b7',
      c: '#4de3ff',
      C: '#c2f9ff'
    }
  },
  {
    id: 'dna',
    name: 'HELIX',
    tag: 'BIO',
    grid: [
      '..cc........pp..',
      '..cC........Pp..',
      '...cggGGGGggp...',
      '....cc....pp....',
      '.....cC..Pp.....',
      '......ccpp......',
      '.....pp..cc.....',
      '....pggggggc....',
      '...pp......cc...',
      '..pp........cc..',
      '...pGggggggGc...',
      '....pp....cc....',
      '.....pP..Cc.....',
      '......ppcc......',
      '.....cc..pp.....',
      '....cc....pp....'
    ],
    palette: {
      c: '#4de3ff',
      C: '#b3f6ff',
      p: '#ff5d8f',
      P: '#ffb3cb',
      g: '#ffd166',
      G: '#ff9f43'
    }
  },
  {
    id: 'magnet',
    name: 'MAGNET',
    tag: 'FORCE',
    grid: [
      '................',
      '..www......www..',
      '..wWw......wWw..',
      '..rrr......ccc..',
      '..rRr......cCc..',
      '..rrr......ccc..',
      '..rrr......ccc..',
      '..rrr......ccc..',
      '..rrr......ccc..',
      '..rrr......ccc..',
      '..rrrr....cccc..',
      '...rrrr..cccc...',
      '....rrrrcccc....',
      '.....rrRRcc.....',
      '................',
      '................'
    ],
    palette: {
      w: '#e8f1ff',
      W: '#a7bad9',
      r: '#ff4268',
      R: '#c71f42',
      c: '#4de3ff',
      C: '#1f8ea8'
    }
  },
  {
    id: 'prism',
    name: 'PRISM',
    tag: 'LIGHT',
    grid: [
      '................',
      '.......ww.......',
      '......wccw......',
      '......wcCw......',
      '.....wccccw.....',
      '.....wcccCwrrrr.',
      'wwwwwwccCccoooo.',
      '....wcccCccyyyy.',
      '...wcccCcccgggg.',
      '...wccCcccccccc.',
      '..wccCcccccbbbb.',
      '..wccccccccw....',
      '.wccccccccccw...',
      '.wwwwwwwwwwww...',
      '................',
      '................'
    ],
    palette: {
      w: '#e8f1ff',
      c: '#183f5c',
      C: '#4de3ff',
      r: '#ff5d8f',
      o: '#ff9f43',
      y: '#ffd166',
      g: '#6ee7b7',
      b: '#4de3ff'
    }
  },
  {
    id: 'cell',
    name: 'CELL',
    tag: 'LIFE',
    grid: [
      '................',
      '....gggggggg....',
      '..ggGGGGGGGGgg..',
      '.gGGgGGGGGGgGGg.',
      '.gGggGGppGGggGg.',
      'gGGgGGpPPpGGcGGg',
      'gGGGGgpPPpgGCcGg',
      'gGGyGGpPPpGGcGGg',
      'gGyYGGgppgGGGGGg',
      'gGGyGGGGGGGGgGGg',
      '.gGGGGGggGGGGg..',
      '.gGGccGGGGGGgG..',
      '..ggGGgGGgGGgg..',
      '....gggggggg....',
      '................',
      '................'
    ],
    palette: {
      g: '#1e6b4f',
      G: '#3ab88a',
      p: '#ff5d8f',
      P: '#ffd1dc',
      c: '#4de3ff',
      C: '#c2f9ff',
      y: '#ff9f43',
      Y: '#ffd166'
    }
  },
  {
    id: 'planet',
    name: 'SATURN',
    tag: 'SPACE',
    grid: [
      '................',
      '................',
      '.....gggggg.....',
      '...ggGGGGGGgg...',
      '...goooooooog.cc',
      '..gGGGGGGGGggccc',
      '..gGGyyyyGGgccc.',
      '.cggGGGGGGgccc..',
      'ccggoooooogcc...',
      'cccgGGGGGgcc....',
      '.ccggggggcc.....',
      '..ccggggcc......',
      '...cccccc.......',
      '................',
      '................',
      '................'
    ],
    palette: {
      g: '#c7841e',
      G: '#ffd166',
      o: '#ff9f43',
      y: '#fff0b3',
      c: '#4de3ff'
    }
  },
  {
    id: 'scope',
    name: 'SCOPE',
    tag: 'LAB',
    grid: [
      '........cc......',
      '.......cCCc.....',
      '......cCCc......',
      '......cCCc......',
      '.....cCCCc..ww..',
      '.....cCCCc...ww.',
      '....cCCc.ww...w.',
      '....ccc...ww..w.',
      '..........ww..w.',
      '...wwwwww..w.ww.',
      '....cCCc...www..',
      '.....gg...wwww..',
      '.........wwwww..',
      '..wwwwwwwwwwww..',
      '..dddddddddddd..',
      '................'
    ],
    palette: {
      c: '#259eb0',
      C: '#4de3ff',
      w: '#e8f1ff',
      d: '#4f6d94',
      g: '#6ee7b7'
    }
  },
  {
    id: 'volt',
    name: 'VOLT',
    tag: 'ION',
    grid: [
      '................',
      '........gggggg..',
      '.......gGGGGGg..',
      '......gGGGGgg...',
      '.....gGGGGg.....',
      '....gGGGGg......',
      '...gGGGGGGGGgg..',
      '..gGGGGGGGGGGg..',
      '.......gGGGGg...',
      '......gGGGGg....',
      '.....gGGGgg.....',
      '....gGGgg.......',
      '...gGgg.........',
      '..ggg...........',
      '..c.............',
      '................'
    ],
    palette: {
      g: '#ff9f43',
      G: '#ffd166',
      c: '#4de3ff'
    }
  }
];

export const BUDDY_MAP = Object.fromEntries(BUDDIES.map(b => [b.id, b]));

export function renderBuddySvg(buddyId, size = 40, className = '') {
  const buddy = BUDDY_MAP[buddyId] || BUDDIES[0];
  return matrixToSvg(buddy.grid, buddy.palette, {
    size,
    className: `pixel-sprite ${className}`.trim(),
    label: buddy.name
  });
}

// Pixel hearts (9x9 grid)
const HEART_GRIDS = {
  full: {
    grid: [
      '.kk...kk.',
      'krrk.krrk',
      'krwrkrRRk',
      'krrrrrRRk',
      'krrrrrrRk',
      '.krrrrRk.',
      '..krrRk..',
      '...kRk...',
      '....k....'
    ],
    palette: {
      k: '#050a14',
      r: '#ff3b5c',
      R: '#c71f42',
      w: '#ffd1dc'
    }
  },
  empty: {
    grid: [
      '.kk...kk.',
      'kddk.kddk',
      'kdddddddk',
      'kdddddddk',
      'kdddddddk',
      '.kdddddk.',
      '..kdddk..',
      '...kdk...',
      '....k....'
    ],
    palette: {
      k: '#050a14',
      d: '#1b2c47'
    }
  },
  gold: {
    grid: [
      '.kk...kk.',
      'kggk.kggk',
      'kgwgkgGGk',
      'kgggggGGk',
      'kggggggGk',
      '.kggggGk.',
      '..kggGk..',
      '...kGk...',
      '....k....'
    ],
    palette: {
      k: '#050a14',
      g: '#ffd166',
      G: '#d4921e',
      w: '#fff8db'
    }
  }
};

export function renderHeartSvg(type = 'full', size = 16) {
  const def = HEART_GRIDS[type] || HEART_GRIDS.full;
  return matrixToSvg(def.grid, def.palette, { size, className: `pixel-sprite mc-heart mc-heart--${type}` });
}

export function renderHeartsRow(hearts, maxHearts = 5, size = 15) {
  const shown = Math.max(maxHearts, hearts);
  let html = '';
  for (let i = 0; i < Math.min(shown, 5); i++) {
    if (i < hearts) {
      html += renderHeartSvg(i >= 3 ? 'gold' : 'full', size);
    } else {
      html += renderHeartSvg('empty', size);
    }
  }
  return `<span class="hearts-row" aria-label="${hearts} hearts">${html}</span>`;
}
