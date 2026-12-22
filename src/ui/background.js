// Full-screen low-res pixel canvas rendering:
// - 'reef' theme: Minecraft Ocean Monument & Coral Reef arena (mirrors krillion.io/party)
// - 'surface' theme: Blocky daytime sky, pixel clouds, oak boat silhouette & deep ocean (mirrors krillion.io/)

export class BackgroundCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.theme = 'reef';
    this.reducedMotion = false;
    this.t = 0;
    this.raf = null;
    this.pxW = 320;
    this.pxH = 180;
    this.bubbles = [];
    this.sandTiles = [];
    this.initProps();
    this.resize();
    window.addEventListener('resize', this._onResize = () => this.resize());
  }

  initProps() {
    this.bubbles = Array.from({ length: 34 }, (_, i) => ({
      x: (i * 41 + 17) % 320,
      y: (i * 29) % 180,
      speed: 0.14 + (i % 5) * 0.05,
      size: i % 4 === 0 ? 2 : 1,
      sway: i * 1.1
    }));

    this.sandTiles = Array.from({ length: 90 }, (_, i) => ({
      x: (i * 53 + 7) % 320,
      y: 132 + ((i * 19) % 48),
      c: i % 3 === 0 ? '#1b4754' : i % 5 === 0 ? '#2b6770' : '#12313e'
    }));

    this.clouds = [
      { x: 18, y: 14, w: 54, h: 10 },
      { x: 120, y: 22, w: 42, h: 8 },
      { x: 215, y: 10, w: 66, h: 12 },
      { x: 270, y: 34, w: 38, h: 7 }
    ];
  }

  setTheme(theme) {
    this.theme = theme === 'surface' ? 'surface' : 'reef';
    this.draw(this.t);
  }

  setReducedMotion(flag) {
    this.reducedMotion = !!flag;
    if (this.reducedMotion) {
      this.stop();
      this.draw(0);
    } else {
      this.start();
    }
  }

  resize() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.pxH = 180;
    this.pxW = Math.max(140, Math.min(380, Math.round(this.pxH * aspect)));
    this.canvas.width = this.pxW;
    this.canvas.height = this.pxH;
    this.ctx.imageSmoothingEnabled = false;
    this.draw(this.t);
  }

  start() {
    if (this.raf || this.reducedMotion) return;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.t += dt;
      this.draw(this.t);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  }

  destroy() {
    this.stop();
    window.removeEventListener('resize', this._onResize);
  }

  draw(t) {
    if (this.theme === 'surface') {
      this.drawSurface(t);
    } else {
      this.drawReef(t);
    }
  }

  drawReef(t) {
    const ctx = this.ctx;
    const W = this.pxW;
    const H = this.pxH;

    // Deep abyss to teal ocean monument water gradient (stepped pixel bands)
    const bands = [
      '#061121', '#07172b', '#091f38', '#0a2644', '#0c2e4f',
      '#0e3657', '#0f3c5c', '#0b2d47', '#081f33', '#051221'
    ];
    const bandH = Math.ceil(H / bands.length);
    bands.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(0, i * bandH, W, bandH + 1);
    });

    // Overhead underwater sunbeams swaying gently
    const beamCount = 5;
    for (let i = 0; i < beamCount; i++) {
      const bx = (W / beamCount) * i + 18 + Math.sin(t * 0.4 + i * 1.4) * 8;
      const bw = 18 + (i % 2) * 10;
      ctx.fillStyle = 'rgba(77, 227, 255, 0.045)';
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx + bw, 0);
      ctx.lineTo(bx + bw + 26, H * 0.85);
      ctx.lineTo(bx + 12, H * 0.85);
      ctx.closePath();
      ctx.fill();
    }

    // Distant Ocean Monument silhouette in the background
    const cx = Math.floor(W / 2);
    const monY = H - 72;
    ctx.fillStyle = '#092438';
    ctx.fillRect(cx - 56, monY + 10, 112, 42);
    ctx.fillRect(cx - 42, monY + 2, 84, 12);
    ctx.fillRect(cx - 26, monY - 8, 52, 12);
    ctx.fillRect(cx - 10, monY - 14, 20, 8);
    // Monument pillars
    ctx.fillStyle = '#0c3048';
    for (let px = -50; px <= 46; px += 16) {
      ctx.fillRect(cx + px, monY + 10, 6, 40);
    }
    // Glowing sea lanterns in monument
    ctx.fillStyle = 'rgba(130, 245, 255, 0.35)';
    ctx.fillRect(cx - 3, monY - 8, 6, 4);
    ctx.fillRect(cx - 24, monY + 18, 4, 4);
    ctx.fillRect(cx + 20, monY + 18, 4, 4);

    // Sandy/prismarine arena floor
    const floorY = H - 46;
    ctx.fillStyle = '#0e2838';
    ctx.fillRect(0, floorY, W, 46);
    ctx.fillStyle = '#14384a';
    ctx.fillRect(0, floorY + 2, W, 6);
    ctx.fillStyle = '#0b1e2b';
    ctx.fillRect(0, floorY + 18, W, 28);

    // Textured floor pixel arena spotlight (like krillion.io/party arena ring)
    ctx.fillStyle = 'rgba(77, 227, 255, 0.08)';
    ctx.fillRect(cx - 56, floorY + 6, 112, 22);
    ctx.fillStyle = 'rgba(77, 227, 255, 0.14)';
    ctx.fillRect(cx - 36, floorY + 10, 72, 14);

    // Scattered prismarine & sand pixels
    for (const s of this.sandTiles) {
      const sx = Math.floor((s.x / 320) * W);
      const sy = Math.min(H - 2, Math.floor((s.y / 180) * H));
      if (sy >= floorY) {
        ctx.fillStyle = s.c;
        ctx.fillRect(sx, sy, 3, 2);
      }
    }

    // Left & right foreground prismarine ruins pillars + glowing sea lanterns
    this.drawPillar(ctx, 10, floorY - 38, 18, 44);
    this.drawPillar(ctx, 28, floorY - 18, 14, 24);
    this.drawPillar(ctx, W - 28, floorY - 42, 18, 48);
    this.drawPillar(ctx, W - 44, floorY - 22, 14, 28);

    // Swaying pixel kelp stalks flanking edges
    const kelpSpots = [4, 24, 48, 66, W - 66, W - 48, W - 22, W - 6];
    kelpSpots.forEach((kx, idx) => {
      const h = 38 + (idx % 3) * 16;
      for (let seg = 0; seg < h; seg += 5) {
        const sway = Math.round(Math.sin(t * 1.4 + idx * 0.9 + seg * 0.08) * (seg > 15 ? 2 : 1));
        ctx.fillStyle = seg % 10 === 0 ? '#1e6b4f' : '#144c3c';
        ctx.fillRect(Math.floor(kx) + sway, floorY + 2 - seg, 3, 5);
        if (seg > 10 && seg % 15 === 0) {
          ctx.fillStyle = '#268a65';
          ctx.fillRect(Math.floor(kx) + sway + (idx % 2 === 0 ? 3 : -2), floorY + 2 - seg, 2, 2);
        }
      }
    });

    // Pixel Coral Clusters (tube coral pink, brain coral cyan, fire coral amber)
    this.drawCoral(ctx, 36, floorY + 6, '#b83c6b', '#ff5d8f');
    this.drawCoral(ctx, 56, floorY + 12, '#1f6f8a', '#4de3ff');
    this.drawCoral(ctx, W - 58, floorY + 10, '#a6581e', '#ff9f43');
    this.drawCoral(ctx, W - 38, floorY + 16, '#b83c6b', '#ff5d8f');
    this.drawCoral(ctx, 84, floorY + 18, '#1e6378', '#4de3ff');
    this.drawCoral(ctx, W - 86, floorY + 20, '#967622', '#ffd166');

    // Sea lantern subtle blocks
    const pulse = 0.72 + Math.sin(t * 2.2) * 0.16;
    this.drawSeaLantern(ctx, 16, floorY - 24, pulse);
    this.drawSeaLantern(ctx, W - 22, floorY - 28, pulse);

    // Rising pixel air bubbles
    for (const b of this.bubbles) {
      const by = (b.y - t * b.speed * 55) % H;
      const y = by < 0 ? by + H : by;
      const bx = ((b.x / 320) * W + Math.sin(t * 1.5 + b.sway) * 2.5) | 0;
      ctx.fillStyle = 'rgba(180, 240, 255, 0.35)';
      ctx.fillRect(bx, y | 0, b.size, b.size);
      ctx.fillStyle = 'rgba(232, 241, 255, 0.55)';
      ctx.fillRect(bx, y | 0, 1, 1);
    }

    // Subtle deep bottom fade so bottom input/cards always pop
    const grad = ctx.createLinearGradient(0, H - 36, 0, H);
    grad.addColorStop(0, 'rgba(5, 10, 20, 0)');
    grad.addColorStop(1, 'rgba(5, 10, 20, 0.88)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, H - 36, W, 36);
  }

  drawPillar(ctx, x, y, w, h) {
    ctx.fillStyle = '#0e2c3b';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#184457';
    ctx.fillRect(x, y, w, 4);
    ctx.fillRect(x + 2, y, 2, h);
    // Brick seams
    ctx.fillStyle = '#071924';
    for (let by = y + 8; by < y + h; by += 8) {
      ctx.fillRect(x, by, w, 1);
    }
  }

  drawSeaLantern(ctx, x, y, pulse) {
    ctx.fillStyle = '#1d4d5e';
    ctx.fillRect(x, y, 6, 6);
    ctx.fillStyle = `rgba(140, 246, 255, ${pulse})`;
    ctx.fillRect(x + 1, y + 1, 4, 4);
    ctx.fillStyle = `rgba(232, 251, 255, ${pulse})`;
    ctx.fillRect(x + 2, y + 2, 2, 2);
  }

  drawCoral(ctx, x, y, dark, bright) {
    ctx.fillStyle = dark;
    ctx.fillRect(x, y - 6, 3, 8);
    ctx.fillRect(x + 4, y - 10, 3, 12);
    ctx.fillRect(x + 8, y - 5, 3, 7);
    ctx.fillStyle = bright;
    ctx.fillRect(x, y - 7, 3, 2);
    ctx.fillRect(x + 4, y - 11, 3, 2);
    ctx.fillRect(x + 8, y - 6, 3, 2);
  }

  drawSurface(t) {
    const ctx = this.ctx;
    const W = this.pxW;
    const H = this.pxH;
    const horizon = Math.floor(H * 0.48);

    // Blocky daytime sky gradient
    const sky = ['#7ec8e8', '#95d6ef', '#aee3f5', '#c8eef9', '#dcf5fc'];
    const band = Math.ceil(horizon / sky.length);
    sky.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, i * band, W, band + 1);
    });

    // Warm square Minecraft sun
    ctx.fillStyle = 'rgba(255, 248, 196, 0.4)';
    ctx.fillRect(W - 46, 8, 28, 28);
    ctx.fillStyle = '#fff5bd';
    ctx.fillRect(W - 40, 14, 16, 16);

    // Drifting Minecraft blocky clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    for (const cl of this.clouds) {
      const cx = (((cl.x + t * 4) % (W + cl.w + 20)) - cl.w) | 0;
      ctx.fillRect(cx, cl.y, cl.w, cl.h);
      ctx.fillStyle = 'rgba(215, 236, 247, 0.75)';
      ctx.fillRect(cx, cl.y + cl.h - 2, cl.w, 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    }

    // Minecraft Oak Boat silhouette bobbing on horizon
    const bob = Math.round(Math.sin(t * 2) * 1.5);
    const bx = Math.floor(W * 0.24);
    const by = horizon - 8 + bob;
    ctx.fillStyle = '#0f1d2e';
    ctx.fillRect(bx, by + 5, 28, 5);
    ctx.fillRect(bx - 3, by + 3, 34, 3);
    ctx.fillRect(bx + 12, by - 9, 2, 14);
    ctx.fillStyle = '#ff5d8f';
    ctx.fillRect(bx + 14, by - 9, 10, 6);
    ctx.fillRect(bx + 24, by - 8, 2, 4);

    // Deep abyss ocean below horizon
    const ocean = ['#143d59', '#0e2c45', '#091f34', '#061324', '#050a14', '#040811'];
    const ob = Math.ceil((H - horizon) / ocean.length);
    ocean.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, horizon + i * ob, W, ob + 1);
    });

    // Subtle waterline foam shimmer
    ctx.fillStyle = 'rgba(232, 241, 255, 0.35)';
    for (let x = 0; x < W; x += 12) {
      const wave = Math.sin(t * 2 + x * 0.15) > 0.2 ? 1 : 0;
      ctx.fillRect(x, horizon + wave, 8, 1);
    }
  }
}
