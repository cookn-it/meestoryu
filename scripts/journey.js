// MeeStory U - journey.js: the journey of one Y-DNA or mtDNA line through time (MeeStory U v06).
//   Pick a branch -> its ancient samples (AADR) are put into time steps and regions; each region + time step with
//   enough samples is a STOP on the map. An arrow joins each region's first stop to the nearest earlier stop.
//   Three knobs (shared by the Map panel and the Trees page):
//     Relatedness  0 = only this branch (and its sub-branches); 1, 2 ... = go that many levels up the tree, so more
//                  closely related lines count too (a looser match)
//     Min samples  a stop needs at least this many samples of the line
//     Min share    ... and the line must be at least this % of that region's samples (with a haplogroup) at that time
//   The arrows are a guide to look closer, not a proven route.
//
//   MSU.journey.compute(kind, id, {rel, minN, minShare}) -> { stops, links, steps, anc, ... } (no drawing)
//   MSU.journey.open(kind, id) / close() / play() / stop() / setStep(i) / set({rel, minN, minShare})
//   MSU.journey.panel() (the Map's panel), section(kind, id) (the Trees page's part), drawOnMap(ctx, view)
//   Settings "journey": kind, id, rel, minN, minShare, speed.
// MeeStory U v10: MSU.journey.flows = migration flows - every branch's first arrivals per region + time step as arrows
//   (width = samples sharing a branch), drawn on the Map inside its time window. Settings "flows": on, kind, rel, minN, minShare.
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const TAU = Math.PI * 2;
  // time steps (years BP, from - to], oldest first. The first one also takes everything older than 50,000 BP.
  const BINS = [[50000, 30000], [30000, 20000], [20000, 15000], [15000, 12000], [12000, 10000], [10000, 8000], [8000, 6000],
    [6000, 5000], [5000, 4000], [4000, 3000], [3000, 2000], [2000, 1000], [1000, 500], [500, -1000]];
  const DEF = { kind: 'mt', id: 'L3', rel: 0, minN: 2, minShare: 0, speed: 1 };
  const LIMITS = { rel: [0, 12], minN: [1, 30], minShare: [0, 50] };
  const STEP_MS = 1200;              // one time step at 1x (v14: the Map's speed setting, 0.09x - 4x, is read at every step)
  function speedNow() { return MSU.map ? Number(MSU.map.options().speed) || 1 : 1; }
  function stepMs(speed) { const sp = Number(speed === undefined ? speedNow() : speed); return STEP_MS / (sp > 0 ? sp : 1); }

  const J = {
    box: null, dyn: null, knobs: { rel: [], minN: [], minShare: [] }, sections: [],
    isOpen: false, res: null, step: -1, timer: 0, dir: 1, lit: null, drawn: [], kindSeg: null, idIn: null,
  };

  function opts() {
    const o = Object.assign({}, DEF, MSU.settings.get('journey') || {});
    Object.keys(LIMITS).forEach(function (k) { o[k] = MSU.clamp(Math.round(Number(o[k])), LIMITS[k][0], LIMITS[k][1]); if (isNaN(o[k])) o[k] = DEF[k]; });
    if (o.kind !== 'y' && o.kind !== 'mt') o.kind = 'mt';
    return o;
  }
  function setOpts(p) { MSU.settings.set('journey', Object.assign(opts(), p)); }
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  function fmtYear(bp) { return MSU.map && MSU.map.fmtYear ? MSU.map.fmtYear(bp) : fmt(bp) + ' BP'; }
  function binLabel(b) {
    const x = BINS[b];
    if (!x) return 'all times';
    if (b === 0) return 'before ' + fmtYear(x[1]);
    if (b === BINS.length - 1) return 'after ' + fmtYear(x[0]);
    return fmtYear(x[0]) + ' – ' + fmtYear(x[1]);
  }
  function binOf(bp) {
    if (bp === null || bp === undefined || isNaN(bp)) return -1;
    if (bp > BINS[0][1]) return 0;
    for (let b = 1; b < BINS.length; b++) if (bp > BINS[b][1]) return b;
    return BINS.length - 1;
  }
  function regions() { return MSU.scope.REGIONS; }
  function regName(r) { const R = regions()[r]; return R ? R.name : '?'; }

  // ---------------------------------------------------------------- the samples, ready to count (cached per dataset)
  const cache = new WeakMap();
  function prep(set, kind) {
    let e = cache.get(set);
    if (!e) {
      const c = function (n) { return set.columns.indexOf(n); };
      const iLat = c('lat'), iLon = c('lon'), iBp = c('bp');
      const n = set.rows.length;
      const R = regions();
      const ids = R.map(function (r) { return r.id; });
      e = { n: n, lat: new Float32Array(n), lon: new Float32Array(n), bp: new Float64Array(n), bin: new Int8Array(n), reg: new Int8Array(n), kinds: {} };
      for (let i = 0; i < n; i++) {
        const r = set.rows[i];
        const la = r[iLat] === null || r[iLat] === '' ? NaN : Number(r[iLat]), lo = r[iLon] === null || r[iLon] === '' ? NaN : Number(r[iLon]);
        const bp = r[iBp] === null || r[iBp] === '' ? NaN : Number(r[iBp]);
        e.lat[i] = la; e.lon[i] = lo; e.bp[i] = bp;
        e.bin[i] = binOf(bp);
        const id = isNaN(la) || isNaN(lo) ? null : MSU.scope.regionOf(la, lo);
        e.reg[i] = id ? ids.indexOf(id) : -1;
      }
      cache.set(set, e);
    }
    const nodes = MSU.trees.sampleNodes(set, kind);
    let k = e.kinds[kind];
    if (!k || k.nodes !== nodes) {
      // every sample with a haplogroup of this tree, per time step + region (the "share" is counted against these)
      const NR = regions().length;
      const totals = new Int32Array(BINS.length * NR);
      if (nodes) for (let i = 0; i < e.n; i++) if (nodes[i] >= 0 && e.bin[i] >= 0 && e.reg[i] >= 0) totals[e.bin[i] * NR + e.reg[i]]++;
      k = e.kinds[kind] = { nodes: nodes, totals: totals };
    }
    return { base: e, nodes: k.nodes, totals: k.totals };
  }

  function gcDist(a, b) { // great-circle distance (radians) between two stops
    const r = Math.PI / 180;
    const s = Math.sin((b.lat - a.lat) * r / 2), t = Math.sin((b.lon - a.lon) * r / 2);
    const h = s * s + Math.cos(a.lat * r) * Math.cos(b.lat * r) * t * t;
    return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  // ---------------------------------------------------------------- the journey (no drawing)
  function compute(kind, id, o) {
    o = Object.assign({ rel: 0, minN: 2, minShare: 0 }, o || {});
    const t0 = performance.now();
    const out = { kind: kind, id: id, error: '', stops: [], links: [], steps: [], inBranch: 0, placed: 0, rel: 0, wantRel: o.rel, minN: o.minN, minShare: o.minShare };
    const name = MSU.trees ? MSU.trees.NAME[kind] : kind;
    const m = MSU.trees && MSU.trees.model(kind);
    if (!m) { out.error = 'The ' + name + ' tree is not loaded' + (kind === 'y' ? ' (first-run download)' : ''); return out; }
    let v = m.byId.get(id);
    if (v === undefined) { const r = MSU.trees.resolve(kind, id); v = r ? r.v : undefined; }
    if (v === undefined || v < 0) { out.error = '"' + id + '" is not in the ' + name + ' tree'; return out; }
    const set = MSU.data.get('aadr');
    if (!set) { out.error = 'Ancient DNA samples (AADR) are not downloaded yet'; return out; }
    let anc = v, rel = 0;
    while (rel < o.rel && m.parent[anc] >= 0) { anc = m.parent[anc]; rel++; }
    const lo = anc, hi = anc + m.size[anc];
    const P = prep(set, kind), B = P.base;
    if (!P.nodes) { out.error = 'no samples matched to the ' + name + ' tree'; return out; }
    const NB = BINS.length, NR = regions().length, N = NB * NR;
    const cnt = new Int32Array(N), sLat = new Float64Array(N), sCos = new Float64Array(N), sSin = new Float64Array(N), oldest = new Float64Array(N).fill(-Infinity);
    for (let i = 0; i < B.n; i++) {
      const u = P.nodes[i];
      if (u < lo || u >= hi) continue;
      out.inBranch++;
      const b = B.bin[i], r = B.reg[i];
      if (b < 0 || r < 0) continue;
      out.placed++;
      const k = b * NR + r;
      cnt[k]++;
      sLat[k] += B.lat[i];
      const a = B.lon[i] * Math.PI / 180;
      sCos[k] += Math.cos(a); sSin[k] += Math.sin(a);
      if (B.bp[i] > oldest[k]) oldest[k] = B.bp[i];
    }
    for (let b = 0; b < NB; b++) {
      for (let r = 0; r < NR; r++) {
        const k = b * NR + r, n = cnt[k];
        if (!n) continue;
        const total = P.totals[k] || n;
        const share = n / total;
        if (n < o.minN || share * 100 + 1e-9 < o.minShare) continue;
        out.stops.push({ b: b, r: r, n: n, total: total, share: share, lat: sLat[k] / n, lon: Math.atan2(sSin[k], sCos[k]) * 180 / Math.PI, oldest: oldest[k], first: false, from: null });
      }
    }
    // order: oldest time step first, the biggest stop first inside a step
    out.stops.sort(function (x, y) { return x.b - y.b || y.n - x.n; });
    const seen = new Set();
    out.stops.forEach(function (s, j) {
      if (seen.has(s.r)) return;
      seen.add(s.r);
      s.first = true;
      let best = null, bd = Infinity;
      for (let q = 0; q < j; q++) {
        const e = out.stops[q];
        if (e.b >= s.b) break;
        const d = gcDist(e, s);
        if (d < bd) { bd = d; best = e; }
      }
      if (best) { s.from = best; out.links.push({ from: best, to: s }); }
    });
    out.steps = Array.from(new Set(out.stops.map(function (s) { return s.b; }))).sort(function (a, b) { return a - b; });
    out.v = v; out.anc = anc; out.ancId = m.ids[anc]; out.lineId = m.ids[v]; out.rel = rel;
    out.ancSize = m.size[anc];
    out.maxN = out.stops.reduce(function (a, s) { return Math.max(a, s.n); }, 0);
    out.tmrca = kind === 'y' ? m.value(anc, 'tmrca') : null;
    out.ms = performance.now() - t0;
    return out;
  }

  // ---------------------------------------------------------------- colours (the Chart Palette: oldest -> newest)
  let rampKey = '', ramp = null;
  function binColor(b) {
    const p = MSU.palettes.current();
    const key = p.id + '|' + MSU.settings.resolvedTheme();
    if (key !== rampKey) {
      rampKey = key;
      const c = p.colors;
      ramp = window.d3 && window.d3.interpolateRgbBasis ? window.d3.interpolateRgbBasis([c[3], c[0], c[2], c[4]]) : null;
    }
    const t = BINS.length > 1 ? b / (BINS.length - 1) : 0;
    return ramp ? ramp(t) : p.colors[b % p.colors.length];
  }
  function radius(n) { return Math.min(20, 5 + 2.6 * Math.sqrt(n)); }

  // ---------------------------------------------------------------- drawing on the Map (screen pixels)
  function visibleStops() {
    const r = J.res;
    if (!r || r.error) return [];
    if (J.step < 0 || J.step >= r.steps.length) return r.stops;
    const bMax = r.steps[J.step];
    return r.stops.filter(function (s) { return s.b <= bMax; });
  }
  function drawOnMap(ctx, v) {
    J.drawn = [];
    const r = J.res;
    if (!r || r.error || !v.proj) return 0;
    const cur = J.step >= 0 && J.step < r.steps.length ? r.steps[J.step] : -1;
    const pos = function (s) {
      let p = null;
      try { p = v.proj([s.lon, s.lat]); } catch (e) { p = null; }
      return p ? [p[0] * v.k + v.x, p[1] * v.k + v.y] : null;
    };
    const vis = visibleStops();
    // arrows first
    ctx.lineCap = 'round';
    r.links.forEach(function (l) {
      if (vis.indexOf(l.to) < 0) return;
      const a = pos(l.from), b = pos(l.to);
      if (!a || !b) return;
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (len < 4) return;
      const cx = (a[0] + b[0]) / 2 - dy * 0.18, cy = (a[1] + b[1]) / 2 + dx * 0.18;
      const rb = radius(l.to.n) + 3;
      // stop the line at the edge of the target circle
      const tx = b[0] - (b[0] - cx) / Math.hypot(b[0] - cx, b[1] - cy) * rb, ty = b[1] - (b[1] - cy) / Math.hypot(b[0] - cx, b[1] - cy) * rb;
      const col = binColor(l.to.b);
      ctx.globalAlpha = cur < 0 || l.to.b === cur ? 0.95 : 0.5;
      ctx.strokeStyle = v.C.halo; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(cx, cy, tx, ty); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(cx, cy, tx, ty); ctx.stroke();
      // arrow head
      const ang = Math.atan2(ty - cy, tx - cx), hs = 9;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(tx, ty);
      ctx.lineTo(tx - hs * Math.cos(ang - 0.42), ty - hs * Math.sin(ang - 0.42));
      ctx.lineTo(tx - hs * Math.cos(ang + 0.42), ty - hs * Math.sin(ang + 0.42));
      ctx.closePath(); ctx.fill();
    });
    // stops: older ones under newer ones
    ctx.font = '600 10.5px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif');
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    vis.forEach(function (s) {
      const p = pos(s);
      if (!p || p[0] < -30 || p[0] > v.w + 30 || p[1] < -30 || p[1] > v.h + 30) return;
      const R = radius(s.n);
      ctx.globalAlpha = cur < 0 || s.b === cur ? 0.95 : 0.55;
      ctx.beginPath(); ctx.arc(p[0], p[1], R, 0, TAU);
      ctx.fillStyle = binColor(s.b); ctx.fill();
      ctx.lineWidth = s.b === cur ? 2.6 : 1.4; ctx.strokeStyle = s.b === cur ? v.C.ring : v.C.halo; ctx.stroke();
      if (R >= 9) { ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.fillText(fmt(s.n), p[0], p[1] + 0.5); }
      J.drawn.push({ x: p[0], y: p[1], r: R, s: s });
    });
    ctx.globalAlpha = 1;
    return J.drawn.length;
  }
  function pickAt(sx, sy) {
    for (let i = J.drawn.length - 1; i >= 0; i--) { const d = J.drawn[i]; if (Math.hypot(d.x - sx, d.y - sy) <= d.r + 2) return d.s; }
    return null;
  }
  function tipText(s) {
    const r = J.res;
    const name = r ? (r.rel ? r.ancId + ' (' + r.lineId + ' + relatives)' : r.ancId) : '';
    return [el('strong', null, regName(s.r) + ' · ' + binLabel(s.b)),
      el('div', null, fmt(s.n) + ' sample' + (s.n === 1 ? '' : 's') + ' of ' + name),
      el('div', { class: 'muted' }, Math.round(100 * s.share) + '% of the ' + fmt(s.total) + ' samples there and then with a ' + (r ? MSU.trees.NAME[r.kind] : '') + ' haplogroup'),
      el('div', { class: 'muted' }, 'oldest ' + fmtYear(s.oldest) + (s.first ? ' · first stop in this region' + (s.from ? ' (arrow from ' + regName(s.from.r) + ')' : '') : '')),
      el('div', { class: 'muted', style: 'font-size:11px;margin-top:3px' }, 'Arrows are a guide to look closer, not a proven route.')];
  }

  // ---------------------------------------------------------------- the knobs (Map panel + Trees page share them)
  const KNOB_DEF = {
    rel: { label: 'Relatedness', step: 1, title: 'How closely related the lines must be. 0 = only this branch and its sub-branches. Each step goes one level up the tree, so cousin lines count too (looser).',
      format: function (v) { return v === 0 ? 'this line' : '+' + v + ' up'; } },
    minN: { label: 'Min samples', step: 1, title: 'A stop needs at least this many samples of the line (hides lone samples).',
      format: function (v) { return v + (v === 1 ? ' sample' : ' samples'); } },
    minShare: { label: 'Min share', step: 1, title: 'The line must be at least this share of that region\'s samples (with a haplogroup) in that time step.',
      format: function (v) { return v === 0 ? 'any share' : v + '%'; } },
  };
  function makeKnob(k) {
    const d = KNOB_DEF[k], o = opts();
    const kn = MSU.knob({ id: null, label: d.label, min: LIMITS[k][0], max: LIMITS[k][1], step: d.step, value: o[k], def: DEF[k], format: d.format, title: d.title,
      onInput: function (v) { change(k, v, kn); },
      onChange: function (v) { change(k, v, kn); } });
    kn.el.dataset.knob = k;
    J.knobs[k] = J.knobs[k].filter(function (x) { return x.el.isConnected || (J.box && J.box.contains(x.el)); });
    J.knobs[k].push(kn);
    return kn;
  }
  function knobRow() { return el('div', { class: 'jn-knobs' }, makeKnob('rel').el, makeKnob('minN').el, makeKnob('minShare').el); }
  let changeRaf = 0;
  function change(k, v, from) {
    const o = opts();
    if (o[k] === v) return;
    const p = {}; p[k] = v;
    setOpts(p);
    J.knobs[k].forEach(function (x) { if (x !== from) x.set(v); });
    if (changeRaf) return;
    changeRaf = requestAnimationFrame(function () { changeRaf = 0; refresh(); });
  }

  // ---------------------------------------------------------------- the Map panel
  function panel() {
    if (J.box) return J.box;
    const box = el('div', { class: 'map-ui map-journey', id: 'map-journey', role: 'dialog', 'aria-label': 'Journey of one line', hidden: true });
    J.box = box; // set first: the knobs below belong to it
    const o = opts();
    J.kindSeg = el('div', { class: 'seg small', role: 'radiogroup', 'aria-label': 'Tree' });
    [['mt', 'mtDNA'], ['y', 'Y-DNA']].forEach(function (c) {
      J.kindSeg.appendChild(el('button', { 'data-kind': c[0], role: 'radio', onclick: function () { go(c[0], J.idIn.value); } }, c[1]));
    });
    J.idIn = el('input', { type: 'text', id: 'jn-id', value: o.id, spellcheck: 'false', placeholder: 'L3, H1, R-M269, D1a2a …', 'aria-label': 'Branch',
      onkeydown: function (ev) { if (ev.key === 'Enter') go(opts().kind, J.idIn.value); } });
    box.appendChild(el('div', { class: 'mr-head' },
      el('div', null, el('div', { class: 'mr-kind' }, 'Journey of one line'), el('h2', { id: 'jn-title' }, '')),
      el('button', { class: 'tbtn mr-close', title: 'Close the journey', 'aria-label': 'Close', onclick: close }, '✕')));
    box.appendChild(el('div', { class: 'jn-pick' }, J.kindSeg, J.idIn, el('button', { class: 'btn small', onclick: function () { go(opts().kind, J.idIn.value); } }, 'Go')));
    box.appendChild(knobRow());
    J.dyn = el('div', { class: 'jn-dyn' });
    box.appendChild(J.dyn);
    MSU.on('page', function (id) { if (id !== 'map') stop(); });
    MSU.on('data', function () { if (J.isOpen) refresh(); });
    MSU.on('setting', function (e) { if (e && e.key === 'map' && J.isOpen) renderDyn(); }); // BP / BC-AD labels
    return box;
  }
  function go(kind, id) {
    id = String(id || '').trim();
    if (!id) return;
    stop();
    J.step = -1;
    setOpts({ kind: kind, id: id });
    refresh();
  }
  function refresh() {
    const o = opts();
    if (J.isOpen) {
      J.res = compute(o.kind, o.id, o);
      if (J.step >= (J.res.steps || []).length) J.step = -1;
      lightUp();
      renderDyn();
      if (MSU.map) MSU.map.redraw();
    }
    J.sections = J.sections.filter(function (x) { return x.el.isConnected; });
    J.sections.forEach(function (x) { x.fill(); });
    MSU.emit('journey', { open: J.isOpen });
  }
  function lightUp() {
    if (!MSU.map) return;
    const r = J.res;
    const want = r && !r.error ? { tree: r.kind, id: r.ancId } : null;
    const lit = MSU.map.lit();
    if (want && (!lit || lit.tree !== want.tree || lit.id !== want.id)) { MSU.map.highlight(want.tree, want.id); J.lit = want; }
    else if (!want && J.lit && lit && lit.tree === J.lit.tree && lit.id === J.lit.id) { MSU.map.highlight(null); J.lit = null; }
  }
  function renderDyn() {
    if (!J.box) return;
    const o = opts(), r = J.res;
    MSU.$$('button', J.kindSeg).forEach(function (b) { const on = b.dataset.kind === o.kind; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    if (document.activeElement !== J.idIn) J.idIn.value = o.id;
    const title = MSU.$('#jn-title', J.box);
    const D = J.dyn;
    D.innerHTML = '';
    if (!r) return;
    if (r.error) { title.textContent = o.id; D.appendChild(el('p', { class: 'ce-err' }, r.error)); return; }
    title.innerHTML = '';
    title.appendChild(el('i', { class: 'tr-sw big', style: 'background:' + MSU.trees.color(r.kind, r.v) }));
    title.appendChild(document.createTextNode(MSU.trees.NAME[r.kind] + ' ' + r.lineId));
    const what = r.rel === 0 ? r.ancId + ' and its ' + fmt(r.ancSize - 1) + ' sub-branches'
      : 'everything under ' + r.ancId + ' (' + r.rel + ' level' + (r.rel === 1 ? '' : 's') + ' up from ' + r.lineId + ', ' + fmt(r.ancSize - 1) + ' sub-branches)';
    D.appendChild(el('div', { class: 'jn-info' }, 'Takes in ' + what + (r.rel < r.wantRel ? ' - the root, it cannot go higher' : '') + '. ' +
      fmt(r.inBranch) + ' samples, ' + fmt(r.placed) + ' with a date and a place.' +
      (r.tmrca ? ' Common ancestor of ' + r.ancId + ': about ' + fmt(Number(r.tmrca)) + ' years ago (YFull).' : '')));
    // play row
    const n = r.steps.length;
    const playing = !!J.timer;
    const range = el('input', { type: 'range', min: '0', max: String(n), step: '1', value: String(J.step < 0 ? n : J.step), 'aria-label': 'Time step', disabled: !n,
      oninput: function () { stop(); setStep(Number(range.value) >= n ? -1 : Number(range.value)); } });
    const fwdOn = playing && J.dir > 0, revOn = playing && J.dir < 0;
    D.appendChild(el('div', { class: 'jn-play' },
      el('button', { class: 'btn small' + (fwdOn ? ' on' : ''), id: 'jn-play', disabled: !n, title: 'Oldest step first', onclick: function () { if (fwdOn) stop(); else play(1); } }, fwdOn ? '■ Stop' : '▶ Play'),
      el('button', { class: 'btn small' + (revOn ? ' on' : ''), id: 'jn-reverse', disabled: !n, title: 'Reverse: newest step first', 'aria-label': revOn ? 'Stop' : 'Play in reverse', onclick: function () { if (revOn) stop(); else play(-1); } }, revOn ? '■' : '◀'),
      range, el('span', { class: 'jn-step' }, J.step < 0 ? 'all times' : binLabel(r.steps[J.step]))));
    // the first stop of each region, oldest first
    const firsts = r.stops.filter(function (s) { return s.first; });
    const list = el('div', { class: 'jn-list' }, el('div', { class: 'k' }, r.stops.length ? fmt(r.stops.length) + ' stops in ' + fmt(firsts.length) + ' regions - first seen:' : 'No stops with these knobs - turn Min samples / Min share down, or Relatedness up.'));
    firsts.forEach(function (s) {
      list.appendChild(el('div', { class: 'jn-li' + (J.step >= 0 && s.b > r.steps[J.step] ? ' later' : '') },
        el('i', { style: 'background:' + binColor(s.b) }), el('span', { class: 'jn-when' }, binLabel(s.b)), el('span', null, regName(s.r)), el('span', { class: 'muted' }, fmt(s.n))));
    });
    D.appendChild(list);
    D.appendChild(el('p', { class: 'muted mr-note' }, 'Ancient DNA samples (AADR) with a date and a place, whole world, all times (the scope does not hide stops). Regions are rough boxes. ' +
      'An arrow joins a region\'s first stop to the nearest earlier stop - a guide to look closer, not a proven route.'));
  }

  function open(kind, id) {
    panel();
    const o = opts();
    if (!kind) {
      const lit = MSU.map && MSU.map.lit();
      if (lit && !id && !J.isOpen) { kind = lit.tree; id = lit.id; }
    }
    if (kind || id) setOpts({ kind: kind || o.kind, id: id || o.id });
    J.isOpen = true;
    J.box.hidden = false;
    J.step = -1;
    refresh();
    return J.res;
  }
  function close() {
    stop();
    J.isOpen = false;
    if (J.box) J.box.hidden = true;
    const lit = MSU.map && MSU.map.lit();
    if (J.lit && lit && lit.tree === J.lit.tree && lit.id === J.lit.id) MSU.map.highlight(null);
    J.lit = null;
    J.drawn = [];
    if (MSU.map) MSU.map.redraw();
    MSU.emit('journey', { open: false });
  }
  function setStep(i) {
    J.step = i;
    renderDyn();
    if (MSU.map) MSU.map.redraw();
  }
  // v14: dir 1 = oldest step first, -1 = Reverse (newest first). The speed is read at every step, so a new speed works at once.
  function play(dir) {
    const r = J.res;
    if (!r || r.error || !r.steps.length) return false;
    stop();
    J.dir = dir < 0 ? -1 : 1;
    J.step = J.dir > 0 ? 0 : r.steps.length - 1;
    const tick = function () {
      const n = J.step + J.dir;
      if (n < 0 || n >= r.steps.length || J.res !== r) { J.timer = 0; setStep(-1); return; }
      setStep(n);
      J.timer = setTimeout(tick, stepMs());
    };
    J.timer = setTimeout(tick, stepMs());
    renderDyn();
    if (MSU.map) MSU.map.redraw();
    return true;
  }
  // v14: one step back (n < 0) or forward; while playing, Play goes on from there
  function stepBy(n) {
    const r = J.res;
    if (!r || r.error || !r.steps.length) return -1;
    let i = J.step < 0 ? (n > 0 ? -1 : r.steps.length) : J.step;
    i = MSU.clamp(i + n, 0, r.steps.length - 1);
    setStep(i);
    return i;
  }
  function stop() {
    if (!J.timer) return;
    clearTimeout(J.timer); J.timer = 0;
    renderDyn();
  }

  // ---------------------------------------------------------------- the Trees page part (branch panel)
  function section(kind, id) {
    const box = el('div', { class: 'tj-box' });
    box.appendChild(el('h3', null, 'Journey through time'));
    box.appendChild(knobRow());
    const body = el('div', { class: 'tj-body' });
    box.appendChild(body);
    box.appendChild(el('div', { class: 'row tr-actions' },
      el('button', { class: 'btn', id: 'tr-journey', onclick: function () { open(kind, id); MSU.shell.open('map'); setTimeout(play, 350); } }, '▶ Play the journey on the Map')));
    const entry = { el: box, fill: function () {
      body.innerHTML = '';
      const r = compute(kind, id, opts());
      if (r.error) { body.appendChild(el('p', { class: 'muted' }, r.error)); return; }
      body.appendChild(el('p', { class: 'muted tj-what' }, (r.rel ? 'With relatives: everything under ' + r.ancId + '. ' : '') + fmt(r.placed) + ' dated + placed samples · ' +
        fmt(r.stops.length) + ' stops'));
      const firsts = r.stops.filter(function (s) { return s.first; });
      if (!firsts.length) body.appendChild(el('p', { class: 'muted' }, 'No stops with these knobs.'));
      firsts.forEach(function (s) {
        body.appendChild(el('div', { class: 'jn-li' }, el('i', { style: 'background:' + binColor(s.b) }), el('span', { class: 'jn-when' }, binLabel(s.b)), el('span', null, regName(s.r)), el('span', { class: 'muted' }, fmt(s.n))));
      });
    } };
    J.sections = J.sections.filter(function (x) { return x.el.isConnected; });
    J.sections.push(entry);
    entry.fill();
    return box;
  }

  // ================================================================ v10: migration flows (every line at once)
  //   Built on the journey: the same time steps (BINS), regions, colours and knobs. For each region + time step, every
  //   sample whose branch was NOT seen in that region before is an "arrival"; it comes from the region where its branch
  //   was seen most recently before (an earlier time step; the most samples wins a tie). Arrivals with the same
  //   (from region, from step) -> (to region, to step) make one arrow; its width = the samples sharing a branch.
  //   "Sharing a branch" = the later sample's branch, Relatedness levels up, holds the earlier sample.
  //   Knobs (their own values, settings "flows"): Relatedness, Min samples (per arrow), Min share (of the region's
  //   samples there and then). The Map's time window decides which arrows show: both ends must be in it.
  //   A guide to look closer, not a proven route.
  const FDEF = { on: false, kind: 'mt', rel: 2, minN: 3, minShare: 0 };
  const FLOW_MAX = 80;                 // the biggest arrows kept (the rest are counted in the note)
  const F = { box: null, dyn: null, knobs: { rel: [], minN: [], minShare: [] }, res: null, key: '', step: -1, timer: 0, dir: 1, idx: null, j: 0, drawn: [], kindSeg: null, shown: [] };

  function fopts() {
    const o = Object.assign({}, FDEF, MSU.settings.get('flows') || {});
    Object.keys(LIMITS).forEach(function (k) { o[k] = MSU.clamp(Math.round(Number(o[k])), LIMITS[k][0], LIMITS[k][1]); if (isNaN(o[k])) o[k] = FDEF[k]; });
    if (o.kind !== 'y' && o.kind !== 'mt') o.kind = 'mt';
    o.on = !!o.on;
    return o;
  }
  function setFopts(p) { MSU.settings.set('flows', Object.assign(fopts(), p)); }
  // a time step overlaps the time window { from (older, BP or null), to (younger, BP or null) }
  function binInWindow(b, win) {
    if (!win) return true;
    const older = b === 0 ? Infinity : BINS[b][0], younger = BINS[b][1];
    return (win.from === null || win.from === undefined || younger < win.from) && (win.to === null || win.to === undefined || older > win.to);
  }
  function lowerBound(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }
  function countIn(a, lo, hi) { return a.length ? lowerBound(a, hi) - lowerBound(a, lo) : 0; }

  function computeFlows(kind, o) {
    o = Object.assign({ rel: 2, minN: 3, minShare: 0 }, o || {});
    const t0 = performance.now();
    const out = { kind: kind, error: '', flows: [], all: 0, dropped: 0, arrivals: 0, considered: 0, steps: [], rel: o.rel, minN: o.minN, minShare: o.minShare, branch: '' };
    const name = MSU.trees ? MSU.trees.NAME[kind] : kind;
    const m = MSU.trees && MSU.trees.model(kind);
    if (!m) { out.error = 'The ' + name + ' tree is not loaded' + (kind === 'y' ? ' (first-run download)' : ''); return out; }
    const set = MSU.data.get('aadr');
    if (!set) { out.error = 'Ancient DNA samples (AADR) are not downloaded yet'; return out; }
    const P = prep(set, kind), B = P.base;
    if (!P.nodes) { out.error = 'no samples matched to the ' + name + ' tree'; return out; }
    // the scope's branch (when it is on this tree): only its samples
    const sb = MSU.scope.get().branch;
    let bLo = 0, bHi = m.n;
    if (sb && sb.tree === kind) { const r = MSU.trees.range(kind, sb.id); if (r) { bLo = r.lo; bHi = r.hi; out.branch = sb.id; } }
    const NB = BINS.length, NR = regions().length, N = NB * NR;
    const lists = []; for (let k = 0; k < N; k++) lists.push([]);
    const sLat = new Float64Array(N), sCos = new Float64Array(N), sSin = new Float64Array(N);
    for (let i = 0; i < B.n; i++) {
      const u = P.nodes[i];
      if (u < bLo || u >= bHi) continue;
      const b = B.bin[i], r = B.reg[i];
      if (b < 0 || r < 0) continue;
      const k = b * NR + r;
      lists[k].push(u);
      sLat[k] += B.lat[i];
      const a = B.lon[i] * Math.PI / 180;
      sCos[k] += Math.cos(a); sSin[k] += Math.sin(a);
      out.considered++;
    }
    const sorted = lists.map(function (a) { return Int32Array.from(a).sort(); });
    const place = function (k) { const n = sorted[k].length; return n ? { lat: sLat[k] / n, lon: Math.atan2(sSin[k], sCos[k]) * 180 / Math.PI } : null; };
    const up = function (u) { let a = u; for (let s = 0; s < o.rel && m.parent[a] >= 0; s++) a = m.parent[a]; return a; };
    const agg = new Map();
    for (let b2 = 1; b2 < NB; b2++) {
      for (let r = 0; r < NR; r++) {
        const arr = sorted[b2 * NR + r];
        let j = 0;
        while (j < arr.length) {
          const u = arr[j];
          let c = 0;
          while (j < arr.length && arr[j] === u) { j++; c++; }
          const anc = up(u), lo = anc, hi = anc + m.size[anc];
          // already in this region before? then it is not an arrival
          let seen = false;
          for (let b = 0; b < b2 && !seen; b++) if (countIn(sorted[b * NR + r], lo, hi)) seen = true;
          if (seen) continue;
          // where it was seen most recently before (another region)
          for (let b = b2 - 1; b >= 0; b--) {
            let best = -1, bestN = 0;
            for (let a = 0; a < NR; a++) {
              if (a === r) continue;
              const n2 = countIn(sorted[b * NR + a], lo, hi);
              if (n2 > bestN) { bestN = n2; best = a; }
            }
            if (best < 0) continue;
            const key = ((b * NR + best) * N) + (b2 * NR + r);
            let f = agg.get(key);
            if (!f) { f = { a: best, b: b, r: r, b2: b2, n: 0, lines: new Map() }; agg.set(key, f); }
            f.n += c;
            f.lines.set(anc, (f.lines.get(anc) || 0) + c);
            out.arrivals += c;
            break;
          }
        }
      }
    }
    const flows = [];
    agg.forEach(function (f) {
      const total = P.totals[f.b2 * NR + f.r] || f.n;
      f.total = total;
      f.share = f.n / total;
      f.fromPlace = place(f.b * NR + f.a);
      f.toPlace = place(f.b2 * NR + f.r);
      f.branches = Array.from(f.lines.entries()).sort(function (x, y) { return y[1] - x[1]; }).map(function (e) { return { id: m.ids[e[0]], n: e[1] }; });
      delete f.lines;
      out.all++;
      if (f.n < o.minN || f.share * 100 + 1e-9 < o.minShare || !f.fromPlace || !f.toPlace) return;
      flows.push(f);
    });
    flows.sort(function (x, y) { return y.n - x.n || x.b2 - y.b2 || x.r - y.r; });
    out.dropped = Math.max(0, flows.length - FLOW_MAX);
    out.flows = flows.slice(0, FLOW_MAX);
    out.flows.forEach(function (f, i) { f.i = i; });
    out.maxN = out.flows.reduce(function (s, f) { return Math.max(s, f.n); }, 0);
    out.steps = Array.from(new Set(out.flows.map(function (f) { return f.b2; }))).sort(function (a, b) { return a - b; });
    out.ms = performance.now() - t0;
    return out;
  }
  // the flows, counted again only when something they depend on changed
  function flowRes() {
    const o = fopts();
    const set = MSU.data.get('aadr');
    const sb = MSU.scope.get().branch;
    const key = [o.kind, o.rel, o.minN, o.minShare, set ? set.rows.length : 0, MSU.trees && MSU.trees.ready(o.kind) ? 1 : 0, sb ? sb.tree + ':' + sb.id : ''].join('|');
    if (key !== F.key || !F.res) { F.res = computeFlows(o.kind, o); F.key = key; }
    return F.res;
  }
  // the arrows inside the time window (and up to the playing step)
  function flowsShown(win) {
    const r = flowRes();
    if (!r || r.error) return [];
    const cur = F.step >= 0 && F.step < r.steps.length ? r.steps[F.step] : -1;
    return r.flows.filter(function (f) { return binInWindow(f.b, win) && binInWindow(f.b2, win) && (cur < 0 || f.b2 <= cur); });
  }
  function flowW(f, maxN) { return 1.6 + 11 * Math.sqrt(f.n / Math.max(1, maxN)); }
  function quadPts(a, c, b, n) {
    const pts = [];
    for (let s = 0; s <= n; s++) {
      const t = s / n, u = 1 - t;
      pts.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
    }
    return pts;
  }
  function drawFlows(ctx, v) {
    F.drawn = [];
    if (!fopts().on || !v.proj) return 0;
    const r = flowRes();
    if (!r || r.error) return 0;
    const shown = flowsShown(v.win);
    F.shown = shown;
    const cur = F.step >= 0 && F.step < r.steps.length ? r.steps[F.step] : -1;
    const pos = function (p) {
      let q = null;
      try { q = v.proj([p.lon, p.lat]); } catch (e) { q = null; }
      return q ? [q[0] * v.k + v.x, q[1] * v.k + v.y] : null;
    };
    const maxN = shown.reduce(function (s, f) { return Math.max(s, f.n); }, 1);
    ctx.lineCap = 'round';
    // thin ones on top of thick ones
    shown.slice().sort(function (x, y) { return y.n - x.n; }).forEach(function (f) {
      const a = pos(f.fromPlace), b = pos(f.toPlace);
      if (!a || !b) return;
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (len < 6) return;
      if (Math.max(a[0], b[0]) < -40 || Math.min(a[0], b[0]) > v.w + 40 || Math.max(a[1], b[1]) < -40 || Math.min(a[1], b[1]) > v.h + 40) return;
      const w = flowW(f, maxN);
      const c = [(a[0] + b[0]) / 2 + dy * 0.22, (a[1] + b[1]) / 2 - dx * 0.22];
      const hs = Math.min(len * 0.35, 7 + w * 1.1);
      // stop the body before the head
      const tl = Math.hypot(b[0] - c[0], b[1] - c[1]) || 1;
      const ux = (b[0] - c[0]) / tl, uy = (b[1] - c[1]) / tl;
      const e = [b[0] - ux * hs * 0.8, b[1] - uy * hs * 0.8];
      const col = binColor(f.b2);
      ctx.globalAlpha = cur < 0 || f.b2 === cur ? 0.82 : 0.38;
      ctx.strokeStyle = v.C.halo; ctx.lineWidth = w + 3;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(c[0], c[1], e[0], e[1]); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(c[0], c[1], e[0], e[1]); ctx.stroke();
      const ang = Math.atan2(uy, ux), hw = Math.max(5, w * 0.9 + 3);
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(b[0], b[1]);
      ctx.lineTo(b[0] - hs * Math.cos(ang) + hw * Math.sin(ang), b[1] - hs * Math.sin(ang) - hw * Math.cos(ang));
      ctx.lineTo(b[0] - hs * Math.cos(ang) - hw * Math.sin(ang), b[1] - hs * Math.sin(ang) + hw * Math.cos(ang));
      ctx.closePath(); ctx.fill();
      F.drawn.push({ f: f, pts: quadPts(a, c, b, 18), w: w });
    });
    ctx.globalAlpha = 1;
    return F.drawn.length;
  }
  function distSeg(px, py, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 ? MSU.clamp(((px - a[0]) * dx + (py - a[1]) * dy) / l2, 0, 1) : 0;
    return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
  }
  function pickFlow(sx, sy) {
    let best = null, bd = Infinity;
    F.drawn.forEach(function (d) {
      for (let s = 1; s < d.pts.length; s++) {
        const dd = distSeg(sx, sy, d.pts[s - 1], d.pts[s]);
        if (dd <= d.w / 2 + 3 && dd < bd) { bd = dd; best = d.f; }
      }
    });
    return best;
  }
  function flowTip(f) {
    const r = F.res;
    const tree = r ? MSU.trees.NAME[r.kind] : '';
    const ex = f.branches.slice(0, 5).map(function (x) { return x.id + (x.n > 1 ? ' ×' + fmt(x.n) : ''); }).join(', ') + (f.branches.length > 5 ? ' …' : '');
    return [el('strong', null, regName(f.a) + ' → ' + regName(f.r)),
      el('div', null, binLabel(f.b) + '  →  ' + binLabel(f.b2)),
      el('div', null, fmt(f.n) + ' sample' + (f.n === 1 ? '' : 's') + ' whose ' + tree + ' branch' + (r && r.rel ? ' (' + r.rel + ' level' + (r.rel === 1 ? '' : 's') + ' up)' : '') + ' was in ' + regName(f.a) + ' before and new in ' + regName(f.r)),
      el('div', { class: 'muted' }, Math.round(100 * f.share) + '% of the ' + fmt(f.total) + ' samples there and then · ' + fmt(f.branches.length) + ' branch' + (f.branches.length === 1 ? '' : 'es') + ': ' + ex),
      el('div', { class: 'muted', style: 'font-size:11px;margin-top:3px' }, 'Shared branches between dated samples - a guide to look closer, not a proven route.')];
  }

  // ---------------------------------------------------------------- the flows panel on the Map (knobs + Play)
  function fchange(k, v, from) {
    const o = fopts();
    if (o[k] === v) return;
    const p = {}; p[k] = v;
    setFopts(p);
    F.knobs[k].forEach(function (x) { if (x !== from) x.set(v); });
    frefresh();
  }
  function makeFlowKnob(k) {
    const d = KNOB_DEF[k], o = fopts();
    const kn = MSU.knob({ id: null, label: d.label, min: LIMITS[k][0], max: LIMITS[k][1], step: d.step, value: o[k], def: FDEF[k], format: d.format,
      title: k === 'minN' ? 'An arrow needs at least this many samples.' : k === 'minShare' ? 'The arrow\'s samples must be at least this share of the region\'s samples (with a haplogroup) at that time.' : d.title,
      onInput: function (v) { fchange(k, v, kn); }, onChange: function (v) { fchange(k, v, kn); } });
    kn.el.dataset.knob = k;
    F.knobs[k] = F.knobs[k].filter(function (x) { return F.box && F.box.contains(x.el); });
    F.knobs[k].push(kn);
    return kn;
  }
  function flowsPanel() {
    if (F.box) return F.box;
    const box = el('div', { class: 'map-ui map-journey map-flows', id: 'map-flows', role: 'dialog', 'aria-label': 'Migration flows', hidden: true });
    F.box = box;
    F.kindSeg = el('div', { class: 'seg small', role: 'radiogroup', 'aria-label': 'Tree' });
    [['mt', 'mtDNA'], ['y', 'Y-DNA']].forEach(function (c) {
      F.kindSeg.appendChild(el('button', { 'data-kind': c[0], role: 'radio', onclick: function () { stopFlows(); F.step = -1; setFopts({ kind: c[0] }); frefresh(); } }, c[1]));
    });
    box.appendChild(el('div', { class: 'mr-head' },
      el('div', null, el('div', { class: 'mr-kind' }, 'Migration flows'), el('h2', { id: 'fl-title' }, 'Shared branches')),
      el('button', { class: 'tbtn mr-close', title: 'Close (the arrows stay - untick the layer to hide them)', 'aria-label': 'Close', onclick: function () { stopFlows(); box.hidden = true; } }, '✕')));
    box.appendChild(el('div', { class: 'jn-pick' }, el('span', { class: 'muted' }, 'Tree'), F.kindSeg));
    box.appendChild(el('div', { class: 'jn-knobs' }, makeFlowKnob('rel').el, makeFlowKnob('minN').el, makeFlowKnob('minShare').el));
    F.dyn = el('div', { class: 'jn-dyn' });
    box.appendChild(F.dyn);
    MSU.on('page', function (id) { if (id !== 'map') stopFlows(); });
    MSU.on('data', function () { F.key = ''; if (fopts().on) frefresh(); });
    MSU.on('scope', function () { if (fopts().on && F.box && !F.box.hidden) renderFlows(); });
    MSU.on('setting', function (e) { if (e && e.key === 'map' && F.box && !F.box.hidden) renderFlows(); });
    return box;
  }
  function frefresh() {
    if (fopts().on) flowRes();
    if (F.res && F.step >= F.res.steps.length) F.step = -1;
    renderFlows();
    if (MSU.map) MSU.map.redraw();
    MSU.emit('flows', { on: fopts().on });
  }
  function mapWin() { return MSU.map && MSU.map.timeWindow ? MSU.map.timeWindow() : { from: MSU.scope.get().fromBP, to: MSU.scope.get().toBP }; }
  function renderFlows() {
    if (!F.box) return;
    const o = fopts();
    MSU.$$('button', F.kindSeg).forEach(function (b) { const on = b.dataset.kind === o.kind; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    const D = F.dyn;
    D.innerHTML = '';
    const r = o.on ? flowRes() : null;
    if (!o.on) { D.appendChild(el('p', { class: 'muted' }, 'Tick "Migration flows" in the Layers panel to draw the arrows.')); return; }
    if (r.error) { D.appendChild(el('p', { class: 'ce-err' }, r.error)); return; }
    const win = mapWin();
    const inWin = r.steps.filter(function (b) { return binInWindow(b, win); });
    const shown = flowsShown(win);
    D.appendChild(el('div', { class: 'jn-info' }, 'Each arrow: samples whose ' + MSU.trees.NAME[r.kind] + ' branch' + (r.rel ? ' (' + r.rel + ' level' + (r.rel === 1 ? '' : 's') + ' up)' : '') +
      ' shows up in a region for the first time, from the region where it was seen just before. Width = those samples.' + (r.branch ? ' Only the scope\'s branch ' + r.branch + '.' : '') +
      ' ' + fmt(r.flows.length) + ' arrows' + (r.dropped ? ' (the ' + FLOW_MAX + ' biggest of ' + fmt(r.flows.length + r.dropped) + ')' : '') + ', ' + fmt(shown.length) + ' in the time window.'));
    const n = r.steps.length;
    const playing = !!F.timer;
    const fwdOn = playing && F.dir > 0, revOn = playing && F.dir < 0;
    const range = el('input', { type: 'range', min: '0', max: String(n), step: '1', value: String(F.step < 0 ? n : F.step), 'aria-label': 'Time step', disabled: !n,
      oninput: function () { stopFlows(); F.step = Number(range.value) >= n ? -1 : Number(range.value); renderFlows(); if (MSU.map) MSU.map.redraw(); } });
    D.appendChild(el('div', { class: 'jn-play' },
      el('button', { class: 'btn small' + (fwdOn ? ' on' : ''), id: 'fl-play', disabled: !inWin.length, title: 'Oldest arrows first', onclick: function () { if (fwdOn) stopFlows(); else playFlows(1); } }, fwdOn ? '■ Stop' : '▶ Play'),
      el('button', { class: 'btn small' + (revOn ? ' on' : ''), id: 'fl-reverse', disabled: !inWin.length, title: 'Reverse: newest arrows first', 'aria-label': revOn ? 'Stop' : 'Play in reverse', onclick: function () { if (revOn) stopFlows(); else playFlows(-1); } }, revOn ? '■' : '◀'),
      range, el('span', { class: 'jn-step' }, F.step < 0 ? 'all steps' : 'up to ' + binLabel(r.steps[F.step]))));
    const list = el('div', { class: 'jn-list' }, el('div', { class: 'k' }, shown.length ? 'Biggest arrows in the time window:' : 'No arrows in this time window with these knobs - widen the time window, turn Min samples down or Relatedness up.'));
    shown.slice(0, 8).forEach(function (f) {
      list.appendChild(el('div', { class: 'jn-li fl-li' }, el('i', { style: 'background:' + binColor(f.b2) }), el('span', { class: 'jn-when' }, binLabel(f.b2)),
        el('span', null, regName(f.a) + ' → ' + regName(f.r)), el('span', { class: 'muted' }, fmt(f.n))));
    });
    D.appendChild(list);
    D.appendChild(el('p', { class: 'muted mr-note' }, 'Ancient DNA samples (AADR) with a date and a place, whole world. Regions are rough boxes; an arrow joins the middles of the samples there and then. ' +
      'Both ends of an arrow are inside the Map\'s time window. Shared branches between dated samples are a guide to look closer, not a proven route.'));
  }
  function openFlows(kind) {
    flowsPanel();
    const p = { on: true };
    if (kind) p.kind = kind;
    setFopts(p);
    F.box.hidden = false;
    F.step = -1;
    frefresh();
    return F.res;
  }
  function setFlowsOn(on) {
    setFopts({ on: !!on });
    if (!on) { stopFlows(); F.step = -1; F.drawn = []; }
    frefresh();
  }
  // v14: dir 1 = oldest arrows first, -1 = Reverse (the arrows go away newest first); the speed is read at every step
  function playFlows(dir) {
    const r = flowRes();
    if (!r || r.error || !r.steps.length) return false;
    const win = mapWin();
    const idx = r.steps.map(function (b, i) { return binInWindow(b, win) ? i : -1; }).filter(function (i) { return i >= 0; });
    if (!idx.length) return false;
    stopFlows();
    F.dir = dir < 0 ? -1 : 1;
    F.idx = idx;
    F.j = F.dir > 0 ? 0 : idx.length - 1;
    F.step = idx[F.j];
    const tick = function () {
      F.j += F.dir;
      if (F.j < 0 || F.j >= F.idx.length || F.res !== r) { F.timer = 0; F.step = -1; renderFlows(); if (MSU.map) MSU.map.redraw(); return; }
      F.step = F.idx[F.j];
      renderFlows();
      if (MSU.map) MSU.map.redraw();
      F.timer = setTimeout(tick, stepMs());
    };
    F.timer = setTimeout(tick, stepMs());
    renderFlows();
    if (MSU.map) MSU.map.redraw();
    return true;
  }
  // v14: one step back / forward (playing: inside the time window's steps, and Play goes on from there)
  function stepFlows(n) {
    const r = flowRes();
    if (!r || r.error || !r.steps.length) return -1;
    if (F.timer && F.idx && F.idx.length) {
      F.j = MSU.clamp(F.j + n, 0, F.idx.length - 1);
      F.step = F.idx[F.j];
    } else {
      const i = F.step < 0 ? (n > 0 ? -1 : r.steps.length) : F.step;
      F.step = MSU.clamp(i + n, 0, r.steps.length - 1);
    }
    renderFlows();
    if (MSU.map) MSU.map.redraw();
    return F.step;
  }
  function stopFlows() {
    if (!F.timer) return;
    clearTimeout(F.timer); F.timer = 0;
    renderFlows();
  }
  const flowsApi = {
    MAX: FLOW_MAX,
    compute: computeFlows,
    binInWindow: binInWindow,
    panel: flowsPanel,
    open: openFlows,
    setOn: setFlowsOn,
    on: function () { return fopts().on; },
    options: fopts,
    set: function (p) { setFopts(p); Object.keys(p).forEach(function (k) { (F.knobs[k] || []).forEach(function (x) { x.set(fopts()[k]); }); }); F.step = -1; frefresh(); return F.res; },
    play: playFlows, stop: stopFlows, stepBy: stepFlows,
    setStep: function (i) { F.step = i; renderFlows(); if (MSU.map) MSU.map.redraw(); },
    shown: function (win) { return flowsShown(win === undefined ? mapWin() : win); },
    result: flowRes,
    draw: drawFlows, pickAt: pickFlow, tipText: flowTip,
    state: function () {
      const r = F.res;
      return { on: fopts().on, open: !!(F.box && !F.box.hidden), playing: !!F.timer, dir: F.timer ? F.dir : 0, step: F.step, error: r ? r.error : '', flows: r && !r.error ? r.flows.length : 0,
        steps: r && !r.error ? r.steps.length : 0, drawn: F.drawn.length, ms: r ? r.ms : 0 };
    },
    drawnAt: function (i) { const d = F.drawn[i || 0]; if (!d) return null; const p = d.pts[Math.floor(d.pts.length / 2)]; return { x: p[0], y: p[1], n: d.f.n, f: d.f }; },
    knob: function (k) { const list = (F.knobs[k] || []).filter(function (x) { return F.box && F.box.contains(x.el); }); return list[0] || null; },
  };

  MSU.journey = {
    BINS: BINS, LIMITS: LIMITS,
    compute: compute,
    binOf: binOf, binLabel: binLabel,
    panel: panel, section: section,
    open: open, close: close, play: play, stop: stop, setStep: setStep, stepBy: stepBy,
    STEP_MS: STEP_MS, stepMs: stepMs, // v14
    binColor: binColor, radius: radius, regName: regName, // v15: track.js draws the same stops + arrows
    set: function (p) { setOpts(p); Object.keys(p).forEach(function (k) { (J.knobs[k] || []).forEach(function (x) { x.set(opts()[k]); }); }); refresh(); return J.res; },
    options: opts,
    active: function () { return J.isOpen && !!J.res && !J.res.error; },
    drawOnMap: drawOnMap, pickAt: pickAt, tipText: tipText,
    state: function () {
      const r = J.res;
      return { open: J.isOpen, playing: !!J.timer, dir: J.timer ? J.dir : 0, step: J.step, error: r ? r.error : '', stops: r && !r.error ? r.stops.length : 0, links: r && !r.error ? r.links.length : 0,
        steps: r && !r.error ? r.steps.length : 0, drawn: J.drawn.length, anc: r ? r.ancId : '', placed: r ? r.placed : 0, panelText: J.box && !J.box.hidden ? J.box.textContent : '' };
    },
    // the self test: where stop i was drawn (screen x / y on the map)
    drawnAt: function (i) { const d = J.drawn[i || 0]; return d ? { x: d.x, y: d.y, n: d.s.n } : null; },
    // the self test turns the Map panel's knobs like a user would
    knob: function (k) { const list = (J.knobs[k] || []).filter(function (x) { return J.box && J.box.contains(x.el); }); return list[0] || null; },
    flows: flowsApi, // v10
  };
})();
