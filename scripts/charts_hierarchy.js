// MeeStory U - charts_hierarchy.js: the FolderSizes-style charts (MeeStory U v08), registered with MSU.charts.register.
//   Hierarchy (kind 'tree', data from hierdata.js): Sunburst, Treemap (FolderSizes' Folder Map), Icicle, Circle packing.
//   Composition (kind 'table', the v07 tables): Donut, Waffle.
//   Flow + overlap: Sankey (kind 'flow'), Venn (kind 'sets').
// Each draw(D) gets D = { g, w, h, t (shaped data), o (options + toggles), C (theme colours), H (helpers), svg, uid } and
// returns { total, check } - total = what it drew (the self test compares it with the Table view), check = numbers for the test.
// Pieces carry data-n (the engine's hover, Highlight, click = zoom in, Shift+click = records); the middle carries data-hub.
(function () {
  'use strict';
  const MSU = window.MSU;
  const H = MSU.charts.H;
  const HI = MSU.hier;
  const TAU = Math.PI * 2;
  const pal = MSU.palettes;
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }

  // ---------------------------------------------------------------- shared bits
  function defs(D) { let d = D.svg.select('defs'); if (d.empty()) d = D.svg.insert('defs', ':first-child'); return d; }
  // grey dotted fill for '[not assigned]' pieces (FolderSizes' [Files])
  function naFill(D) {
    if (D._na) return D._na;
    const id = D.uid + 'na';
    const bg = D.C.dark ? '#3A4150' : '#D9D9D9', dot = D.C.dark ? '#6E7684' : '#9A9A9A';
    const p = defs(D).append('pattern').attr('id', id).attr('patternUnits', 'userSpaceOnUse').attr('width', 6).attr('height', 6);
    p.append('rect').attr('width', 6).attr('height', 6).attr('fill', bg);
    p.append('circle').attr('cx', 1.5).attr('cy', 1.5).attr('r', 0.95).attr('fill', dot);
    p.append('circle').attr('cx', 4.5).attr('cy', 4.5).attr('r', 0.95).attr('fill', dot);
    D._na = 'url(#' + id + ')';
    return D._na;
  }
  function naText(D) { return D.C.dark ? '#E6E9EE' : '#2A2E36'; }
  // gradients, one per colour (+ ring), kept in <defs>
  function gradRing(D, color, r0, r1) {
    D._g = D._g || new Map();
    const k = 'r' + color + Math.round(r0) + '-' + Math.round(r1);
    let id = D._g.get(k);
    if (!id) {
      id = D.uid + 'g' + D._g.size;
      const g = defs(D).append('radialGradient').attr('id', id).attr('gradientUnits', 'userSpaceOnUse').attr('cx', 0).attr('cy', 0).attr('r', Math.max(1, r1));
      g.append('stop').attr('offset', MSU.clamp(r0 / Math.max(1, r1), 0, 0.99)).attr('stop-color', pal.shade(color, 0.17));
      g.append('stop').attr('offset', 1).attr('stop-color', pal.shade(color, -0.13));
      D._g.set(k, id);
    }
    return 'url(#' + id + ')';
  }
  function gradBox(D, color) {
    D._g = D._g || new Map();
    const k = 'b' + color;
    let id = D._g.get(k);
    if (!id) {
      id = D.uid + 'g' + D._g.size;
      const g = defs(D).append('linearGradient').attr('id', id).attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 1);
      g.append('stop').attr('offset', 0).attr('stop-color', pal.shade(color, 0.16));
      g.append('stop').attr('offset', 1).attr('stop-color', pal.shade(color, -0.12));
      D._g.set(k, id);
    }
    return 'url(#' + id + ')';
  }
  function gradBall(D, color) {
    D._g = D._g || new Map();
    const k = 'c' + color;
    let id = D._g.get(k);
    if (!id) {
      id = D.uid + 'g' + D._g.size;
      const g = defs(D).append('radialGradient').attr('id', id).attr('cx', 0.38).attr('cy', 0.32).attr('r', 0.78);
      g.append('stop').attr('offset', 0).attr('stop-color', pal.shade(color, 0.28));
      g.append('stop').attr('offset', 0.7).attr('stop-color', color);
      g.append('stop').attr('offset', 1).attr('stop-color', pal.shade(color, -0.22));
      D._g.set(k, id);
    }
    return 'url(#' + id + ')';
  }
  // a label that fits: try the sizes, then cut with '…' at the smallest. -> { text, size } (text '' = no room)
  function fitText(s, px, sizes, bold) {
    s = String(s);
    for (let i = 0; i < sizes.length; i++) if (H.textW(s, sizes[i], bold) <= px) return { text: s, size: sizes[i] };
    const z = sizes[sizes.length - 1];
    if (px < z * 1.6) return { text: '', size: z };
    let lo = 0, hi = s.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (H.textW(s.slice(0, mid) + '…', z, bold) <= px) lo = mid; else hi = mid - 1; }
    return { text: lo ? s.slice(0, lo) + '…' : '', size: z };
  }
  function colorOf(D, nd) { return nd.t === 'na' ? null : HI.pieceColor(nd, D.o.hue); }
  function fillOf(D, nd, how, a, b) {
    if (nd.t === 'na') return naFill(D);
    const c = colorOf(D, nd);
    if (!D.o.gradient || nd.sliver) return c;
    if (how === 'ring') return gradRing(D, c, a, b);
    if (how === 'ball') return gradBall(D, c);
    return gradBox(D, c);
  }
  function textColor(D, nd) { return nd.t === 'na' ? naText(D) : pal.textOn(colorOf(D, nd)); }
  function unitWord(t) { return t.unit === 'claim sides' ? 'counts' : t.unit; }
  // the biggest ring-1 piece's colour tints the middle (FolderSizes)
  function hubColor(D) {
    const t = D.t, N = t.nodes;
    let best = null;
    N[0].kids.forEach(function (c) { const nd = N[c]; if (nd.t === 'node' && (!best || nd.value > best.value)) best = nd; });
    return best ? colorOf(D, best) : pal.color(0);
  }
  // pieces in the order a parent comes before its children (shape() already adds them that way)
  function layoutLinear(N, total0, total1) {
    N[0].a0 = total0; N[0].a1 = total1;
    for (let n = 0; n < N.length; n++) {
      const nd = N[n];
      let a = nd.a0;
      const span = nd.a1 - nd.a0;
      nd.kids.forEach(function (c) {
        const k = N[c];
        k.a0 = a;
        a += nd.value ? span * k.value / nd.value : 0;
        k.a1 = a;
      });
    }
  }
  // the sum of the kids' spans = the parent's span, on every piece that has full rings below it (self test)
  function spanCheck(N) {
    let err = 0;
    N.forEach(function (nd) {
      const ks = nd.kids.filter(function (c) { return !N[c].sliver; });
      if (!ks.length || ks.length !== nd.kids.length) return;
      let s = 0, v = 0;
      ks.forEach(function (c) { s += N[c].a1 - N[c].a0; v += N[c].value; });
      const span = nd.a1 - nd.a0;
      err = Math.max(err, Math.abs(s - span) / Math.max(1e-9, Math.abs(span)), Math.abs(v - nd.value) / Math.max(1e-9, nd.value));
    });
    return err;
  }
  function familyOf(N, n) { let x = n; while (x > 0 && N[x].d > 1) x = N[x].p; return x; }
  // a d3 hierarchy of the full levels only (Treemap, Circle packing)
  function hierarchy(t) {
    const N = t.nodes;
    const kidsOf = function (n) { const ks = N[n].kids.filter(function (c) { return !N[c].sliver; }); return ks.length ? ks : null; };
    return d3.hierarchy(0, kidsOf).sum(function (n) { return kidsOf(n) ? 0 : N[n].value; });
  }
  const TREE_TOGGLES = { doughnut: false, explode: false, highlight: true, zoom: true, gradient: true, rounded: true, hue: false, detail: false };

  // ---------------------------------------------------------------- 1. Sunburst
  MSU.charts.register({
    id: 'sunburst', name: 'Sunburst', group: 'Hierarchy', kind: 'tree',
    what: 'Rings out from the middle: each ring splits the piece inside it (FolderSizes\' sunburst). Click = zoom in.',
    icon: '<circle cx="12" cy="12" r="3.2"/><path d="M12 5.5a6.5 6.5 0 1 1-6.5 6.5"/><path d="M12 2a10 10 0 1 1-10 10"/>',
    defaults: { what: 'y', size: 'samples', depth: 4 },
    toggles: TREE_TOGGLES,
    draw: function (D) {
      const t = D.t, o = D.o, N = t.nodes;
      const depth = t.depth, extra = t.slivers;
      const ex = o.explode ? Math.max(5, Math.min(D.w, D.h) * 0.013) : 0;
      const R = Math.max(60, Math.min(D.w, D.h) / 2 - 6 - ex);
      const sliverW = extra ? Math.max(2.5, R * 0.026) : 0;
      const hubR = Math.max(30, R * 0.21);
      const ringW = Math.max(6, (R - hubR - extra * sliverW) / depth);
      const rIn = function (d) { return d <= depth ? hubR + (d - 1) * ringW : hubR + depth * ringW + (d - depth - 1) * sliverW; };
      const rOut = function (d) { return d <= depth ? rIn(d) + ringW : rIn(d) + sliverW; };
      layoutLinear(N, 0, TAU);
      const cx = D.w / 2, cy = D.h / 2;
      const root = D.g.append('g').attr('transform', 'translate(' + cx + ',' + cy + ')');
      const arc = d3.arc();
      const corner = o.rounded ? Math.min(6, ringW * 0.2) : 0;
      const minPx = o.detail ? 0.25 : 0.6;
      const fam = new Map();
      const famG = function (f) {
        let g = fam.get(f);
        if (!g) {
          const nd = N[f], mid = (nd.a0 + nd.a1) / 2;
          const span = nd.a1 - nd.a0;
          const e = ex && span < TAU - 0.01 ? ex : 0;
          g = root.append('g').attr('class', 'sb-fam').attr('transform', 'translate(' + (Math.sin(mid) * e).toFixed(2) + ',' + (-Math.cos(mid) * e).toFixed(2) + ')');
          fam.set(f, g);
        }
        return g;
      };
      let drawn = 0, skipped = 0;
      const labels = [];
      for (let n = 1; n < N.length; n++) {
        const nd = N[n];
        const r0 = rIn(nd.d), r1 = rOut(nd.d);
        if ((nd.a1 - nd.a0) * r1 < minPx) { skipped++; continue; }
        const f = familyOf(N, n);
        const g = famG(f);
        const p = g.append('path').attr('d', arc.cornerRadius(nd.sliver ? 0 : corner)({ innerRadius: r0, outerRadius: r1, startAngle: nd.a0, endAngle: nd.a1 }))
          .attr('fill', fillOf(D, nd, 'ring', r0, r1)).attr('stroke', D.C.bg).attr('stroke-width', nd.sliver || (nd.a1 - nd.a0) * r1 < 4 ? 0.4 : 1.2)
          .attr('data-n', n).style('cursor', 'pointer');
        if (nd.t === 'other') p.attr('fill-opacity', 0.85);
        drawn++;
        if (o.labels && !nd.sliver && nd.d <= depth) labels.push({ n: n, g: g, r0: r0, r1: r1 });
      }
      // labels: big name + size, shrink then cut to '…'; turned along the radius when the piece is thin
      labels.forEach(function (L) {
        const nd = N[L.n];
        const mid = (nd.a0 + nd.a1) / 2, rm = (L.r0 + L.r1) / 2, rw = L.r1 - L.r0;
        const span = nd.a1 - nd.a0;
        const along = Math.min(span * rm, span >= Math.PI ? 2 * rm : 2 * rm * Math.sin(span / 2));
        const s = Math.abs(Math.sin(mid)), c = Math.abs(Math.cos(mid));
        const availW = (c * along + s * rw) * 0.86, availH = (s * along + c * rw) * 0.9;
        const x = Math.sin(mid) * rm, y = -Math.cos(mid) * rm;
        const tc = textColor(D, nd);
        const big = nd.d === 1 ? [13, 12, 10.5, 9.5] : [12, 10.5, 9.5];
        const line2 = nf(nd.value) + (nd.d === 1 ? ' · ' + HI.pct(nd.value, t.total) : '');
        if (availH >= 30 && availW >= 34) {
          const a = fitText(nd.label, availW, big, true);
          if (!a.text) return;
          const b = fitText(line2, availW, [10.5, 9.5], false);
          L.g.append('text').attr('x', x).attr('y', y - 2).attr('text-anchor', 'middle').attr('font-size', a.size).attr('font-weight', 700).attr('fill', tc).attr('pointer-events', 'none').text(a.text);
          if (b.text) L.g.append('text').attr('x', x).attr('y', y + b.size + 1).attr('text-anchor', 'middle').attr('font-size', b.size).attr('fill', tc).attr('fill-opacity', 0.85).attr('pointer-events', 'none').text(b.text);
          return;
        }
        if (availH >= 14 && availW >= 30) {
          const a = fitText(nd.label, availW, big, true);
          if (a.text) L.g.append('text').attr('x', x).attr('y', y + a.size * 0.36).attr('text-anchor', 'middle').attr('font-size', a.size).attr('font-weight', 700).attr('fill', tc).attr('pointer-events', 'none').text(a.text);
          return;
        }
        if (rw >= 30 && span * rm >= 12) {
          const a = fitText(nd.label, rw - 8, [11, 10, 9], true);
          if (!a.text) return;
          let deg = mid * 180 / Math.PI - 90;
          if (mid > Math.PI) deg += 180;
          L.g.append('text').attr('transform', 'translate(' + x.toFixed(1) + ',' + y.toFixed(1) + ') rotate(' + deg.toFixed(1) + ')').attr('text-anchor', 'middle').attr('dy', a.size * 0.35)
            .attr('font-size', a.size).attr('font-weight', 700).attr('fill', tc).attr('pointer-events', 'none').text(a.text);
        }
      });
      // v11: 'You' (My DNA) - a pin on the deepest drawn piece that holds your branch (Y / mtDNA tree only)
      const you = youPiece(D, N, function (nd) { return (nd.a1 - nd.a0) * rOut(nd.d) >= minPx && nd.d <= depth + extra; });
      if (you) {
        const nd = N[you.n];
        const mid = (nd.a0 + nd.a1) / 2, rm = (rIn(nd.d) + rOut(nd.d)) / 2;
        youPin(D, famG(familyOf(N, you.n)), Math.sin(mid) * rm, -Math.cos(mid) * rm, you.label);
      }
      // the middle (hub): totals from the scope; click = back out
      const hc = hubColor(D);
      const hub = root.append('g').attr('class', 'sb-hub');
      const circ = hub.append('circle').attr('r', hubR - 2).attr('data-hub', '1').style('cursor', D.zoomed ? 'pointer' : 'default');
      let htc = D.C.text;
      if (o.doughnut) circ.attr('fill', D.C.bg).attr('fill-opacity', 0.01).attr('stroke', D.C.line).attr('stroke-width', 1);
      else {
        const id = D.uid + 'hub';
        const gr = defs(D).append('radialGradient').attr('id', id).attr('cx', 0.5).attr('cy', 0.32).attr('r', 0.75);
        gr.append('stop').attr('offset', 0).attr('stop-color', pal.shade(hc, o.gradient ? 0.35 : 0));
        gr.append('stop').attr('offset', 0.65).attr('stop-color', hc);
        gr.append('stop').attr('offset', 1).attr('stop-color', pal.shade(hc, o.gradient ? -0.35 : 0));
        circ.attr('fill', 'url(#' + id + ')').attr('stroke', pal.rgba('#FFFFFF', 0.35)).attr('stroke-width', 2);
        htc = pal.textOn(hc);
      }
      const hb = t.hub || { title: '', value: '', sub: '' };
      const fs = MSU.clamp(hubR * 0.2, 11, 19);
      const tl = fitText(hb.title, hubR * 1.6, [fs, fs * 0.85, 10], true);
      const vl = fitText(hb.value, hubR * 1.7, [fs * 0.78, 10], false);
      const sl = fitText(hb.sub, hubR * 1.6, [fs * 0.66, 9.5], false);
      hub.append('text').attr('y', -fs * 0.35).attr('text-anchor', 'middle').attr('font-size', tl.size).attr('font-weight', 700).attr('fill', htc).attr('pointer-events', 'none').text(tl.text);
      hub.append('text').attr('y', fs * 0.72).attr('text-anchor', 'middle').attr('font-size', vl.size).attr('fill', htc).attr('pointer-events', 'none').text(vl.text);
      hub.append('text').attr('y', fs * 1.6).attr('text-anchor', 'middle').attr('font-size', sl.size).attr('fill', htc).attr('fill-opacity', 0.85).attr('pointer-events', 'none').text(sl.text);
      if (D.zoomed && hubR > 44) hub.append('text').attr('y', fs * 2.5).attr('text-anchor', 'middle').attr('font-size', 9.5).attr('fill', htc).attr('fill-opacity', 0.7).attr('pointer-events', 'none').text('▲ back');
      let total = 0;
      N[0].kids.forEach(function (c) { total += N[c].value; });
      return { total: total, check: { spanErr: spanCheck(N), drawn: drawn, skipped: skipped, rings: depth, slivers: extra, you: you ? you.label : '' } };
    },
  });

  // ---------------------------------------------------------------- v11: 'You' (My DNA) on the tree charts
  // the deepest drawn piece of the Y / mtDNA tree that holds the user's branch -> { n, label } or null
  function youPiece(D, N, drawnFn) {
    const what = D.t && D.t.what;
    if (!MSU.mydna || (what !== 'y' && what !== 'mt')) return null;
    const u = MSU.mydna.you(what), m = u ? MSU.trees.model(what) : null;
    if (!u || !m) return null;
    const topU = u.v === 0 ? -1 : m.top[u.v];
    let best = -1;
    for (let n = 1; n < N.length; n++) {
      const nd = N[n], raw = nd.raw;
      if (nd.t !== 'node' || !raw || !drawnFn(nd)) continue;
      let has = false;
      if (raw.t === 'g') has = raw.s === topU;
      else if (raw.t === 'n') { const lo = raw.chain[0]; has = raw.top === topU && u.v >= lo && u.v < lo + m.size[lo]; }
      if (has && (best < 0 || nd.d > N[best].d)) best = n;
    }
    if (best < 0) return null;
    const raw = N[best].raw;
    const exact = raw.t === 'n' && raw.chain.indexOf(u.v) >= 0;
    return { n: best, label: exact ? 'You' : 'You (in ' + N[best].label + ')', id: u.id };
  }
  function youPin(D, g, x, y, label) {
    const acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#D4A017';
    const pg = g.append('g').attr('class', 'you-pin').attr('pointer-events', 'none');
    pg.append('circle').attr('cx', x).attr('cy', y).attr('r', 7.5).attr('fill', D.C.bg).attr('fill-opacity', 0.9).attr('stroke', acc).attr('stroke-width', 2.6);
    pg.append('circle').attr('cx', x).attr('cy', y).attr('r', 3).attr('fill', acc);
    pg.append('text').attr('x', x + 11).attr('y', y - 9).attr('font-size', 11.5).attr('font-weight', 700).attr('fill', D.C.text)
      .attr('stroke', D.C.bg).attr('stroke-width', 3).attr('paint-order', 'stroke').text(label);
  }
  MSU.on('mydna', function () { if (MSU.charts.isActive()) MSU.charts.redraw(); });

  // ---------------------------------------------------------------- 2. Treemap (FolderSizes' Folder Map)
  MSU.charts.register({
    id: 'treemap', name: 'Treemap', group: 'Hierarchy', kind: 'tree', slivers: false,
    what: 'Boxes inside boxes, the area = the size (FolderSizes\' Folder Map). Click = go in, the path above = back.',
    icon: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M12 4v16M12 12h9M3 14h9"/>',
    defaults: { what: 'y', size: 'samples', depth: 3 },
    toggles: { highlight: true, zoom: true, gradient: true, rounded: false, hue: false, detail: false },
    draw: function (D) {
      const t = D.t, o = D.o, N = t.nodes;
      const HEAD = 17;
      const W = D.w - 8, Hh = D.h - 8;
      const h = hierarchy(t);
      d3.treemap().size([W, Hh]).tile(d3.treemapSquarify.ratio(1.15)).round(false)
        .paddingOuter(function (n) { return n.depth === 0 ? 0 : 2; })
        .paddingTop(function (n) { return n.depth === 0 ? HEAD : ((n.x1 - n.x0) > 46 && (n.y1 - n.y0) > 40 ? HEAD : 2); })
        .paddingInner(function (n) { return n.depth === 0 ? 3 : 2; })(h);
      const g = D.g.append('g').attr('transform', 'translate(4,4)');
      // the top line: the middle's name left, totals right (click = back out)
      const hb = t.hub || { title: '', value: '', sub: '' };
      const hc = hubColor(D);
      g.append('rect').attr('x', 0).attr('y', 0).attr('width', W).attr('height', HEAD - 2).attr('rx', 3).attr('fill', pal.rgba(hc, 0.22)).attr('data-hub', '1').style('cursor', D.zoomed ? 'pointer' : 'default');
      const right = hb.value + (hb.sub ? ' · ' + hb.sub : '');
      const rw = H.textW(right, 11);
      g.append('text').attr('x', W - 6).attr('y', 11.5).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', D.C.muted).attr('pointer-events', 'none').text(right);
      const tl = fitText((D.zoomed ? '▲ ' : '') + hb.title, Math.max(0, W - rw - 22), [11.5, 10.5], true);
      g.append('text').attr('x', 6).attr('y', 11.5).attr('font-size', tl.size).attr('font-weight', 700).attr('fill', D.C.text).attr('pointer-events', 'none').text(tl.text);
      let drawn = 0, skipped = 0;
      h.descendants().forEach(function (node) {
        if (node.depth === 0) return;
        const nd = N[node.data];
        const w = node.x1 - node.x0, hh = node.y1 - node.y0;
        if (w < 0.6 || hh < 0.6) { skipped++; return; }
        const col = colorOf(D, nd);
        const r = g.append('rect').attr('x', node.x0).attr('y', node.y0).attr('width', w).attr('height', hh)
          .attr('fill', fillOf(D, nd, 'box')).attr('stroke', col ? pal.shade(col, -0.38) : D.C.line).attr('stroke-width', 0.6)
          .attr('data-n', node.data).style('cursor', 'pointer');
        if (o.rounded) r.attr('rx', Math.min(4, w / 4, hh / 4));
        drawn++;
        if (!o.labels) return;
        const tc = textColor(D, nd);
        if (node.children) {
          if (w > 46 && hh > 40) {
            const val = nf(nd.value);
            const vw = H.textW(val, 10.5);
            const showVal = w > vw + 60;
            const a = fitText(nd.label, w - 10 - (showVal ? vw + 10 : 0), [11.5, 10.5, 9.5], true);
            if (a.text) g.append('text').attr('x', node.x0 + 5).attr('y', node.y0 + 12.5).attr('font-size', a.size).attr('font-weight', 700).attr('fill', tc).attr('pointer-events', 'none').text(a.text);
            if (showVal) g.append('text').attr('x', node.x1 - 5).attr('y', node.y0 + 12.5).attr('text-anchor', 'end').attr('font-size', 10.5).attr('fill', tc).attr('fill-opacity', 0.85).attr('pointer-events', 'none').text(val);
          }
          return;
        }
        if (w > 70 && hh > 52) {
          const fs = MSU.clamp(Math.min(w / 8, hh / 4.2), 11, 22);
          const a = fitText(nd.label, w - 12, [fs, fs * 0.85, 11, 10], true);
          if (!a.text) return;
          const cx = (node.x0 + node.x1) / 2, cy = (node.y0 + node.y1) / 2;
          g.append('text').attr('x', cx).attr('y', cy - fs * 0.25).attr('text-anchor', 'middle').attr('font-size', a.size).attr('font-weight', 700).attr('fill', tc).attr('pointer-events', 'none').text(a.text);
          g.append('text').attr('x', cx).attr('y', cy + fs * 0.85).attr('text-anchor', 'middle').attr('font-size', fs * 0.78).attr('fill', tc).attr('fill-opacity', 0.9).attr('pointer-events', 'none').text(nf(nd.value));
          if (hh > 92) g.append('text').attr('x', cx).attr('y', cy + fs * 1.75).attr('text-anchor', 'middle').attr('font-size', fs * 0.62).attr('fill', tc).attr('fill-opacity', 0.8).attr('pointer-events', 'none').text(HI.pct(nd.value, t.total) + ' of the whole');
        } else if (w > 30 && hh > 15) {
          const a = fitText(nd.label, w - 8, [10.5, 9.5], true);
          if (a.text) g.append('text').attr('x', node.x0 + 4).attr('y', node.y0 + 11.5).attr('font-size', a.size).attr('font-weight', 700).attr('fill', tc).attr('pointer-events', 'none').text(a.text);
        }
      });
      // areas: the top boxes share the space the way their values share the total
      const kids = h.children || [];
      let SA = 0, SV = 0;
      kids.forEach(function (k) { SA += (k.x1 - k.x0) * (k.y1 - k.y0); SV += k.value; });
      let err = 0;
      kids.forEach(function (k) { err += Math.abs((k.x1 - k.x0) * (k.y1 - k.y0) / (SA || 1) - k.value / (SV || 1)); });
      let leafSum = 0;
      h.leaves().forEach(function (l) { leafSum += l.value; });
      return { total: h.value, check: { areaErr: err / 2, leafSum: leafSum, boxes: h.leaves().length, drawn: drawn, skipped: skipped } };
    },
  });

  // ---------------------------------------------------------------- 3. Icicle (the sunburst unrolled into rows)
  MSU.charts.register({
    id: 'icicle', name: 'Icicle', group: 'Hierarchy', kind: 'tree',
    what: 'The sunburst unrolled: one row per level, the width = the size. Click = zoom in, the top bar = back.',
    icon: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M3 10h9v4H3zM14 10h7v4h-7zM3 16h5v4H3zM10 16h2v4h-2zM14 16h4v4h-4z"/>',
    defaults: { what: 'y', size: 'samples', depth: 4 },
    toggles: { highlight: true, zoom: true, gradient: true, rounded: false, hue: false, detail: false },
    draw: function (D) {
      const t = D.t, o = D.o, N = t.nodes;
      const depth = t.depth, extra = t.slivers;
      const TOP = 26, sliverH = extra ? 6 : 0;
      const W = D.w - 12;
      const rowH = Math.max(10, (D.h - TOP - 10 - extra * sliverH) / depth);
      const yOf = function (d) { return d <= depth ? TOP + (d - 1) * rowH : TOP + depth * rowH + (d - depth - 1) * sliverH; };
      const hOf = function (d) { return d <= depth ? rowH : sliverH; };
      layoutLinear(N, 0, W);
      const g = D.g.append('g').attr('transform', 'translate(6,4)');
      const hb = t.hub || { title: '', value: '', sub: '' };
      const hc = hubColor(D);
      const top = g.append('rect').attr('x', 0).attr('y', 0).attr('width', W).attr('height', TOP - 3).attr('rx', o.rounded ? 4 : 1).attr('data-hub', '1').style('cursor', D.zoomed ? 'pointer' : 'default');
      top.attr('fill', o.gradient ? gradBox(D, hc) : hc);
      const htc = pal.textOn(hc);
      const ht = fitText((D.zoomed ? '▲ ' : '') + hb.title + '  ·  ' + hb.value + (hb.sub ? '  ·  ' + hb.sub : ''), W - 12, [12, 11, 10], true);
      g.append('text').attr('x', W / 2).attr('y', 15.5).attr('text-anchor', 'middle').attr('font-size', ht.size).attr('font-weight', 700).attr('fill', htc).attr('pointer-events', 'none').text(ht.text);
      let drawn = 0, skipped = 0;
      for (let n = 1; n < N.length; n++) {
        const nd = N[n];
        const w = nd.a1 - nd.a0;
        if (w < (o.detail ? 0.25 : 0.6)) { skipped++; continue; }
        const y = yOf(nd.d), hh = hOf(nd.d) - (nd.sliver ? 1 : 2);
        const r = g.append('rect').attr('x', nd.a0).attr('y', y).attr('width', Math.max(0.3, w - (w > 3 ? 1 : 0))).attr('height', Math.max(1, hh))
          .attr('fill', fillOf(D, nd, 'box')).attr('data-n', n).style('cursor', 'pointer');
        if (o.rounded && !nd.sliver) r.attr('rx', Math.min(4, w / 4, hh / 4));
        drawn++;
        if (!o.labels || nd.sliver) continue;
        const tc = textColor(D, nd);
        if (w > 36 && hh > 16) {
          const a = fitText(nd.label, w - 8, [11.5, 10.5, 9.5], true);
          if (!a.text) continue;
          g.append('text').attr('x', nd.a0 + 4).attr('y', y + 13).attr('font-size', a.size).attr('font-weight', 700).attr('fill', tc).attr('pointer-events', 'none').text(a.text);
          if (hh > 32) { const b = fitText(nf(nd.value) + ' · ' + HI.pct(nd.value, t.total), w - 8, [10, 9], false); if (b.text) g.append('text').attr('x', nd.a0 + 4).attr('y', y + 26).attr('font-size', b.size).attr('fill', tc).attr('fill-opacity', 0.85).attr('pointer-events', 'none').text(b.text); }
        } else if (hh > 44 && w >= 13) {
          const a = fitText(nd.label, hh - 8, [10.5, 9.5], true);
          if (a.text) g.append('text').attr('transform', 'translate(' + (nd.a0 + w / 2 + 3.5).toFixed(1) + ',' + (y + hh - 4).toFixed(1) + ') rotate(-90)').attr('font-size', a.size).attr('font-weight', 700).attr('fill', tc).attr('pointer-events', 'none').text(a.text);
        }
      }
      let total = 0;
      N[0].kids.forEach(function (c) { total += N[c].value; });
      return { total: total, check: { spanErr: spanCheck(N), drawn: drawn, skipped: skipped } };
    },
  });

  // ---------------------------------------------------------------- 4. Circle packing
  MSU.charts.register({
    id: 'pack', name: 'Circle packing', group: 'Hierarchy', kind: 'tree', slivers: false,
    what: 'Circles inside circles, the area = the size. Click = zoom in, the outer circle = back.',
    icon: '<circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="3.5"/><circle cx="15.5" cy="13" r="2.5"/><circle cx="11" cy="16.5" r="1.6"/>',
    defaults: { what: 'y', size: 'samples', depth: 3 },
    toggles: { highlight: true, zoom: true, gradient: true, hue: false, detail: false },
    draw: function (D) {
      const t = D.t, o = D.o, N = t.nodes;
      const S = Math.min(D.w, D.h) - 12;
      const h = hierarchy(t);
      d3.pack().size([S, S]).padding(function (n) { return n.depth === 0 ? 6 : 2.5; })(h);
      const g = D.g.append('g').attr('transform', 'translate(' + ((D.w - S) / 2) + ',6)');
      let drawn = 0, skipped = 0;
      const nodes = h.descendants();
      nodes.forEach(function (node) {
        if (node.depth === 0) {
          g.append('circle').attr('cx', node.x).attr('cy', node.y).attr('r', node.r).attr('fill', D.C.dark ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.025)').attr('stroke', D.C.line)
            .attr('data-hub', '1').style('cursor', D.zoomed ? 'pointer' : 'default');
          return;
        }
        if (node.r < (o.detail ? 0.4 : 0.9)) { skipped++; return; }
        const nd = N[node.data];
        const col = colorOf(D, nd);
        const c = g.append('circle').attr('cx', node.x).attr('cy', node.y).attr('r', node.r).attr('data-n', node.data).style('cursor', 'pointer');
        if (node.children) c.attr('fill', col).attr('fill-opacity', 0.2 + 0.06 * Math.min(4, node.depth)).attr('stroke', col).attr('stroke-width', 1.2);
        else c.attr('fill', nd.t === 'na' ? naFill(D) : o.gradient ? gradBall(D, col) : col).attr('stroke', col ? pal.shade(col, -0.35) : D.C.line).attr('stroke-width', 0.6);
        drawn++;
      });
      if (o.labels) {
        nodes.forEach(function (node) {
          if (node.depth === 0) return;
          const nd = N[node.data];
          if (!node.children && node.r > 15) {
            const tc = textColor(D, nd);
            const a = fitText(nd.label, node.r * 1.75, [12, 10.5, 9.5], true);
            if (!a.text) return;
            g.append('text').attr('x', node.x).attr('y', node.y + (node.r > 30 ? -2 : a.size * 0.35)).attr('text-anchor', 'middle').attr('font-size', a.size).attr('font-weight', 700).attr('fill', tc).attr('pointer-events', 'none').text(a.text);
            if (node.r > 30) g.append('text').attr('x', node.x).attr('y', node.y + 12).attr('text-anchor', 'middle').attr('font-size', 10).attr('fill', tc).attr('fill-opacity', 0.85).attr('pointer-events', 'none').text(nf(nd.value));
          } else if (node.children && node.r > 48) {
            const a = fitText(nd.label, node.r * 1.3, [12, 10.5], true);
            if (a.text) g.append('text').attr('x', node.x).attr('y', node.y - node.r + 14).attr('text-anchor', 'middle').attr('font-size', a.size).attr('font-weight', 700).attr('fill', D.C.text)
              .attr('stroke', D.C.bg).attr('stroke-width', 3).attr('paint-order', 'stroke').attr('pointer-events', 'none').text(a.text);
          }
        });
        const hb = t.hub || { title: '', value: '' };
        g.append('text').attr('x', 4).attr('y', 14).attr('font-size', 12).attr('font-weight', 700).attr('fill', D.C.text).attr('pointer-events', 'none').text((D.zoomed ? '▲ ' : '') + hb.title);
        g.append('text').attr('x', 4).attr('y', 29).attr('font-size', 11).attr('fill', D.C.muted).attr('pointer-events', 'none').text(hb.value + (hb.sub ? ' · ' + hb.sub : ''));
      }
      return { total: h.value, check: { drawn: drawn, skipped: skipped, circles: nodes.length - 1 } };
    },
  });

  // ---------------------------------------------------------------- 5. Donut (a table: one slice per group)
  MSU.charts.register({
    id: 'donut', name: 'Donut', group: 'Composition', series: 'no', log: false,
    what: 'One slice per group - the share of the whole. Turn Doughnut off for a full pie.',
    icon: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/><path d="M12 3.5V8.5M18.5 16.5l-3.5-2.4"/>',
    defaults: { measure: 'samples', dim: 'region', topN: 8 },
    toggles: { doughnut: true, explode: false, gradient: true, rounded: false },
    draw: function (D) {
      const t = D.t, o = D.o;
      const tot = t.cats.map(function (_, ci) { return Math.max(0, H.rowTotal(t, ci)); });
      const sum = d3.sum(tot);
      const room = o.labels ? 48 : 10;
      const ex = o.explode ? 8 : 0;
      const R = Math.max(40, Math.min(D.w / 2 - room - 60, D.h / 2 - room / 2) - ex);
      const r0 = o.doughnut ? R * 0.56 : 0;
      const cx = D.w / 2, cy = D.h / 2;
      const g = D.g.append('g').attr('transform', 'translate(' + cx + ',' + cy + ')');
      const pie = d3.pie().sort(null).value(function (ci) { return tot[ci]; }).padAngle(o.rounded ? 0.006 : 0)(t.cats.map(function (_, ci) { return ci; }));
      const arc = d3.arc().innerRadius(r0).outerRadius(R).cornerRadius(o.rounded ? Math.min(6, (R - r0) * 0.12) : 0);
      const lab = [];
      pie.forEach(function (p) {
        const ci = p.data, c = t.cats[ci].color;
        const mid = (p.startAngle + p.endAngle) / 2;
        const e = ex && pie.length > 1 ? ex : 0;
        const gg = g.append('g').attr('transform', 'translate(' + (Math.sin(mid) * e).toFixed(2) + ',' + (-Math.cos(mid) * e).toFixed(2) + ')');
        let fill = c;
        if (o.gradient) {
          D._g = D._g || new Map();
          let id = D._g.get('d' + c);
          if (!id) {
            id = D.uid + 'g' + D._g.size;
            const gr = defs(D).append('radialGradient').attr('id', id).attr('gradientUnits', 'userSpaceOnUse').attr('cx', 0).attr('cy', 0).attr('r', R);
            gr.append('stop').attr('offset', r0 / R).attr('stop-color', pal.shade(c, 0.18));
            gr.append('stop').attr('offset', 1).attr('stop-color', pal.shade(c, -0.12));
            D._g.set('d' + c, id);
          }
          fill = 'url(#' + id + ')';
        }
        H.mark(gg.append('path').attr('d', arc(p)).attr('fill', fill).attr('stroke', D.C.bg).attr('stroke-width', o.rounded ? 0 : 1.5), ci, 0);
        if (!o.labels || !sum) return;
        const frac = tot[ci] / sum;
        const rm = (r0 + R) / 2 || R * 0.6;
        const span = p.endAngle - p.startAngle;
        const pctTxt = HI.pct(tot[ci], sum);
        if (span * rm > 46 && (R - r0) > 26 && frac >= 0.05) {
          gg.append('text').attr('x', Math.sin(mid) * rm).attr('y', -Math.cos(mid) * rm + 4).attr('text-anchor', 'middle').attr('font-size', 11.5).attr('font-weight', 700)
            .attr('fill', pal.textOn(c)).attr('pointer-events', 'none').text(pctTxt);
        }
        if (frac >= 0.012) lab.push({ ci: ci, mid: mid, e: e, text: H.fit(t.cats[ci].label, 150, 11.5) + (span * rm > 46 && frac >= 0.05 ? '' : '  ' + pctTxt) });
      });
      // outside labels with short lines, pushed apart on each side
      ['r', 'l'].forEach(function (side) {
        const L = lab.filter(function (x) { return (Math.sin(x.mid) >= 0) === (side === 'r'); }).map(function (x) { return Object.assign(x, { y: -Math.cos(x.mid) * (R + 18) }); });
        L.sort(function (a, b) { return a.y - b.y; });
        for (let i = 1; i < L.length; i++) if (L[i].y < L[i - 1].y + 14) L[i].y = L[i - 1].y + 14;
        const lim = D.h / 2 - 8;
        if (L.length && L[L.length - 1].y > lim) { const sh = L[L.length - 1].y - lim; L.forEach(function (x) { x.y -= sh; }); }
        L.forEach(function (x) {
          const sx = Math.sin(x.mid) * (R + x.e + 2), sy = -Math.cos(x.mid) * (R + x.e + 2);
          const ex2 = (side === 'r' ? 1 : -1) * (R + 22);
          g.append('path').attr('d', 'M' + sx.toFixed(1) + ',' + sy.toFixed(1) + 'L' + (ex2 * 0.92).toFixed(1) + ',' + x.y.toFixed(1) + 'L' + ex2.toFixed(1) + ',' + x.y.toFixed(1))
            .attr('fill', 'none').attr('stroke', D.C.muted).attr('stroke-width', 0.8);
          H.mark(g.append('text').attr('x', ex2 + (side === 'r' ? 4 : -4)).attr('y', x.y + 4).attr('text-anchor', side === 'r' ? 'start' : 'end').attr('font-size', 11.5).attr('fill', t.cats[x.ci].other ? D.C.muted : D.C.text).text(x.text), x.ci, 0);
        });
      });
      if (o.doughnut && r0 > 30) {
        g.append('text').attr('y', 2).attr('text-anchor', 'middle').attr('font-size', MSU.clamp(r0 * 0.3, 12, 22)).attr('font-weight', 700).attr('fill', D.C.text).text(D.fmt(sum));
        g.append('text').attr('y', MSU.clamp(r0 * 0.3, 12, 22) * 0.95 + 2).attr('text-anchor', 'middle').attr('font-size', 11).attr('fill', D.C.muted).text(H.fit(t.measureName || '', r0 * 1.6, 11));
      }
      return { total: sum };
    },
  });

  // ---------------------------------------------------------------- 6. Waffle (100 squares = 100%)
  MSU.charts.register({
    id: 'waffle', name: 'Waffle', group: 'Composition', series: 'no', log: false,
    what: '100 squares, one square = 1% of the whole - easy to count.',
    icon: '<path d="M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4z"/>',
    defaults: { measure: 'samples', dim: 'region', topN: 8 },
    toggles: { gradient: false, rounded: true },
    draw: function (D) {
      const t = D.t, o = D.o;
      const tot = t.cats.map(function (_, ci) { return Math.max(0, H.rowTotal(t, ci)); });
      const sum = d3.sum(tot);
      // largest remainder: whole squares that add up to exactly 100
      const raw = tot.map(function (v) { return sum ? v / sum * 100 : 0; });
      const sq = raw.map(Math.floor);
      let left = 100 - d3.sum(sq);
      raw.map(function (v, i) { return { i: i, r: v - Math.floor(v) }; }).sort(function (a, b) { return b.r - a.r; }).forEach(function (x) { if (left > 0 && sum) { sq[x.i]++; left--; } });
      const size = Math.max(60, Math.min(D.h - 16, D.w * 0.58));
      const cell = size / 10, gap = Math.max(1.5, cell * 0.09);
      const g = D.g.append('g').attr('transform', 'translate(14,8)');
      let k = 0;
      sq.forEach(function (n, ci) {
        const c = t.cats[ci].color;
        for (let j = 0; j < n; j++, k++) {
          const x = (k % 10) * cell, y = Math.floor(k / 10) * cell;
          const r = H.mark(g.append('rect').attr('x', x).attr('y', y).attr('width', cell - gap).attr('height', cell - gap).attr('fill', o.gradient ? gradBox(D, c) : c), ci, 0);
          if (o.rounded) r.attr('rx', Math.min(4, cell * 0.18));
        }
      });
      // the legend: every group, even the ones under 1%
      const lx = size + 30, lw = D.w - lx - 20;
      if (lw > 80) {
        const rowH = Math.min(24, Math.max(15, (D.h - 20) / Math.max(1, t.cats.length)));
        t.cats.forEach(function (c, ci) {
          const y = 8 + ci * rowH;
          if (y > D.h - 6) return;
          H.mark(g.append('rect').attr('x', lx).attr('y', y - 10).attr('width', 12).attr('height', 12).attr('rx', 2).attr('fill', c.color), ci, 0);
          const txt = c.label + '  ' + (sq[ci] ? sq[ci] + ' ▪' : '< 1 ▪') + '  ' + HI.pct(tot[ci], sum) + (o.labels ? '  (' + D.fmt(tot[ci]) + ')' : '');
          H.mark(g.append('text').attr('x', lx + 18).attr('y', y).attr('font-size', 12).attr('fill', c.other ? D.C.muted : D.C.text).text(H.fit(txt, lw - 20, 12)), ci, 0);
        });
      }
      return { total: sum, check: { squares: d3.sum(sq) } };
    },
  });

  // ---------------------------------------------------------------- 7. Sankey (flows through 2-3 stages)
  MSU.charts.register({
    id: 'sankey', name: 'Sankey', group: 'Flow + overlap', kind: 'flow',
    what: 'Bands from one stage to the next, the width = how many (e.g. region → Y haplogroup → mtDNA haplogroup).',
    icon: '<path d="M3 5h4c6 0 6 9 14 9M3 12h4c5 0 6-6 14-6M3 19h4c6 0 8-2 14-2"/>',
    defaults: { what: 'samples', topN: 8 },
    toggles: { highlight: true, rounded: true },
    draw: function (D) {
      const t = D.t, o = D.o;
      const cols = t.stages.length;
      const top = 24, bottom = 8;
      const byCol = d3.range(cols).map(function (j) { return t.nodes.filter(function (n) { return n.col === j; }).length; });
      const pad = MSU.clamp((D.h - top - bottom) / (d3.max(byCol) * 4 || 1), 3, 14);
      const sk = d3.sankey().nodeId(function (d) { return d.id; }).nodeWidth(14).nodePadding(pad).nodeAlign(d3.sankeyJustify)
        .extent([[10, top], [D.w - 10, D.h - bottom]]);
      if (sk.nodeSort) sk.nodeSort(function (a, b) { return (a.other ? 1 : 0) - (b.other ? 1 : 0) || b.value - a.value; });
      const graph = sk({ nodes: t.nodes.map(function (n) { return { id: n.id, col: n.col, label: n.label, color: n.color, other: n.other }; }),
        links: t.links.map(function (l, i) { return { source: l.source, target: l.target, value: l.value, i: i }; }) });
      const g = D.g.append('g');
      const N = t.nodes.length;
      // stage names over the columns
      d3.range(cols).forEach(function (j) {
        const ns = graph.nodes.filter(function (n) { return n.col === j; });
        if (!ns.length) return;
        const x = ns[0].x0;
        const anchor = j === 0 ? 'start' : j === cols - 1 ? 'end' : 'middle';
        g.append('text').attr('x', j === 0 ? x : j === cols - 1 ? ns[0].x1 : (ns[0].x0 + ns[0].x1) / 2).attr('y', 14).attr('text-anchor', anchor).attr('font-size', 12).attr('font-weight', 700)
          .attr('fill', D.C.muted).text(MSU.chartdata.DIMS[t.stages[j]].name);
      });
      const lg = g.append('g').attr('fill', 'none');
      graph.links.forEach(function (l) {
        lg.append('path').attr('d', d3.sankeyLinkHorizontal()(l)).attr('stroke', l.source.color).attr('stroke-opacity', 0.38).attr('stroke-width', Math.max(1, l.width))
          .attr('data-n', N + l.i).style('cursor', 'pointer');
      });
      graph.nodes.forEach(function (n) {
        const r = g.append('rect').attr('x', n.x0).attr('y', n.y0).attr('width', n.x1 - n.x0).attr('height', Math.max(1, n.y1 - n.y0)).attr('fill', n.color)
          .attr('data-n', n.id).style('cursor', 'pointer');
        if (o.rounded) r.attr('rx', 2.5);
        if (!o.labels || n.y1 - n.y0 < 8) return;
        const last = n.col === cols - 1;
        const gapW = cols > 1 ? (D.w - 40) / (cols - 1) - 30 : 200;
        const a = fitText(n.label + '  ' + nf(n.value), Math.max(30, gapW * 0.45), [11.5, 10.5], false);
        g.append('text').attr('x', last ? n.x0 - 6 : n.x1 + 6).attr('y', (n.y0 + n.y1) / 2 + 4).attr('text-anchor', last ? 'end' : 'start').attr('font-size', a.size)
          .attr('fill', n.other ? D.C.muted : D.C.text).attr('stroke', D.C.bg).attr('stroke-width', 3).attr('paint-order', 'stroke').attr('pointer-events', 'none').text(a.text);
      });
      // every box in the middle: what comes in = what goes out
      let flowErr = 0;
      graph.nodes.forEach(function (n) {
        if (n.col === 0 || n.col === cols - 1) return;
        const inV = d3.sum(n.targetLinks, function (l) { return l.value; }), outV = d3.sum(n.sourceLinks, function (l) { return l.value; });
        flowErr = Math.max(flowErr, Math.abs(inV - outV), Math.abs(inV - t.nodes[n.id].value));
      });
      const first = d3.sum(t.nodes.filter(function (n) { return n.col === 0; }), function (n) { return n.value; });
      return { total: first, check: { flowErr: flowErr, boxes: N, bands: t.links.length } };
    },
  });

  // ---------------------------------------------------------------- 8. Venn (up to 3 sets)
  MSU.charts.register({
    id: 'venn', name: 'Venn', group: 'Flow + overlap', kind: 'sets',
    what: 'Two or three sets and what they share (e.g. the meanings Japanese, Hebrew and Yoruba all have words for).',
    icon: '<circle cx="9" cy="10" r="5.5"/><circle cx="15" cy="10" r="5.5"/><circle cx="12" cy="15" r="5.5"/>',
    defaults: { what: 'meanings' },
    toggles: {},
    draw: function (D) {
      const t = D.t, o = D.o;
      const k = t.sets.length;
      const cx = D.w / 2, cy = D.h / 2 + (k === 3 ? -4 : 0);
      const r = Math.max(40, Math.min(D.w * 0.24, D.h * (k === 3 ? 0.3 : 0.36)));
      const C = k === 2 ? [[cx - r * 0.55, cy], [cx + r * 0.55, cy]] : [[cx - r * 0.55, cy - r * 0.34], [cx + r * 0.55, cy - r * 0.34], [cx, cy + r * 0.6]];
      const df = defs(D);
      C.forEach(function (c, j) {
        df.append('clipPath').attr('id', D.uid + 'in' + j).append('circle').attr('cx', c[0]).attr('cy', c[1]).attr('r', r);
        const circle = 'M' + (c[0] - r) + ',' + c[1] + 'a' + r + ',' + r + ' 0 1,0 ' + (2 * r) + ',0a' + r + ',' + r + ' 0 1,0 ' + (-2 * r) + ',0Z';
        df.append('clipPath').attr('id', D.uid + 'out' + j).append('path').attr('clip-rule', 'evenodd').attr('d', 'M-10000,-10000H10000V10000H-10000Z' + circle);
      });
      const g = D.g.append('g');
      t.regions.forEach(function (e) {
        const ins = [], outs = [];
        for (let j = 0; j < k; j++) (e.mask & (1 << j) ? ins : outs).push(j);
        let col = t.sets[ins[0]].color;
        ins.slice(1).forEach(function (j, i) { col = pal.mix(col, t.sets[j].color, 1 / (i + 2)); });
        let host = g;
        ins.slice(1).forEach(function (j) { host = host.append('g').attr('clip-path', 'url(#' + D.uid + 'in' + j + ')'); });
        outs.forEach(function (j) { host = host.append('g').attr('clip-path', 'url(#' + D.uid + 'out' + j + ')'); });
        const c = C[ins[0]];
        host.append('circle').attr('cx', c[0]).attr('cy', c[1]).attr('r', r).attr('fill', col).attr('fill-opacity', 0.3 + 0.14 * ins.length)
          .attr('data-n', e.n).style('cursor', 'pointer');
      });
      C.forEach(function (c, j) { g.append('circle').attr('cx', c[0]).attr('cy', c[1]).attr('r', r).attr('fill', 'none').attr('stroke', t.sets[j].color).attr('stroke-width', 2).attr('pointer-events', 'none'); });
      // where each part's number goes
      const at = function (mask) {
        const ins = [];
        for (let j = 0; j < k; j++) if (mask & (1 << j)) ins.push(j);
        if (k === 2) return ins.length === 2 ? [cx, cy] : ins[0] === 0 ? [C[0][0] - r * 0.45, cy] : [C[1][0] + r * 0.45, cy];
        const m = [d3.mean(ins, function (j) { return C[j][0]; }), d3.mean(ins, function (j) { return C[j][1]; })];
        if (ins.length === 3) return [cx, (C[0][1] + C[2][1] + C[1][1]) / 3 + 4];
        if (ins.length === 1) { const dx = C[ins[0]][0] - cx, dy = C[ins[0]][1] - (cy + 0.0); const L = Math.hypot(dx, dy) || 1; return [C[ins[0]][0] + dx / L * r * 0.42, C[ins[0]][1] + dy / L * r * 0.42]; }
        const out = [0, 1, 2].find(function (j) { return ins.indexOf(j) < 0; });
        const dx = m[0] - C[out][0], dy = m[1] - C[out][1]; const L = Math.hypot(dx, dy) || 1;
        return [m[0] + dx / L * r * 0.22, m[1] + dy / L * r * 0.22];
      };
      t.regions.forEach(function (e) {
        const p = at(e.mask);
        g.append('text').attr('x', p[0]).attr('y', p[1]).attr('text-anchor', 'middle').attr('font-size', 15).attr('font-weight', 700).attr('fill', D.C.text)
          .attr('stroke', D.C.bg).attr('stroke-width', 3).attr('paint-order', 'stroke').attr('pointer-events', 'none').text(nf(e.value));
        if (o.labels) g.append('text').attr('x', p[0]).attr('y', p[1] + 14).attr('text-anchor', 'middle').attr('font-size', 10.5).attr('fill', D.C.muted)
          .attr('stroke', D.C.bg).attr('stroke-width', 3).attr('paint-order', 'stroke').attr('pointer-events', 'none').text(HI.pct(e.value, t.total));
      });
      // the set names outside their circles
      t.sets.forEach(function (s, j) {
        const c = C[j];
        const below = k === 3 && j === 2;
        const x = k === 2 ? c[0] + (j === 0 ? -r * 0.35 : r * 0.35) : c[0] + (j === 0 ? -r * 0.55 : j === 1 ? r * 0.55 : 0);
        const y = below ? c[1] + r + 18 : c[1] - r - 10;
        g.append('text').attr('x', x).attr('y', y).attr('text-anchor', 'middle').attr('font-size', 13).attr('font-weight', 700).attr('fill', s.color === '#1A1A1A' ? D.C.text : s.color)
          .attr('stroke', D.C.bg).attr('stroke-width', 3).attr('paint-order', 'stroke').text(H.fit(s.label + ' (' + nf(s.size) + ')', r * 2.2, 13));
      });
      let total = 0;
      t.regions.forEach(function (e) { total += e.value; });
      return { total: total, check: { regions: t.regions.length } };
    },
  });
})();
