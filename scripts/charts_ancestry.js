// MeeStory U - charts_ancestry.js: Ancestry bars, PCA scatter and the Chance check histogram (MeeStory U v09).
//   The data side (CSV loader, kinds 'ancestry', 'pca', 'chancehist') is in ancestry.js.
// Each draw(D) returns { total, check } - total = what it drew (the self test compares it with the Table view),
// check = numbers for the self test (ancestry: how far a bar's parts are from 100%).
// Marks carry data-n: Ancestry = one per sample bar + one per population name; PCA = one per dot + one per population name;
// histogram = one per bar + the real-count line + the chance line.
(function () {
  'use strict';
  const MSU = window.MSU;
  const H = MSU.charts.H;
  const pal = MSU.palettes;
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }
  function sub(D, g) { return Object.assign({}, D, { g: g }); }

  // ---------------------------------------------------------------- 1. Ancestry bars (the striped DNA chart)
  MSU.charts.register({
    id: 'admix', name: 'Ancestry bars', group: 'Ancestry', kind: 'ancestry',
    what: 'One thin bar per sample, its ancestry parts stacked to 100%, grouped by population - from a CSV of published results.',
    icon: '<path d="M4 4v16M7 4v16M10 4v16M14 4v16M17 4v16M20 4v16" stroke-width="2.4"/><path d="M3 11h8M13 8h8M13 15h8"/>',
    toggles: {},
    draw: function (D) {
      const t = D.t, o = D.o, N = t.items.length, G = t.groups.length, K = t.comps.length;
      const leg = H.legend(D, t.comps.map(function (c) { return { label: c.name, color: c.color }; }), 14, 14, D.w - 28);
      const left = 44, right = 14;
      const pw = Math.max(80, D.w - left - right);
      const gap = G > 1 ? Math.min(6, Math.max(1, pw * 0.12 / (G - 1))) : 0;
      const bw = Math.max(0.05, (pw - gap * (G - 1)) / Math.max(1, N));
      // population names under their bars (turned when the group is narrow)
      const span = function (g) { return g.count * bw; };
      const turn = t.groups.some(function (g) { return H.textW(g.pop, 11) > span(g) - 4; });
      const maxLab = d3.max(t.groups, function (g) { return H.textW(g.pop, 11); }) || 0;
      const bottom = turn ? Math.min(120, maxLab * 0.72 + 18) : 24;
      const top = leg + 8;
      const ph = Math.max(60, D.h - top - bottom - 6);
      const y = d3.scaleLinear().domain([0, 1]).range([ph, 0]);
      const g = D.g.append('g').attr('transform', 'translate(' + left + ',' + top + ')');
      [0, 0.25, 0.5, 0.75, 1].forEach(function (v) {
        g.append('line').attr('x1', -4).attr('x2', 0).attr('y1', y(v)).attr('y2', y(v)).attr('stroke', D.C.muted);
        g.append('text').attr('x', -7).attr('y', y(v) + 4).attr('text-anchor', 'end').attr('font-size', 10.5).attr('fill', D.C.muted).text(Math.round(v * 100) + '%');
      });
      // where each bar starts
      const xs = new Float64Array(N);
      t.groups.forEach(function (gr, gi) { for (let k = 0; k < gr.count; k++) xs[gr.start + k] = gi * gap + (gr.start + k) * bw; });
      // one path per part (thousands of bars stay fast), then an invisible box per bar for hover / click
      const paths = t.comps.map(function () { return []; });
      let sumErr = 0, pxErr = 0;
      const w = bw.toFixed(3);
      for (let i = 0; i < N; i++) {
        const r = t.P.rows[t.items[i].r];
        let acc = 0;
        for (let j = 0; j < K; j++) {
          const v = r.vals[j];
          if (v > 0) { const y1 = y(acc + v), y0 = y(acc); paths[j].push('M' + xs[i].toFixed(2) + ',' + y1.toFixed(2) + 'h' + w + 'V' + y0.toFixed(2) + 'h-' + w + 'Z'); }
          acc += v;
        }
        sumErr = Math.max(sumErr, Math.abs(acc - 1));
        pxErr = Math.max(pxErr, Math.abs(y(acc) - y(1)));
      }
      paths.forEach(function (p, j) { if (p.length) g.append('path').attr('d', p.join('')).attr('fill', t.comps[j].color).attr('shape-rendering', bw < 3 ? 'crispEdges' : null).attr('pointer-events', 'none'); });
      const hw = Math.max(bw, 1);
      for (let i = 0; i < N; i++) g.append('rect').attr('x', xs[i]).attr('y', 0).attr('width', hw).attr('height', ph).attr('fill', 'transparent').attr('pointer-events', 'all').attr('data-n', i).style('cursor', 'pointer');
      // population names (+ a thin line under each group)
      t.groups.forEach(function (gr, gi) {
        const x0 = xs[gr.start], x1 = x0 + span(gr), xm = (x0 + x1) / 2;
        g.append('line').attr('x1', x0).attr('x2', x1).attr('y1', ph + 3).attr('y2', ph + 3).attr('stroke', gr.color).attr('stroke-width', 2.5);
        const lab = g.append('text').attr('font-size', 11).attr('fill', D.C.text).attr('data-n', N + gi).style('cursor', 'pointer');
        if (turn) lab.attr('transform', 'translate(' + (xm + 3) + ',' + (ph + 14) + ') rotate(-40)').attr('text-anchor', 'end').text(H.fit(gr.pop, 140, 11));
        else lab.attr('x', xm).attr('y', ph + 17).attr('text-anchor', 'middle').text(H.fit(gr.pop, Math.max(20, span(gr)), 11));
        if (o.labels && span(gr) > 34) g.append('text').attr('x', xm).attr('y', -4).attr('text-anchor', 'middle').attr('font-size', 10).attr('fill', D.C.muted).attr('pointer-events', 'none').text(nf(gr.count));
      });
      return { total: N, check: { sumErr: sumErr, pxErr: pxErr, bars: N, groups: G, parts: K } };
    },
  });

  // ---------------------------------------------------------------- 2. PCA scatter
  MSU.charts.register({
    id: 'pca', name: 'PCA scatter', group: 'Ancestry', kind: 'pca',
    what: 'Each sample as a dot at its PC coordinates, coloured by population - click a dot to see it on the map.',
    icon: '<circle cx="6" cy="16" r="1.6"/><circle cx="9" cy="13" r="1.6"/><circle cx="8" cy="18" r="1.6"/><circle cx="16" cy="8" r="1.6"/><circle cx="18" cy="6" r="1.6"/><circle cx="15" cy="5" r="1.6"/><path d="M3 21h18M3 21V3"/>',
    toggles: { highlight: true },
    draw: function (D) {
      const t = D.t, o = D.o, N = t.pts.length, G = t.groups.length;
      const byN = t.groups.map(function (gr, gi) { return gi; }).sort(function (a, b) { return t.groups[b].count - t.groups[a].count; });
      const legItems = byN.slice(0, 14).map(function (gi) { const gr = t.groups[gi]; return { label: gr.pop + ' (' + nf(gr.count) + ')', color: gr.color }; });
      let leg = H.legend(D, legItems, 14, 14, D.w - 28);
      if (G > 14) { D.g.append('text').attr('x', 14).attr('y', 14 + leg).attr('font-size', 11).attr('fill', D.C.muted).text('… and ' + (G - 14) + ' more populations (hover a dot)'); leg += 16; }
      const left = 58, right = 18, bottom = 40, top = leg + 8;
      const pw = Math.max(80, D.w - left - right), ph = Math.max(60, D.h - top - bottom);
      const pad = function (e) { const d = (e[1] - e[0]) || 1; return [e[0] - d * 0.05, e[1] + d * 0.05]; };
      const x = d3.scaleLinear().domain(pad(d3.extent(t.pts, function (p) { return p.x; }))).range([0, pw]).nice();
      const y = d3.scaleLinear().domain(pad(d3.extent(t.pts, function (p) { return p.y; }))).range([ph, 0]).nice();
      const g = D.g.append('g').attr('transform', 'translate(' + left + ',' + top + ')');
      const lin = Object.assign({}, D, { o: Object.assign({}, o, { log: false }) });
      H.valueAxis(sub(lin, g), x, 'x', pw, ph);
      H.valueAxis(sub(lin, g), y, 'y', ph, pw);
      if (x.domain()[0] < 0 && x.domain()[1] > 0) g.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 0).attr('y2', ph).attr('stroke', D.C.muted).attr('stroke-dasharray', '3 3');
      if (y.domain()[0] < 0 && y.domain()[1] > 0) g.append('line').attr('x1', 0).attr('x2', pw).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', D.C.muted).attr('stroke-dasharray', '3 3');
      g.append('text').attr('x', pw / 2).attr('y', ph + 32).attr('text-anchor', 'middle').attr('font-size', 12).attr('font-weight', 600).attr('fill', D.C.text).text(t.xName);
      g.append('text').attr('transform', 'translate(' + (-44) + ',' + (ph / 2) + ') rotate(-90)').attr('text-anchor', 'middle').attr('font-size', 12).attr('font-weight', 600).attr('fill', D.C.text).text(t.yName);
      const r = N > 4000 ? 2 : N > 1000 ? 2.6 : 3.6;
      t.pts.forEach(function (p, i) {
        g.append('circle').attr('cx', x(p.x)).attr('cy', y(p.y)).attr('r', r).attr('fill', t.groups[p.g].color).attr('fill-opacity', 0.82)
          .attr('stroke', D.C.bg).attr('stroke-width', N > 1000 ? 0.3 : 0.7).attr('data-n', i).style('cursor', 'pointer');
      });
      if (o.labels && G <= 30) t.groups.forEach(function (gr, gi) {
        g.append('text').attr('x', x(gr.cx)).attr('y', y(gr.cy) - 6).attr('text-anchor', 'middle').attr('font-size', 11.5).attr('font-weight', 700)
          .attr('fill', gr.color === '#1A1A1A' ? D.C.text : gr.color).attr('stroke', D.C.bg).attr('stroke-width', 3).attr('paint-order', 'stroke')
          .attr('data-n', N + gi).style('cursor', 'pointer').text(H.fit(gr.pop, 160, 11.5));
      });
      return { total: N, check: { points: N, groups: G, xi: t.xi, yi: t.yi } };
    },
  });

  // ---------------------------------------------------------------- 3. Chance check histogram
  MSU.charts.register({
    id: 'chancehist', name: 'Chance histogram', group: 'Ancestry', kind: 'chancehist',
    what: 'The chance check as a picture: the shuffles as bars, the real word lists as a marked line.',
    icon: '<path d="M4 20V14M8 20V9M12 20V6M16 20V10M20 20V16"/><path d="M18 3v18" stroke-dasharray="2 2"/>',
    toggles: {},
    draw: function (D) {
      const t = D.t, o = D.o, r = t.r, L = t.bins;
      const left = 54, right = 18, bottom = 40, top = 34;
      const pw = Math.max(80, D.w - left - right), ph = Math.max(60, D.h - top - bottom);
      const x = d3.scaleBand().domain(d3.range(L)).range([0, pw]).paddingInner(L > 60 ? 0.05 : 0.15).paddingOuter(0.1);
      const yv = d3.scaleLinear().domain([0, d3.max(t.hist) || 1]).range([ph, 0]).nice();
      const g = D.g.append('g').attr('transform', 'translate(' + left + ',' + top + ')');
      const lin = Object.assign({}, D, { o: Object.assign({}, o, { log: false }) });
      H.valueAxis(sub(lin, g), yv, 'y', ph, pw);
      const barCol = pal.color(1), realCol = '#D9534F';
      let total = 0;
      t.hist.forEach(function (v, c) {
        total += v;
        if (v) g.append('rect').attr('x', x(c)).attr('y', yv(v)).attr('width', x.bandwidth()).attr('height', Math.max(0, yv(0) - yv(v))).attr('rx', 1.5).attr('fill', barCol).attr('fill-opacity', 0.85)
          .attr('data-n', c).style('cursor', 'pointer');
        if (o.labels && v && x.bandwidth() >= 22) g.append('text').attr('x', x(c) + x.bandwidth() / 2).attr('y', yv(v) - 4).attr('text-anchor', 'middle').attr('font-size', 10).attr('fill', D.C.muted).attr('pointer-events', 'none').text(nf(v));
      });
      // count labels along the bottom (not every one when crowded)
      const every = Math.max(1, Math.ceil(L / Math.max(1, Math.floor(pw / 34))));
      for (let c = 0; c < L; c += every) g.append('text').attr('x', x(c) + x.bandwidth() / 2).attr('y', ph + 15).attr('text-anchor', 'middle').attr('font-size', 10.5).attr('fill', D.C.muted).text(c);
      g.append('text').attr('x', pw / 2).attr('y', ph + 32).attr('text-anchor', 'middle').attr('font-size', 11.5).attr('fill', D.C.text).text('Matches in a shuffle (' + nf(r.runs) + ' shuffles of ' + nf(r.n) + ' meanings, seed 1)');
      const xAt = function (v) { return x(0) + x.bandwidth() / 2 + v * x.step(); };
      // chance level (the shuffles' average)
      const xm = xAt(r.mean);
      g.append('line').attr('x1', xm).attr('x2', xm).attr('y1', -6).attr('y2', ph).attr('stroke', D.C.text).attr('stroke-width', 1.5).attr('stroke-dasharray', '5 4').attr('data-n', L + 1).style('cursor', 'pointer');
      // the real lists
      const xr = xAt(r.observed);
      g.append('rect').attr('x', xr - 6).attr('y', -22).attr('width', 12).attr('height', ph + 22).attr('fill', 'transparent').attr('data-n', L).style('cursor', 'pointer');
      g.append('line').attr('x1', xr).attr('x2', xr).attr('y1', -16).attr('y2', ph).attr('stroke', realCol).attr('stroke-width', 3).attr('pointer-events', 'none');
      const right1 = xr > pw * 0.62;
      g.append('text').attr('x', xr + (right1 ? -7 : 7)).attr('y', -6).attr('text-anchor', right1 ? 'end' : 'start').attr('font-size', 12).attr('font-weight', 700).attr('fill', realCol)
        .attr('stroke', D.C.bg).attr('stroke-width', 3).attr('paint-order', 'stroke').attr('pointer-events', 'none').text('Real lists: ' + nf(r.observed));
      const right2 = xm > pw * 0.62;
      g.append('text').attr('x', xm + (right2 ? -7 : 7)).attr('y', 12).attr('text-anchor', right2 ? 'end' : 'start').attr('font-size', 11).attr('fill', D.C.text)
        .attr('stroke', D.C.bg).attr('stroke-width', 3).attr('paint-order', 'stroke').attr('pointer-events', 'none').text('chance ≈ ' + r.mean.toFixed(1));
      D.g.append('text').attr('x', D.w - 14).attr('y', 18).attr('text-anchor', 'end').attr('font-size', 11.5).attr('fill', D.C.muted)
        .text(H.fit((Math.round(r.p * 1000) / 10) + '% of the shuffles as good or better · ' + (r.verdict ? r.verdict.level : ''), D.w * 0.6, 11.5));
      return { total: total, check: { bars: L, runs: r.runs, observed: r.observed, xReal: xr } };
    },
  });
})();
