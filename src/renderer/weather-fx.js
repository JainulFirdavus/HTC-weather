// ─────────────────────────────────────────────────────────────────────────────
// REALISTIC ANIMATED WEATHER
// Everything is generated in code at start-up, no image files:
//   • clouds: volumetric puffs built from fractal noise, lit from above, with
//     self-shadowing; each cloud slowly morphs between two noise variants
//   • sun: glowing glossy disc with slowly turning light rays
//   • moon: cratered disc with a soft halo
//   • rain streaks, drifting snow, fog banks and lightning flashes
// Drawn on <canvas> with real transparency, so soft cloud edges blend cleanly
// over the glass panel (a GIF can only do on/off transparency).
//
//   const fx = WeatherFX.mount(canvas, { kind: 'rain', isDay: true, mode: 'hero' });
//   fx.set('snow', false);
// mode: 'hero' (big icon), 'small' (forecast), 'overlay' (clouds over the panel)
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  // ── Noise ─────────────────────────────────────────────────────────────────
  function makeRng(seed) {
    let s = seed >>> 0 || 1;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  }
  function makeNoise(seed) {
    const rnd = makeRng(seed);
    const N = 256, perm = new Uint8Array(N * 2), val = new Float32Array(N);
    for (let i = 0; i < N; i++) { perm[i] = i; val[i] = rnd(); }
    for (let i = N - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [perm[i], perm[j]] = [perm[j], perm[i]]; }
    for (let i = 0; i < N; i++) perm[i + N] = perm[i];
    const v = (x, y) => val[perm[(perm[x & 255] + y) & 511]];
    const sm = (t) => t * t * (3 - 2 * t);
    const noise = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), xf = sm(x - xi), yf = sm(y - yi);
      const a = v(xi, yi), b = v(xi + 1, yi), c = v(xi, yi + 1), d = v(xi + 1, yi + 1);
      return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
    };
    return (x, y, oct = 5) => {
      let s = 0, amp = 0.5, f = 1, norm = 0;
      for (let o = 0; o < oct; o++) { s += noise(x * f, y * f) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
      return s / norm;
    };
  }
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

  // ── Cloud sprites ─────────────────────────────────────────────────────────
  // A cumulus shape = a row of soft puffs (bigger in the middle, flat base),
  // eroded by fractal noise. Lighting: bright tops, grey self-shadowed bellies.
  function cloudSprite(seed, variant, { W = 420, H = 260, dark = 0 } = {}) {
    const rnd = makeRng(seed * 7919 + 13);
    const wobble = makeNoise(seed * 31 + variant * 977); // fluffy, slowly changing outline
    const detail = makeNoise(seed * 53 + variant * 11 + 5); // fine "cauliflower" texture
    // A cumulus is dozens of round puffs packed into a flat-bottomed dome.
    // Lower puffs sit in front, so they overlap the ones behind and above.
    // Wide and low, with the tallest billows a little right of centre.
    const cx = W * 0.5, cy = H * 0.56, ax = W * 0.42, ay = H * 0.24, base = H * 0.74;
    const puffs = [];
    for (let tries = 0; puffs.length < 50 && tries < 800; tries++) {
      const x = cx + (rnd() * 2 - 1) * ax, y = cy + (rnd() * 2 - 1) * ay;
      const ex = (x - cx) / ax, ey = (y - cy) / ay;
      const dome = Math.exp(-Math.pow((ex - 0.15) / 0.55, 2)); // where the cloud piles up
      if (ex * ex + ey * ey > 1 || ey < -dome * 1.1 + 0.15) continue;
      const r = H * (0.06 + rnd() * 0.07) * (0.6 + 0.6 * dome);
      if (y + r * 0.4 > base) continue;
      puffs.push({ x, y, r, z: (y / H) * 0.9 + rnd() * 0.25 });
    }
    // A solid row along the bottom so the cloud never has holes in its base.
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      puffs.push({ x: W * (0.14 + t * 0.72), y: base - H * 0.07, r: H * (0.06 + 0.05 * (1 - Math.abs(t - 0.55) * 2) + rnd() * 0.02), z: 0.75 + rnd() * 0.2 });
    }
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(W, H);
    const px = img.data;
    const f = 7 / W;
    // Pass 1: a soft height field. Puffs are merged with a smooth maximum so they
    // blend like cotton instead of looking like separate balls, then roughened
    // with fractal noise so the lighting shows small billows.
    const hf = new Float32Array(W * H), cov = new Float32Array(W * H), tex = new Float32Array(W * H);
    const k = 0.09;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const wob = wobble(x * f, y * f);
        let sum = 0, minNd = 9;
        for (const p of puffs) {
          const re = p.r * (0.82 + 0.36 * wob);
          const dx = x - p.x, dy = y - p.y, d2 = dx * dx + dy * dy, dd = d2 / (re * re);
          if (dd < minNd) minNd = dd;
          if (dd >= 1) continue;
          sum += Math.exp(k * (p.z * H * 0.35 + Math.sqrt(re * re - d2)));
        }
        const j = y * W + x;
        const fine = detail(x * f * 4, y * f * 4, 5);
        tex[j] = fine;
        cov[j] = minNd;
        hf[j] = (sum > 0 ? Math.log(sum) / k : 0) + (fine - 0.5) * H * 0.028;
      }
    }
    // Pass 2: light the surface from the upper left.
    const Lx = -0.5, Ly = -0.7, Lz = 0.55, Ll = Math.hypot(Lx, Ly, Lz);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const j = y * W + x;
        const minNd = cov[j];
        if (minNd >= 1.3) continue;
        const fine = tex[j];
        let a = smooth(1.2, 0.7, Math.sqrt(minNd) + (fine - 0.5) * 0.6);
        a *= smooth(base + H * 0.03, base - H * 0.06, y + (fine - 0.5) * H * 0.1); // flat base
        a *= smooth(0, W * 0.04, x) * smooth(W, W * 0.96, x) * smooth(0, H * 0.04, y) * smooth(H, H * 0.96, y);
        if (a <= 0.003) continue;
        let gx = (hf[j + 1] - hf[j - 1]) * 0.5, gy = (hf[j + W] - hf[j - W]) * 0.5;
        const gl = Math.hypot(gx, gy);
        if (gl > 3) { gx *= 3 / gl; gy *= 3 / gl; } // tame the silhouette
        const nl = Math.hypot(gx, gy, 1.6);
        const lam = (-gx * Lx - gy * Ly + 1.6 * Lz) / (nl * Ll);
        let b = 0.55 + 0.5 * clamp(lam * 0.9 + 0.15);
        b += (fine - 0.5) * 0.1;
        b *= 1 - 0.38 * smooth(H * 0.5, H * 0.74, y); // grey-blue belly
        b = clamp(b * (1 - dark * 0.42), 0.15, 1.05);
        const cool = (1 - clamp(b)) * 0.14; // shadows lean blue
        const i = j * 4;
        px[i] = 255 * clamp(b - cool * 0.5);
        px[i + 1] = 255 * clamp(b - cool * 0.2);
        px[i + 2] = 255 * clamp(b + cool);
        px[i + 3] = 255 * a;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  const cloudCache = new Map();
  function getCloud(seed, dark) {
    const key = `${seed}:${dark}`;
    if (!cloudCache.has(key)) {
      cloudCache.set(key, [cloudSprite(seed, 0, { dark }), cloudSprite(seed, 1, { dark })]);
    }
    return cloudCache.get(key);
  }

  // ── Moon sprite ───────────────────────────────────────────────────────────
  let moonSprite = null;
  function getMoon() {
    if (moonSprite) return moonSprite;
    const S = 256, c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d'), img = ctx.createImageData(S, S), px = img.data;
    const fbm = makeNoise(77), craters = makeNoise(91);
    const r = S * 0.46, cx = S / 2, cy = S / 2;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (x - cx) / r, dy = (y - cy) / r, dd = dx * dx + dy * dy;
      if (dd > 1) continue;
      const z = Math.sqrt(1 - dd);
      const light = clamp(0.25 + 0.85 * (z * 0.75 - dx * 0.35 - dy * 0.2));
      const maria = smooth(0.5, 0.62, fbm(x / 60, y / 60)) * 0.22;
      const crater = smooth(0.66, 0.72, craters(x / 14, y / 14)) * 0.12;
      const b = clamp(light * (0.95 - maria - crater) + 0.05);
      const i = (y * S + x) * 4;
      px[i] = 245 * b; px[i + 1] = 240 * b; px[i + 2] = 222 * b;
      px[i + 3] = 255 * smooth(1, 0.97, Math.sqrt(dd));
    }
    ctx.putImageData(img, 0, 0);
    return (moonSprite = c);
  }

  // ── Painters ──────────────────────────────────────────────────────────────
  // Largest radius around (x, y) that stays inside the canvas, so glows never show a square edge.
    const sunSprites = {};
  function getSun(hazy = false) {
    if (sunSprites[hazy]) return sunSprites[hazy];
    const S = 320, c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d'), img = ctx.createImageData(S, S), px = img.data;
    const mottle = makeNoise(17);
    const R = S * 0.3, cx = S / 2, cy = S / 2;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) / R;
      // Bright, pale centre fading to a deeper rim; soft edge; wide halo.
      const core = smooth(1.06, 0.94, d);
      const m = (mottle(x / 50, y / 50, 3) - 0.5) * 0.06;
      const t = clamp(d) ** 1.6;
      let r = 1, g = 0.97 - t * 0.2 + m, b = 0.78 - t * 0.6 + m;
      if (hazy) { const v = 0.93 - t * 0.2 + m; r = v; g = v; b = v * 1.02; }
      const halo = Math.exp(-Math.pow(Math.max(0, d - 0.95) * 3.4, 1.4)) * (hazy ? 0.35 : 0.85);
      const a = clamp(core + (1 - core) * halo * smooth(S / 2, S * 0.4, Math.hypot(dx, dy)));
      if (a <= 0) continue;
      const hr = hazy ? 0.85 : 1, hg = hazy ? 0.85 : 0.82, hb = hazy ? 0.88 : 0.25; // halo colour
      const i = (y * S + x) * 4;
      px[i] = 255 * clamp((r * core + hr * (a - core)) / a);
      px[i + 1] = 255 * clamp((g * core + hg * (a - core)) / a);
      px[i + 2] = 255 * clamp((b * core + hb * (a - core)) / a);
      px[i + 3] = 255 * a;
    }
    ctx.putImageData(img, 0, 0);
    return (sunSprites[hazy] = c);
  }

  function drawSun(ctx, x, y, r, t, hazy = false) {
    const size = (r / 0.3) * (1 + Math.sin(t * 1.1) * 0.012); // gentle breathing glow
    ctx.drawImage(getSun(hazy), x - size / 2, y - size / 2, size, size);
  }

  let crescent = null;
  function getCrescent() {
    if (crescent) return crescent;
    const S = 256, c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d'), img = ctx.createImageData(S, S), px = img.data, fbm = makeNoise(77);
    const R = S * 0.36, cx = S / 2, cy = S / 2, ox = cx + R * 0.48, oy = cy - R * 0.3;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - cx, y - cy) / R, d2 = Math.hypot(x - ox, y - oy) / (R * 0.88);
      const body = smooth(1.03, 0.97, d) * smooth(0.97, 1.03, d2); // disc minus offset disc
      const glow = Math.exp(-Math.max(0, d - 0.9) * 3.5) * 0.28 * smooth(S / 2, S * 0.38, Math.hypot(x - cx, y - cy)) * smooth(0.8, 1.25, d2); // no glow in the dark part
      const a = clamp(body + (1 - body) * glow);
      if (a <= 0) continue;
      const v = 0.86 + (fbm(x / 30, y / 30) - 0.5) * 0.12 - (1 - d) * 0.05;
      const i = (y * S + x) * 4;
      px[i] = 255 * clamp((v * body + 0.85 * (a - body)) / a);
      px[i + 1] = 255 * clamp((v * body + 0.88 * (a - body)) / a);
      px[i + 2] = 255 * clamp((v * 1.04 * body + 0.98 * (a - body)) / a);
      px[i + 3] = 255 * a;
    }
    ctx.putImageData(img, 0, 0);
    return (crescent = c);
  }
  function drawMoon(ctx, x, y, r) {
    const size = r / 0.36 * 1.0;
    ctx.drawImage(getCrescent(), x - size / 2, y - size / 2, size, size);
  }

  const scratch = document.createElement('canvas');
  function drawCloud(ctx, sprites, x, y, w, t, speed, alpha = 1, flash = 0) {
    const h = w * (sprites[0].height / sprites[0].width);
    const mix = 0.5 + 0.5 * Math.sin(t * speed);
    const bob = Math.sin(t * speed * 1.3) * w * 0.01;
    let target = ctx, ox = x - w / 2, oy = y - h / 2 + bob;
    if (flash) { // light the cloud from inside: paint into a scratch canvas, glow only where cloud is
      scratch.width = Math.ceil(w); scratch.height = Math.ceil(h);
      target = scratch.getContext('2d'); ox = 0; oy = 0;
    }
    // Base sprite fully opaque, the second variant faded over it: the cloud morphs but never turns see-through.
    target.globalAlpha = alpha;
    target.drawImage(sprites[0], ox, oy, w, h);
    target.globalAlpha = alpha * mix;
    target.drawImage(sprites[1], ox, oy, w, h);
    target.globalAlpha = 1;
    if (flash) {
      target.globalCompositeOperation = 'source-atop';
      const g = target.createRadialGradient(w * 0.52, h * 0.62, 0, w * 0.52, h * 0.62, w * 0.42);
      g.addColorStop(0, `rgba(235,242,255,${0.85 * flash})`);
      g.addColorStop(0.5, `rgba(180,205,255,${0.4 * flash})`);
      g.addColorStop(1, 'rgba(150,180,255,0)');
      target.fillStyle = g; target.fillRect(0, 0, w, h);
      target.globalCompositeOperation = 'source-over';
      ctx.drawImage(scratch, x - w / 2, y - h / 2 + bob);
    }
    return h;
  }

  // Particles live in 0..1 space so one set works at any size.
  function makeDrops(n, seed) {
    const rnd = makeRng(seed);
    return Array.from({ length: n }, () => ({ x: rnd(), y: rnd(), s: 0.7 + rnd() * 0.6, p: rnd() * 10 }));
  }

  function drawRain(ctx, drops, area, t, heavy) {
    const { x, y, w, h } = area;
    ctx.lineCap = 'round';
    for (const d of drops) {
      const fy = (d.y + t * (heavy ? 1.5 : 1.0) * d.s) % 1;
      const len = h * (heavy ? 0.16 : 0.1) * d.s;
      const px = x + d.x * w + fy * h * 0.25, py = y + fy * h; // falling at a slant
      const fade = smooth(0, 0.15, fy) * smooth(1, 0.65, fy);
      const g = ctx.createLinearGradient(px - len * 0.25, py - len, px, py);
      g.addColorStop(0, 'rgba(200,215,235,0)');
      g.addColorStop(1, `rgba(215,228,245,${(heavy ? 0.75 : 0.55) * fade})`);
      ctx.strokeStyle = g;
      ctx.lineWidth = Math.max(0.7, w * 0.006);
      ctx.beginPath(); ctx.moveTo(px - len * 0.25, py - len); ctx.lineTo(px, py); ctx.stroke();
    }
  }

  function drawSnow(ctx, flakes, area, t) {
    const { x, y, w, h } = area;
    for (const f of flakes) {
      const fy = (f.y + t * 0.16 * f.s) % 1;
      const px = x + f.x * w + Math.sin(t * 1.2 + f.p) * w * 0.035, py = y + fy * h;
      const r = Math.max(0.9, w * 0.011 * f.s);
      const fade = smooth(0, 0.12, fy) * smooth(1, 0.75, fy);
      ctx.save();
      ctx.translate(px, py); ctx.rotate(f.p + t * 0.8);
      ctx.fillStyle = `rgba(235,242,250,${0.9 * fade})`;
      ctx.beginPath(); // a small, slightly irregular flake
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2, rr = r * (0.7 + ((f.p * 7 + k * 3.1) % 1) * 0.6);
        k ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  function boltTree(rnd, x, y, len, dir, depth, out) {
    const pts = [[x, y]];
    let cx = x, cy = y;
    const steps = 6 + ((rnd() * 4) | 0);
    for (let i = 0; i < steps; i++) {
      cx += (rnd() - 0.5 + dir * 0.35) * len * 0.22;
      cy += len / steps * (0.7 + rnd() * 0.6);
      pts.push([cx, cy]);
      if (depth < 2 && rnd() < 0.28) boltTree(rnd, cx, cy, len * 0.45, rnd() < 0.5 ? -1 : 1, depth + 1, out);
    }
    out.push({ pts, depth });
  }
  // Returns how bright the flash is right now (0..1) so the cloud can light up too.
  function lightning(t) {
    if (window.WeatherFX.forceFlash) return 1; // for testing only
    const cycle = t % 3.6;
    if (cycle < 0.08) return 1;
    if (cycle > 0.14 && cycle < 0.24) return 0.8;
    if (cycle > 0.3 && cycle < 0.36) return 0.5;
    return 0;
  }
  function drawLightning(ctx, area, t, seed, strength) {
    if (!strength) return;
    const rnd = makeRng(seed + Math.floor(t / 3.6) * 101);
    const bolts = [];
    const n = 1 + ((rnd() * 2) | 0);
    for (let k = 0; k < n; k++) {
      boltTree(rnd, area.x + area.w * (0.15 + rnd() * 0.7), area.y, area.h * (0.6 + rnd() * 0.4), rnd() < 0.5 ? -1 : 1, 0, bolts);
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const u = area.w;
    for (const { pts, depth } of bolts) {
      const k = depth ? 0.55 : 1;
      for (const [lw, col] of [[u * 0.04 * k, `rgba(90,140,255,${0.25 * strength})`], [u * 0.014 * k, `rgba(170,205,255,${0.7 * strength})`], [u * 0.005 * k, `rgba(255,255,255,${strength})`]]) {
        ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.6, lw);
        ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.stroke();
      }
    }
    ctx.restore();
  }

  let fogSprite = null;
  function getFog() {
    if (fogSprite) return fogSprite;
    const W = 512, H = 160, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d'), img = ctx.createImageData(W, H), px = img.data, fbm = makeNoise(321);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const band = Math.sin((y / H) * Math.PI * 3) * 0.5 + 0.5; // three soft layers
      const n = fbm(x / 90, y / 22);
      const a = smooth(0.35, 0.8, n * 0.8 + band * 0.35) * smooth(0, W * 0.2, x) * smooth(W, W * 0.8, x)
        * smooth(0, H * 0.15, y) * smooth(H, H * 0.85, y);
      const i = (y * W + x) * 4;
      px[i] = 228; px[i + 1] = 232; px[i + 2] = 236; px[i + 3] = 200 * a;
    }
    ctx.putImageData(img, 0, 0);
    return (fogSprite = c);
  }
  function drawFog(ctx, W, H, t) {
    const f = getFog();
    const sway = Math.sin(t * 0.25) * W * 0.05;
    ctx.globalAlpha = 0.9;
    ctx.drawImage(f, W * 0.02 + sway, H * 0.5, W * 0.96, H * 0.42);
    ctx.globalAlpha = 1;
  }

  // ── Scenes ────────────────────────────────────────────────────────────────
  const scenes = new Set();
  const drops = makeDrops(70, 3), lightDrops = makeDrops(28, 4), flakes = makeDrops(40, 5);

  function paint(scene, t) {
    const { canvas, ctx, kind, isDay, mode } = scene;
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const small = mode === 'small';
    const tt = t + scene.phase;

    if (mode === 'overlay') {
      // Big soft clouds slowly crossing the whole widget.
      const dark = kind === 'thunder' || kind === 'rain' ? 0.5 : 0;
      const items = [[11, 0.0, 0.62, 0.55, 0.4], [23, 0.5, 0.3, 0.42, 0.3]];
      for (const [seed, phase, yy, size, alpha] of items) {
        const w = W * size;
        const x = (((t * 0.012 + phase) % 1) * (W + w * 2)) - w;
        drawCloud(ctx, getCloud(seed, dark), x, H * yy, w, t, 0.15, alpha);
      }
      // Fade out near the left and right edges so clouds never look cut off.
      ctx.globalCompositeOperation = 'destination-in';
      const m = ctx.createLinearGradient(0, 0, W, 0);
      m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(0.12, '#000');
      m.addColorStop(0.88, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = m; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      return;
    }

    const cx = W / 2, cy = H / 2;
    const body = (dark, w = W, y = cy, x = cx, seed = 2, flash = 0, alpha = 1) =>
      drawCloud(ctx, getCloud(seed, dark), x, y, w * (small ? 1.1 : 1), tt, small ? 0.35 : 0.22, alpha, flash);
    const sky = (x, y, r, hazy = false) => (isDay ? drawSun(ctx, x, y, r, tt, hazy) : drawMoon(ctx, x, y, r));
    const under = { x: W * 0.2, y: H * 0.62, w: W * 0.55, h: H * 0.36 };

    switch (kind) {
      case 'clear':
        sky(cx, cy, W * 0.22);
        break;
      case 'partlyCloudy':
        // Sun (or crescent moon) peeking out behind a cloud; the glow shows through its thin edges.
        sky(W * 0.4, H * 0.36, W * 0.2);
        body(0, W * 0.92, H * 0.54, W * 0.56, 43, 0, 0.94);
        break;
      case 'cloudy':
        body(0.1, W * 1.02, H * 0.5);
        break;
      case 'fog':
        if (isDay) sky(W * 0.4, H * 0.36, W * 0.2, true);
        body(0.15, W * 0.92, H * 0.52, W * 0.56, 43, 0, 0.92);
        drawFog(ctx, W, H, tt);
        break;
      case 'drizzle':
        drawRain(ctx, small ? lightDrops.slice(0, 12) : lightDrops, under, tt, false);
        body(0.15, W, H * 0.46);
        break;
      case 'rain':
        drawRain(ctx, small ? drops.slice(0, 22) : drops, under, tt, true);
        body(0.3, W, H * 0.46);
        break;
      case 'snow':
        drawSnow(ctx, small ? flakes.slice(0, 14) : flakes, { ...under, h: H * 0.38 }, tt);
        body(0.1, W, H * 0.46);
        break;
      case 'thunder': {
        const flash = lightning(tt);
        drawRain(ctx, small ? drops.slice(0, 12) : drops.slice(0, 35), under, tt, true);
        drawLightning(ctx, { x: W * 0.3, y: H * 0.58, w: W * 0.45, h: H * 0.42 }, tt, 7, flash);
        body(0.35, W, H * 0.46, cx, 2, flash);
        break;
      }
      default:
        body(0.2);
    }
  }

  function fit(scene) {
    const r = scene.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (scene.canvas.width !== w || scene.canvas.height !== h) { scene.canvas.width = w; scene.canvas.height = h; }
  }

  let last = 0;
  let running = false;
  function loop(now) {
    if (!scenes.size) { running = false; return; } // idle: stop waking up
    requestAnimationFrame(loop);
    if (now - last < 1000 / 30 - 2) return; // 30 fps is plenty for these and keeps the CPU calm
    last = now;
    const t = now / 1000;
    for (const s of scenes) {
      if (!s.canvas.isConnected) { scenes.delete(s); continue; }
      fit(s);
      paint(s, t);
    }
  }
  function start() { if (!running) { running = true; requestAnimationFrame(loop); } }

  window.WeatherFX = {
    mount(canvas, { kind = 'cloudy', isDay = true, mode = 'hero' } = {}) {
      const scene = { canvas, ctx: canvas.getContext('2d'), kind, isDay, mode, phase: Math.random() * 20 };
      scenes.add(scene);
      start();
      return { set(k, d = true) { scene.kind = k; scene.isDay = d; }, scene };
    },
    // Build the cloud sprites ahead of time so the first frame isn't slow.
    warmUp() { getSun(); [[2, 0.1], [2, 0.15], [2, 0.3], [2, 0.35], [43, 0]].forEach(([s, d]) => getCloud(s, d)); },
  };
})();
