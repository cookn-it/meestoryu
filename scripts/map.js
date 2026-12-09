// MeeStory U - map.js: the world map page (MeeStory U v03).
//   Outlines + labels = SVG (Natural Earth 1:110m, bundled - no tiles, no internet).
//   Dots = one canvas (20,000+ ancient DNA samples, ~8,000 Glottolog languages).
//   Layers: Ancient DNA samples, Languages (genes and languages are SEPARATE layers - a dot near a dot is not a link).
//   Time slider (years BP or BC / AD) with Play, speed and a range = the scope's time range.
//   Hover = tooltip, click = record panel, Shift+click = lock the scope to that region (again = whole world).
//   Wheel / drag / + - 0 move the map; the view is kept when you leave the page (and in settings.json).
// Other pages: MSU.map.select(kind, row index), MSU.on('map-select', {kind, row}).
// MeeStory U v04: MSU.map.highlight(tree, branch) lights up a branch's samples (the Trees page); the scope's branch
// hides every other sample; pie markers = haplogroup share per region; the record panel opens a sample's branch.
// MeeStory U v10: Sample density layer (hexagons, the samples in the time window counted per hexagon - instead of the dots),
// Migration flows layer (journey.js MSU.journey.flows: arrows between regions, inside the time window), and a button
// to the Genes vs languages chart. MSU.map.timeWindow() = the time window in force (Play / dragging included).
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const TAU = Math.PI * 2;

  // ---- constants ----
  const MAX_BP = 50000;              // left end of the time slider
  const SWEEP_MS = 24000;            // Play at 1x: oldest to today in 24 s
  const PLAY_WINDOW = 0.1;           // Play with no time range set: a window 10 % of the slider wide
  const SPEEDS = [0.09, 0.1, 0.3, 0.5, 1, 2, 4]; // v14: 0.09x - 4x (map, Journey and Flows Play share this one setting)
  const FULL_TEXT_SPEED = 0.3;       // v14: at this speed or slower the "What happened" box shows the full text while playing
  // v14: the time steps for the step buttons / , and . keys - the same steps as Journey and Flows ([from, to] BP, oldest first;
  // the first one also takes everything older, the last one runs to today)
  const STEP_BINS = [[50000, 30000], [30000, 20000], [20000, 15000], [15000, 12000], [12000, 10000], [10000, 8000], [8000, 6000],
    [6000, 5000], [5000, 4000], [4000, 3000], [3000, 2000], [2000, 1000], [1000, 500], [500, -1000]];
  const MAX_ZOOM = 40;
  const PROJECTIONS = [
    { id: 'equal-earth', name: 'Equal Earth', make: function () { return window.d3.geoEqualEarth(); } },
    { id: 'natural-earth', name: 'Natural Earth', make: function () { return window.d3.geoNaturalEarth1(); } },
    { id: 'mercator', name: 'Mercator', make: function () { return window.d3.geoMercator(); } },
  ];
  // Top branches that get their own colour (the rest = "other"). Fixed order, so the same branch has the
  // same colour everywhere (palettes.colorFor) - Nigeria (E, L) and Japan (O, D, C / M, D, B) included.
  const Y_TOP = ['R', 'I', 'J', 'E', 'G', 'N', 'O', 'C', 'D'];
  const MT_TOP = ['L', 'H', 'U', 'K', 'J', 'T', 'M', 'D', 'B'];
  const SLOT_OTHER = 9, SLOT_NONE = 10, SLOTS = 11;
  const ALPHAS = [1, 0.7, 0.45, 0.25]; // samples fade with the distance of their date from the time window
  const TICKS = [45000, 30000, 20000, 10000, 5000, 2000, 1000, 0];
  const OPT_DEFAULTS = { projection: 'equal-earth', samples: true, languages: true, labels: true, colorBy: 'mt', speed: 1, units: 'bp', view: null, panel: true, pies: false, hex: false, events: true };
  const HEX_PX = 12;                 // v10: hexagon radius on the screen (pixels)
  const HEX_LEVELS = 7;              // v10: colour steps of the density hexagons
  const PIE_PARTS = 5;               // pie markers: the 5 biggest branches of a region + 'other'

  // the same top branch gets the same colour everywhere: register the fixed order once
  Y_TOP.forEach(function (k) { MSU.palettes.indexFor('y_top', k); });
  MT_TOP.forEach(function (k) { MSU.palettes.indexFor('mt_top', k); });

  // ---- state ----
  const S = {
    built: false, sec: null, stage: null, svg: null, gWorld: null, svgTop: null, gLabels: null, canvas: null, ctx: null,
    tip: null, record: null, layersBox: null, legend: null, msg: null,
    w: 0, h: 0, dpr: 1, projId: null, proj: null, path: null, t: null, zoom: null,
    features: null, featureKind: '', countryInfo: [],
    samples: null, langs: null, families: [],
    bS: [], bL: [], nS: 0, nL: 0, slotCount: { y: [], mt: [], fam: [] },
    visS: null, visL: null, treeDirty: true, qS: null, qL: null,
    localWin: null, play: null, drag: null,
    drawn: { samples: 0, langs: 0 }, lastDrawMs: 0, raf: 0,
    selected: null, prepared: '', prepTimer: 0,
    hlWant: null, hlR: null, bsR: null, bH: [], nH: 0, pies: [],
    stamp: 0, hex: null, // v10: refilter counter, the density hexagons (cached per filter + zoom)
  };
  for (let i = 0; i < SLOTS * ALPHAS.length; i++) S.bS.push([]);
  for (let i = 0; i < SLOTS; i++) { S.bL.push([]); S.bH.push([]); }

  // ---------------------------------------------------------------- options (settings.json "map")
  function opts() { return Object.assign({}, OPT_DEFAULTS, MSU.settings.get('map') || {}); }
  function setOpt(k, v) { const o = opts(); o[k] = v; MSU.settings.set('map', o); }

  // ---------------------------------------------------------------- colours
  function dark() { return MSU.settings.resolvedTheme() === 'dark'; }
  // Map colours come from the Chart Palette. A palette can carry its own tuned map colours ('Old Atlas' does).
  function mapColors() {
    const P = MSU.palettes;
    const p = P.current();
    const d = dark();
    const tuned = p.map && p.map[d ? 'dark' : 'light'];
    const bg = d ? '#11141B' : '#F4F2ED';
    const base = {
      bg: bg,
      sea: P.mix(bg, p.colors[4], d ? 0.13 : 0.10),
      land: P.mix(bg, p.colors[0], d ? 0.17 : 0.13),
      border: P.mix(bg, p.colors[0], d ? 0.42 : 0.38),
      grat: P.rgba(P.mix(bg, p.colors[4], 0.6), d ? 0.16 : 0.18),
      rim: P.mix(bg, p.colors[4], d ? 0.35 : 0.3),
      label: d ? '#EBE7DF' : '#1F2229',
      halo: d ? '#11141B' : '#FFFFFF',
      other: d ? '#8A909B' : '#7D828C',
      none: d ? '#4C5260' : '#B7BBC3',
      ring: d ? '#FFFFFF' : '#15171C',
    };
    return tuned ? Object.assign(base, tuned) : base;
  }
  function slotColor(group, keys, slot, C) {
    if (slot === SLOT_OTHER) return C.other;
    if (slot === SLOT_NONE) return C.none;
    return MSU.palettes.colorFor(group, keys[slot]);
  }
  function sampleSlotColor(slot, C) {
    const y = opts().colorBy === 'y';
    return slotColor(y ? 'y_top' : 'mt_top', y ? Y_TOP : MT_TOP, slot, C);
  }
  function famSlotColor(slot, C) {
    if (slot >= SLOT_OTHER) return C.other;
    return MSU.palettes.colorFor('family', S.families[slot].id);
  }

  // ---------------------------------------------------------------- haplogroup top branch
  function noValue(v) { return !v || /^(n\/?a\b|na$|\.\.|unknown|none|-+$|\?)/i.test(v); }
  function topY(v) {
    v = String(v || '').trim();
    if (noValue(v)) return '';
    const m = /^([A-T])/.exec(v.toUpperCase());
    return m ? m[1] : '';
  }
  function topMt(v) {
    v = String(v || '').trim();
    if (noValue(v)) return '';
    if (/^HV/i.test(v)) return 'HV';
    if (/^JT/i.test(v)) return 'JT';
    if (/^L\d/i.test(v)) return 'L';
    const m = /^([A-Z])/.exec(v.toUpperCase());
    return m ? m[1] : '';
  }
  function slotOf(list, key) { if (!key) return SLOT_NONE; const i = list.indexOf(key); return i < 0 ? SLOT_OTHER : i; }

  // ---------------------------------------------------------------- years
  const pos2bp = function (p) { return Math.round(MAX_BP * Math.pow(1 - MSU.clamp(p, 0, 1), 3)); };
  const bp2pos = function (bp) { return 1 - Math.cbrt(MSU.clamp(bp, 0, MAX_BP) / MAX_BP); };
  function fmtNum(n) { return Math.round(n).toLocaleString('en-US'); }
  // 3000 BP -> "3,000 BP" or "1050 BC"; 0 BP -> "1950 AD" (BP = years before 1950)
  function fmtYear(bp, units) {
    if (bp === null || bp === undefined || isNaN(bp)) return '?';
    if ((units || opts().units) === 'bp') return fmtNum(bp) + ' BP';
    const ad = 1950 - Math.round(bp);
    return ad > 0 ? 'AD ' + ad : fmtNum(1 - ad) + ' BC';
  }
  function fmtRange(from, to) {
    return (from === null ? 'any time' : fmtYear(from)) + ' – ' + (to === null ? 'today' : fmtYear(to));
  }
  // the time window in force: Play / dragging use a local one, otherwise the scope's
  function timeWin() {
    if (S.localWin) return S.localWin;
    const s = MSU.scope.get();
    return { from: s.fromBP, to: s.toBP };
  }

  // ---------------------------------------------------------------- data -> fast arrays
  function regionIndex(lat, lon) {
    const id = MSU.scope.regionOf(lat, lon);
    if (!id) return 255;
    return MSU.scope.REGIONS.findIndex(function (r) { return r.id === id; });
  }

  function prepareSamples(set, source) {
    const c = function (n) { return set.columns.indexOf(n); };
    const iLat = c('lat'), iLon = c('lon'), iBp = c('bp'), iLo = c('bp_lo'), iHi = c('bp_hi'), iY = c('y'), iYi = c('y_isogg'), iMt = c('mt');
    const n = set.rows.length;
    const P = {
      source: source, set: set, n: n,
      lat: new Float32Array(n), lon: new Float32Array(n), bp: new Float64Array(n), lo: new Float64Array(n), hi: new Float64Array(n),
      ySlot: new Uint8Array(n), mtSlot: new Uint8Array(n), reg: new Uint8Array(n), x: new Float32Array(n), y: new Float32Array(n),
      onMap: 0, dated: 0,
    };
    const num = function (v) { return v === null || v === undefined || v === '' ? NaN : Number(v); };
    for (let i = 0; i < n; i++) {
      const r = set.rows[i];
      const la = num(r[iLat]), lo = num(r[iLon]);
      P.lat[i] = la; P.lon[i] = lo;
      P.bp[i] = num(r[iBp]); P.lo[i] = iLo >= 0 ? num(r[iLo]) : P.bp[i]; P.hi[i] = iHi >= 0 ? num(r[iHi]) : P.bp[i];
      if (isNaN(P.lo[i])) P.lo[i] = P.bp[i];
      if (isNaN(P.hi[i])) P.hi[i] = P.bp[i];
      P.ySlot[i] = slotOf(Y_TOP, topY((iYi >= 0 && r[iYi]) || (iY >= 0 ? r[iY] : '')));
      P.mtSlot[i] = slotOf(MT_TOP, topMt(iMt >= 0 ? r[iMt] : ''));
      P.reg[i] = isNaN(la) || isNaN(lo) ? 255 : regionIndex(la, lo);
      if (!isNaN(la) && !isNaN(lo)) { P.onMap++; if (!isNaN(P.bp[i])) P.dated++; }
    }
    if (S.proj) project(P); else { P.x.fill(NaN); P.y.fill(NaN); }
    return P;
  }

  function prepareLanguages(set) {
    const c = function (n) { return set.columns.indexOf(n); };
    const iCode = c('glottocode'), iLevel = c('level'), iFam = c('family'), iLat = c('lat'), iLon = c('lon');
    const keep = [];
    const famCount = {};
    for (let i = 0; i < set.rows.length; i++) {
      const r = set.rows[i];
      if (r[iLevel] !== 'language' || r[iLat] === null || r[iLon] === null || r[iLat] === '' || r[iLon] === '') continue;
      keep.push(i);
      const f = r[iFam] || '';
      famCount[f] = (famCount[f] || 0) + 1;
    }
    // families with their own colour: the Phase 1 languages' families first, then the biggest families (9 in all)
    const fams = [];
    const addFam = function (id) { if (id && fams.indexOf(id) < 0 && fams.length < 9) fams.push(id); };
    MSU.sources.LANGUAGES.forEach(function (l) { const g = MSU.data.glottolog(l.glottocode); if (g) addFam(g.family); });
    Object.keys(famCount).filter(function (f) { return f; }).sort(function (a, b) { return famCount[b] - famCount[a] || (a < b ? -1 : 1); }).forEach(addFam);
    S.families = fams.map(function (id) {
      MSU.palettes.indexFor('family', id);
      const g = MSU.data.glottolog(id);
      return { id: id, name: g ? g.name : id, count: famCount[id] || 0 };
    });
    const n = keep.length;
    const P = {
      set: set, n: n, row: new Uint32Array(keep), lat: new Float32Array(n), lon: new Float32Array(n),
      slot: new Uint8Array(n), reg: new Uint8Array(n), x: new Float32Array(n), y: new Float32Array(n), phase1: new Int8Array(n), onMap: n,
    };
    const p1 = {};
    MSU.sources.LANGUAGES.forEach(function (l, k) { p1[l.glottocode] = k; });
    P.phase1Idx = [];
    for (let k = 0; k < n; k++) {
      const r = set.rows[keep[k]];
      P.lat[k] = Number(r[iLat]); P.lon[k] = Number(r[iLon]);
      const f = r[iFam] || '';
      const fi = fams.indexOf(f);
      P.slot[k] = fi < 0 ? SLOT_OTHER : fi;
      P.reg[k] = regionIndex(P.lat[k], P.lon[k]);
      P.phase1[k] = p1[r[iCode]] === undefined ? -1 : p1[r[iCode]];
      if (P.phase1[k] >= 0) P.phase1Idx.push(k);
    }
    if (S.proj) project(P); else { P.x.fill(NaN); P.y.fill(NaN); }
    return P;
  }

  function project(P) {
    for (let i = 0; i < P.n; i++) {
      const la = P.lat[i], lo = P.lon[i];
      let xy = null;
      if (!isNaN(la) && !isNaN(lo)) { try { xy = S.proj([lo, la]); } catch (e) { xy = null; } }
      P.x[i] = xy ? xy[0] : NaN; P.y[i] = xy ? xy[1] : NaN;
    }
    S.treeDirty = true;
  }

  // load (or reload) the datasets into the map; runs after the splash so it never slows the splash down
  function prepareData(force) {
    S.prepTimer = 0;
    if (!S.built) return;
    const splash = MSU.$('#splash');
    if (force !== true && splash && !splash.hidden) { S.prepTimer = setTimeout(prepareData, 250); return; }
    const aadr = MSU.data.get('aadr'), glot = MSU.data.get('glottolog');
    const key = (aadr ? aadr.rows.length + ':' + (aadr.generated || aadr.sourceVersion || '') : '-') + '|' + (glot ? glot.rows.length : '-') + '|' + (MSU.langs ? MSU.langs.stamp() : 0); // v16: a language pack = a new ringed dot
    layout(); // the country shapes arrive with the data (before that: the land outline from web\vendor)
    if (S.prepared === key) { refilter(); return; }
    const t0 = performance.now();
    if (!S.testSamples) S.samples = aadr ? prepareSamples(aadr, 'aadr') : null;
    S.langs = glot ? prepareLanguages(glot) : null;
    S.prepMs = performance.now() - t0;
    S.prepared = key;
    drawHistogram();
    refilter();
    refreshLayers();
  }
  function schedulePrepare() { if (!S.prepTimer) S.prepTimer = setTimeout(prepareData, 0); }

  // ---------------------------------------------------------------- v04: branches (trees.js) + pie markers
  // a branch of a tree -> { tree, id, v, lo, hi (exclusive), nodes (tree node of every sample) } (nodes null = cannot use it)
  function branchRange(tree, id) {
    const out = { tree: tree, id: id, v: -1, lo: 0, hi: 0, nodes: null, why: '' };
    if (!MSU.trees || !S.samples) { out.why = 'no samples'; return out; }
    const r = MSU.trees.range(tree, id);
    if (!r) { out.why = MSU.trees.ready(tree) ? 'not in the tree' : 'the ' + MSU.trees.NAME[tree] + ' tree is not downloaded'; return out; }
    out.v = r.v; out.lo = r.lo; out.hi = r.hi;
    out.nodes = MSU.trees.sampleNodes(S.samples.set, tree);
    if (!out.nodes) out.why = 'no samples';
    return out;
  }
  // Haplogroup share per region: one pie per scope region (rough boxes) at the middle of its visible samples.
  // No branch lit: the top branches (Y-DNA or mtDNA, as the dots). A branch lit: its sub-branches, only its samples.
  function makePies(P, visS, slots, hl) {
    const C = mapColors();
    const regs = new Map();
    let kids = null, m = null;
    if (hl) { m = MSU.trees.model(hl.tree); kids = MSU.trees.children(m, hl.v, true); }
    const keyOf = function (i) {
      if (!hl) { const s = slots[i]; return s === SLOT_NONE ? -1 : s; }
      const u = hl.nodes[i];
      if (u < hl.lo || u >= hl.hi) return -1;
      if (u === hl.v) return hl.v;
      let a = 0, b = kids.length - 1; // the last sub-branch that starts at or before u
      while (a < b) { const mid = (a + b + 1) >> 1; if (kids[mid] <= u) a = mid; else b = mid - 1; }
      return kids[a];
    };
    for (let j = 0; j < visS.length; j++) {
      const i = visS[j];
      const r = P.reg[i];
      if (r === 255) continue;
      const key = keyOf(i);
      if (key < 0) continue;
      let g = regs.get(r);
      if (!g) { g = { reg: r, n: 0, sx: 0, sy: 0, counts: new Map() }; regs.set(r, g); }
      g.n++; g.sx += P.x[i]; g.sy += P.y[i];
      g.counts.set(key, (g.counts.get(key) || 0) + 1);
    }
    const y = opts().colorBy === 'y';
    const pies = [];
    regs.forEach(function (g) {
      const parts = Array.from(g.counts.entries()).sort(function (a, b) { return b[1] - a[1] || a[0] - b[0]; });
      const top = parts.slice(0, PIE_PARTS), rest = parts.slice(PIE_PARTS);
      const out = top.map(function (e) {
        if (!hl) return { label: e[0] === SLOT_OTHER ? 'other' : (y ? Y_TOP : MT_TOP)[e[0]], color: sampleSlotColor(e[0], C), n: e[1] };
        const id = m.ids[e[0]];
        return { label: e[0] === hl.v ? id + ' itself' : id, color: e[0] === hl.v ? C.other : MSU.palettes.colorFor('branch', hl.tree + ':' + id), n: e[1] };
      });
      const restN = rest.reduce(function (s, e) { return s + e[1]; }, 0);
      if (restN) out.push({ label: 'other (' + rest.length + ')', color: C.none, n: restN });
      pies.push({ reg: g.reg, name: MSU.scope.REGIONS[g.reg] ? MSU.scope.REGIONS[g.reg].name : '?', n: g.n, x: g.sx / g.n, y: g.sy / g.n, parts: out });
    });
    return pies;
  }
  function pieR(n) { return Math.min(24, 9 + 4.2 * Math.log10(1 + n)); }

  // ---------------------------------------------------------------- filter (scope + layers + time) -> buckets
  function refilter() {
    if (!S.built) return;
    const o = opts();
    const sc = MSU.scope.get();
    const regIdx = sc.region === 'all' ? -1 : MSU.scope.REGIONS.findIndex(function (r) { return r.id === sc.region; });
    const win = timeWin();
    const hasTime = win.from !== null || win.to !== null;
    const wFrom = win.from === null ? Infinity : win.from, wTo = win.to === null ? -Infinity : win.to;
    const width = (win.from === null ? MAX_BP : win.from) - (win.to === null ? 0 : win.to);
    const fadeW = Math.max(50, width * 0.75);
    S.bS.forEach(function (b) { b.length = 0; });
    S.bL.forEach(function (b) { b.length = 0; });
    S.bH.forEach(function (b) { b.length = 0; });
    const cY = S.slotCount.y = new Array(SLOTS).fill(0);
    const cM = S.slotCount.mt = new Array(SLOTS).fill(0);
    const cF = S.slotCount.fam = new Array(SLOTS).fill(0);
    let nS = 0, nL = 0, nH = 0;
    const P = S.samples;
    const visS = [];
    // v04: the scope's branch (only its samples) and the lit branch (from the Trees page)
    S.bsR = sc.branch ? branchRange(sc.branch.tree, sc.branch.id) : null;
    S.hlR = S.hlWant ? branchRange(S.hlWant.tree, S.hlWant.id) : null;
    const bs = S.bsR && S.bsR.nodes ? S.bsR : null;
    const hl = S.hlR && S.hlR.nodes ? S.hlR : null;
    if (P && o.samples && MSU.scope.hasDataset(P.source === 'test' ? MSU.scope.get().dataset : 'aadr')) {
      const slots = o.colorBy === 'y' ? P.ySlot : P.mtSlot;
      for (let i = 0; i < P.n; i++) {
        if (isNaN(P.x[i])) continue;
        if (regIdx >= 0 && P.reg[i] !== regIdx) continue;
        if (bs) { const u = bs.nodes[i]; if (u < bs.lo || u >= bs.hi) continue; }
        let a = 0;
        if (hasTime) {
          const lo = P.lo[i], hi = P.hi[i];
          if (isNaN(lo)) continue;
          if (lo > wFrom || hi < wTo) continue; // the sample's date range does not touch the window
          const m = P.bp[i];
          const dist = m > wFrom ? m - wFrom : m < wTo ? wTo - m : 0;
          const f = dist / fadeW;
          a = f <= 0 ? 0 : f < 0.33 ? 1 : f < 0.66 ? 2 : 3;
        }
        if (hl && hl.nodes[i] >= hl.lo && hl.nodes[i] < hl.hi) { S.bH[slots[i]].push(i); nH++; }
        else S.bS[slots[i] * ALPHAS.length + a].push(i);
        visS.push(i);
        cY[P.ySlot[i]]++; cM[P.mtSlot[i]]++;
        nS++;
      }
    }
    S.nH = nH;
    S.pies = P && o.samples && o.pies ? makePies(P, visS, o.colorBy === 'y' ? P.ySlot : P.mtSlot, hl) : [];
    const L = S.langs;
    const visL = [];
    if (L && o.languages) {
      for (let k = 0; k < L.n; k++) {
        if (isNaN(L.x[k])) continue;
        if (regIdx >= 0 && L.reg[k] !== regIdx) continue;
        S.bL[L.slot[k]].push(k);
        visL.push(k);
        cF[L.slot[k]]++;
        nL++;
      }
    }
    S.visS = visS; S.visL = visL;
    S.nS = nS; S.nL = nL;
    glowSets(); // v18
    S.stamp++;
    S.treeDirty = true;
    if (S.selected && !stillVisible(S.selected)) closeRecord();
    refreshCounts();
    scheduleDraw();
  }
  function stillVisible(sel) {
    if (sel.kind === 'sample') return S.visS && S.visS.indexOf(sel.i) >= 0;
    return S.visL && S.visL.indexOf(sel.i) >= 0;
  }

  // ---------------------------------------------------------------- drawing
  function scheduleDraw() { if (!S.raf && S.built) S.raf = requestAnimationFrame(draw); }
  function sampleR(k) { return Math.min(7, 2.3 * Math.pow(k, 0.38)); }
  function langR(k) { return Math.min(5, 1.5 * Math.pow(k, 0.38)); }

  // ---------------------------------------------------------------- v18: Glow this (glow.js) - what glows on the map
  // Per glow: the visible samples of a branch (with its sub-branches), of a region, one sample, a language dot (+ the
  // languages of a family). Worked out with the filter (so it follows the time window while Play runs).
  function glowSets() {
    S.glow = [];
    if (!MSU.glow) return;
    const list = MSU.glow.list();
    if (!list.length) return;
    const P = S.samples, L = S.langs;
    list.forEach(function (g) {
      const q = MSU.glow.parse(g.key);
      if (!q) return;
      const e = { color: g.color, key: g.key, s: [], l: [] };
      if (q.type === 'hap' && P && S.visS) {
        const br = branchRange(q.tree, q.id);
        if (br.nodes) S.visS.forEach(function (i) { const u = br.nodes[i]; if (u >= br.lo && u < br.hi) e.s.push(i); });
      } else if (q.type === 'region' && P && S.visS) {
        const ri = MSU.scope.REGIONS.findIndex(function (r) { return r.id === q.id; });
        S.visS.forEach(function (i) { if (P.reg[i] === ri) e.s.push(i); });
      } else if (q.type === 'sample' && P) {
        const i = map.findSample(q.id);
        if (i >= 0 && !isNaN(P.x[i])) e.s.push(i);
      } else if ((q.type === 'lang' || q.type === 'family') && L && S.visL) {
        const want = q.type === 'lang' ? (MSU.sources.language(q.id) || {}).glottocode : q.id;
        const set = L.set, iCode = set.columns.indexOf('glottocode'), iFam = set.columns.indexOf('family');
        if (want) S.visL.forEach(function (k) { const r = set.rows[L.row[k]]; if ((q.type === 'lang' ? r[iCode] : r[iFam]) === want) e.l.push(k); });
      }
      if (e.s.length || e.l.length) S.glow.push(e);
    });
  }
  // world coordinates (the zoom transform is on): one path per glow, so the blur is worked out once
  function drawGlow(ctx, k, x0, y0, x1, y1) {
    if (!S.glow || !S.glow.length) return 0;
    const P = S.samples, L = S.langs, dpr = S.dpr;
    let n = 0;
    ctx.save();
    S.glow.forEach(function (e) {
      ctx.shadowColor = e.color;
      ctx.shadowBlur = 14 * dpr;
      ctx.fillStyle = e.color;
      ctx.strokeStyle = e.color;
      ctx.globalAlpha = 0.95;
      const rs = Math.max(2.8, sampleR(k) * 1.25) / k, rl = 6.5 / k;
      ctx.beginPath();
      e.s.forEach(function (i) { const x = P.x[i], y = P.y[i]; if (x < x0 || x > x1 || y < y0 || y > y1) return; ctx.moveTo(x + rs, y); ctx.arc(x, y, rs, 0, TAU); n++; });
      e.l.forEach(function (i) { const x = L.x[i], y = L.y[i]; if (x < x0 || x > x1 || y < y0 || y > y1) return; ctx.moveTo(x + rl, y); ctx.arc(x, y, rl, 0, TAU); n++; });
      ctx.fill();
      ctx.lineWidth = 1.2 / k;
      ctx.shadowBlur = 6 * dpr;
      ctx.stroke();
    });
    ctx.restore();
    return n;
  }

  function draw() {
    S.raf = 0;
    if (!S.ctx || !S.w || !isActive()) return;
    const t0 = performance.now();
    const ctx = S.ctx, dpr = S.dpr, t = S.t, k = t.k;
    const C = mapColors();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, S.canvas.width, S.canvas.height);
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * t.x, dpr * t.y);
    const x0 = -t.x / k - 8, y0 = -t.y / k - 8, x1 = (S.w - t.x) / k + 8, y1 = (S.h - t.y) / k + 8;
    let nS = 0, nL = 0;
    const o = opts();
    // languages under the samples
    const L = S.langs;
    if (L && o.languages) {
      const r = langR(k) / k, rect = langR(k) < 2.2;
      ctx.globalAlpha = 0.78;
      for (let s = 0; s < SLOTS; s++) {
        const b = S.bL[s];
        if (!b.length) continue;
        ctx.fillStyle = famSlotColor(s, C);
        ctx.beginPath();
        for (let j = 0; j < b.length; j++) {
          const i = b[j], x = L.x[i], y = L.y[i];
          if (x < x0 || x > x1 || y < y0 || y > y1) continue;
          if (rect) ctx.rect(x - r, y - r, 2 * r, 2 * r); else { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
          nL++;
        }
        ctx.fill();
      }
    }
    // samples
    const P = S.samples;
    const lit = !!(S.hlR && S.hlR.nodes);
    let nHex = 0;
    if (P && o.samples && o.hex) nHex = drawHexes(ctx, k, C, x0, y0, x1, y1, lit);
    else if (P && o.samples) {
      const r = sampleR(k) / k, rect = sampleR(k) < 2.5;
      const dim = lit ? 0.16 : 1; // a lit branch: every other sample fades back
      for (let s = 0; s < SLOTS; s++) {
        const col = sampleSlotColor(s, C);
        for (let a = ALPHAS.length - 1; a >= 0; a--) {
          const b = S.bS[s * ALPHAS.length + a];
          if (!b.length) continue;
          ctx.globalAlpha = dim * ALPHAS[a] * (s === SLOT_NONE ? 0.7 : 0.92);
          ctx.fillStyle = col;
          ctx.beginPath();
          for (let j = 0; j < b.length; j++) {
            const i = b[j], x = P.x[i], y = P.y[i];
            if (x < x0 || x > x1 || y < y0 || y > y1) continue;
            if (rect) ctx.rect(x - r, y - r, 2 * r, 2 * r); else { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
            nS++;
          }
          ctx.fill();
        }
      }
      // the lit branch's samples: on top, a bit bigger, with a thin ring
      if (lit) {
        const rr = Math.max(2.6, sampleR(k) * 1.3) / k;
        ctx.globalAlpha = 1;
        ctx.lineWidth = 0.9 / k;
        ctx.strokeStyle = C.ring;
        for (let s = 0; s < SLOTS; s++) {
          const b = S.bH[s];
          if (!b.length) continue;
          ctx.fillStyle = sampleSlotColor(s, C);
          ctx.beginPath();
          for (let j = 0; j < b.length; j++) {
            const i = b[j], x = P.x[i], y = P.y[i];
            if (x < x0 || x > x1 || y < y0 || y > y1) continue;
            ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, TAU);
            nS++;
          }
          ctx.fill(); ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    const nG = drawGlow(ctx, k, x0, y0, x1, y1); // v18: Glow this (on top of the dots, under the pies and arrows)
    // v17: daughter lines - a language that comes from another of yours (Latin -> Spanish ...) gets a dashed curve from
    // its mother's dot, in the family colour (both in the scope, both on the map)
    S.daughterLines = [];
    if (L && o.languages) {
      const sc = MSU.scope.get();
      const at = {};
      L.phase1Idx.forEach(function (i) {
        const lang = MSU.sources.LANGUAGES[L.phase1[i]];
        if (lang && sc.languages.indexOf(lang.id) >= 0 && !isNaN(L.x[i]) && S.visL.indexOf(i) >= 0) at[lang.id] = i;
      });
      ctx.save();
      ctx.lineWidth = 1.5 / k;
      ctx.setLineDash([5 / k, 4 / k]);
      ctx.globalAlpha = 0.85;
      Object.keys(at).forEach(function (id) {
        const par = MSU.langs && MSU.langs.parentOf(id);
        if (!par || at[par] === undefined) return;
        const i = at[id], j = at[par];
        const x0 = L.x[j], y0 = L.y[j], x1 = L.x[i], y1 = L.y[i];
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, dx = x1 - x0, dy = y1 - y0;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx - dy * 0.18, my + dx * 0.18, x1, y1);
        ctx.strokeStyle = famSlotColor(L.slot[i], C); ctx.stroke();
        S.daughterLines.push({ from: par, to: id });
      });
      ctx.restore();
    }
    // the five Phase 1 languages: bigger dots with a ring (when the Languages layer is on and they are in the scope)
    if (L && o.languages) {
      const sc = MSU.scope.get();
      ctx.lineWidth = 1.6 / k;
      L.phase1Idx.forEach(function (i) {
        const lang = MSU.sources.LANGUAGES[L.phase1[i]];
        if (!lang || sc.languages.indexOf(lang.id) < 0 || isNaN(L.x[i]) || S.visL.indexOf(i) < 0) return;
        ctx.beginPath(); ctx.arc(L.x[i], L.y[i], 5.5 / k, 0, TAU);
        ctx.fillStyle = famSlotColor(L.slot[i], C); ctx.fill();
        ctx.strokeStyle = C.ring; ctx.stroke();
      });
    }
    // the selected dot
    if (S.selected) {
      const sel = S.selected, src = sel.kind === 'sample' ? P : L;
      if (src && !isNaN(src.x[sel.i])) {
        ctx.beginPath(); ctx.arc(src.x[sel.i], src.y[sel.i], (sel.kind === 'sample' ? sampleR(k) : langR(k)) / k + 4 / k, 0, TAU);
        ctx.lineWidth = 2.2 / k; ctx.strokeStyle = C.ring; ctx.stroke();
      }
    }
    // pie markers (screen size, not scaled by the zoom)
    if (S.pies.length) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = '600 10.5px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif');
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      S.pies.forEach(function (pie) {
        const sx = pie.x * k + t.x, sy = pie.y * k + t.y, R = pieR(pie.n);
        if (sx < -R || sx > S.w + R || sy < -R || sy > S.h + R) return;
        let a0 = -Math.PI / 2;
        pie.parts.forEach(function (part) {
          const a1 = a0 + TAU * part.n / pie.n;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.arc(sx, sy, R, a0, a1); ctx.closePath();
          ctx.fillStyle = part.color; ctx.fill();
          a0 = a1;
        });
        ctx.beginPath(); ctx.arc(sx, sy, R, 0, TAU);
        ctx.lineWidth = 1.6; ctx.strokeStyle = C.halo; ctx.stroke();
        ctx.lineWidth = 3; ctx.strokeStyle = C.halo; ctx.strokeText(fmtNum(pie.n), sx, sy + R + 2);
        ctx.fillStyle = C.label; ctx.fillText(fmtNum(pie.n), sx, sy + R + 2);
      });
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }
    // v10: migration flows (arrows between regions inside the time window), screen size
    let nF = 0;
    if (MSU.journey && MSU.journey.flows && MSU.journey.flows.on()) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      nF = MSU.journey.flows.draw(ctx, { proj: S.proj, k: k, x: t.x, y: t.y, w: S.w, h: S.h, C: C, win: timeWin() });
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
    }
    // v06: the journey of one line (stops + arrows), screen size
    let nJ = 0;
    if (MSU.journey && MSU.journey.active()) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      nJ = MSU.journey.drawOnMap(ctx, { proj: S.proj, k: k, x: t.x, y: t.y, w: S.w, h: S.h, C: C });
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
    }
    // v15: tracking one DNA line (a haplogroup's trail, or one person's / your own lines back to the roots), screen size
    let nT = 0;
    if (MSU.track && MSU.track.active()) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      nT = MSU.track.drawOnMap(ctx, { proj: S.proj, k: k, x: t.x, y: t.y, w: S.w, h: S.h, C: C, win: timeWin() });
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1; ctx.setLineDash([]);
    }
    // v14: the places of the events in the "What happened" box (numbered like the box)
    let nE = 0;
    if (MSU.events && opts().events) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      nE = MSU.events.drawOnMap(ctx, { proj: S.proj, k: k, x: t.x, y: t.y, w: S.w, h: S.h, C: C });
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
    }
    // v11: 'You' pins (My DNA) - where most ancient samples of your Y / mt branch were found, screen size
    S.youPins = [];
    if (MSU.mydna) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#D4A017';
      ctx.font = '700 11.5px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif');
      ctx.textBaseline = 'middle';
      ['y', 'mt'].forEach(function (kind, j) {
        const pin = MSU.mydna.mapPin(kind);
        if (!pin || !S.proj) return;
        const pp = S.proj([pin.lon, pin.lat]);
        if (!pp) return;
        const sx = pp[0] * k + t.x + (j ? 9 : 0), sy = pp[1] * k + t.y;
        if (sx < -30 || sx > S.w + 30 || sy < -40 || sy > S.h + 30) return;
        const cy = sy - 17;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 6.5, cy + 4); ctx.arc(sx, cy, 8.5, Math.PI * 0.8, Math.PI * 0.2); ctx.closePath();
        ctx.fillStyle = acc; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = C.halo; ctx.stroke();
        ctx.beginPath(); ctx.arc(sx, cy, 3.2, 0, TAU); ctx.fillStyle = C.halo; ctx.fill();
        const txt = 'You · ' + (kind === 'y' ? 'Y ' : 'mt ') + pin.id;
        const ty = cy + (j ? 14 : 0);
        ctx.lineWidth = 3; ctx.strokeStyle = C.halo; ctx.strokeText(txt, sx + 12, ty);
        ctx.fillStyle = C.label; ctx.fillText(txt, sx + 12, ty);
        S.youPins.push({ x: sx, y: cy, pin: pin });
      });
      ctx.textBaseline = 'alphabetic';
    }
    S.drawn = { samples: nS, langs: nL, pies: S.pies.length, journey: nJ, flows: nF, hexes: nHex, you: S.youPins.length, events: nE, track: nT, glow: nG };
    S.lastDrawMs = performance.now() - t0;
  }

  // ---------------------------------------------------------------- v10: sample density (hexagons)
  // The samples in the scope + time window (a lit branch: only its samples), counted per hexagon of HEX_PX screen pixels.
  // Same binning as d3-hexbin (pointy-top hexagons). Cached until the filter or the zoom changes.
  function hexKeyAt(x, y, r) {
    const dx = r * Math.sqrt(3), dy = r * 1.5;
    let py = y / dy, pj = Math.round(py);
    const px = x / dx - (pj & 1) / 2;
    let pi = Math.round(px);
    const py1 = py - pj;
    if (Math.abs(py1) * 3 > 1) {
      const px1 = px - pi, pi2 = pi + (px < pi ? -1 : 1) / 2, pj2 = pj + (py < pj ? -1 : 1), px2 = px - pi2, py2 = py - pj2;
      if (px1 * px1 + py1 * py1 > px2 * px2 + py2 * py2) { pi = pi2 + (pj & 1 ? 1 : -1) / 2; pj = pj2; }
    }
    return { i: pi, j: pj, key: pi + ',' + pj, cx: (pi + (pj & 1) / 2) * dx, cy: pj * dy };
  }
  function hexList(lit) {
    if (lit) { const out = []; S.bH.forEach(function (b) { for (let j = 0; j < b.length; j++) out.push(b[j]); }); return out; }
    return S.visS || [];
  }
  function hexBins(k, lit) {
    const key = S.stamp + '|' + k.toFixed(4) + '|' + (lit ? 1 : 0) + '|' + opts().colorBy;
    if (S.hex && S.hex.key === key) return S.hex;
    const P = S.samples, r = HEX_PX / k;
    const list = hexList(lit);
    const bins = new Map();
    const slots = opts().colorBy === 'y' ? P.ySlot : P.mtSlot;
    let max = 0, total = 0;
    for (let j = 0; j < list.length; j++) {
      const i = list[j], x = P.x[i], y = P.y[i];
      if (isNaN(x)) continue;
      const h = hexKeyAt(x, y, r);
      let b = bins.get(h.key);
      if (!b) { b = { key: h.key, cx: h.cx, cy: h.cy, n: 0, ids: [], slots: new Array(SLOTS).fill(0) }; bins.set(h.key, b); }
      b.n++; b.ids.push(i); b.slots[slots[i]]++;
      if (b.n > max) max = b.n;
      total++;
    }
    const was = S.hex ? S.hex.max : -1;
    S.hex = { key: key, r: r, bins: bins, max: max, total: total, lit: !!lit };
    if (was !== max && !S.legendTimer) S.legendTimer = setTimeout(function () { S.legendTimer = 0; refreshLegend(); }, 250); // "up to N" in the legend
    return S.hex;
  }
  function hexLevel(n, max) { return Math.min(HEX_LEVELS - 1, Math.floor(Math.sqrt(n / Math.max(1, max)) * HEX_LEVELS)); }
  function hexColor(level, C) {
    const pal = MSU.palettes.current().colors;
    return MSU.palettes.mix(C.land, pal[1], 0.22 + 0.78 * (level + 1) / HEX_LEVELS);
  }
  function drawHexes(ctx, k, C, x0, y0, x1, y1, lit) {
    const H = hexBins(k, lit);
    const r = H.r * 0.94;
    const corners = [];
    for (let c = 0; c < 6; c++) { const a = c * Math.PI / 3; corners.push([Math.sin(a) * r, -Math.cos(a) * r]); }
    const byLevel = [];
    for (let l = 0; l < HEX_LEVELS; l++) byLevel.push([]);
    H.bins.forEach(function (b) {
      if (b.cx < x0 - r || b.cx > x1 + r || b.cy < y0 - r || b.cy > y1 + r) return;
      byLevel[hexLevel(b.n, H.max)].push(b);
    });
    let drawn = 0;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 0.8 / k;
    ctx.strokeStyle = C.halo;
    byLevel.forEach(function (list, l) {
      if (!list.length) return;
      ctx.fillStyle = hexColor(l, C);
      ctx.beginPath();
      list.forEach(function (b) {
        ctx.moveTo(b.cx + corners[0][0], b.cy + corners[0][1]);
        for (let c = 1; c < 6; c++) ctx.lineTo(b.cx + corners[c][0], b.cy + corners[c][1]);
        ctx.closePath();
        drawn++;
      });
      ctx.fill(); ctx.stroke();
    });
    ctx.globalAlpha = 1;
    return drawn;
  }

  // SVG labels (not scaled - they keep their size while zooming)
  function updateLabels() {
    if (!S.gLabels || !S.proj) return;
    const d3 = window.d3, t = S.t, o = opts(), C = mapColors();
    const items = [];
    if (o.labels) {
      S.countryInfo.forEach(function (c) {
        if (!c.name || !isFinite(c.cx)) return;
        if (c.area * t.k * t.k < (t.k < 1.5 ? 2600 : 1500)) return;
        items.push({ key: 'c:' + c.name, text: c.name, x: c.cx * t.k + t.x, y: c.cy * t.k + t.y, cls: 'map-country' });
      });
    }
    const L = S.langs;
    if (L && o.languages) {
      const sc = MSU.scope.get();
      L.phase1Idx.forEach(function (i) {
        const lang = MSU.sources.LANGUAGES[L.phase1[i]];
        if (!lang || sc.languages.indexOf(lang.id) < 0 || isNaN(L.x[i]) || !S.visL || S.visL.indexOf(i) < 0) return;
        items.push({ key: 'l:' + lang.id, text: lang.name, x: L.x[i] * t.k + t.x + 8, y: L.y[i] * t.k + t.y - 7, cls: 'map-lang' });
      });
    }
    const vis = items.filter(function (d) { return d.x > -60 && d.x < S.w + 60 && d.y > -20 && d.y < S.h + 20; });
    d3.select(S.gLabels).selectAll('text').data(vis, function (d) { return d.key; })
      .join('text')
      .attr('class', function (d) { return d.cls; })
      .attr('x', function (d) { return d.x; }).attr('y', function (d) { return d.y; })
      .attr('fill', C.label).attr('stroke', C.halo)
      .text(function (d) { return d.text; });
  }

  // ---------------------------------------------------------------- layout: projection + size
  function isActive() { return S.built && MSU.shell && MSU.shell.current === 'map'; }

  function worldFeatures() {
    const topojson = window.topojson;
    const set = MSU.data.get('world');
    try {
      if (set && set.topology && set.topology.objects && set.topology.objects.countries) {
        S.featureKind = 'countries';
        return topojson.feature(set.topology, set.topology.objects.countries).features;
      }
    } catch (e) { console.warn('[MSU] map: countries failed', e); }
    const land = window.MSU_WORLD_LAND_110M;
    S.featureKind = 'land';
    return land ? topojson.feature(land, land.objects.land).features : [];
  }

  function makeProjection(id, w, h) {
    const p = PROJECTIONS.find(function (x) { return x.id === id; }) || PROJECTIONS[0];
    const proj = p.make();
    const pad = 12;
    if (p.id === 'mercator') {
      // Mercator never reaches the poles: fit 58 S .. 80 N
      proj.fitExtent([[pad, pad], [w - pad, h - pad]], { type: 'MultiPoint', coordinates: [[-180, -58], [180, -58], [-180, 80], [180, 80], [0, -58], [0, 80]] });
    } else proj.fitExtent([[pad, pad], [w - pad, h - pad]], { type: 'Sphere' });
    return proj;
  }

  function layout(force) {
    if (!S.built) return false;
    const w = S.stage.clientWidth, h = S.stage.clientHeight;
    if (!w || !h) return false;
    const projId = opts().projection;
    const featuresNow = !S.features || (S.featureKind === 'land' && MSU.data.get('world'));
    if (!force && !featuresNow && w === S.w && h === S.h && projId === S.projId) return true;
    S.w = w; S.h = h; S.projId = projId;
    S.dpr = window.devicePixelRatio || 1;
    S.canvas.width = Math.round(w * S.dpr); S.canvas.height = Math.round(h * S.dpr);
    S.canvas.style.width = w + 'px'; S.canvas.style.height = h + 'px';
    [S.svg, S.svgTop].forEach(function (s) { s.setAttribute('width', w); s.setAttribute('height', h); });
    if (featuresNow) S.features = worldFeatures();
    S.proj = makeProjection(projId, w, h);
    S.path = window.d3.geoPath(S.proj);
    const d3 = window.d3;
    const g = d3.select(S.gWorld);
    g.select('.map-sphere').attr('d', S.path({ type: 'Sphere' }));
    g.select('.map-grat').attr('d', S.path(d3.geoGraticule10()));
    g.select('.map-countries').selectAll('path').data(S.features).join('path').attr('d', S.path);
    S.countryInfo = S.featureKind === 'countries' ? S.features.map(function (f) {
      const c = S.path.centroid(f);
      return { name: f.properties && f.properties.name, cx: c[0], cy: c[1], area: S.path.area(f) };
    }) : [];
    if (S.samples) project(S.samples);
    if (S.langs) project(S.langs);
    if (S.samples || S.langs) refilter();
    S.zoom.extent([[0, 0], [w, h]]).translateExtent([[0, 0], [w, h]]);
    applyColors();
    restoreView();
    return true;
  }

  function applyColors() {
    if (!S.built) return;
    const C = mapColors();
    S.stage.style.background = C.bg;
    const g = window.d3.select(S.gWorld);
    g.select('.map-sphere').attr('fill', C.sea).attr('stroke', C.rim);
    g.select('.map-grat').attr('stroke', C.grat);
    g.select('.map-countries').attr('fill', C.land).attr('stroke', C.border);
    S.landFill = C.land;
    updateLabels();
    refreshLegend();
    drawHistogram();
    scheduleDraw();
  }

  // ---------------------------------------------------------------- view (zoom / pan), kept per page
  function setTransform(t) {
    S.t = t;
    S.gWorld.setAttribute('transform', 'translate(' + t.x + ',' + t.y + ') scale(' + t.k + ')');
    updateLabels();
    scheduleDraw();
  }
  function saveView() {
    if (!S.w) return;
    setOpt('view', { k: S.t.k, fx: S.t.x / S.w, fy: S.t.y / S.h });
  }
  function restoreView() {
    const v = opts().view;
    const d3 = window.d3;
    let t = d3.zoomIdentity;
    if (v && isFinite(v.k) && isFinite(v.fx) && isFinite(v.fy)) t = d3.zoomIdentity.translate(v.fx * S.w, v.fy * S.h).scale(MSU.clamp(v.k, 1, MAX_ZOOM));
    S.restoring = true;
    d3.select(S.stage).call(S.zoom.transform, t);
    S.restoring = false;
  }
  function zoomBy(f) { window.d3.select(S.stage).transition().duration(220).call(S.zoom.scaleBy, f); }
  function zoomReset() { window.d3.select(S.stage).transition().duration(260).call(S.zoom.transform, window.d3.zoomIdentity); }

  // ---------------------------------------------------------------- v19: a country's languages (Nigeria's language map)
  // box = [west lon, south lat, east lon, north lat]; country = the id the language descriptions use in "countries"
  const AREAS = {
    nigeria: { id: 'nigeria', name: 'Nigeria', box: [2.5, 4.0, 14.8, 14.0], country: 'nigeria', group: 'Nigeria', genelang: 'west_africa' },
    // v21: the Central African forest peoples (Baka, Efe, Mbuti, Bagyeli + Lese) - the Congo basin forest, Cameroon to the Ituri
    forest: { id: 'forest', name: 'Central African forest peoples', box: [8.5, -4.5, 31.5, 6.5], country: '', group: 'Central African forest peoples', dna: true },
    // v22: the Native American regions (rough boxes, our own; they do not overlap) - dna: 'haps' = how many ancient and
    // present-day samples the ancient DNA list has inside the box and their main Y + mt haplogroups, counted when shown
    north_america: { id: 'north_america', name: 'Native North America', box: [-168, 25, -52, 72], country: '', group: 'Native North America', dna: 'haps' },
    mesoamerica: { id: 'mesoamerica', name: 'Mesoamerica', box: [-106, 12.5, -86, 23.5], country: '', group: 'Mesoamerica', dna: 'haps' },
    south_america: { id: 'south_america', name: 'South America', box: [-82, -56, -34, 12.4], country: '', group: 'South America', dna: 'haps' },
  };
  // v22: a group may be "Region › Sub-group" - it is in the region's area too
  function inGroup(groups, g) { return Array.isArray(groups) && groups.some(function (x) { return x === g || String(x).indexOf(g + ' › ') === 0; }); }
  // v22: the samples inside an area's box, ancient (a date before today) and present-day, with their Y and mt haplogroups
  // by the first letter (Q-M3 -> Q, A2a -> A). Counted from this PC's list every time - nothing assumed. null = not downloaded.
  function inBox(box, lat, lon) { return lat !== null && lon !== null && lat !== '' && lon !== '' && lon >= box[0] && lon <= box[2] && lat >= box[1] && lat <= box[3]; }
  function areaSamples(id) {
    const A = AREAS[id];
    const set = MSU.data && MSU.data.get('aadr');
    if (!A || !set) return null;
    const c = {};
    ['lat', 'lon', 'bp', 'y', 'mt', 'modern'].forEach(function (k) { c[k] = set.columns.indexOf(k); });
    const empty = function () { return { n: 0, y: {}, ny: 0, mt: {}, nmt: 0 }; };
    const out = { ancient: empty(), modern: empty(), noDate: 0 };
    const top = function (h) { h = String(h || '').trim(); if (/^(n\/?a\b|\.\.|unknown)/i.test(h)) return ''; const m = /^[A-Z]/.exec(h); return m ? m[0] : ''; };
    set.rows.forEach(function (r) {
      const lat = r[c.lat], lon = r[c.lon];
      if (!inBox(A.box, lat === null ? null : Number(lat), lon === null ? null : Number(lon))) return;
      const bp = r[c.bp];
      const T = r[c.modern] === true || bp === 0 ? out.modern : bp !== null && bp !== '' && bp > 0 ? out.ancient : null;
      if (!T) { out.noDate++; return; }
      T.n++;
      const y = top(r[c.y]), mt = top(r[c.mt]);
      if (y) { T.y[y] = (T.y[y] || 0) + 1; T.ny++; }
      if (mt) { T.mt[mt] = (T.mt[mt] || 0) + 1; T.nmt++; }
    });
    return out;
  }
  function hapLine(h, n) {
    const ks = Object.keys(h).sort(function (a, b) { return h[b] - h[a] || (a < b ? -1 : 1); });
    return n ? ks.slice(0, 5).map(function (k) { return k + ' ' + Math.round(h[k] / n * 100) + '%'; }).join(', ') + (ks.length > 5 ? ' …' : '') + ' (' + fmtNum(n) + ' calls)' : 'none';
  }
  function areaDnaText(id) {
    const x = areaSamples(id);
    if (!x) return 'DNA: the ancient DNA samples are not downloaded on this PC.';
    const part = function (T, what) { return fmtNum(T.n) + ' ' + what + (T.n ? ' - Y: ' + hapLine(T.y, T.ny) + '; mt: ' + hapLine(T.mt, T.nmt) : ''); };
    return 'DNA in this box (counted from this PC\'s ancient DNA list, by first letter): ' + part(x.ancient, 'ancient samples') + '. ' + part(x.modern, 'present-day samples') +
      '. Genes and languages are separate layers - a haplogroup is not a language.';
  }
  // v21: present-day reference samples of forest peoples in the ancient DNA list (HGDP / SGDP: Mbuti, Biaka …), if any
  const FOREST_GROUPS = /^(mbuti|biaka|baka|bakola|bedzan|batwa|twa|aka|efe)(?![a-z])/i;
  function forestSamples() {
    const set = MSU.data && MSU.data.get('aadr');
    if (!set) return null;
    const ig = set.columns.indexOf('group');
    const by = {};
    set.rows.forEach(function (r) { const g = String(r[ig] || ''); const m = g.match(FOREST_GROUPS); if (m) { const k = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase(); by[k] = (by[k] || 0) + 1; } });
    return by;
  }
  // the languages of an area: built in, packs on this PC, and the catalog's packs still to get (in that order)
  function areaLanguages(id) {
    const A = AREAS[id];
    if (!A || !MSU.langs) return [];
    const out = [], seen = new Set();
    const add = function (d, state) {
      if (!d || seen.has(d.id)) return;
      const inIt = (A.country && Array.isArray(d.countries) && d.countries.indexOf(A.country) >= 0) || inGroup(d.groups, A.group); // v22: + sub-groups
      if (!inIt) return;
      seen.add(d.id);
      out.push({ id: d.id, name: d.name, family: d.family || '', state: state, short: state !== 'get' && MSU.langs.isShort(d.id), compare: !!d.compare });
    };
    MSU.langs.builtIn().forEach(function (d) { add(d, 'built'); });
    MSU.langs.list().forEach(function (d) { add(d, MSU.langs.isBuiltIn(d.id) ? 'built' : 'pack'); });
    const cat = MSU.langs.catalog();
    (cat && cat.languages || []).forEach(function (c) { add(c, MSU.langs.get(c.id) ? 'pack' : 'get'); });
    return out;
  }
  // zoom so the box fills the map (the box's edges projected, a little margin)
  function boxTransform(box) {
    if (!S.proj || !S.w || !S.h) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i <= 8; i++) {
      const f = i / 8;
      [[box[0] + (box[2] - box[0]) * f, box[1]], [box[0] + (box[2] - box[0]) * f, box[3]], [box[0], box[1] + (box[3] - box[1]) * f], [box[2], box[1] + (box[3] - box[1]) * f]].forEach(function (ll) {
        let p = null;
        try { p = S.proj(ll); } catch (e) { p = null; }
        if (!p || !isFinite(p[0]) || !isFinite(p[1])) return;
        x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
      });
    }
    if (!isFinite(x0) || x1 <= x0 || y1 <= y0) return null;
    const k = MSU.clamp(0.9 * Math.min(S.w / (x1 - x0), S.h / (y1 - y0)), 1, MAX_ZOOM);
    return window.d3.zoomIdentity.translate(S.w / 2 - k * (x0 + x1) / 2, S.h / 2 - k * (y0 + y1) / 2).scale(k);
  }
  // show an area: the Languages layer on, the map zoomed to the box, the list of its languages in the Layers panel
  function showArea(id, animate) {
    const A = AREAS[id];
    if (!A || !S.built) return false;
    const o = opts();
    if (!o.languages) setOpt('languages', true);
    S.area = id;
    refilter();
    const t = boxTransform(A.box);
    if (t) {
      if (animate === false) { S.restoring = true; window.d3.select(S.stage).call(S.zoom.transform, t); S.restoring = false; saveView(); }
      else window.d3.select(S.stage).transition().duration(420).call(S.zoom.transform, t);
    }
    refreshLayers();
    updateLabels();
    scheduleDraw();
    return !!t;
  }
  function closeArea() { S.area = null; refreshArea(); }
  function refreshArea() {
    const box = MSU.$('#map-area-list');
    if (!box) return;
    box.innerHTML = '';
    if (!S.area || !AREAS[S.area]) { box.hidden = true; return; }
    box.hidden = false;
    const A = AREAS[S.area], list = areaLanguages(S.area);
    const sc = MSU.scope.get();
    const toGet = list.filter(function (l) { return l.state === 'get'; });
    box.appendChild(el('div', { class: 'ml-brow' }, el('strong', null, A.name + ': ' + list.length + ' languages'),
      el('button', { class: 'tbtn', title: 'Close this list', 'aria-label': 'Close the ' + A.name + ' list', onclick: closeArea }, '✕')));
    const ul = el('ul', { class: 'ml-area-langs' });
    list.forEach(function (l) {
      const on = l.state !== 'get' && sc.languages.indexOf(l.id) >= 0;
      ul.appendChild(el('li', { 'data-lang': l.id, 'data-state': l.state },
        el('span', { class: 'ml-area-dot' + (on ? ' on' : '') }, on ? '◉' : '○'), ' ' + l.name + (l.compare ? ' (to compare)' : ''),
        el('span', { class: 'muted' }, ' · ' + (l.state === 'built' ? 'built in' : l.state === 'pack' ? 'on this PC' + (l.short ? ' (short list)' : '') : 'to get') +
          (l.state !== 'get' && !on ? ' - not in the scope' : ''))));
    });
    box.appendChild(ul);
    const btns = el('div', { class: 'ml-brow' });
    if (toGet.length) btns.appendChild(el('button', { class: 'btn small', id: 'map-area-get', onclick: function () { if (MSU.langsview) MSU.langsview.open(); } }, 'Get languages… (' + toGet.length + ' to get)'));
    if (A.genelang) btns.appendChild(el('button', { class: 'btn small', id: 'map-area-genelang', title: 'Charts → Genes vs languages with Area: West Africa (Nigeria in two areas)', onclick: function () {
      MSU.shell.open('charts');
      if (!MSU.charts) return;
      MSU.charts.choose('genelang');
      MSU.charts.setOption('area', A.genelang, 'genelang');
      MSU.charts.refresh();
    } }, 'Genes vs languages: West Africa'));
    box.appendChild(btns);
    // v21: the DNA side of the forest peoples - only what the ancient DNA list really has (checked here, not assumed)
    if (A.dna === 'haps') box.appendChild(el('div', { class: 'muted', id: 'map-area-dna', style: 'font-size:11.5px' }, areaDnaText(S.area))); // v22
    else if (A.dna) {
      const fs = forestSamples();
      const keys = fs ? Object.keys(fs).sort() : [];
      box.appendChild(el('div', { class: 'muted', id: 'map-area-dna', style: 'font-size:11.5px' }, !fs ? 'DNA: the ancient DNA samples are not downloaded on this PC.'
        : keys.length ? 'DNA: present-day reference samples in the ancient DNA list - ' + keys.map(function (k) { return k + ' ' + fs[k]; }).join(', ') + ' (Layers → Samples; click a dot for its record). Genes and languages are separate layers.'
          : 'DNA: no samples named for these peoples in this copy of the ancient DNA list.'));
    }
    box.appendChild(el('div', { class: 'muted', style: 'font-size:11.5px' }, '◉ = a ringed dot on the map. The small dots are all of Glottolog\'s languages there, coloured by family.'));
  }

  // ---------------------------------------------------------------- picking (hover / click)
  function ensureTrees() {
    if (!S.treeDirty) return;
    const d3 = window.d3;
    const P = S.samples, L = S.langs;
    S.qS = P && S.visS ? d3.quadtree().x(function (i) { return P.x[i]; }).y(function (i) { return P.y[i]; }).addAll(S.visS) : null;
    S.qL = L && S.visL ? d3.quadtree().x(function (i) { return L.x[i]; }).y(function (i) { return L.y[i]; }).addAll(S.visL) : null;
    S.treeDirty = false;
  }
  // screen x / y (inside the map) -> { kind, i, d } or null
  function pickAt(sx, sy) {
    ensureTrees();
    const t = S.t, o = opts();
    // v11: the 'You' pins sit on top of everything
    for (let j = (S.youPins || []).length - 1; j >= 0; j--) { const yp = S.youPins[j]; if (Math.hypot(yp.x - sx, yp.y - sy) <= 12) return { kind: 'you', pin: yp.pin, i: -1, d: 0 }; }
    // v15: what is being tracked sits on top of the journey
    if (MSU.track && MSU.track.active()) { const th = MSU.track.pickAt(sx, sy); if (th) return { kind: 'track', hit: th, i: -1, d: 0 }; }
    // v06: the stops of a lineage journey sit on top
    if (MSU.journey && MSU.journey.active()) { const js = MSU.journey.pickAt(sx, sy); if (js) return { kind: 'journey', stop: js, i: -1, d: 0 }; }
    // v10: flow arrows, then the density hexagons (they stand in for the sample dots)
    if (MSU.journey && MSU.journey.flows && MSU.journey.flows.on()) { const f = MSU.journey.flows.pickAt(sx, sy); if (f) return { kind: 'flow', flow: f, i: -1, d: 0 }; }
    for (let j = S.pies.length - 1; j >= 0; j--) {
      const pie = S.pies[j];
      if (Math.hypot(pie.x * t.k + t.x - sx, pie.y * t.k + t.y - sy) <= pieR(pie.n)) return { kind: 'pie', i: j, d: 0 };
    }
    const bx = (sx - t.x) / t.k, by = (sy - t.y) / t.k;
    let best = null;
    const P = S.samples, L = S.langs;
    if (P && o.samples && o.hex && S.hex) {
      const h = S.hex.bins.get(hexKeyAt(bx, by, S.hex.r).key);
      if (h) return { kind: 'hex', hex: h, i: -1, d: 0 };
    }
    if (S.qS && o.samples && !o.hex) {
      const rad = (sampleR(t.k) + 4) / t.k;
      const i = S.qS.find(bx, by, rad);
      if (i !== undefined) best = { kind: 'sample', i: i, d: Math.hypot(P.x[i] - bx, P.y[i] - by) };
    }
    if (S.qL && o.languages) {
      const rad = (Math.max(langR(t.k), 5.5) + 4) / t.k;
      const i = S.qL.find(bx, by, rad);
      if (i !== undefined) {
        const d = Math.hypot(L.x[i] - bx, L.y[i] - by) * (L.phase1[i] >= 0 ? 0.4 : 1.15); // samples win a tie, Phase 1 languages win
        if (!best || d < best.d) best = { kind: 'language', i: i, d: d };
      }
    }
    return best;
  }
  // every visible sample within a few pixels of a sample (for "also here")
  function samplesNear(i) {
    ensureTrees();
    const P = S.samples, t = S.t;
    if (!S.qS) return [];
    const x = P.x[i], y = P.y[i], r = 5 / t.k;
    const out = [];
    S.qS.visit(function (node, x0, y0, x1, y1) {
      if (!node.length) { do { const j = node.data; if (j !== i && Math.abs(P.x[j] - x) <= r && Math.abs(P.y[j] - y) <= r) out.push(j); } while ((node = node.next)); }
      return x0 > x + r || x1 < x - r || y0 > y + r || y1 < y - r;
    });
    return out;
  }

  function rowObj(kind, i) {
    if (kind === 'sample') {
      const set = S.samples.set, r = set.rows[i], o = {};
      set.columns.forEach(function (c, j) { o[c] = r[j]; });
      return o;
    }
    const set = S.langs.set, r = set.rows[S.langs.row[i]], o = {};
    set.columns.forEach(function (c, j) { o[c] = r[j]; });
    return o;
  }
  function dash(v) { return v === null || v === undefined || v === '' ? '-' : String(v); }
  function dateText(o) {
    if (o.bp === null || o.bp === undefined || o.bp === '') return 'no date';
    if (o.modern || Number(o.bp) === 0) return 'present-day sample';
    const range = o.bp_lo !== null && o.bp_hi !== null && o.bp_lo !== o.bp_hi ? ' (' + fmtYear(o.bp_hi) + ' – ' + fmtYear(o.bp_lo) + ')' : '';
    return fmtYear(o.bp) + range;
  }
  function familyName(famId) {
    if (!famId) return 'isolate (no family)';
    const g = MSU.data.glottolog(famId);
    return g ? g.name : famId;
  }
  function phase1Of(code) { return MSU.sources.LANGUAGES.find(function (l) { return l.glottocode === code; }) || null; }

  function tipText(hit) {
    if (hit.kind === 'you') {
      const p = hit.pin;
      return [el('strong', null, 'You · ' + (p.kind === 'y' ? 'Y-DNA ' : 'mtDNA ') + p.id + ' (My DNA)'),
        el('div', null, 'The pin sits where most ancient samples of ' + (p.same ? p.id : 'the nearest branch above it with samples, ' + p.at) + ' were found: ' +
          p.region + ' (' + fmtNum(p.n) + ' of ' + fmtNum(p.total) + ' samples).'),
        el('div', { class: 'muted' }, 'A guide to where this line was common - not where your own family lived. Your DNA stays on this PC (My DNA page: Forget my DNA).')];
    }
    if (hit.kind === 'track') return MSU.track.tipText(hit.hit); // v15
    if (hit.kind === 'journey') return MSU.journey.tipText(hit.stop);
    if (hit.kind === 'flow') return MSU.journey.flows.tipText(hit.flow);
    if (hit.kind === 'hex') {
      const h = hit.hex, C = mapColors(), y = opts().colorBy === 'y';
      const out = [el('strong', null, fmtNum(h.n) + ' sample' + (h.n === 1 ? '' : 's') + ' in this hexagon'),
        el('div', { class: 'muted' }, (S.hex && S.hex.lit ? 'of the lit branch ' + (S.hlWant ? S.hlWant.id : '') + ', ' : '') + 'in the scope + time window (' + (timeWin().from === null && timeWin().to === null ? 'all time' : fmtRange(timeWin().from, timeWin().to)) + ')')];
      h.slots.map(function (n, s) { return [s, n]; }).filter(function (e) { return e[1]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 4).forEach(function (e) {
        const label = e[0] === SLOT_OTHER ? 'other branches' : e[0] === SLOT_NONE ? 'not called' : (y ? Y_TOP : MT_TOP)[e[0]];
        out.push(el('div', { class: 'tip-row' }, el('i', { style: 'background:' + sampleSlotColor(e[0], C) }), label + '  ' + Math.round(100 * e[1] / h.n) + '% (' + fmtNum(e[1]) + ')'));
      });
      out.push(el('div', { class: 'muted', style: 'font-size:11px;margin-top:3px' }, 'Click = the samples. Darker = more samples. Zoom in for smaller hexagons.'));
      return out;
    }
    if (hit.kind === 'pie') {
      const pie = S.pies[hit.i];
      const lit = S.hlR && S.hlR.nodes;
      const out = [el('strong', null, pie.name), el('div', { class: 'muted' }, fmtNum(pie.n) + (lit ? ' samples of ' + S.hlR.id + ' - its sub-branches' : ' samples with ' + (opts().colorBy === 'y' ? 'a Y-DNA' : 'an mtDNA') + ' haplogroup - top branches'))];
      pie.parts.forEach(function (part) {
        out.push(el('div', { class: 'tip-row' }, el('i', { style: 'background:' + part.color }), part.label + '  ' + Math.round(100 * part.n / pie.n) + '% (' + fmtNum(part.n) + ')'));
      });
      out.push(el('div', { class: 'muted', style: 'font-size:11px;margin-top:3px' }, 'Regions are rough boxes. A share is a count of these samples, not of whole peoples.'));
      return out;
    }
    const o = rowObj(hit.kind, hit.i);
    if (hit.kind === 'sample') {
      const yv = !noValue(o.y_isogg) ? o.y_isogg : !noValue(o.y) ? o.y : '';
      const hg = [yv ? 'Y ' + yv : '', !noValue(o.mt) ? 'mt ' + o.mt : ''].filter(Boolean).join(' · ');
      return [el('strong', null, o.id), el('div', null, dash(o.group)), el('div', { class: 'muted' }, dateText(o) + (hg ? ' · ' + hg : ''))];
    }
    return [el('strong', null, o.name), el('div', { class: 'muted' }, familyName(o.family) + (o.macroarea ? ' · ' + o.macroarea : ''))];
  }

  // ---------------------------------------------------------------- record panel (click)
  function kvRow(tbl, k, v) { tbl.appendChild(el('div', { class: 'k' }, k)); tbl.appendChild(el('div', { class: 'v' }, v)); }

  function showRecord(kind, i) {
    S.selected = { kind: kind, i: i };
    const box = S.record;
    box.innerHTML = '';
    const o = rowObj(kind, i);
    const head = el('div', { class: 'mr-head' },
      el('div', null, el('div', { class: 'mr-kind' }, kind === 'sample' ? 'Ancient DNA sample' : 'Language'), el('h2', null, kind === 'sample' ? o.id : o.name)),
      // v12: link this sample to a note (not for the self test's made-up samples)
      kind === 'sample' && S.samples.source !== 'test' && MSU.notebook ? MSU.notebook.noteButton({ type: 'sample', id: o.id, label: 'Sample ' + o.id + (o.group ? ' · ' + o.group : '') }, 'mr-note-btn') : null,
      // v18: ✦ = glow this sample / language (and its branches, region, family - the menu)
      MSU.glow && !(kind === 'sample' && S.samples.source === 'test') ? el('button', { class: 'tbtn mr-glow', title: 'Glow: follow it on every page', 'aria-label': 'Glow',
        onclick: function (ev) { const b = ev.currentTarget.getBoundingClientRect(); MSU.glow.menu({ clientX: b.left, clientY: b.bottom, preventDefault: function () {} }, glowItemsFor({ kind: kind, i: i })); } }, '✦') : null,
      el('button', { class: 'tbtn mr-close', title: 'Close (Esc)', 'aria-label': 'Close', onclick: closeRecord }, '✕'));
    box.appendChild(head);
    const tbl = el('div', { class: 'kv' });
    if (kind === 'sample') {
      kvRow(tbl, 'Population', dash(o.group));
      kvRow(tbl, 'Place', [o.locality, o.country].filter(Boolean).join(', ') || '-');
      kvRow(tbl, 'Lat / lon', dash(o.lat) + ', ' + dash(o.lon));
      kvRow(tbl, 'Date', dateText(o));
      kvRow(tbl, 'Y haplogroup', noValue(o.y) && noValue(o.y_isogg) ? 'none (female, or not called)' : dash(o.y) + (o.y_isogg && o.y_isogg !== o.y ? '  (ISOGG ' + o.y_isogg + ')' : ''));
      kvRow(tbl, 'mt haplogroup', noValue(o.mt) ? 'not called' : o.mt);
      treeRow(tbl, 'y', i, !(noValue(o.y) && noValue(o.y_isogg)));
      treeRow(tbl, 'mt', i, !noValue(o.mt));
      kvRow(tbl, 'Publication', dash(o.publication));
      // v15: follow this person's Y and mt lines back to the roots
      if (S.samples.source !== 'test' && MSU.track && (MSU.trees.ready('y') || MSU.trees.ready('mt'))) kvRow(tbl, 'Track', MSU.track.button({ what: 'sample', id: o.id }, '⌖ Track this person back in time', 'btn small', 'mr-track'));
      kvRow(tbl, 'Dataset', S.samples.source === 'test' ? 'self test (made-up samples)' : (MSU.sources.get('aadr').name));
      box.appendChild(tbl);
      const near = samplesNear(i);
      if (near.length) {
        const list = el('div', { class: 'mr-near' }, el('div', { class: 'k' }, near.length + ' more sample' + (near.length > 1 ? 's' : '') + ' at this spot'));
        near.slice(0, 14).forEach(function (j) {
          const oj = rowObj('sample', j);
          list.appendChild(el('button', { class: 'mr-link', onclick: function () { showRecord('sample', j); } }, oj.id + ' · ' + dash(oj.group) + ' · ' + dateText(oj)));
        });
        if (near.length > 14) list.appendChild(el('div', { class: 'muted' }, '… and ' + (near.length - 14) + ' more (zoom in)'));
        box.appendChild(list);
      }
    } else {
      const p1 = phase1Of(o.glottocode);
      const words = p1 ? MSU.data.wordCount(p1.id) : 0;
      kvRow(tbl, 'Family', familyName(o.family));
      kvRow(tbl, 'Glottocode', o.glottocode);
      kvRow(tbl, 'ISO 639-3', dash(o.iso));
      kvRow(tbl, 'Area', dash(o.macroarea));
      kvRow(tbl, 'Countries', dash(o.countries));
      kvRow(tbl, 'Lat / lon', dash(o.lat) + ', ' + dash(o.lon));
      kvRow(tbl, 'Words', p1 ? fmtNum(words) + ' in MeeStory U\'s word lists' : 'none yet (built in: ' + (MSU.langs ? MSU.langs.builtIn().map(function (d) { return d.name; }).join(', ') : 'Japanese, Hebrew, Yoruba, Igbo, Hausa, Tagalog') + '; more with Get languages)');
      box.appendChild(tbl);
      box.appendChild(el('p', { class: 'muted mr-note' }, 'The dot is where the language is spoken today (Glottolog). It does not move with the time slider.'));
    }
    box.appendChild(el('p', { class: 'muted mr-note' }, 'Shift+click on the map = only this region (the scope). Genes and languages are separate layers - being close on the map is not a link.'));
    box.hidden = false;
    hideTip();
    scheduleDraw();
    MSU.emit('map-select', { kind: kind, row: kind === 'sample' ? i : S.langs.row[i], data: o });
  }
  // v18: what can glow at a spot of the map (right-click) / for a record
  function glowItemsFor(hit, sx, sy) {
    const out = [];
    if (!hit) {
      if (S.proj && S.proj.invert && sx !== undefined) {
        const p = S.proj.invert([(sx - S.t.x) / S.t.k, (sy - S.t.y) / S.t.k]);
        const reg = p && isFinite(p[0]) ? MSU.scope.regionOf(p[1], p[0]) : '';
        if (reg) out.push({ key: 'region:' + reg });
      }
      return out;
    }
    if (hit.kind === 'sample' && S.samples && S.samples.source !== 'test') {
      const o = rowObj('sample', hit.i);
      out.push({ key: 'sample:' + o.id, label: 'sample ' + o.id });
      ['y', 'mt'].forEach(function (tree) {
        if (!MSU.trees || !MSU.trees.ready(tree)) return;
        const rec = MSU.trees.samples(S.samples.set, tree);
        const v = rec ? rec.node[hit.i] : -1;
        if (v >= 0) out.push({ key: MSU.glow.hapKey(tree, MSU.trees.id(tree, v)) });
      });
      const reg = MSU.scope.regionOf(o.lat, o.lon);
      if (reg) out.push({ key: 'region:' + reg });
    } else if (hit.kind === 'language' && S.langs) {
      const o = rowObj('language', hit.i);
      const p1 = phase1Of(o.glottocode);
      if (p1) out.push({ key: 'lang:' + p1.id });
      if (o.family) out.push({ key: 'family:' + o.family, label: familyName(o.family) + ' (family)' });
    } else if (hit.kind === 'pie' && S.pies[hit.i]) { const R = MSU.scope.REGIONS[S.pies[hit.i].reg]; if (R) out.push({ key: 'region:' + R.id }); }
    else if (hit.kind === 'journey' && hit.stop && hit.stop.r !== undefined) { const R = MSU.scope.REGIONS[hit.stop.r]; if (R) out.push({ key: 'region:' + R.id }); }
    return out;
  }
  // v04: the sample's branch in the tree, with a button that opens it on the Trees page
  function treeRow(tbl, tree, i, hasValue) {
    if (!hasValue || !MSU.trees) return;
    const label = tree === 'y' ? 'Y-DNA tree' : 'mtDNA tree';
    if (!MSU.trees.ready(tree)) { kvRow(tbl, label, el('span', { class: 'muted' }, 'not downloaded yet')); return; }
    const rec = MSU.trees.samples(S.samples.set, tree);
    const v = rec ? rec.node[i] : -1;
    if (v < 0) { kvRow(tbl, label, el('span', { class: 'muted' }, 'name not in the tree (listed on the Trees page)')); return; }
    const id = MSU.trees.id(tree, v);
    const how = rec.how[i];
    kvRow(tbl, label, el('span', null,
      el('button', { class: 'mr-link inline mr-tree', 'data-tree': tree, title: 'Open this branch on the Trees page', onclick: function () { MSU.treeview.show(tree, id); } }, id + ' ›'),
      how === MSU.trees.HOW.EXACT ? null : el('span', { class: 'muted' }, '  (' + MSU.trees.HOW_TEXT[how] + ')'),
      S.samples.source !== 'test' && MSU.track ? MSU.track.button({ what: 'branch', tree: tree, id: id }, '⌖', 'tbtn small mr-track-hg') : null)); // v15
  }

  // v10: the samples of one density hexagon in the record panel
  function showHex(h) {
    S.selected = null;
    const box = S.record;
    box.innerHTML = '';
    box.appendChild(el('div', { class: 'mr-head' },
      el('div', null, el('div', { class: 'mr-kind' }, 'Sample density'), el('h2', null, fmtNum(h.n) + ' sample' + (h.n === 1 ? '' : 's') + ' here')),
      el('button', { class: 'tbtn mr-close', title: 'Close (Esc)', 'aria-label': 'Close', onclick: closeRecord }, '✕')));
    const list = el('div', { class: 'mr-near' });
    h.ids.slice(0, 40).forEach(function (j) {
      const oj = rowObj('sample', j);
      list.appendChild(el('button', { class: 'mr-link', onclick: function () { showRecord('sample', j); } }, oj.id + ' · ' + dash(oj.group) + ' · ' + dateText(oj)));
    });
    if (h.ids.length > 40) list.appendChild(el('div', { class: 'muted' }, '… and ' + fmtNum(h.ids.length - 40) + ' more (zoom in for smaller hexagons)'));
    box.appendChild(list);
    box.appendChild(el('p', { class: 'muted mr-note' }, 'The samples in the scope and the time window inside this hexagon. Untick "Sample density" in the Layers panel to see them as dots again.'));
    box.hidden = false;
    hideTip();
    scheduleDraw();
    return h.n;
  }

  function closeRecord() {
    if (!S.record) return;
    S.record.hidden = true;
    if (S.selected) { S.selected = null; scheduleDraw(); }
  }

  // Shift+click: the scope's region = the region under the mouse (same region again = whole world)
  function lockRegionAt(sx, sy, hit) {
    let lat = null, lon = null;
    if (hit) {
      const src = hit.kind === 'sample' ? S.samples : S.langs;
      lat = src.lat[hit.i]; lon = src.lon[hit.i];
    } else {
      const ll = S.proj.invert ? S.proj.invert([(sx - S.t.x) / S.t.k, (sy - S.t.y) / S.t.k]) : null;
      if (ll && isFinite(ll[0]) && isFinite(ll[1])) { lon = ll[0]; lat = ll[1]; }
    }
    const id = lat === null ? null : MSU.scope.regionOf(lat, lon);
    if (!id) { MSU.shell.status('No region there (the regions are rough boxes over land)'); return null; }
    const cur = MSU.scope.get().region;
    const next = cur === id ? 'all' : id;
    MSU.scope.set({ region: next });
    const name = MSU.scope.REGIONS.find(function (r) { return r.id === next; }).name;
    MSU.shell.status(next === 'all' ? 'Scope: whole world again' : 'Scope locked to ' + name + ' (Shift+click there again for the whole world)');
    return next;
  }

  // ---------------------------------------------------------------- tooltip
  function showTip(hit, sx, sy) {
    const tip = S.tip;
    tip.innerHTML = '';
    tipText(hit).forEach(function (n) { tip.appendChild(n); });
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = sx + 14, y = sy + 14;
    if (x + tw > S.w - 6) x = sx - tw - 12;
    if (y + th > S.h - 6) y = sy - th - 12;
    tip.style.left = Math.max(4, x) + 'px';
    tip.style.top = Math.max(4, y) + 'px';
    S.stage.style.cursor = 'pointer';
  }
  function hideTip() { if (S.tip) S.tip.hidden = true; if (S.stage) S.stage.style.cursor = ''; }

  // ---------------------------------------------------------------- the layers panel + legend
  function inUi(target) { return !!(target && target.closest && target.closest('.map-ui')); }

  function buildLayers() {
    const box = el('div', { class: 'map-ui map-layers', role: 'region', 'aria-label': 'Map layers' });
    const o = opts();
    const head = el('div', { class: 'ml-head' }, el('strong', null, 'Layers'),
      el('button', { class: 'tbtn ml-fold', title: 'Hide / show the panel', 'aria-expanded': String(o.panel !== false), onclick: function () {
        const open = !box.classList.contains('folded');
        box.classList.toggle('folded', open);
        this.setAttribute('aria-expanded', String(!open));
        setOpt('panel', !open);
      } }, '▾'));
    box.appendChild(head);
    if (o.panel === false) box.classList.add('folded');
    const body = el('div', { class: 'ml-body' });

    const cbS = el('input', { type: 'checkbox', id: 'map-layer-samples', onchange: function () { setOpt('samples', cbS.checked); refilter(); updateLabels(); } });
    cbS.checked = o.samples;
    const seg = el('div', { class: 'seg small', id: 'map-colorby', role: 'radiogroup', 'aria-label': 'Colour samples by' });
    [['y', 'Y-DNA'], ['mt', 'mtDNA']].forEach(function (c) {
      seg.appendChild(el('button', { 'data-by': c[0], role: 'radio', onclick: function () { setOpt('colorBy', c[0]); refreshLayers(); refilter(); } }, c[1]));
    });
    body.appendChild(el('div', { class: 'ml-layer' },
      el('label', { class: 'check' }, cbS, el('span', null, 'Ancient DNA samples ', el('span', { class: 'muted', id: 'map-count-s' }, ''))),
      el('div', { class: 'ml-sub' }, el('span', { class: 'muted' }, 'colour by top branch:'), seg),
      el('div', { class: 'ml-sub', id: 'map-samples-missing', hidden: true },
        el('span', { class: 'warn' }, 'Not downloaded yet.'),
        el('button', { class: 'btn small', onclick: function () { MSU.downloads.show('aadr'); } }, 'Download…'))));

    const cbL = el('input', { type: 'checkbox', id: 'map-layer-langs', onchange: function () { setOpt('languages', cbL.checked); refilter(); updateLabels(); } });
    cbL.checked = o.languages;
    body.appendChild(el('div', { class: 'ml-layer' },
      el('label', { class: 'check' }, cbL, el('span', null, 'Languages (Glottolog) ', el('span', { class: 'muted', id: 'map-count-l' }, ''))),
      el('div', { class: 'ml-sub muted' }, 'where each is spoken today - coloured by family')));
    // v19: Nigeria's language map - zoom to Nigeria with every Nigerian language MeeStory U knows (built in, packs, to get)
    body.appendChild(el('div', { class: 'ml-layer' },
      el('div', { class: 'ml-brow' }, el('span', null, 'Nigeria\'s languages'),
        el('button', { class: 'btn small', id: 'map-nigeria', title: 'Zoom to Nigeria with its languages: Yoruba, Igbo, Hausa (built in) and the packs Kanuri, Efik, Tiv, Izon, Fulfulde, Edo', onclick: function () { showArea('nigeria'); } }, 'Show')),
      // v21: the Central African forest peoples (the same list box below)
      el('div', { class: 'ml-brow' }, el('span', null, 'Central African forest peoples'),
        el('button', { class: 'btn small', id: 'map-forest', title: 'Zoom to the Congo basin forest with the forest peoples\' languages: Baka, Efe, Bila (Mbuti), Gyele (Bagyeli) and Lese to compare', onclick: function () { showArea('forest'); } }, 'Show')),
      // v22: the Native American regions - their languages (built in, packs, to get) + what the ancient DNA list has there
      el('div', { class: 'ml-brow' }, el('span', null, 'Native North America'),
        el('button', { class: 'btn small', id: 'map-north_america', title: 'Zoom to North America with its Native languages (Cherokee, Lakota, Navajo, Inuktitut …) and the DNA samples counted there', onclick: function () { showArea('north_america'); } }, 'Show')),
      el('div', { class: 'ml-brow' }, el('span', null, 'Mesoamerica'),
        el('button', { class: 'btn small', id: 'map-mesoamerica', title: 'Zoom to Mesoamerica with Classical Nahuatl (built in) and the Maya and Otomi packs, and the DNA samples counted there', onclick: function () { showArea('mesoamerica'); } }, 'Show')),
      el('div', { class: 'ml-brow' }, el('span', null, 'South America'),
        el('button', { class: 'btn small', id: 'map-south_america', title: 'Zoom to South America with Quechua, Aymara, Mapudungun, Guaraní and the Amazon packs, and the DNA samples counted there', onclick: function () { showArea('south_america'); } }, 'Show')),
      el('div', { class: 'ml-region', id: 'map-area-list', hidden: true })));

    const cbP = el('input', { type: 'checkbox', id: 'map-layer-pies', onchange: function () { setOpt('pies', cbP.checked); refilter(); } });
    cbP.checked = o.pies;
    body.appendChild(el('div', { class: 'ml-layer' },
      el('label', { class: 'check' }, cbP, 'Haplogroup share per region (pies)'),
      el('div', { class: 'ml-sub muted' }, 'top branches as the dots; with a lit branch: its sub-branches')));

    // v10: density hexagons, migration flows, genes vs languages
    const cbH = el('input', { type: 'checkbox', id: 'map-layer-hex', onchange: function () { setOpt('hex', cbH.checked); S.hex = null; closeRecord(); refreshLegend(); scheduleDraw(); } });
    cbH.checked = !!o.hex;
    body.appendChild(el('div', { class: 'ml-layer' },
      el('label', { class: 'check' }, cbH, 'Sample density (hexagons)'),
      el('div', { class: 'ml-sub muted' }, 'the samples counted per hexagon instead of dots - darker = more')));
    const cbF = el('input', { type: 'checkbox', id: 'map-layer-flows', onchange: function () { if (MSU.journey) MSU.journey.flows.setOn(cbF.checked); } });
    cbF.checked = !!(MSU.journey && MSU.journey.flows && MSU.journey.flows.on());
    body.appendChild(el('div', { class: 'ml-layer' },
      el('div', { class: 'ml-brow' }, el('label', { class: 'check' }, cbF, 'Migration flows'),
        el('button', { class: 'btn small', id: 'map-flows-open', title: 'Arrows between regions where the same branches show up later - knobs and Play', onclick: function () { if (MSU.journey) { MSU.journey.flows.open(); refreshLayers(); } } }, 'Options…')),
      el('div', { class: 'ml-sub muted' }, 'shared branches between dated samples, in the time window - a guide, not a proven route')));
    body.appendChild(el('div', { class: 'ml-layer' },
      el('div', { class: 'ml-brow' }, el('span', null, 'Genes vs languages'),
        el('button', { class: 'btn small', id: 'map-genelang', title: 'Two maps: haplogroups and language families per region, with a match score', onclick: function () { MSU.shell.open('charts'); if (MSU.charts) MSU.charts.choose('genelang'); } }, 'Open…')),
      el('div', { class: 'ml-sub muted' }, 'side by side or overlaid, a match score per region (Charts page)')));

    // v15: track one DNA line (a haplogroup, one ancient person, or your own line)
    body.appendChild(el('div', { class: 'ml-layer' },
      el('div', { class: 'ml-brow' }, el('span', null, '⌖ Track one line'),
        el('button', { class: 'btn small', id: 'map-track-open', title: 'Track a haplogroup, one ancient person or your own line - its trail through time and its line back to the root', onclick: function () { if (MSU.track) MSU.track.openPick(); } }, 'Track…')),
      el('div', { class: 'ml-sub muted' }, 'a haplogroup, one ancient person, or your own line (My DNA)')));
    body.appendChild(el('div', { class: 'ml-layer' },
      el('div', { class: 'ml-brow' }, el('span', null, 'Journey of one line'),
        el('button', { class: 'btn small', id: 'map-journey-open', title: 'Follow one Y-DNA or mtDNA line through time on the map', onclick: function () { if (MSU.journey) MSU.journey.open(); } }, 'Open…')),
      el('div', { class: 'ml-sub muted' }, 'where and when a haplogroup (and its relatives) shows up, oldest first')));

    // v14: the "What happened" box (bottom-right corner)
    const cbE = el('input', { type: 'checkbox', id: 'map-layer-events', onchange: function () { setOpt('events', cbE.checked); if (MSU.events) MSU.events.refresh(); scheduleDraw(); } });
    cbE.checked = o.events !== false;
    body.appendChild(el('div', { class: 'ml-layer' },
      el('label', { class: 'check' }, cbE, 'What happened (events box)'),
      el('div', { class: 'ml-sub muted' }, 'main events of the time window - context, not proof; each has its source')));

    const cbN = el('input', { type: 'checkbox', id: 'map-layer-names', onchange: function () { setOpt('labels', cbN.checked); updateLabels(); } });
    cbN.checked = o.labels;
    body.appendChild(el('div', { class: 'ml-layer' }, el('label', { class: 'check' }, cbN, 'Country names (when zoomed in)')));

    body.appendChild(el('div', { class: 'ml-region', id: 'map-region' }));
    body.appendChild(el('div', { class: 'ml-region', id: 'map-branch', hidden: true }));
    S.legend = el('div', { class: 'ml-legend', id: 'map-legend' });
    body.appendChild(S.legend);
    body.appendChild(el('div', { class: 'ml-note muted' }, 'Genes and languages are separate layers. A sample near a language is not a link.'));
    box.appendChild(body);
    return box;
  }

  function refreshLayers() {
    if (!S.built) return;
    const o = opts();
    MSU.$$('#map-colorby button').forEach(function (b) { const on = b.dataset.by === o.colorBy; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    const miss = MSU.$('#map-samples-missing');
    if (miss) miss.hidden = !!S.samples;
    const cs = MSU.$('#map-layer-samples'); if (cs) cs.checked = o.samples;
    const cl = MSU.$('#map-layer-langs'); if (cl) cl.checked = o.languages;
    const cn = MSU.$('#map-layer-names'); if (cn) cn.checked = o.labels;
    const cp = MSU.$('#map-layer-pies'); if (cp) cp.checked = o.pies;
    const ch = MSU.$('#map-layer-hex'); if (ch) ch.checked = !!o.hex;
    const cf = MSU.$('#map-layer-flows'); if (cf) cf.checked = !!(MSU.journey && MSU.journey.flows && MSU.journey.flows.on());
    const ce = MSU.$('#map-layer-events'); if (ce) ce.checked = o.events !== false;
    refreshCounts();
    refreshLegend();
    refreshArea(); // v19
  }

  function refreshCounts() {
    if (!S.built) return;
    const cs = MSU.$('#map-count-s'), cl = MSU.$('#map-count-l');
    if (cs) cs.textContent = S.samples ? '(' + fmtNum(S.nS) + ' of ' + fmtNum(S.samples.onMap) + ')' : '';
    if (cl) cl.textContent = S.langs ? '(' + fmtNum(S.nL) + ' of ' + fmtNum(S.langs.onMap) + ')' : '';
    const rg = MSU.$('#map-region');
    if (rg) {
      const sc = MSU.scope.get();
      rg.innerHTML = '';
      if (sc.region !== 'all') {
        rg.appendChild(el('span', null, 'Region: ' + MSU.scope.REGIONS.find(function (r) { return r.id === sc.region; }).name + ' '));
        rg.appendChild(el('button', { class: 'btn small', onclick: function () { MSU.scope.set({ region: 'all' }); } }, 'Whole world'));
      } else rg.appendChild(el('span', { class: 'muted' }, 'Shift+click a place = only that region'));
    }
    const br = MSU.$('#map-branch');
    if (br) {
      br.innerHTML = '';
      const add = function (label, R, clear) {
        if (!R) return;
        const name = (R.tree === 'y' ? 'Y ' : 'mt ') + R.id;
        br.appendChild(el('div', { class: 'ml-brow' },
          el('span', null, label + ' '),
          el('button', { class: 'mr-link inline', title: 'Open it on the Trees page', onclick: function () { MSU.treeview.show(R.tree, R.id); } }, name),
          el('span', { class: R.nodes ? 'muted' : 'warn' }, R.nodes ? (label === 'Lit:' ? ' ' + fmtNum(S.nH) + ' samples' : '') : ' - ' + R.why),
          el('button', { class: 'btn small', onclick: clear }, 'Clear')));
      };
      add('Lit:', S.hlR, function () { map.highlight(null); });
      add('Scope branch:', S.bsR, function () { MSU.scope.set({ branch: null }); });
      br.hidden = !S.hlR && !S.bsR;
    }
    const tc = MSU.$('#tl-count');
    if (tc) tc.textContent = S.samples && opts().samples ? fmtNum(S.nS) + ' samples' : '';
    refreshLegend();
  }

  function refreshLegend() {
    const box = S.legend;
    if (!box) return;
    const C = mapColors(), o = opts();
    box.innerHTML = '';
    const item = function (color, label, n, hollow) {
      return el('div', { class: 'lg-item' + (n ? '' : ' zero') }, el('i', { style: (hollow ? 'border:1.5px solid ' : 'background:') + color }), el('span', null, label), el('span', { class: 'muted' }, n ? fmtNum(n) : ''));
    };
    if (S.samples && o.samples && o.hex) {
      const g = el('div', { class: 'lg-group' }, el('div', { class: 'lg-title' }, 'Sample density (samples per hexagon)'));
      const ramp = el('div', { class: 'lg-ramp' });
      for (let l = 0; l < HEX_LEVELS; l++) ramp.appendChild(el('i', { style: 'background:' + hexColor(l, C) }));
      g.appendChild(ramp);
      g.appendChild(el('div', { class: 'lg-ramp-k muted' }, el('span', null, 'few'), el('span', null, S.hex ? 'up to ' + fmtNum(S.hex.max) : 'many')));
      box.appendChild(g);
    }
    if (S.samples && o.samples) {
      const y = o.colorBy === 'y';
      const keys = y ? Y_TOP : MT_TOP, counts = y ? S.slotCount.y : S.slotCount.mt;
      const g = el('div', { class: 'lg-group' }, el('div', { class: 'lg-title' }, (y ? 'Y-DNA' : 'mtDNA') + ' top branch'));
      keys.forEach(function (k, s) { g.appendChild(item(sampleSlotColor(s, C), y || k !== 'L' ? k : 'L (L0–L6)', counts[s])); });
      g.appendChild(item(C.other, 'other branches', counts[SLOT_OTHER]));
      g.appendChild(item(C.none, y ? 'no Y (women, not called)' : 'not called', counts[SLOT_NONE]));
      box.appendChild(g);
    }
    if (S.langs && o.languages) {
      const g = el('div', { class: 'lg-group' }, el('div', { class: 'lg-title' }, 'Language family'));
      S.families.forEach(function (f, s) { g.appendChild(item(famSlotColor(s, C), f.name, S.slotCount.fam[s])); });
      g.appendChild(item(C.other, 'other families + isolates', S.slotCount.fam[SLOT_OTHER]));
      g.appendChild(el('div', { class: 'lg-item' }, el('i', { class: 'ring', style: 'border-color:' + C.ring }), el('span', null, 'your languages (labelled)')));
      // v17: the dashed daughter lines (Latin -> Romance), when a language and the one it comes from are both here
      if (MSU.sources.LANGUAGES.some(function (l) { return l.parent && MSU.sources.language(l.parent); })) {
        g.appendChild(el('div', { class: 'lg-item' }, el('i', { style: 'border-top:2px dashed ' + C.ring + ';height:0;width:14px;margin-top:6px;background:none' }), el('span', null, 'comes from (Latin → Romance)')));
      }
      box.appendChild(g);
    }
  }

  // ---------------------------------------------------------------- the time slider
  function buildTimebar() {
    const o = opts();
    const bar = el('div', { class: 'map-time map-ui', role: 'group', 'aria-label': 'Time' });
    const playBtn = el('button', { class: 'btn primary tl-play', id: 'tl-play', title: 'Play / pause (Space)', onclick: function () { togglePlay(1); } }, '▶ Play');
    // v14: play backwards (today -> oldest), one speed setting for map, Journey and Flows Play
    const revBtn = el('button', { class: 'btn tl-play', id: 'tl-reverse', title: 'Play in reverse, today to the oldest (Shift+Space)', onclick: function () { togglePlay(-1); } }, '◀ Reverse');
    const speed = el('select', { id: 'tl-speed', title: 'Play speed (map, Journey and Flows)', 'aria-label': 'Play speed', onchange: function () { setOpt('speed', Number(speed.value)); if (MSU.events) MSU.events.refresh(); } });
    SPEEDS.forEach(function (s) { speed.appendChild(el('option', { value: String(s) }, s + '×')); });
    speed.value = String(SPEEDS.indexOf(o.speed) >= 0 ? o.speed : 1);
    const units = el('div', { class: 'seg small', id: 'tl-units', role: 'radiogroup', 'aria-label': 'Year labels' });
    [['bp', 'BP'], ['ad', 'BC / AD']].forEach(function (u) {
      units.appendChild(el('button', { 'data-u': u[0], role: 'radio', onclick: function () { setOpt('units', u[0]); refreshTimebar(); refreshTicks(); } }, u[1]));
    });
    bar.appendChild(el('div', { class: 'tl-row' },
      playBtn, revBtn, speed,
      el('div', { class: 'tl-label', id: 'tl-label', 'aria-live': 'polite' }, ''),
      el('span', { class: 'muted', id: 'tl-count' }, ''),
      el('div', { class: 'grow' }),
      units,
      el('button', { class: 'btn small', id: 'tl-reset', title: 'No time filter', onclick: function () { stopPlay(false); MSU.scope.set({ fromBP: null, toBP: null }); } }, 'All time')));
    const track = el('div', { class: 'tl-track', id: 'tl-track' });
    const hist = el('canvas', { class: 'tl-hist', id: 'tl-hist', 'aria-hidden': 'true' });
    const range = el('div', { class: 'tl-range', id: 'tl-range' });
    const hFrom = el('button', { class: 'tl-h', id: 'tl-from', role: 'slider', 'aria-label': 'Oldest year', 'aria-valuemin': '0', 'aria-valuemax': String(MAX_BP) });
    const hTo = el('button', { class: 'tl-h', id: 'tl-to', role: 'slider', 'aria-label': 'Youngest year', 'aria-valuemin': '0', 'aria-valuemax': String(MAX_BP) });
    track.appendChild(hist); track.appendChild(range); track.appendChild(hFrom); track.appendChild(hTo);
    // v14: step buttons around the time bar (one time step; Shift = 5 steps) - keys , and .
    const stepBtn = function (n, id, label, title) {
      return el('button', { class: 'tbtn tl-step', id: id, title: title, 'aria-label': title, onclick: function (ev) { stepBy(ev.shiftKey ? n * 5 : n); } }, label);
    };
    bar.appendChild(el('div', { class: 'tl-trackrow' },
      stepBtn(-1, 'tl-back', '⏮', 'Step back one time step (, key; Shift = 5 steps)'),
      el('div', { class: 'tl-trackcol' }, track, el('div', { class: 'tl-ticks', id: 'tl-ticks' })),
      stepBtn(1, 'tl-fwd', '⏭', 'Step forward one time step (. key; Shift = 5 steps)')));
    // dragging
    const posOf = function (ev) { const r = track.getBoundingClientRect(); return MSU.clamp((ev.clientX - r.left) / r.width, 0, 1); };
    const curPos = function () { const w = timeWin(); return [w.from === null ? 0 : bp2pos(w.from), w.to === null ? 1 : bp2pos(w.to)]; };
    const startDrag = function (ev, which) {
      ev.preventDefault();
      stopPlay(false);
      const p = curPos();
      S.drag = { which: which, a: p[0], b: p[1], start: posOf(ev) };
      track.setPointerCapture(ev.pointerId);
      if (which === 'track') { // click on the track: move the nearer handle there
        const x = S.drag.start;
        if (Math.abs(x - p[0]) <= Math.abs(x - p[1])) S.drag.which = 'from'; else S.drag.which = 'to';
        dragTo(x);
      }
    };
    const dragTo = function (x) {
      const d = S.drag; if (!d) return;
      let a = d.a, b = d.b;
      if (d.which === 'from') a = Math.min(x, b - 0.004);
      else if (d.which === 'to') b = Math.max(x, a + 0.004);
      else { const w = d.b - d.a; a = MSU.clamp(d.a + x - d.start, 0, 1 - w); b = a + w; }
      S.localWin = winFromPos(a, b);
      refilter(); refreshTimebar();
    };
    hFrom.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); startDrag(ev, 'from'); });
    hTo.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); startDrag(ev, 'to'); });
    range.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); startDrag(ev, 'range'); });
    track.addEventListener('pointerdown', function (ev) { startDrag(ev, 'track'); });
    track.addEventListener('pointermove', function (ev) { if (S.drag) dragTo(posOf(ev)); });
    const endDrag = function () { if (!S.drag) return; S.drag = null; commitLocal(); };
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);
    // keys on the handles
    const keyMove = function (ev, which) {
      const steps = { ArrowLeft: -0.01, ArrowDown: -0.01, ArrowRight: 0.01, ArrowUp: 0.01, PageDown: -0.05, PageUp: 0.05 };
      let p = curPos();
      if (ev.key === 'Home') p[which] = which === 0 ? 0 : p[0] + 0.004;
      else if (ev.key === 'End') p[which] = which === 1 ? 1 : p[1] - 0.004;
      else if (steps[ev.key] !== undefined) p[which] = MSU.clamp(p[which] + steps[ev.key], which === 0 ? 0 : p[0] + 0.004, which === 0 ? p[1] - 0.004 : 1);
      else return;
      ev.preventDefault(); ev.stopPropagation();
      stopPlay(false);
      const w = winFromPos(p[0], p[1]);
      MSU.scope.set({ fromBP: w.from, toBP: w.to });
    };
    hFrom.addEventListener('keydown', function (ev) { keyMove(ev, 0); });
    hTo.addEventListener('keydown', function (ev) { keyMove(ev, 1); });
    return bar;
  }
  function winFromPos(a, b) { return { from: a <= 0.0015 ? null : pos2bp(a), to: b >= 0.9985 ? null : pos2bp(b) }; }
  function commitLocal() {
    const w = S.localWin;
    S.localWin = null;
    if (w) MSU.scope.set({ fromBP: w.from, toBP: w.to }); // -> 'scope' -> refilter
    else refilter();
    refreshTimebar();
  }

  function refreshTimebar() {
    if (!S.built) return;
    const w = timeWin();
    const a = w.from === null ? 0 : bp2pos(w.from), b = w.to === null ? 1 : bp2pos(w.to);
    const range = MSU.$('#tl-range'), hF = MSU.$('#tl-from'), hT = MSU.$('#tl-to');
    if (!range) return;
    range.style.left = (a * 100) + '%'; range.style.width = ((b - a) * 100) + '%';
    hF.style.left = (a * 100) + '%'; hT.style.left = (b * 100) + '%';
    hF.setAttribute('aria-valuenow', String(w.from === null ? MAX_BP : w.from)); hF.setAttribute('aria-valuetext', w.from === null ? 'any time' : fmtYear(w.from));
    hT.setAttribute('aria-valuenow', String(w.to === null ? 0 : w.to)); hT.setAttribute('aria-valuetext', w.to === null ? 'today' : fmtYear(w.to));
    const lab = MSU.$('#tl-label');
    if (lab) lab.textContent = (w.from === null && w.to === null) ? 'All time (no time filter)' : fmtRange(w.from, w.to);
    const u = opts().units;
    MSU.$$('#tl-units button').forEach(function (bt) { const on = bt.dataset.u === u; bt.classList.toggle('on', on); bt.setAttribute('aria-checked', String(on)); });
    const pb = MSU.$('#tl-play'); if (pb) pb.textContent = S.play && S.play.dir > 0 ? '❚❚ Pause' : '▶ Play';
    const rb = MSU.$('#tl-reverse'); if (rb) rb.textContent = S.play && S.play.dir < 0 ? '❚❚ Pause' : '◀ Reverse';
    if (MSU.events) MSU.events.onTime(w, S.play ? S.play.dir : 0, Number(opts().speed) || 1); // v14: the "What happened" box follows the window
  }
  function refreshTicks() {
    const box = MSU.$('#tl-ticks');
    if (!box) return;
    box.innerHTML = '';
    const u = opts().units;
    TICKS.forEach(function (bp) {
      let label;
      if (u === 'bp') label = bp === 0 ? 'today' : (bp >= 1000 ? (bp / 1000) + 'k' : bp) + ' BP';
      else label = bp >= 10000 ? Math.round((bp - 1950) / 1000) + 'k BC' : fmtYear(bp, 'ad');
      box.appendChild(el('span', { style: 'left:' + (bp2pos(bp) * 100) + '%' }, label));
    });
  }
  // how many dated samples sit at each point of the slider
  function drawHistogram() {
    const c = MSU.$('#tl-hist');
    if (!c || !S.built) return;
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const P = S.samples;
    if (!P) return;
    const bins = new Array(Math.max(20, Math.floor(w / 4))).fill(0);
    for (let i = 0; i < P.n; i++) {
      if (isNaN(P.bp[i]) || isNaN(P.x[i])) continue;
      bins[Math.min(bins.length - 1, Math.floor(bp2pos(P.bp[i]) * bins.length))]++;
    }
    const max = Math.max.apply(null, bins) || 1;
    const bw = w / bins.length;
    ctx.fillStyle = MSU.palettes.rgba(MSU.palettes.current().colors[1], 0.55);
    bins.forEach(function (n, i) { if (!n) return; const bh = Math.max(1, Math.sqrt(n / max) * (h - 3)); ctx.fillRect(i * bw + 0.5, h - bh, Math.max(1, bw - 1), bh); });
  }

  // Play: the time window walks from the oldest end to today - v14: or back (dir -1, Reverse: today to the oldest)
  function togglePlay(dir) {
    dir = dir < 0 ? -1 : 1;
    if (S.play && S.play.dir === dir) { stopPlay(true); return; }
    if (S.play) { S.play.dir = dir; refreshTimebar(); return; } // switch direction while playing
    startPlay(dir);
  }
  function startPlay(dir) {
    dir = dir < 0 ? -1 : 1;
    if (MSU.track) MSU.track.pause(); // v15: the map's own Play takes over the time window
    const w = timeWin();
    let a = w.from === null ? 0 : bp2pos(w.from), b = w.to === null ? 1 : bp2pos(w.to);
    let width = b - a;
    const fresh = width >= 0.97;
    if (fresh) width = PLAY_WINDOW;
    if (dir > 0 && (b >= 0.999 || fresh)) a = 0;
    if (dir < 0 && (a <= 0.001 || fresh)) a = 1 - width;
    S.play = { a: a, width: width, dir: dir, last: performance.now() };
    S.localWin = winFromPos(a, a + width);
    refilter(); refreshTimebar();
    const step = function (now) {
      if (!S.play) return;
      const dt = Math.min(100, now - S.play.last);
      S.play.last = now;
      S.play.a += S.play.dir * dt / sweepMs(opts().speed);
      let end = false;
      if (S.play.a + S.play.width >= 1) { S.play.a = 1 - S.play.width; end = S.play.dir > 0; }
      if (S.play.a <= 0) { S.play.a = 0; end = S.play.dir < 0; }
      S.localWin = winFromPos(S.play.a, S.play.a + S.play.width);
      refilter(); refreshTimebar();
      if (end) { stopPlay(true); return; }
      S.play.raf = requestAnimationFrame(step);
    };
    S.play.raf = requestAnimationFrame(step);
  }
  function stopPlay(commit) {
    if (!S.play) return;
    cancelAnimationFrame(S.play.raf);
    S.play = null;
    if (commit) commitLocal(); else { S.localWin = null; refreshTimebar(); }
  }
  // v14: the whole sweep (oldest end to today) takes SWEEP_MS at 1x
  function sweepMs(speed) { const sp = Number(speed); return SWEEP_MS / (sp > 0 ? sp : 1); }

  // v14: the time steps. bins() = [{ from, to }] in BP, oldest first (from null = any time before, to null = today)
  function bins() {
    return STEP_BINS.map(function (b, i) { return { from: i === 0 ? null : b[0], to: i === STEP_BINS.length - 1 ? null : b[1] }; });
  }
  // the step after (n > 0) or before (n < 0) a window: steps are compared by the window's oldest end
  function stepFrom(win, n) {
    const B = bins();
    const key = function (bp) { return bp === null ? Infinity : bp; };
    let i;
    if (win.from === null && win.to === null) i = n > 0 ? 0 : B.length - 1; // no time filter: the first step is the first / last one
    else {
      const f = key(win.from);
      if (n > 0) { i = B.findIndex(function (b) { return key(b.from) < f; }); if (i < 0) i = B.length - 1; }
      else { i = -1; B.forEach(function (b, j) { if (key(b.from) > f) i = j; }); if (i < 0) i = 0; }
    }
    n = n > 0 ? n - 1 : n + 1; // the first step was taken above
    i = MSU.clamp(i + n, 0, B.length - 1);
    return Object.assign({ i: i }, B[i]);
  }
  // step buttons and , . keys: paused = the window becomes that step; playing = Play jumps there and keeps playing.
  // While the Journey or the Flows are playing, they step instead (they have their own time steps).
  function stepBy(n) {
    n = Math.round(n) || 0;
    if (!n) return null;
    if (MSU.track && MSU.track.playing()) return { track: MSU.track.stepBy(n) }; // v15
    if (MSU.journey && MSU.journey.state().playing) return { journey: MSU.journey.stepBy(n) };
    if (MSU.journey && MSU.journey.flows && MSU.journey.flows.state().playing) return { flows: MSU.journey.flows.stepBy(n) };
    const target = stepFrom(timeWin(), n);
    if (S.play) {
      S.play.a = target.from === null ? 0 : bp2pos(target.from);
      if (S.play.a + S.play.width > 1) S.play.a = 1 - S.play.width;
      S.localWin = winFromPos(S.play.a, S.play.a + S.play.width);
      refilter(); refreshTimebar();
    } else {
      MSU.scope.set({ fromBP: target.from, toBP: target.to });
    }
    return target;
  }

  // ---------------------------------------------------------------- building the page
  function build(sec) {
    const d3 = window.d3;
    sec.classList.add('map-page');
    S.sec = sec;
    const ns = 'http://www.w3.org/2000/svg';
    const stage = el('div', { class: 'map-stage', id: 'map-stage', tabindex: '0', role: 'application', 'aria-label': 'World map. Wheel or + and - to zoom, drag to move, 0 to reset.' });
    const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('class', 'map-base');
    const gWorld = document.createElementNS(ns, 'g');
    ['map-sphere', 'map-grat', 'map-countries'].forEach(function (c) {
      const n = document.createElementNS(ns, c === 'map-countries' ? 'g' : 'path');
      n.setAttribute('class', c);
      if (c !== 'map-countries') n.setAttribute('vector-effect', 'non-scaling-stroke');
      gWorld.appendChild(n);
    });
    svg.appendChild(gWorld);
    const canvas = el('canvas', { class: 'map-dots', 'aria-hidden': 'true' });
    const svgTop = document.createElementNS(ns, 'svg'); svgTop.setAttribute('class', 'map-labels');
    const gLabels = document.createElementNS(ns, 'g'); svgTop.appendChild(gLabels);
    const tip = el('div', { class: 'map-tip', role: 'tooltip', hidden: true });
    const record = el('div', { class: 'map-ui map-record', id: 'map-record', role: 'dialog', 'aria-label': 'Record', hidden: true });
    const zoomBox = el('div', { class: 'map-ui map-zoom' },
      el('button', { class: 'tbtn', title: 'Zoom in (+)', 'aria-label': 'Zoom in', onclick: function () { zoomBy(1.6); } }, '+'),
      el('button', { class: 'tbtn', title: 'Zoom out (-)', 'aria-label': 'Zoom out', onclick: function () { zoomBy(1 / 1.6); } }, '−'),
      el('button', { class: 'tbtn', title: 'Whole world (0)', 'aria-label': 'Whole world', onclick: zoomReset }, '0'));
    const layers = buildLayers();
    stage.appendChild(svg); stage.appendChild(canvas); stage.appendChild(svgTop);
    stage.appendChild(layers); stage.appendChild(zoomBox); stage.appendChild(record); stage.appendChild(tip);
    if (MSU.journey) stage.appendChild(MSU.journey.panel()); // v06
    if (MSU.journey && MSU.journey.flows) stage.appendChild(MSU.journey.flows.panel()); // v10
    if (MSU.events) stage.appendChild(MSU.events.box()); // v14: "What happened" (bottom-right)
    if (MSU.track) stage.appendChild(MSU.track.bar()); // v15: the Tracking bar (top)
    const wrap = el('div', { class: 'map-wrap' }, stage, buildTimebar());
    sec.appendChild(wrap);
    Object.assign(S, { stage: stage, svg: svg, gWorld: gWorld, svgTop: svgTop, gLabels: gLabels, canvas: canvas, ctx: canvas.getContext('2d'), tip: tip, record: record, layersBox: layers });
    S.t = d3.zoomIdentity;
    S.built = true;

    S.zoom = d3.zoom().scaleExtent([1, MAX_ZOOM]).clickDistance(4)
      .filter(function (ev) { return (!ev.ctrlKey || ev.type === 'wheel') && !ev.button && !inUi(ev.target); })
      .on('zoom', function (ev) { setTransform(ev.transform); hideTip(); })
      .on('end', function () { if (!S.restoring) saveView(); });
    d3.select(stage).call(S.zoom);

    let hoverRaf = 0, hx = 0, hy = 0;
    stage.addEventListener('mousemove', function (ev) {
      if (inUi(ev.target) || ev.buttons) { hideTip(); return; }
      const r = stage.getBoundingClientRect();
      hx = ev.clientX - r.left; hy = ev.clientY - r.top;
      if (hoverRaf) return;
      hoverRaf = requestAnimationFrame(function () {
        hoverRaf = 0;
        const hit = pickAt(hx, hy);
        if (hit) showTip(hit, hx, hy); else hideTip();
      });
    });
    stage.addEventListener('mouseleave', hideTip);
    // v18: right-click a sample = glow it, its branches or its region; a language dot = glow the language or its family
    stage.addEventListener('contextmenu', function (ev) {
      if (inUi(ev.target) || !MSU.glow) return;
      const r = stage.getBoundingClientRect();
      const hit = pickAt(ev.clientX - r.left, ev.clientY - r.top);
      const items = glowItemsFor(hit, ev.clientX - r.left, ev.clientY - r.top);
      if (items.length) { hideTip(); MSU.glow.menu(ev, items); }
    });
    stage.addEventListener('click', function (ev) {
      if (inUi(ev.target)) return;
      const r = stage.getBoundingClientRect();
      const sx = ev.clientX - r.left, sy = ev.clientY - r.top;
      const hit = pickAt(sx, sy);
      const special = hit && (hit.kind === 'pie' || hit.kind === 'journey' || hit.kind === 'flow' || hit.kind === 'hex' || hit.kind === 'you' || hit.kind === 'track');
      if (ev.shiftKey) { lockRegionAt(sx, sy, hit && !special ? hit : null); return; }
      if (hit && hit.kind === 'hex') { showHex(hit.hex); return; }
      if (special) { showTip(hit, sx, sy); return; }
      if (hit) showRecord(hit.kind, hit.i); else closeRecord();
    });
    document.addEventListener('keydown', function (ev) {
      if (!isActive()) return;
      if (MSU.$('#downloads') || MSU.$('#scope-pop') || MSU.$('#palette-menu')) return;
      const tag = (ev.target && ev.target.tagName) || '';
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag)) return;
      if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
      if (ev.key === '+' || ev.key === '=') { zoomBy(1.6); ev.preventDefault(); }
      else if (ev.key === '-' || ev.key === '_') { zoomBy(1 / 1.6); ev.preventDefault(); }
      else if (ev.key === '0') { zoomReset(); ev.preventDefault(); }
      else if (ev.key === 'Escape') closeRecord();
      else if (ev.key === ' ' && (ev.target === stage || ev.target === document.body)) { togglePlay(ev.shiftKey ? -1 : 1); ev.preventDefault(); }
      // v14: , and . = one time step back / forward (Shift = 5 steps; Shift turns them into < and > on many keyboards)
      else if (ev.code === 'Comma' || ev.key === ',' || ev.key === '<') { stepBy(ev.shiftKey || ev.key === '<' ? -5 : -1); ev.preventDefault(); }
      else if (ev.code === 'Period' || ev.key === '.' || ev.key === '>') { stepBy(ev.shiftKey || ev.key === '>' ? 5 : 1); ev.preventDefault(); }
    });

    if (window.ResizeObserver) new ResizeObserver(function () { if (isActive()) { layout(); drawHistogram(); } }).observe(stage);
    window.addEventListener('resize', function () { if (isActive()) { layout(); drawHistogram(); } });

    MSU.on('page', function (id) {
      if (id !== 'map') { stopPlay(true); hideTip(); return; }
      // v12: a saved view changed the map's settings while the page was hidden -> lay out again with them (zoom included)
      requestAnimationFrame(function () { const f = S.reloadPending; S.reloadPending = false; layout(f); if (f) { refilter(); refreshLayers(); } drawHistogram(); refreshTimebar(); refreshTicks(); updateLabels(); scheduleDraw(); });
    });
    MSU.on('scope', function () { if (!S.drag && !S.play) { refilter(); refreshTimebar(); updateLabels(); } });
    MSU.on('data', function () { schedulePrepare(); });
    MSU.on('palette', applyColors);
    MSU.on('theme', applyColors);
    MSU.on('setting', function (e) { if (e.key === 'hueVariations') scheduleDraw(); });
    MSU.on('flows', function () { refreshLayers(); scheduleDraw(); }); // v10
    MSU.on('mydna', function () { scheduleDraw(); }); // v11: the 'You' pins
    MSU.on('track', function () { scheduleDraw(); }); // v15
    MSU.on('glow', function () { glowSets(); scheduleDraw(); }); // v18: Glow this

    refreshLayers();
    refreshTimebar();
    refreshTicks();
  }

  // ---------------------------------------------------------------- Settings page card
  function settingsCard() {
    const card = el('div', { class: 'card', id: 'map-settings' }, el('h2', null, 'Map'));
    const sel = el('select', { id: 'map-projection', onchange: function () { map.setProjection(sel.value); } });
    PROJECTIONS.forEach(function (p) { sel.appendChild(el('option', { value: p.id }, p.name)); });
    sel.value = opts().projection;
    const units = el('select', { id: 'map-units', onchange: function () { setOpt('units', units.value); refreshTimebar(); refreshTicks(); } },
      el('option', { value: 'bp' }, 'Years BP (before 1950)'), el('option', { value: 'ad' }, 'BC / AD'));
    units.value = opts().units;
    card.appendChild(el('div', { class: 'scope-grid', style: 'grid-template-columns:140px 260px' },
      el('label', { for: 'map-projection' }, 'Projection'), sel,
      el('label', { for: 'map-units' }, 'Time slider years'), units));
    card.appendChild(el('div', { class: 'row', style: 'margin-top:10px' },
      el('button', { class: 'btn', onclick: function () { setOpt('view', null); if (S.built && S.w) restoreView(); MSU.shell.status('Map view reset'); } }, 'Reset the map view'),
      el('span', { class: 'muted', style: 'font-size:12.5px' }, 'Equal Earth keeps the true size of every area (best for comparing). Mercator stretches the far north and south.')));
    MSU.on('setting', function (e) { if (e.key === 'map') { const o = opts(); if (sel.value !== o.projection) sel.value = o.projection; if (units.value !== o.units) units.value = o.units; } });
    return card;
  }

  // ---------------------------------------------------------------- made-up samples (self test / benchmark when AADR is not downloaded)
  function synthSet(n, seed) {
    const rnd = MSU.rng(seed || 7);
    const ys = Y_TOP.concat(['Q', 'H', '', '', 'n/a (female)']), mts = ['H1', 'U5b', 'L3e', 'L2a', 'K1', 'J1c', 'T2', 'M7a', 'D4', 'B4', 'N9a', ''];
    const spots = [[50, 10], [35, 140], [8, 5], [31, 35], [45, 90], [-25, 135], [40, -100], [-10, -60], [60, 30], [20, 78]];
    const rows = [];
    for (let i = 0; i < n; i++) {
      const s = spots[i % spots.length];
      const bp = Math.round(MAX_BP * Math.pow(rnd(), 3));
      const sd = Math.round(30 + rnd() * 400);
      rows.push(['TEST' + i, 'Test group ' + (i % 37), '', '', s[0] + (rnd() - 0.5) * 16, s[1] + (rnd() - 0.5) * 24,
        bp, Math.max(0, bp - 2 * sd), bp + 2 * sd, ys[Math.floor(rnd() * ys.length)], '', mts[Math.floor(rnd() * mts.length)], 'MeeStory U self test', bp === 0]);
    }
    return { format: 'meestory-data', id: 'test', kind: 'table', columns: ['id', 'group', 'locality', 'country', 'lat', 'lon', 'bp', 'bp_lo', 'bp_hi', 'y', 'y_isogg', 'mt', 'publication', 'modern'], rows: rows, skippedCount: 0, skipped: [] };
  }

  // ---------------------------------------------------------------- public
  const map = {
    PROJECTIONS: PROJECTIONS, MAX_BP: MAX_BP, Y_TOP: Y_TOP, MT_TOP: MT_TOP,
    build: build,
    settingsCard: settingsCard,
    colors: mapColors,
    fmtYear: fmtYear,
    topY: topY, topMt: topMt,
    options: opts,
    setOption: function (k, v) { setOpt(k, v); refreshLayers(); refilter(); updateLabels(); },
    setProjection: function (id) {
      if (!PROJECTIONS.some(function (p) { return p.id === id; })) return false;
      const o = opts(); o.projection = id; o.view = null; MSU.settings.set('map', o);
      if (S.built && S.stage.clientWidth) { layout(true); drawHistogram(); }
      return true;
    },
    // other pages (trees, v04): show one row of a dataset on the map
    select: function (kind, row) {
      if (kind === 'sample' && S.samples) showRecord('sample', row);
      else if (kind === 'language' && S.langs) { const k = Array.prototype.indexOf.call(S.langs.row, row); if (k >= 0) showRecord('language', k); }
    },
    refresh: function () { prepareData(true); },
    // v19: a country's language map (Nigeria)
    AREAS: AREAS,
    areaLanguages: areaLanguages,
    showArea: showArea,
    closeArea: closeArea,
    forestSamples: forestSamples, // v21: { Mbuti: n, Biaka: n … } from the ancient DNA list (null = not downloaded)
    areaSamples: areaSamples, // v22: { ancient: { n, y, ny, mt, nmt }, modern: {…}, noDate } inside an area's box (null = not downloaded)
    areaDnaText: areaDnaText, // v22: the DNA line under a Native American area's list
    redraw: function () { scheduleDraw(); },
    // v12 (notebook + saved views): find / show a sample by its id; take the map's settings again (a saved view put them back)
    findSample: function (id) {
      if (!S.samples || !S.samples.set) return -1;
      const set = S.samples.set, j = set.columns.indexOf('id');
      if (j < 0) return -1;
      if (!S.idIndex || S.idIndex.set !== set) { const m = new Map(); set.rows.forEach(function (r, i) { if (!m.has(String(r[j]))) m.set(String(r[j]), i); }); S.idIndex = { set: set, map: m }; }
      const i = S.idIndex.map.get(String(id));
      return i === undefined ? -1 : i;
    },
    sampleInfo: function (i) { const o = rowObj('sample', i); o.date = dateText(o); return o; },
    samplesSet: function () { return S.samples ? S.samples.set : null; },
    openSample: function (id) {
      const i = map.findSample(id);
      if (i < 0) return false;
      MSU.shell.open('map');
      showRecord('sample', i);
      return true;
    },
    reload: function () {
      if (!S.built) return;
      if (S.play) stopPlay(false);
      S.localWin = null; S.hex = null;
      if (isActive()) { layout(true); refilter(); refreshLayers(); refreshTimebar(); refreshTicks(); updateLabels(); scheduleDraw(); }
      else S.reloadPending = true;
    },
    // v06: lat / lon -> screen x / y on the map (null when the map is not laid out)
    toScreen: function (lat, lon) { if (!S.proj) return null; const p = S.proj([lon, lat]); return p ? [p[0] * S.t.k + S.t.x, p[1] * S.t.k + S.t.y] : null; },
    // v14: [lat, lon] of the middle of the map view (null when not laid out or off the globe) - Add event: "Map middle"
    centre: function () {
      if (!S.proj || !S.proj.invert || !S.w) return null;
      const p = S.proj.invert([(S.w / 2 - S.t.x) / S.t.k, (S.h / 2 - S.t.y) / S.t.k]);
      return p && isFinite(p[0]) && isFinite(p[1]) ? [p[1], p[0]] : null;
    },
    isActive: isActive,
    // v04: light up the samples of one branch (tree 'y' | 'mt', branch name); highlight(null) = none
    highlight: function (tree, id) {
      S.hlWant = tree && id ? { tree: tree, id: id } : null;
      refilter();
      refreshLayers();
      return S.hlR && S.hlR.nodes ? S.nH : 0;
    },
    lit: function () { return S.hlWant ? Object.assign({}, S.hlWant) : null; },
    // v18: Glow this - what glows on the map now ([{ key, color, samples, langs }]) and the right-click items at a spot
    glowState: function () { return (S.glow || []).map(function (e) { return { key: e.key, color: e.color, samples: e.s.length, langs: e.l.length }; }); },
    glowItems: function (kind, i) { return glowItemsFor({ kind: kind, i: i }); },
    // v10: the time window in force (the slider's Play / dragging included): { from, to } in BP (null = open end)
    timeWindow: function () { const w = timeWin(); return { from: w.from, to: w.to }; },
    // v15: tracking puts the time window on its step for a while (not saved in the scope); null = the scope's window again
    setWindow: function (w) {
      if (!S.built) return false;
      if (S.play) stopPlay(false);
      S.localWin = w ? { from: w.from === undefined ? null : w.from, to: w.to === undefined ? null : w.to } : null;
      refilter(); refreshTimebar();
      return true;
    },
    // v14: time controls - speeds, Play / Reverse, steps
    SPEEDS: SPEEDS, FULL_TEXT_SPEED: FULL_TEXT_SPEED,
    sweepMs: sweepMs,
    bins: bins,
    stepFrom: stepFrom,
    stepBy: stepBy,
    play: function (dir) { if (S.play && S.play.dir === (dir < 0 ? -1 : 1)) return true; if (S.play) { S.play.dir = dir < 0 ? -1 : 1; refreshTimebar(); return true; } startPlay(dir); return true; },
    stopPlay: function (commit) { stopPlay(commit !== false); },
    playState: function () { return S.play ? { playing: true, dir: S.play.dir, a: S.play.a, width: S.play.width } : { playing: false, dir: 0 }; },
    state: function () {
      return {
        built: S.built, w: S.w, h: S.h, projection: S.projId, k: S.t ? S.t.k : 1, x: S.t ? S.t.x : 0, y: S.t ? S.t.y : 0,
        samples: S.samples ? S.samples.n : 0, samplesOnMap: S.samples ? S.samples.onMap : 0, samplesSource: S.samples ? S.samples.source : null,
        languages: S.langs ? S.langs.n : 0, families: S.families.length, visibleSamples: S.nS, visibleLanguages: S.nL,
        drawn: Object.assign({}, S.drawn), lastDrawMs: S.lastDrawMs, prepMs: S.prepMs || 0, playing: !!S.play, playDir: S.play ? S.play.dir : 0,
        recordOpen: !!(S.record && !S.record.hidden), selected: S.selected ? Object.assign({}, S.selected) : null,
        landFill: S.landFill || null, labels: S.gLabels ? S.gLabels.childNodes.length : 0,
        outlines: S.features ? S.features.length : 0, outlineKind: S.featureKind,
        lit: S.hlR && S.hlR.nodes ? S.nH : 0, litBranch: S.hlWant ? S.hlWant.tree + ':' + S.hlWant.id : '',
        branchScope: S.bsR ? S.bsR.tree + ':' + S.bsR.id + (S.bsR.nodes ? '' : ' (' + S.bsR.why + ')') : '',
        pies: S.pies.length, pieTotal: S.pies.reduce(function (s, p) { return s + p.n; }, 0),
        hex: !!opts().hex, hexes: S.hex ? S.hex.bins.size : 0, hexTotal: S.hex ? S.hex.total : 0, hexMax: S.hex ? S.hex.max : 0, litCount: S.nH,
        daughterLines: (S.daughterLines || []).map(function (d) { return d.from + '>' + d.to; }), // v17
        familyIds: S.families.map(function (f) { return f.id; }), // v17
        area: S.area || null, // v19
      };
    },
    // hooks for the self test (selftest.js)
    test: {
      ready: function () { prepareData(true); return layout(); },
      project: function (lat, lon) { const p = S.proj([lon, lat]); return [p[0] * S.t.k + S.t.x, p[1] * S.t.k + S.t.y]; },
      setView: function (k, x, y) { S.restoring = true; window.d3.select(S.stage).call(S.zoom.transform, window.d3.zoomIdentity.translate(x || 0, y || 0).scale(k || 1)); S.restoring = false; },
      drawNow: function () { if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; } draw(); return S.lastDrawMs; },
      refilter: refilter,
      pickAt: pickAt,
      showRecord: showRecord, closeRecord: closeRecord,
      lockRegionAt: lockRegionAt,
      sampleXY: function (i) { const P = S.samples; return [P.x[i] * S.t.k + S.t.x, P.y[i] * S.t.k + S.t.y]; },
      visibleSamples: function () { return S.visS ? S.visS.slice() : []; },
      setLocalWindow: function (from, to) { S.localWin = from === undefined ? null : { from: from, to: to }; refilter(); refreshTimebar(); },
      // v14: put a running Play at slider position a (0 = oldest end, 1 = today) without waiting for frames
      setPlayPos: function (a) { if (!S.play) return false; S.play.a = MSU.clamp(a, 0, 1 - S.play.width); S.localWin = winFromPos(S.play.a, S.play.a + S.play.width); refilter(); refreshTimebar(); return true; },
      bp2pos: bp2pos, pos2bp: pos2bp,
      // use made-up samples for a while (AADR not downloaded); call with 0 to go back
      useTestSamples: function (n) {
        if (n) { S.testSamples = true; S.samples = prepareSamples(synthSet(n, 7), 'test'); }
        else { S.testSamples = false; const a = MSU.data.get('aadr'); S.samples = a ? prepareSamples(a, 'aadr') : null; }
        drawHistogram(); refilter(); refreshLayers();
        return S.samples ? S.samples.n : 0;
      },
      samplesSet: function () { return S.samples ? S.samples.set : null; },
      // screen x / y of a Phase 1 language ('yoruba' ...), or null
      languageXY: function (id) {
        const L = S.langs;
        if (!L) return null;
        const k = MSU.sources.LANGUAGES.findIndex(function (l) { return l.id === id; });
        const i = L.phase1Idx.find(function (j) { return L.phase1[j] === k; });
        return i === undefined || isNaN(L.x[i]) ? null : [L.x[i] * S.t.k + S.t.x, L.y[i] * S.t.k + S.t.y];
      },
      recordText: function () { return S.record && !S.record.hidden ? S.record.textContent : ''; },
      // v04: the record panel's "open in the tree" button for one tree ('y' | 'mt'), or null
      treeButton: function (tree) { return S.record && !S.record.hidden ? S.record.querySelector('.mr-tree[data-tree="' + tree + '"]') : null; },
      pies: function () { return S.pies.map(function (p) { return { name: p.name, n: p.n, parts: p.parts.map(function (q) { return { label: q.label, n: q.n }; }) }; }); },
      litSamples: function () { const out = []; S.bH.forEach(function (b) { b.forEach(function (i) { out.push(i); }); }); return out; },
      // after a test changed settings.json "map": lay out again with those settings
      reset: function () { if (S.play) stopPlay(false); S.localWin = null; S.hex = null; layout(true); refilter(); refreshLayers(); refreshTimebar(); refreshTicks(); },
      // v10: the density hexagons as drawn: [{ x, y (screen), n }] and the hexagon under a screen point
      hexes: function () { if (!S.hex) return []; const out = []; S.hex.bins.forEach(function (b) { out.push({ x: b.cx * S.t.k + S.t.x, y: b.cy * S.t.k + S.t.y, n: b.n }); }); return out; },
      showHex: function (sx, sy) { const h = pickAt(sx, sy); return h && h.kind === 'hex' ? showHex(h.hex) : 0; },
      // v11: the 'You' pins as drawn: [{ x, y (screen, the pin head), kind, id }]
      youPins: function () { return (S.youPins || []).map(function (p) { return { x: p.x, y: p.y, kind: p.pin.kind, id: p.pin.id, region: p.pin.region }; }); },
    },
  };
  MSU.map = map;
})();
