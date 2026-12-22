// Hand-crafted 16x16 pixel-art Minecraft buddies, pufferfish states, and heart icons.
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
    id: 'axolotl',
    name: 'AXOLOTL',
    tag: 'LUCY',
    grid: [
      '................',
      '..g..........g..',
      '.ggg..gggg..ggg.',
      '.gg.pppppppp.gg.',
      '..gppPPppPPppg..',
      '.ggppPppppPppgg.',
      '.ggppkppppkppgg.',
      '..gppkppppkppg..',
      '..gppppbbppppg..',
      '...ppPPppPPpp...',
      '...pppppppppp...',
      '....ppSSSSpp....',
      '....pSSSSSSp....',
      '.....pp..pp.....',
      '................',
      '................'
    ],
    palette: {
      g: '#ff6ba9',
      p: '#ffc2dc',
      P: '#f29bc0',
      k: '#1c1026',
      b: '#e85b8e',
      S: '#ffe3ef'
    }
  },
  {
    id: 'puffer',
    name: 'PUFFER',
    tag: 'BLOCK',
    grid: [
      '.......ww.......',
      '....w.yyyy.w....',
      '...yyyYYYYyyy...',
      '..yyYYyYYyYYyy..',
      '.wyYYYyYYyYYYyw.',
      '..yYYkyYYykYYy..',
      '..yYkwyYYywkYy..',
      '..yYYYyppYYYYy..',
      '.wyYYYppppYYYyw.',
      '..yyYYYppYYYyy..',
      '..wwyyyyyyyyww..',
      '...wwwwwwwwww...',
      '....w.w..w.w....',
      '................',
      '................',
      '................'
    ],
    palette: {
      w: '#e8f1ff',
      y: '#d9a42e',
      Y: '#f6d155',
      k: '#0b1424',
      p: '#b8761d'
    }
  },
  {
    id: 'guardian',
    name: 'GUARDIAN',
    tag: 'PRISM',
    grid: [
      '....o......o....',
      '...o.tttttt.o...',
      '..t.tTTttTTt.t..',
      '..ttTttwwttTtt..',
      '.otTTtwbbwtTTto.',
      '..tTTtwkKwtTTt..',
      '..tTTtwbbwtTTt..',
      '.otTTttwwttTTto.',
      '..ttTTttttTTtt..',
      '..t.tTTTTTTt.t..',
      '...o.ttddtt.o...',
      '....o..dd..o....',
      '.......dd.......',
      '......dddd......',
      '................',
      '................'
    ],
    palette: {
      t: '#4d8a87',
      T: '#79b8b0',
      d: '#2c5c5c',
      o: '#ff8a3d',
      w: '#f4f8ff',
      b: '#ff5d47',
      k: '#101829',
      K: '#02050c'
    }
  },
  {
    id: 'squid',
    name: 'SQUID',
    tag: 'OCEAN',
    grid: [
      '................',
      '....bbbbbbbb....',
      '...bBBBBBBBBb...',
      '...bBbbBBbbBb...',
      '...bBBBBBBBBb...',
      '...bBBkBBkBBb...',
      '...bBkwBBwkBb...',
      '...bBBdBBdBBb...',
      '...bBBBBBBBBb...',
      '....bbbbbbbb....',
      '...bd.bd.db.db..',
      '...bd.bd.db.db..',
      '...bb.bd.db.bb..',
      '...d..bb.bb..d..',
      '......d...d.....',
      '................'
    ],
    palette: {
      b: '#2c4c78',
      B: '#486fa0',
      d: '#1a2f4f',
      k: '#0b111e',
      w: '#d8ebff'
    }
  },
  {
    id: 'glow_squid',
    name: 'GLOW SQUID',
    tag: 'CAVE',
    grid: [
      '................',
      '....cccccccc....',
      '...cCLCCCCLCc...',
      '...cCCcCCcCCc...',
      '...cCCLLLLCCc...',
      '...cCCkCCkCCc...',
      '...cCkwCCwkCc...',
      '...cCLLCCLLCc...',
      '...cCCCCCCCCc...',
      '....ccLccLcc....',
      '...cd.cd.dc.dc..',
      '...cd.cL.Lc.dc..',
      '...cc.cd.dc.cc..',
      '...L..cc.cc..L..',
      '......d...d.....',
      '................'
    ],
    palette: {
      c: '#259eb0',
      C: '#3cd8e8',
      L: '#9dfcff',
      d: '#166375',
      k: '#041a24',
      w: '#ffffff'
    }
  },
  {
    id: 'turtle',
    name: 'TURTLE',
    tag: 'REEF',
    grid: [
      '................',
      '................',
      '.....gggggg.....',
      '....gGGggGGg....',
      '...gGGggggGGg...',
      '..ggGggggggGgg..',
      '.gGgGggssggGgGg.',
      '..gg.gsGGsg.gg..',
      '.....gskksg.....',
      '....gssGGssg....',
      '....gssssssg....',
      '.....gg..gg.....',
      '................',
      '................',
      '................',
      '................'
    ],
    palette: {
      g: '#2e6f33',
      G: '#4ea846',
      s: '#76c959',
      k: '#0a140d'
    }
  },
  {
    id: 'creeper',
    name: 'CREEPER',
    tag: 'BOOM',
    grid: [
      '................',
      '..gggggggggggg..',
      '..gGggGggGggGg..',
      '..gGGggggGGgGg..',
      '..gGkkkggkkkGg..',
      '..gGkkkggkkkGg..',
      '..ggkkkggkkkgg..',
      '..gGGggkkggGGg..',
      '..gGggkkkkggGg..',
      '..ggGgkkkkggGg..',
      '..gGggkggkggGg..',
      '..gggggggggggg..',
      '..gGGgGggGGggg..',
      '..gggggggggggg..',
      '................',
      '................'
    ],
    palette: {
      g: '#41a33f',
      G: '#67d156',
      k: '#0e170e'
    }
  },
  {
    id: 'enderman',
    name: 'ENDERMAN',
    tag: 'VOID',
    grid: [
      '................',
      '..kkkkkkkkkkkk..',
      '..kddddkddkddk..',
      '..kdkkkkkkdkkk..',
      '..kddddkddkddk..',
      '..kmmwMkkMwmkk..',
      '..kmmMMkkMMmkk..',
      '..kdkkkkkkdkkk..',
      '..kkddddddddkk..',
      '..kdkkddddkkdk..',
      '..kkkkkkkkkkkk..',
      '..kdkdkddkdkdk..',
      '..kkkkkkkkkkkk..',
      '................',
      '................',
      '................'
    ],
    palette: {
      k: '#0f0f17',
      d: '#1e1e2b',
      m: '#4de3ff',
      M: '#ff5d8f',
      w: '#e8f1ff'
    }
  },
  {
    id: 'warden',
    name: 'WARDEN',
    tag: 'SCULK',
    grid: [
      'cc............cc',
      '.cc..tttttt..cc.',
      '..ctttTTTTtttc..',
      '.ccttTTTTTTttcc.',
      '...ttddTTddtt...',
      '...ttDDDDDDtt...',
      '..tttddddddttt..',
      '..tTTtcccctTTt..',
      '..tTTtcCCctTTt..',
      '..tttccCCccttt..',
      '...tttccccTTT...',
      '...ttTtdTTttT...',
      '...ttt.tt.ttt...',
      '....tt....tt....',
      '................',
      '................'
    ],
    palette: {
      t: '#0f2c38',
      T: '#1a4957',
      d: '#071821',
      D: '#246673',
      c: '#4de3ff',
      C: '#c2f9ff'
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

// 4 Minecraft Pufferfish states: sleep (lobby), calm (stage 1), half (stage 2), full (stage 3 angry spiky)
const PUFFER_GRIDS = {
  sleep: {
    grid: [
      '................',
      '................',
      '................',
      '................',
      '......yyyy......',
      '....yyyyyyyy....',
      '...yyYYYYYYyy...',
      '..tyYkkYYkkYyt..',
      '..tyYYYYppYYyt..',
      '...yyyyyyyyyy...',
      '...ttsssssstt...',
      '....ttssssTt....',
      '................',
      '................',
      '................',
      '................'
    ],
    palette: {
      y: '#d49d2a',
      Y: '#f6cf57',
      t: '#8b6a2c',
      s: '#f2e8cf',
      T: '#cfc09e',
      k: '#1c1812',
      p: '#c97828'
    }
  },
  calm: {
    grid: [
      '................',
      '................',
      '.......ww.......',
      '.....yyyyyy.....',
      '....yYYYYYYy....',
      '..wyyYYyyYYyyw..',
      '..tyYkwYYwkYyt..',
      '..tyYkkYYkkYyt..',
      '..tyYYYppYYYyt..',
      '...yYYssssYYy...',
      '...twsssssswt...',
      '....ttssssTt....',
      '.....ww..ww.....',
      '................',
      '................',
      '................'
    ],
    palette: {
      w: '#e8f1ff',
      y: '#d9a42e',
      Y: '#f6d155',
      t: '#967028',
      s: '#f4ebd2',
      T: '#d4c39b',
      k: '#09111f',
      p: '#e08926'
    }
  },
  half: {
    grid: [
      '.....w....w.....',
      '...w..yyyy..w...',
      '..w.yyYYYYyy.w..',
      '..yyyYYyyYYyyy..',
      '.wyyYYYYYYYYyyw.',
      '..yYYkwYYwkYYy..',
      '.wyYYkkYYkkYYyw.',
      '..yYYYppppYYYy..',
      '.wyyYYssssYYyyw.',
      '..yyYYssssYYyy..',
      '..wyyssssssyyw..',
      '...twyssssywt...',
      '....w.w..w.w....',
      '................',
      '................',
      '................'
    ],
    palette: {
      w: '#fff5d6',
      y: '#db9b25',
      Y: '#ffdb59',
      t: '#8f621e',
      s: '#faefd4',
      k: '#09111f',
      p: '#ff6f3c'
    }
  },
  full: {
    grid: [
      '..w...w..w...w..',
      '.w.w.yyyyyy.w.w.',
      '..yyyyYYYYyyyy..',
      'w.yyYYrYYrYYyy.w',
      '.yyyYrkYYkrYyyy.',
      'wyyYrrkYYkrrYyyw',
      '.yyYYYrppYYYyy..',
      'wyyYYppPPppYYyyw',
      '.yyYYppPPppYYyy.',
      'wyyYYYppppYYYyyw',
      '.yyyssssssssyyy.',
      'w.yyssSssSssyy.w',
      '..wyyyssssyyyw..',
      '.w..w.yyyy.w..w.',
      '..w...w..w...w..',
      '................'
    ],
    palette: {
      w: '#ffffff',
      y: '#d9761c',
      Y: '#ffc43d',
      r: '#ff4268',
      k: '#050a14',
      p: '#ff5d8f',
      P: '#7d1d3c',
      s: '#fff2cf',
      S: '#e0c690'
    }
  }
};

export function renderPufferSvg(state = 'sleep', size = 128, className = '') {
  const def = PUFFER_GRIDS[state] || PUFFER_GRIDS.sleep;
  return matrixToSvg(def.grid, def.palette, {
    size,
    className: `pixel-sprite puffer-svg ${className}`.trim(),
    label: `Minecraft Pufferfish (${state})`
  });
}

// Minecraft-style pixel hearts (9x9 grid)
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
