// Snow ring: a circular progress ring packed with snow that gets shoveled off
// clockwise from the top, showing worn shovel red underneath.
//
// Cost model: everything that looks expensive (lit snow, the red ring, the
// leftover dusting, clumps) is shaded once per pixel into offscreen sprites.
// A frame is a handful of clipped drawImage calls, and frames only run while
// the value is easing or a clump is in the air. Idle cost is zero.

export function createSnowRing(options = {}) {
  const size = options.size || 60; // CSS px across the red ring's box
  const ink = options.ink || '#17335c';
  const fontFamily =
    options.fontFamily ||
    'ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", "Arial Rounded MT Bold", system-ui, sans-serif';
  const maxDpr = options.maxDpr || 3; // above 3 the sprites cost memory nobody can see
  const seed = options.seed == null ? 7 : options.seed;
  const showPercent = options.showPercent !== false;

  // Snow overhangs the ring and clumps fly off it, so the canvas is larger
  // than the element and hangs outside it without taking layout space.
  const PAD = 0.3;
  const TAU = Math.PI * 2;
  // Low sun from the upper left, matching the yard.
  const L = norm3(-0.55, -0.62, 0.56);

  // Ring geometry, as fractions of U.
  const R_IN = 0.318,
    R_OUT = 0.462;
  const R_MID = (R_IN + R_OUT) / 2,
    R_HALF = (R_OUT - R_IN) / 2;

  const el = document.createElement('div');
  el.style.cssText = `position:relative;display:inline-block;width:${size}px;height:${size}px;flex:none;`;
  el.setAttribute('role', 'progressbar');
  el.setAttribute('aria-valuemin', '0');
  el.setAttribute('aria-valuemax', '100');
  el.setAttribute('aria-valuenow', '0');
  el.setAttribute('aria-label', options.label || 'Walkway cleared');

  const canvas = document.createElement('canvas');
  const cssCanvas = size * (1 + PAD * 2);
  canvas.style.cssText =
    `position:absolute;left:${-size * PAD}px;top:${-size * PAD}px;` +
    `width:${cssCanvas}px;height:${cssCanvas}px;pointer-events:none;`;
  el.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  let dpr = 1,
    U = 0,
    C = 0,
    cx = 0; // U: ring box in device px, C: canvas px, cx: centre
  let spr = null; // baked sprites
  let scratch = null,
    sctx = null;
  let target = 0,
    shown = 0; // shown eases towards target
  let raf = 0,
    lastT = 0;
  let parts = [];
  let spawnAt = 0; // angle where the next clump breaks off
  let lastPct = -1;
  let dead = false;

  const mqMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduced = !!(mqMotion && mqMotion.matches);
  const onMotion = () => {
    reduced = mqMotion.matches;
    if (reduced) {
      parts.length = 0;
      shown = target;
      draw();
    }
  };
  if (mqMotion) listen(mqMotion, onMotion);

  // Re-bake when the page moves to a screen with another pixel ratio.
  let mqDpr = null;
  const onDpr = () => {
    if (!dead) {
      build();
      draw();
    }
  };
  function watchDpr() {
    if (!window.matchMedia) return;
    if (mqDpr) unlisten(mqDpr, onDpr);
    mqDpr = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    listen(mqDpr, onDpr);
  }

  build();
  draw();

  // ---------------------------------------------------------------- baking

  function build() {
    dpr = Math.min(maxDpr, Math.max(1, window.devicePixelRatio || 1));
    U = Math.round(size * dpr);
    C = Math.round(cssCanvas * dpr);
    cx = C / 2;
    canvas.width = C;
    canvas.height = C;
    scratch = makeCanvas(C, C);
    sctx = scratch.getContext('2d');
    spr = {
      base: bakeBase(),
      dust: bakeDust(),
      ...bakeSnow(),
      clumps: [0, 1, 2, 3].map(bakeClump),
      puff: bakePuff(),
    };
    watchDpr();
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  // The red ring: a flat painted band with rounded shoulders, glossy but
  // scratched along the direction a shovel travels.
  function bakeBase() {
    const n = noise2(seed + 11);
    const ringC = makeCanvas(C, C);
    const rctx = ringC.getContext('2d');
    const img = rctx.createImageData(C, C);
    const d = img.data;
    const rm = R_MID * U,
      rh = R_HALF * U;
    const Hx = L[0],
      Hy = L[1],
      Hz = L[2] + 1;
    const hl = Math.hypot(Hx, Hy, Hz);
    for (let y = 0; y < C; y++) {
      for (let x = 0; x < C; x++) {
        const dx = x + 0.5 - cx,
          dy = y + 0.5 - cx;
        const r = Math.hypot(dx, dy);
        const tb = (r - rm) / rh;
        const at = Math.abs(tb);
        const cov = clamp((1 - at) * rh + 0.5, 0, 1);
        if (cov <= 0) continue;
        const ux = dx / r,
          uy = dy / r;
        const e = (1 - at) / 0.34;
        const slope = e >= 1 ? 0 : Math.cos((e * Math.PI) / 2) * 1.25 * Math.sign(tb);
        const nl = Math.hypot(slope, 1);
        const nx = (ux * slope) / nl,
          ny = (uy * slope) / nl,
          nz = 1 / nl;
        const diff = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
        // A smooth value that varies round the ring with no seam.
        const ang = n(ux * 1.6 + 5.3, uy * 1.6 + 8.1) * 6;
        // Scratches run along the band: slow around, fast across.
        const scr = n(ang * 2.2, r / (0.012 * U));
        const scuff = n(x / (0.09 * U) + 40, y / (0.09 * U));
        const gloss = 0.55 + 0.45 * n(ang * 3 + 9, r / (0.05 * U));
        const spec = Math.pow(Math.max(0, (nx * Hx + ny * Hy + nz * Hz) / hl), 38) * gloss;
        let k = 0.56 + 0.74 * diff;
        k *= 0.97 + 0.06 * scr;
        let R = 214 * k,
          G = 69 * k,
          B = 61 * k;
        // Paint rubbed thin in patches.
        const worn = smooth(0.62, 0.85, scuff) * 0.08;
        R += (232 - R) * worn;
        G += (124 - G) * worn;
        B += (110 - B) * worn;
        // Chips on the shoulders show dull steel.
        const chip =
          at > 0.7
            ? smooth(0.8, 0.9, n(x / (0.05 * U), y / (0.05 * U) + 70)) * smooth(0.7, 0.85, at)
            : 0;
        R += (112 - R) * chip * 0.8;
        G += (104 - G) * chip * 0.8;
        B += (112 - B) * chip * 0.8;
        // A broad sky reflection on the sunward half, then the hard highlight.
        const sky = clamp(0.5 - (ux * 0.6 + uy * 0.7) * 0.5, 0, 1) * (e >= 1 ? 1 : e) * 0.1;
        R += (255 - R) * sky;
        G += (236 - G) * sky;
        B += (226 - B) * sky;
        const s = Math.min(1, spec * 0.95);
        R += (255 - R) * s;
        G += (244 - G) * s;
        B += (236 - B) * s;
        // A dark lip keeps the ring readable on white roofs.
        const lip = smooth(0.78, 1, at) * 0.5;
        R *= 1 - lip;
        G *= 1 - lip * 1.1;
        B *= 1 - lip;
        const i = (y * C + x) * 4;
        d[i] = R;
        d[i + 1] = G;
        d[i + 2] = B;
        d[i + 3] = cov * 255;
      }
    }
    rctx.putImageData(img, 0, 0);

    const out = makeCanvas(C, C);
    const o = out.getContext('2d');
    // A frosted plate behind the number, so ink reads over fence and wall too.
    const g = o.createLinearGradient(0, cx - R_IN * U, 0, cx + R_IN * U);
    g.addColorStop(0, 'rgba(255,255,255,0.86)');
    g.addColorStop(1, 'rgba(226,236,252,0.80)');
    o.fillStyle = g;
    o.beginPath();
    o.arc(cx, cx, (R_IN + 0.02) * U, 0, TAU);
    o.fill();
    o.shadowColor = 'rgba(30,48,104,0.5)';
    o.shadowBlur = 0.045 * U;
    o.shadowOffsetX = 0.014 * U;
    o.shadowOffsetY = 0.022 * U;
    o.drawImage(ringC, 0, 0);
    return out;
  }

  // Snow is a real height field lit by the same sun, not painted blobs:
  // that is what makes it read as packed snow instead of cotton.
  function snowField(w, h, heightAt) {
    const H = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) H[y * w + x] = heightAt(x + 0.5, y + 0.5);
    return H;
  }

  function shadeSnow(H, w, h, edgePx, grain) {
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const img = g.createImageData(w, h);
    const d = img.data;
    const lit = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const hgt = H[i];
        if (hgt <= 0) continue;
        const nx = -(H[i + 1] - H[i - 1]) * 0.5,
          ny = -(H[i + w] - H[i - w]) * 0.5;
        const nl = Math.hypot(nx, ny, 1);
        const diff = (nx * L[0] + ny * L[1] + L[2]) / nl;
        // Snow scatters light, so the terminator is soft and wraps round.
        const wrap = clamp((diff + 0.32) / 1.32, 0, 1);
        let tone = smooth(0.12, 0.9, wrap);
        tone = clamp(tone + (grain ? (grain(x, y) - 0.5) * 0.05 : 0), 0, 1);
        // Hollows and the foot of the bank go deeper blue-violet.
        const depth = clamp(hgt / edgePx, 0, 1);
        const sr = 138 + 46 * depth,
          sg = 154 + 44 * depth,
          sb = 210 + 24 * depth;
        const R = sr + (255 - sr) * tone,
          G = sg + (252 - sg) * tone,
          B = sb + (245 - sb) * tone;
        const a = clamp(hgt / 1.1, 0, 1);
        const j = i * 4;
        d[j] = R;
        d[j + 1] = G;
        d[j + 2] = B;
        d[j + 3] = a * 255;
        if (tone > 0.97 && hgt > edgePx * 1.3) lit.push(i);
      }
    }
    g.putImageData(img, 0, 0);
    return { c, g, lit };
  }

  function bakeSnow() {
    const n = noise2(seed);
    const w0 = 0.104 * U,
      rc0 = R_MID * U;
    const fW = 1 / (0.2 * U),
      fL = 1 / (0.19 * U),
      fF = 1 / (0.075 * U),
      fP = 1 / (0.34 * U);
    const H = snowField(C, C, (x, y) => {
      const r = Math.hypot(x - cx, y - cx);
      if (r < 0.2 * U || r > 0.62 * U) return 0;
      // Width and centre line wander, so the silhouette is lumpy and uneven.
      const w = w0 * (0.84 + 0.42 * n(x * fW, y * fW));
      const rc = rc0 + (n(x * fW + 31, y * fW + 17) - 0.5) * 0.04 * U;
      const t = (r - rc) / w;
      if (t <= -1 || t >= 1) return 0;
      const prof = Math.pow(1 - t * t, 0.5);
      // Some stretches are piled high and some are thin: nobody packs evenly.
      const pile = 0.72 + 0.56 * n(x * fP + 12, y * fP + 44);
      const a = n(x * fL + 5, y * fL + 3),
        b = n(x * fL * 1.9 + 50, y * fL * 1.9 + 20);
      // Folded noise leaves creases between mounds, like snow thrown in heaps.
      const lump = 0.64 + 0.38 * a + 0.1 * (1 - Math.abs(b * 2 - 1));
      const fine = (n(x * fF + 90, y * fF) - 0.5) * 0.05;
      return w0 * prof * pile * (lump + fine) * 1.45;
    });
    const gn = noise2(seed + 3);
    const { c, g, lit } = shadeSnow(H, C, C, w0 * 0.6, (x, y) => gn(x * 0.9, y * 0.9));

    // A few sparkles only, on faces already in full sun.
    const rnd = rng(seed + 21);
    const count = Math.min(5, lit.length);
    for (let k = 0; k < count; k++) {
      const i = lit[Math.floor(rnd() * lit.length)];
      const x = (i % C) + 0.5,
        y = Math.floor(i / C) + 0.5;
      const s = (0.012 + rnd() * 0.012) * U;
      g.strokeStyle = 'rgba(255,255,255,0.95)';
      g.lineWidth = Math.max(1, 0.006 * U);
      g.beginPath();
      g.moveTo(x - s, y);
      g.lineTo(x + s, y);
      g.moveTo(x, y - s);
      g.lineTo(x, y + s);
      g.stroke();
    }

    // The cast shadow is its own sprite so the cut edges can be painted onto
    // snow pixels alone.
    const sh = makeCanvas(C, C);
    const s = sh.getContext('2d');
    s.shadowColor = 'rgba(44,62,120,0.5)';
    s.shadowBlur = 0.03 * U;
    s.shadowOffsetX = 0.02 * U;
    s.shadowOffsetY = 0.03 * U;
    s.drawImage(c, 0, 0);
    // Keep the shadow, drop the snow that cast it.
    s.shadowColor = 'transparent';
    s.globalCompositeOperation = 'destination-out';
    s.drawImage(c, 0, 0);
    // A tight blue line hugging the bank, for white-on-white roofs.
    s.globalCompositeOperation = 'source-over';
    s.shadowColor = 'rgba(84,104,150,0.34)';
    s.shadowBlur = Math.max(1, 0.012 * U);
    s.shadowOffsetX = 0;
    s.shadowOffsetY = 0;
    const tmp = makeCanvas(C, C);
    const t = tmp.getContext('2d');
    t.shadowColor = s.shadowColor;
    t.shadowBlur = s.shadowBlur;
    t.drawImage(c, 0, 0);
    t.shadowColor = 'transparent';
    t.globalCompositeOperation = 'destination-out';
    t.drawImage(c, 0, 0);
    s.shadowColor = 'transparent';
    s.drawImage(tmp, 0, 0);
    return { snow: c, snowShadow: sh };
  }

  // What a shovel leaves behind: a thin film, scrape streaks, snow hugging
  // both edges of the path, and crumbs.
  function bakeDust() {
    const n = noise2(seed + 5);
    const c = makeCanvas(C, C);
    const g = c.getContext('2d');
    const img = g.createImageData(C, C);
    const d = img.data;
    const rm = R_MID * U,
      rh = R_HALF * U;
    for (let y = 0; y < C; y++) {
      for (let x = 0; x < C; x++) {
        const dx = x + 0.5 - cx,
          dy = y + 0.5 - cx;
        const r = Math.hypot(dx, dy);
        const tb = (r - rm) / rh,
          at = Math.abs(tb);
        if (at > 1.3) continue;
        const ux = dx / (r || 1),
          uy = dy / (r || 1);
        const patch = n(x / (0.07 * U), y / (0.07 * U));
        const film = 0.01 + 0.05 * smooth(0.45, 0.95, patch);
        const streak =
          Math.pow(n(n(ux * 1.6 + 5.3, uy * 1.6 + 8.1) * 14, r / (0.014 * U)), 2.4) * 0.07;
        // The banks wander in and out along both edges.
        const o = tb > 0 ? 20 : 60;
        const reach = (tb > 0 ? 0.68 : 0.8) + 0.34 * n(ux * 3.2 + o, uy * 3.2 + o);
        const far = 1.0 + 0.24 * n(ux * 5.5 + o + 50, uy * 5.5 + o);
        const bank = smooth(reach, reach + 0.12, at) * smooth(far + 0.05, far - 0.03, at);
        const a = Math.max(bank * 0.95, at < 1 ? film + streak : 0);
        const i = (y * C + x) * 4;
        // Banks sit in the red's own shade on the far side from the sun.
        const cool = bank * clamp(0.5 + ((dx * 0.6 + dy * 0.7) / (U * 0.5)) * Math.sign(tb), 0, 1);
        d[i] = 250 - 52 * cool;
        d[i + 1] = 252 - 42 * cool;
        d[i + 2] = 255 - 16 * cool;
        d[i + 3] = clamp(a, 0, 1) * 255;
      }
    }
    g.putImageData(img, 0, 0);
    const rnd = rng(seed + 9);
    for (let k = 0; k < 13; k++) {
      const ang = rnd() * TAU,
        tb = (rnd() * 2 - 1) * 0.7;
      const r = rm + tb * rh,
        rad = (0.008 + rnd() * rnd() * 0.02) * U;
      const x = cx + Math.sin(ang) * r,
        y = cx - Math.cos(ang) * r;
      g.fillStyle = 'rgba(92,16,30,0.4)';
      blob(g, x + rad * 0.45, y + rad * 0.6, rad, rnd);
      g.fillStyle = '#aebcec';
      blob(g, x + rad * 0.12, y + rad * 0.16, rad, rnd);
      g.fillStyle = '#ffffff';
      blob(g, x - rad * 0.12, y - rad * 0.14, rad * 0.86, rnd);
    }
    return c;
  }

  function blob(g, x, y, rad, rnd) {
    g.beginPath();
    g.ellipse(x, y, rad, rad * (0.7 + rnd() * 0.3), rnd() * 3, 0, TAU);
    g.fill();
  }

  // Loose clumps use the same lighting so they belong to the same snow.
  function bakeClump(k) {
    const n = noise2(seed + 100 + k);
    const s = Math.max(8, Math.round((0.085 + k * 0.02) * U));
    const half = s / 2,
      rad = half - 2;
    const H = snowField(s, s, (x, y) => {
      const dx = x - half,
        dy = y - half;
      // Squashed and only gently uneven: a broken chunk, not a puff.
      const sx = dx * (1 + 0.25 * (k % 2)),
        sy = dy * (1.25 - 0.2 * (k % 2));
      const edge = rad * (0.74 + 0.36 * n((dx / rad) * 1.1 + 4 + k * 3.1, (dy / rad) * 1.1 + 9));
      const t = Math.hypot(sx, sy) / edge;
      if (t >= 1) return 0;
      return (
        rad * 0.6 * Math.pow(1 - t * t, 0.7) * (0.6 + 0.7 * n(x / (rad * 0.5), y / (rad * 0.5)))
      );
    });
    const { c } = shadeSnow(H, s, s, rad * 0.5, null);
    const out = makeCanvas(s, s);
    const o = out.getContext('2d');
    o.shadowColor = 'rgba(52,74,150,0.6)';
    o.shadowBlur = Math.max(1, 0.012 * U);
    o.drawImage(c, 0, 0);
    return out;
  }

  function bakePuff() {
    const s = Math.round(0.4 * U);
    const c = makeCanvas(s, s);
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.5, 'rgba(238,243,255,0.5)');
    gr.addColorStop(1, 'rgba(214,224,250,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
    return c;
  }

  // --------------------------------------------------------------- drawing

  function sector(g, a0, a1) {
    g.beginPath();
    g.moveTo(cx, cx);
    g.arc(cx, cx, C, a0 - Math.PI / 2, a1 - Math.PI / 2);
    g.closePath();
  }

  // The face of a cut. dir is +1 when the snow lies clockwise of the cut.
  function cutFace(angle, dir) {
    const tx = Math.cos(angle),
      ty = Math.sin(angle);
    const px = Math.sin(angle),
      py = -Math.cos(angle);
    // The exposed face looks back along the path; sun on it or not decides
    // whether the edge is a bright lip or a shaded step.
    const facing = clamp((-dir * tx * L[0] + -dir * ty * L[1]) / 0.83, -1, 1);
    const r0 = 0.24 * U,
      r1 = 0.56 * U;
    const line = (off, width, style) => {
      sctx.strokeStyle = style;
      sctx.lineWidth = width;
      sctx.beginPath();
      sctx.moveTo(cx + px * r0 + tx * off * dir, cx + py * r0 + ty * off * dir);
      sctx.lineTo(cx + px * r1 + tx * off * dir, cx + py * r1 + ty * off * dir);
      sctx.stroke();
    };
    if (facing > 0) {
      line(0.008 * U, 0.016 * U, `rgba(255,255,255,${0.55 + 0.4 * facing})`);
    } else {
      line(0.03 * U, 0.06 * U, `rgba(160,174,226,${-0.3 * facing})`);
      line(0.008 * U, 0.016 * U, `rgba(112,128,192,${0.35 - 0.45 * facing})`);
    }
    return facing;
  }

  // Shade thrown onto the cleared red by a cut face turned from the sun.
  function cutShadow(angle, dir, facing) {
    const strength = 0.3 + (facing < 0 ? -facing * 0.3 : 0);
    const reach = (facing < 0 ? 0.06 : 0.025) * U;
    const tx = Math.cos(angle),
      ty = Math.sin(angle);
    const x = cx + Math.sin(angle) * R_MID * U,
      y = cx - Math.cos(angle) * R_MID * U;
    // The reach is a few degrees, so a straight gradient along the tangent
    // stands in for a conic one and needs no newer canvas features.
    const g = ctx.createLinearGradient(x, y, x - dir * tx * reach, y - dir * ty * reach);
    g.addColorStop(0, `rgba(74,10,26,${strength})`);
    g.addColorStop(1, 'rgba(74,10,26,0)');
    const a = angle - Math.PI / 2,
      b = a - (dir * reach) / (R_MID * U);
    ctx.lineWidth = R_HALF * 2 * U;
    ctx.strokeStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cx, R_MID * U, Math.min(a, b), Math.max(a, b));
    ctx.stroke();
  }

  function draw() {
    if (dead) return;
    const a = shown * TAU;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, C, C);
    ctx.drawImage(spr.base, 0, 0);

    const hasSnow = shown < 1,
      hasCut = shown > 0;
    let fLead = 0,
      fStart = 0;
    if (hasSnow) {
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.globalCompositeOperation = 'source-over';
      sctx.clearRect(0, 0, C, C);
      sctx.save();
      if (hasCut) {
        sector(sctx, a, TAU);
        sctx.clip();
      }
      sctx.drawImage(spr.snow, 0, 0);
      sctx.restore();
      if (hasCut) {
        // source-atop keeps the edge paint on the snow and off the sky.
        sctx.globalCompositeOperation = 'source-atop';
        fLead = cutFace(a, 1);
        fStart = cutFace(0, -1);
      }
    }
    if (hasCut) {
      ctx.save();
      if (hasSnow) {
        sector(ctx, 0, a);
        ctx.clip();
      }
      ctx.drawImage(spr.dust, 0, 0);
      if (hasSnow) {
        cutShadow(a, 1, fLead);
        cutShadow(TAU, -1, fStart);
      }
      ctx.restore();
    }
    if (hasSnow) {
      ctx.save();
      // Held back a touch from the cut, or the offset shadow pokes out past
      // the snow's corner as a spike.
      if (hasCut) {
        sector(ctx, Math.min(TAU, a + 0.045), TAU);
        ctx.clip();
      }
      ctx.drawImage(spr.snowShadow, 0, 0);
      ctx.restore();
      ctx.drawImage(scratch, 0, 0);
    }

    for (const p of parts) {
      const k = p.t / p.life;
      if (p.puff) {
        const s = p.size * (0.5 + 1.3 * k);
        ctx.globalAlpha = 0.75 * (1 - k) * (1 - k);
        ctx.drawImage(spr.puff, p.x - s / 2, p.y - s / 2, s, s);
      } else {
        const im = spr.clumps[p.k],
          s = im.width * p.scale;
        ctx.globalAlpha = Math.min(1, (1 - k) * 2.6);
        ctx.drawImage(im, p.x - s / 2, p.y - s / 2, s, s);
      }
    }
    ctx.globalAlpha = 1;

    if (showPercent) drawNumber(Math.round(shown * 100));
  }

  function drawNumber(pct) {
    const txt = String(pct);
    // Three digits have to share the same hole as one.
    const fs = (txt.length > 2 ? 0.215 : 0.265) * U,
      ps = fs * 0.56;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = `800 ${fs}px ${fontFamily}`;
    const wN = ctx.measureText(txt).width;
    ctx.font = `800 ${ps}px ${fontFamily}`;
    const wP = ctx.measureText('%').width;
    const gap = fs * 0.04;
    const x0 = cx - (wN + gap + wP) / 2,
      y0 = cx + fs * 0.35;
    ctx.fillStyle = ink;
    ctx.font = `800 ${fs}px ${fontFamily}`;
    ctx.fillText(txt, x0, y0);
    ctx.font = `800 ${ps}px ${fontFamily}`;
    ctx.fillText('%', x0 + wN + gap, y0 - fs * 0.3);
  }

  // ------------------------------------------------------------- animation

  function addClump(angle, big) {
    if (parts.length > 26) return;
    const rnd = Math.random;
    const out = rnd() < 0.72 ? 1 : -1;
    const r = (R_MID + out * (0.03 + rnd() * 0.07)) * U;
    const px = Math.sin(angle),
      py = -Math.cos(angle);
    const tx = Math.cos(angle),
      ty = Math.sin(angle);
    const kick = big ? 0 : (0.16 + rnd() * 0.22) * U;
    parts.push({
      x: cx + px * r,
      y: cx + py * r,
      // The last clump tips off to the left and drops past the ring.
      vx: big ? -0.24 * U : px * out * kick + tx * 0.12 * U,
      vy: big ? -0.14 * U : py * out * kick + ty * 0.12 * U - 0.12 * U,
      t: 0,
      life: big ? 0.8 : 0.5 + rnd() * 0.3,
      k: big ? 3 : Math.floor(rnd() * 3),
      scale: big ? 1.25 : 0.4 + rnd() * 0.5,
    });
  }

  function finale() {
    // The last sliver sits just left of twelve o'clock.
    const ang = TAU - 0.09;
    addClump(ang, true);
    const x = cx + Math.sin(ang) * R_MID * U,
      y = cx - Math.cos(ang) * R_MID * U;
    for (let i = 0; i < 6; i++) {
      const d = (i / 6) * TAU + Math.random();
      parts.push({
        puff: true,
        x,
        y,
        vx: Math.cos(d) * 0.16 * U,
        vy: Math.sin(d) * 0.12 * U - 0.1 * U,
        t: 0,
        life: 0.55 + Math.random() * 0.3,
        size: (0.16 + Math.random() * 0.1) * U,
      });
    }
  }

  function frame(now) {
    raf = 0;
    if (dead) return;
    const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
    lastT = now;

    if (shown !== target) {
      const before = shown;
      const rate = target > shown ? 0.1 : 0.05; // snow comes back faster than it leaves
      shown += (target - shown) * (1 - Math.exp(-dt / rate));
      if (Math.abs(target - shown) < 0.002) shown = target;
      // The last bit does not thin to nothing: it lets go in one piece.
      if (target === 1 && shown > 0.975 && before < 1) {
        shown = 1;
        finale();
      }
      if (shown > before) {
        const a = shown * TAU;
        if (spawnAt < before * TAU) spawnAt = before * TAU;
        let made = 0;
        while (spawnAt < a && shown < 1) {
          if (made++ < 2) addClump(spawnAt, false);
          spawnAt += 0.1 + Math.random() * 0.16;
        }
      } else {
        spawnAt = shown * TAU;
      }
    }

    const g = 1.9 * U;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life) {
        parts.splice(i, 1);
        continue;
      }
      if (p.puff) {
        p.vx *= 1 - 2.5 * dt;
        p.vy *= 1 - 2.5 * dt;
      } else p.vy += g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    draw();
    announce();
    if (shown !== target || parts.length) raf = requestAnimationFrame(frame);
  }

  function announce() {
    const pct = Math.round(shown * 100);
    if (pct !== lastPct) {
      lastPct = pct;
      el.setAttribute('aria-valuenow', String(pct));
    }
  }

  function set(value, opts) {
    if (dead) return;
    const v = clamp(+value || 0, 0, 1);
    if (v === target && shown === target) return; // nothing changed, so no work
    target = v;
    if (reduced || (opts && opts.immediate)) {
      shown = target;
      spawnAt = shown * TAU;
      parts.length = 0;
      draw();
      announce();
      return;
    }
    if (!raf) {
      lastT = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  function destroy() {
    dead = true;
    if (raf) cancelAnimationFrame(raf);
    if (mqMotion) unlisten(mqMotion, onMotion);
    if (mqDpr) unlisten(mqDpr, onDpr);
    if (el.parentNode) el.parentNode.removeChild(el);
    spr = null;
    scratch = null;
    parts.length = 0;
  }

  return { el, set, destroy };

  // --------------------------------------------------------------- helpers

  function listen(mq, fn) {
    mq.addEventListener ? mq.addEventListener('change', fn) : mq.addListener(fn);
  }
  function unlisten(mq, fn) {
    mq.removeEventListener ? mq.removeEventListener('change', fn) : mq.removeListener(fn);
  }
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function smooth(a, b, v) {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function norm3(x, y, z) {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  }

  // Seeded, so the ring looks the same every time it is made.
  function rng(s) {
    let a = (s * 2654435761) >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Gradient noise, because value noise shows its grid as square steps in
  // the lit snow. Returns roughly 0..1.
  function noise2(s) {
    const r = rng(s);
    const gx = new Float32Array(256),
      gy = new Float32Array(256),
      perm = new Uint8Array(512);
    for (let i = 0; i < 256; i++) {
      const a = r() * 6.2831853;
      gx[i] = Math.cos(a);
      gy[i] = Math.sin(a);
      perm[i] = i;
    }
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = perm[i];
      perm[i] = perm[j];
      perm[j] = t;
    }
    for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
    return (x, y) => {
      const xf = Math.floor(x),
        yf = Math.floor(y);
      const xi = xf & 255,
        yi = yf & 255;
      const fx = x - xf,
        fy = y - yf;
      const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
      const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const a = perm[perm[xi] + yi],
        b = perm[perm[xi + 1] + yi];
      const c = perm[perm[xi] + yi + 1],
        d = perm[perm[xi + 1] + yi + 1];
      const na = gx[a] * fx + gy[a] * fy,
        nb = gx[b] * (fx - 1) + gy[b] * fy;
      const nc = gx[c] * fx + gy[c] * (fy - 1),
        nd = gx[d] * (fx - 1) + gy[d] * (fy - 1);
      const top = na + (nb - na) * u,
        bot = nc + (nd - nc) * u;
      const val = 0.5 + (top + (bot - top) * v) * 0.9;
      return val < 0 ? 0 : val > 1 ? 1 : val;
    };
  }
}
