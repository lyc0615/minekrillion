// Full-screen low-res pixel canvas rendering:
// - 'reef' theme: Abyssal underwater research dome, sonar arena ring, beacons & kelp (mirrors krillion.io/party)
// - 'surface' theme: Bright daytime sky, pixel clouds, ocean research vessel & deep sea (mirrors krillion.io/)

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
    this.bubbles = Array.from({ length: 36 }, (_, i) => ({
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

    // Deep abyss to teal ocean lab water gradient (stepped pixel bands)
    const bands = [
      '#050e1c', '#07162a', '#091f38', '#0a2644', '#0c2e4f',
      '#0e3657', '#0f3c5c', '#0b2d47', '#081f33', '#051221'
    ];
    const bandH = Math.ceil(H / bands.length);
    bands.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(0, i * bandH, W, bandH + 1);
    });

    // Subtle sonar telemetry grid in deep water
    ctx.fillStyle = 'rgba(77, 227, 255, 0.032)';
    for (let gx = 0; gx < W; gx += 24) {
      ctx.fillRect(gx, 0, 1, H - 44);
    }
    for (let gy = 16; gy < H - 44; gy += 24) {
      ctx.fillRect(0, gy, W, 1);
    }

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

    // Distant Abyssal Research Lab Dome silhouette
    const cx = Math.floor(W / 2);
    const floorY = H - 46;
    const pulse = 0.65 + Math.sin(t * 2.2) * 0.2;

    ctx.fillStyle = '#082033';
    // Side lab wings
    ctx.fillRect(cx - 58, floorY - 16, 20, 18);
    ctx.fillRect(cx + 38, floorY - 16, 20, 18);
    // Curved stepped dome
    ctx.fillRect(cx - 40, floorY - 22, 80, 24);
    ctx.fillRect(cx - 34, floorY - 30, 68, 10);
    ctx.fillRect(cx - 26, floorY - 36, 52, 8);
    ctx.fillRect(cx - 16, floorY - 40, 32, 6);
    // Research antenna spire
    ctx.fillStyle = '#0e3652';
    ctx.fillRect(cx - 1, floorY - 52, 2, 12);
    ctx.fillStyle = `rgba(255, 93, 143, ${0.4 + Math.sin(t * 3.1) * 0.35})`;
    ctx.fillRect(cx - 1, floorY - 54, 2, 2);

    // Subtle dome rib highlights
    ctx.fillStyle = '#0c3048';
    ctx.fillRect(cx - 22, floorY - 34, 2, 34);
    ctx.fillRect(cx + 20, floorY - 34, 2, 34);

    // Glowing cyan observation portholes on dome & wings
    ctx.fillStyle = `rgba(110, 231, 255, ${pulse * 0.55})`;
    for (const px of [-28, -14, -2, 10, 24]) {
      ctx.fillRect(cx + px, floorY - 14, 5, 5);
    }
    ctx.fillStyle = `rgba(77, 227, 255, ${pulse * 0.42})`;
    ctx.fillRect(cx - 50, floorY - 10, 6, 4);
    ctx.fillRect(cx + 44, floorY - 10, 6, 4);

    // Abyssal floor
    ctx.fillStyle = '#0e2838';
    ctx.fillRect(0, floorY, W, 46);
    ctx.fillStyle = '#14384a';
    ctx.fillRect(0, floorY + 2, W, 6);
    ctx.fillStyle = '#0b1e2b';
    ctx.fillRect(0, floorY + 18, W, 28);

    // Subtle glowing sonar arena ring on floor
    ctx.fillStyle = 'rgba(77, 227, 255, 0.08)';
    ctx.fillRect(cx - 58, floorY + 6, 116, 22);
    ctx.fillStyle = 'rgba(77, 227, 255, 0.14)';
    ctx.fillRect(cx - 38, floorY + 10, 76, 14);
    const sonarW = Math.floor(24 + ((t * 18) % 52));
    ctx.fillStyle = `rgba(77, 227, 255, ${Math.max(0, 0.16 - sonarW * 0.002)})`;
    ctx.fillRect(cx - sonarW, floorY + 16, sonarW * 2, 1);

    // Scattered seabed sand pixels
    for (const s of this.sandTiles) {
      const sx = Math.floor((s.x / 320) * W);
      const sy = Math.min(H - 2, Math.floor((s.y / 180) * H));
      if (sy >= floorY) {
        ctx.fillStyle = s.c;
        ctx.fillRect(sx, sy, 3, 2);
      }
    }

    // Left & right foreground lab beacon pillars + hydro-vent tubes
    this.drawBeaconPillar(ctx, 10, floorY - 38, 16, 44, pulse);
    this.drawBeaconPillar(ctx, 28, floorY - 18, 12, 24, pulse * 0.8);
    this.drawBeaconPillar(ctx, W - 26, floorY - 42, 16, 48, pulse);
    this.drawBeaconPillar(ctx, W - 40, floorY - 22, 12, 28, pulse * 0.8);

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

    // Deep reef coral clusters (magenta, cyan, amber)
    this.drawCoral(ctx, 36, floorY + 6, '#b83c6b', '#ff5d8f');
    this.drawCoral(ctx, 56, floorY + 12, '#1f6f8a', '#4de3ff');
    this.drawCoral(ctx, W - 58, floorY + 10, '#a6581e', '#ff9f43');
    this.drawCoral(ctx, W - 38, floorY + 16, '#b83c6b', '#ff5d8f');
    this.drawCoral(ctx, 84, floorY + 18, '#1e6378', '#4de3ff');
    this.drawCoral(ctx, W - 86, floorY + 20, '#967622', '#ffd166');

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

  drawBeaconPillar(ctx, x, y, w, h, pulse) {
    ctx.fillStyle = '#0e2c3b';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#184457';
    ctx.fillRect(x, y, w, 3);
    ctx.fillRect(x + 2, y, 2, h);
    // Steel plate seams
    ctx.fillStyle = '#071924';
    for (let by = y + 8; by < y + h; by += 8) {
      ctx.fillRect(x, by, w, 1);
    }
    // Glowing lab beacon strip
    ctx.fillStyle = '#1d4d5e';
    ctx.fillRect(x + Math.floor(w / 2) - 2, y + 10, 4, 6);
    ctx.fillStyle = `rgba(140, 246, 255, ${pulse})`;
    ctx.fillRect(x + Math.floor(w / 2) - 1, y + 11, 2, 4);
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

    // Crisp daytime sky gradient
    const sky = ['#7ec8e8', '#95d6ef', '#aee3f5', '#c8eef9', '#dcf5fc'];
    const band = Math.ceil(horizon / sky.length);
    sky.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, i * band, W, band + 1);
    });

    // Warm square pixel sun
    ctx.fillStyle = 'rgba(255, 248, 196, 0.4)';
    ctx.fillRect(W - 46, 8, 28, 28);
    ctx.fillStyle = '#fff5bd';
    ctx.fillRect(W - 40, 14, 16, 16);

    // Drifting pixel clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    for (const cl of this.clouds) {
      const cx = (((cl.x + t * 4) % (W + cl.w + 20)) - cl.w) | 0;
      ctx.fillRect(cx, cl.y, cl.w, cl.h);
      ctx.fillStyle = 'rgba(215, 236, 247, 0.75)';
      ctx.fillRect(cx, cl.y + cl.h - 2, cl.w, 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    }

    // Ocean research vessel silhouette bobbing on horizon
    const bob = Math.round(Math.sin(t * 2) * 1.5);
    const bx = Math.floor(W * 0.24);
    const by = horizon - 8 + bob;
    // Hull
    ctx.fillStyle = '#0f1d2e';
    ctx.fillRect(bx, by + 5, 36, 5);
    ctx.fillRect(bx - 3, by + 2, 42, 4);
    // Research bridge & cabin
    ctx.fillStyle = '#1b3050';
    ctx.fillRect(bx + 8, by - 5, 16, 7);
    ctx.fillStyle = '#4de3ff';
    ctx.fillRect(bx + 11, by - 3, 4, 2);
    ctx.fillRect(bx + 17, by - 3, 4, 2);
    // Radar mast & pennant
    ctx.fillStyle = '#0f1d2e';
    ctx.fillRect(bx + 15, by - 13, 2, 8);
    ctx.fillStyle = '#ff5d8f';
    ctx.fillRect(bx + 17, by - 13, 8, 3);
    ctx.fillStyle = '#4de3ff';
    ctx.fillRect(bx + 25, by - 12, 2, 2);
    // Rear crane gantry
    ctx.fillStyle = '#0f1d2e';
    ctx.fillRect(bx + 29, by - 4, 2, 6);
    ctx.fillRect(bx + 29, by - 5, 7, 2);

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
