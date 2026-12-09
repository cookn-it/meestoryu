// MeeStory U - trees.js: the haplogroup trees as one fast model (MeeStory U v04). No drawing here (treeview.js draws).
//
//   MSU.trees.model('y' | 'mt')  -> the tree, numbered in PRE-ORDER: node 0 = the root, and the branch of node v
//                                   is exactly the nodes v .. v + size[v] - 1. So "is sample s in branch v" is one compare.
//   MSU.trees.sampleNodes(set, 'y' | 'mt') -> Int32Array: the tree node of every sample row (-1 = none / not found).
//     Sample names are normalised to the tree: exact name, SNP name (Y), ISOGG name learned from AADR (Y),
//     then the closest parent name. Unknown names are kept and listed (stats().unknown).
//   MSU.trees.resolve(kind, text) / search(kind, text) -> for the search box (D1a2a, L3, M174, R-M269 ...)
//   MSU.trees.color(kind, v)  -> colour family = top branch, shade = depth (hue variations), like the map.
//   Prolog: library(msu_trees) with hg_parent/3 + hg_known/2 (looked up in the model - no 70,000 facts to load),
//           and the auto-made rules parent/2, descends_from/2, depth/2, haplogroup/1 (prologText()).
(function () {
  'use strict';
  const MSU = window.MSU;
  const DATASET = { y: 'y_tree', mt: 'mt_tree' };
  const NAME = { y: 'Y-DNA', mt: 'mtDNA' };
  // how a sample name was matched
  const HOW = { NONE: 0, EXACT: 1, SNP: 2, ISOGG: 3, CLOSEST: 4, UNKNOWN: 5 };
  const HOW_TEXT = ['no value', 'same name', 'SNP name', 'ISOGG name', 'closest parent name', 'not in the tree'];

  const cache = { y: null, mt: null };        // models
  const sampleCache = new WeakMap();          // dataset object -> { y: {...}, mt: {...} }

  function noValue(v) { return !v || /^(n\/?a\b|na$|\.\.|unknown|none|-+$|\?)/i.test(String(v).trim()); }
  function topLists() {
    return { y: (MSU.map && MSU.map.Y_TOP) || ['R', 'I', 'J', 'E', 'G', 'N', 'O', 'C', 'D'],
      mt: (MSU.map && MSU.map.MT_TOP) || ['L', 'H', 'U', 'K', 'J', 'T', 'M', 'D', 'B'] };
  }
  // top branch key of a node name (same rules as the map's legend)
  function topKeyY(id) {
    const m = /^([A-T])(?:$|[0-9a-z*]|-)/.exec(id);
    return m ? m[1] : '';
  }
  function topKeyMt(id) {
    if (/^HV/.test(id)) return 'HV';
    if (/^JT/.test(id)) return 'JT';
    if (/^L\d/.test(id)) return 'L';
    const m = /^([A-Z])/.exec(id);
    return m ? m[1] : '';
  }

  // ---------------------------------------------------------------- building a model
  function build(kind) {
    const set = MSU.data && MSU.data.get(DATASET[kind]);
    if (!set) return null;
    const t0 = performance.now();
    const col = function (n) { return set.columns.indexOf(n); };
    const iId = col('id'), iPar = col('parent');
    const rows = set.rows, n = rows.length;
    const rowOfId = new Map();
    for (let k = 0; k < n; k++) if (!rowOfId.has(rows[k][iId])) rowOfId.set(rows[k][iId], k);
    // children as linked lists, in file order
    const first = new Int32Array(n).fill(-1), last = new Int32Array(n).fill(-1), next = new Int32Array(n).fill(-1);
    let rootRow = -1, orphans = 0;
    for (let k = 0; k < n; k++) {
      const p = rows[k][iPar];
      if (p === '' || p === null || p === undefined) { if (rootRow < 0) rootRow = k; continue; }
      const pk = rowOfId.get(p);
      if (pk === undefined || pk === k) { orphans++; continue; }
      if (first[pk] < 0) first[pk] = k; else next[last[pk]] = k;
      last[pk] = k;
    }
    if (rootRow < 0) return null;
    // pre-order walk
    const order = new Int32Array(n);
    let cnt = 0;
    const stack = [rootRow];
    const kids = [];
    while (stack.length) {
      const k = stack.pop();
      order[cnt++] = k;
      kids.length = 0;
      for (let c = first[k]; c >= 0; c = next[c]) kids.push(c);
      for (let j = kids.length - 1; j >= 0; j--) stack.push(kids[j]);
    }
    const N = cnt; // nodes reachable from the root
    const newOf = new Int32Array(n).fill(-1);
    for (let v = 0; v < N; v++) newOf[order[v]] = v;
    const ids = new Array(N), parent = new Int32Array(N), depth = new Uint16Array(N), size = new Int32Array(N).fill(1);
    const star = new Uint8Array(N), kidsNS = new Int32Array(N), rowOf = new Int32Array(N);
    const byId = new Map(), byLower = new Map();
    let maxDepth = 0;
    for (let v = 0; v < N; v++) {
      const k = order[v];
      const id = String(rows[k][iId]);
      ids[v] = id; rowOf[v] = k;
      const pr = rows[k][iPar];
      parent[v] = v === 0 ? -1 : newOf[rowOfId.get(pr)];
      depth[v] = v === 0 ? 0 : depth[parent[v]] + 1;
      if (depth[v] > maxDepth) maxDepth = depth[v];
      star[v] = id.slice(-1) === '*' ? 1 : 0;
      if (!byId.has(id)) byId.set(id, v);
      const lo = id.toLowerCase();
      if (!byLower.has(lo)) byLower.set(lo, v);
    }
    for (let v = N - 1; v > 0; v--) { size[parent[v]] += size[v]; if (!star[v]) kidsNS[parent[v]]++; }
    // top branch (colour family) + the depth where it starts
    const keys = topLists()[kind];
    const keyOf = kind === 'y' ? topKeyY : topKeyMt;
    const top = new Int8Array(N), topDepth = new Uint16Array(N);
    for (let v = 0; v < N; v++) {
      const key = keyOf(ids[v]);
      const s = keys.indexOf(key);
      top[v] = s < 0 ? -1 : s;
      topDepth[v] = v > 0 && top[parent[v]] === top[v] ? topDepth[parent[v]] : depth[v];
    }
    // SNP names (Y): the part after "X-" in the id, and the first SNP names of each branch
    const snp = new Map();
    if (kind === 'y') {
      const iSnps = col('snps');
      for (let v = 0; v < N; v++) {
        const m = /^[A-Z][A-Za-z0-9]*-(.+)$/.exec(ids[v]);
        if (m) { const s = m[1].replace(/\*$/, '').toUpperCase(); if (!snp.has(s)) snp.set(s, v); }
      }
      if (iSnps >= 0) {
        for (let v = 0; v < N; v++) {
          const t = rows[rowOf[v]][iSnps];
          if (!t) continue;
          String(t).split(',').forEach(function (s) {
            s = s.trim().toUpperCase();
            if (s && s !== '...' && !snp.has(s)) snp.set(s, v);
          });
        }
      }
    }
    const model = {
      kind: kind, name: NAME[kind], set: set, n: N, rows: n, orphans: orphans, unreached: n - N - 0,
      ids: ids, parent: parent, depth: depth, size: size, star: star, kidsNS: kidsNS, rowOf: rowOf,
      byId: byId, byLower: byLower, snp: snp, top: top, topDepth: topDepth, keys: keys, maxDepth: maxDepth,
      alias: new Map(),     // lower-case ISOGG name -> node (learned from the samples, Y only)
      aliasName: new Map(), // lower-case -> as written
      aliasOf: new Map(),   // node -> [ISOGG names]
      aliasFrom: '',
      stamp: Date.now() + Math.random(),
      buildMs: 0,
      col: function (name) { return set.columns.indexOf(name); },
      value: function (v, name) { const c = set.columns.indexOf(name); return c < 0 ? null : rows[rowOf[v]][c]; },
    };
    model.buildMs = performance.now() - t0;
    return model;
  }

  function model(kind) {
    if (kind !== 'y' && kind !== 'mt') return null;
    const set = MSU.data && MSU.data.get(DATASET[kind]);
    if (!set) { cache[kind] = null; return null; }
    if (!cache[kind] || cache[kind].set !== set) cache[kind] = build(kind);
    return cache[kind];
  }

  // ---------------------------------------------------------------- walking
  function children(m, v, withStars) {
    const out = [];
    const end = v + m.size[v];
    for (let c = v + 1; c < end; c += m.size[c]) if (withStars || !m.star[c]) out.push(c);
    return out;
  }
  // [v, parent, grandparent, ..., root] - the plain JS walk (the self test compares Prolog with it)
  function walkUp(m, v) {
    const out = [];
    for (let x = v; x >= 0; x = m.parent[x]) out.push(x);
    return out;
  }
  function inBranch(m, branch, v) { return v >= branch && v < branch + m.size[branch]; }
  function lca(m, a, b) {
    while (a !== b) {
      if (m.depth[a] > m.depth[b]) a = m.parent[a];
      else if (m.depth[b] > m.depth[a]) b = m.parent[b];
      else { a = m.parent[a]; b = m.parent[b]; }
      if (a < 0 || b < 0) return 0;
    }
    return a;
  }

  // ---------------------------------------------------------------- names -> nodes
  function cleanName(s) {
    s = String(s || '').replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ').trim();
    s = s.split(/[\s,;/]+/)[0] || '';
    return s.replace(/[~?*]+/g, '').replace(/-+$/, '').trim();
  }
  function looksIsogg(s) { return /^[A-T][0-9a-z~]*$/.test(s); }
  function exactY(m, t) {
    let v = m.byId.get(t);
    if (v !== undefined) return [v, HOW.EXACT];
    v = m.byLower.get(t.toLowerCase());
    if (v !== undefined) return [v, HOW.EXACT];
    return null;
  }
  function snpY(m, t) {
    const dash = t.lastIndexOf('-');
    if (dash > 0) {
      const snp = t.slice(dash + 1), pre = t.slice(0, dash);
      let v = m.byId.get(pre.charAt(0).toUpperCase() + '-' + snp);
      if (v !== undefined) return [v, HOW.SNP];
      v = m.snp.get(snp.toUpperCase());
      if (v !== undefined) return [v, HOW.SNP];
      return null;
    }
    const v = m.snp.get(t.toUpperCase());
    return v === undefined ? null : [v, HOW.SNP];
  }
  // an ISOGG-style name (R1b1a2): learned alias, a YFull name, or the closest shorter one
  function isoggY(m, name, allowTrim) {
    if (!name) return null;
    const lo = name.toLowerCase();
    let v = m.alias.get(lo);
    if (v !== undefined) return [v, HOW.ISOGG];
    v = m.byId.get(name);
    if (v !== undefined && name.indexOf('-') < 0) return [v, HOW.EXACT];
    if (!allowTrim) return null;
    for (let len = name.length - 1; len >= 1; len--) {
      const c = name.slice(0, len);
      v = m.alias.get(c.toLowerCase());
      if (v === undefined) { const w = m.byId.get(c); if (w !== undefined && c.indexOf('-') < 0) v = w; }
      if (v !== undefined) return [v, HOW.CLOSEST];
    }
    return null;
  }
  function exactMt(m, t) {
    let v = m.byId.get(t);
    if (v !== undefined) return [v, HOW.EXACT];
    v = m.byLower.get(t.toLowerCase());
    if (v !== undefined) return [v, HOW.EXACT];
    return null;
  }
  function closestMt(m, t) {
    const base = t.replace(/[+@!].*$/, '');
    if (base !== t) { const r = exactMt(m, base); if (r) return [r[0], HOW.CLOSEST]; }
    for (let len = base.length - 1; len >= 1; len--) {
      const r = exactMt(m, base.slice(0, len));
      if (r) return [r[0], HOW.CLOSEST];
    }
    return null;
  }

  // ---------------------------------------------------------------- samples -> nodes
  function emptyStats(kind) {
    return { kind: kind, samples: 0, withValue: 0, exact: 0, snp: 0, isogg: 0, closest: 0, unknown: 0, unknownNames: new Map(), ms: 0 };
  }
  function mapSamplesY(m, set) {
    const t0 = performance.now();
    const c = function (n) { return set.columns.indexOf(n); };
    const iY = c('y'), iYi = c('y_isogg');
    const N = set.rows.length;
    const node = new Int32Array(N).fill(-1), how = new Uint8Array(N);
    const st = emptyStats('y');
    st.samples = N;
    const pending = [];
    const learn = set.id !== 'test' && !m.aliasFrom;
    const votes = learn ? new Map() : null; // isogg -> Map(node -> count)
    const vote = function (name, v) {
      if (!votes || !name || !looksIsogg(name)) return;
      const lo = name.toLowerCase();
      let mm = votes.get(lo);
      if (!mm) { mm = new Map(); votes.set(lo, mm); m.aliasName.set(lo, name); }
      mm.set(v, (mm.get(v) || 0) + 1);
    };
    for (let i = 0; i < N; i++) {
      const r = set.rows[i];
      const rawT = iY >= 0 ? r[iY] : '', rawI = iYi >= 0 ? r[iYi] : '';
      const hasT = !noValue(rawT), hasI = !noValue(rawI);
      if (!hasT && !hasI) continue;
      st.withValue++;
      const t = hasT ? cleanName(rawT) : '', iso = hasI ? cleanName(rawI) : '';
      let res = t ? (exactY(m, t) || snpY(m, t)) : null;
      if (res) {
        node[i] = res[0]; how[i] = res[1];
        vote(iso, res[0]);
        const dash = t.lastIndexOf('-');
        if (dash > 0 && looksIsogg(t.slice(0, dash)) && t.slice(0, dash).length > 1) vote(t.slice(0, dash), res[0]);
      } else pending.push(i);
    }
    if (votes) {
      votes.forEach(function (mm, lo) {
        let best = -1, bestN = 0;
        mm.forEach(function (cnt, v) { if (cnt > bestN || (cnt === bestN && v < best)) { best = v; bestN = cnt; } });
        if (best >= 0 && !m.alias.has(lo)) {
          m.alias.set(lo, best);
          const list = m.aliasOf.get(best) || [];
          list.push(m.aliasName.get(lo));
          m.aliasOf.set(best, list);
        }
      });
      m.aliasFrom = set.id || 'samples';
    }
    // second pass: ISOGG names, then the closest parent name
    for (const i of pending) {
      const r = set.rows[i];
      const rawT = iY >= 0 ? r[iY] : '', rawI = iYi >= 0 ? r[iYi] : '';
      const t = noValue(rawT) ? '' : cleanName(rawT), iso = noValue(rawI) ? '' : cleanName(rawI);
      const dash = t.lastIndexOf('-');
      const pre = dash > 0 ? t.slice(0, dash) : t;
      let res = isoggY(m, iso, false) || (looksIsogg(pre) ? isoggY(m, pre, false) : null) ||
        isoggY(m, iso, true) || (looksIsogg(pre) ? isoggY(m, pre, true) : null);
      if (res) { node[i] = res[0]; how[i] = res[1]; }
      else {
        how[i] = HOW.UNKNOWN;
        const name = t || iso || String(rawT || rawI);
        st.unknownNames.set(name, (st.unknownNames.get(name) || 0) + 1);
      }
    }
    for (let i = 0; i < N; i++) {
      if (how[i] === HOW.EXACT) st.exact++; else if (how[i] === HOW.SNP) st.snp++; else if (how[i] === HOW.ISOGG) st.isogg++;
      else if (how[i] === HOW.CLOSEST) st.closest++; else if (how[i] === HOW.UNKNOWN) st.unknown++;
    }
    st.ms = performance.now() - t0;
    return { node: node, how: how, stats: st };
  }
  function mapSamplesMt(m, set) {
    const t0 = performance.now();
    const iMt = set.columns.indexOf('mt');
    const N = set.rows.length;
    const node = new Int32Array(N).fill(-1), how = new Uint8Array(N);
    const st = emptyStats('mt');
    st.samples = N;
    const memo = new Map();
    for (let i = 0; i < N; i++) {
      const raw = iMt >= 0 ? set.rows[i][iMt] : '';
      if (noValue(raw)) continue;
      st.withValue++;
      const t = cleanName(raw);
      let res = memo.get(t);
      if (res === undefined) { res = t ? (exactMt(m, t) || closestMt(m, t)) : null; memo.set(t, res); }
      if (res) { node[i] = res[0]; how[i] = res[1]; if (res[1] === HOW.EXACT) st.exact++; else st.closest++; }
      else {
        how[i] = HOW.UNKNOWN; st.unknown++;
        const name = t || String(raw);
        st.unknownNames.set(name, (st.unknownNames.get(name) || 0) + 1);
      }
    }
    st.ms = performance.now() - t0;
    return { node: node, how: how, stats: st };
  }
  // { node, how, stats, direct (samples per node), cum (prefix sums: branch total = cum[v + size] - cum[v]) } or null
  function samplesFor(set, kind) {
    const m = model(kind);
    if (!m || !set) return null;
    let entry = sampleCache.get(set);
    if (!entry) { entry = {}; sampleCache.set(set, entry); }
    const e = entry[kind];
    if (e && e.stamp === m.stamp) return e;
    const res = kind === 'y' ? mapSamplesY(m, set) : mapSamplesMt(m, set);
    const direct = new Int32Array(m.n);
    for (let i = 0; i < res.node.length; i++) if (res.node[i] >= 0) direct[res.node[i]]++;
    const cum = new Int32Array(m.n + 1);
    for (let v = 0; v < m.n; v++) cum[v + 1] = cum[v] + direct[v];
    res.direct = direct; res.cum = cum; res.stamp = m.stamp; res.model = m;
    entry[kind] = res;
    return res;
  }
  // the AADR set (the real samples) - learned ISOGG names come from here
  function realSamples(kind) {
    const set = MSU.data && MSU.data.get('aadr');
    return set ? samplesFor(set, kind) : null;
  }

  // ---------------------------------------------------------------- what the user types -> a node
  // { v, how, text } or null. how: 'name' | 'isogg' | 'snp' | 'isogg-closest' | 'closest'
  function resolve(kind, text) {
    const m = model(kind);
    if (!m) return null;
    const t = cleanName(text);
    if (!t) return null;
    if (kind === 'y') {
      realSamples('y'); // learn the ISOGG names first
      let r = exactY(m, t);
      if (r) return { v: r[0], how: 'name', text: t };
      const lo = t.toLowerCase();
      if (m.alias.has(lo)) return { v: m.alias.get(lo), how: 'isogg', text: t };
      r = snpY(m, t);
      if (r) return { v: r[0], how: 'snp', text: t };
      // ISOGG names that start with it (D1a2a -> D1a2a1, D1a2a2 ...): their common branch
      if (looksIsogg(t)) {
        let acc = -1;
        m.alias.forEach(function (v, key) { if (key.indexOf(lo) === 0) acc = acc < 0 ? v : lca(m, acc, v); });
        if (acc >= 0) return { v: acc, how: 'isogg-closest', text: t };
        r = isoggY(m, t, true);
        if (r) return { v: r[0], how: 'closest', text: t };
      }
      return null;
    }
    const r = exactMt(m, t) || closestMt(m, t);
    return r ? { v: r[0], how: r[1] === HOW.EXACT ? 'name' : 'closest', text: t } : null;
  }

  // search box: up to max suggestions [{ v, key, kind: 'name' | 'isogg' | 'snp' | ... }]
  function searchKeys(m) {
    if (m.keys2 && m.keys2.aliasCount === m.alias.size) return m.keys2;
    const keys = [], vs = [], kinds = [];
    for (let v = 0; v < m.n; v++) if (!m.star[v]) { keys.push(m.ids[v].toLowerCase()); vs.push(v); kinds.push('name'); }
    m.alias.forEach(function (v, lo) { keys.push(lo); vs.push(v); kinds.push('isogg'); });
    m.snp.forEach(function (v, s) { keys.push(s.toLowerCase()); vs.push(v); kinds.push('snp'); });
    m.keys2 = { keys: keys, vs: vs, kinds: kinds, aliasCount: m.alias.size };
    return m.keys2;
  }
  function search(kind, text, max) {
    max = max || 12;
    const m = model(kind);
    if (!m) return [];
    if (kind === 'y') realSamples('y');
    const q = cleanName(text).toLowerCase();
    if (!q) return [];
    const out = [], seen = new Set();
    const push = function (v, key, how) { if (v === undefined || v < 0 || seen.has(v) || out.length >= max) return; seen.add(v); out.push({ v: v, key: key, kind: how }); };
    const r = resolve(kind, text);
    if (r) push(r.v, r.text, r.how);
    const K = searchKeys(m);
    for (let j = 0; j < K.keys.length && out.length < max; j++) if (K.keys[j].indexOf(q) === 0) push(K.vs[j], K.kinds[j] === 'isogg' ? m.aliasName.get(K.keys[j]) : K.keys[j], K.kinds[j]);
    return out;
  }

  // ---------------------------------------------------------------- colours
  // colour family = top branch (same colour as on the map); shade = how far below the top branch it sits
  const colorMemo = { key: '', map: new Map() };
  function color(kind, v) {
    const m = model(kind);
    if (!m) return '#888888';
    const pal = MSU.palettes.current().id + '|' + MSU.settings.resolvedTheme() + '|' + (MSU.settings.get('hueVariations') !== false);
    if (colorMemo.key !== pal) { colorMemo.key = pal; colorMemo.map = new Map(); }
    const rel = Math.min(6, m.depth[v] - m.topDepth[v]);
    const sib = MSU.settings.get('hueVariations') !== false ? (v % 3) : 0;
    const k = kind + ':' + m.top[v] + ':' + rel + ':' + sib;
    let c = colorMemo.map.get(k);
    if (!c) {
      const s = m.top[v];
      const C = MSU.map ? MSU.map.colors() : { other: '#8A909B' };
      const base = s < 0 ? C.other : MSU.palettes.colorFor(kind === 'y' ? 'y_top' : 'mt_top', m.keys[s]);
      c = MSU.palettes.variation(base, rel * 0.45, sib);
      colorMemo.map.set(k, c);
    }
    return c;
  }
  function baseColor(kind, v) {
    const m = model(kind);
    if (!m) return '#888888';
    const s = m.top[v];
    return s < 0 ? (MSU.map ? MSU.map.colors().other : '#8A909B') : MSU.palettes.colorFor(kind === 'y' ? 'y_top' : 'mt_top', m.keys[s]);
  }

  // ---------------------------------------------------------------- Prolog: library(msu_trees)
  let registered = false;
  function registerProlog() {
    const pl = window.pl;
    if (registered || !pl || !pl.type || !pl.type.Module) return registered;
    const T = pl.type;
    const nameOf = function (t) {
      if (T.is_atom(t)) return t.id;
      if (T.is_number && T.is_number(t)) return String(t.value);
      return null;
    };
    const bind = function (point, variable, value) {
      return new T.State(point.goal.replace(new T.Term('=', [variable, value])), point.substitution, point);
    };
    const preds = {
      // hg_parent(+Tree, ?Child, ?Parent): Tree = y | mt. Child given -> its parent; Parent given -> each child.
      'hg_parent/3': function (thread, point, atom) {
        const tr = atom.args[0], ch = atom.args[1], pa = atom.args[2];
        if (T.is_variable(tr)) { thread.throw_error(pl.error.instantiation(atom.indicator)); return; }
        const m = model(nameOf(tr));
        if (!m) return; // no such tree (or not downloaded): no answers
        if (!T.is_variable(ch)) {
          const v = m.byId.get(nameOf(ch));
          if (v === undefined || v <= 0) return;
          thread.prepend([bind(point, pa, new T.Term(m.ids[m.parent[v]], []))]);
        } else if (!T.is_variable(pa)) {
          const p = m.byId.get(nameOf(pa));
          if (p === undefined) return;
          const states = children(m, p, true).map(function (c) { return bind(point, ch, new T.Term(m.ids[c], [])); });
          if (states.length) thread.prepend(states);
        } else thread.throw_error(pl.error.instantiation(atom.indicator));
      },
      // hg_known(+Tree, +Name): the branch is in the tree
      'hg_known/2': function (thread, point, atom) {
        const tr = atom.args[0], nm = atom.args[1];
        if (T.is_variable(tr) || T.is_variable(nm)) { thread.throw_error(pl.error.instantiation(atom.indicator)); return; }
        const m = model(nameOf(tr));
        if (m && m.byId.has(nameOf(nm))) thread.success(point);
      },
    };
    new T.Module('msu_trees', preds, ['hg_parent/3', 'hg_known/2']);
    registered = true;
    return true;
  }

  // The auto-made tree rules (not in rules.pl, so E's own copy of rules.pl never needs changing).
  function prologText() {
    return [
      '% auto-made tree rules (MeeStory U ' + MSU.version.VERSION_TAG + '). Branches are y(\'R-M269\') or mt(\'H1\').',
      ':- use_module(library(msu_trees)).',
      'parent(y(C), y(P)) :- hg_parent(y, C, P).',
      'parent(mt(C), mt(P)) :- hg_parent(mt, C, P).',
      'haplogroup(y(N)) :- hg_known(y, N).',
      'haplogroup(mt(N)) :- hg_known(mt, N).',
      'descends_from(X, A) :- nonvar(X), !, parent(X, P), ( A = P ; descends_from(P, A) ).',
      'descends_from(D, A) :- nonvar(A), !, parent(C, A), ( D = C ; descends_from(D, C) ).',
      'descends_from(_, _) :- throw(error(instantiation_error, descends_from/2)).',
      'depth(X, D) :- haplogroup(X), depth_(X, 0, D).',
      'depth_(X, N, D) :- ( parent(X, P) -> N1 is N + 1, depth_(P, N1, D) ; D = N ).',
      '',
    ].join('\n');
  }
  // Prolog atom text for a branch: y('D-M174')
  function term(kind, v) {
    const m = model(kind);
    const name = m ? m.ids[v] : String(v);
    // always quoted; a ' inside is doubled (ISO), e.g. mt('L3''4')
    return kind + "('" + name.replace(/\\/g, '\\\\').replace(/'/g, "''") + "')";
  }
  function unquote(s) {
    s = String(s || '');
    if (s.length > 1 && s.charAt(0) === "'" && s.slice(-1) === "'") return s.slice(1, -1).replace(/''/g, "'").replace(/\\'/g, "'").replace(/\\\\/g, '\\');
    return s;
  }

  // ---------------------------------------------------------------- public
  MSU.trees = {
    HOW: HOW, HOW_TEXT: HOW_TEXT, NAME: NAME, DATASET: DATASET,
    model: model,
    ready: function (kind) { return !!model(kind); },
    children: children,
    walkUp: walkUp,
    inBranch: inBranch,
    lca: lca,
    node: function (kind, id) { const m = model(kind); if (!m) return -1; const v = m.byId.get(id); return v === undefined ? -1 : v; },
    id: function (kind, v) { const m = model(kind); return m && v >= 0 && v < m.n ? m.ids[v] : ''; },
    // the scope's branch -> { kind, v, lo, hi } (hi exclusive) or null
    range: function (kind, id) {
      const m = model(kind);
      if (!m) return null;
      const v = m.byId.get(id);
      return v === undefined ? null : { kind: kind, v: v, lo: v, hi: v + m.size[v] };
    },
    sampleNodes: function (set, kind) { const r = samplesFor(set, kind); return r ? r.node : null; },
    samples: samplesFor,
    realSamples: realSamples,
    stats: function (kind) { const r = realSamples(kind); return r ? r.stats : null; },
    branchCount: function (r, v) { return r ? r.cum[v + r.model.size[v]] - r.cum[v] : 0; },
    resolve: resolve,
    search: search,
    color: color,
    baseColor: baseColor,
    topKey: function (kind, v) { const m = model(kind); return m && m.top[v] >= 0 ? m.keys[m.top[v]] : ''; },
    aliases: function (kind, v) { const m = model(kind); if (kind === 'y') realSamples('y'); return (m && m.aliasOf.get(v)) || []; },
    registerProlog: registerProlog,
    prologText: prologText,
    term: term,
    unquote: unquote,
    noValue: noValue,
    cleanName: cleanName,
    // drop the built models (the benchmark measures a fresh build)
    reset: function () { cache.y = null; cache.mt = null; },
  };
})();
