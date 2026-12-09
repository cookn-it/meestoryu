// MeeStory U - splash.js: the 8-second animated splash, drawn in code (Canvas 2D; the title is HTML text).
//
// Storyboard (E, 5 Dec 2026):
//   1  0.0-1.5 s  sunburst blooms ring by ring from the centre (current palette); thin outer slivers flicker in last
//   2  1.5-3.0 s  the hub glows, a double helix rises out of it and spins, rungs light up, the sunburst dims
//   3  3.0-5.0 s  the helix unzips bottom-up; loose strands break into small glowing people and words
//   4  5.0-6.5 s  a dark world map fades in; people and words drop onto their places, faint migration arcs
//   5  6.5-8.0 s  matching words light up with an arc, 'MeeStory U' + tagline fade in, loading steps tick
// Click or any key closes it. Reduce motion = a 2-second still picture. Colours come from the chart palette.
(function () {
  'use strict';
  const MSU = window.MSU;
  const TAU = Math.PI * 2;
  const START = -Math.PI / 2;
  const SCENES = [0, 1.5, 3.0, 5.0, 6.5, 8.0];
  const END = 8.0;
  const STILL_MS = 2000;

  // The word for "story" (key words) plus "water" and "mother" in the built-in languages (v21: + Tagalog salaysay, tubig, ina;
  // v22: + Classical Nahuatl zāzanilli, ātl, nāntli).
  // The arcs in scene 5 join words with the SAME MEANING - they do not claim the words are related.
  // v16: from the built-in languages' descriptions ("splash": key word, two more words, the key word's pixel offset so the
  // three Nigerian words do not sit on top of each other, and the arcs [to, order]) - MSU.langs.builtIn()
  const WORDS = [], PLACE = {}, KEY_OFFSET = {}, KEY_ARCS = [];
  (function () {
    const arcs = [];
    (MSU.langs ? MSU.langs.builtIn() : []).forEach(function (d) {
      const sp = d.splash;
      if (!sp || !d.place) return;
      WORDS.push({ lang: d.id, text: sp.key, key: true });
      (sp.words || []).forEach(function (t) { WORDS.push({ lang: d.id, text: t }); });
      PLACE[d.id] = d.place;
      KEY_OFFSET[d.id] = sp.offset || [0, -24];
      (sp.arcs || []).forEach(function (a) { arcs.push([a[1], d.id, a[0]]); });
    });
    arcs.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (a) { KEY_ARCS.push([a[1], a[2]]); });
  })();
  // where the little people land: [lon, lat, how many]
  const PEOPLE = [
    [139.7, 35.7, 6], [135.5, 34.7, 3], [35.2, 31.8, 6], [3.9, 7.4, 6], [7.5, 6.4, 5], [8.5, 12.0, 5], [38.7, 9.0, 5],
    [31.2, 30.0, 3], [46.7, 24.7, 3], [77.0, 22.0, 4], [105.0, 32.0, 4], [127.0, 37.0, 3], [10.0, 50.0, 3],
    [33.0, 0.5, 4], [-5.0, 13.0, 3], [25.0, -26.0, 3],
  ];
  // faint migration arcs (out of Africa and along the old routes)
  const ROUTES = [[[38.7, 9.0], [35.2, 31.8]], [[38.7, 9.0], [7.5, 9.0]], [[35.2, 31.8], [77.0, 22.0]], [[77.0, 22.0], [105.0, 32.0]],
    [[105.0, 32.0], [139.7, 35.7]], [[35.2, 31.8], [10.0, 50.0]], [[33.0, 0.5], [25.0, -26.0]]];

  const easeOut = function (x) { x = MSU.clamp(x, 0, 1); return 1 - Math.pow(1 - x, 3); };
  const easeInOut = function (x) { x = MSU.clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const easeBack = function (x) { x = MSU.clamp(x, 0, 1); const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  const clamp01 = function (x) { return MSU.clamp(x, 0, 1); };
  const sceneAt = function (t) { for (let i = 1; i < SCENES.length; i++) if (t < SCENES[i]) return i; return 5; };

  // ---------- glow sprites (cheaper than shadowBlur) ----------
  const glowCache = {};
  function glow(hex) {
    if (glowCache[hex]) return glowCache[hex];
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, MSU.palettes.rgba(hex, 0.9));
    gr.addColorStop(0.35, MSU.palettes.rgba(hex, 0.35));
    gr.addColorStop(1, MSU.palettes.rgba(hex, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return (glowCache[hex] = c);
  }

  // ---------- set up one splash "stage" on a canvas ----------
  function makeStage(canvas, W, H) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = MSU.palettes.colors();
    const S = { canvas: canvas, ctx: ctx, W: W, H: H, dpr: dpr, colors: colors };
    S.cx = W / 2;
    S.cy = H * 0.54;
    S.R = Math.min(W, H) * 0.33;
    S.hubR = S.R * 0.26;
    S.ringW = (S.R - S.hubR) / 4;

    // sunburst, drawn once to an off-screen canvas (the bloom reveals it)
    S.lay = MSU.sunburst.layout(MSU.sunburst.makeDemoTree(7, { depth: 4, rootName: 'MeeStory U' }));
    S.slivers = MSU.sunburst.makeSlivers(S.lay, 11, 80);
    S.burst = document.createElement('canvas');
    S.burst.width = canvas.width;
    S.burst.height = canvas.height;
    const bctx = S.burst.getContext('2d');
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    MSU.sunburst.draw(bctx, S.lay, { cx: S.cx, cy: S.cy, hubR: S.hubR, ringW: S.ringW, rings: 4, colors: colors, gap: '#0e121b', dark: true, labels: false, hub: false, gapWidth: 1.6 });
    S.hubColor = MSU.sunburst.hubColor(S.lay, colors);

    // world map
    S.proj = null;
    if (window.d3 && window.topojson && window.MSU_WORLD_LAND_110M) {
      try {
        const topo = window.MSU_WORLD_LAND_110M;
        const land = window.topojson.feature(topo, topo.objects.land);
        S.proj = window.d3.geoNaturalEarth1().fitExtent([[W * 0.03, H * 0.17], [W * 0.97, H * 0.9]], { type: 'Sphere' });
        S.land = new Path2D(window.d3.geoPath(S.proj)(land));
        S.sphere = new Path2D(window.d3.geoPath(S.proj)({ type: 'Sphere' }));
        S.grat = new Path2D(window.d3.geoPath(S.proj)(window.d3.geoGraticule10()));
      } catch (e) { console.warn('[MSU] splash map failed', e); S.proj = null; }
    }
    const project = function (ll) {
      if (S.proj) { const p = S.proj(ll); if (p) return p; }
      // no map data: spread the places across the screen
      return [W * (0.08 + 0.84 * (ll[0] + 30) / 200), H * (0.85 - 0.6 * (ll[1] + 30) / 75)];
    };
    S.project = project;

    // helix
    S.helix = { x: S.cx, y0: S.cy, len: H * 0.42, amp: S.hubR * 0.55, turns: 2.6, n: 90 };

    // particles: people and words, each leaves the helix at a point "s" and lands on its place
    const rnd = MSU.rng(42);
    const parts = [];
    PEOPLE.forEach(function (pl, pi) {
      for (let k = 0; k < pl[2]; k++) {
        const tgt = project([pl[0] + (rnd() - 0.5) * 6, pl[1] + (rnd() - 0.5) * 5]);
        parts.push({ kind: 'person', color: colors[pi % colors.length], target: tgt });
      }
    });
    WORDS.forEach(function (w) {
      const base = project(PLACE[w.lang]);
      let tgt;
      if (w.key) { const o = KEY_OFFSET[w.lang]; tgt = [base[0] + o[0], base[1] + o[1]]; }
      else tgt = [base[0] + (rnd() - 0.5) * 70, base[1] + 14 + rnd() * 34];
      parts.push({ kind: 'word', text: w.text, lang: w.lang, key: !!w.key, color: MSU.palettes.colorFor('language', w.lang), target: tgt, home: base });
    });
    // shuffle so people and words mix along the helix
    for (let i = parts.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const tmp = parts[i]; parts[i] = parts[j]; parts[j] = tmp; }
    parts.forEach(function (p, i) {
      p.s = 0.03 + 0.94 * (i / parts.length) + (rnd() - 0.5) * 0.02;
      p.strand = i % 2;
      p.vx = (p.strand ? -1 : 1) * (35 + rnd() * 90);
      p.vy = -(10 + rnd() * 50);
      p.delay = rnd() * 0.4;
      p.released = false;
      p.x = 0; p.y = 0; p.born = 0;
      p.lift = 60 + rnd() * 80;
    });
    S.parts = parts;
    S.keyWords = {};
    parts.forEach(function (p) { if (p.key) S.keyWords[p.lang] = p; });
    S.routes = ROUTES.map(function (r) { return [project(r[0]), project(r[1])]; });
    S.textColor = function (hex) { return MSU.palettes.luminance(hex) < 0.25 ? MSU.palettes.shade(hex, 0.45) : MSU.palettes.shade(hex, 0.15); };
    return S;
  }

  function helixPoint(S, s, strand, phase, rise) {
    const h = S.helix;
    const ang = s * h.turns * TAU + phase + (strand ? Math.PI : 0);
    return { x: h.x + h.amp * Math.sin(ang), y: h.y0 - s * h.len * rise, z: Math.cos(ang) };
  }

  // ---------- one frame ----------
  function drawFrame(S, t, dt, still) {
    const ctx = S.ctx, W = S.W, H = S.H;
    ctx.clearRect(0, 0, W, H);

    // ---- scene 4+: the map ----
    const mapA = still ? 1 : easeOut((t - 5.0) / 0.7);
    if (mapA > 0 && S.land) {
      ctx.globalAlpha = mapA;
      ctx.fillStyle = '#0d1422';
      ctx.fill(S.sphere);
      ctx.strokeStyle = 'rgba(120,140,170,0.08)';
      ctx.lineWidth = 0.6;
      ctx.stroke(S.grat);
      ctx.fillStyle = '#1c2638';
      ctx.fill(S.land);
      ctx.strokeStyle = 'rgba(150,170,200,0.25)';
      ctx.lineWidth = 0.7;
      ctx.stroke(S.land);
      ctx.globalAlpha = 1;
    }

    // ---- sunburst (scenes 1-4) ----
    let burstA = 1;
    if (t >= 1.5) burstA = 1 - 0.7 * easeOut((t - 1.5) / 1.5);
    if (t >= 3.0) burstA = 0.3 - 0.15 * easeOut((t - 3.0) / 2.0);
    if (t >= 5.0) burstA = 0.15 * (1 - easeOut((t - 5.0) / 0.6));
    if (still) burstA = 0;
    if (burstA > 0.005) {
      const p = t / 1.5;
      ctx.globalAlpha = burstA;
      if (p < 1) {
        const sweep = easeOut(p / 0.75) * TAU;
        let rr = S.hubR;
        for (let i = 0; i < 4; i++) rr += S.ringW * easeOut((p - i * 0.17) / 0.3);
        ctx.save();
        ctx.beginPath();
        if (sweep < TAU - 0.001) { ctx.moveTo(S.cx, S.cy); ctx.arc(S.cx, S.cy, rr + 1, START, START + sweep); ctx.closePath(); }
        else ctx.arc(S.cx, S.cy, rr + 1, 0, TAU);
        ctx.clip();
        ctx.drawImage(S.burst, 0, 0, W, H);
        ctx.restore();
      } else {
        ctx.drawImage(S.burst, 0, 0, W, H);
      }
      // outer slivers flicker in last
      if (p > 0.72) {
        const sa = p < 1 ? (p - 0.72) / 0.28 : 1;
        MSU.sunburst.drawSlivers(ctx, S.slivers, { cx: S.cx, cy: S.cy, hubR: S.hubR, ringW: S.ringW, rings: 4, colors: S.colors, sliverAlpha: sa * burstA, flicker: p < 1.1 }, t);
      }
      ctx.globalAlpha = burstA;
      // the hub
      MSU.sunburst.drawHub(ctx, S.lay, { cx: S.cx, cy: S.cy, hubR: S.hubR, colors: S.colors }, easeBack(p / 0.35));
      ctx.globalAlpha = 1;
    }

    // ---- hub glow (scenes 2-3) ----
    if (!still && t >= 1.5 && t < 5.6) {
      const ga = easeOut((t - 1.5) / 0.8) * (t > 5.0 ? 1 - (t - 5.0) / 0.6 : 1);
      const size = S.hubR * (3.2 + 0.35 * Math.sin(t * 5));
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.75 * ga;
      ctx.drawImage(glow(S.hubColor), S.cx - size, S.cy - size, size * 2, size * 2);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    // ---- the double helix (scenes 2-4) ----
    if (!still && t >= 1.5 && t < 5.5) drawHelix(S, t);

    // ---- particles: release, drift, drop ----
    if (!still) stepParticles(S, t, dt);

    // ---- migration arcs (scene 4+) ----
    if (t >= 5.2 || still) {
      ctx.lineWidth = 1.3;
      S.routes.forEach(function (r, i) {
        const prog = still ? 1 : easeInOut((t - 5.2 - i * 0.1) / 0.9);
        if (prog <= 0) return;
        drawArc(ctx, r[0], r[1], prog, MSU.palettes.rgba(MSU.palettes.shade(S.colors[1], 0.3), 0.32), 0.22);
      });
    }

    // ---- scene 5: arcs between the key words (same meaning) ----
    const k5 = still ? 1 : (t - 6.5) / 1.0;
    if (k5 > 0) {
      ctx.globalCompositeOperation = 'lighter';
      KEY_ARCS.forEach(function (pair, i) {
        const a = S.keyWords[pair[0]], b = S.keyWords[pair[1]];
        if (!a || !b) return;
        const prog = still ? 1 : easeInOut((k5 - i * 0.12) / 0.6);
        if (prog <= 0) return;
        ctx.lineWidth = 2.2;
        drawArc(ctx, [a.x, a.y], [b.x, b.y], prog, MSU.palettes.rgba(MSU.palettes.shade(S.colors[0], 0.35), 0.85), 0.3);
      });
      ctx.globalCompositeOperation = 'source-over';
    }

    // ---- draw people and words ----
    drawParticles(S, t, still);
  }

  function drawArc(ctx, a, b, prog, style, bend) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    // control point lifted straight "up" from the middle
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2 - len * bend;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    const steps = 24;
    for (let i = 1; i <= steps; i++) {
      const u = (i / steps) * prog, v = 1 - u;
      ctx.lineTo(v * v * a[0] + 2 * v * u * cx + u * u * b[0], v * v * a[1] + 2 * v * u * cy + u * u * b[1]);
    }
    ctx.strokeStyle = style;
    ctx.stroke();
  }

  function drawHelix(S, t) {
    const ctx = S.ctx, h = S.helix;
    const q = (t - 1.5) / 1.5;
    const rise = easeOut(q);
    const phase = t * 2.4;
    const front = t >= 3.0 ? easeInOut((t - 3.0) / 2.0) : 0; // unzip front, bottom-up
    const fade = t >= 5.0 ? 1 - (t - 5.0) / 0.5 : 1;
    const rungLit = MSU.clamp(q * 1.15, 0, 1);
    const cA = MSU.palettes.shade(S.colors[0], 0.25), cB = MSU.palettes.shade(S.colors[3 % S.colors.length], 0.25);
    const n = h.n;
    // rungs (behind the strands)
    for (let i = 0; i <= n; i += 4) {
      const s = i / n;
      if (s < front) continue; // unzipped rungs are gone
      const a = helixPoint(S, s, 0, phase, rise), b = helixPoint(S, s, 1, phase, rise);
      const lit = s <= rungLit;
      ctx.globalAlpha = fade * (lit ? 0.85 : 0.25);
      ctx.strokeStyle = lit ? '#F3E6C0' : '#6b7180';
      ctx.lineWidth = lit ? 2 : 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // the two strands as beads, back beads first
    for (let pass = 0; pass < 2; pass++) {
      for (let strand = 0; strand < 2; strand++) {
        for (let i = 0; i <= n; i++) {
          const s = i / n;
          const p = helixPoint(S, s, strand, phase, rise);
          if ((p.z >= 0) !== (pass === 1)) continue;
          let x = p.x, y = p.y, a = fade * (0.45 + 0.55 * (p.z + 1) / 2);
          if (s < front) { // unzipped: strands pull apart and fade
            const gap = (front - s);
            x += (strand ? -1 : 1) * gap * h.len * 0.45;
            y += gap * 12;
            a *= Math.max(0, 1 - gap * 5);
            if (a <= 0.01) continue;
          }
          ctx.globalAlpha = a;
          ctx.fillStyle = strand ? cB : cA;
          ctx.beginPath();
          ctx.arc(x, y, 2.2 + 1.6 * (p.z + 1) / 2, 0, TAU);
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function stepParticles(S, t, dt) {
    const front = t >= 3.0 ? easeInOut((t - 3.0) / 2.0) : -1;
    const phase = t * 2.4;
    S.parts.forEach(function (p) {
      if (!p.released && (front >= p.s || t >= 5.0)) {
        const hp = helixPoint(S, p.s, p.strand, phase, 1);
        p.released = true; p.born = t; p.x = hp.x; p.y = hp.y;
      }
      if (!p.released) return;
      if (t < 5.0) {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= Math.pow(0.35, dt); p.vy *= Math.pow(0.35, dt);
        p.vy += 6 * dt;
      } else {
        if (!p.from) p.from = [p.x, p.y];
        const k = easeInOut((t - 5.0 - p.delay) / 0.95);
        const a = p.from, b = p.target;
        const cx = (a[0] + b[0]) / 2, cy = Math.min(a[1], b[1]) - p.lift;
        const v = 1 - k;
        p.x = v * v * a[0] + 2 * v * k * cx + k * k * b[0];
        p.y = v * v * a[1] + 2 * v * k * cy + k * k * b[1];
      }
    });
  }

  function placeAll(S) {
    S.parts.forEach(function (p) { p.released = true; p.born = 0; p.x = p.target[0]; p.y = p.target[1]; });
  }

  const WORD_FONT = '"Noto Sans", "Noto Sans Hebrew", "Noto Sans JP", "Segoe UI", sans-serif';
  function drawParticles(S, t, still) {
    const ctx = S.ctx;
    const k5 = still ? 1 : clamp01((t - 6.5) / 0.8);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    S.parts.forEach(function (p) {
      if (!p.released) return;
      const age = still ? 1 : clamp01((t - p.born) / 0.35);
      if (age <= 0) return;
      const sc = 0.4 + 0.6 * easeBack(age);
      if (p.kind === 'person') {
        const c = S.textColor(p.color);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.5 * age;
        ctx.drawImage(glow(p.color), p.x - 12 * sc, p.y - 12 * sc, 24 * sc, 24 * sc);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = age;
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.arc(p.x, p.y - 2.6 * sc, 2.2 * sc, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, p.y + 4.2 * sc, 3.8 * sc, Math.PI, 0); ctx.closePath(); ctx.fill();
      } else {
        const c = S.textColor(p.color);
        const big = p.key ? 1 + 0.28 * easeOut(k5) : 1;
        const size = Math.round((p.key ? 16 : 13) * sc * big);
        let a = age * (p.key ? 1 : 1 - 0.45 * k5);
        ctx.font = (p.key ? '700 ' : '600 ') + size + 'px ' + WORD_FONT;
        if (p.key && k5 > 0) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.55 * k5;
          const gw = size * 3.4;
          ctx.drawImage(glow(p.color), p.x - gw, p.y - gw * 0.6, gw * 2, gw * 1.2);
          ctx.globalCompositeOperation = 'source-over';
        }
        ctx.globalAlpha = a;
        ctx.fillStyle = 'rgba(5,7,12,0.7)';
        ctx.fillText(p.text, p.x + 1, p.y + 1.5);
        ctx.fillStyle = p.key && k5 > 0 ? MSU.palettes.mix(c, '#FFF6DA', 0.45 * k5) : c;
        ctx.fillText(p.text, p.x, p.y);
      }
    });
    ctx.globalAlpha = 1;
  }

  // ---------- the overlay ----------
  let running = null;
  const stepsDone = [];

  function overlayBits() {
    return { box: MSU.$('#splash'), canvas: MSU.$('#splash-canvas'), title: MSU.$('#splash-title'), caption: MSU.$('#splash-caption'), steps: MSU.$('#splash-steps'), skip: MSU.$('#splash-skip') };
  }

  function setTitle(b, t, still) {
    const a = still ? 1 : easeOut((t - 6.6) / 0.8);
    b.title.style.opacity = String(a);
    b.title.style.transform = 'translateY(' + ((1 - a) * 10).toFixed(1) + 'px)';
    const c = still ? 1 : easeOut((t - 7.0) / 0.6);
    b.caption.style.opacity = String(c * 0.9);
  }

  async function loadFonts() {
    if (!document.fonts || !document.fonts.load) return;
    const want = [
      document.fonts.load('700 16px "Noto Sans"', 'akụkọ ìtàn'),
      document.fonts.load('700 16px "Noto Sans Hebrew"', 'סיפור'),
      document.fonts.load('400 16px "Noto Sans JP"', 'ものがたりみずは'),
      document.fonts.load('700 40px "Cinzel"', 'MeeStory U'),
    ];
    await Promise.race([Promise.all(want).catch(function () {}), MSU.sleep(500)]);
  }

  const splash = {
    SCENES: SCENES,
    END: END,
    STILL_MS: STILL_MS,
    lastResult: null,
    isRunning: function () { return !!running; },
    prefersReducedMotion: function () { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); },

    // Play the splash. opts: { reduced, selftest }. Resolves with timing facts for the self test / benchmark.
    run: function (opts) {
      opts = opts || {};
      if (running) return running.promise;
      const b = overlayBits();
      const result = { reduced: !!opts.reduced, skipped: false, scenes: [0, 0, 0, 0, 0], frames: 0, durationMs: 0, fps: 0, avgFrameMs: 0, worstFrameMs: 0, ended: false, error: null };
      splash.lastResult = result;
      let resolveFn;
      const promise = new Promise(function (r) { resolveFn = r; });
      running = { promise: promise };

      let closed = false, raf = 0;
      const close = function (why) {
        if (closed) return;
        closed = true;
        cancelAnimationFrame(raf);
        if (why === 'skip') result.skipped = true;
        b.box.removeEventListener('click', onSkip);
        window.removeEventListener('keydown', onSkip, true);
        b.box.classList.add('closing');
        setTimeout(function () {
          b.box.hidden = true;
          b.box.classList.remove('closing');
          running = null;
          resolveFn(result);
        }, 320);
      };
      const onSkip = function (ev) {
        if (ev && ev.type === 'keydown') { ev.preventDefault(); ev.stopPropagation(); }
        close('skip');
      };

      b.title.style.opacity = '0';
      // v22: the caption names the built-in languages (seven now) instead of a fixed five
      const capNames = MSU.langs ? MSU.langs.builtIn().map(function (d) { return d.name; }) : ['Japanese', 'Hebrew', 'Hausa', 'Yoruba', 'Igbo'];
      b.caption.textContent = '‘story’ in ' + (capNames.length > 1 ? capNames.slice(0, -1).join(', ') + ' and ' + capNames[capNames.length - 1] : capNames.join('')) + ' — arcs join words with the same meaning, not a claimed link';
      b.caption.style.opacity = '0';
      b.skip.style.display = opts.selftest ? 'none' : '';
      b.box.hidden = false;
      b.box.classList.remove('closing');
      if (!opts.selftest) {
        b.box.addEventListener('click', onSkip);
        window.addEventListener('keydown', onSkip, true);
      }

      (async function () {
        try {
          await loadFonts();
          const W = window.innerWidth || 1280, H = window.innerHeight || 800;
          const S = makeStage(b.canvas, W, H);
          if (opts.reduced) {
            // 2-second still picture
            const t0 = performance.now();
            placeAll(S);
            drawFrame(S, END - 0.01, 0, true);
            setTitle(b, END, true);
            result.scenes = [1, 1, 1, 1, 1];
            result.frames = 1;
            await MSU.sleep(STILL_MS);
            result.durationMs = performance.now() - t0;
            result.ended = !closed;
            close('end');
            return;
          }
          let t0 = 0, last = 0, worst = 0;
          const frame = function (now) {
            if (closed) return;
            if (!t0) { t0 = now; last = now; }
            const t = (now - t0) / 1000;
            const dt = Math.min(0.1, (now - last) / 1000);
            if (result.frames > 0) worst = Math.max(worst, now - last);
            last = now;
            if (t >= END) {
              result.durationMs = now - t0;
              result.frames = result.frames || 1;
              result.fps = result.frames > 1 ? (result.frames - 1) / (result.durationMs / 1000) : 0;
              result.avgFrameMs = result.frames > 1 ? result.durationMs / (result.frames - 1) : 0;
              result.worstFrameMs = worst;
              result.ended = true;
              close('end');
              return;
            }
            drawFrame(S, t, dt, false);
            setTitle(b, t, false);
            result.scenes[sceneAt(t) - 1]++;
            result.frames++;
            raf = requestAnimationFrame(frame);
          };
          raf = requestAnimationFrame(frame);
        } catch (e) {
          console.error('[MSU] splash failed', e);
          result.error = String(e && e.stack || e);
          close('error');
        }
      })();
      return promise;
    },

    // Real loading steps, ticked at the bottom of the splash (or shown in the status bar).
    step: function (text) {
      const list = MSU.$('#splash-steps');
      const lis = list ? list.querySelectorAll('li') : [];
      if (lis.length) lis[lis.length - 1].classList.add('done');
      stepsDone.push(text);
      if (list) list.appendChild(MSU.el('li', null, text));
      if (MSU.shell && MSU.$('#status-text')) MSU.shell.status(text + '…');
    },
    stepsDone: function () {
      MSU.$$('#splash-steps li').forEach(function (li) { li.classList.add('done'); });
      return stepsDone.slice();
    },

    // Self test: draw the reduced-motion still picture on a canvas that is not on screen.
    renderStill: function (canvas, W, H) {
      const t0 = performance.now();
      const S = makeStage(canvas, W || 640, H || 400);
      placeAll(S);
      drawFrame(S, END - 0.01, 0, true);
      return { ms: performance.now() - t0, hasMap: !!S.land, parts: S.parts.length, words: S.parts.filter(function (p) { return p.kind === 'word'; }).length };
    },
  };
  MSU.splash = splash;
})();
