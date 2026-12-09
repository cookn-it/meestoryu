// MeeStory U - charts_compare.js: the 12 Compare charts (MeeStory U v07), registered with MSU.charts.register.
//   Bar, Column, Grouped bar, Stacked bar, 100% stacked bar, Lollipop, Dot plot, Dumbbell, Diverging bar, Radar,
//   Small multiples, Word cloud.
// Each draw(D) gets D = { g (d3 <g>), w, h, t (the shaped table), o (options), C (theme colours), H (helpers), fmt, short }
// and returns { total } = the sum of the values it drew (the self test compares it with the Table view total).
(function () {
  'use strict';
  const MSU = window.MSU;
  const H = MSU.charts.H;

  // ---------------------------------------------------------------- shared bits
  function sub(D, g) { return Object.assign({}, D, { g: g }); }
  function multi(t) { return t.ser.length > 1 || !!t.series; }
  function serColor(t, si, ci) { return multi(t) ? t.ser[si].color : t.cats[ci].color; }
  function catLabels(D, g, y, lw, size) {
    D.t.cats.forEach(function (c, ci) {
      const yy = y(ci) + y.bandwidth() / 2;
      H.mark(g.append('text').attr('x', -8).attr('y', yy + 4).attr('text-anchor', 'end').attr('font-size', size || 12).attr('fill', c.other ? D.C.muted : D.C.text)
        .text(H.fit(c.label, lw - 10, size || 12)), ci, -1);
    });
  }
  function valueLabel(D, g, x, y, v, anchor, inside) {
    return g.append('text').attr('x', x).attr('y', y).attr('text-anchor', anchor || 'start').attr('font-size', 11)
      .attr('fill', inside || D.C.text).attr('pointer-events', 'none').text(D.fmt(v));
  }
  function legendFor(D, top) {
    if (!multi(D.t)) return 0;
    return H.legend(D, D.t.ser.map(function (s, si) { return { label: s.label, color: s.color, si: si }; }), 14, top || 14, D.w - 28);
  }
  function sumAll(t) { let n = 0; t.values.forEach(function (r) { r.forEach(function (v) { n += v; }); }); return n; }
  function band(n, len, pad) { return d3.scaleBand().domain(d3.range(n)).range([0, len]).paddingInner(pad === undefined ? 0.2 : pad).paddingOuter(0.1); }
  function icon(p) { return p; }

  // ---------------------------------------------------------------- 1. Bar (horizontal)
  MSU.charts.register({
    id: 'bar', name: 'Bar', what: 'One bar per group, longest first - the plainest way to compare.',
    icon: icon('<path d="M4 6h12M4 12h16M4 18h8"/>'),
    series: 'no', defaults: { measure: 'samples', dim: 'region', topN: 20 },
    draw: function (D) {
      const t = D.t, o = D.o, n = t.cats.length;
      const lw = H.catLabelWidth(D, 230), right = o.labels ? 64 : 18;
      const pw = Math.max(60, D.w - lw - right - 10), ph = D.h - 34;
      const tot = t.cats.map(function (_, ci) { return H.rowTotal(t, ci); });
      const x = H.vScale(o, 0, d3.max(tot), [0, pw]);
      const y = band(n, ph);
      const g = D.g.append('g').attr('transform', 'translate(' + (lw + 4) + ',8)');
      H.valueAxis(sub(D, g), x, 'x', pw, ph);
      tot.forEach(function (v, ci) {
        H.mark(g.append('rect').attr('x', x(0)).attr('y', y(ci)).attr('width', Math.max(0, x(v) - x(0))).attr('height', y.bandwidth()).attr('rx', 2).attr('fill', t.cats[ci].color), ci, 0);
        if (o.labels && y.bandwidth() >= 8) valueLabel(D, g, x(v) + 5, y(ci) + y.bandwidth() / 2 + 4, v);
      });
      catLabels(D, g, y, lw);
      return { total: d3.sum(tot) };
    },
  });

  // ---------------------------------------------------------------- 2. Column (vertical)
  MSU.charts.register({
    id: 'column', name: 'Column', what: 'Bars standing up - good for an order that matters, like time steps.',
    icon: icon('<path d="M6 20V10M12 20V4M18 20v-7"/>'),
    series: 'no', defaults: { measure: 'samples', dim: 'era', topN: 0 },
    draw: function (D) {
      const t = D.t, o = D.o, n = t.cats.length;
      const left = 54, top = o.labels ? 22 : 10;
      const maxLab = d3.max(t.cats, function (c) { return H.textW(c.label, 11.5); }) || 0;
      const slot = (D.w - left - 16) / Math.max(1, n);
      const rotate = maxLab > slot - 6;
      const bottom = rotate ? Math.min(120, maxLab * 0.72 + 18) : 24;
      const pw = D.w - left - 16, ph = Math.max(60, D.h - top - bottom);
      const tot = t.cats.map(function (_, ci) { return H.rowTotal(t, ci); });
      const yv = H.vScale(o, 0, d3.max(tot), [ph, 0]);
      const x = band(n, pw);
      const g = D.g.append('g').attr('transform', 'translate(' + left + ',' + top + ')');
      H.valueAxis(sub(D, g), yv, 'y', ph, pw);
      tot.forEach(function (v, ci) {
        H.mark(g.append('rect').attr('x', x(ci)).attr('y', yv(v)).attr('width', x.bandwidth()).attr('height', Math.max(0, yv(0) - yv(v))).attr('rx', 2).attr('fill', t.cats[ci].color), ci, 0);
        if (o.labels && x.bandwidth() >= 16) valueLabel(D, g, x(ci) + x.bandwidth() / 2, yv(v) - 5, v, 'middle');
        const lab = g.append('text').attr('font-size', 11.5).attr('fill', t.cats[ci].other ? D.C.muted : D.C.text);
        if (rotate) lab.attr('transform', 'translate(' + (x(ci) + x.bandwidth() / 2) + ',' + (ph + 12) + ') rotate(-40)').attr('text-anchor', 'end').text(H.fit(t.cats[ci].label, 150, 11.5));
        else lab.attr('x', x(ci) + x.bandwidth() / 2).attr('y', ph + 16).attr('text-anchor', 'middle').text(H.fit(t.cats[ci].label, Math.max(20, slot - 4), 11.5));
        H.mark(lab, ci, -1);
      });
      return { total: d3.sum(tot) };
    },
  });

  // ---------------------------------------------------------------- 3. Grouped bar
  MSU.charts.register({
    id: 'grouped', name: 'Grouped bar', what: 'A small group of bars for each group - compare the parts side by side.',
    icon: icon('<path d="M4 5h9M4 8h13M4 13h7M4 16h11M4 21"/>'),
    series: 'required', defaults: { measure: 'samples', dim: 'region', series: 'hapY', topN: 8 },
    draw: function (D) {
      const t = D.t, o = D.o, n = t.cats.length, m = t.ser.length;
      const leg = legendFor(D, 14);
      const lw = H.catLabelWidth(D, 210), right = o.labels ? 60 : 18;
      const pw = Math.max(60, D.w - lw - right - 10), ph = D.h - leg - 34;
      const max = d3.max(t.values, function (r) { return d3.max(r); });
      const x = H.vScale(o, 0, max, [0, pw]);
      const y = band(n, ph, 0.25);
      const yi = d3.scaleBand().domain(d3.range(m)).range([0, y.bandwidth()]).padding(0.08);
      const g = D.g.append('g').attr('transform', 'translate(' + (lw + 4) + ',' + (leg + 8) + ')');
      H.valueAxis(sub(D, g), x, 'x', pw, ph);
      let total = 0;
      t.values.forEach(function (row, ci) {
        row.forEach(function (v, si) {
          total += v;
          H.mark(g.append('rect').attr('x', x(0)).attr('y', y(ci) + yi(si)).attr('width', Math.max(0, x(v) - x(0))).attr('height', yi.bandwidth()).attr('fill', t.ser[si].color), ci, si);
          if (o.labels && yi.bandwidth() >= 9 && v) valueLabel(D, g, x(v) + 4, y(ci) + yi(si) + yi.bandwidth() / 2 + 4, v).attr('font-size', Math.min(11, yi.bandwidth()));
        });
      });
      catLabels(D, g, y, lw);
      return { total: total };
    },
  });

  // ---------------------------------------------------------------- 4. Stacked bar
  function stacked(D, pct) {
    const t = D.t, o = D.o, n = t.cats.length;
    const leg = legendFor(D, 14);
    const lw = H.catLabelWidth(D, 210), right = o.labels && !pct ? 64 : 18;
    const pw = Math.max(60, D.w - lw - right - 10), ph = D.h - leg - 34;
    const tot = t.cats.map(function (_, ci) { return H.rowTotal(t, ci); });
    const x = pct ? d3.scaleLinear().domain([0, 100]).range([0, pw]) : H.vScale(Object.assign({}, o, { log: false }), 0, d3.max(tot), [0, pw]);
    const y = band(n, ph, 0.22);
    const g = D.g.append('g').attr('transform', 'translate(' + (lw + 4) + ',' + (leg + 8) + ')');
    H.valueAxis(sub(D, g), x, 'x', pw, ph);
    let total = 0;
    t.values.forEach(function (row, ci) {
      let acc = 0;
      row.forEach(function (v, si) {
        total += v;
        if (!v) return;
        const x0 = x(acc), x1 = x(acc + v);
        H.mark(g.append('rect').attr('x', x0).attr('y', y(ci)).attr('width', Math.max(0, x1 - x0 - 0.5)).attr('height', y.bandwidth()).attr('fill', t.ser[si].color), ci, si);
        if (o.labels && y.bandwidth() >= 12) {
          const txt = D.fmt(v);
          if (H.textW(txt, 11) + 6 < x1 - x0) valueLabel(D, g, (x0 + x1) / 2, y(ci) + y.bandwidth() / 2 + 4, v, 'middle', MSU.palettes.textOn(t.ser[si].color));
        }
        acc += v;
      });
      if (o.labels && !pct && y.bandwidth() >= 8) valueLabel(D, g, x(acc) + 5, y(ci) + y.bandwidth() / 2 + 4, tot[ci]);
    });
    catLabels(D, g, y, lw);
    return { total: total };
  }
  MSU.charts.register({
    id: 'stacked', name: 'Stacked bar', what: 'Each bar split into its parts - the whole and what it is made of.',
    icon: icon('<path d="M4 6h6M10 6h8M4 12h9M13 12h4M4 18h4M8 18h9"/>'),
    series: 'required', log: false, defaults: { measure: 'samples', dim: 'region', series: 'hapMt', topN: 12 },
    draw: function (D) { return stacked(D, false); },
  });
  // ---------------------------------------------------------------- 5. 100% stacked bar
  MSU.charts.register({
    id: 'stacked100', name: '100% stacked bar', what: 'Every bar is 100% - compare the mix, not the size (haplogroup share per region).',
    icon: icon('<path d="M4 6h9M13 6h7M4 12h5M9 12h11M4 18h12M16 18h4"/>'),
    series: 'required', log: false, forceShowAs: 'pctCat', defaults: { measure: 'share', dim: 'region', series: 'hapMt', topN: 12 },
    draw: function (D) { return stacked(D, true); },
  });

  // ---------------------------------------------------------------- 6. Lollipop
  MSU.charts.register({
    id: 'lollipop', name: 'Lollipop', what: 'A thin line and a dot - like a bar, lighter when there are many groups.',
    icon: icon('<path d="M4 6h11M4 12h14M4 18h7"/><circle cx="16" cy="6" r="1.8"/><circle cx="19" cy="12" r="1.8"/><circle cx="12" cy="18" r="1.8"/>'),
    series: 'no', defaults: { measure: 'samples', dim: 'country', topN: 20 },
    draw: function (D) {
      const t = D.t, o = D.o, n = t.cats.length;
      const lw = H.catLabelWidth(D, 230), right = o.labels ? 64 : 18;
      const pw = Math.max(60, D.w - lw - right - 10), ph = D.h - 34;
      const tot = t.cats.map(function (_, ci) { return H.rowTotal(t, ci); });
      const x = H.vScale(o, 0, d3.max(tot), [0, pw]);
      const y = band(n, ph, 0.1);
      const g = D.g.append('g').attr('transform', 'translate(' + (lw + 4) + ',8)');
      H.valueAxis(sub(D, g), x, 'x', pw, ph);
      const r = Math.max(2.5, Math.min(6, y.bandwidth() / 2.2));
      tot.forEach(function (v, ci) {
        const yy = y(ci) + y.bandwidth() / 2;
        g.append('line').attr('x1', x(0)).attr('x2', x(v)).attr('y1', yy).attr('y2', yy).attr('stroke', t.cats[ci].color).attr('stroke-width', 2);
        H.mark(g.append('circle').attr('cx', x(v)).attr('cy', yy).attr('r', r).attr('fill', t.cats[ci].color), ci, 0);
        H.mark(g.append('rect').attr('x', 0).attr('y', y(ci)).attr('width', Math.max(4, x(v) + r)).attr('height', y.bandwidth()).attr('fill', 'transparent'), ci, 0).attr('data-hit', '1');
        if (o.labels && y.bandwidth() >= 8) valueLabel(D, g, x(v) + r + 4, yy + 4, v);
      });
      catLabels(D, g, y, lw);
      return { total: d3.sum(tot) };
    },
  });

  // ---------------------------------------------------------------- 7. Dot plot
  MSU.charts.register({
    id: 'dot', name: 'Dot plot', what: 'One dot per part on each row - see where the parts sit against each other.',
    icon: icon('<path d="M4 6h16M4 12h16M4 18h16" stroke-opacity=".35"/><circle cx="9" cy="6" r="1.8"/><circle cx="15" cy="6" r="1.8"/><circle cx="7" cy="12" r="1.8"/><circle cx="18" cy="12" r="1.8"/><circle cx="12" cy="18" r="1.8"/>'),
    series: 'optional', defaults: { measure: 'words', dim: 'cgroup', series: 'language', topN: 15 },
    draw: function (D) {
      const t = D.t, o = D.o, n = t.cats.length;
      const leg = legendFor(D, 14);
      const lw = H.catLabelWidth(D, 220);
      const pw = Math.max(60, D.w - lw - 28), ph = D.h - leg - 34;
      const max = d3.max(t.values, function (r) { return d3.max(r); });
      const x = H.vScale(o, 0, max, [0, pw]);
      const y = band(n, ph, 0.1);
      const g = D.g.append('g').attr('transform', 'translate(' + (lw + 4) + ',' + (leg + 8) + ')');
      H.valueAxis(sub(D, g), x, 'x', pw, ph);
      const r = Math.max(2.5, Math.min(6, y.bandwidth() / 2.4));
      let total = 0;
      t.values.forEach(function (row, ci) {
        const yy = y(ci) + y.bandwidth() / 2;
        g.append('line').attr('x1', 0).attr('x2', pw).attr('y1', yy).attr('y2', yy).attr('stroke', D.C.grid);
        if (row.length > 1) g.append('line').attr('x1', x(d3.min(row))).attr('x2', x(d3.max(row))).attr('y1', yy).attr('y2', yy).attr('stroke', D.C.muted).attr('stroke-width', 1.5).attr('stroke-opacity', 0.6);
        row.forEach(function (v, si) {
          total += v;
          H.mark(g.append('circle').attr('cx', x(v)).attr('cy', yy).attr('r', r).attr('fill', serColor(t, si, ci)).attr('stroke', D.C.bg).attr('stroke-width', 1), ci, si);
        });
        if (o.labels && row.length === 1 && y.bandwidth() >= 8) valueLabel(D, g, x(row[0]) + r + 4, yy + 4, row[0]);
      });
      catLabels(D, g, y, lw);
      return { total: total };
    },
  });

  // ---------------------------------------------------------------- 8. Dumbbell
  MSU.charts.register({
    id: 'dumbbell', name: 'Dumbbell', what: 'Two dots joined by a line per group - the gap between two parts (e.g. Japanese vs Yoruba).',
    icon: icon('<path d="M7 6h9M5 12h12M9 18h7"/><circle cx="7" cy="6" r="1.8"/><circle cx="16" cy="6" r="1.8"/><circle cx="5" cy="12" r="1.8"/><circle cx="17" cy="12" r="1.8"/><circle cx="9" cy="18" r="1.8"/><circle cx="16" cy="18" r="1.8"/>'),
    series: 'two', defaults: { measure: 'matches', dim: 'cgroup', series: 'language', with: 'hebrew', serA: 'japanese', serB: 'yoruba', showAs: 'rate', topN: 15 },
    draw: function (D) {
      const t = D.t, o = D.o, n = t.cats.length;
      const leg = legendFor(D, 14);
      const lw = H.catLabelWidth(D, 220), right = o.labels ? 54 : 18;
      const pw = Math.max(60, D.w - lw - right - 10), ph = D.h - leg - 34;
      const max = d3.max(t.values, function (r) { return d3.max(r); });
      const x = H.vScale(o, 0, max, [0, pw]);
      const y = band(n, ph, 0.1);
      const g = D.g.append('g').attr('transform', 'translate(' + (lw + 4) + ',' + (leg + 8) + ')');
      H.valueAxis(sub(D, g), x, 'x', pw, ph);
      const r = Math.max(3, Math.min(6.5, y.bandwidth() / 2.2));
      let total = 0;
      t.values.forEach(function (row, ci) {
        const yy = y(ci) + y.bandwidth() / 2;
        const a = row[0] || 0, b = row.length > 1 ? row[1] : 0;
        if (row.length > 1) g.append('line').attr('x1', x(a)).attr('x2', x(b)).attr('y1', yy).attr('y2', yy).attr('stroke', D.C.muted).attr('stroke-width', 3).attr('stroke-opacity', 0.55).attr('stroke-linecap', 'round');
        row.forEach(function (v, si) {
          total += v;
          H.mark(g.append('circle').attr('cx', x(v)).attr('cy', yy).attr('r', r).attr('fill', t.ser[si].color).attr('stroke', D.C.bg).attr('stroke-width', 1.2), ci, si);
        });
        if (o.labels && row.length > 1 && y.bandwidth() >= 8) {
          const hi = Math.max(a, b);
          valueLabel(D, g, x(hi) + r + 4, yy + 4, b - a).text((b - a >= 0 ? '+' : '−') + D.fmt(Math.abs(b - a))).attr('fill', D.C.muted);
        }
      });
      catLabels(D, g, y, lw);
      return { total: total };
    },
  });

  // ---------------------------------------------------------------- 9. Diverging bar
  MSU.charts.register({
    id: 'diverging', name: 'Diverging bar', what: 'One part to the left, the other to the right of a centre line - like a population pyramid.',
    icon: icon('<path d="M12 4v16M12 6H6M12 6h4M12 12H8M12 12h8M12 18h-3M12 18h6"/>'),
    series: 'two', defaults: { measure: 'samples', dim: 'era', series: 'hapMt', serA: 'L', serB: 'H', sort: 'natural', topN: 0 },
    draw: function (D) {
      const t = D.t, o = D.o, n = t.cats.length;
      const lw = H.catLabelWidth(D, 200);
      const pw = Math.max(80, D.w - lw - 28), ph = D.h - 58;
      const max = d3.max(t.values, function (r) { return d3.max(r); }) || 1;
      const x = H.vScale(o, -max, max, [0, pw]);
      const y = band(n, ph, 0.15);
      const g = D.g.append('g').attr('transform', 'translate(' + (lw + 4) + ',30)');
      // side titles
      if (t.ser[0]) g.append('text').attr('x', x(0) - 8).attr('y', -10).attr('text-anchor', 'end').attr('font-size', 12.5).attr('font-weight', 700).attr('fill', t.ser[0].color).text('◀ ' + H.fit(t.ser[0].label, pw / 2 - 20, 12.5));
      if (t.ser[1]) g.append('text').attr('x', x(0) + 8).attr('y', -10).attr('font-size', 12.5).attr('font-weight', 700).attr('fill', t.ser[1].color).text(H.fit(t.ser[1].label, pw / 2 - 20, 12.5) + ' ▶');
      H.valueAxis(Object.assign(sub(D, g), { short: function (v) { return D.short(Math.abs(v)); } }), x, 'x', pw, ph);
      let total = 0;
      t.values.forEach(function (row, ci) {
        const a = row[0] || 0, b = row.length > 1 ? row[1] : 0;
        total += a + b;
        H.mark(g.append('rect').attr('x', x(-a)).attr('y', y(ci)).attr('width', Math.max(0, x(0) - x(-a))).attr('height', y.bandwidth()).attr('fill', t.ser[0] ? t.ser[0].color : D.C.muted), ci, 0);
        if (t.ser[1]) H.mark(g.append('rect').attr('x', x(0)).attr('y', y(ci)).attr('width', Math.max(0, x(b) - x(0))).attr('height', y.bandwidth()).attr('fill', t.ser[1].color), ci, 1);
        if (o.labels && y.bandwidth() >= 9) {
          if (a) valueLabel(D, g, x(-a) - 4, y(ci) + y.bandwidth() / 2 + 4, a, 'end');
          if (b) valueLabel(D, g, x(b) + 4, y(ci) + y.bandwidth() / 2 + 4, b);
        }
      });
      g.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 0).attr('y2', ph).attr('stroke', D.C.text).attr('stroke-width', 1);
      catLabels(D, g, y, lw);
      return { total: total };
    },
  });

  // ---------------------------------------------------------------- 10. Radar
  MSU.charts.register({
    id: 'radar', name: 'Radar', what: 'One spoke per group, one shape per part - compare profiles (3 to 16 groups works best).',
    icon: icon('<path d="M12 3l8 6-3 10H7L4 9z"/><path d="M12 7l4 3-1.5 5h-5L8 10z"/>'),
    series: 'optional', log: false, minCats: 3, defaults: { measure: 'words', dim: 'cgroup', series: 'language', topN: 10 },
    draw: function (D) {
      const t = D.t, o = D.o, n = t.cats.length;
      const leg = legendFor(D, 14);
      const cx = D.w / 2, cy = leg + (D.h - leg) / 2 + 4;
      const R = Math.max(40, Math.min(D.w / 2 - 110, (D.h - leg) / 2 - 34));
      const max = d3.max(t.values, function (r) { return d3.max(r); }) || 1;
      const rs = d3.scaleLinear().domain([0, max]).range([0, R]).nice();
      const ang = function (i) { return -Math.PI / 2 + i * 2 * Math.PI / n; };
      const g = D.g.append('g').attr('transform', 'translate(' + cx + ',' + cy + ')');
      rs.ticks(4).forEach(function (v) {
        if (!v) return;
        const pts = d3.range(n).map(function (i) { return [Math.cos(ang(i)) * rs(v), Math.sin(ang(i)) * rs(v)]; });
        g.append('polygon').attr('points', pts.map(function (p) { return p.join(','); }).join(' ')).attr('fill', 'none').attr('stroke', D.C.grid);
        g.append('text').attr('x', 3).attr('y', -rs(v) - 2).attr('font-size', 10).attr('fill', D.C.muted).text(D.short(v));
      });
      t.cats.forEach(function (c, i) {
        const ex = Math.cos(ang(i)) * R, ey = Math.sin(ang(i)) * R;
        g.append('line').attr('x1', 0).attr('y1', 0).attr('x2', ex).attr('y2', ey).attr('stroke', D.C.grid);
        const lx = Math.cos(ang(i)) * (R + 12), ly = Math.sin(ang(i)) * (R + 12);
        const anchor = Math.abs(lx) < 8 ? 'middle' : lx > 0 ? 'start' : 'end';
        H.mark(g.append('text').attr('x', lx).attr('y', ly + 4).attr('text-anchor', anchor).attr('font-size', 11.5).attr('fill', c.other ? D.C.muted : D.C.text).text(H.fit(c.label, 120, 11.5)), i, -1);
      });
      let total = 0;
      t.ser.forEach(function (s, si) {
        const col = multi(t) ? s.color : MSU.palettes.color(0);
        const pts = t.cats.map(function (_, ci) { const v = t.values[ci][si]; total += v; return [Math.cos(ang(ci)) * rs(v), Math.sin(ang(ci)) * rs(v)]; });
        g.append('polygon').attr('points', pts.map(function (p) { return p.join(','); }).join(' ')).attr('fill', col).attr('fill-opacity', 0.16).attr('stroke', col).attr('stroke-width', 2).attr('pointer-events', 'none');
        pts.forEach(function (p, ci) {
          H.mark(g.append('circle').attr('cx', p[0]).attr('cy', p[1]).attr('r', 4).attr('fill', col).attr('stroke', D.C.bg).attr('stroke-width', 1), ci, si);
          if (o.labels && !multi(t)) g.append('text').attr('x', p[0] + 6).attr('y', p[1] - 6).attr('font-size', 10.5).attr('fill', D.C.text).attr('pointer-events', 'none').text(D.fmt(t.values[ci][si]));
        });
      });
      return { total: total };
    },
  });

  // ---------------------------------------------------------------- 11. Small multiples
  MSU.charts.register({
    id: 'multiples', name: 'Small multiples', what: 'One small chart per part, side by side - easy to spot the odd one out.',
    icon: icon('<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>'),
    series: 'required', maxSeries: 12,
    extra: [{ id: 'cols', label: 'Columns', type: 'number', min: 0, max: 6, def: 0, title: '0 = choose for me' },
      { id: 'same', label: 'Same scale', type: 'check', text: 'all charts use one scale', def: true }],
    defaults: { measure: 'samples', dim: 'region', series: 'hapY', topN: 9 },
    draw: function (D) {
      const t = D.t, o = D.o, n = t.cats.length, m = t.ser.length;
      let cols = o.cols || Math.max(1, Math.min(m, Math.round(Math.sqrt(m * (D.w / Math.max(1, D.h)) / 1.3))));
      cols = Math.min(cols, m);
      const rows = Math.ceil(m / cols);
      const gap = 14, pw = (D.w - 20 - gap * (cols - 1)) / cols, phh = (D.h - 10 - gap * (rows - 1)) / rows;
      const globalMax = d3.max(t.values, function (r) { return d3.max(r); });
      let total = 0;
      t.ser.forEach(function (s, si) {
        const col = si % cols, row = Math.floor(si / cols);
        const g = D.g.append('g').attr('transform', 'translate(' + (10 + col * (pw + gap)) + ',' + (4 + row * (phh + gap)) + ')');
        g.append('rect').attr('width', pw).attr('height', phh).attr('rx', 6).attr('fill', 'none').attr('stroke', D.C.line);
        g.append('text').attr('x', 8).attr('y', 16).attr('font-size', 12.5).attr('font-weight', 700).attr('fill', s.color).text(H.fit(s.label, pw - 16, 12.5));
        const lw = Math.min(pw * 0.38, 8 + d3.max(t.cats, function (c) { return H.textW(c.label, 10.5); }));
        const iw = Math.max(20, pw - lw - 16 - (o.labels ? 34 : 6)), ih = Math.max(10, phh - 28 - 8);
        const max = o.same ? globalMax : d3.max(t.values, function (r) { return r[si]; });
        const x = H.vScale(o, 0, max, [0, iw]);
        const y = band(n, ih, 0.15);
        const ig = g.append('g').attr('transform', 'translate(' + (lw + 6) + ',26)');
        t.cats.forEach(function (c, ci) {
          const v = t.values[ci][si];
          total += v;
          ig.append('line').attr('x1', 0).attr('x2', iw).attr('y1', y(ci) + y.bandwidth() / 2).attr('y2', y(ci) + y.bandwidth() / 2).attr('stroke', D.C.grid);
          H.mark(ig.append('rect').attr('x', x(0)).attr('y', y(ci)).attr('width', Math.max(0, x(v) - x(0))).attr('height', y.bandwidth()).attr('fill', s.color), ci, si);
          if (y.bandwidth() >= 7) ig.append('text').attr('x', -5).attr('y', y(ci) + y.bandwidth() / 2 + 3.5).attr('text-anchor', 'end').attr('font-size', Math.min(10.5, y.bandwidth())).attr('fill', D.C.muted).text(H.fit(c.label, lw - 6, 10.5));
          if (o.labels && y.bandwidth() >= 8 && v) ig.append('text').attr('x', x(v) + 3).attr('y', y(ci) + y.bandwidth() / 2 + 3.5).attr('font-size', Math.min(10, y.bandwidth())).attr('fill', D.C.text).attr('pointer-events', 'none').text(D.short(v));
        });
      });
      return { total: total };
    },
  });

  // ---------------------------------------------------------------- 12. Word cloud
  MSU.charts.register({
    id: 'cloud', name: 'Word cloud', what: 'The names themselves, sized by their number - a quick feel, not for exact comparison.',
    icon: icon('<path d="M4 9h7M13 9h7M6 13h12M5 17h5M12 17h7" stroke-width="2.2"/>'),
    series: 'no', log: false,
    extra: [{ id: 'maxFont', label: 'Biggest word', type: 'number', min: 20, max: 96, step: 2, def: 54, title: 'font size of the biggest word (px)' }],
    defaults: { measure: 'samples', dim: 'population', topN: 60 },
    draw: function (D) {
      const t = D.t, o = D.o;
      const tot = t.cats.map(function (_, ci) { return H.rowTotal(t, ci); });
      const order = tot.map(function (_, i) { return i; }).sort(function (a, b) { return tot[b] - tot[a]; });
      const max = d3.max(tot) || 1;
      const fs = d3.scaleSqrt().domain([0, max]).range([10, o.maxFont || 54]);
      const W = D.w - 20, Hh = D.h - 14;
      const placed = [];
      const overlaps = function (b) {
        if (b.x < 0 || b.y < 0 || b.x + b.w > W || b.y + b.h > Hh) return true;
        for (let i = 0; i < placed.length; i++) { const p = placed[i]; if (b.x < p.x + p.w && b.x + b.w > p.x && b.y < p.y + p.h && b.y + b.h > p.y) return true; }
        return false;
      };
      const g = D.g.append('g').attr('transform', 'translate(10,6)');
      let total = 0, notFit = 0;
      order.forEach(function (ci, k) {
        const c = t.cats[ci], v = tot[ci];
        const label = c.label + (o.labels ? '  ' + D.fmt(v) : '');
        let size = fs(v), spot = null;
        while (!spot && size >= 9) {
          const w = H.textW(label, size, size > 22) + 4, h = size * 1.08;
          for (let s = 0; s < 3000 && !spot; s++) {
            const a = 0.32 * s, r = 2.2 * a;
            const b = { x: W / 2 + r * Math.cos(a + k) * 1.4 - w / 2, y: Hh / 2 + r * Math.sin(a + k) * 0.8 - h / 2, w: w, h: h };
            if (!overlaps(b)) spot = b;
          }
          if (!spot) size *= 0.85;
        }
        if (!spot) { notFit++; return; }
        placed.push(spot);
        total += v;
        const tx = H.mark(g.append('text').attr('x', spot.x + 2).attr('y', spot.y + spot.h * 0.8).attr('font-size', size).attr('font-weight', size > 22 ? 700 : 400)
          .attr('fill', c.other ? D.C.muted : c.color), ci, 0);
        tx.append('tspan').text(c.label);
        if (o.labels) tx.append('tspan').attr('fill', D.C.muted).attr('font-size', Math.max(9, size * 0.45)).attr('font-weight', 400).text('  ' + D.fmt(v));
      });
      if (notFit) g.append('text').attr('x', W).attr('y', Hh).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', D.C.muted).text(notFit + ' did not fit - lower Top N or Biggest word');
      return { total: total, notFit: notFit };
    },
  });

  void sumAll;
})();
