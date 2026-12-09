// MeeStory U - charts_connections.js: Chord diagram, Arc diagram, Network and Genes vs languages (MeeStory U v10).
//   The data side (kinds 'links' and 'genelang') is in connections.js.
// Each draw(D) returns { total, check } - total = the link total it drew (the self test compares it with the Table view),
// check = numbers for the self test (chord: how far each arc is from its row sum; network: a frame() hook for the benchmark).
// Marks carry data-n: node i = i, link j = nodes + j (Genes vs languages: region i = i).
(function () {
  'use strict';
  const MSU = window.MSU;
  const H = MSU.charts.H;
  const TAU = Math.PI * 2;
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }
  function wScale(t, lo, hi) {
    const max = t.links.reduce(function (m, l) { return Math.max(m, l.w); }, 1);
    return function (w) { return lo + (hi - lo) * Math.sqrt(w / max); };
  }
  function halo(sel, D) { return sel.attr('stroke', D.C.bg).attr('stroke-width', 3).attr('paint-order', 'stroke').attr('stroke-linejoin', 'round'); }

  // ---------------------------------------------------------------- 1. Chord diagram
  MSU.charts.register({
    id: 'chord', name: 'Chord diagram', group: 'Connections', kind: 'links', whats: ['claims', 'borrowed', 'matches', 'regions'],
    what: 'Bands between languages (your claims, borrowings, sound matches) or regions (shared haplogroups): a thicker band = more.',
    icon: '<circle cx="12" cy="12" r="8"/><path d="M6.5 7.5C10 11 14 11 17.5 7.5M6 15c4-2 8-2 12 1M9 19.5c1-5 5-9 10-8"/>',
    toggles: { highlight: true },
    draw: function (D) {
      const t = D.t, o = D.o, N = t.nodes.length;
      const M = t.nodes.map(function () { return new Array(N).fill(0); });
      const pairLink = new Map();
      t.links.forEach(function (l, j) { M[l.s][l.t] += l.w; M[l.t][l.s] += l.w; pairLink.set(Math.min(l.s, l.t) + '|' + Math.max(l.s, l.t), j); });
      const labelR = 92;
      const R = Math.max(40, Math.min(D.w, D.h) / 2 - labelR / 2 - 26);
      const r0 = R - 16;
      const cx = D.w / 2, cy = D.h / 2 + 6;
      const g = D.g.append('g').attr('transform', 'translate(' + cx + ',' + cy + ')');
      const chords = d3.chord().padAngle(N > 12 ? 0.02 : 0.05).sortSubgroups(d3.descending)(M);
      const arc = d3.arc().innerRadius(r0).outerRadius(R);
      const ribbon = d3.ribbon().radius(r0 - 1);
      // the bands under the arcs
      let worstErr = 0;
      chords.forEach(function (c) {
        const j = pairLink.get(Math.min(c.source.index, c.target.index) + '|' + Math.max(c.source.index, c.target.index));
        if (j === undefined) return;
        const big = t.nodes[c.source.value >= c.target.value ? c.source.index : c.target.index];
        g.append('path').attr('d', ribbon(c)).attr('fill', big.color).attr('fill-opacity', 0.62).attr('stroke', d3.color(big.color).darker(0.6)).attr('stroke-width', 0.6)
          .attr('data-n', N + j).style('cursor', 'pointer');
      });
      chords.groups.forEach(function (gr) {
        const nd = t.nodes[gr.index];
        const rowSum = M[gr.index].reduce(function (a, b) { return a + b; }, 0);
        worstErr = Math.max(worstErr, Math.abs(gr.value - rowSum));
        g.append('path').attr('d', arc(gr)).attr('fill', nd.color).attr('stroke', D.C.bg).attr('stroke-width', 1).attr('data-n', gr.index).style('cursor', 'pointer');
        const mid = (gr.startAngle + gr.endAngle) / 2;
        const lab = nd.label + (o.labels ? ' ' + nf(rowSum) : ''); // names always, numbers with Labels
        const rr = R + 10, right = mid < Math.PI;
        const tx = g.append('text').attr('transform', 'rotate(' + (mid * 180 / Math.PI - 90) + ') translate(' + rr + ',0)' + (right ? '' : ' rotate(180)'))
          .attr('text-anchor', right ? 'start' : 'end').attr('dy', '0.35em').attr('font-size', N > 14 ? 10.5 : 12.5).attr('font-weight', 600).attr('fill', rowSum ? D.C.text : D.C.muted)
          .attr('data-n', gr.index).style('cursor', 'pointer').text(H.fit(lab, labelR + 40, N > 14 ? 10.5 : 12.5));
        halo(tx, D);
      });
      const groupSum = chords.groups.reduce(function (s, gr) { return s + gr.value; }, 0);
      return { total: t.total, check: { groups: chords.groups.length, ribbons: chords.length, arcErr: worstErr, groupSum: groupSum, linkSum: t.total } };
    },
  });

  // ---------------------------------------------------------------- 2. Arc diagram
  const TYPE_ORDER = { lang: 0, word: 1, region: 2, hap: 3 };
  function orderNodes(t) {
    return t.nodes.map(function (n, i) { return i; }).sort(function (a, b) {
      const A = t.nodes[a], B = t.nodes[b];
      return (TYPE_ORDER[A.type] || 0) - (TYPE_ORDER[B.type] || 0) || (A.type === 'word' ? (A.lang < B.lang ? -1 : A.lang > B.lang ? 1 : 0) : 0) || a - b;
    });
  }
  MSU.charts.register({
    id: 'arc', name: 'Arc diagram', group: 'Connections', kind: 'links', whats: ['claims', 'borrowed', 'matches', 'regions', 'mixed'],
    what: 'The same links as arches over one line: easy to read for a few nodes with many links.',
    icon: '<path d="M3 18h18"/><path d="M5 18a5 5 0 0 1 10 0M9 18a5.5 5.5 0 0 1 11 0M5 18a7.5 7.5 0 0 1 15 0" fill="none"/>',
    toggles: { highlight: true },
    draw: function (D) {
      const t = D.t, o = D.o, N = t.nodes.length;
      const order = orderNodes(t);
      const pos = new Array(N);
      const left = 30, right = 30;
      const pw = Math.max(60, D.w - left - right);
      const step = N > 1 ? pw / (N - 1) : 0;
      order.forEach(function (ni, k) { pos[ni] = left + (N > 1 ? k * step : pw / 2); });
      const turn = N > 10 || order.some(function (ni) { return H.textW(t.nodes[ni].label, 12) > step - 6; });
      const labelH = turn ? Math.min(140, 12 + order.reduce(function (m, ni) { return Math.max(m, H.textW(t.nodes[ni].label, 11.5)); }, 0) * 0.72) : 26;
      const baseY = D.h - labelH - 12;
      const maxSpan = t.links.reduce(function (m, l) { return Math.max(m, Math.abs(pos[l.s] - pos[l.t])); }, 1);
      const hk = Math.min(1, (baseY - 20) / (maxSpan / 2)); // squeeze the arches when they would not fit
      const W = wScale(t, 1.4, Math.max(3, Math.min(16, step * 0.5)));
      const g = D.g.append('g');
      g.append('line').attr('x1', left - 10).attr('x2', left + pw + 10).attr('y1', baseY).attr('y2', baseY).attr('stroke', D.C.grid).attr('stroke-width', 1);
      t.links.slice().map(function (l, j) { return { l: l, j: j }; }).sort(function (a, b) { return b.l.w - a.l.w; }).forEach(function (x) {
        const l = x.l, a = Math.min(pos[l.s], pos[l.t]), b = Math.max(pos[l.s], pos[l.t]);
        const r = (b - a) / 2, mid = (a + b) / 2;
        const src = t.nodes[pos[l.s] <= pos[l.t] ? l.s : l.t];
        const d = 'M' + a + ',' + baseY + ' C' + a + ',' + (baseY - r * hk * 1.33) + ' ' + b + ',' + (baseY - r * hk * 1.33) + ' ' + b + ',' + baseY;
        g.append('path').attr('d', d).attr('fill', 'none').attr('stroke', src.color).attr('stroke-opacity', 0.62).attr('stroke-width', W(l.w)).attr('stroke-linecap', 'round')
          .attr('data-n', N + x.j).style('cursor', 'pointer');
        if (o.labels && l.w > 1 && r > 26) {
          const tx = g.append('text').attr('x', mid).attr('y', baseY - r * hk - 4).attr('text-anchor', 'middle').attr('font-size', 10.5).attr('fill', D.C.muted).attr('pointer-events', 'none').text(nf(l.w));
          halo(tx, D);
        }
      });
      const maxV = t.nodes.reduce(function (m, n) { return Math.max(m, n.value); }, 1);
      order.forEach(function (ni) {
        const nd = t.nodes[ni], x = pos[ni];
        const rr = 3.5 + 7 * Math.sqrt(nd.value / maxV);
        g.append('circle').attr('cx', x).attr('cy', baseY).attr('r', rr).attr('fill', nd.color).attr('stroke', D.C.bg).attr('stroke-width', 1.5).attr('data-n', ni).style('cursor', 'pointer');
        const tx = g.append('text').attr('font-size', 11.5).attr('fill', nd.value ? D.C.text : D.C.muted).attr('data-n', ni).style('cursor', 'pointer');
        if (turn) tx.attr('transform', 'translate(' + (x + 3) + ',' + (baseY + rr + 6) + ') rotate(40)').attr('text-anchor', 'start').text(H.fit(nd.label, labelH * 1.3, 11.5));
        else tx.attr('x', x).attr('y', baseY + rr + 15).attr('text-anchor', 'middle').text(H.fit(nd.label, Math.max(40, step - 4), 11.5));
      });
      return { total: t.total, check: { nodes: N, arcs: t.links.length } };
    },
  });

  // ---------------------------------------------------------------- 3. Network (drag = move + pin, double-click = release)
  const NODE_R = { lang: 11, region: 10, hap: 8, word: 6 };
  const LINK_LEN = { claim: 46, word: 34, spoken: 70, found: 56, shared: 90, match: 110, demo: 30 };
  let liveSim = null; // only the page's network moves by itself (the self test draws its own in hidden boxes)
  MSU.charts.register({
    id: 'network', name: 'Network', group: 'Connections', kind: 'links', whats: ['mixed', 'claims', 'borrowed', 'matches', 'regions'],
    defaults: { what: 'mixed' },
    what: 'Words, languages, regions and haplogroups as dots joined by lines. Drag a dot to move and pin it.',
    icon: '<circle cx="6" cy="7" r="2.4"/><circle cx="17" cy="5" r="2"/><circle cx="12" cy="13" r="2.6"/><circle cx="5" cy="18" r="2"/><circle cx="18" cy="17" r="2.2"/><path d="M8 8l3 3.5M15.5 6.5l-2.4 4.6M10 14.5l-3.4 2.5M14.5 14l1.8 1.8"/>',
    toggles: { highlight: true },
    draw: function (D) {
      const t = D.t, o = D.o, N = t.nodes.length;
      const C = MSU.connections;
      const key = t.key || 'demo';
      const W = D.w, Hh = D.h;
      const pos = C.positions(key), pins = C.pins(key);
      const big = N > 200;
      const nodes = t.nodes.map(function (n, i) {
        const p = pins[n.id], q = pos.get(n.id);
        const x = p ? p[0] * W : q ? q[0] * W : W / 2 + Math.cos(i * 2.399) * Math.sqrt(i + 1) * 14;
        const y = p ? p[1] * Hh : q ? q[1] * Hh : Hh / 2 + Math.sin(i * 2.399) * Math.sqrt(i + 1) * 14;
        const r = big ? 4 : (NODE_R[n.type] || 7) * (n.type === 'word' || n.type === 'demo' ? 1 : 0.75 + 0.5 * Math.min(1, Math.sqrt(n.deg || 1) / 4));
        return { i: i, id: n.id, x: x, y: y, fx: p ? p[0] * W : null, fy: p ? p[1] * Hh : null, r: r, nd: n };
      });
      const links = t.links.map(function (l, j) { return { source: l.s, target: l.t, j: j, w: l.w, kind: l.kind }; });
      const known = nodes.every(function (n) { return pos.has(n.id) || pins[n.id]; });
      const Wd = wScale(t, 1, big ? 3 : 7);
      const sim = d3.forceSimulation(nodes)
        .force('link', d3.forceLink(links).id(function (d) { return d.i; }).distance(function (l) { return (LINK_LEN[l.kind] || 50) * (big ? 0.6 : 1); }).strength(0.6))
        .force('charge', d3.forceManyBody().strength(big ? -22 : -150).theta(0.9).distanceMax(big ? 200 : 400))
        .force('collide', d3.forceCollide(function (d) { return d.r + 3; }).iterations(1))
        .force('x', d3.forceX(W / 2).strength(0.045)).force('y', d3.forceY(Hh / 2).strength(0.06))
        .stop();
      if (known) sim.alpha(0);
      else { const n0 = big ? 80 : 160; for (let k = 0; k < n0; k++) sim.tick(); }
      const clamp = function (d) { d.x = MSU.clamp(d.x, d.r + 4, W - d.r - 4); d.y = MSU.clamp(d.y, d.r + 4, Hh - d.r - 4); };
      nodes.forEach(clamp);
      const g = D.g.append('g');
      const gl = g.append('g').attr('class', 'net-links');
      const gn = g.append('g').attr('class', 'net-nodes');
      const lsel = gl.selectAll('line').data(links).join('line')
        .attr('stroke', function (l) { return l.kind === 'claim' ? labelColor(t.links[l.j]) : D.C.muted; })
        .attr('stroke-opacity', function (l) { return l.kind === 'claim' || l.kind === 'shared' || l.kind === 'match' ? 0.75 : 0.45; })
        .attr('stroke-width', function (l) { return Wd(l.w); })
        .attr('data-n', function (l) { return N + l.j; }).style('cursor', 'pointer');
      const nsel = gn.selectAll('g').data(nodes).join('g').attr('data-n', function (d) { return d.i; }).style('cursor', 'grab');
      nsel.append('circle').attr('r', function (d) { return d.r; }).attr('fill', function (d) { return d.nd.color; })
        .attr('stroke', function (d) { return d.fx !== null ? D.C.text : D.C.bg; }).attr('stroke-width', function (d) { return d.fx !== null ? 2.2 : 1.2; })
        .attr('stroke-dasharray', function (d) { return d.fx !== null ? '3 2' : null; });
      if (!big) { // names (numbers are in the tooltips)
        nsel.filter(function (d) { return d.nd.type !== 'word' || N <= 120; }).append('text').attr('x', function (d) { return d.r + 3; }).attr('y', 4)
          .attr('font-size', function (d) { return d.nd.type === 'word' ? 10.5 : 12; }).attr('font-weight', function (d) { return d.nd.type === 'word' ? 400 : 700; })
          .attr('fill', D.C.text).attr('pointer-events', 'none').text(function (d) { return H.fit(d.nd.label, 130, 11); })
          .call(function (s) { halo(s, D); });
      }
      const render = function () {
        lsel.attr('x1', function (l) { return l.source.x; }).attr('y1', function (l) { return l.source.y; }).attr('x2', function (l) { return l.target.x; }).attr('y2', function (l) { return l.target.y; });
        nsel.attr('transform', function (d) { return 'translate(' + d.x + ',' + d.y + ')'; });
      };
      const keep = function () { nodes.forEach(function (d) { pos.set(d.id, [d.x / W, d.y / Hh]); }); };
      render();
      keep();
      const box = D.svg.node();
      sim.on('tick', function () {
        if (!box.isConnected) { sim.stop(); return; }
        nodes.forEach(clamp);
        render();
      }).on('end', keep);
      // drag = move + pin; double-click = release the pin
      nsel.call(d3.drag()
        .on('start', function (ev, d) { d.moved = false; })
        .on('drag', function (ev, d) {
          // a plain click (no move) stays a click: the records, no pin
          if (!d.moved) { d.moved = true; sim.alphaTarget(0.25).restart(); d3.select(this).style('cursor', 'grabbing'); }
          d.fx = MSU.clamp(ev.x, d.r + 4, W - d.r - 4); d.fy = MSU.clamp(ev.y, d.r + 4, Hh - d.r - 4);
        })
        .on('end', function (ev, d) {
          if (!d.moved) return;
          d.moved = false;
          sim.alphaTarget(0);
          d3.select(this).style('cursor', 'grab').select('circle').attr('stroke', D.C.text).attr('stroke-width', 2.2).attr('stroke-dasharray', '3 2');
          C.pin(key, d.id, d.fx / W, d.fy / Hh);
          keep();
        }));
      nsel.on('dblclick', function (ev, d) {
        ev.stopPropagation();
        d.fx = null; d.fy = null;
        C.unpin(key, d.id);
        d3.select(this).select('circle').attr('stroke', D.C.bg).attr('stroke-width', 1.2).attr('stroke-dasharray', null);
        sim.alpha(0.3).restart();
      });
      // the page's network keeps settling by itself; one at a time
      if (!known && box.closest && box.closest('#ch-svgbox')) { if (liveSim) liveSim.stop(); liveSim = sim; sim.restart(); }
      const pinned = nodes.filter(function (d) { return d.fx !== null; }).length;
      return { total: t.total, check: { nodes: N, links: links.length, pinned: pinned,
        // the benchmark: one frame = one step of the layout + moving every dot and line
        frame: function () { const t0 = performance.now(); sim.tick(); nodes.forEach(clamp); render(); return performance.now() - t0; },
        stop: function () { sim.stop(); },
        pinFirst: function () { const d = nodes[0]; if (!d) return false; d.fx = d.x; d.fy = d.y; C.pin(key, d.id, d.x / W, d.y / Hh); return true; },
        key: key } };
    },
  });
  function labelColor(l) {
    const ks = Object.keys((l && l.labels) || {});
    if (!ks.length) return '#8A909B';
    const top = ks.sort(function (a, b) { return l.labels[b] - l.labels[a]; })[0];
    return { inherited: '#3E9E5A', borrowed: '#D98A1C', chance: '#8A909B', unknown: '#6F87C9' }[top] || '#8A909B';
  }

  // ---------------------------------------------------------------- 4. Genes vs languages (two maps, side by side or overlaid)
  // fixed spots for the region markers (lat, lon) - the regions are rough boxes (scope.js)
  const SPOT = { africa: [4, 20], west_asia: [33, 44], europe: [50, 14], south_central_asia: [30, 74], north_asia: [62, 105], east_asia: [31, 113], oceania: [-24, 137], americas: [8, -82] };
  let world = null;
  function worldFeatures() {
    const set = MSU.data.get('world');
    const key = set ? 'c' : 'l';
    if (world && world.key === key) return world.f;
    let f = [];
    try {
      if (set && set.topology && set.topology.objects && set.topology.objects.countries) f = topojson.feature(set.topology, set.topology.objects.countries).features;
      else if (window.MSU_WORLD_LAND_110M) f = topojson.feature(window.MSU_WORLD_LAND_110M, window.MSU_WORLD_LAND_110M.objects.land).features;
    } catch (e) { f = []; }
    world = { key: key, f: f };
    return f;
  }
  // fit (v19, optional) = [west lon, south lat, east lon, north lat]: a part of the world (West Africa), drawn clipped to the panel
  let clipN = 0;
  function mapPanel(D, g, x, y, w, h, fit) {
    const C = MSU.map ? MSU.map.colors() : { sea: '#dfe7ee', land: '#e9e3d6', border: '#c8bfae' };
    if (Array.isArray(fit) && fit.length === 4) {
      const box = { type: 'MultiPoint', coordinates: [[fit[0], fit[1]], [fit[2], fit[1]], [fit[0], fit[3]], [fit[2], fit[3]], [(fit[0] + fit[2]) / 2, fit[1]], [(fit[0] + fit[2]) / 2, fit[3]]] };
      const proj = d3.geoMercator().fitExtent([[x + 4, y + 4], [x + w - 4, y + h - 4]], box);
      const path = d3.geoPath(proj);
      const id = 'ch-clip-' + (++clipN);
      g.append('clipPath').attr('id', id).append('rect').attr('x', x).attr('y', y).attr('width', w).attr('height', h).attr('rx', 4);
      g.append('rect').attr('x', x).attr('y', y).attr('width', w).attr('height', h).attr('rx', 4).attr('fill', C.sea).attr('stroke', C.rim || C.border).attr('stroke-width', 0.8);
      g.append('path').attr('clip-path', 'url(#' + id + ')').attr('d', path({ type: 'FeatureCollection', features: worldFeatures() })).attr('fill', C.land).attr('stroke', C.border).attr('stroke-width', 0.5);
      return proj;
    }
    const proj = d3.geoEqualEarth().fitExtent([[x + 4, y + 4], [x + w - 4, y + h - 4]], { type: 'Sphere' });
    const path = d3.geoPath(proj);
    g.append('path').attr('d', path({ type: 'Sphere' })).attr('fill', C.sea).attr('stroke', C.rim || C.border).attr('stroke-width', 0.8);
    g.append('path').attr('d', path({ type: 'FeatureCollection', features: worldFeatures() })).attr('fill', C.land).attr('stroke', C.border).attr('stroke-width', 0.4);
    return proj;
  }
  // glow (v18) = the glow key prefix of the parts ('hap:y:', 'family:') - each slice can glow on its own
  function pie(g, cx, cy, r0, r1, parts, n, D, glow) {
    const arc = d3.arc().innerRadius(r0).outerRadius(r1);
    let a = 0;
    const tot = parts.reduce(function (s, p) { return s + p.n; }, 0) || 1;
    parts.forEach(function (p) {
      const b = a + TAU * p.n / tot;
      const sl = g.append('path').attr('transform', 'translate(' + cx + ',' + cy + ')').attr('d', arc({ startAngle: a, endAngle: b })).attr('fill', p.color).attr('stroke', D.C.bg).attr('stroke-width', 0.8)
        .attr('data-n', n).style('cursor', 'pointer');
      if (glow && p.key && p.key.charAt(0) !== '_') sl.attr('data-glow', glow + p.key);
      a = b;
    });
  }
  function scoreLabel(g, x, y, R, D) {
    const tx = g.append('text').attr('x', x).attr('y', y).attr('text-anchor', 'middle').attr('font-size', 11.5).attr('font-weight', 700).attr('fill', D.C.text)
      .attr('pointer-events', 'none').text(R.score === null ? '–' : Math.round(R.score * 100) + '%');
    halo(tx, D);
  }
  // v17: your languages (the scope's) as small ringed dots on a language map, with their line's name once per region
  function mineDots(g, proj, t, D, labels) {
    let n = 0;
    // v19: + your languages in areas with too few samples (t.mineOut, no region to click: data-n -1)
    const groups = t.regs.map(function (R, i) { return { i: i, list: R.mine || [] }; }).concat(t.mineOut && t.mineOut.length ? [{ i: -1, list: t.mineOut }] : []);
    groups.forEach(function (G) {
      const i = G.i;
      G.list.forEach(function (e) {
        let sx = 0, sy = 0, k = 0;
        e.langs.forEach(function (l) {
          const p = proj([l.lon, l.lat]);
          if (!p) return;
          g.append('circle').attr('cx', p[0]).attr('cy', p[1]).attr('r', 3.2).attr('fill', e.color).attr('stroke', D.C.text).attr('stroke-width', 1)
            .attr('class', 'gl-mine').attr('data-n', i).style('cursor', 'pointer').append('title').text(l.name + ' (' + e.line + ')');
          sx += p[0]; sy += p[1]; k++; n++;
        });
        if (labels && k && t.area === 'west_africa') {
          // v19: zoomed in on West Africa - each language by its own name
          e.langs.forEach(function (l) {
            const p = proj([l.lon, l.lat]);
            if (!p) return;
            const tx = g.append('text').attr('x', p[0] + 5).attr('y', p[1] - 5).attr('font-size', 10.5).attr('font-weight', 600)
              .attr('fill', D.C.text).attr('pointer-events', 'none').text(l.name);
            halo(tx, D);
          });
        } else if (labels && k) {
          const tx = g.append('text').attr('x', sx / k).attr('y', sy / k - 7).attr('text-anchor', 'middle').attr('font-size', 10.5).attr('font-weight', 600)
            .attr('fill', D.C.text).attr('pointer-events', 'none').text(e.line + (k > 1 ? ' (' + k + ')' : ''));
          halo(tx, D);
        }
      });
    });
    return n;
  }
  function topLegend(t, which) {
    const by = new Map();
    t.regs.forEach(function (R) { R[which].forEach(function (p) { if (p.key === '__other') return; const e = by.get(p.key) || { label: p.label, color: p.color, n: 0 }; e.n += p.n; by.set(p.key, e); }); });
    return Array.from(by.values()).sort(function (a, b) { return b.n - a.n; }).slice(0, 7);
  }
  // v18: the Y-DNA vs mtDNA chart (yvsmt.js) draws the same maps
  MSU.connections.draw = { mapPanel: mapPanel, pie: pie, SPOT: SPOT, halo: halo, worldFeatures: worldFeatures };
  MSU.charts.register({
    id: 'genelang', name: 'Genes vs languages', group: 'Connections', kind: 'genelang',
    what: 'Two maps: the main haplogroups and the language families of each region, side by side or overlaid, with a match score per region.',
    icon: '<circle cx="7" cy="12" r="5"/><circle cx="17" cy="12" r="5"/><path d="M7 7v10M17 7a5 5 0 0 1 0 10"/>',
    toggles: {},
    draw: function (D) {
      const t = D.t, o = D.o;
      const nR = t.regs.length;
      const barH = Math.min(26 + nR * 15, Math.max(90, D.h * 0.3));
      const mapH = Math.max(120, D.h - barH - 8);
      const g = D.g.append('g');
      const side = t.layout !== 'overlay';
      const pieR = function (R, scale) { return Math.max(7, Math.min(26, 5 + 2.2 * Math.sqrt(R.ng))) * scale; };
      let pies = 0, mine = 0;
      if (side) {
        const pw = (D.w - 36) / 2;
        const panels = [{ x: 12, what: 'hap', title: 'Genes: ' + (t.tree === 'y' ? 'Y-DNA' : 'mtDNA') + ' haplogroups' }, { x: 24 + pw, what: 'fam', title: 'Languages: families spoken today' }];
        panels.forEach(function (P) {
          g.append('text').attr('x', P.x + 4).attr('y', 12).attr('font-size', 12.5).attr('font-weight', 700).attr('fill', D.C.text).text(P.title);
          const lg = topLegend(t, P.what);
          const sub = Object.assign({}, D, { g: g });
          const lh = H.legend(sub, lg.map(function (x) { return { label: x.label, color: x.color }; }), P.x + 4, 32, pw - 8);
          const top = 24 + Math.min(lh, 58);
          const proj = mapPanel(D, g, P.x, top, pw, mapH - top, t.fit);
          const scale = Math.min(1, pw / 420);
          t.regs.forEach(function (R, i) {
            const s = R.spot || SPOT[R.id], p = s ? proj([s[1], s[0]]) : null;
            if (!p) return;
            const r = pieR(R, scale);
            pie(g, p[0], p[1], P.what === 'fam' ? r * 0.42 : 0, r, R[P.what], i, D, P.what === 'fam' ? 'family:' : 'hap:' + t.tree + ':');
            pies++;
            if (o.labels) scoreLabel(g, p[0], p[1] + r + 12, R, D);
          });
          if (P.what === 'fam') mine += mineDots(g, proj, t, D, o.labels); // v17: your languages on the language map
        });
      } else {
        const lgH = Object.assign({}, D, { g: g });
        const items = topLegend(t, 'hap').slice(0, 5).concat(topLegend(t, 'fam').slice(0, 5)).map(function (x) { return { label: x.label, color: x.color }; });
        const lh = H.legend(lgH, items, 16, 12, D.w - 32);
        const top = Math.min(lh, 60);
        const proj = mapPanel(D, g, 12, top, D.w - 24, mapH - top, t.fit);
        const scale = Math.min(1.4, (D.w - 24) / 600);
        t.regs.forEach(function (R, i) {
          const s = R.spot || SPOT[R.id], p = s ? proj([s[1], s[0]]) : null;
          if (!p) return;
          const r = pieR(R, scale);
          pie(g, p[0], p[1], 0, r, R.hap, i, D, 'hap:' + t.tree + ':');            // inside: genes
          pie(g, p[0], p[1], r + 2, r + 2 + Math.max(6, r * 0.42), R.fam, i, D, 'family:'); // the ring: languages
          pies += 2;
          if (o.labels) scoreLabel(g, p[0], p[1] + r * 1.45 + 16, R, D);
        });
        mine += mineDots(g, proj, t, D, o.labels); // v17
      }
      // the match scores as bars
      const by = t.regs.map(function (R, i) { return { R: R, i: i }; }).sort(function (a, b) { return (b.R.score || 0) - (a.R.score || 0); });
      const y0 = mapH + 10, rowH = Math.max(11, Math.min(15, (barH - 22) / Math.max(1, nR)));
      const labW = Math.min(170, 10 + by.reduce(function (m, x) { return Math.max(m, H.textW(x.R.name, 11)); }, 0));
      const bw = Math.max(60, D.w - labW - 90);
      g.append('text').attr('x', 14).attr('y', y0 + 9).attr('font-size', 11.5).attr('font-weight', 700).attr('fill', D.C.text)
        .text('Match score per region' + (t.mean !== null ? ' (average ' + Math.round(t.mean * 100) + '%' + (t.r !== null && t.r !== undefined ? ', r = ' + t.r.toFixed(2) : '') + ')' : ''));
      by.forEach(function (x, k) {
        const yy = y0 + 18 + k * rowH;
        g.append('text').attr('x', 14 + labW - 6).attr('y', yy + rowH * 0.72).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', D.C.text).attr('data-n', x.i).style('cursor', 'pointer').text(x.R.name);
        g.append('rect').attr('x', 14 + labW).attr('y', yy + 1.5).attr('width', bw).attr('height', rowH - 3).attr('rx', 2).attr('fill', D.C.grid);
        g.append('rect').attr('x', 14 + labW).attr('y', yy + 1.5).attr('width', Math.max(0, bw * (x.R.score || 0))).attr('height', rowH - 3).attr('rx', 2)
          .attr('fill', MSU.palettes.colorFor('region', x.R.id)).attr('data-n', x.i).style('cursor', 'pointer');
        g.append('text').attr('x', 14 + labW + bw + 6).attr('y', yy + rowH * 0.72).attr('font-size', 11).attr('fill', D.C.muted).text(x.R.score === null ? '–' : Math.round(x.R.score * 100) + '%');
      });
      return { total: t.total, check: { regions: nR, pies: pies, scores: t.regs.map(function (R) { return R.score; }), mineDots: mine, area: t.area || 'world', // v19
        mine: t.regs.map(function (R) { return { region: R.id, lines: (R.mine || []).map(function (e) { return e.line + ':' + e.langs.length; }) }; }) } };
    },
  });
})();
