// MeeStory U - sunburst.js: a FolderSizes-style sunburst drawn on a canvas.
// Used by the splash (bloom) and the palette preview. The full interactive sunburst comes in MeeStory U v08.
(function () {
  'use strict';
  const MSU = window.MSU;
  const TAU = Math.PI * 2;
  const START = -Math.PI / 2;

  // A made-up tree with a natural "big few, many small" shape (same every time for the same seed).
  function makeDemoTree(seed, opts) {
    opts = opts || {};
    const rnd = MSU.rng(seed || 7);
    const maxDepth = opts.depth || 4;
    const names = ['Africa', 'Asia', 'Europe', 'Near East', 'Americas', 'Oceania', 'Arctic', 'Islands', 'Steppe', 'Coast'];
    function grow(name, value, depth) {
      const node = { name: name, value: value, children: [] };
      if (depth >= maxDepth || value < 0.4) return node;
      const n = 2 + Math.floor(rnd() * (depth === 0 ? 6 : 5));
      let weights = [];
      for (let i = 0; i < n; i++) weights.push(Math.pow(rnd(), 2.2) + 0.05);
      // a slice of each folder stays "loose" ([Files] in FolderSizes) and is drawn hatched
      const loose = depth > 0 && rnd() < 0.45 ? 0.08 + rnd() * 0.2 : 0;
      const sum = weights.reduce(function (a, b) { return a + b; }, 0);
      weights = weights.map(function (w) { return w / sum * (1 - loose); });
      weights.sort(function (a, b) { return b - a; });
      weights.forEach(function (w, i) {
        node.children.push(grow(depth === 0 ? names[i % names.length] : name.slice(0, 3) + '-' + (i + 1), value * w, depth + 1));
      });
      if (loose) node.children.push({ name: '[Files]', value: value * loose, children: [], files: true });
      return node;
    }
    return grow(opts.rootName || 'World', 100, 0);
  }

  // Turn the tree into ring segments.
  function layout(tree) {
    const arcs = [];
    function walk(node, a0, a1, depth, top, sibling) {
      if (depth > 0) arcs.push({ name: node.name, value: node.value, depth: depth, a0: a0, a1: a1, top: top, sibling: sibling, files: !!node.files, leaf: !node.children.length });
      let a = a0;
      const total = node.value || 1;
      node.children.forEach(function (c, i) {
        const span = (a1 - a0) * (c.value / total);
        walk(c, a, a + span, depth + 1, depth === 0 ? i : top, i);
        a += span;
      });
    }
    walk(tree, START, START + TAU, 0, 0, 0);
    return { tree: tree, arcs: arcs };
  }

  // Thin outer slivers (deep folders), like the spikes around FolderSizes' sunburst.
  function makeSlivers(lay, seed, count) {
    const rnd = MSU.rng(seed || 11);
    const leaves = lay.arcs.filter(function (a) { return a.leaf && !a.files && a.depth >= 3; });
    const out = [];
    for (let i = 0; i < (count || 60) && leaves.length; i++) {
      const leaf = leaves[Math.floor(rnd() * leaves.length)];
      const span = leaf.a1 - leaf.a0;
      const w = Math.min(span, 0.004 + rnd() * 0.02);
      const a0 = leaf.a0 + rnd() * Math.max(0, span - w);
      out.push({ a0: a0, a1: a0 + w, top: leaf.top, len: 0.15 + rnd() * 0.85, depth: leaf.depth + 1 + Math.floor(rnd() * 3), phase: rnd() * 10 });
    }
    return out;
  }

  let dotPattern = null, dotPatternTheme = '';
  function filesPattern(ctx, dark) {
    const key = dark ? 'd' : 'l';
    if (dotPattern && dotPatternTheme === key) return dotPattern;
    const c = document.createElement('canvas');
    c.width = c.height = 5;
    const g = c.getContext('2d');
    g.fillStyle = dark ? '#3a4150' : '#d6d6d6';
    g.fillRect(0, 0, 5, 5);
    g.fillStyle = dark ? '#5a6272' : '#9a9a9a';
    g.fillRect(1, 1, 1.4, 1.4);
    g.fillRect(3.5, 3.5, 1.2, 1.2);
    dotPattern = ctx.createPattern(c, 'repeat');
    dotPatternTheme = key;
    return dotPattern;
  }

  function sector(ctx, cx, cy, r0, r1, a0, a1) {
    ctx.beginPath();
    ctx.arc(cx, cy, r1, a0, a1, false);
    ctx.arc(cx, cy, r0, a1, a0, true);
    ctx.closePath();
  }

  // Draw the whole sunburst.
  // o: { cx, cy, hubR, ringW, rings, colors, gap, dark, labels, hubTitle, hubSub, gradient }
  function draw(ctx, lay, o) {
    const colors = o.colors;
    const rings = o.rings || 4;
    const gapW = o.gapWidth === undefined ? 1.4 : o.gapWidth;
    lay.arcs.forEach(function (a) {
      if (a.depth > rings) return;
      const r0 = o.hubR + (a.depth - 1) * o.ringW + 2;
      const r1 = r0 + o.ringW - 2;
      if (a.a1 - a.a0 < 0.0015) return;
      sector(ctx, o.cx, o.cy, r0, r1, a.a0, a.a1);
      if (a.files) {
        ctx.fillStyle = filesPattern(ctx, o.dark);
      } else {
        const base = MSU.palettes.variation(colors[a.top % colors.length], a.depth - 1, a.sibling);
        if (o.gradient !== false) {
          const g = ctx.createRadialGradient(o.cx, o.cy, r0, o.cx, o.cy, r1);
          g.addColorStop(0, MSU.palettes.shade(base, 0.14));
          g.addColorStop(1, MSU.palettes.shade(base, -0.1));
          ctx.fillStyle = g;
        } else ctx.fillStyle = base;
      }
      ctx.fill();
      if (gapW > 0) { ctx.lineWidth = gapW; ctx.strokeStyle = o.gap; ctx.stroke(); }
    });
    if (o.hub !== false) drawHub(ctx, lay, o, 1);
    if (o.labels) drawLabels(ctx, lay, o);
  }

  function hubColor(lay, colors) {
    // FolderSizes tints the hub with the biggest slice's colour
    let best = null;
    lay.arcs.forEach(function (a) { if (a.depth === 1 && (!best || a.value > best.value)) best = a; });
    return colors[(best ? best.top : 0) % colors.length];
  }

  function drawHub(ctx, lay, o, scale) {
    const c = hubColor(lay, o.colors);
    const r = o.hubR * (scale === undefined ? 1 : scale);
    if (r <= 0) return;
    const g = ctx.createRadialGradient(o.cx, o.cy - r * 0.25, r * 0.05, o.cx, o.cy, r);
    g.addColorStop(0, MSU.palettes.shade(c, 0.35));
    g.addColorStop(0.65, c);
    g.addColorStop(1, MSU.palettes.shade(c, -0.35));
    ctx.beginPath();
    ctx.arc(o.cx, o.cy, r - 1, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = MSU.palettes.rgba('#FFFFFF', 0.35);
    ctx.stroke();
    if (o.hubTitle && scale >= 1) {
      ctx.fillStyle = MSU.palettes.textOn(c);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 ' + Math.round(r * 0.22) + 'px "Noto Sans", sans-serif';
      ctx.fillText(o.hubTitle, o.cx, o.cy - r * 0.12);
      if (o.hubSub) {
        ctx.globalAlpha = 0.85;
        ctx.font = '400 ' + Math.round(r * 0.14) + 'px "Noto Sans", sans-serif';
        ctx.fillText(o.hubSub, o.cx, o.cy + r * 0.16);
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawLabels(ctx, lay, o) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lay.arcs.forEach(function (a) {
      if (a.depth > 2 || a.files) return;
      const rMid = o.hubR + (a.depth - 0.5) * o.ringW;
      const arcLen = (a.a1 - a.a0) * rMid;
      if (arcLen < 70 || o.ringW < 26) return;
      const m = (a.a0 + a.a1) / 2;
      const x = o.cx + Math.cos(m) * rMid, y = o.cy + Math.sin(m) * rMid;
      const base = MSU.palettes.variation(o.colors[a.top % o.colors.length], a.depth - 1, a.sibling);
      ctx.fillStyle = MSU.palettes.textOn(base);
      ctx.font = '700 12px "Noto Sans", sans-serif';
      ctx.fillText(a.name, x, y - 7);
      ctx.globalAlpha = 0.8;
      ctx.font = '400 11px "Noto Sans", sans-serif';
      ctx.fillText(a.value.toFixed(1) + ' %', x, y + 8);
      ctx.globalAlpha = 1;
    });
  }

  function drawSlivers(ctx, slivers, o, t) {
    // t: seconds (for the flicker); o.sliverAlpha: 0..1
    const outer = o.hubR + (o.rings || 4) * o.ringW + 2;
    slivers.forEach(function (s, i) {
      let alpha = o.sliverAlpha === undefined ? 1 : o.sliverAlpha;
      if (o.flicker) alpha *= 0.35 + 0.65 * Math.abs(Math.sin(t * 23 + s.phase * 7 + i));
      if (alpha <= 0.01) return;
      const len = o.ringW * (0.6 + s.len * 1.6);
      sector(ctx, o.cx, o.cy, outer, outer + len, s.a0, s.a1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = MSU.palettes.variation(o.colors[s.top % o.colors.length], s.depth - 1, i);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  MSU.sunburst = {
    makeDemoTree: makeDemoTree,
    layout: layout,
    makeSlivers: makeSlivers,
    draw: draw,
    drawHub: drawHub,
    drawSlivers: drawSlivers,
    hubColor: hubColor,
    sector: sector,
  };
})();
