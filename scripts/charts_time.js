// MeeStory U - charts_time.js: the Across time charts and the Heatmap (MeeStory U v09), registered with MSU.charts.register.
//   Across time (kind 'table', Group by = Era, the journey's time steps): Area, Streamgraph, Stacked area, Line, Bump chart,
//   Barcode (one tick per sample along time - Group by = the rows).
//   Matrix (kind 'table'): Heatmap - any count as rows x columns; Quick pick: language x language match share,
//   region x Y / mtDNA haplogroup, era x Y / mtDNA haplogroup.
// Each draw(D) returns { total, check } - total = the sum of what it drew (the self test compares it with the Table view).
// The time steps are not to scale: each step gets the same width (the labels say which years).
(function () {
  'use strict';
  const MSU = window.MSU;
  const H = MSU.charts.H;
  const pal = MSU.palettes;

  // ---------------------------------------------------------------- shared bits
  function sub(D, g) { return Object.assign({}, D, { g: g }); }
  function legendFor(D) { return H.legend(D, D.t.ser.map(function (s, si) { return { label: s.label, color: s.color, si: si }; }), 14, 14, D.w - 28); }
  // the time axis under the plot: one label per time step (turned when crowded). Returns the height it needs.
  function timeAxisHeight(D, n, slot) {
    const maxLab = d3.max(D.t.cats, function (c) { return H.textW(c.label, 11); }) || 0;
    return maxLab > slot - 6 ? Math.min(110, maxLab * 0.72 + 18) : 24;
  }
  function timeAxis(D, g, x, ph, slot) {
    const t = D.t;
    const turn = (d3.max(t.cats, function (c) { return H.textW(c.label, 11); }) || 0) > slot - 6;
    t.cats.forEach(function (c, ci) {
      const xx = x(ci);
      g.append('line').attr('x1', xx).attr('x2', xx).attr('y1', ph).attr('y2', ph + 4).attr('stroke', D.C.muted);
      const lab = g.append('text').attr('font-size', 11).attr('fill', c.other ? D.C.muted : D.C.text);
      if (turn) lab.attr('transform', 'translate(' + xx + ',' + (ph + 12) + ') rotate(-40)').attr('text-anchor', 'end').text(H.fit(c.label, 140, 11));
      else lab.attr('x', xx).attr('y', ph + 16).attr('text-anchor', 'middle').text(H.fit(c.label, Math.max(24, slot - 4), 11));
      H.mark(lab, ci, -1);
    });
    g.append('line').attr('x1', 0).attr('x2', x.range()[1]).attr('y1', ph).attr('y2', ph).attr('stroke', D.C.muted).attr('stroke-width', 1);
  }
  // an invisible box over one cell (time step ci x part si) so hover / click work on areas
  function hitCell(g, x0, x1, y0, y1, ci, si) {
    if (!(y1 - y0 > 0.2) || !(x1 - x0 > 0)) return;
    H.mark(g.append('rect').attr('x', x0).attr('y', y0).attr('width', x1 - x0).attr('height', y1 - y0).attr('fill', 'transparent').attr('pointer-events', 'all'), ci, si);
  }
  // the x positions of the time steps (one step = one slot)
  function timeX(n, pw) { return d3.scalePoint().domain(d3.range(n)).range([0, pw]).padding(0.5); }
  // the points an area goes through (a single time step is drawn as a short flat band)
  function areaXs(x, n) {
    if (n !== 1) return d3.range(n).map(function (i) { return { i: i, x: x(i) }; });
    const s = x.step() / 3;
    return [{ i: 0, x: x(0) - s }, { i: 0, x: x(0) + s }];
  }
  function sumAll(t) { let n = 0; t.values.forEach(function (r) { r.forEach(function (v) { n += v; }); }); return n; }
  // a part's name inside its band, where the band is thickest (if it fits)
  function inlineLabel(D, g, x, n, layer, yOf, label, color, slot) {
    let best = -1, thick = 0;
    for (let i = 0; i < n; i++) { const th = Math.abs(yOf(layer[i][0]) - yOf(layer[i][1])); if (th > thick) { thick = th; best = i; } }
    if (best < 0 || thick < 15) return;
    const room = Math.max(40, slot * 1.6);
    const txt = H.fit(label, room, 11);
    if (!txt) return;
    g.append('text').attr('x', x(best)).attr('y', (yOf(layer[best][0]) + yOf(layer[best][1])) / 2 + 4).attr('text-anchor', 'middle').attr('font-size', 11)
      .attr('font-weight', 600).attr('fill', pal.textOn(color)).attr('pointer-events', 'none').text(txt);
  }

  // ---------------------------------------------------------------- stacked / stream / overlapping areas
  function areas(D, mode) {
    const t = D.t, o = D.o, n = t.cats.length, m = t.ser.length;
    const leg = legendFor(D);
    const left = mode === 'stream' ? 16 : 54, right = 16;
    const pw = Math.max(80, D.w - left - right);
    const slot = pw / Math.max(1, n);
    const bottom = timeAxisHeight(D, n, slot);
    const top = leg + 10;
    const ph = Math.max(60, D.h - top - bottom - 6);
    const x = timeX(n, pw);
    const g = D.g.append('g').attr('transform', 'translate(' + left + ',' + top + ')');
    const xs = areaXs(x, n);
    const half = x.step() / 2;
    const cellX = function (i) { return [Math.max(0, x(i) - half), Math.min(pw, x(i) + half)]; };
    let check = { stackErr: 0, layers: m };
    if (mode === 'area') {
      // overlapping: each part from 0, the biggest at the back
      const tot = t.ser.map(function (_, si) { return d3.sum(t.values, function (r) { return r[si]; }); });
      const order = d3.range(m).sort(function (a, b) { return tot[b] - tot[a]; });
      const y = H.vScale(o, 0, d3.max(t.values, function (r) { return d3.max(r); }) || 1, [ph, 0]);
      H.valueAxis(sub(D, g), y, 'y', ph, pw);
      order.forEach(function (si) {
        const col = t.ser[si].color;
        const ar = d3.area().x(function (p) { return p.x; }).y0(y(0)).y1(function (p) { return y(t.values[p.i][si]); }).curve(d3.curveMonotoneX);
        const ln = d3.line().x(function (p) { return p.x; }).y(function (p) { return y(t.values[p.i][si]); }).curve(d3.curveMonotoneX);
        g.append('path').attr('d', ar(xs)).attr('fill', col).attr('fill-opacity', 0.32).attr('pointer-events', 'none');
        g.append('path').attr('d', ln(xs)).attr('fill', 'none').attr('stroke', col).attr('stroke-width', 2).attr('pointer-events', 'none');
      });
      // hits: the smaller parts on top
      order.forEach(function (si) { for (let i = 0; i < n; i++) { const v = t.values[i][si]; if (v > 0) { const c = cellX(i); hitCell(g, c[0], c[1], y(v), y(0), i, si); } } });
      if (o.labels) order.forEach(function (si) {
        let bi = 0; for (let i = 1; i < n; i++) if (t.values[i][si] > t.values[bi][si]) bi = i;
        const v = t.values[bi][si];
        if (v > 0) g.append('text').attr('x', x(bi)).attr('y', y(v) - 6).attr('text-anchor', 'middle').attr('font-size', 11).attr('fill', t.ser[si].color === '#1A1A1A' ? D.C.text : t.ser[si].color)
          .attr('stroke', D.C.bg).attr('stroke-width', 3).attr('paint-order', 'stroke').attr('pointer-events', 'none').text(H.fit(t.ser[si].label + ' ' + D.fmt(v), Math.max(50, x.step() * 1.4), 11));
      });
    } else {
      const st = d3.stack().keys(d3.range(m)).value(function (row, k) { return row[k]; })
        .order(mode === 'stream' ? d3.stackOrderInsideOut : d3.stackOrderNone).offset(mode === 'stream' ? d3.stackOffsetWiggle : d3.stackOffsetNone)(t.values);
      const lo = d3.min(st, function (L) { return d3.min(L, function (p) { return p[0]; }); }) || 0;
      const hi = d3.max(st, function (L) { return d3.max(L, function (p) { return p[1]; }); }) || 1;
      const y = mode === 'stream' ? d3.scaleLinear().domain([lo, hi > lo ? hi : lo + 1]).range([ph, 0]) : d3.scaleLinear().domain([Math.min(0, lo), hi > 0 ? hi : 1]).range([ph, 0]).nice();
      if (mode !== 'stream') H.valueAxis(sub(D, g), y, 'y', ph, pw);
      st.forEach(function (L) {
        const si = L.key;
        const ar = d3.area().x(function (p) { return p.x; }).y0(function (p) { return y(L[p.i][0]); }).y1(function (p) { return y(L[p.i][1]); }).curve(d3.curveMonotoneX);
        g.append('path').attr('d', ar(xs)).attr('fill', t.ser[si].color).attr('fill-opacity', 0.92).attr('stroke', D.C.bg).attr('stroke-width', 0.6).attr('pointer-events', 'none');
      });
      st.forEach(function (L) { for (let i = 0; i < n; i++) { if (t.values[i][L.key] > 0) { const c = cellX(i); hitCell(g, c[0], c[1], y(L[i][1]), y(L[i][0]), i, L.key); } } });
      if (o.labels) st.forEach(function (L) { inlineLabel(D, g, x, n, L, y, t.ser[L.key].label, t.ser[L.key].color, x.step()); });
      // check: at every time step the layers add up to the step's total
      for (let i = 0; i < n; i++) {
        const span = d3.max(st, function (L) { return L[i][1]; }) - d3.min(st, function (L) { return L[i][0]; });
        check.stackErr = Math.max(check.stackErr, Math.abs(span - H.rowTotal(t, i)));
      }
    }
    timeAxis(D, g, x, ph, slot);
    if (mode === 'stream') g.append('text').attr('x', 0).attr('y', -2).attr('font-size', 10.5).attr('fill', D.C.muted).text('Band height = ' + (t.unit === '%' ? 'share' : 'count') + ' (no axis: the stream is centred)');
    return { total: sumAll(t), check: check };
  }

  const TIME = {
    group: 'Across time', series: 'required', measures: ['samples', 'share'], dims: ['era'], noDrill: true, countryFilter: true,
    hide: ['dim', 'topN', 'other', 'minPct', 'sort'], maxSeries: 9,
    help: 'Across time: one step per time step (oldest left, not to scale). Hover = the numbers. Click = those samples. Country = only one country\'s samples (inside the scope).',
  };
  function timeChart(d) { return MSU.charts.register(Object.assign({}, TIME, d)); }

  // ---------------------------------------------------------------- 1. Area (overlapping)
  timeChart({
    id: 'area', name: 'Area', log: true,
    what: 'Each part as its own area from the bottom, over the time steps - see each one rise and fall.',
    icon: '<path d="M3 19l5-7 4 4 4-8 5 6v5z"/>',
    defaults: { measure: 'samples', dim: 'era', series: 'hapY', showAs: 'count' },
    draw: function (D) { return areas(D, 'area'); },
  });
  // ---------------------------------------------------------------- 2. Streamgraph
  timeChart({
    id: 'stream', name: 'Streamgraph', log: false,
    what: 'The parts stacked around a middle line, flowing through time - who grows, who fades.',
    icon: '<path d="M3 12c4-6 7 4 11-2s6-2 7-1M3 15c4-3 7 5 11 0s6-1 7 0"/>',
    defaults: { measure: 'samples', dim: 'era', series: 'hapY', showAs: 'count' },
    draw: function (D) { return areas(D, 'stream'); },
  });
  // ---------------------------------------------------------------- 3. Stacked area
  timeChart({
    id: 'stackarea', name: 'Stacked area', log: false,
    what: 'The parts stacked from the bottom - the top edge is the total. Show as "% of each group" = every step adds to 100%.',
    icon: '<path d="M3 19V13l5-3 4 2 4-5 5 3v9zM3 16l5-2 4 1 4-3 5 2"/>',
    defaults: { measure: 'samples', dim: 'era', series: 'hapY', showAs: 'count' },
    draw: function (D) { return areas(D, 'stack'); },
  });

  // ---------------------------------------------------------------- 4. Line
  timeChart({
    id: 'line', name: 'Line', log: true,
    what: 'One line per part through the time steps.',
    icon: '<path d="M3 17l5-5 4 3 8-9"/><path d="M3 20l6-3 5 1 7-5"/>',
    defaults: { measure: 'samples', dim: 'era', series: 'hapY', showAs: 'count' },
    draw: function (D) {
      const t = D.t, o = D.o, n = t.cats.length, m = t.ser.length;
      const leg = legendFor(D);
      const right = o.labels ? Math.min(130, 16 + d3.max(t.ser, function (s) { return H.textW(s.label, 11); })) : 16;
      const left = 54, pw = Math.max(80, D.w - left - right);
      const slot = pw / Math.max(1, n);
      const bottom = timeAxisHeight(D, n, slot), top = leg + 10;
      const ph = Math.max(60, D.h - top - bottom - 6);
      const x = timeX(n, pw);
      const y = H.vScale(o, 0, d3.max(t.values, function (r) { return d3.max(r); }) || 1, [ph, 0]);
      const g = D.g.append('g').attr('transform', 'translate(' + left + ',' + top + ')');
      H.valueAxis(sub(D, g), y, 'y', ph, pw);
      let total = 0;
      for (let si = 0; si < m; si++) {
        const col = t.ser[si].color;
        const ln = d3.line().x(function (i) { return x(i); }).y(function (i) { return y(t.values[i][si]); }).curve(d3.curveMonotoneX);
        g.append('path').attr('d', ln(d3.range(n))).attr('fill', 'none').attr('stroke', col).attr('stroke-width', t.ser[si].other ? 1.5 : 2.2)
          .attr('stroke-dasharray', t.ser[si].other ? '4 3' : null).attr('pointer-events', 'none');
        for (let i = 0; i < n; i++) {
          const v = t.values[i][si];
          total += v;
          H.mark(g.append('circle').attr('cx', x(i)).attr('cy', y(v)).attr('r', 3.6).attr('fill', col).attr('stroke', D.C.bg).attr('stroke-width', 1), i, si);
        }
        if (o.labels) g.append('text').attr('x', x(n - 1) + 8).attr('y', y(t.values[n - 1][si]) + 4).attr('font-size', 11).attr('fill', col === '#1A1A1A' ? D.C.text : col)
          .attr('pointer-events', 'none').text(H.fit(t.ser[si].label, right - 12, 11));
      }
      timeAxis(D, g, x, ph, slot);
      return { total: total };
    },
  });

  // ---------------------------------------------------------------- 5. Bump chart (rank per time step)
  timeChart({
    id: 'bump', name: 'Bump chart', log: false, maxSeries: 10,
    what: 'The top parts\' rank at each time step (1 = the biggest) - who overtakes whom.',
    icon: '<path d="M3 6l6 6 6-6 6 6M3 18l6-6 6 6 6-6"/>',
    defaults: { measure: 'samples', dim: 'era', series: 'hapY', showAs: 'count' },
    hide: TIME.hide.concat(['showAs']),
    draw: function (D) {
      const t = D.t, o = D.o, n = t.cats.length, m = t.ser.length;
      // rank per step: biggest = 1; a part with 0 at a step has no rank there
      const rank = d3.range(m).map(function () { return new Array(n).fill(0); });
      let maxRank = 1, rankErr = 0;
      for (let i = 0; i < n; i++) {
        const ids = d3.range(m).filter(function (si) { return t.values[i][si] > 0; })
          .sort(function (a, b) { return t.values[i][b] - t.values[i][a] || a - b; });
        ids.forEach(function (si, r) { rank[si][i] = r + 1; });
        maxRank = Math.max(maxRank, ids.length);
        const got = ids.map(function (si) { return rank[si][i]; }).sort(function (a, b) { return a - b; });
        got.forEach(function (r, k) { if (r !== k + 1) rankErr++; });
      }
      const lw = Math.min(130, 14 + (d3.max(t.ser, function (s) { return H.textW(s.label, 11); }) || 40));
      const left = lw, right = lw;
      const pw = Math.max(80, D.w - left - right);
      const slot = pw / Math.max(1, n);
      const bottom = timeAxisHeight(D, n, slot), top = 14;
      const ph = Math.max(60, D.h - top - bottom - 6);
      const x = timeX(n, pw);
      const y = d3.scalePoint().domain(d3.range(1, maxRank + 1)).range([0, ph]).padding(0.5);
      const g = D.g.append('g').attr('transform', 'translate(' + left + ',' + top + ')');
      for (let r = 1; r <= maxRank; r++) g.append('line').attr('x1', 0).attr('x2', pw).attr('y1', y(r)).attr('y2', y(r)).attr('stroke', D.C.grid);
      const rad = Math.max(4, Math.min(11, y.step() * 0.36, x.step() * 0.3));
      let total = 0;
      for (let si = 0; si < m; si++) {
        const s = t.ser[si], col = s.color;
        const ln = d3.line().defined(function (i) { return rank[si][i] > 0; }).x(function (i) { return x(i); }).y(function (i) { return y(rank[si][i]); }).curve(d3.curveBumpX);
        g.append('path').attr('d', ln(d3.range(n))).attr('fill', 'none').attr('stroke', col).attr('stroke-width', s.other ? 2 : 3.2).attr('stroke-opacity', s.other ? 0.6 : 0.9)
          .attr('stroke-dasharray', s.other ? '5 4' : null).attr('pointer-events', 'none');
        let first = -1, last = -1;
        for (let i = 0; i < n; i++) {
          if (!rank[si][i]) continue;
          if (first < 0) first = i;
          last = i;
          total += t.values[i][si];
          H.mark(g.append('circle').attr('cx', x(i)).attr('cy', y(rank[si][i])).attr('r', rad).attr('fill', col).attr('stroke', D.C.bg).attr('stroke-width', 1.2), i, si);
          if (o.labels && rad >= 7) g.append('text').attr('x', x(i)).attr('y', y(rank[si][i]) + 3.5).attr('text-anchor', 'middle').attr('font-size', Math.min(10.5, rad * 1.1))
            .attr('font-weight', 700).attr('fill', pal.textOn(col)).attr('pointer-events', 'none').text(rank[si][i]);
        }
        if (first >= 0) {
          H.mark(g.append('text').attr('x', x(first) - rad - 5).attr('y', y(rank[si][first]) + 4).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', s.other ? D.C.muted : D.C.text)
            .text(H.fit(s.label, lw - 8 - rad, 11)), first, si);
          H.mark(g.append('text').attr('x', x(last) + rad + 5).attr('y', y(rank[si][last]) + 4).attr('font-size', 11).attr('fill', s.other ? D.C.muted : D.C.text)
            .text(H.fit(s.label, lw - 8 - rad, 11)), last, si);
        }
      }
      timeAxis(D, g, x, ph, slot);
      return { total: total, check: { rankErr: rankErr, maxRank: maxRank } };
    },
  });

  // ---------------------------------------------------------------- 6. Barcode (one tick per sample along time)
  const BAR_TICKS = [50000, 30000, 20000, 10000, 5000, 3000, 2000, 1000, 500, 0];
  MSU.charts.register({
    id: 'barcode', name: 'Barcode', group: 'Across time', series: 'no', log: false, noDrill: false, countryFilter: true,
    measures: ['samples'], dims: ['hapY', 'hapMt', 'region', 'country', 'population'],
    what: 'One thin tick per sample at its date (older left) - one row per group. Dense = many samples at that time.',
    icon: '<path d="M4 5v6M6 5v6M9 5v6M10 5v6M14 5v6M19 5v6M5 14v6M8 14v6M12 14v6M13 14v6M17 14v6"/>',
    defaults: { measure: 'samples', dim: 'hapY', topN: 12, showAs: 'count' },
    hide: ['showAs', 'minPct'],
    help: 'One tick per sample: older on the left (squeezed scale), present-day at the right edge, samples with no date in the grey box. Hover = the row. Click = its samples. Shift+click = one level down.',
    draw: function (D) {
      const t = D.t, o = D.o, n = t.cats.length;
      const set = t.kind === 'samples' ? MSU.data.get('aadr') : null;
      const C = {};
      if (set) set.columns.forEach(function (c, j) { C[c] = j; });
      // the date of every record in every row (null = no date)
      const rnd = MSU.rng(11);
      const rows = t.cats.map(function (_, ci) {
        const out = [];
        if (set) t.recs[ci].forEach(function (list) { list.forEach(function (i) { const r = set.rows[i]; out.push(r[C.modern] || r[C.bp] === 0 ? 0 : r[C.bp] === null || r[C.bp] === undefined ? null : r[C.bp]); }); });
        else { const k = H.rowTotal(t, ci); for (let j = 0; j < k; j++) out.push(rnd() < 0.06 ? null : Math.floor(Math.pow(rnd(), 2.2) * 30000)); } // made-up data
        return out;
      });
      let maxBP = 1000;
      rows.forEach(function (r) { r.forEach(function (b) { if (b !== null && b > maxBP) maxBP = b; }); });
      const lw = H.catLabelWidth(D, 200), right = o.labels ? 56 : 14, noW = 34;
      const pw = Math.max(80, D.w - lw - right - noW - 18);
      const ph = Math.max(40, D.h - 40);
      const x = d3.scaleSymlog().constant(800).domain([maxBP, 0]).range([0, pw]);
      const y = d3.scaleBand().domain(d3.range(n)).range([0, ph]).paddingInner(0.18).paddingOuter(0.05);
      const g = D.g.append('g').attr('transform', 'translate(' + (lw + 4) + ',8)');
      // time grid
      BAR_TICKS.filter(function (b) { return b <= maxBP; }).forEach(function (b) {
        g.append('line').attr('x1', x(b)).attr('x2', x(b)).attr('y1', 0).attr('y2', ph).attr('stroke', D.C.grid);
        g.append('text').attr('x', x(b)).attr('y', ph + 14).attr('text-anchor', 'middle').attr('font-size', 10.5).attr('fill', D.C.muted)
          .text(b === 0 ? 'today' : (b >= 1000 ? b / 1000 + 'k' : b) + ' BP');
      });
      const nx = pw + 10;
      g.append('rect').attr('x', nx).attr('y', 0).attr('width', noW).attr('height', ph).attr('fill', D.C.grid);
      g.append('text').attr('x', nx + noW / 2).attr('y', ph + 14).attr('text-anchor', 'middle').attr('font-size', 10.5).attr('fill', D.C.muted).text('no date');
      let total = 0, noDate = 0;
      const bh = y.bandwidth();
      const jit = MSU.rng(5);
      rows.forEach(function (list, ci) {
        const c = t.cats[ci];
        const y0 = y(ci);
        H.mark(g.append('rect').attr('x', 0).attr('y', y0).attr('width', pw + noW + 10).attr('height', bh).attr('fill', 'transparent').attr('pointer-events', 'all'), ci, 0);
        let dPath = '';
        list.forEach(function (b) {
          const xx = b === null ? nx + 3 + jit() * (noW - 6) : x(b);
          if (b === null) noDate++;
          dPath += 'M' + xx.toFixed(1) + ',' + y0.toFixed(1) + 'v' + bh.toFixed(1);
        });
        total += list.length;
        if (dPath) H.mark(g.append('path').attr('d', dPath).attr('stroke', c.color).attr('stroke-width', 1).attr('stroke-opacity', list.length > 400 ? 0.28 : list.length > 80 ? 0.45 : 0.8).attr('fill', 'none'), ci, 0);
        H.mark(g.append('text').attr('x', -8).attr('y', y0 + bh / 2 + 4).attr('text-anchor', 'end').attr('font-size', 12).attr('fill', c.other ? D.C.muted : D.C.text).text(H.fit(c.label, lw - 10, 12)), ci, -1);
        if (o.labels) g.append('text').attr('x', nx + noW + 6).attr('y', y0 + bh / 2 + 4).attr('font-size', 11).attr('fill', D.C.muted).attr('pointer-events', 'none').text(D.fmt(list.length));
      });
      return { total: total, check: { ticks: total, noDate: noDate, maxBP: maxBP } };
    },
  });

  // ---------------------------------------------------------------- 7. Heatmap / matrix
  function rampColors(D) {
    const hi = pal.color(0);
    const lo = D.C.dark ? pal.mix(D.C.bg, hi, 0.08) : pal.mix('#FFFFFF', hi, 0.05);
    return [lo, D.C.dark ? pal.shade(hi, 0.15) : pal.shade(hi, -0.18)];
  }
  MSU.charts.register({
    id: 'heatmap', name: 'Heatmap', group: 'Matrix', series: 'required', log: true, maxSeries: 16, countryFilter: true,
    what: 'Rows x columns as coloured squares - darker = more. Quick pick: language x language match share, region or era x haplogroup.',
    icon: '<rect x="3" y="3" width="5" height="5"/><rect x="10" y="3" width="5" height="5"/><rect x="17" y="3" width="4" height="5"/><rect x="3" y="10" width="5" height="5"/><rect x="10" y="10" width="5" height="5"/><rect x="3" y="17" width="5" height="4"/><rect x="17" y="17" width="4" height="4"/>',
    defaults: { measure: 'samples', dim: 'region', series: 'hapY', showAs: 'count', topN: 0 },
    presets: [
      { id: 'langs', label: 'Language × language match share', set: { measure: 'pairs', dim: 'language', series: 'langB', showAs: 'rate', level: 1 } },
      { id: 'regY', label: 'Region × Y haplogroup', set: { measure: 'samples', dim: 'region', series: 'hapY', showAs: 'count', level: 1 } },
      { id: 'regMt', label: 'Region × mtDNA haplogroup', set: { measure: 'samples', dim: 'region', series: 'hapMt', showAs: 'count', level: 1 } },
      { id: 'eraY', label: 'Era × Y haplogroup', set: { measure: 'samples', dim: 'era', series: 'hapY', showAs: 'count', level: 1 } },
      { id: 'eraMt', label: 'Era × mtDNA haplogroup', set: { measure: 'samples', dim: 'era', series: 'hapMt', showAs: 'count', level: 1 } },
    ],
    draw: function (D) {
      const t = D.t, o = D.o, n = t.cats.length, m = t.ser.length;
      const lw = H.catLabelWidth(D, 200);
      const colLab = Math.min(120, 10 + (d3.max(t.ser, function (s) { return H.textW(s.label, 11); }) || 20));
      const rampH = 34;
      const pw = Math.max(60, D.w - lw - 24);
      const ph = Math.max(40, D.h - colLab * 0.72 - 14 - rampH);
      const cw = Math.min(90, pw / Math.max(1, m)), chh = Math.min(48, ph / Math.max(1, n));
      const top = Math.max(18, colLab * 0.72 + 6);
      const g = D.g.append('g').attr('transform', 'translate(' + (lw + 4) + ',' + top + ')');
      let max = 0;
      t.values.forEach(function (r) { r.forEach(function (v) { if (v > max) max = v; }); });
      const rc = rampColors(D);
      const cs = (o.log ? d3.scaleSymlog().constant(1) : d3.scaleLinear()).domain([0, max || 1]).range([0, 1]).clamp(true);
      const ramp = d3.interpolateLab(rc[0], rc[1]);
      const col = function (v) { return d3.color(ramp(cs(v))).formatHex(); };
      let total = 0, cells = 0, blank = 0;
      for (let ci = 0; ci < n; ci++) {
        for (let si = 0; si < m; si++) {
          const v = t.values[ci][si];
          total += v;
          const none = t.den && !t.den[ci][si];
          const fill = none ? D.C.grid : col(v);
          if (none) blank++;
          H.mark(g.append('rect').attr('x', si * cw + 0.5).attr('y', ci * chh + 0.5).attr('width', Math.max(0.5, cw - 1)).attr('height', Math.max(0.5, chh - 1)).attr('rx', 2).attr('fill', fill), ci, si);
          cells++;
          if (o.labels && chh >= 13) {
            const txt = none ? '–' : D.fmt(v);
            if (H.textW(txt, 10.5) + 4 <= cw) g.append('text').attr('x', si * cw + cw / 2).attr('y', ci * chh + chh / 2 + 4).attr('text-anchor', 'middle').attr('font-size', 10.5)
              .attr('fill', none ? D.C.muted : pal.textOn(fill)).attr('pointer-events', 'none').text(txt);
          }
        }
        H.mark(g.append('text').attr('x', -8).attr('y', ci * chh + chh / 2 + 4).attr('text-anchor', 'end').attr('font-size', Math.min(12, chh)).attr('fill', t.cats[ci].other ? D.C.muted : D.C.text)
          .text(H.fit(t.cats[ci].label, lw - 10, 12)), ci, -1);
      }
      t.ser.forEach(function (s, si) {
        g.append('text').attr('transform', 'translate(' + (si * cw + cw / 2 + 3) + ',-6) rotate(-40)').attr('font-size', 11).attr('fill', s.other ? D.C.muted : D.C.text)
          .text(H.fit(s.label, colLab - 8, 11));
      });
      // the colour ramp
      const gy = n * chh + 14, rw = Math.min(220, Math.max(120, m * cw));
      const gid = D.uid + 'ramp';
      const lg = D.svg.append('defs').append('linearGradient').attr('id', gid);
      for (let k = 0; k <= 10; k++) lg.append('stop').attr('offset', (k * 10) + '%').attr('stop-color', col(cs.invert(k / 10)));
      g.append('rect').attr('x', 0).attr('y', gy).attr('width', rw).attr('height', 10).attr('rx', 2).attr('fill', 'url(#' + gid + ')');
      g.append('text').attr('x', 0).attr('y', gy + 23).attr('font-size', 10.5).attr('fill', D.C.muted).text('0');
      g.append('text').attr('x', rw).attr('y', gy + 23).attr('text-anchor', 'end').attr('font-size', 10.5).attr('fill', D.C.muted).text(D.fmt(max) + (o.log ? ' (log)' : ''));
      if (blank) g.append('text').attr('x', rw + 12).attr('y', gy + 9).attr('font-size', 10.5).attr('fill', D.C.muted).text('grey – = nothing to compare (e.g. a language with itself)');
      return { total: total, check: { cells: cells, blank: blank, rows: n, cols: m } };
    },
  });
})();
