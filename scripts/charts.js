// MeeStory U - charts.js: the chart engine and the Charts page (MeeStory U v07; chart kinds, toggles + zoom in v08). Like Cay Thieng's AN.register:
//   MSU.charts.register({ id, name, group, what, series: 'no' | 'optional' | 'required' | 'two', log, extra: [...],
//                         defaults: {...}, forceShowAs, minCats, draw(D) -> { total } })
//   One registry, one control table (each chart shows only its own options), scope + Lock, hover tooltip,
//   click = show those records, Shift+click = drill one level down. Every chart: Table view, Top N, Other,
//   "only parts above N %", log scale, labels on / off, Export PNG / SVG / Print / Copy image (+ the table as CSV).
//   Charts draw into SVG with real colours (no CSS variables), so the export looks like the screen.
// v08: chart KINDS. kind 'table' (default) = the v07 tables (chartdata.js). Other kinds bring their own data, controls,
//   Table view, tooltip and records: MSU.charts.kind({ id, defaults, rows, controls, fix, query, build, shape, table,
//   tip, records, lit, canZoom, zoomRef, title, foot, help, carry }) - 'tree', 'flow' and 'sets' live in hierdata.js.
//   Toggles (the FolderSizes ribbon): d.toggles = { doughnut: false, explode: false, highlight: true, zoom: true, ... }.
//   Marks of a kind chart carry data-n (one number per piece); the middle of a sunburst carries data-hub.
// v09: a table chart may list the measures / dims it takes (measures, dims), rows to hide (hide), presets ("Quick pick"),
//   noDrill, maxSeries, countryFilter (a Country row: only the samples of one country). A kind may have click(t, n) (e.g.
//   PCA: a dot = show it on the map) - Shift+click is then the records. MSU.charts.showList({ title, list, row }) shows any list
//   in the records box (the ancestry loader lists bad rows there).
// v10: the Connections charts (connections.js kinds 'links' + 'genelang', charts_connections.js): a chart may list the
//   'What' choices it takes (d.whats); kinds may add a control row that only shows for one chart (show(d) with d.id).
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const NS = 'http://www.w3.org/2000/svg';
  const REG = [];
  const KINDS = {};
  const TITLE_H = 46;
  let drawCount = 0;
  // the chart look toggles (FolderSizes' Sunburst & Folder Map ribbon). Each chart lists the ones it uses.
  const TOGGLES = {
    doughnut: { label: 'Doughnut', text: 'hollow middle' },
    explode: { label: 'Explode', text: 'pull the main parts apart' },
    highlight: { label: 'Highlight', text: 'hover lights up a branch' },
    zoom: { label: 'Enable Zoom', text: 'click = in, middle / path = out' },
    gradient: { label: 'Gradient fills', text: 'soft shading' },
    rounded: { label: 'Rounded corners', text: 'soft corners' },
    hue: { label: 'Hue variations', text: 'neighbours turn the colour a bit' },
    detail: { label: 'High detail', text: 'draw the tiny pieces too' },
  };
  const TOGGLE_ORDER = ['doughnut', 'explode', 'highlight', 'zoom', 'gradient', 'rounded', 'hue', 'detail'];
  function kindOf(d) { return d && d.kind && d.kind !== 'table' ? KINDS[d.kind] || null : null; }

  const CH = {
    built: false, sec: null, list: null, area: null, svgBox: null, svg: null, tableBox: null, ctl: null, tip: null, rec: null,
    crumbs: null, scopeTxt: null, lockBtn: null, viewSeg: null, foot: null, exportBtn: null,
    table: null, shaped: null, drawn: null, cacheKey: '', drill: [], token: 0, lastMs: 0, lastBuildMs: 0, lastDrawMs: 0, ro: null, records: null,
    forceTheme: null, // v12: 'light' while a report draws its charts
  };

  // ---------------------------------------------------------------- settings
  const COMMON = { measure: '', dim: '', series: '', level: 1, with: 'hebrew', showAs: 'count', topN: 0, other: true, minPct: 0, sort: '', log: false, labels: true, serA: '', serB: '', country: '' };
  // v09: the measures / dims a table chart takes (d.measures, d.dims; none = all)
  function measuresFor(d) {
    return MSU.chartdata.MEASURES.filter(function (m) {
      if ((d.series === 'two' || d.series === 'required') && m.noSeries) return false;
      return !d.measures || d.measures.indexOf(m.id) >= 0;
    });
  }
  function dimsFor(d, M) {
    const l = d.dims ? M.dims.filter(function (x) { return d.dims.indexOf(x) >= 0; }) : M.dims.slice();
    return l.length ? l : M.dims.slice();
  }
  function seriesFor(d, M, dim) {
    const l = M.dims.filter(function (x) { return x !== dim && (!d.seriesDims || d.seriesDims.indexOf(x) >= 0); });
    return l;
  }
  function st() {
    const s = Object.assign({ chart: 'bar', per: {}, locked: false, lockedScope: null, view: 'chart' }, MSU.settings.get('charts') || {});
    if (!REG.some(function (d) { return d.id === s.chart; })) s.chart = REG.length ? REG[0].id : 'bar';
    if (s.view !== 'table') s.view = 'chart';
    return s;
  }
  function saveSt(p) { MSU.settings.set('charts', Object.assign(st(), p)); }
  function def(id) { return REG.find(function (d) { return d.id === (id || st().chart); }) || REG[0]; }
  function toggleDefaults(o, d) { Object.keys(d.toggles || {}).forEach(function (k) { if (o[k] === undefined) o[k] = !!d.toggles[k]; }); }
  function opts(id) {
    const d = def(id);
    const s = st();
    const K = kindOf(d);
    if (K) {
      const ko = Object.assign({ topN: 0, other: true, minPct: 0, labels: true }, K.defaults || {}, d.defaults || {}, (s.per || {})[d.id] || {});
      toggleDefaults(ko, d);
      (d.extra || []).forEach(function (x) { if (ko[x.id] === undefined) ko[x.id] = x.def; });
      ko.topN = MSU.clamp(Math.round(Number(ko.topN) || 0), 0, 500);
      ko.minPct = MSU.clamp(Number(ko.minPct) || 0, 0, 50);
      if (K.fix) K.fix(ko, d);
      return ko;
    }
    const o = Object.assign({}, COMMON, d.defaults || {}, (s.per || {})[d.id] || {});
    toggleDefaults(o, d);
    (d.extra || []).forEach(function (x) { if (o[x.id] === undefined) o[x.id] = x.def; });
    const ms = measuresFor(d);
    let M = MSU.chartdata.measure(o.measure || (d.defaults && d.defaults.measure) || 'samples');
    if (ms.length && ms.indexOf(M) < 0) M = ms[0];
    o.measure = M.id;
    const dl = dimsFor(d, M);
    if (dl.indexOf(o.dim) < 0) o.dim = dl.indexOf(M.def.dim) >= 0 ? M.def.dim : d.defaults && dl.indexOf(d.defaults.dim) >= 0 ? d.defaults.dim : dl[0];
    const sl = seriesFor(d, M, o.dim);
    if (d.series === 'no' || M.noSeries) o.series = '';
    else if ((d.series === 'required' || d.series === 'two') && (!o.series || sl.indexOf(o.series) < 0)) {
      o.series = M.def.series && sl.indexOf(M.def.series) >= 0 ? M.def.series : d.defaults && sl.indexOf(d.defaults.series) >= 0 ? d.defaults.series : (sl[0] || '');
    } else if (o.series && sl.indexOf(o.series) < 0) o.series = '';
    if (!d.countryFilter || (M.id !== 'samples' && M.id !== 'share')) o.country = '';
    if (M.id === 'share') o.showAs = o.series ? 'pctCat' : 'pctAll';
    if (M.id === 'chance') o.showAs = 'count';
    if (d.forceShowAs && M.id !== 'chance') o.showAs = d.forceShowAs;
    if (o.showAs === 'pctCat' && !o.series) o.showAs = 'pctAll';
    if (o.showAs === 'rate' && !M.hasDen) o.showAs = 'count';
    o.level = MSU.clamp(Math.round(Number(o.level) || 1), 1, 8);
    o.topN = MSU.clamp(Math.round(Number(o.topN) || 0), 0, 500);
    o.minPct = MSU.clamp(Number(o.minPct) || 0, 0, 50);
    if (!MSU.sources.language(o.with)) o.with = 'hebrew';
    return o;
  }
  function setOpt(k, v, id) {
    const d = def(id);
    const s = st();
    const per = Object.assign({}, s.per || {});
    per[d.id] = Object.assign({}, per[d.id] || {}, (function () { const x = {}; x[k] = v; return x; })());
    saveSt({ per: per });
  }
  function scopeNow() { const s = st(); return s.locked && s.lockedScope ? JSON.parse(JSON.stringify(s.lockedScope)) : MSU.scope.get(); }
  function scopeText(sc) {
    // MSU.scope.text() reads the live scope - make the same text for a locked copy
    const cur = MSU.scope.get();
    if (JSON.stringify(cur) === JSON.stringify(sc)) return MSU.scope.text();
    const parts = [];
    if (sc.region !== 'all') { const r = MSU.scope.REGIONS.find(function (x) { return x.id === sc.region; }); parts.push(r ? r.name : sc.region); }
    if (sc.fromBP !== null || sc.toBP !== null) parts.push((sc.fromBP === null ? 'any' : nf(sc.fromBP) + ' BP') + ' – ' + (sc.toBP === null ? 'today' : nf(sc.toBP) + ' BP'));
    if (sc.branch) parts.push((sc.branch.tree === 'y' ? 'Y-DNA ' : 'mtDNA ') + sc.branch.id);
    parts.push(sc.languages.length + ' languages');
    return parts.join(' · ');
  }

  // ---------------------------------------------------------------- helpers for the chart files
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }
  function fmt(v, unit) {
    if (unit === '%' || unit === '% of compared') return (Math.round(v * 10) / 10).toLocaleString('en-US') + '%';
    if (unit === '× chance') return (Math.round(v * 100) / 100).toFixed(2) + '×';
    return Number.isInteger(v) ? nf(v) : (Math.round(v * 10) / 10).toLocaleString('en-US');
  }
  let measureCtx = null;
  function textW(s, size, bold) {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = (bold ? '700 ' : '') + (size || 12) + 'px "Noto Sans", "Noto Sans JP", "Noto Sans Hebrew", "Segoe UI", sans-serif';
    return measureCtx.measureText(String(s)).width;
  }
  function fit(s, px, size) {
    s = String(s);
    if (textW(s, size) <= px) return s;
    let lo = 0, hi = s.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (textW(s.slice(0, mid) + '…', size) <= px) lo = mid; else hi = mid - 1; }
    return lo ? s.slice(0, lo) + '…' : '';
  }
  function colors() {
    const cs = getComputedStyle(document.documentElement);
    const v = function (n, d) { return (cs.getPropertyValue(n) || '').trim() || d; };
    const dark = CH.forceTheme ? CH.forceTheme === 'dark' : MSU.settings.resolvedTheme() === 'dark'; // v12: reports draw light charts
    return { text: v('--text', dark ? '#ebe7df' : '#1f2229'), muted: v('--muted', '#9aa1ad'), line: v('--line', '#2b3242'), bg: v('--panel', dark ? '#181c25' : '#ffffff'),
      grid: dark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)', dark: dark };
  }
  // value scale: linear, or "log" (symlog: 0 stays at 0, big values squeezed)
  function vScale(o, lo, hi, range) {
    if (o.log) return d3.scaleSymlog().constant(1).domain([Math.min(0, lo), Math.max(1, hi)]).range(range).nice();
    return d3.scaleLinear().domain([Math.min(0, lo), hi > 0 ? hi : 1]).range(range).nice();
  }
  function ticks(sc, n) { return sc.ticks ? sc.ticks(n).filter(function (t, i, a) { return a.indexOf(t) === i; }) : []; }
  // the value axis with grid lines: dir 'x' (horizontal values) or 'y'
  function valueAxis(D, sc, dir, len, other) {
    const g = D.g.append('g').attr('class', 'ch-axis');
    let tk = ticks(sc, Math.max(2, Math.floor(len / 70)));
    if (D.o.log) tk = tk.filter(function (t) { const l = Math.log10(Math.abs(t) || 1); return t === 0 || Math.abs(l - Math.round(l)) < 1e-9 || Math.abs(t) < 10; }).slice(0, 12);
    tk.forEach(function (t) {
      const p = sc(t);
      if (dir === 'x') {
        g.append('line').attr('x1', p).attr('x2', p).attr('y1', 0).attr('y2', other).attr('stroke', t === 0 ? D.C.muted : D.C.grid).attr('stroke-width', 1);
        g.append('text').attr('x', p).attr('y', other + 14).attr('text-anchor', 'middle').attr('font-size', 11).attr('fill', D.C.muted).text(D.short(t));
      } else {
        g.append('line').attr('y1', p).attr('y2', p).attr('x1', 0).attr('x2', other).attr('stroke', t === 0 ? D.C.muted : D.C.grid).attr('stroke-width', 1);
        g.append('text').attr('y', p + 4).attr('x', -6).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', D.C.muted).text(D.short(t));
      }
    });
    return g;
  }
  function short(v, unit) {
    if (unit === '%' || unit === '% of compared') return v + '%';
    if (unit === '× chance') return v + '×';
    const a = Math.abs(v);
    if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
    if (a >= 1e4) return Math.round(v / 1e3) + 'k';
    return nf(v);
  }
  // legend for the series (top of the plot). Returns its height.
  function legend(D, items, x, y, w) {
    const g = D.g.append('g').attr('class', 'ch-legend');
    let cx = 0, cy = 0;
    items.forEach(function (it) {
      const lab = fit(it.label, 170, 12);
      const iw = 16 + textW(lab, 12) + 16;
      if (cx > 0 && cx + iw > w) { cx = 0; cy += 18; }
      const gi = g.append('g').attr('transform', 'translate(' + (x + cx) + ',' + (y + cy) + ')');
      gi.append('rect').attr('width', 11).attr('height', 11).attr('y', -9).attr('rx', 2).attr('fill', it.color);
      gi.append('text').attr('x', 16).attr('font-size', 12).attr('fill', D.C.text).text(lab);
      if (it.si !== undefined) gi.attr('data-si', it.si).attr('data-legend', '1');
      cx += iw;
    });
    return items.length ? cy + 22 : 0;
  }
  // category labels down the left side; returns the width they need
  function catLabelWidth(D, maxW) { return Math.min(maxW || 220, 8 + D.t.cats.reduce(function (m, c) { return Math.max(m, textW(c.label, 12)); }, 0)); }
  // put data-ci / data-si on a mark (hover + click work through these)
  function mark(sel, ci, si) { return sel.attr('data-ci', ci).attr('data-si', si === undefined ? -1 : si).style('cursor', 'pointer'); }
  function rowTotal(t, ci) { return t.values[ci].reduce(function (a, b) { return a + b; }, 0); }

  const H = { nf: nf, fmt: fmt, textW: textW, fit: fit, vScale: vScale, valueAxis: valueAxis, legend: legend, catLabelWidth: catLabelWidth, mark: mark, rowTotal: rowTotal, short: short };

  // ---------------------------------------------------------------- the registry
  function register(d) {
    d = Object.assign({ group: 'Compare', kind: 'table', series: 'optional', log: true, extra: [], defaults: {}, minCats: 1, toggles: null, hide: [], measures: null, dims: null, noDrill: false }, d);
    const at = REG.findIndex(function (x) { return x.id === d.id; });
    if (at >= 0) REG[at] = d; else REG.push(d);
    if (CH.built) buildList();
    return d;
  }
  // v08: a chart kind (its data, controls, Table view, tooltip, records)
  function kind(K) { KINDS[K.id] = K; return K; }
  // what the kind controls may call
  const API = {
    setOpt: function (k, v) { setOpt(k, v); },
    showList: function (r) { return showList(r); },
    refresh: function (shapeOnly) { return refresh(shapeOnly); },
    redraw: function () { redraw(); },
    resetZoom: function () { CH.drill = []; },
    options: function () { return opts(); },
  };

  // ---------------------------------------------------------------- the control table
  // each row: { id, label, show(d, o, M) -> bool, make(d, o, M) -> element }
  const CONTROLS = [
    { id: 'measure', label: 'Count', show: function () { return true; },
      make: function (d, o) {
        return select(measuresFor(d).map(function (m) { return [m.id, m.name]; }), o.measure, function (v) {
          CH.drill = []; setOpt('measure', v); setOpt('dim', ''); setOpt('series', '');
          const nm = MSU.chartdata.measure(v);
          if (nm.defShowAs) setOpt('showAs', nm.defShowAs); else if (opts().showAs === 'rate' && !nm.hasDen) setOpt('showAs', 'count');
          refresh();
        }, 'ch-measure');
      } },
    { id: 'country', label: 'Country', show: function (d, o, M) { return !!d.countryFilter && (M.id === 'samples' || M.id === 'share'); },
      make: function (d, o) { return select([['', '(all in the scope)']].concat(countryList().map(function (c) { return [c[0], c[0] + ' (' + nf(c[1]) + ')']; })), o.country, function (v) { CH.drill = []; setOpt('country', v); refresh(); }, 'ch-country', 'Only the samples of one country (inside the scope)'); } },
    { id: 'dim', label: 'Group by', show: function () { return true; },
      make: function (d, o, M) { return select(dimsFor(d, M).map(function (x) { return [x, MSU.chartdata.DIMS[x].name]; }), o.dim, function (v) { CH.drill = []; setOpt('dim', v); refresh(); }, 'ch-dim'); } },
    { id: 'series', label: 'Split by', show: function (d, o, M) { return d.series !== 'no' && !M.noSeries; },
      make: function (d, o, M) {
        const list = seriesFor(d, M, o.dim).map(function (x) { return [x, MSU.chartdata.DIMS[x].name]; });
        if (d.series === 'optional') list.unshift(['', '(nothing)']);
        return select(list, o.series, function (v) { setOpt('series', v); setOpt('serA', ''); setOpt('serB', ''); refresh(); }, 'ch-series');
      } },
    { id: 'serA', label: 'Left / first', show: function (d) { return d.series === 'two'; },
      make: function (d, o) { return select(serOptions(), CH.pickA || '', function (v) { setOpt('serA', v); refresh(true); }, 'ch-sera'); } },
    { id: 'serB', label: 'Right / second', show: function (d) { return d.series === 'two'; },
      make: function (d, o) { return select(serOptions(), CH.pickB || '', function (v) { setOpt('serB', v); refresh(true); }, 'ch-serb'); } },
    { id: 'level', label: 'Haplogroup level', show: function (d, o) { return /^hap/.test(o.dim) || /^hap/.test(o.series); },
      make: function (d, o) { return select([1, 2, 3, 4, 5, 6, 7, 8].map(function (n) { return [String(n), n === 1 ? '1 - main letter' : String(n)]; }), String(o.level), function (v) { CH.drill = []; setOpt('level', Number(v)); refresh(); }, 'ch-level', 'Level 1 = the main letter (R, E, L, H ...); each level adds one part of the name (R1, R1b, R1b1 ...)'); } },
    { id: 'with', label: 'Compare with', show: function (d, o, M) { return !!M.usesWith; },
      make: function (d, o) { return langSelect(o.with, function (v) { setOpt('with', v); refresh(); }, 'ch-with'); } },
    { id: 'showAs', label: 'Show as', show: function (d, o, M) { return !d.forceShowAs && M.id !== 'share' && M.id !== 'chance'; },
      make: function (d, o, M) {
        const l = [['count', 'Number']];
        if (o.series) l.push(['pctCat', '% of each group']);
        l.push(['pctAll', '% of all']);
        if (M.hasDen) l.push(['rate', M.id === 'pairs' ? 'Match share (% of meanings compared)' : '% of meanings compared']);
        return select(l, o.showAs, function (v) { setOpt('showAs', v); refresh(true); }, 'ch-showas');
      } },
    { id: 'topN', label: 'Top N', show: function () { return true; },
      make: function (d, o) { return num(o.topN, 0, 500, 1, function (v) { setOpt('topN', v); refresh(true); }, 'ch-topn', '0 = all groups'); } },
    { id: 'other', label: 'The rest', show: function () { return true; },
      make: function (d, o) { return check(o.other, 'as "Other"', function (v) { setOpt('other', v); refresh(true); }, 'ch-other'); } },
    { id: 'minPct', label: 'Only parts above', show: function () { return true; },
      make: function (d, o) { return el('span', { class: 'ch-inl' }, num(o.minPct, 0, 50, 0.5, function (v) { setOpt('minPct', v); refresh(true); }, 'ch-minpct', 'hide groups smaller than this share of the whole (0 = show all)'), el('span', { class: 'muted' }, '%')); } },
    { id: 'sort', label: 'Order', show: function () { return true; },
      make: function (d, o) { return select([['', 'Default'], ['value', 'Biggest first'], ['natural', 'Natural order'], ['az', 'A to Z']], o.sort, function (v) { setOpt('sort', v); refresh(true); }, 'ch-sort'); } },
    { id: 'log', label: 'Log scale', show: function (d) { return !!d.log; },
      make: function (d, o) { return check(o.log, 'squeeze big numbers', function (v) { setOpt('log', v); redraw(); }, 'ch-log'); } },
    { id: 'labels', label: 'Labels', show: function () { return true; },
      make: function (d, o) { return check(o.labels, 'numbers on the chart', function (v) { setOpt('labels', v); redraw(); }, 'ch-labels'); } },
  ];
  // v09: the countries of the AADR samples in the scope, biggest first ([name, samples])
  let countryCache = { key: '', list: [] };
  function countryList() {
    const set = MSU.data.get('aadr');
    if (!set) return [];
    const sc = scopeNow();
    const key = JSON.stringify(sc) + '|' + set.rows.length;
    if (countryCache.key === key) return countryCache.list;
    const C = {}; set.columns.forEach(function (c, j) { C[c] = j; });
    const by = new Map();
    set.rows.forEach(function (r) {
      if (sc.region !== 'all' && MSU.scope.regionOf(r[C.lat], r[C.lon]) !== sc.region) return;
      const k = String(r[C.country] || '').trim();
      if (k) by.set(k, (by.get(k) || 0) + 1);
    });
    countryCache = { key: key, list: Array.from(by.entries()).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); }) };
    return countryCache.list;
  }
  function serOptions() { const t = CH.table; return t && !t.missing ? t.ser.map(function (s) { return [s.key, s.label]; }) : []; }
  function select(list, value, onchange, id, title) {
    const s = el('select', { id: id, title: title || '' });
    list.forEach(function (x) { s.appendChild(el('option', { value: x[0] }, x[1])); });
    s.value = value === undefined || value === null ? '' : String(value);
    if (s.value !== String(value) && list.length) s.value = String(list[0][0]);
    s.addEventListener('change', function () { onchange(s.value); });
    return s;
  }
  // v18: a language picker grouped by family that folds (langpick.js); lead = flat options first ([['-', '(nothing)']])
  function langSelect(value, onchange, id, lead) {
    const s = el('select', { id: id, 'aria-label': 'Language' });
    (lead || []).forEach(function (x) { s.appendChild(el('option', { value: x[0] }, x[1])); });
    MSU.langs.families().forEach(function (g) {
      const og = el('optgroup', { label: g.family });
      g.langs.forEach(function (l) { og.appendChild(el('option', { value: l.id }, l.name)); });
      s.appendChild(og);
    });
    s.value = value === undefined || value === null ? '' : String(value);
    if (s.value !== String(value) && s.options.length) s.selectedIndex = 0;
    s.addEventListener('change', function () { onchange(s.value); });
    return MSU.langpick ? MSU.langpick.wrap(s) : s;
  }
  function num(value, min, max, step, onchange, id, title) {
    const i = el('input', { type: 'number', id: id, min: String(min), max: String(max), step: String(step), value: String(value), title: title || '' });
    i.addEventListener('change', function () { const v = MSU.clamp(Number(i.value) || 0, min, max); i.value = String(v); onchange(v); });
    return i;
  }
  function check(on, text, onchange, id) {
    const i = el('input', { type: 'checkbox', id: id });
    i.checked = !!on;
    i.addEventListener('change', function () { onchange(i.checked); });
    return el('label', { class: 'check' }, i, text);
  }
  function renderControls() {
    const box = CH.ctl;
    if (!box) return;
    const d = def(), o = opts(), K = kindOf(d), M = K ? null : MSU.chartdata.measure(o.measure);
    box.innerHTML = '';
    box.appendChild(el('div', { class: 'ch-ctl-head' }, el('b', null, d.name), el('div', { class: 'muted' }, d.what || '')));
    const tbl = el('div', { class: 'ch-ctl-tbl', role: 'group', 'aria-label': 'Chart options' });
    if (K) {
      // a kind lists its rows: its own controls by id, or the common ones (topN, other, minPct, labels)
      (K.rows || []).forEach(function (id) {
        const c = (K.controls || []).find(function (x) { return x.id === id; }) || CONTROLS.find(function (x) { return x.id === id; });
        if (!c || (c.show && !c.show(d, o, M, API))) return;
        tbl.appendChild(el('label', { class: 'k', for: 'ch-' + c.id.toLowerCase() }, c.label));
        tbl.appendChild(el('div', { class: 'v', 'data-ctl': c.id }, c.make(d, o, M, API)));
      });
    } else {
      // v09: "Quick pick" - a preset sets several options at once (the heatmap's matrices)
      if (d.presets && d.presets.length) {
        const cur = d.presets.find(function (p) { return Object.keys(p.set).every(function (k) { return String(o[k]) === String(p.set[k]); }); });
        const ps = select([['', '(your own choice)']].concat(d.presets.map(function (p) { return [p.id, p.label]; })), cur ? cur.id : '', function (v) {
          const p = d.presets.find(function (x) { return x.id === v; });
          if (!p) return;
          CH.drill = [];
          Object.keys(p.set).forEach(function (k) { setOpt(k, p.set[k]); });
          refresh();
        }, 'ch-preset', 'Pick a ready-made matrix');
        tbl.appendChild(el('label', { class: 'k', for: 'ch-preset' }, 'Quick pick'));
        tbl.appendChild(el('div', { class: 'v', 'data-ctl': 'preset' }, ps));
      }
    }
    if (!K) CONTROLS.forEach(function (c) {
      if ((d.hide || []).indexOf(c.id) >= 0) return;
      if (!c.show(d, o, M)) return;
      tbl.appendChild(el('label', { class: 'k', for: 'ch-' + c.id.toLowerCase() }, c.label));
      tbl.appendChild(el('div', { class: 'v', 'data-ctl': c.id }, c.make(d, o, M)));
    });
    (d.extra || []).forEach(function (x) {
      tbl.appendChild(el('label', { class: 'k' }, x.label));
      let v;
      if (x.type === 'check') v = check(o[x.id], x.text || '', function (val) { setOpt(x.id, val); redraw(); }, 'ch-x-' + x.id);
      else if (x.type === 'select') v = select(x.options, o[x.id], function (val) { setOpt(x.id, val); redraw(); }, 'ch-x-' + x.id);
      else v = num(o[x.id], x.min, x.max, x.step || 1, function (val) { setOpt(x.id, val); redraw(); }, 'ch-x-' + x.id, x.title);
      tbl.appendChild(el('div', { class: 'v', 'data-ctl': 'x-' + x.id }, v));
    });
    box.appendChild(tbl);
    // the look toggles (FolderSizes' ribbon), only the ones this chart uses
    const tg = TOGGLE_ORDER.filter(function (k) { return d.toggles && k in d.toggles; });
    if (tg.length) {
      const grid = el('div', { class: 'ch-toggles', role: 'group', 'aria-label': 'Look', 'data-ctl': 'toggles' });
      tg.forEach(function (k) {
        const T = TOGGLES[k];
        const i = el('input', { type: 'checkbox', id: 'ch-t-' + k, 'data-toggle': k });
        i.checked = !!o[k];
        i.addEventListener('change', function () { setToggle(k, i.checked); });
        grid.appendChild(el('label', { class: 'check', title: T.text }, i, T.label));
      });
      box.appendChild(el('div', { class: 'ch-look' }, el('div', { class: 'k muted' }, 'Look'), grid));
    }
    if (K) {
      const w = K.whatText ? K.whatText(o, CH.table) : '';
      if (w) box.appendChild(el('p', { class: 'muted ch-what' }, w));
      box.appendChild(el('p', { class: 'muted ch-help' }, K.help ? K.help(d, o) : 'Hover = the numbers. Click = show those records.'));
    } else {
      box.appendChild(el('p', { class: 'muted ch-what' }, M.name + ': ' + M.what + '.'));
      box.appendChild(el('p', { class: 'muted ch-help' }, d.help || 'Hover = the numbers. Click = show those records. Shift+click = one level down (Region → Country → Population, a haplogroup → its next level, Concept group → Concept ...).'));
    }
    CH.recBox = el('div', { class: 'ch-rec', id: 'ch-rec', role: 'region', 'aria-label': 'Records' });
    box.appendChild(CH.recBox);
    if (CH.records) { if (CH.records.n !== undefined) showRecordsN(CH.records.n, true); else showRecords(CH.records.ci, CH.records.si, true); }
  }
  // a toggle changed: High detail needs new pieces, the rest only a new drawing
  function setToggle(k, on) {
    setOpt(k, !!on);
    const box = CH.ctl && CH.ctl.querySelector('[data-toggle="' + k + '"]');
    if (box) box.checked = !!on;
    if (k === 'detail') return refresh(true);
    redraw();
    return Promise.resolve(CH.shaped);
  }

  // ---------------------------------------------------------------- build + shape + draw
  function query() {
    const d = def(), o = opts(), K = kindOf(d);
    if (K) return Object.assign({ kind: K.id }, K.query(o, d), { scope: scopeNow(), zoom: CH.drill.map(function (f) { return f.zref; }) });
    const f = CH.drill.slice();
    if (o.country) f.unshift({ dim: 'country', key: o.country, level: 1 });
    return { measure: o.measure, dim: o.dim, series: o.series, level: o.level, with: o.with, scope: scopeNow(), filters: f };
  }
  // refresh(true) = only the shaping changed (no new counting). CH.pending = the last refresh (the self test waits on it).
  function refresh(shapeOnly) { CH.pending = doRefresh(shapeOnly); return CH.pending; }
  async function doRefresh(shapeOnly) {
    if (!CH.built) return null;
    const my = ++CH.token;
    const q = query();
    const key = JSON.stringify(q) + '|' + MSU.palettes.current().id + '|' + (MSU.words.model() ? MSU.words.model().stamp : 0);
    const t0 = performance.now();
    if (!shapeOnly || !CH.table || key !== CH.cacheKey) {
      setFoot('Counting…');
      const K = kindOf(def());
      let t;
      try { t = K ? await K.build(q) : await MSU.chartdata.build(q); }
      catch (e) { console.error(e); t = K ? { kind: K.id, missing: '', note: [] } : MSU.chartdata.emptyTable(); t.missing = 'Could not count: ' + (e && e.message || e); }
      if (my !== CH.token) return null;
      CH.table = t;
      CH.cacheKey = key;
    }
    CH.lastBuildMs = performance.now() - t0;
    CH.records = null;
    renderControls();
    renderCrumbs();
    redraw();
    CH.lastMs = performance.now() - t0;
    return CH.shaped;
  }
  function shapeNow() {
    const d = def(), o = opts(), K = kindOf(d);
    if (K) return K.shape(CH.table, o, d);
    let t = MSU.chartdata.shape(CH.table, { showAs: o.showAs, topN: o.topN, other: o.other, minPct: o.minPct, sort: o.sort, topSeries: d.series === 'two' ? 0 : (d.maxSeries || 8) });
    if (d.series === 'two' && !t.missing && !t.empty) t = pickTwo(t, o);
    return t;
  }
  // two-series charts: keep series A and B only (the table then shows what the chart shows)
  function pickTwo(t, o) {
    const keys = t.ser.map(function (s) { return s.key; });
    const tot = t.ser.map(function (_, si) { return t.values.reduce(function (a, r) { return a + r[si]; }, 0); });
    const byTot = keys.map(function (_, i) { return i; }).sort(function (a, b) { return tot[b] - tot[a]; });
    let a = keys.indexOf(o.serA), b = keys.indexOf(o.serB);
    if (a < 0) a = byTot[0] === undefined ? -1 : byTot[0];
    if (b < 0 || b === a) b = byTot.find(function (i) { return i !== a; });
    CH.pickA = a >= 0 ? keys[a] : ''; CH.pickB = b !== undefined && b >= 0 ? keys[b] : '';
    const idx = [a, b].filter(function (i) { return i !== undefined && i >= 0; });
    const out = Object.assign({}, t, {
      ser: idx.map(function (i) { return t.ser[i]; }),
      values: t.values.map(function (r) { return idx.map(function (i) { return r[i]; }); }),
      counts: t.counts.map(function (r) { return idx.map(function (i) { return r[i]; }); }),
      recs: t.recs.map(function (r) { return idx.map(function (i) { return r[i]; }); }),
      den: t.den ? t.den.map(function (r) { return idx.map(function (i) { return r[i]; }); }) : null,
    });
    out.total = 0;
    out.values.forEach(function (r) { r.forEach(function (v) { out.total += v; }); });
    out.total = Math.round(out.total * 10) / 10;
    if (idx.length < 2) out.note = out.note.concat(['This chart needs two parts to compare - pick a "Split by" with at least two values.']);
    return out;
  }

  function redraw() {
    if (!CH.built || !CH.table) return;
    const t0 = performance.now();
    const d = def();
    CH.shaped = shapeNow();
    // the A / B pickers depend on the table
    if (d.series === 'two') {
      ['serA', 'serB'].forEach(function (k) {
        const box = CH.ctl && CH.ctl.querySelector('[data-ctl="' + k + '"]');
        if (box) { box.innerHTML = ''; box.appendChild(CONTROLS.find(function (c) { return c.id === k; }).make(d, opts(), null)); }
      });
    }
    const view = st().view;
    CH.viewSeg.querySelectorAll('button').forEach(function (b) { const on = b.dataset.view === view; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    CH.svgBox.hidden = view !== 'chart';
    CH.tableBox.hidden = view !== 'table';
    litN = null;
    CH.drawn = drawInto(CH.svgBox, d, CH.shaped, opts());
    renderTable();
    CH.lastDrawMs = performance.now() - t0;
    setFoot();
  }

  // draw one chart into a box (the page, or the self test's own box). Returns { total, marks, empty, svg }.
  function drawInto(box, d, t, o, size) {
    box.innerHTML = '';
    const W = size ? size.w : Math.max(320, box.clientWidth || 800);
    const Hh = size ? size.h : Math.max(260, box.clientHeight || 520);
    const svg = d3.select(box).append('svg').attr('xmlns', NS).attr('width', W).attr('height', Hh).attr('viewBox', '0 0 ' + W + ' ' + Hh)
      .attr('font-family', '"Noto Sans", "Noto Sans JP", "Noto Sans Hebrew", "Segoe UI", sans-serif').attr('class', 'ch-svg').attr('role', 'img');
    const C = colors();
    const K = kindOf(d);
    const title = K ? K.title(d, t, o) : chartTitle(d, t);
    svg.attr('aria-label', title);
    svg.append('text').attr('class', 'ch-title').attr('x', 14).attr('y', 22).attr('font-size', 15).attr('font-weight', 700).attr('fill', C.text).text(fit(title, W - 28, 15));
    const sub = scopeText(scopeNow()) + (CH.drill.length && box === CH.svgBox ? ' · ' + CH.drill.map(function (f) { return f.label; }).join(' › ') : '');
    svg.append('text').attr('class', 'ch-sub').attr('x', 14).attr('y', 39).attr('font-size', 11.5).attr('fill', C.muted).text(fit(sub, W - 28, 11.5));
    const g = svg.append('g').attr('class', 'ch-plot').attr('transform', 'translate(0,' + TITLE_H + ')');
    const res = { total: 0, marks: 0, empty: false, svg: svg.node() };
    const msg = t.missing || (t.empty ? 'Nothing to show for this scope and these options.' : (!K && t.cats.length < (d.minCats || 1) ? d.name + ' needs at least ' + d.minCats + ' groups (there are ' + t.cats.length + ').' : ''));
    if (msg) {
      res.empty = true;
      g.append('text').attr('class', 'ch-empty').attr('x', W / 2).attr('y', (Hh - TITLE_H) / 2).attr('text-anchor', 'middle').attr('font-size', 14).attr('fill', C.muted).text(fit(msg, W - 40, 14));
      res.summary = d.name + ' chart. ' + msg;
      if (MSU.a11y) MSU.a11y.labelSvg(res.svg, title, res.summary);
      return res;
    }
    const D = { g: g, w: W, h: Hh - TITLE_H, t: t, o: o, C: C, H: H, fmt: function (v) { return fmt(v, t.unit); }, short: function (v) { return short(v, t.unit); },
      svg: svg, uid: 'c' + (++drawCount) + '-', K: K, zoomed: !!(K && t.zoomed) };
    let r;
    try { r = d.draw(D) || {}; }
    catch (e) {
      console.error('[MSU] chart ' + d.id + ' failed', e);
      g.selectAll('*').remove();
      g.append('text').attr('class', 'ch-empty').attr('x', W / 2).attr('y', (Hh - TITLE_H) / 2).attr('text-anchor', 'middle').attr('font-size', 13).attr('fill', '#d9534f').text('This chart could not draw: ' + (e && e.message || e));
      res.error = String(e && e.message || e);
      res.empty = true;
      return res;
    }
    res.total = Math.round((r.total || 0) * 10) / 10;
    res.marks = g.selectAll('[data-ci],[data-n]').size();
    res.glow = glowMarks(res.svg, t, K); // v18: right-click = Glow; what glows gets its glow
    res.notFit = r.notFit || 0;
    res.check = r.check || null;
    // v13: screen readers read the title + a short summary; on the page Tab stops on the chart, Enter = its Table view
    res.summary = summaryText(d, t, o, K, res, sub);
    if (MSU.a11y) MSU.a11y.labelSvg(res.svg, title, res.summary);
    if (box === CH.svgBox) svg.attr('tabindex', 0).attr('aria-keyshortcuts', 'Enter');
    return res;
  }
  // v18: Glow this - each piece gets its glow key(s) (data-glow): the table charts from their group / split dims, the kind
  // charts from K.glowKey(t, n); a chart's own draw may set data-glow too (Genes vs languages, Y-DNA vs mtDNA).
  const GLOW_DIM = { region: 'region:', hapY: 'hap:y:', hapMt: 'hap:mt:', language: 'lang:', langB: 'lang:', family: 'family:' };
  function glowKeyOf(dim, key) { return GLOW_DIM[dim] && key && key !== '__other' && key !== 'Other' ? GLOW_DIM[dim] + key : ''; }
  function glowMarks(svg, t, K) {
    if (!MSU.glow || !svg) return 0;
    try {
      if (!K && t && t.cats) {
        svg.querySelectorAll('[data-ci]').forEach(function (m) {
          if (m.hasAttribute('data-glow')) return;
          const ci = Number(m.getAttribute('data-ci')), si = Number(m.getAttribute('data-si'));
          const c = t.cats[ci], sr = si >= 0 && t.ser ? t.ser[si] : null;
          const keys = [c ? glowKeyOf(c.dim || t.dim, c.key) : '', sr ? glowKeyOf(sr.dim || t.series, sr.key) : ''].filter(Boolean);
          if (keys.length) m.setAttribute('data-glow', keys.join('|'));
        });
      } else if (K && K.glowKey && t) {
        svg.querySelectorAll('[data-n]').forEach(function (m) {
          if (m.hasAttribute('data-glow')) return;
          const k = K.glowKey(t, Number(m.getAttribute('data-n')));
          if (k) m.setAttribute('data-glow', k);
        });
      }
      return MSU.glow.decorate(svg);
    } catch (e) { console.warn('[MSU] glow', e); return 0; }
  }
  // v13: one or two sentences about what the chart shows (for screen readers, the Table view has every number)
  function summaryText(d, t, o, K, res, sub) {
    const parts = [d.name + ' chart.'];
    if (sub) parts.push('Scope: ' + sub + '.');
    try {
      if (K) {
        if (K.table) {
          const T = K.table(t, o);
          const col = (T.num && T.num.length) ? T.num[0] : 1;
          const rows = (T.rows || []).filter(function (r) { return !r.indent; }).slice(0, 3);
          if (T.rows) parts.push(T.rows.length + ' rows' + (rows.length ? '; first: ' + rows.map(function (r) { return r.cells[0] + ' ' + (r.cells[col] === undefined ? '' : r.cells[col]); }).join(', ') : '') + '.');
        }
      } else if (t.cats && t.cats.length) {
        const order = t.cats.map(function (_, ci) { return ci; }).sort(function (a, b) { return rowTotal(t, b) - rowTotal(t, a); }).slice(0, 3);
        parts.push(t.cats.length + ' group' + (t.cats.length === 1 ? '' : 's') + (t.ser && t.ser.length > 1 ? ' in ' + t.ser.length + ' parts' : '') +
          ', total ' + fmt(t.total, t.unit) + '. Largest: ' + order.map(function (ci) { return t.cats[ci].label + ' ' + fmt(rowTotal(t, ci), t.unit); }).join(', ') + '.');
      }
    } catch (e) { /* the title alone is still read */ }
    if (res.total && K) parts.push('Total ' + nf(res.total) + '.');
    parts.push('Every number: the Table view (Enter).');
    return parts.join(' ');
  }
  function chartTitle(d, t) {
    const M = MSU.chartdata.measure(t.measure);
    let s = (t.measure === 'demo' ? 'Demo' : M.name) + ' by ' + String(t.dimName || '').toLowerCase();
    if (t.series && t.seriesName) s += ', split by ' + t.seriesName.toLowerCase();
    if (/^hap/.test(t.dim) || /^hap/.test(t.series)) s += ' (level ' + t.level + ')';
    if (M.usesWith && t.measure !== 'demo') s += ' - against ' + MSU.chartdata.langName(t.with);
    if (t.showAs === 'pctCat') s += ' (% of each group)'; else if (t.showAs === 'pctAll' && M.id !== 'share') s += ' (% of all)'; else if (t.showAs === 'rate') s += ' (% of meanings compared)';
    return s;
  }

  // ---------------------------------------------------------------- Table view (the numbers behind the chart)
  // a kind's Table view: { head: [...], num: [number columns], rows: [{ cells, color, n, indent, muted, path }], foot: [...], totalCol, note }
  function renderKindTable(box, K, t) {
    const T = K.table(t, opts());
    const tbl = el('table', { class: 'tbl ch-table', id: 'ch-table' });
    const isNum = function (j) { return (T.num || []).indexOf(j) >= 0; };
    tbl.appendChild(el('thead', null, el('tr', null, T.head.map(function (h, j) { return el('th', { class: isNum(j) ? 'num' : '' }, h); }))));
    const tb = el('tbody');
    T.rows.forEach(function (r) {
      const tr = el('tr', { 'data-n': r.n, class: r.muted ? 'muted' : null });
      r.cells.forEach(function (c, j) {
        if (j === 0) tr.appendChild(el('td', { style: r.indent ? 'padding-left:' + (8 + r.indent * 14) + 'px' : null }, r.color ? el('i', { class: 'ch-sw', style: 'background:' + r.color }) : null, c));
        else tr.appendChild(el('td', { class: isNum(j) ? 'num' : null, onclick: r.n !== undefined && isNum(j) ? function () { showRecordsN(r.n); } : null }, c));
      });
      tb.appendChild(tr);
    });
    tbl.appendChild(tb);
    tbl.appendChild(el('tfoot', null, el('tr', { class: 'ch-total' }, T.foot.map(function (c, j) { return el('td', { class: isNum(j) ? 'num' + (j === T.totalCol ? ' tot' : '') : null, id: j === T.totalCol ? 'ch-table-total' : null }, c); }))));
    box.appendChild(tbl);
    const notes = (t.note || []).concat(T.note ? [T.note] : []);
    if (notes.length) box.appendChild(el('p', { class: 'muted ch-tnote' }, notes.join(' · ')));
  }
  function renderTable() {
    const box = CH.tableBox, t = CH.shaped;
    if (!box) return;
    box.innerHTML = '';
    if (!t || t.missing || t.empty) { box.appendChild(el('p', { class: 'muted ch-tnote' }, t && t.missing ? t.missing : 'Nothing to show for this scope and these options.')); return; }
    const K = kindOf(def());
    if (K) { renderKindTable(box, K, t); return; }
    const multi = t.ser.length > 1 || !!t.series;
    const tbl = el('table', { class: 'tbl ch-table', id: 'ch-table' });
    const hr = el('tr', null, el('th', null, t.dimName));
    if (multi) t.ser.forEach(function (s) { hr.appendChild(el('th', { class: 'num' }, el('i', { class: 'ch-sw', style: 'background:' + s.color }), s.label)); });
    hr.appendChild(el('th', { class: 'num' }, multi ? 'Total' : t.measureName + (t.unit === '%' ? ' (%)' : '')));
    if (t.unit !== 'samples' && t.unit !== 'words' && t.unit !== 'claims' && t.unit !== 'matches' && t.unit !== '× chance') hr.appendChild(el('th', { class: 'num' }, 'Count'));
    const tb = el('tbody');
    t.cats.forEach(function (c, ci) {
      const tr = el('tr', { 'data-ci': ci }, el('td', null, el('i', { class: 'ch-sw', style: 'background:' + c.color }), c.label));
      if (multi) t.ser.forEach(function (s, si) { tr.appendChild(el('td', { class: 'num', 'data-ci': ci, 'data-si': si, onclick: function () { showRecords(ci, si); } }, fmt(t.values[ci][si], t.unit))); });
      tr.appendChild(el('td', { class: 'num tot', onclick: function () { showRecords(ci, -1); } }, fmt(rowTotal(t, ci), t.unit)));
      if (hr.children.length > (multi ? t.ser.length + 2 : 2)) tr.appendChild(el('td', { class: 'num muted' }, nf(t.counts[ci].reduce(function (a, b) { return a + b; }, 0))));
      tb.appendChild(tr);
    });
    const fr = el('tr', { class: 'ch-total' }, el('td', null, 'Total'));
    if (multi) t.ser.forEach(function (s, si) { fr.appendChild(el('td', { class: 'num' }, fmt(t.values.reduce(function (a, r) { return a + r[si]; }, 0), t.unit))); });
    fr.appendChild(el('td', { class: 'num tot', id: 'ch-table-total' }, fmt(t.total, t.unit)));
    if (hr.children.length > (multi ? t.ser.length + 2 : 2)) fr.appendChild(el('td', { class: 'num muted' }, nf(t.counts.reduce(function (a, r) { return a + r.reduce(function (x, y) { return x + y; }, 0); }, 0))));
    tbl.appendChild(el('thead', null, hr));
    tbl.appendChild(tb);
    tbl.appendChild(el('tfoot', null, fr));
    box.appendChild(tbl);
    if (t.note.length) box.appendChild(el('p', { class: 'muted ch-tnote' }, t.note.join(' · ')));
  }
  function tableCSV(t) {
    const q = function (s) { s = String(s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const K = kindOf(def());
    if (K) {
      const T = K.table(t, opts(), true);
      const out = [T.head.map(q).join(',')];
      T.rows.forEach(function (r) { out.push(r.cells.map(function (c, j) { return q(j === 0 && r.path ? r.path : c); }).join(',')); });
      return '\ufeff' + out.join('\r\n') + '\r\n';
    }
    const head = [t.dimName].concat(t.ser.length > 1 || t.series ? t.ser.map(function (s) { return s.label; }) : []).concat(['Total']);
    const lines = [head.map(q).join(',')];
    t.cats.forEach(function (c, ci) {
      const row = [c.label].concat(t.ser.length > 1 || t.series ? t.values[ci] : []).concat([Math.round(rowTotal(t, ci) * 10) / 10]);
      lines.push(row.map(q).join(','));
    });
    return '﻿' + lines.join('\r\n') + '\r\n';
  }

  // ---------------------------------------------------------------- hover, click (records), Shift+click (drill)
  function hit(ev) {
    const m = ev.target.closest && ev.target.closest('[data-ci],[data-n],[data-hub]');
    if (!m || !CH.svgBox.contains(m)) return null;
    if (m.hasAttribute('data-hub')) return { hub: true };
    if (m.hasAttribute('data-n')) return { n: Number(m.getAttribute('data-n')) };
    return { ci: Number(m.getAttribute('data-ci')), si: Number(m.getAttribute('data-si')) };
  }
  // v08: hover highlight - the piece, its line up and everything below it stay lit, the rest fades. Returns how many faded.
  let litN = null;
  function highlight(n) {
    const box = CH.svgBox;
    if (!box) return 0;
    if (n === litN) return -1;
    litN = n;
    const marks = box.querySelectorAll('[data-n]');
    if (n === null) { marks.forEach(function (e) { e.style.opacity = ''; }); return 0; }
    const K = kindOf(def());
    const lit = K && K.lit ? K.lit(CH.shaped, n) : null;
    let dim = 0;
    marks.forEach(function (e) { const on = !lit || lit.has(Number(e.getAttribute('data-n'))); e.style.opacity = on ? '' : '0.22'; if (!on) dim++; });
    return dim;
  }
  function hubTip() {
    const t = CH.shaped;
    if (!t || !t.hub) return '';
    return '<b>' + esc(t.hub.title) + '</b><br>' + esc(t.hub.value) + (t.hub.sub ? '<br>' + esc(t.hub.sub) : '') + (CH.drill.length ? '<br><span class="muted">Click = one level back out</span>' : '');
  }
  function zoomIn(n) {
    const K = kindOf(def());
    const z = K && K.zoomRef ? K.zoomRef(CH.shaped, n) : null;
    if (!z) return false;
    CH.drill.push({ zref: z.zref, label: z.label });
    CH.records = null;
    refresh();
    return true;
  }
  function zoomOut() {
    if (!CH.drill.length) return false;
    CH.drill.pop();
    CH.records = null;
    refresh();
    return true;
  }
  function tipText(ci, si) {
    const t = CH.shaped;
    if (!t || !t.cats || !t.cats[ci]) return '';
    const c = t.cats[ci];
    const lines = [];
    if (si >= 0 && t.ser[si] && (t.ser.length > 1 || t.series)) {
      lines.push('<b>' + esc(c.label) + '</b> · ' + esc(t.ser[si].label));
      lines.push(fmt(t.values[ci][si], t.unit) + (t.showAs && t.showAs !== 'count' ? ' (' + nf(t.counts[ci][si]) + ' ' + MSU.chartdata.measure(t.measure).unit + ')' : ''));
      if (t.den && t.den[ci]) lines.push(nf(t.counts[ci][si]) + ' of ' + nf(t.den[ci][si]) + ' meanings compared');
      lines.push('Group total: ' + fmt(rowTotal(t, ci), t.unit));
    } else {
      lines.push('<b>' + esc(c.label) + '</b>');
      lines.push(fmt(rowTotal(t, ci), t.unit));
      if (t.unit !== '%' && t.total) lines.push(Math.round(rowTotal(t, ci) / t.total * 1000) / 10 + '% of the whole');
    }
    lines.push('<span class="muted">Click = records' + (canDrill(ci) ? ' · Shift+click = one level down' : '') + '</span>');
    return lines.join('<br>');
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
  function canDrill(ci) {
    const t = CH.shaped;
    if (!t || !t.cats[ci] || t.cats[ci].other || def().noDrill) return false;
    const dd = MSU.chartdata.DIMS[t.dim];
    if (!dd || !dd.drill) return false;
    const M = MSU.chartdata.measure(t.measure);
    if (M.dims.indexOf(dd.drill) < 0) return false;
    if (dd.level && t.level >= 8) return false;
    return true;
  }
  function drill(ci) {
    if (!canDrill(ci)) { MSU.shell.status('No level below ' + (CH.shaped && CH.shaped.cats[ci] ? CH.shaped.cats[ci].label : 'this')); return false; }
    const t = CH.shaped, o = opts();
    const dd = MSU.chartdata.DIMS[t.dim];
    CH.drill.push({ dim: t.dim, key: t.cats[ci].key, level: o.level, label: t.cats[ci].label, back: { dim: o.dim, level: o.level, series: o.series } });
    if (dd.level) setOpt('level', o.level + 1);
    else setOpt('dim', dd.drill);
    if (o.series === dd.drill) setOpt('series', '');
    refresh();
    return true;
  }
  function renderCrumbs() {
    const box = CH.crumbs;
    if (!box) return;
    box.innerHTML = '';
    if (!CH.drill.length) { box.hidden = true; return; }
    box.hidden = false;
    box.appendChild(el('button', { class: 'chip small', onclick: function () { upTo(0); } }, 'All'));
    CH.drill.forEach(function (f, i) {
      box.appendChild(el('span', { class: 'muted' }, '›'));
      box.appendChild(el('button', { class: 'chip small' + (i === CH.drill.length - 1 ? ' on' : ''), onclick: function () { upTo(i + 1); } }, f.label));
    });
  }
  function upTo(n) {
    if (n >= CH.drill.length) return;
    if (kindOf(def())) { CH.drill = CH.drill.slice(0, n); CH.records = null; refresh(); return; }
    const back = CH.drill[n].back;
    CH.drill = CH.drill.slice(0, n);
    setOpt('dim', back.dim); setOpt('level', back.level); setOpt('series', back.series);
    refresh();
  }

  function showRecords(ci, si, quiet) {
    const t = CH.shaped, box = CH.recBox;
    if (!t || !box || !t.cats[ci]) return null;
    CH.records = { ci: ci, si: si };
    let list = [];
    if (si >= 0 && t.recs[ci][si]) list = t.recs[ci][si];
    else t.recs[ci].forEach(function (r) { list = list.concat(r); });
    // claims split by language are in two cells - show each claim once
    if (t.kind === 'claims') list = list.filter(function (x, i, a) { return a.indexOf(x) === i; });
    box.innerHTML = '';
    const what = t.cats[ci].label + (si >= 0 && t.ser[si] && (t.ser.length > 1 || t.series) ? ' · ' + t.ser[si].label : '');
    box.appendChild(el('div', { class: 'ch-rec-head' }, el('b', null, what), el('span', { class: 'muted' }, ' - ' + nf(list.length) + ' record' + (list.length === 1 ? '' : 's')),
      el('button', { class: 'tbtn small', title: 'Close', 'aria-label': 'Close the records', onclick: function () { CH.records = null; box.innerHTML = ''; } }, '✕')));
    const ul = el('div', { class: 'ch-rec-list' });
    const max = 200;
    list.slice(0, max).forEach(function (r) { ul.appendChild(recordRow(t, r)); });
    box.appendChild(ul);
    if (list.length > max) box.appendChild(el('p', { class: 'muted' }, 'Showing the first ' + max + '. Narrow it down with Shift+click (one level down) or the scope.'));
    if (!list.length) box.appendChild(el('p', { class: 'muted' }, t.measure === 'chance' ? 'No matching meanings.' : 'No records here.'));
    if (!quiet) box.scrollIntoView({ block: 'nearest' });
    return { n: list.length, title: what };
  }
  // v08: the records behind piece n of a kind chart
  function showRecordsN(n, quiet) {
    const t = CH.shaped, box = CH.recBox, K = kindOf(def());
    if (!t || !box || !K || !K.records) return null;
    const r = K.records(t, n);
    if (!r) return null;
    CH.records = { n: n };
    return showList(r, quiet);
  }
  // v09: any list in the records box: r = { title, list, kind, row(x) -> element, empty, head (an element above the list) }
  function showList(r, quiet) {
    const box = CH.recBox;
    if (!box || !r) return null;
    const list = r.list || [];
    box.innerHTML = '';
    box.appendChild(el('div', { class: 'ch-rec-head' }, el('b', null, r.title), el('span', { class: 'muted' }, ' - ' + nf(list.length) + ' record' + (list.length === 1 ? '' : 's')),
      el('button', { class: 'tbtn small', title: 'Close', 'aria-label': 'Close the records', onclick: function () { CH.records = null; box.innerHTML = ''; } }, '✕')));
    const ul = el('div', { class: 'ch-rec-list' });
    const max = 200;
    if (r.head) box.appendChild(r.head);
    list.slice(0, max).forEach(function (x) { ul.appendChild(r.row ? r.row(x) : recordRow({ kind: r.kind }, x)); });
    box.appendChild(ul);
    if (list.length > max) box.appendChild(el('p', { class: 'muted' }, 'Showing the first ' + max + '. ' + (r.more || 'Zoom in or narrow the scope to see fewer.')));
    if (!list.length) box.appendChild(el('p', { class: 'muted' }, r.empty || 'No records here.'));
    if (!quiet) box.scrollIntoView({ block: 'nearest' });
    return { n: list.length, title: r.title };
  }
  function recordRow(t, r) {
    if (t.kind === 'samples' || t.kind === 'demo') {
      if (typeof r !== 'number') return el('div', { class: 'ch-r' }, String(r));
      const set = MSU.data.get('aadr');
      const o = {}; set.columns.forEach(function (c, j) { o[c] = set.rows[r][j]; });
      const date = o.modern ? 'present-day' : o.bp === null ? 'no date' : nf(o.bp) + ' BP';
      return el('div', { class: 'ch-r' },
        el('button', { class: 'linkish', title: 'Show it on the map', onclick: function () { MSU.shell.open('map'); MSU.map.select('sample', r); } }, o.id),
        el('span', { class: 'muted' }, ' ' + [o.group, o.country, date].filter(Boolean).join(' · ')),
        el('span', { class: 'ch-r-h' }, [o.y_isogg || o.y, o.mt].filter(function (x) { return x && !MSU.trees.noValue(x); }).join(' / ')),
        // v15: follow this person's lines back to the roots on the Map (real AADR samples only)
        t.kind === 'samples' && MSU.track ? MSU.track.button({ what: 'sample', id: String(o.id) }, '⌖', 'tbtn small ch-r-track') : null);
    }
    if (t.kind === 'words') return el('div', { class: 'ch-r' }, el('b', { dir: MSU.words.dirOf(r.main) }, r.main), el('span', { class: 'muted' }, ' ' + MSU.chartdata.langName(r.lang) + ' · ' + (r.gloss || r.concept) + (r.trans ? ' · ' + r.trans : '')));
    if (t.kind === 'claims') return el('div', { class: 'ch-r' }, el('b', null, (r.a.script || r.a.translit) + ' ⇄ ' + (r.b.script || r.b.translit)),
      el('span', { class: 'muted' }, ' ' + MSU.chartdata.langName(r.a.lang) + ' / ' + MSU.chartdata.langName(r.b.lang) + ' · ' + (r.a.meaning || r.b.meaning || '') + ' · ' + r.label + ' · ' + r.confidence + '/5'));
    if (t.kind === 'langs') {
      const set = MSU.data.get('glottolog');
      const row = set && set.rows[r];
      if (!row) return el('div', { class: 'ch-r' }, String(r));
      const c = function (n) { return row[set.columns.indexOf(n)]; };
      const fam = c('family') ? MSU.data.glottolog(c('family')) : null;
      return el('div', { class: 'ch-r' },
        el('button', { class: 'linkish', title: 'Show it on the map', onclick: function () { MSU.shell.open('map'); MSU.map.select('language', r); } }, c('name')),
        el('span', { class: 'muted' }, ' ' + [c('level'), fam ? fam.name : 'no family', c('macroarea')].filter(Boolean).join(' · ')),
        el('span', { class: 'ch-r-h' }, c('iso') || c('glottocode')));
    }
    if (t.kind === 'concepts') return el('div', { class: 'ch-r' }, el('b', null, r.name),
      el('span', { class: 'muted' }, ' ' + Object.keys(r.words || {}).map(function (L) { return MSU.chartdata.langName(L) + ' ' + r.words[L].join(', '); }).join(' · ')));
    if (t.kind === 'matches' || t.kind === 'chance') return el('div', { class: 'ch-r' }, el('b', null, r.c.name), el('span', null, ': '),
      el('span', { dir: MSU.words.dirOf(r.wa.main) }, r.wa.main), el('span', { class: 'muted' }, ' (' + MSU.chartdata.langName(r.lang) + ') ⇄ '), el('span', { dir: MSU.words.dirOf(r.wb.main) }, r.wb.main),
      r.langB ? el('span', { class: 'muted' }, ' (' + MSU.chartdata.langName(r.langB) + ')') : null,
      el('span', { class: 'ch-r-h' }, r.wa.key2));
    return el('div', { class: 'ch-r' }, String(r));
  }

  // ---------------------------------------------------------------- export: PNG / SVG / Print / Copy image / CSV
  function svgText(svgNode) {
    const node = (svgNode || CH.drawn && CH.drawn.svg);
    if (!node) return '';
    const c = node.cloneNode(true);
    const w = Number(c.getAttribute('width')), h = Number(c.getAttribute('height'));
    c.setAttribute('xmlns', NS);
    c.removeAttribute('class');
    c.querySelectorAll('[data-ci],[data-si],[data-n],[data-hub]').forEach(function (n) { n.style.removeProperty('opacity'); n.style.removeProperty('cursor'); if (!n.getAttribute('style')) n.removeAttribute('style'); });
    const bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('width', w); bg.setAttribute('height', h); bg.setAttribute('fill', colors().bg);
    c.insertBefore(bg, c.firstChild);
    const foot = document.createElementNS(NS, 'text');
    foot.setAttribute('x', w - 10); foot.setAttribute('y', h - 6); foot.setAttribute('text-anchor', 'end'); foot.setAttribute('font-size', '10'); foot.setAttribute('fill', colors().muted);
    foot.textContent = MSU.fullName + ' · ' + MSU.stamp().slice(0, 10);
    c.appendChild(foot);
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(c);
  }
  async function pngBlob(svgNode, scale) {
    const text = svgText(svgNode);
    if (!text) throw new Error('no chart to export');
    const node = svgNode || CH.drawn.svg;
    const w = Number(node.getAttribute('width')), h = Number(node.getAttribute('height'));
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
    await img.decode();
    const k = scale || 2;
    const cv = document.createElement('canvas');
    cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise(function (resolve, reject) { cv.toBlob(function (b) { if (b) resolve(b); else reject(new Error('the picture could not be made')); }, 'image/png'); });
  }
  function fileBase() {
    const t = CH.shaped;
    const s = (t ? t.measureName + '-by-' + t.dimName : 'chart') + (t && t.seriesName ? '-' + t.seriesName : '');
    return 'meestoryu-' + def().id + '-' + s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  }
  async function save(kind) {
    try {
      if (!CH.drawn || CH.drawn.empty && kind !== 'csv') throw new Error('nothing drawn to export');
      let where;
      if (kind === 'svg') where = await MSU.host.saveFile(fileBase() + '.svg', svgText(), 'image/svg+xml');
      else if (kind === 'png') where = await MSU.host.saveFile(fileBase() + '.png', new Uint8Array(await (await pngBlob()).arrayBuffer()), 'image/png');
      else if (kind === 'csv') where = await MSU.host.saveFile(fileBase() + '.csv', tableCSV(CH.shaped), 'text/csv');
      MSU.shell.status(where ? 'Saved ' + where : 'Saved (see your browser downloads)');
      return where || true;
    } catch (e) { MSU.shell.status('Export failed: ' + (e && e.message || e)); return false; }
  }
  async function copyImage() {
    try {
      const b = await pngBlob();
      if (!navigator.clipboard || !window.ClipboardItem) throw new Error('this window cannot put pictures on the clipboard - use Save PNG');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]);
      MSU.shell.status('Chart copied as a picture - paste it into Word, an email ...');
      return true;
    } catch (e) { MSU.shell.status('Copy failed: ' + (e && e.message || e)); return false; }
  }
  function printChart() {
    const text = svgText();
    if (!text) { MSU.shell.status('Nothing to print'); return; }
    const old = MSU.$('#ch-print'); if (old) old.remove();
    const fr = el('iframe', { id: 'ch-print', title: 'print', style: 'position:fixed;right:0;bottom:0;width:0;height:0;border:0' });
    document.body.appendChild(fr);
    const doc = fr.contentWindow.document;
    doc.open();
    doc.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(chartTitle(def(), CH.shaped)) + '</title><style>@page{margin:12mm}body{margin:0}svg{max-width:100%;height:auto}</style></head><body>' +
      text.replace(/^<\?xml[^>]*>\s*/, '') + '</body></html>');
    doc.close();
    setTimeout(function () { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { MSU.shell.status('Print failed: ' + (e && e.message || e)); } }, 250);
  }
  function exportMenu(anchor) {
    const old = MSU.$('#ch-export-menu');
    if (old) { old.remove(); return; }
    const item = function (label, fn, id) { return el('button', { class: 'menu-item', role: 'menuitem', id: id, onclick: function () { menu.remove(); fn(); } }, el('span'), el('span', null, label), el('span')); };
    const menu = el('div', { id: 'ch-export-menu', class: 'menu', role: 'menu', style: 'min-width:220px' }, el('div', { class: 'menu-head' }, 'Export'),
      item('Save PNG picture', function () { save('png'); }, 'ch-ex-png'),
      item('Save SVG (sharp at any size)', function () { save('svg'); }, 'ch-ex-svg'),
      item('Copy picture', copyImage, 'ch-ex-copy'),
      item('Print…', printChart, 'ch-ex-print'),
      item('Save the table (CSV for Excel)', function () { save('csv'); }, 'ch-ex-csv'));
    const r = anchor.getBoundingClientRect();
    menu.style.top = (r.bottom + 4) + 'px';
    menu.style.left = Math.max(8, Math.min(window.innerWidth - 240, r.right - 220)) + 'px';
    document.body.appendChild(menu);
    const close = function (ev) {
      if (ev.type === 'keydown' && ev.key !== 'Escape') return;
      if (ev.type === 'mousedown' && (menu.contains(ev.target) || anchor.contains(ev.target))) return;
      menu.remove();
      document.removeEventListener('mousedown', close, true);
      document.removeEventListener('keydown', close, true);
    };
    document.addEventListener('mousedown', close, true);
    document.addEventListener('keydown', close, true);
    const f = menu.querySelector('.menu-item'); if (f) f.focus();
  }

  // ---------------------------------------------------------------- the page
  function buildList() {
    const box = CH.list;
    if (!box) return;
    box.innerHTML = '';
    const cur = st().chart;
    const groups = [];
    REG.forEach(function (d) { if (groups.indexOf(d.group) < 0) groups.push(d.group); });
    groups.forEach(function (gname) {
      box.appendChild(el('div', { class: 'ch-list-head' }, gname + ' charts'));
      REG.filter(function (d) { return d.group === gname; }).forEach(function (d) {
        const b = el('button', { class: 'ch-pick' + (d.id === cur ? ' on' : ''), 'data-chart': d.id, title: d.what || d.name, 'aria-pressed': String(d.id === cur),
          onclick: function () { choose(d.id); } });
        b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (d.icon || '<rect x="4" y="5" width="16" height="14" rx="2"/>') + '</svg>';
        b.appendChild(el('span', null, d.name));
        box.appendChild(b);
      });
    });
    box.appendChild(el('p', { class: 'muted ch-list-more' }, 'Map extras (migration flows, sample density) are on the Map page\'s Layers panel.'));
  }
  function choose(id) {
    if (!REG.some(function (d) { return d.id === id; })) return false;
    const was = def();
    const wasO = opts();
    saveSt({ chart: id });
    // carry what is being counted over to the new chart (its own options stay its own)
    if (was.id !== id) {
      const K1 = kindOf(was), K2 = kindOf(def(id));
      if (!K1 && !K2) { CH.drill = []; setOpt('measure', wasO.measure, id); setOpt('dim', wasO.dim, id); if (wasO.series) setOpt('series', wasO.series, id); setOpt('level', wasO.level, id); setOpt('with', wasO.with, id); }
      else if (K1 && K1 === K2 && K2.carry) {
        // the same kind (sunburst -> treemap ...): keep what is counted and where you zoomed to (like FolderSizes)
        const keep = K2.carry(wasO);
        Object.keys(keep).forEach(function (k) { setOpt(k, keep[k], id); });
      } else CH.drill = [];
      litN = null;
    }
    MSU.$$('.ch-pick', CH.list).forEach(function (b) { const on = b.dataset.chart === id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    return refresh();
  }
  function setLock(on) {
    saveSt({ locked: !!on, lockedScope: on ? MSU.scope.get() : null });
    refreshLock();
    return refresh();
  }
  function refreshLock() {
    const s = st();
    if (CH.lockBtn) { CH.lockBtn.classList.toggle('on', s.locked); CH.lockBtn.setAttribute('aria-pressed', String(s.locked)); CH.lockBtn.lastChild.textContent = s.locked ? 'Locked' : 'Lock'; }
    if (CH.scopeTxt) { CH.scopeTxt.textContent = scopeText(scopeNow()); CH.scopeTxt.title = s.locked ? 'Locked: this chart keeps this scope when the scope chip changes' : 'Follows the scope chip (top bar)'; }
  }
  function setFoot(text) {
    if (!CH.foot) return;
    if (text) { CH.foot.textContent = text; return; }
    const t = CH.shaped;
    if (!t) { CH.foot.textContent = ''; return; }
    const parts = [];
    const K = kindOf(def());
    if (K) { if (!t.missing && !t.empty && K.foot) parts.push(K.foot(t, CH.drawn)); }
    else if (!t.missing && !t.empty) parts.push(t.cats.length + ' group' + (t.cats.length === 1 ? '' : 's') + ', total ' + fmt(t.total, t.unit));
    parts.push.apply(parts, t.note || []);
    parts.push('counted in ' + Math.round(CH.lastBuildMs) + ' ms, drawn in ' + Math.round(CH.lastDrawMs) + ' ms');
    CH.foot.textContent = parts.join(' · ');
  }
  function isActive() { return CH.sec && CH.sec.classList.contains('active'); }

  function build(sec) {
    sec.classList.add('charts-page');
    CH.sec = sec;
    CH.list = el('nav', { class: 'ch-list', 'aria-label': 'Charts' });
    CH.scopeTxt = el('span', { class: 'ch-scope', id: 'ch-scope' });
    CH.lockBtn = el('button', { class: 'chip small', id: 'ch-lock', 'aria-pressed': 'false', title: 'Lock = this chart keeps its scope when the scope chip changes',
      onclick: function () { setLock(!st().locked); } }, el('span', null, '🔒 '), el('span', null, 'Lock'));
    CH.viewSeg = el('div', { class: 'seg small', role: 'radiogroup', 'aria-label': 'View' },
      el('button', { 'data-view': 'chart', role: 'radio', id: 'ch-view-chart', onclick: function () { saveSt({ view: 'chart' }); redraw(); } }, 'Chart'),
      el('button', { 'data-view': 'table', role: 'radio', id: 'ch-view-table', onclick: function () { saveSt({ view: 'table' }); redraw(); } }, 'Table'));
    CH.exportBtn = el('button', { class: 'btn small', id: 'ch-export', 'aria-haspopup': 'menu', onclick: function () { exportMenu(CH.exportBtn); } }, 'Export ▾');
    // v12: save this chart as a view (one click brings it back) / link it to a note (it is saved as a view first)
    CH.saveViewBtn = el('button', { class: 'btn small', id: 'ch-saveview', title: 'Save this chart, its options, the scope and the palette as a view (top bar: Views)',
      onclick: function () { MSU.views.menu(CH.saveViewBtn); } }, '☆ Save view');
    CH.noteBtn = MSU.notebook.noteButton(async function () {
      const v = await MSU.views.save('', 'charts');
      return { type: 'view', id: v.id, label: v.name };
    });
    CH.noteBtn.id = 'ch-note';
    CH.crumbs = el('div', { class: 'ch-crumbs', id: 'ch-crumbs', hidden: true });
    const bar = el('div', { class: 'tr-toolbar ch-toolbar' },
      el('span', { class: 'muted' }, 'Scope:'), CH.scopeTxt, CH.lockBtn, CH.crumbs, el('span', { class: 'grow' }), CH.viewSeg, CH.saveViewBtn, CH.noteBtn, CH.exportBtn);
    CH.svgBox = el('div', { class: 'ch-svgbox', id: 'ch-svgbox' });
    CH.tableBox = el('div', { class: 'ch-tablebox', id: 'ch-tablebox', hidden: true });
    CH.tip = el('div', { class: 'ch-tip', role: 'tooltip', hidden: true });
    CH.area = el('div', { class: 'ch-area' }, CH.svgBox, CH.tableBox, CH.tip);
    CH.ctl = el('div', { class: 'tr-panel ch-ctl', id: 'ch-ctl', role: 'region', 'aria-label': 'Chart options' });
    CH.foot = el('div', { class: 'tr-foot muted', id: 'ch-foot' });
    sec.appendChild(bar);
    sec.appendChild(el('div', { class: 'tr-main' }, CH.list, el('div', { class: 'ch-mid' }, CH.area), CH.ctl));
    sec.appendChild(CH.foot);
    CH.built = true;
    buildList();

    // v13: keyboard - Enter on the chart = its Table view (every number, rows you can Tab through); Escape there = back
    CH.svgBox.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' || ev.target.tagName.toLowerCase() !== 'svg') return;
      ev.preventDefault();
      saveSt({ view: 'table' }); redraw();
      const tb = CH.tableBox.querySelector('table, button, [tabindex]');
      if (tb) { if (!tb.hasAttribute('tabindex') && tb.tagName === 'TABLE') tb.setAttribute('tabindex', '0'); tb.focus(); }
    });
    CH.tableBox.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      saveSt({ view: 'chart' }); redraw();
      const svgN = CH.svgBox.querySelector('svg'); if (svgN) svgN.focus();
    });
    CH.svgBox.addEventListener('mousemove', function (ev) {
      const h = hit(ev);
      const K = kindOf(def());
      if (K && opts().highlight) highlight(h && h.n !== undefined ? h.n : null);
      if (!h) { CH.tip.hidden = true; return; }
      CH.tip.innerHTML = h.hub ? hubTip() : h.n !== undefined ? (K && K.tip ? K.tip(CH.shaped, h.n, opts()) : '') : tipText(h.ci, h.si);
      if (!CH.tip.innerHTML) { CH.tip.hidden = true; return; }
      CH.tip.hidden = false;
      const r = CH.area.getBoundingClientRect();
      let x = ev.clientX - r.left + 14, y = ev.clientY - r.top + 12;
      if (x + CH.tip.offsetWidth > r.width - 8) x = ev.clientX - r.left - CH.tip.offsetWidth - 12;
      if (y + CH.tip.offsetHeight > r.height - 8) y = ev.clientY - r.top - CH.tip.offsetHeight - 10;
      CH.tip.style.left = Math.max(4, x) + 'px'; CH.tip.style.top = Math.max(4, y) + 'px';
    });
    CH.svgBox.addEventListener('mouseleave', function () { CH.tip.hidden = true; if (litN !== null) highlight(null); });
    CH.svgBox.addEventListener('click', function (ev) {
      const h = hit(ev);
      if (!h) return;
      const K = kindOf(def());
      if (h.hub) { if (K) zoomOut(); return; }
      if (h.n !== undefined) {
        const o = opts();
        // v09: a kind's own click (PCA: show the dot on the map); Shift+click = its records
        if (!ev.shiftKey && K && K.click && K.click(CH.shaped, h.n, o)) { CH.tip.hidden = true; return; }
        // click = zoom in (Enable Zoom on, a piece with pieces under it); Shift+click (or a piece you cannot go into) = its records
        if (!ev.shiftKey && o.zoom && K && K.canZoom && K.canZoom(CH.shaped, h.n)) { CH.tip.hidden = true; litN = null; zoomIn(h.n); }
        else showRecordsN(h.n);
        return;
      }
      if (ev.shiftKey) drill(h.ci); else showRecords(h.ci, h.si);
    });
    if (window.ResizeObserver) {
      let raf = 0;
      CH.ro = new ResizeObserver(function () { if (raf || !isActive()) return; raf = requestAnimationFrame(function () { raf = 0; if (CH.table) redraw(); }); });
      CH.ro.observe(CH.area);
    }
    MSU.on('page', function (id) { if (id === 'charts') { refreshLock(); refresh(); } });
    MSU.on('scope', function () { refreshLock(); if (!st().locked && isActive()) { CH.drill = []; refresh(); } else CH.cacheKey = ''; });
    MSU.on('palette', function () { CH.cacheKey = ''; if (isActive()) refresh(); });
    MSU.on('glow', function () { if (CH.svgBox && MSU.glow) MSU.glow.decorate(CH.svgBox); }); // v18: Glow this
    MSU.on('theme', function () { if (isActive() && CH.table) redraw(); });
    MSU.on('data', function () { CH.cacheKey = ''; if (isActive()) refresh(); });
    MSU.on('store', function (e) { if (e && e.kind && e.kind !== 'claims') return; CH.cacheKey = ''; if (isActive() && (opts().measure === 'claims' || /^(claims|borrowed|mixed)$/.test(opts().what || ''))) refresh(); });
    refreshLock();
  }

  // ---------------------------------------------------------------- v12: saved views + reports
  // what is on the page now (views.js keeps it in a saved view): the resolved options, the zoom / drill path, a picture
  function viewState() {
    const d = def(), K = kindOf(d);
    const drawn = CH.drawn && CH.drawn.svg && !CH.drawn.empty;
    let drill = [];
    try { drill = JSON.parse(JSON.stringify(CH.drill)); } catch (e) { drill = []; }
    return {
      id: d.id, name: d.name, kind: K ? K.id : 'table', opts: JSON.parse(JSON.stringify(opts())), drill: drill,
      title: drawn ? CH.drawn.svg.getAttribute('aria-label') || d.name : d.name,
      svg: drawn ? svgText() : '', tableSource: CH.table && typeof CH.table.source === 'string' ? CH.table.source : '',
      view: st().view,
    };
  }
  // put a saved chart state back (settings "charts" + the zoom / drill path)
  function applyView(s, drill) {
    if (s) MSU.settings.set('charts', JSON.parse(JSON.stringify(s)));
    CH.drill = [];
    try { CH.drill = Array.isArray(drill) ? JSON.parse(JSON.stringify(drill)) : []; } catch (e) { CH.drill = []; }
    CH.cacheKey = ''; CH.records = null; litN = null;
    buildList(); refreshLock();
    return isActive() ? refresh() : Promise.resolve(null);
  }
  // draw a saved chart state into a box of its own (the page is not touched): a report's fresh, light picture.
  // -> { svg, title, empty, error, opts, tableSource }
  async function renderView(s, drill, scope, size, theme) {
    size = size || { w: 900, h: 560 };
    const keep = { s: MSU.settings.get('charts'), drill: CH.drill, table: CH.table, shaped: CH.shaped, key: CH.cacheKey, a: CH.pickA, b: CH.pickB };
    const root = document.documentElement, keepTheme = root.getAttribute('data-theme');
    const box = el('div', { style: 'position:absolute;left:-10000px;top:0;width:' + size.w + 'px;height:' + size.h + 'px' });
    document.body.appendChild(box);
    try {
      const base = JSON.parse(JSON.stringify(s || keep.s || {}));
      // the view's own scope (a locked chart keeps its locked scope)
      if (!(base.locked && base.lockedScope)) { base.locked = true; base.lockedScope = scope || MSU.scope.get(); }
      MSU.settings.set('charts', base);
      CH.drill = [];
      try { CH.drill = Array.isArray(drill) ? JSON.parse(JSON.stringify(drill)) : []; } catch (e) { CH.drill = []; }
      if (theme) { root.setAttribute('data-theme', theme); CH.forceTheme = theme; }
      const d = def(), o = opts(), K = kindOf(d);
      const q = query();
      let t;
      try { t = K ? await K.build(q) : await MSU.chartdata.build(q); }
      catch (e) { t = K ? { kind: K.id, missing: '', note: [] } : MSU.chartdata.emptyTable(); t.missing = 'Could not count: ' + (e && e.message || e); }
      CH.table = t;
      const shaped = shapeNow();
      const r = drawInto(box, d, shaped, o, size);
      return {
        svg: r.empty && !r.error ? svgText(r.svg) : r.error ? '' : svgText(r.svg), title: r.svg ? r.svg.getAttribute('aria-label') || d.name : d.name,
        empty: !!r.empty, error: r.error || shaped.missing || '', opts: JSON.parse(JSON.stringify(o)), tableSource: typeof t.source === 'string' ? t.source : '', total: r.total,
      };
    } finally {
      root.setAttribute('data-theme', keepTheme || 'dark');
      CH.forceTheme = null;
      box.remove();
      MSU.settings.set('charts', keep.s);
      CH.drill = keep.drill; CH.table = keep.table; CH.shaped = keep.shaped; CH.cacheKey = keep.key; CH.pickA = keep.a; CH.pickB = keep.b;
    }
  }

  // ---------------------------------------------------------------- self test hooks
  const test = {
    // draw a chart with a table in a hidden box of its own (the page is not touched)
    drawWith: function (id, t, extraOpts, size) {
      const d = def(id);
      const box = el('div', { style: 'position:absolute;left:-10000px;top:0;width:' + ((size && size.w) || 720) + 'px;height:' + ((size && size.h) || 460) + 'px' });
      document.body.appendChild(box);
      const K = kindOf(d);
      if (K) {
        // a kind chart: t = what K.build() gives (the self test makes one with MSU.hier.demo...)
        try {
          const o = Object.assign({ topN: 0, other: true, minPct: 0, labels: true }, K.defaults || {}, d.defaults || {});
          toggleDefaults(o, d);
          (d.extra || []).forEach(function (x) { if (o[x.id] === undefined) o[x.id] = x.def; });
          Object.assign(o, extraOpts || {});
          if (K.fix) K.fix(o, d);
          const s = K.shape(t, o, d);
          const r = drawInto(box, d, s, o, { w: (size && size.w) || 720, h: (size && size.h) || 460 });
          r.shaped = s;
          r.tableTotal = s.empty || s.missing ? 0 : s.total;
          r.svgText = r.empty ? '' : svgText(r.svg);
          r.node = r.svg;
          r.cleanup = function () { box.remove(); };
          return r;
        } catch (e) { box.remove(); throw e; }
      }
      try {
        const o = Object.assign({}, COMMON, d.defaults || {}, extraOpts || {});
        toggleDefaults(o, d);
        (d.extra || []).forEach(function (x) { if (o[x.id] === undefined) o[x.id] = x.def; });
        let s = MSU.chartdata.shape(t, { showAs: d.forceShowAs && t.ser.length > 1 ? d.forceShowAs : 'count', topN: o.topN, other: true, topSeries: d.series === 'two' ? 0 : (d.maxSeries || 8) });
        if (d.series === 'two' && !s.empty && !s.missing) s = pickTwo(s, o);
        const r = drawInto(box, d, s, o, { w: (size && size.w) || 720, h: (size && size.h) || 460 });
        r.tableTotal = s.total;
        r.svgText = r.empty ? '' : svgText(r.svg);
        r.node = r.svg;
        r.cleanup = function () { box.remove(); };
        return r;
      } catch (e) { box.remove(); throw e; }
    },
    pngOf: async function (svgNode) { return await pngBlob(svgNode, 1); },
    svgText: svgText,
    choose: choose,
    set: async function (p) { Object.keys(p).forEach(function (k) { setOpt(k, p[k]); }); return await refresh(); },
    refresh: refresh,
    idle: async function () { let p; do { p = CH.pending; await p; } while (p !== CH.pending); },
    shaped: function () { return CH.shaped; },
    drawn: function () { return CH.drawn; },
    view: function (v) { saveSt({ view: v }); redraw(); return CH.tableBox && !CH.tableBox.hidden; },
    tableTotalText: function () { const c = MSU.$('#ch-table-total'); return c ? c.textContent : ''; },
    tableRows: function () { return MSU.$$('#ch-table tbody tr').length; },
    click: function (ci, si) { return showRecords(ci, si === undefined ? -1 : si); },
    drill: drill,
    crumbs: function () { return CH.drill.map(function (f) { return f.label; }); },
    up: upTo,
    lock: setLock,
    locked: function () { return st().locked; },
    tip: function (ci, si) { return tipText(ci, si === undefined ? -1 : si); },
    controls: function () { return MSU.$$('#ch-ctl [data-ctl]').map(function (n) { return n.getAttribute('data-ctl'); }); },
    options: opts,
    state: function () { return JSON.parse(JSON.stringify(st())); },
    restore: function (s) { MSU.settings.set('charts', s); CH.drill = []; CH.cacheKey = ''; buildList(); refreshLock(); },
    timing: function () { return { buildMs: CH.lastBuildMs, drawMs: CH.lastDrawMs, ms: CH.lastMs }; },
    exportName: fileBase,
    csv: function () { return CH.shaped ? tableCSV(CH.shaped) : ''; },
    // v08
    zoomIn: async function (n) { if (!zoomIn(n)) return null; return await CH.pending; },
    zoomOut: async function () { if (!zoomOut()) return null; return await CH.pending; },
    clickHub: async function () {
      const hub = CH.svgBox && CH.svgBox.querySelector('[data-hub]');
      if (!hub) return null;
      const was = CH.pending;
      hub.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      if (CH.pending !== was) await CH.pending;
      return CH.shaped;
    },
    clickPiece: async function (n, shift) {
      const m = CH.svgBox && CH.svgBox.querySelector('[data-n="' + n + '"]');
      if (!m) return null;
      const was = CH.pending;
      m.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: !!shift }));
      if (CH.pending !== was) await CH.pending;
      return CH.shaped;
    },
    hover: function (n) { litN = undefined; return highlight(n); },
    records: function (n) { return showRecordsN(n, true); },
    toggle: setToggle,
    kindOf: function (id) { const K = kindOf(def(id)); return K ? K.id : 'table'; },
  };

  MSU.charts = {
    register: register, kind: kind, kinds: KINDS, TOGGLES: TOGGLES, list: function () { return REG.slice(); }, get: def, H: H,
    ui: { select: select, num: num, check: check, langSelect: langSelect },
    glowKeyOf: glowKeyOf, // v18
    showList: function (r, quiet) { return showList(r, quiet); },
    build: build, refresh: refresh, redraw: redraw, choose: choose, options: opts, setOption: setOpt,
    exportPNG: function () { return save('png'); }, exportSVG: function () { return save('svg'); }, copyImage: copyImage, print: printChart,
    isActive: isActive,
    // v12: saved views + reports
    viewState: viewState, applyView: applyView, renderView: renderView, currentSvg: function () { return CH.drawn && !CH.drawn.empty ? svgText() : ''; },
    test: test,
  };
})();
