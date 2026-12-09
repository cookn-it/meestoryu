// MeeStory U - yvsmt.js (v18): the "Y-DNA vs mtDNA" chart (E: "like Genes vs languages, with a Play / slider like on the
//   map page, showing them both in action at the same time").
//   Per region and time step (the Journey's 14 steps): the main Y-DNA haplogroups (the father's line) and the main mtDNA
//   haplogroups (the mother's line) of the ancient samples, on two maps side by side - or on one map, Y inside and mt as a
//   ring. One shared time slider moves both: ▶ Play (oldest first), ◀ Reverse, ⏮ ⏭ one step, the speed = the Map's
//   speed setting (0.09× - 4×). "In this step" or "Up to this step" (everything so far piles up).
//   Under the maps: per region, how many samples have a Y call and how many an mt call in the step (women have no Y).
//   Kind 'yvsmt' (MSU.charts.kind) + chart 'yvsmt' (group 'Connections'). MSU.yvsmt = Play / step for the page + the self test.
(function () {
  'use strict';
  const MSU = window.MSU;
  const CD = MSU.chartdata;
  const H = MSU.charts.H;
  const el = function () { return MSU.el.apply(null, arguments); };
  const PARTS = 5;
  const MIN_SAMPLES = 1;
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
  function bins() { return MSU.journey.BINS; }
  function binLabel(b) { return b < 0 ? 'all times' : MSU.journey.binLabel(b); }
  function regionsList() { return MSU.scope.REGIONS.filter(function (r) { return r.id !== 'all'; }); }
  function pctS(v) { return v === null || v === undefined ? '–' : Math.round(v * 100) + '%'; }

  // ---------------------------------------------------------------- counting (once per scope + level)
  // q = { level, scope } -> { regs: [{ id, name, y: [Map per bin], mt: [Map per bin], ny: [n per bin], nm, ns, recs: [[i] per bin] }], steps: [bins with samples] }
  async function build(q) {
    const out = { kind: 'yvsmt', missing: '', note: [], level: q.level, regs: [], steps: [], noDate: 0, noPlace: 0 };
    const s = JSON.parse(JSON.stringify(q.scope || MSU.scope.get()));
    s.region = 'all'; s.fromBP = null; s.toBP = null; // the slider is the time here (the scope's time range is not used)
    const ctx = { kind: 'samples', level: q.level };
    const r = await CD.records({ measure: 'samples', scope: s }, ctx);
    if (r.missing) { out.missing = r.missing; return out; }
    if (s.dataset !== 'all' && s.dataset !== 'aadr') { out.missing = 'The scope looks at another dataset.'; return out; }
    const NB = bins().length;
    const dimY = CD.DIMS.hapY, dimM = CD.DIMS.hapMt;
    const byReg = new Map();
    regionsList().forEach(function (R) {
      const e = { id: R.id, name: R.name, y: [], mt: [], ny: new Array(NB).fill(0), nm: new Array(NB).fill(0), ns: new Array(NB).fill(0), recs: [] };
      for (let b = 0; b < NB; b++) { e.y.push(new Map()); e.mt.push(new Map()); e.recs.push([]); }
      byReg.set(R.id, e);
    });
    const C = ctx.cols, set = ctx.set;
    const seen = new Array(NB).fill(0);
    r.list.forEach(function (i) {
      const row = set.rows[i];
      const reg = MSU.scope.regionOf(row[C.lat], row[C.lon]);
      if (!reg || !byReg.has(reg)) { out.noPlace++; return; }
      const bp = row[C.modern] ? 0 : row[C.bp];
      const b = MSU.journey.binOf(bp === null || bp === undefined || bp === '' ? NaN : Number(bp));
      if (b < 0) { out.noDate++; return; }
      const ky = CD.keyOf(dimY, i, ctx, q.level), km = CD.keyOf(dimM, i, ctx, q.level);
      if (!ky && !km) return;
      const e = byReg.get(reg);
      if (ky) { e.y[b].set(ky, (e.y[b].get(ky) || 0) + 1); e.ny[b]++; }
      if (km) { e.mt[b].set(km, (e.mt[b].get(km) || 0) + 1); e.nm[b]++; }
      e.ns[b]++; e.recs[b].push(i);
      seen[b]++;
    });
    out.regs = Array.from(byReg.values());
    out.steps = seen.map(function (n, b) { return n ? b : -1; }).filter(function (b) { return b >= 0; });
    out.ctx = ctx;
    if (!out.steps.length) out.missing = 'No dated + placed samples with a Y or mt haplogroup in this scope.';
    if (out.noDate) out.note.push(nf(out.noDate) + ' samples have no date (not shown)');
    return out;
  }

  // ---------------------------------------------------------------- one time step (or all, or up to it)
  function mergeMaps(list) { const m = new Map(); list.forEach(function (x) { x.forEach(function (v, k) { m.set(k, (m.get(k) || 0) + v); }); }); return m; }
  function parts(map, tree, level) {
    const dim = tree === 'y' ? CD.DIMS.hapY : CD.DIMS.hapMt;
    let tot = 0;
    map.forEach(function (v) { tot += v; });
    const all = Array.from(map.entries()).sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); });
    const top = all.slice(0, PARTS).map(function (e) { return { key: e[0], label: e[0], n: e[1], share: tot ? e[1] / tot : 0, color: dim.color(e[0], { level: level }) }; });
    const rest = all.slice(PARTS);
    if (rest.length) {
      const n = rest.reduce(function (s, e) { return s + e[1]; }, 0);
      top.push({ key: '__other', label: 'Other (' + rest.length + ')', n: n, share: tot ? n / tot : 0, color: CD.otherColor() });
    }
    return top;
  }
  // which bins a step covers: -1 = all; cumulative = every bin up to it
  function binsFor(step, cumulative) {
    const NB = bins().length;
    const out = [];
    for (let b = 0; b < NB; b++) if (step < 0 || b === step || (cumulative && b < step)) out.push(b);
    return out;
  }
  function shape(B, o) {
    const step = Number(o.step);
    const out = { kind: 'yvsmt', unit: 'samples', missing: B.missing, note: (B.note || []).slice(), total: 0, empty: false, regs: [], layout: o.layout, level: B.level,
      step: isNaN(step) ? -1 : step, cumulative: !!o.cumulative, steps: (B.steps || []).slice(), stepText: '', dimName: 'Y-DNA vs mtDNA by region' };
    if (out.missing) return out;
    if (out.step >= bins().length) out.step = -1;
    const bs = binsFor(out.step, out.cumulative);
    out.stepText = out.step < 0 ? 'all times' : (out.cumulative ? 'up to ' : '') + binLabel(out.step);
    B.regs.forEach(function (R) {
      const sum = function (a) { return bs.reduce(function (s, b) { return s + a[b]; }, 0); };
      const ns = sum(R.ns);
      if (ns < MIN_SAMPLES) return;
      const y = mergeMaps(bs.map(function (b) { return R.y[b]; })), mt = mergeMaps(bs.map(function (b) { return R.mt[b]; }));
      const recs = [];
      bs.forEach(function (b) { R.recs[b].forEach(function (i) { recs.push(i); }); });
      out.regs.push({ id: R.id, name: R.name, ns: ns, ny: sum(R.ny), nm: sum(R.nm), hapY: parts(y, 'y', B.level), hapMt: parts(mt, 'mt', B.level), recs: recs });
      out.total += ns;
    });
    out.empty = !out.regs.length;
    out.ny = out.regs.reduce(function (s, R) { return s + R.ny; }, 0);
    out.nm = out.regs.reduce(function (s, R) { return s + R.nm; }, 0);
    out.note.push('Y-DNA = the father\'s line (only men carry a Y), mtDNA = the mother\'s line (everyone). A region where the two mixes differ a lot is a reason to look closer (men and women may have moved differently), not proof.');
    return out;
  }

  // ---------------------------------------------------------------- Play / step (the chart page)
  const P = { timer: 0, dir: 1, api: null, ui: null };
  function opts() { return MSU.charts.options(); }
  function onPage() { return MSU.charts.isActive() && MSU.charts.get().id === 'yvsmt'; }
  function steps() { const t = MSU.charts.test.shaped(); return t && t.kind === 'yvsmt' && t.steps ? t.steps : []; }
  function setStep(b) {
    MSU.charts.setOption('step', b);
    MSU.charts.redraw();
    syncUi();
  }
  function stepMs() { return MSU.journey.stepMs(); }
  function stop() {
    if (P.timer) { clearTimeout(P.timer); P.timer = 0; }
    syncUi();
  }
  function play(dir) {
    const st = steps();
    if (!st.length) return false;
    stop();
    P.dir = dir < 0 ? -1 : 1;
    // like the Map: Play starts at the oldest step, Reverse at the newest
    setStep(st[P.dir > 0 ? 0 : st.length - 1]);
    const tick = function () {
      if (!onPage()) { P.timer = 0; syncUi(); return; }
      const s2 = steps();
      const j = s2.indexOf(Number(opts().step)) + P.dir;
      if (j < 0 || j >= s2.length) { P.timer = 0; syncUi(); return; } // stops on the last step (it stays showing)
      setStep(s2[j]);
      P.timer = setTimeout(tick, stepMs());
    };
    P.timer = setTimeout(tick, stepMs());
    syncUi();
    return true;
  }
  function stepBy(n) {
    const st = steps();
    if (!st.length) return -1;
    const cur = Number(opts().step);
    let k = st.indexOf(cur);
    if (k < 0) k = n > 0 ? -1 : st.length;
    k = MSU.clamp(k + n, 0, st.length - 1);
    setStep(st[k]);
    return st[k];
  }
  function syncUi() {
    const u = P.ui;
    if (!u || !u.wrap.isConnected) return;
    const st = steps(), cur = Number(opts().step);
    u.range.max = String(Math.max(0, st.length));
    const k = st.indexOf(cur);
    u.range.value = String(k < 0 ? st.length : k); // the right end = all times
    u.label.textContent = cur < 0 || k < 0 ? 'All times' : (opts().cumulative ? 'Up to ' : '') + binLabel(cur);
    u.play.textContent = P.timer && P.dir > 0 ? '⏸' : '▶';
    u.play.title = P.timer && P.dir > 0 ? 'Pause' : 'Play - oldest step first';
    u.rev.textContent = P.timer && P.dir < 0 ? '⏸' : '◀';
    u.rev.title = P.timer && P.dir < 0 ? 'Pause' : 'Reverse - newest step first';
    u.play.setAttribute('aria-label', u.play.title); u.rev.setAttribute('aria-label', u.rev.title);
  }
  function timeBar() {
    const range = el('input', { type: 'range', id: 'ch-ym-step', min: '0', max: '14', step: '1', 'aria-label': 'Time step (the right end = all times)',
      oninput: function () { stop(); const st = steps(); const k = Number(range.value); setStep(k >= st.length ? -1 : st[k]); } });
    const label = el('span', { class: 'ym-step', id: 'ch-ym-label' }, '');
    const btn = function (txt, id, title, fn) { return el('button', { type: 'button', class: 'btn small ym-btn', id: id, title: title, 'aria-label': title, onclick: fn }, txt); };
    const rev = btn('◀', 'ch-ym-rev', 'Reverse - newest step first', function () { if (P.timer && P.dir < 0) stop(); else play(-1); });
    const playB = btn('▶', 'ch-ym-play', 'Play - oldest step first', function () { if (P.timer && P.dir > 0) stop(); else play(1); });
    const speed = el('select', { id: 'ch-ym-speed', 'aria-label': 'Speed (the Map\'s speed setting)', title: 'Speed - the same setting as the Map, Journey and Flows',
      onchange: function () { const o = Object.assign({}, MSU.settings.get('map') || {}); o.speed = Number(speed.value); MSU.settings.set('map', o); } });
    (MSU.map.SPEEDS || [0.09, 0.1, 0.3, 0.5, 1, 2, 4]).forEach(function (v) { speed.appendChild(el('option', { value: String(v) }, v + '×')); });
    speed.value = String(Number((MSU.settings.get('map') || {}).speed) || 1);
    const wrap = el('div', { class: 'ym-time' },
      el('div', { class: 'ch-inl ym-row' },
        btn('⏮', 'ch-ym-back', 'One step back (,)', function () { stepBy(-1); }), rev, playB, btn('⏭', 'ch-ym-fwd', 'One step forward (.)', function () { stepBy(1); }), speed),
      range, label);
    P.ui = { wrap: wrap, range: range, label: label, play: playB, rev: rev };
    setTimeout(syncUi, 0);
    return wrap;
  }
  // , and . step while the chart page shows this chart (like the map)
  document.addEventListener('keydown', function (ev) {
    if ((ev.key !== ',' && ev.key !== '.') || ev.ctrlKey || ev.altKey || ev.metaKey || !onPage()) return;
    const tag = (ev.target && ev.target.tagName) || '';
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag) && ev.target.type !== 'range') return;
    ev.preventDefault();
    stepBy(ev.key === '.' ? 1 : -1);
  });

  // ---------------------------------------------------------------- the kind
  function regionTip(t, R) {
    let h = '<b>' + esc(R.name) + '</b> · ' + esc(t.stepText) + ' · ' + nf(R.ns) + ' samples';
    h += '<br>Y-DNA (' + nf(R.ny) + '): ' + (R.hapY.slice(0, 3).map(function (p) { return esc(p.label) + ' ' + pctS(p.share); }).join(', ') || 'none');
    h += '<br>mtDNA (' + nf(R.nm) + '): ' + (R.hapMt.slice(0, 3).map(function (p) { return esc(p.label) + ' ' + pctS(p.share); }).join(', ') || 'none');
    return h + '<br><span class="muted">Click = the shares in the records · right-click = Glow</span>';
  }
  function partRow(x) {
    return el('div', { class: 'ch-r' }, el('i', { class: 'ch-sw', style: 'background:' + x.color }), el('b', null, x.label), el('span', { class: 'muted' }, ' ' + x.what + ' · ' + nf(x.n) + ' · ' + pctS(x.share)));
  }
  MSU.charts.kind({
    id: 'yvsmt',
    defaults: { level: 1, layout: 'side', step: -1, cumulative: false, labels: true },
    rows: ['time', 'level', 'cumulative', 'layout', 'labels'],
    controls: [
      { id: 'time', label: 'Time', make: function (d, o, M, api) { P.api = api; return timeBar(); } },
      { id: 'level', label: 'Haplogroup level', make: function (d, o, M, api) { return MSU.charts.ui.select([1, 2].map(function (n) { return [String(n), n === 1 ? '1 - main letter' : '2']; }), String(o.level), function (v) { api.setOpt('level', Number(v)); api.refresh(); }, 'ch-level'); } },
      { id: 'cumulative', label: 'Samples', make: function (d, o, M, api) { return MSU.charts.ui.select([['step', 'In this time step only'], ['upto', 'Up to this time step (piling up)']], o.cumulative ? 'upto' : 'step', function (v) { api.setOpt('cumulative', v === 'upto'); api.redraw(); syncUi(); }, 'ch-cumulative'); } },
      { id: 'layout', label: 'Maps', make: function (d, o, M, api) { return MSU.charts.ui.select([['side', 'Side by side (Y left, mt right)'], ['overlay', 'Overlaid (inner = Y, ring = mt)']], o.layout, function (v) { api.setOpt('layout', v); api.redraw(); }, 'ch-layout'); } },
    ],
    fix: function (o) {
      o.level = MSU.clamp(Math.round(Number(o.level) || 1), 1, 2);
      if (o.layout !== 'overlay') o.layout = 'side';
      o.step = Math.round(Number(o.step));
      if (isNaN(o.step) || o.step < -1 || o.step >= bins().length) o.step = -1;
      o.cumulative = !!o.cumulative;
    },
    query: function (o) { return { level: o.level }; },
    build: build,
    shape: shape,
    tip: function (t, n) { const R = t.regs[n]; return R ? regionTip(t, R) : ''; },
    glowKey: function (t, n) { const R = t.regs && t.regs[n]; return R ? 'region:' + R.id : ''; },
    records: function (t, n) {
      const R = t.regs[n];
      if (!R) return null;
      const list = R.hapY.map(function (p) { return Object.assign({ what: 'Y-DNA (father\'s line)' }, p); }).concat(R.hapMt.map(function (p) { return Object.assign({ what: 'mtDNA (mother\'s line)' }, p); }));
      return { title: R.name + ' - ' + t.stepText + ': Y-DNA and mtDNA', list: list, row: partRow };
    },
    table: function (t) {
      const rows = t.regs.map(function (R, i) {
        return { n: i, color: MSU.palettes.colorFor('region', R.id), cells: [R.name, nf(R.ns), nf(R.ny), R.hapY[0] ? R.hapY[0].label + ' ' + pctS(R.hapY[0].share) : '–', nf(R.nm), R.hapMt[0] ? R.hapMt[0].label + ' ' + pctS(R.hapMt[0].share) : '–'] };
      });
      return { head: ['Region', 'Samples', 'With a Y call', 'Main Y haplogroup', 'With an mt call', 'Main mt haplogroup'], num: [1, 2, 4], rows: rows,
        foot: ['Total (' + t.stepText + ')', nf(t.total), nf(t.ny), '', nf(t.nm), ''], totalCol: 1,
        note: 'Samples = ancient DNA samples (AADR) dated in this time step, with a Y or an mt haplogroup. Women have no Y call.' };
    },
    title: function (d, t) { return 'Y-DNA vs mtDNA: ' + (t.stepText || 'all times') + ' (haplogroups level ' + (t.level || 1) + ')'; },
    foot: function (t) { return nf(t.regs.length) + ' regions, ' + nf(t.total) + ' samples (' + nf(t.ny) + ' with a Y call, ' + nf(t.nm) + ' with an mt call) - ' + t.stepText; },
    whatText: function () {
      return 'The father\'s line (Y-DNA) and the mother\'s line (mtDNA) of the ancient samples in each region, time step by time step. ▶ Play walks through time and both maps change together. ' +
        'Different mixes in one region can mean men and women came from different places - a reason to look closer, not proof.';
    },
    help: function () { return '▶ Play / ◀ Reverse / ⏮ ⏭ (or , and .) move both maps through time; the speed is the Map\'s. Hover a region = its shares. Click = the records. Right-click = Glow (a haplogroup or a region keeps glowing while it plays).'; },
  });

  // ---------------------------------------------------------------- the chart
  MSU.charts.register({
    id: 'yvsmt', name: 'Y-DNA vs mtDNA', group: 'Connections', kind: 'yvsmt',
    what: 'The father\'s line (Y-DNA) and the mother\'s line (mtDNA) per region, side by side or overlaid, with a time slider and Play that moves both at once.',
    icon: '<circle cx="7" cy="11" r="5"/><circle cx="17" cy="11" r="5"/><path d="M3 21h18M8 21l2-3M14 21l2-3"/>',
    toggles: {},
    draw: function (D) {
      const t = D.t, o = D.o;
      const X = MSU.connections.draw;
      const nR = t.regs.length;
      const barH = Math.min(30 + nR * 15, Math.max(96, D.h * 0.3));
      const mapH = Math.max(120, D.h - barH - 8);
      const g = D.g.append('g');
      const side = t.layout !== 'overlay';
      const maxN = t.regs.reduce(function (m, R) { return Math.max(m, R.ns); }, 1);
      const pieR = function (R, scale) { return Math.max(7, Math.min(28, 6 + 20 * Math.sqrt(R.ns / maxN))) * scale; };
      let pies = 0;
      // the time step, big, top right (it changes while Play runs)
      const big = g.append('text').attr('x', D.w - 14).attr('y', 14).attr('text-anchor', 'end').attr('font-size', 16).attr('font-weight', 800).attr('fill', D.C.text)
        .attr('class', 'ym-big').text(t.stepText === 'all times' ? 'All times' : t.stepText.charAt(0).toUpperCase() + t.stepText.slice(1));
      X.halo(big, D);
      const label = function (gg, x, y, txt) { const tx = gg.append('text').attr('x', x).attr('y', y).attr('text-anchor', 'middle').attr('font-size', 11).attr('font-weight', 700).attr('fill', D.C.text).attr('pointer-events', 'none').text(txt); X.halo(tx, D); };
      if (side) {
        const pw = (D.w - 36) / 2;
        [{ x: 12, what: 'hapY', tree: 'y', title: 'Y-DNA - the father\'s line' }, { x: 24 + pw, what: 'hapMt', tree: 'mt', title: 'mtDNA - the mother\'s line' }].forEach(function (Pn) {
          g.append('text').attr('x', Pn.x + 4).attr('y', 34).attr('font-size', 12.5).attr('font-weight', 700).attr('fill', D.C.text).text(Pn.title);
          const proj = X.mapPanel(D, g, Pn.x, 42, pw, mapH - 42);
          const scale = Math.min(1, pw / 420);
          t.regs.forEach(function (R, i) {
            const s = X.SPOT[R.id], p = s ? proj([s[1], s[0]]) : null;
            if (!p) return;
            const r = pieR(R, scale);
            const parts = R[Pn.what];
            if (parts.length) { X.pie(g, p[0], p[1], 0, r, parts, i, D, 'hap:' + Pn.tree + ':'); pies++; }
            else g.append('circle').attr('cx', p[0]).attr('cy', p[1]).attr('r', 4).attr('fill', 'none').attr('stroke', D.C.muted).attr('stroke-dasharray', '2 2').attr('data-n', i);
            if (o.labels) label(g, p[0], p[1] + r + 12, nf(Pn.what === 'hapY' ? R.ny : R.nm));
          });
        });
      } else {
        g.append('text').attr('x', 16).attr('y', 34).attr('font-size', 12.5).attr('font-weight', 700).attr('fill', D.C.text).text('Inside: Y-DNA (father\'s line) · ring: mtDNA (mother\'s line)');
        const proj = X.mapPanel(D, g, 12, 42, D.w - 24, mapH - 42);
        const scale = Math.min(1.4, (D.w - 24) / 600);
        t.regs.forEach(function (R, i) {
          const s = X.SPOT[R.id], p = s ? proj([s[1], s[0]]) : null;
          if (!p) return;
          const r = pieR(R, scale);
          if (R.hapY.length) { X.pie(g, p[0], p[1], 0, r, R.hapY, i, D, 'hap:y:'); pies++; }
          else g.append('circle').attr('cx', p[0]).attr('cy', p[1]).attr('r', r * 0.6).attr('fill', 'none').attr('stroke', D.C.muted).attr('stroke-dasharray', '2 2').attr('data-n', i);
          if (R.hapMt.length) { X.pie(g, p[0], p[1], r + 2, r + 2 + Math.max(6, r * 0.45), R.hapMt, i, D, 'hap:mt:'); pies++; }
          if (o.labels) label(g, p[0], p[1] + r * 1.5 + 16, nf(R.ny) + ' Y · ' + nf(R.nm) + ' mt');
        });
      }
      // under the maps: per region, samples with a Y call and with an mt call (two thin bars)
      const y0 = mapH + 10, rowH = Math.max(11, Math.min(15, (barH - 24) / Math.max(1, nR)));
      const labW = Math.min(170, 10 + t.regs.reduce(function (m, R) { return Math.max(m, H.textW(R.name, 11)); }, 0));
      const bw = Math.max(60, D.w - labW - 120);
      const maxB = t.regs.reduce(function (m, R) { return Math.max(m, R.ny, R.nm); }, 1);
      const cY = MSU.palettes.colorFor('y_top', 'R'), cM = MSU.palettes.colorFor('mt_top', 'H');
      g.append('text').attr('x', 14).attr('y', y0 + 9).attr('font-size', 11.5).attr('font-weight', 700).attr('fill', D.C.text)
        .text('Samples with a call, per region (' + t.stepText + '):');
      H.legend(Object.assign({}, D, { g: g }), [{ label: 'Y-DNA', color: cY }, { label: 'mtDNA', color: cM }], Math.min(D.w - 170, 14 + H.textW('Samples with a call, per region (' + t.stepText + '):', 11.5) + 16), y0 - 1, 170);
      t.regs.slice().sort(function (a, b) { return b.ns - a.ns; }).forEach(function (R, k) {
        const i = t.regs.indexOf(R);
        const yy = y0 + 18 + k * rowH;
        g.append('text').attr('x', 14 + labW - 6).attr('y', yy + rowH * 0.72).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', D.C.text).attr('data-n', i).style('cursor', 'pointer').text(R.name);
        const h2 = (rowH - 3) / 2;
        g.append('rect').attr('x', 14 + labW).attr('y', yy + 1.5).attr('width', Math.max(0, bw * R.ny / maxB)).attr('height', h2).attr('fill', cY).attr('data-n', i).style('cursor', 'pointer');
        g.append('rect').attr('x', 14 + labW).attr('y', yy + 1.5 + h2).attr('width', Math.max(0, bw * R.nm / maxB)).attr('height', h2).attr('fill', cM).attr('data-n', i).style('cursor', 'pointer');
        g.append('text').attr('x', 14 + labW + Math.max(bw * R.ny / maxB, bw * R.nm / maxB) + 6).attr('y', yy + rowH * 0.72).attr('font-size', 10.5).attr('fill', D.C.muted).text(nf(R.ny) + ' Y · ' + nf(R.nm) + ' mt');
      });
      if (D.svg && D.svg.node().closest && D.svg.node().closest('#ch-svgbox')) setTimeout(syncUi, 0); // the slider follows the page's chart
      return { total: t.total, check: { regions: nR, pies: pies, step: t.step, ny: t.ny, nm: t.nm } };
    },
  });

  MSU.yvsmt = {
    build: build, shape: shape, binsFor: binsFor,
    play: play, stop: stop, stepBy: stepBy, setStep: setStep, steps: steps,
    state: function () { return { playing: !!P.timer, dir: P.timer ? P.dir : 0, step: Number(opts().step), label: P.ui && P.ui.label.isConnected ? P.ui.label.textContent : '' }; },
  };
})();
