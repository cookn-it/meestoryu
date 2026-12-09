// MeeStory U - track.js (v15): track one DNA line on the Map - a haplogroup, one ancient person, or your own line.
//
//   Track a haplogroup  MSU.track.branch('y', 'R-M269')
//     its samples light up (MSU.map.highlight), its trail through time = the v06 Journey stops + arrows (journey.js
//     compute, Relatedness 0, the Journey's Min samples / Min share) + a fading trail line through the middle of each
//     time step's stops. Play / Reverse / step walk the Journey's time steps; the Map's time window (and the
//     "What happened" box) follow each step.
//   Track one person    MSU.track.sample('I10719.AG')  (an AADR sample)
//     its Y and mt lines from its own branch back to the roots (Y-Adam / mtMRCA). Every branch on a line gets its
//     "first seen" = the oldest ancient sample with a date + a place anywhere in that branch. The timeline = every
//     step of both lines, oldest first, the person last; ◀ Back in time plays it newest first (the v14 Reverse).
//   Track my line       MSU.track.mine('y' | 'mt')  - the same, from your My DNA branch (only the branch name is used).
//
//   The line card: the branch's line from the root down, each step with its SNPs / mutations, its age (YFull formed /
//   TMRCA for Y; mtDNA: "seen from" = the oldest dated sample) and where it was first seen. Click a step = track it.
//   Settings "track": { on, what: 'branch' | 'sample' | 'mine', tree, id, card } - a saved view keeps it (views.js).
//   Honest research: a line says where its branches were found, not where this person's own family lived.
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const TAU = Math.PI * 2;
  const DEF = { on: false, what: 'branch', tree: 'y', id: '', card: true };
  const WHATS = ['branch', 'sample', 'mine'];
  const T = {
    box: null, res: null, step: -1, dir: 1, timer: 0, drawn: [], winSet: false, lit: null, litCount: 0,
    picking: false, pickKind: 'y', helpOpen: false, cardKind: 'y', sugg: [], suggActive: 0,
  };

  function opts() {
    const o = Object.assign({}, DEF, MSU.settings.get('track') || {});
    if (WHATS.indexOf(o.what) < 0) o.what = 'branch';
    if (o.tree !== 'y' && o.tree !== 'mt') o.tree = 'y';
    o.on = !!o.on && (!!o.id || o.what === 'mine');
    o.card = o.card !== false;
    return o;
  }
  function setOpts(p) { MSU.settings.set('track', Object.assign(opts(), p)); }
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  function fmtYear(bp) { return MSU.map && MSU.map.fmtYear ? MSU.map.fmtYear(bp) : fmt(bp) + ' BP'; }
  function treeName(kind) { return kind === 'y' ? 'Y-DNA' : 'mtDNA'; }
  function num(v) { return v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v); }
  function rootName(kind) { const m = MSU.trees.model(kind); return m ? m.ids[0] : (kind === 'y' ? 'Y-Adam' : 'mtMRCA'); }
  function regionName(lat, lon) {
    const id = MSU.scope.regionOf(lat, lon);
    const r = id ? MSU.scope.REGIONS.find(function (x) { return x.id === id; }) : null;
    return r ? r.name : 'outside the regions';
  }
  function stepMs() { return MSU.journey ? MSU.journey.stepMs() : 1200; }

  // ---------------------------------------------------------------- the samples as numbers (cached per dataset)
  const prepCache = new WeakMap();
  function prep(set) {
    let e = prepCache.get(set);
    if (e) return e;
    const c = function (n) { return set.columns.indexOf(n); };
    const n = set.rows.length;
    const val = function (x) { return x === null || x === undefined || x === '' ? NaN : Number(x); };
    e = { set: set, n: n, lat: new Float64Array(n), lon: new Float64Array(n), bp: new Float64Array(n),
      iId: c('id'), iGroup: c('group'), iCountry: c('country'), iLocality: c('locality'), ids: null };
    const iLat = c('lat'), iLon = c('lon'), iBp = c('bp');
    for (let i = 0; i < n; i++) {
      const r = set.rows[i];
      e.lat[i] = val(r[iLat]); e.lon[i] = val(r[iLon]); e.bp[i] = val(r[iBp]);
    }
    prepCache.set(set, e);
    return e;
  }
  function brief(P, i) {
    const r = P.set.rows[i];
    const placed = !isNaN(P.lat[i]) && !isNaN(P.lon[i]);
    return { i: i, id: String(r[P.iId]), group: r[P.iGroup] || '', country: r[P.iCountry] || '', locality: r[P.iLocality] || '',
      lat: P.lat[i], lon: P.lon[i], bp: P.bp[i], placed: placed, dated: !isNaN(P.bp[i]), region: placed ? regionName(P.lat[i], P.lon[i]) : '' };
  }
  function rowOfSample(set, id) {
    const P = prep(set);
    if (!P.ids) { P.ids = new Map(); P.lower = new Map(); set.rows.forEach(function (r, i) { const s = String(r[P.iId]); if (!P.ids.has(s)) P.ids.set(s, i); const lo = s.toLowerCase(); if (!P.lower.has(lo)) P.lower.set(lo, i); }); }
    let i = P.ids.get(String(id));
    if (i === undefined) i = P.lower.get(String(id).toLowerCase());
    return i === undefined ? -1 : i;
  }
  // sample suggestions: id or population that contains the text (ids that start with it first)
  function searchSamples(text, n) {
    n = n || 8;
    const set = MSU.data.get('aadr');
    const q = String(text || '').trim().toLowerCase();
    if (!set || !q) return [];
    const P = prep(set);
    const first = [], rest = [];
    for (let i = 0; i < P.n && first.length < n; i++) {
      const r = set.rows[i];
      const id = String(r[P.iId]).toLowerCase(), g = String(r[P.iGroup] || '').toLowerCase();
      if (id.indexOf(q) === 0) first.push(i);
      else if (rest.length < n && (id.indexOf(q) > 0 || g.indexOf(q) >= 0)) rest.push(i);
    }
    return first.concat(rest).slice(0, n).map(function (i) { return brief(P, i); });
  }

  // ---------------------------------------------------------------- a line from the root down
  // first seen of every node of a line (root first): the oldest sample with a date + a place anywhere in that branch
  function firstSeen(kind, line) {
    const out = line.map(function () { return null; });
    const set = MSU.data.get('aadr');
    const rec = set ? MSU.trees.realSamples(kind) : null;
    if (!rec || !line.length) return out;
    const m = rec.model, P = prep(set), L = line.length;
    const best = new Int32Array(L).fill(-1);
    for (let i = 0; i < P.n; i++) {
      const x = rec.node[i];
      if (x < 0) continue;
      const bp = P.bp[i];
      if (isNaN(bp) || isNaN(P.lat[i]) || isNaN(P.lon[i])) continue;
      // the deepest node of the line that holds this sample (the nodes are nested: each holds the ones below it)
      for (let k = L - 1; k >= 0; k--) {
        const v = line[k];
        if (x >= v && x < v + m.size[v]) { if (best[k] < 0 || bp > P.bp[best[k]]) best[k] = i; break; }
      }
    }
    let cur = -1;
    for (let k = L - 1; k >= 0; k--) {
      if (best[k] >= 0 && (cur < 0 || P.bp[best[k]] > P.bp[cur])) cur = best[k];
      if (cur >= 0) out[k] = brief(P, cur);
    }
    return out;
  }
  function lineOf(kind, v) {
    const m = MSU.trees.model(kind);
    if (!m || v === undefined || v < 0 || v >= m.n) return [];
    const nodes = MSU.trees.walkUp(m, v).reverse(); // root first
    const fs = firstSeen(kind, nodes);
    const rec = MSU.trees.realSamples(kind);
    return nodes.map(function (u, k) {
      return {
        kind: kind, v: u, k: k, id: m.ids[u], depth: m.depth[u],
        muts: kind === 'y' ? m.value(u, 'snps') : m.value(u, 'mutations'),
        mutCount: kind === 'y' ? num(m.value(u, 'snp_count')) : null,
        formed: kind === 'y' ? num(m.value(u, 'formed')) : null,
        tmrca: kind === 'y' ? num(m.value(u, 'tmrca')) : null,
        first: fs[k], n: rec ? MSU.trees.branchCount(rec, u) : 0,
      };
    });
  }
  // the timeline of one or two lines: every step with a first-seen date + place, oldest first (+ the person last)
  function timelineOf(lines, person) {
    const items = [];
    ['y', 'mt'].forEach(function (kind) {
      (lines[kind] || []).forEach(function (s) {
        if (s.first) items.push({ kind: kind, v: s.v, k: s.k, id: s.id, bp: s.first.bp, lat: s.first.lat, lon: s.first.lon, step: s });
      });
    });
    // oldest first; on a tie the shallower branch (nearer the root) first, Y before mt
    items.sort(function (a, b) { return b.bp - a.bp || a.step.depth - b.step.depth || (a.kind === b.kind ? 0 : a.kind === 'y' ? -1 : 1); });
    if (person && person.placed && person.dated) items.push({ kind: 'person', v: -1, id: person.id, bp: person.bp, lat: person.lat, lon: person.lon, person: person });
    items.forEach(function (it, j) { it.j = j; });
    return items;
  }

  // ---------------------------------------------------------------- what is tracked (no drawing)
  function computeBranch(kind, id) {
    const t0 = performance.now();
    const out = { what: 'branch', kind: kind, id: id, error: '', line: [], steps: [], trail: [], journey: null };
    const m = MSU.trees.model(kind);
    if (!m) { out.error = 'The ' + treeName(kind) + ' tree is not loaded' + (kind === 'y' ? ' (first-run download)' : ''); return out; }
    let v = m.byId.get(id);
    if (v === undefined) { const r = MSU.trees.resolve(kind, id); v = r ? r.v : undefined; }
    if (v === undefined) { out.error = '"' + id + '" is not in the ' + treeName(kind) + ' tree'; return out; }
    out.v = v; out.id = m.ids[v];
    out.line = lineOf(kind, v);
    const jo = MSU.journey.options();
    const J = MSU.journey.compute(kind, out.id, { rel: 0, minN: jo.minN, minShare: jo.minShare });
    out.journey = J;
    if (J.error) { out.error = J.error; out.ms = performance.now() - t0; return out; }
    out.steps = J.steps.slice();
    out.inBranch = J.inBranch; out.placed = J.placed;
    // the trail: the middle of each time step's stops (weighted by samples), oldest first
    out.trail = out.steps.map(function (b) {
      let n = 0, la = 0, sx = 0, sy = 0;
      J.stops.forEach(function (s) { if (s.b !== b) return; n += s.n; la += s.lat * s.n; const a = s.lon * Math.PI / 180; sx += Math.cos(a) * s.n; sy += Math.sin(a) * s.n; });
      return { b: b, n: n, lat: la / n, lon: Math.atan2(sy, sx) * 180 / Math.PI };
    });
    out.ms = performance.now() - t0;
    return out;
  }
  function computeSample(id) {
    const t0 = performance.now();
    const out = { what: 'sample', kind: '', id: String(id), error: '', lines: {}, timeline: [], person: null };
    const set = MSU.data.get('aadr');
    if (!set) { out.error = 'Ancient DNA samples (AADR) are not downloaded yet'; return out; }
    const i = rowOfSample(set, id);
    if (i < 0) { out.error = 'Sample "' + id + '" is not in the AADR file on this PC'; return out; }
    const P = prep(set);
    out.person = brief(P, i);
    out.id = out.person.id;
    ['y', 'mt'].forEach(function (kind) {
      if (!MSU.trees.ready(kind)) return;
      const rec = MSU.trees.realSamples(kind);
      const v = rec ? rec.node[i] : -1;
      if (v >= 0) out.lines[kind] = lineOf(kind, v);
    });
    if (!out.lines.y && !out.lines.mt) out.error = out.person.id + ' has no Y or mtDNA haplogroup that is in the trees on this PC';
    out.timeline = timelineOf(out.lines, out.person);
    out.ms = performance.now() - t0;
    return out;
  }
  function computeMine(kind) {
    const t0 = performance.now();
    const out = { what: 'mine', kind: kind, id: '', error: '', lines: {}, timeline: [], person: null };
    const u = MSU.mydna ? MSU.mydna.you(kind) : null;
    if (!u) { out.error = 'No ' + treeName(kind) + ' result in My DNA on this PC - read your file (or open your saved result) on the My DNA page first'; return out; }
    out.id = u.id; out.v = u.v;
    out.lines[kind] = lineOf(kind, u.v);
    out.timeline = timelineOf(out.lines, null);
    out.ms = performance.now() - t0;
    return out;
  }

  // ---------------------------------------------------------------- steps + the Map's time window
  function nSteps() {
    const r = T.res;
    if (!r || r.error) return 0;
    return r.what === 'branch' ? r.steps.length : r.timeline.length;
  }
  function windowFor(i) {
    const r = T.res;
    if (!r || i < 0 || !MSU.map || !MSU.map.bins) return null;
    const B = MSU.map.bins();
    let b;
    if (r.what === 'branch') b = r.steps[i];
    else { const it = r.timeline[i]; b = it ? MSU.journey.binOf(it.bp) : -1; }
    return b >= 0 && B[b] ? { from: B[b].from, to: B[b].to } : null;
  }
  function setWin(w) {
    if (!MSU.map || !MSU.map.setWindow) return;
    MSU.map.setWindow(w);
    T.winSet = !!w;
  }
  function clearWin() { if (T.winSet) setWin(null); T.winSet = false; }
  function applyStep() {
    setWin(windowFor(T.step));
    // one person: the line card shows the line of the current step (Y or mt)
    const r = T.res, it = r && !r.error && r.what !== 'branch' ? r.timeline[T.step] : null;
    if (it && it.kind !== 'person' && it.kind !== T.cardKind && r.lines[it.kind] && opts().card && T.box && !T.box.hidden) { T.cardKind = it.kind; render(); }
    renderStep();
    if (MSU.map) MSU.map.redraw();
    MSU.emit('track', state());
  }
  function stopTimer() { if (T.timer) { clearTimeout(T.timer); T.timer = 0; } }
  // dir 1 = oldest first (▶ Play), -1 = newest first (◀ Back in time - the v14 Reverse)
  function play(dir) {
    const r = T.res, n = nSteps();
    if (!n) return false;
    stopTimer();
    if (MSU.map && MSU.map.playState && MSU.map.playState().playing) MSU.map.stopPlay(false);
    if (MSU.journey) { MSU.journey.stop(); if (MSU.journey.flows) MSU.journey.flows.stop(); }
    T.dir = dir < 0 ? -1 : 1;
    T.step = T.dir > 0 ? 0 : n - 1;
    applyStep();
    const tick = function () {
      const nx = T.step + T.dir;
      if (nx < 0 || nx >= n || T.res !== r) { T.timer = 0; renderStep(); MSU.emit('track', state()); return; } // the end: stays on the last step
      T.step = nx;
      applyStep();
      T.timer = setTimeout(tick, stepMs());
    };
    T.timer = setTimeout(tick, stepMs());
    renderStep();
    return true;
  }
  function pause() { if (!T.timer) return; stopTimer(); renderStep(); MSU.emit('track', state()); }
  // one step back (n < 0) or forward; while playing, Play goes on from there
  function stepBy(n) {
    const N = nSteps();
    if (!N) return -1;
    let i = T.step < 0 ? (n > 0 ? -1 : N) : T.step;
    i = MSU.clamp(i + n, 0, N - 1);
    T.step = i;
    applyStep();
    return i;
  }
  function setStep(i) {
    stopTimer();
    const N = nSteps();
    T.step = i >= 0 && i < N ? i : -1;
    if (T.step < 0) { clearWin(); renderStep(); if (MSU.map) MSU.map.redraw(); MSU.emit('track', state()); }
    else applyStep();
  }

  // ---------------------------------------------------------------- start / stop
  function lightUp() {
    if (!MSU.map) return;
    const r = T.res;
    const want = r && !r.error && r.what === 'branch' ? { tree: r.kind, id: r.id } : null;
    const lit = MSU.map.lit();
    if (want) {
      if (!lit || lit.tree !== want.tree || lit.id !== want.id) T.litCount = MSU.map.highlight(want.tree, want.id);
      else T.litCount = MSU.map.state().lit;
      T.lit = want;
    } else if (T.lit) {
      if (lit && lit.tree === T.lit.tree && lit.id === T.lit.id) MSU.map.highlight(null);
      T.lit = null; T.litCount = 0;
    }
  }
  function recompute() {
    const o = opts();
    stopTimer();
    clearWin();
    if (!o.on) T.res = null;
    else if (o.what === 'branch') T.res = computeBranch(o.tree, o.id);
    else if (o.what === 'sample') T.res = computeSample(o.id);
    else T.res = computeMine(o.tree);
    if (T.res && T.res.what !== 'branch') {
      const kinds = Object.keys(T.res.lines || {});
      if (kinds.indexOf(T.cardKind) < 0) T.cardKind = kinds[0] || 'y';
    }
    T.step = -1;
    lightUp();
    render();
    if (MSU.map) MSU.map.redraw();
    MSU.emit('track', state());
    return T.res;
  }
  // start tracking p = { what, tree, id }; o.open !== false -> the Map page opens
  function start(p, o) {
    o = o || {};
    T.picking = false;
    T.dir = p.what === 'branch' ? 1 : -1;
    setOpts({ on: true, what: p.what, tree: p.tree === 'mt' ? 'mt' : 'y', id: String(p.id || '') });
    const r = recompute();
    if (o.open !== false && MSU.shell && MSU.shell.current !== 'map') MSU.shell.open('map');
    if (r && !r.error) MSU.shell.status('Tracking ' + titleText(r) + (r.what === 'branch' ? '' : ' - ◀ Back in time plays it from the newest step to the roots'));
    return r;
  }
  // stop tracking. keepSettings: the saved setting is not written (a saved view put back "not tracking")
  function stopTracking(keepSettings) {
    stopTimer();
    clearWin();
    if (!keepSettings && opts().on) setOpts({ on: false });
    T.res = null; T.step = -1; T.drawn = [];
    lightUp();
    render();
    if (MSU.map) MSU.map.redraw();
    MSU.emit('track', state());
  }
  // a saved view (or the start of the app) put the "track" setting back: follow it, without writing it again
  function restore() {
    const o = opts();
    if (!o.on) { if (T.res) stopTracking(true); else render(); return null; }
    T.dir = o.what === 'branch' ? 1 : -1;
    return recompute();
  }

  // ---------------------------------------------------------------- texts
  function titleText(r) {
    if (!r) return '';
    if (r.what === 'branch') return treeName(r.kind) + ' ' + r.id;
    if (r.what === 'sample') return 'one person, ' + r.id + (r.person && r.person.group ? ' (' + r.person.group + ')' : '');
    return 'my ' + treeName(r.kind) + ' line' + (r.id ? ' ' + r.id : '');
  }
  function mutsText(s) {
    if (!s.muts) return s.kind === 'y' ? 'no SNPs listed' : 'no mutations listed';
    let t = String(s.muts);
    if (t.length > 90) t = t.slice(0, 90) + ' …';
    return (s.kind === 'y' ? 'SNPs ' : 'mutations ') + t + (s.mutCount && s.mutCount > 3 ? ' (' + fmt(s.mutCount) + ' in all)' : '');
  }
  function ageText(s) {
    if (s.kind === 'y') {
      const parts = [];
      if (s.formed !== null) parts.push('formed about ' + fmt(s.formed) + ' years ago');
      if (s.tmrca !== null) parts.push('common ancestor about ' + fmt(s.tmrca) + ' years ago');
      return parts.length ? parts.join(' · ') + ' (YFull estimate)' : 'no age in YFull';
    }
    return s.first ? 'seen from ' + fmtYear(s.first.bp) + ' (its oldest dated sample - the branch itself is older)' : 'no dated sample yet - no age';
  }
  function seenText(s) {
    const f = s.first;
    if (!f) return 'not seen yet in an ancient sample with a date and a place';
    return 'first seen ' + fmtYear(f.bp) + ' · ' + f.region + (f.country ? ' (' + f.country + ')' : '') + ' · sample ' + f.id;
  }
  function itemText(it) {
    if (it.kind === 'person') return it.id + ' itself · ' + fmtYear(it.bp) + ' · ' + it.person.region;
    return (it.kind === 'y' ? 'Y ' : 'mt ') + it.id + ' · first seen ' + fmtYear(it.bp) + ' · ' + it.step.first.region;
  }
  function stepLabel() {
    const r = T.res;
    if (!r || r.error) return '';
    if (T.step < 0) return r.what === 'branch' ? 'all time steps' : 'the whole line';
    if (r.what === 'branch') return MSU.journey.binLabel(r.steps[T.step]) + ' (' + (T.step + 1) + ' of ' + r.steps.length + ')';
    const it = r.timeline[T.step];
    return (T.step + 1) + ' of ' + r.timeline.length + ': ' + (it ? itemText(it) : '');
  }

  // ---------------------------------------------------------------- "What is a haplogroup?" (Help + the ? on the bar)
  function haplogroupCard() {
    return el('div', { class: 'tk-what' },
      el('p', null, el('strong', null, 'Y-DNA'), ' is passed from a father to his sons only, so it follows your father\'s father\'s father\'s line. Only men have it.'),
      el('p', null, el('strong', null, 'mtDNA'), ' (mitochondrial DNA) is passed from a mother to all her children, so it follows your mother\'s mother\'s mother\'s line.'),
      el('p', null, el('strong', null, 'A haplogroup'), ' is one branch of the family tree of all people: everybody who carries the same small change (a mutation, or SNP) that one ancestor had. ' +
        'Its sub-branches carry that change and newer ones. Y names are a letter + one of its SNPs (R-M269); mtDNA names are letters + numbers (H1, L3e1).'),
      el('p', null, 'You have one Y line (men) and one mtDNA line. Ten generations back you have about 1,000 ancestors - these two lines follow only two of them.'),
      el('p', null, el('strong', null, 'The ages'), ': YFull estimates when a Y branch formed and when the last common ancestor of its men lived (TMRCA), from how many mutations they share. ' +
        'They are estimates - for old branches often give or take a few thousand years. For mtDNA MeeStory U shows "seen from" = its oldest ancient sample with a date; the branch itself is older.'),
      el('p', null, el('strong', null, 'First seen'), ' = where the oldest dated ancient sample of a branch was found. Ancient DNA is patchy (far more digs in Europe than in Africa or Asia), ' +
        'so the first find is not always where a branch began.'),
      el('p', { class: 'muted' }, 'Sharing a haplogroup is not the same as sharing ancestry, and it says nothing about language. A line shows where its branches were found - not where one person\'s own family lived.'));
  }

  // ---------------------------------------------------------------- the Tracking bar (top of the Map)
  function bar() {
    if (T.box) return T.box;
    T.box = el('div', { class: 'map-ui map-track', id: 'map-track', role: 'region', 'aria-label': 'Tracking one DNA line', hidden: true });
    MSU.on('page', function (id) { if (id !== 'map') pause(); });
    MSU.on('data', function () { if (opts().on) recompute(); });
    // the scope's time range was changed by hand (time slider, chip, a step key while paused): the step's window lets go
    MSU.on('scope', function () { if (T.winSet && !T.timer) { clearWin(); T.step = -1; renderStep(); if (MSU.map) MSU.map.redraw(); } });
    MSU.on('mydna', function () { if (opts().on && opts().what === 'mine') recompute(); else if (T.picking) render(); });
    MSU.on('setting', function (e) {
      if (!e) return;
      if (e.key === 'journey' && T.res && T.res.what === 'branch') { const st = T.step; recompute(); if (st >= 0 && st < nSteps()) setStep(st); } // Min samples / Min share
      else if (e.key === 'map' && T.box && !T.box.hidden && !T.timer) renderStep(); // BP / BC-AD labels
    });
    if (opts().on) setTimeout(function () { if (opts().on && !T.res) recompute(); }, 0);
    return T.box;
  }
  function render() {
    const box = bar();
    const o = opts(), r = T.res;
    box.innerHTML = '';
    box.hidden = !(o.on || T.picking);
    if (box.hidden) return;
    if (!o.on || !r) { renderPick(box); return; }
    const head = el('div', { class: 'tk-head' },
      el('span', { class: 'tk-icon', 'aria-hidden': 'true' }, '⌖'),
      el('div', { class: 'tk-title', id: 'tk-title' }, el('span', { class: 'muted' }, 'Tracking: '),
        r.what === 'branch' && !r.error ? el('i', { class: 'tr-sw', style: 'background:' + MSU.trees.color(r.kind, r.v) }) : null, titleText(r)),
      el('button', { class: 'tbtn small', id: 'tk-help', title: 'What is a haplogroup?', 'aria-label': 'What is a haplogroup?', 'aria-expanded': String(T.helpOpen), onclick: function () { T.helpOpen = !T.helpOpen; render(); } }, '?'),
      el('button', { class: 'tbtn small', id: 'tk-card-btn', title: 'Show / hide the line card', 'aria-expanded': String(o.card), onclick: function () { setOpts({ card: !opts().card }); render(); } }, o.card ? 'Line ▾' : 'Line ▸'),
      MSU.notebook && !r.error ? MSU.notebook.noteButton(linkFor(), 'tk-note-btn') : null,
      el('button', { class: 'tbtn small', id: 'tk-other', title: 'Track another line or person', onclick: function () { openPick(r.what === 'sample' ? 'sample' : r.kind); } }, 'Other…'),
      el('button', { class: 'tbtn small tk-stop', id: 'tk-stop', title: 'Stop tracking', 'aria-label': 'Stop tracking', onclick: function () { stopTracking(); } }, '✕'));
    box.appendChild(head);
    if (T.helpOpen) box.appendChild(haplogroupCard());
    if (r.error) { box.appendChild(el('p', { class: 'ce-err' }, r.error)); return; }
    const n = nSteps();
    const ctl = el('div', { class: 'tk-ctl' },
      el('button', { class: 'tbtn tk-sb', id: 'tk-back', disabled: !n, title: 'One step back (older)', 'aria-label': 'One step back', onclick: function () { stepBy(-1); } }, '⏮'),
      el('button', { class: 'btn small', id: 'tk-play', disabled: !n, title: 'Oldest step first', onclick: function () { if (T.timer && T.dir > 0) pause(); else play(1); } }, '▶ Play'),
      el('button', { class: 'btn small', id: 'tk-reverse', disabled: !n, title: r.what === 'branch' ? 'Reverse: newest step first' : 'Back in time: from the newest step to the roots', onclick: function () { if (T.timer && T.dir < 0) pause(); else play(-1); } },
        r.what === 'branch' ? '◀ Reverse' : '◀ Back in time'),
      el('button', { class: 'tbtn tk-sb', id: 'tk-fwd', disabled: !n, title: 'One step forward (newer)', 'aria-label': 'One step forward', onclick: function () { stepBy(1); } }, '⏭'),
      el('button', { class: 'tbtn small', id: 'tk-all', title: 'Show every step again (no time window)', onclick: function () { setStep(-1); } }, 'All'),
      el('span', { class: 'tk-step', id: 'tk-step', 'aria-live': 'polite' }, ''));
    box.appendChild(ctl);
    box.appendChild(el('div', { class: 'tk-info muted', id: 'tk-info' }, infoText(r)));
    if (o.card) box.appendChild(lineCard(r));
    box.appendChild(el('p', { class: 'muted tk-note' }, r.what === 'branch'
      ? 'Stops + arrows as in Journey (its Min samples / Min share knobs); the trail line joins the middle of each time step\'s stops. A guide to look closer, not a proven route.'
      : 'Each step is where the oldest dated sample of that branch was found - where the branch was seen, not where this person\'s own family lived.'));
    renderStep();
  }
  function infoText(r) {
    if (r.what === 'branch') {
      const J = r.journey;
      return fmt(r.inBranch) + ' samples in ' + r.id + ' and its ' + fmt(MSU.trees.model(r.kind).size[r.v] - 1) + ' sub-branches (' + fmt(r.placed) + ' with a date and a place) · ' +
        fmt(J.stops.length) + ' stops in ' + fmt(r.steps.length) + ' time steps · line of ' + r.line.length + ' steps from ' + rootName(r.kind) + '.';
    }
    const parts = [];
    if (r.what === 'sample' && r.person) {
      const p = r.person;
      parts.push((p.group || 'no population') + ' · ' + (p.dated ? fmtYear(p.bp) : 'no date') + ' · ' + (p.placed ? p.region + (p.country ? ' (' + p.country + ')' : '') : 'no place'));
    }
    ['y', 'mt'].forEach(function (kind) {
      const L = r.lines[kind];
      if (L) parts.push(treeName(kind) + ' ' + L[L.length - 1].id + ': ' + (L.length - 1) + ' steps to ' + rootName(kind));
      else if (r.what === 'sample') parts.push('no ' + treeName(kind) + (kind === 'y' ? ' (a woman, or not called)' : ' haplogroup'));
    });
    if (r.what === 'mine') parts.push('only the branch name is used - nothing of your kit leaves this PC');
    return parts.join(' · ') + '.';
  }
  function renderStep() {
    if (!T.box || T.box.hidden) return;
    const r = T.res;
    const lab = MSU.$('#tk-step', T.box);
    if (lab) lab.textContent = stepLabel();
    const pb = MSU.$('#tk-play', T.box), rb = MSU.$('#tk-reverse', T.box);
    const fwdOn = !!T.timer && T.dir > 0, revOn = !!T.timer && T.dir < 0;
    if (pb) { pb.textContent = fwdOn ? '❚❚ Pause' : '▶ Play'; pb.classList.toggle('on', fwdOn); }
    if (rb) { rb.textContent = revOn ? '❚❚ Pause' : (r && r.what === 'branch' ? '◀ Reverse' : '◀ Back in time'); rb.classList.toggle('on', revOn); }
    // the line card follows the step
    const cur = r && !r.error && r.what !== 'branch' && T.step >= 0 ? r.timeline[T.step] : null;
    MSU.$$('.tk-step-row', T.box).forEach(function (row) {
      const on = cur ? row.dataset.kind === cur.kind && Number(row.dataset.v) === cur.v : false;
      row.classList.toggle('on', on);
      if (on && T.timer) { try { row.scrollIntoView({ block: 'nearest' }); } catch (e) { /* not important */ } }
    });
  }
  function lineCard(r) {
    const card = el('div', { class: 'tk-card', id: 'tk-card' });
    let kind = r.kind, line = r.line;
    if (r.what !== 'branch') {
      const kinds = ['y', 'mt'].filter(function (k) { return r.lines[k]; });
      if (kinds.indexOf(T.cardKind) < 0) T.cardKind = kinds[0] || 'y';
      kind = T.cardKind; line = r.lines[kind] || [];
      if (kinds.length > 1) {
        const seg = el('div', { class: 'seg small', role: 'radiogroup', 'aria-label': 'Which line' });
        kinds.forEach(function (k) {
          seg.appendChild(el('button', { role: 'radio', 'data-kind': k, class: k === kind ? 'on' : null, 'aria-checked': String(k === kind), onclick: function () { T.cardKind = k; render(); } }, treeName(k) + ' line'));
        });
        card.appendChild(seg);
      }
    }
    if (!line.length) { card.appendChild(el('p', { class: 'muted' }, 'No line.')); return card; }
    card.appendChild(el('div', { class: 'k tk-card-head' }, treeName(kind) + ' line: ' + rootName(kind) + ' → ' + line[line.length - 1].id + ' (' + line.length + ' branches, the root first). Click one to track it.'));
    const ol = el('ol', { class: 'tk-steps' });
    line.forEach(function (s, k) {
      ol.appendChild(el('li', { class: 'tk-step-row' + (k === line.length - 1 ? ' last' : ''), 'data-kind': kind, 'data-v': String(s.v) },
        el('button', { class: 'tk-go', title: 'Track ' + s.id, onclick: function () { start({ what: 'branch', tree: kind, id: s.id }); } },
          el('i', { class: 'tr-sw', style: 'background:' + MSU.trees.color(kind, s.v) }), el('b', null, s.id), el('span', { class: 'muted' }, ' · ' + fmt(s.n) + ' sample' + (s.n === 1 ? '' : 's'))),
        el('div', { class: 'tk-meta muted' }, mutsText(s)),
        el('div', { class: 'tk-age' }, ageText(s)),
        el('div', { class: 'tk-seen muted' }, seenText(s))));
    });
    card.appendChild(ol);
    return card;
  }

  // ---------------------------------------------------------------- pick what to track (Map: Layers → Track…, Other…)
  function openPick(kind) {
    T.picking = true;
    if (kind) T.pickKind = kind === 'sample' ? 'sample' : kind === 'mt' ? 'mt' : 'y';
    render();
    const inp = MSU.$('#tk-pick-in', T.box);
    if (inp) inp.focus();
  }
  function closePick() { T.picking = false; render(); }
  function renderPick(box) {
    box.appendChild(el('div', { class: 'tk-head' }, el('span', { class: 'tk-icon', 'aria-hidden': 'true' }, '⌖'), el('div', { class: 'tk-title' }, 'Track one DNA line'),
      el('button', { class: 'tbtn small', id: 'tk-help', title: 'What is a haplogroup?', 'aria-label': 'What is a haplogroup?', 'aria-expanded': String(T.helpOpen), onclick: function () { T.helpOpen = !T.helpOpen; render(); } }, '?'),
      el('button', { class: 'tbtn small', title: 'Close', 'aria-label': 'Close', onclick: closePick }, '✕')));
    if (T.helpOpen) box.appendChild(haplogroupCard());
    const seg = el('div', { class: 'seg small', role: 'radiogroup', 'aria-label': 'What to track' });
    [['y', 'Y-DNA branch'], ['mt', 'mtDNA branch'], ['sample', 'One person']].forEach(function (c) {
      seg.appendChild(el('button', { role: 'radio', 'data-k': c[0], class: T.pickKind === c[0] ? 'on' : null, 'aria-checked': String(T.pickKind === c[0]), onclick: function () { T.pickKind = c[0]; render(); const i = MSU.$('#tk-pick-in', T.box); if (i) i.focus(); } }, c[1]));
    });
    const inp = el('input', { type: 'search', id: 'tk-pick-in', autocomplete: 'off', spellcheck: 'false', 'aria-label': T.pickKind === 'sample' ? 'Sample id or population' : 'Branch',
      placeholder: T.pickKind === 'sample' ? 'Sample id or population: I10719, Loschbour, Yoruba …' : T.pickKind === 'y' ? 'R-M269, E-M2, D1a2a, M174 …' : 'L3, H1, U5b1, D4a …' });
    const sugg = el('div', { class: 'menu tk-sugg', id: 'tk-sugg', role: 'listbox', hidden: true });
    const paint = function () {
      sugg.innerHTML = '';
      if (!T.sugg.length) { sugg.hidden = true; return; }
      T.sugg.forEach(function (it, j) {
        sugg.appendChild(el('button', { class: 'menu-item' + (j === T.suggActive ? ' on' : ''), role: 'option', 'aria-selected': String(j === T.suggActive), onmousedown: function (ev) { ev.preventDefault(); pickSugg(j); } },
          T.pickKind === 'sample' ? [el('span', null, '●'), el('span', null, it.id), el('span', { class: 'muted' }, [it.group, it.dated ? fmtYear(it.bp) : ''].filter(Boolean).join(' · '))]
            : [el('i', { class: 'tr-sw', style: 'background:' + MSU.trees.color(T.pickKind, it.v) }), el('span', null, MSU.trees.id(T.pickKind, it.v)), el('span', { class: 'muted' }, it.kind === 'name' ? '' : it.kind + ' ' + it.key)]));
      });
      sugg.hidden = false;
    };
    const pickSugg = function (j) {
      const it = T.sugg[j];
      if (!it) return;
      sugg.hidden = true;
      if (T.pickKind === 'sample') start({ what: 'sample', id: it.id });
      else start({ what: 'branch', tree: T.pickKind, id: MSU.trees.id(T.pickKind, it.v) });
    };
    const go = function () {
      const q = inp.value.trim();
      if (!q) return;
      if (!T.sugg.length) T.sugg = T.pickKind === 'sample' ? searchSamples(q, 8) : MSU.trees.search(T.pickKind, q, 8);
      if (T.pickKind === 'sample') {
        const set = MSU.data.get('aadr');
        if (set && rowOfSample(set, q) >= 0) { start({ what: 'sample', id: q }); return; }
      }
      if (T.sugg.length) pickSugg(T.suggActive);
      else MSU.shell.status('"' + q + '" was not found' + (T.pickKind === 'sample' ? ' among the AADR samples' : ' in the ' + treeName(T.pickKind) + ' tree'));
    };
    inp.addEventListener('input', function () { T.sugg = T.pickKind === 'sample' ? searchSamples(inp.value, 8) : MSU.trees.search(T.pickKind, inp.value, 8); T.suggActive = 0; paint(); });
    inp.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown') { T.suggActive = Math.min(T.sugg.length - 1, T.suggActive + 1); paint(); ev.preventDefault(); }
      else if (ev.key === 'ArrowUp') { T.suggActive = Math.max(0, T.suggActive - 1); paint(); ev.preventDefault(); }
      else if (ev.key === 'Enter') { go(); ev.preventDefault(); }
      else if (ev.key === 'Escape') { if (!sugg.hidden) sugg.hidden = true; else closePick(); ev.preventDefault(); }
    });
    inp.addEventListener('blur', function () { setTimeout(function () { sugg.hidden = true; }, 120); });
    T.sugg = []; T.suggActive = 0;
    box.appendChild(el('div', { class: 'tk-pick' }, seg));
    box.appendChild(el('div', { class: 'tk-pick tk-pick-row' }, el('div', { class: 'tk-searchbox' }, inp, sugg), el('button', { class: 'btn small primary', id: 'tk-go', onclick: go }, '⌖ Track')));
    const mine = ['y', 'mt'].filter(function (k) { return MSU.mydna && MSU.mydna.you(k); });
    if (mine.length) {
      box.appendChild(el('div', { class: 'tk-pick tk-pick-row' }, el('span', { class: 'muted' }, 'My DNA:'), mine.map(function (k) {
        return el('button', { class: 'btn small', onclick: function () { mineTrack(k); } }, '⌖ My ' + (k === 'y' ? 'Y' : 'mt') + ' line (' + MSU.mydna.you(k).id + ')');
      })));
    }
    box.appendChild(el('p', { class: 'muted tk-note' }, T.pickKind === 'sample'
      ? 'One ancient person: their Y and mtDNA lines back to the roots, played back in time on the map.'
      : 'A haplogroup: its samples light up, its trail through time (Journey stops + arrows) and its line from the root.'));
  }
  function mineTrack(kind, o) { return start({ what: 'mine', tree: kind, id: (MSU.mydna && MSU.mydna.you(kind) || {}).id || '' }, o); }

  // ---------------------------------------------------------------- drawing on the Map (screen pixels)
  function visibleItems() {
    const r = T.res;
    if (!r || r.error || r.what === 'branch') return [];
    if (T.step < 0) return r.timeline;
    return r.timeline.filter(function (it) { return T.dir < 0 ? it.j >= T.step : it.j <= T.step; });
  }
  function lineColor(kind, C) {
    const p = MSU.palettes.current().colors;
    if (kind === 'person') return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#D4A017';
    return kind === 'y' ? p[0] : p[2] || C.ring;
  }
  function drawOnMap(ctx, v) {
    T.drawn = [];
    const r = T.res;
    if (!r || r.error || !v.proj || !opts().on) return 0;
    const pos = function (lat, lon) {
      let p = null;
      try { p = v.proj([lon, lat]); } catch (e) { p = null; }
      return p ? [p[0] * v.k + v.x, p[1] * v.k + v.y] : null;
    };
    const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (r.what === 'branch') drawBranch(ctx, v, r, pos, font);
    else drawLines(ctx, v, r, pos, font);
    ctx.globalAlpha = 1; ctx.setLineDash([]);
    return T.drawn.length;
  }
  function drawBranch(ctx, v, r, pos, font) {
    const J = r.journey, JN = MSU.journey;
    const cur = T.step >= 0 ? r.steps[T.step] : -1;
    const shown = function (b) { return cur < 0 ? true : b <= cur; };
    const win = v.win || null;
    const inWin = function (b) { return !win || !JN.flows || JN.flows.binInWindow(b, win); };
    // the fading trail: the middle of each time step's stops, oldest -> newest; older parts fade
    const pts = r.trail.filter(function (t) { return shown(t.b); }).map(function (t) { return { t: t, p: pos(t.lat, t.lon) }; }).filter(function (x) { return x.p; });
    for (let j = 1; j < pts.length; j++) {
      const a = pts[j - 1].p, b = pts[j].p;
      const fade = pts.length > 1 ? j / (pts.length - 1) : 1;
      ctx.globalAlpha = 0.18 + 0.72 * fade;
      ctx.strokeStyle = v.C.halo; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      ctx.strokeStyle = JN.binColor(pts[j].t.b); ctx.lineWidth = 3.6;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    pts.forEach(function (x, j) {
      ctx.globalAlpha = 0.35 + 0.65 * (pts.length > 1 ? j / (pts.length - 1) : 1);
      ctx.beginPath(); ctx.arc(x.p[0], x.p[1], 3.4, 0, TAU); ctx.fillStyle = v.C.halo; ctx.fill();
    });
    // the Journey's arrows + stops
    J.links.forEach(function (l) {
      if (!shown(l.to.b)) return;
      const a = pos(l.from.lat, l.from.lon), b = pos(l.to.lat, l.to.lon);
      if (!a || !b) return;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      if (Math.hypot(dx, dy) < 4) return;
      const cx = (a[0] + b[0]) / 2 - dy * 0.18, cy = (a[1] + b[1]) / 2 + dx * 0.18;
      const rb = JN.radius(l.to.n) + 3, dl = Math.hypot(b[0] - cx, b[1] - cy) || 1;
      const tx = b[0] - (b[0] - cx) / dl * rb, ty = b[1] - (b[1] - cy) / dl * rb;
      const col = JN.binColor(l.to.b);
      ctx.globalAlpha = (cur < 0 || l.to.b === cur ? 0.9 : 0.45) * (inWin(l.to.b) ? 1 : 0.45);
      ctx.strokeStyle = v.C.halo; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(cx, cy, tx, ty); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(cx, cy, tx, ty); ctx.stroke();
      const ang = Math.atan2(ty - cy, tx - cx), hs = 8;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(tx, ty);
      ctx.lineTo(tx - hs * Math.cos(ang - 0.42), ty - hs * Math.sin(ang - 0.42));
      ctx.lineTo(tx - hs * Math.cos(ang + 0.42), ty - hs * Math.sin(ang + 0.42));
      ctx.closePath(); ctx.fill();
    });
    ctx.font = '600 10.5px ' + font;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    J.stops.forEach(function (s) {
      if (!shown(s.b)) return;
      const p = pos(s.lat, s.lon);
      if (!p || p[0] < -30 || p[0] > v.w + 30 || p[1] < -30 || p[1] > v.h + 30) return;
      const R = JN.radius(s.n);
      ctx.globalAlpha = (cur < 0 || s.b === cur ? 0.95 : 0.5) * (inWin(s.b) ? 1 : 0.4);
      ctx.beginPath(); ctx.arc(p[0], p[1], R, 0, TAU);
      ctx.fillStyle = JN.binColor(s.b); ctx.fill();
      ctx.lineWidth = s.b === cur ? 2.6 : 1.4; ctx.strokeStyle = s.b === cur ? v.C.ring : v.C.halo; ctx.stroke();
      if (R >= 9) { ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.fillText(fmt(s.n), p[0], p[1] + 0.5); }
      T.drawn.push({ x: p[0], y: p[1], r: R, hit: { type: 'stop', s: s } });
    });
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
  }
  function drawLines(ctx, v, r, pos, font) {
    const vis = visibleItems();
    const cur = T.step >= 0 ? r.timeline[T.step] : null;
    const N = r.timeline.length;
    const fadeOf = function (it) { return !cur ? 0.9 : Math.max(0.2, 1 - Math.abs(it.j - cur.j) / Math.max(6, N / 3)); };
    // one dashed line per tree, oldest -> newest (the person at the young end)
    const person = vis.find(function (it) { return it.kind === 'person'; });
    ['y', 'mt'].forEach(function (kind) {
      const its = vis.filter(function (it) { return it.kind === kind; });
      if (person) its.push(person);
      const col = lineColor(kind, v.C);
      ctx.setLineDash([6, 5]);
      for (let j = 1; j < its.length; j++) {
        const a = pos(its[j - 1].lat, its[j - 1].lon), b = pos(its[j].lat, its[j].lon);
        if (!a || !b) continue;
        ctx.globalAlpha = fadeOf(its[j]) * 0.85;
        ctx.strokeStyle = v.C.halo; ctx.lineWidth = 4.5;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        ctx.strokeStyle = col; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      ctx.setLineDash([]);
    });
    // the steps (Y = circles, mt = diamonds), the current one big with a label; the person = a pin
    ctx.font = '600 11px ' + font;
    ctx.textBaseline = 'middle';
    const seen = new Map(); // same place: nudge, so stacked steps can still be told apart
    vis.forEach(function (it) {
      const p0 = pos(it.lat, it.lon);
      if (!p0) return;
      const key = Math.round(p0[0]) + ',' + Math.round(p0[1]);
      const k = seen.get(key) || 0; seen.set(key, k + 1);
      const p = [p0[0] + (k ? 7 * Math.cos(k * 1.3) : 0), p0[1] + (k ? 7 * Math.sin(k * 1.3) : 0)];
      if (p[0] < -30 || p[0] > v.w + 30 || p[1] < -30 || p[1] > v.h + 30) return;
      const isCur = cur && it === cur;
      const col = lineColor(it.kind, v.C);
      const R = it.kind === 'person' ? 7 : isCur ? 8 : (it.v === 0 ? 6 : 4.5);
      ctx.globalAlpha = it.kind === 'person' ? 1 : fadeOf(it);
      ctx.beginPath();
      if (it.kind === 'mt') { ctx.moveTo(p[0], p[1] - R * 1.2); ctx.lineTo(p[0] + R * 1.2, p[1]); ctx.lineTo(p[0], p[1] + R * 1.2); ctx.lineTo(p[0] - R * 1.2, p[1]); ctx.closePath(); }
      else ctx.arc(p[0], p[1], R, 0, TAU);
      ctx.fillStyle = col; ctx.fill();
      ctx.lineWidth = isCur || it.kind === 'person' ? 2.4 : 1.2; ctx.strokeStyle = isCur ? v.C.ring : v.C.halo; ctx.stroke();
      if (it.kind === 'person') { ctx.beginPath(); ctx.arc(p[0], p[1], 2.6, 0, TAU); ctx.fillStyle = v.C.halo; ctx.fill(); }
      if (isCur || it.kind === 'person' || it.v === 0) {
        const txt = it.kind === 'person' ? it.id : (it.kind === 'y' ? 'Y ' : 'mt ') + it.id + (isCur ? ' · ' + fmtYear(it.bp) : '');
        ctx.globalAlpha = 1; ctx.textAlign = 'start';
        ctx.lineWidth = 3; ctx.strokeStyle = v.C.halo; ctx.strokeText(txt, p[0] + R + 5, p[1]);
        ctx.fillStyle = v.C.label; ctx.fillText(txt, p[0] + R + 5, p[1]);
      }
      T.drawn.push({ x: p[0], y: p[1], r: Math.max(R, 6), hit: { type: 'item', it: it } });
    });
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
  }
  function pickAt(sx, sy) {
    for (let i = T.drawn.length - 1; i >= 0; i--) { const d = T.drawn[i]; if (Math.hypot(d.x - sx, d.y - sy) <= d.r + 3) return d.hit; }
    return null;
  }
  function tipText(h) {
    const r = T.res;
    if (!h || !r) return [];
    if (h.type === 'stop') {
      const s = h.s;
      return [el('strong', null, (MSU.journey.regName ? MSU.journey.regName(s.r) : '') + ' · ' + MSU.journey.binLabel(s.b)),
        el('div', null, fmt(s.n) + ' sample' + (s.n === 1 ? '' : 's') + ' of ' + r.id + ' (tracking)'),
        el('div', { class: 'muted' }, Math.round(100 * s.share) + '% of the ' + fmt(s.total) + ' samples there and then with a ' + treeName(r.kind) + ' haplogroup · oldest ' + fmtYear(s.oldest)),
        el('div', { class: 'muted', style: 'font-size:11px;margin-top:3px' }, 'Stops and arrows are a guide to look closer, not a proven route.')];
    }
    const it = h.it;
    if (it.kind === 'person') {
      const p = it.person;
      return [el('strong', null, p.id + (p.group ? ' · ' + p.group : '')), el('div', null, fmtYear(p.bp) + ' · ' + p.region + (p.country ? ' (' + p.country + ')' : '')),
        el('div', { class: 'muted' }, 'The person being tracked. ◀ Back in time walks from here to the roots.')];
    }
    const s = it.step;
    return [el('strong', null, treeName(it.kind) + ' ' + it.id + (it.v === 0 ? ' (the root)' : '')),
      el('div', null, seenText(s) + (s.first.group ? ' (' + s.first.group + ')' : '')),
      el('div', { class: 'muted' }, ageText(s)),
      el('div', { class: 'muted', style: 'font-size:11px;margin-top:3px' }, 'Where this branch was first seen - not where one person\'s own family lived.')];
  }

  // ---------------------------------------------------------------- links (Notebook) + buttons for other pages
  function linkFor() {
    const o = opts(), r = T.res;
    if (!o.on) return null;
    const what = o.what, id = r && r.id ? r.id : o.id;
    return { type: 'track', what: what, tree: what === 'sample' ? '' : o.tree, id: id, label: 'Track ' + (r ? titleText(r) : id) };
  }
  function openLink(l) {
    if (!l) return false;
    let r = null;
    if (l.what === 'sample') r = start({ what: 'sample', id: l.id });
    else if (l.what === 'mine') r = mineTrack(l.tree === 'mt' ? 'mt' : 'y');
    else r = start({ what: 'branch', tree: l.tree, id: l.id });
    return !!r && !r.error;
  }
  // a small ⌖ button: what = { what: 'branch', tree, id } | { what: 'sample', id } | { what: 'mine', tree }
  function button(what, label, cls, id) {
    const title = what.what === 'sample' ? 'Track this person back in time on the Map' : what.what === 'mine' ? 'Track your own line back in time on the Map' : 'Track this haplogroup on the Map';
    return el('button', { class: (cls || 'btn small') + ' tk-btn', id: id || null, title: title, 'aria-label': !label || label.length <= 2 ? title : null,
      onclick: function (ev) { ev.stopPropagation(); if (what.what === 'mine') mineTrack(what.tree); else start(what); } }, label === undefined ? '⌖ Track' : label);
  }

  function state() {
    const o = opts(), r = T.res;
    return {
      on: o.on, what: o.what, tree: o.tree, id: r ? r.id : o.id, error: r ? r.error : '', tracking: !!(r && !r.error),
      playing: !!T.timer, dir: T.dir, step: T.step, steps: nSteps(), drawn: T.drawn.length,
      stops: r && r.journey && !r.journey.error ? r.journey.stops.length : 0,
      lines: r && r.lines ? Object.keys(r.lines) : r && r.what === 'branch' && !r.error ? [r.kind] : [],
      lit: T.litCount, litBranch: T.lit ? T.lit.tree + ':' + T.lit.id : '', open: !!(T.box && !T.box.hidden), picking: T.picking,
      window: T.winSet && MSU.map ? MSU.map.timeWindow() : null, ms: r ? r.ms || 0 : 0,
    };
  }

  MSU.track = {
    branch: function (tree, id, o) { return start({ what: 'branch', tree: tree, id: id }, o); },
    sample: function (id, o) { return start({ what: 'sample', id: id }, o); },
    mine: mineTrack,
    stop: function () { stopTracking(); },
    stopTracking: stopTracking,
    restore: restore,
    play: play, pause: pause, stepBy: stepBy, setStep: setStep,
    openPick: openPick, closePick: closePick,
    bar: bar, render: render,
    result: function () { return T.res; },
    state: state,
    active: function () { return opts().on && !!T.res && !T.res.error; },
    playing: function () { return !!T.timer; },
    // the timeline newest first (◀ Back in time order): the person, then older and older branches, the roots last
    reverseOrder: function () { const r = T.res; return r && r.timeline ? r.timeline.slice().reverse() : []; },
    lineOf: lineOf, firstSeen: firstSeen, searchSamples: searchSamples, windowFor: windowFor,
    // a sample by its id (exact, then any case) -> { id, group, country, lat, lon, bp, region ... } or null
    findSample: function (id) { const set = MSU.data.get('aadr'); if (!set) return null; const i = rowOfSample(set, id); return i < 0 ? null : brief(prep(set), i); },
    drawOnMap: drawOnMap, pickAt: pickAt, tipText: tipText,
    haplogroupCard: haplogroupCard,
    linkFor: linkFor, openLink: openLink, button: button,
    drawnAt: function (i) { const d = T.drawn[i || 0]; return d ? { x: d.x, y: d.y, type: d.hit.type } : null; },
  };
})();
