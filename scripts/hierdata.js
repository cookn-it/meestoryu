// MeeStory U - hierdata.js: what the FolderSizes-style charts count (MeeStory U v08). No drawing here.
// Three new chart kinds for the chart engine (charts.js):
//   'tree' - Sunburst, Treemap, Icicle, Circle packing. A tree of pieces from one of these sources:
//            y / mt   samples on the Y-DNA / mtDNA tree (ring 1 = the map's main branches + Other), or the tree itself (Size = branches)
//            place    samples: region -> country -> population
//            words    words: family -> language -> concept group -> concept
//            claims   your claims: family -> language -> label -> confidence (a claim counts once for each of its two languages)
//            langs    world languages (Glottolog): family -> language -> dialect
//            Records that stop at a level (a sample named only "R") make a grey dotted '[not assigned]' piece, like
//            FolderSizes' [Files]. Pieces too small to see (or below "Only parts above N %", or past Top N) join an
//            'Other (n)' piece, so every ring adds up to the piece above it. Levels past Depth are drawn as thin slivers.
//   'flow' - Sankey: records flowing through 2-3 stages (e.g. region -> Y haplogroup -> mtDNA haplogroup).
//   'sets' - Venn: up to 3 sets (meanings that languages have words for, or groups of samples) and their overlaps.
(function () {
  'use strict';
  const MSU = window.MSU;
  const CD = MSU.chartdata;
  const SEP = '\u0001';
  const OTHER = '__other';
  const ISO = '__iso';
  const MAX_PIECES = 40000;
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }
  function pct(v, of) { if (!of) return '0%'; const p = v / of * 100; return (p >= 10 ? Math.round(p) : p >= 1 ? Math.round(p * 10) / 10 : Math.round(p * 100) / 100) + '%'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
  function langName(id) { return CD.langName(id); }

  // ================================================================ colours
  // ring 1 = the family colour (the same as on the map); deeper rings a little lighter; siblings a touch lighter / darker.
  // Hue variations: siblings also turn the hue a little (FolderSizes' toggle).
  function hexToHsl(hex) {
    const c = MSU.palettes.hexToRgb(hex).map(function (v) { return v / 255; });
    const mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]);
    let h = 0, s = 0;
    const l = (mx + mn) / 2;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === c[0]) h = (c[1] - c[2]) / d + (c[1] < c[2] ? 6 : 0);
      else if (mx === c[1]) h = (c[2] - c[0]) / d + 2;
      else h = (c[0] - c[1]) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  function hslToHex(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    const f = function (p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
    if (s === 0) return MSU.palettes.rgbToHex([l * 255, l * 255, l * 255]);
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return MSU.palettes.rgbToHex([f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255]);
  }
  function turn(hex, deg) { const c = hexToHsl(hex); return hslToHex(c[0] + deg, Math.min(1, c[1] * 1.04 + 0.02), c[2]); }
  const memo = { key: '', map: new Map() };
  // nd = a shaped piece { base, d (ring), sib, t }. hue = the Hue variations toggle.
  function pieceColor(nd, hue) {
    const pk = MSU.palettes.current().id + '|' + MSU.settings.resolvedTheme();
    if (memo.key !== pk) { memo.key = pk; memo.map = new Map(); }
    if (nd.t === 'other') return MSU.palettes.shade(CD.otherColor(), Math.min(0.3, 0.06 * (nd.d - 1)));
    const vary = nd.d > 1 || nd.vary;
    const k = nd.base + nd.d + '|' + (nd.sib % 6) + (hue ? 'h' : '') + (vary ? 'v' : '');
    let c = memo.map.get(k);
    if (c) return c;
    c = MSU.palettes.shade(nd.base, Math.min(0.4, 0.07 * (nd.d - 1)));
    if (vary) c = MSU.palettes.shade(c, nd.sib % 2 ? -0.07 : 0.05);
    if (hue && vary) c = turn(c, ((nd.sib % 5) - 2) * 11);
    memo.map.set(k, c);
    return c;
  }

  // ================================================================ sources
  const SOURCES = [
    { id: 'y', name: 'Samples on the Y-DNA tree', unit: 'samples', sizes: true, path: 'main branch → branch → sub-branch …' },
    { id: 'mt', name: 'Samples on the mtDNA tree', unit: 'samples', sizes: true, path: 'main branch → branch → sub-branch …' },
    { id: 'place', name: 'Samples by place', unit: 'samples', path: 'region → country → population' },
    { id: 'words', name: 'Words', unit: 'words', path: 'family → language → concept group → concept' },
    { id: 'claims', name: 'Your claims', unit: 'claim sides', path: 'family → language → label → confidence' },
    { id: 'langs', name: 'World languages (Glottolog)', unit: 'languages', path: 'family → language → dialect' },
    // v17: the line inside the family (description "branch") - Latin → Romance shows as a tree
    { id: 'langtree', name: 'Language tree (words)', unit: 'words', path: 'family → its lines (Italic › Latin → Romance › Romance …) → language → concept group' },
  ];
  function source(id) { return SOURCES.find(function (s) { return s.id === id; }) || SOURCES[0]; }

  // ---------------------------------------------------------------- a tree source (Y-DNA / mtDNA)
  // Each tree branch belongs to its main branch (the map's colours: R, I, J ... / L, H, U ...); branches with no main
  // branch of their own go to "Other". Inside a main branch the pieces follow the tree; a line of single branches is
  // folded into one piece (named after its last branch) so the rings show real splits.
  function treeProvider(kind, size, list, ctx) {
    const m = MSU.trees.model(kind);
    if (!m) return { missing: 'The ' + (kind === 'y' ? 'Y-DNA' : 'mtDNA') + ' tree is not loaded - see the Sources page.' };
    const sm = MSU.trees.samples(ctx.set, kind);
    const N = m.n;
    const branches = size === 'branches';
    const topOf = function (v) { return v === 0 ? -1 : m.top[v]; };
    // the nearest ancestor with the same main branch
    const gpar = new Int32Array(N).fill(-1);
    for (let v = 1; v < N; v++) {
      const t = topOf(v);
      let a = m.parent[v];
      while (a >= 0 && topOf(a) !== t) a = m.parent[a];
      gpar[v] = a;
    }
    const own = new Float64Array(N);
    let placed = 0, unplaced = 0;
    const node = sm ? sm.node : null;
    if (branches) own.fill(1);
    else if (node) list.forEach(function (i) { const v = node[i]; if (v >= 0) { own[v]++; placed++; } else unplaced++; });
    const W = Float64Array.from(own);
    for (let v = N - 1; v > 0; v--) if (gpar[v] >= 0) W[gpar[v]] += W[v];
    const first = new Int32Array(N).fill(-1), next = new Int32Array(N).fill(-1), last = new Int32Array(N).fill(-1);
    const roots = new Map();
    for (let v = 0; v < N; v++) {
      const p = gpar[v];
      if (p < 0) { const t = topOf(v); if (!roots.has(t)) roots.set(t, []); roots.get(t).push(v); continue; }
      if (first[p] < 0) first[p] = v; else next[last[p]] = v;
      last[p] = v;
    }
    const famGroup = kind === 'y' ? 'y_top' : 'mt_top';
    const baseOf = function (t) { return t < 0 ? CD.otherColor() : MSU.palettes.colorFor(famGroup, m.keys[t]); };
    function weightedKids(v) { const out = []; for (let c = first[v]; c >= 0; c = next[c]) if (W[c] > 0) out.push(c); return out; }
    function nodeRaw(v) {
      const chain = [v];
      let x = v;
      for (let guard = 0; guard < 500; guard++) {
        const ks = weightedKids(x);
        if (ks.length !== 1) break;
        if (!branches && own[x] > 0) break;
        x = ks[0];
        chain.push(x);
      }
      return { t: 'n', v: x, top: topOf(v), chain: chain, value: W[v], label: m.ids[x], zref: 'n:' + m.ids[v], base: baseOf(topOf(v)) };
    }
    function groupRaw(t) {
      const rs = (roots.get(t) || []).filter(function (r) { return W[r] > 0; });
      let value = 0;
      rs.forEach(function (r) { value += W[r]; });
      return { t: 'g', s: t, roots: rs, value: value, label: t < 0 ? 'Other' : m.keys[t], zref: 'g:' + t, base: baseOf(t) };
    }
    function groups() {
      const out = [];
      m.keys.forEach(function (_, s) { const g = groupRaw(s); if (g.value > 0) out.push(g); });
      const o = groupRaw(-1);
      if (o.value > 0) out.push(o);
      return out;
    }
    const all = groups();
    let total = 0;
    all.forEach(function (g) { total += g.value; });
    const name = kind === 'y' ? 'Y-DNA' : 'mtDNA';
    const P = {
      root: { t: 'root', value: total, label: branches ? name + ' tree' : 'All samples', zref: '' },
      kids: function (raw) {
        let out;
        if (raw.t === 'root') out = all.slice();
        else if (raw.t === 'g') out = raw.roots.length === 1 ? weightedKids(raw.roots[0]).map(nodeRaw) : raw.roots.map(nodeRaw);
        else out = weightedKids(raw.v).map(nodeRaw);
        return out.sort(function (a, b) { return b.value - a.value; });
      },
      find: function (zref) {
        if (zref.slice(0, 2) === 'g:') { const t = Number(zref.slice(2)); return all.find(function (g) { return g.s === t; }) || null; }
        if (zref.slice(0, 2) === 'n:') { const v = m.byId.get(zref.slice(2)); return v === undefined || W[v] <= 0 ? null : nodeRaw(v); }
        return null;
      },
      // the samples behind a piece (exact = only the ones named right here = its [not assigned] piece)
      recs: function (raw, exact) {
        if (!node) return [];
        if (raw.t === 'root') return exact ? [] : list.filter(function (i) { return node[i] >= 0; });
        if (raw.t === 'g') {
          if (exact) return raw.roots.length === 1 ? list.filter(function (i) { return node[i] === raw.roots[0]; }) : [];
          return list.filter(function (i) { return node[i] >= 0 && topOf(node[i]) === raw.s; });
        }
        if (exact) { const set = new Set(raw.chain); return list.filter(function (i) { return set.has(node[i]); }); }
        const lo = raw.chain[0], hi = lo + m.size[lo], t = raw.top;
        return list.filter(function (i) { const x = node[i]; return x >= lo && x < hi && topOf(x) === t; });
      },
      info: function (raw) {
        if (raw.t !== 'n') return [];
        const out = [];
        if (raw.chain.length > 1) out.push('a line of single branches: ' + raw.chain.map(function (v) { return m.ids[v]; }).slice(0, 6).join(' → ') + (raw.chain.length > 6 ? ' …' : ''));
        const al = MSU.trees.aliases(kind, raw.v);
        if (al && al.length) out.push('ISOGG: ' + al.slice(0, 4).join(', '));
        if (raw.t === 'n') out.push(nf(m.size[raw.v]) + ' branches in the tree below it');
        return out;
      },
      recKind: 'samples',
      notes: function () {
        const out = [];
        if (!branches) {
          out.push(nf(placed) + ' samples placed on the ' + name + ' tree');
          if (unplaced) out.push(nf(unplaced) + ' samples in the scope have no ' + name + ' haplogroup (not shown)');
        } else out.push('Size = branches: every branch of the ' + name + ' tree counts 1 (samples do not matter)');
        out.push('Ring 1 = the map\'s main branches; "Other" = branches outside them. A line of single branches is one piece.');
        return out;
      },
      hubSub: function (raw) {
        if (branches) return name + ' tree' + (raw.t === 'n' ? ' · ' + nf(m.size[raw.chain[0]]) + ' branches below' : '');
        return popCount(P.recs(raw, false), ctx) + ' populations';
      },
    };
    return P;
  }
  function popCount(recs, ctx) {
    const set = new Set();
    const c = ctx.cols.group;
    recs.forEach(function (i) { const g = ctx.set.rows[i][c]; if (g) set.add(g); });
    return nf(set.size);
  }

  // ---------------------------------------------------------------- a key-path source (a "trie": one key per level)
  // levels: [{ key(rec, extra) -> string ('' = stops here), label(k), color(k) }]. add(rec, extra) once per count.
  function trieProvider(levels, rootLabel, opt) {
    opt = opt || {};
    const mk = function (key, label, base, parent) {
      return { t: 'k', key: key, label: label, base: base, kids: new Map(), exact: [], value: 0, parent: parent,
        zref: parent ? (parent.zref ? parent.zref + SEP : '') + key : '' };
    };
    const root = mk('', rootLabel, null, null);
    let added = 0;
    function add(rec, extra) {
      let nd = root;
      root.value++;
      added++;
      for (let L = 0; L < levels.length; L++) {
        const k = levels[L].key(rec, extra);
        if (!k) break;
        let c = nd.kids.get(k);
        if (!c) {
          const lv = levels[L];
          c = mk(k, lv.label ? lv.label(k) : k, L === 0 ? (lv.color ? lv.color(k) : MSU.palettes.colorFor('h' + L, k)) : nd.base, nd);
          nd.kids.set(k, c);
        }
        c.value++;
        nd = c;
      }
      nd.exact.push(rec);
    }
    function gather(nd, out) { out.push.apply(out, nd.exact); nd.kids.forEach(function (c) { gather(c, out); }); return out; }
    const P = {
      root: root,
      add: add,
      added: function () { return added; },
      kids: function (raw) { return Array.from(raw.kids.values()).sort(function (a, b) { return b.value - a.value || String(a.label).localeCompare(String(b.label)); }); },
      find: function (zref) {
        let nd = root;
        String(zref).split(SEP).forEach(function (k) { if (nd) nd = nd.kids.get(k) || null; });
        return nd;
      },
      recs: function (raw, exact) {
        const out = exact ? raw.exact.slice() : gather(raw, []);
        return opt.dedupe ? out.filter(function (x, i, a) { return a.indexOf(x) === i; }) : out;
      },
      info: function () { return []; },
      recKind: opt.recKind || 'samples',
      naLabel: opt.naLabel,
      notes: function () { return opt.notes ? opt.notes() : []; },
      hubSub: function (raw) { return opt.hubSub ? opt.hubSub(raw, P) : ''; },
    };
    return P;
  }

  // ---------------------------------------------------------------- build (the counting; shape() makes the pieces)
  // q = { what, size, scope, zoom: [zref ...] }. The counting is kept (same source, size, scope and data), so zooming
  // in and out only finds the new middle - claims are always counted again (they change while you work).
  const kept = { key: '', refs: null, base: null };
  async function build(q) {
    const S = source(q.what);
    const size = q.size === 'branches' && S.sizes ? 'branches' : 'samples';
    const key = S.id + '|' + size + '|' + JSON.stringify(q.scope || MSU.scope.get());
    const refs = [MSU.data.get('aadr'), MSU.data.get('glottolog'), MSU.trees.model('y'), MSU.trees.model('mt'), MSU.words.model(), MSU.palettes.current().id];
    let base;
    if (S.id !== 'claims' && kept.key === key && kept.refs && kept.refs.every(function (r, i) { return r === refs[i]; })) base = kept.base;
    else {
      base = await makeBase(q, S, size);
      if (S.id !== 'claims' && !base.missing) { kept.key = key; kept.refs = refs; kept.base = base; }
    }
    const out = Object.assign({}, base, { note: base.note.slice(), zoom: (q.zoom || []).slice() });
    if (out.missing || !out.P) return out;
    // zoom: the last step of the path is the middle of the chart
    const P = out.P;
    let rootRaw = P.root;
    const path = [];
    for (const z of out.zoom) {
      const r = P.find(z);
      if (!r) break;
      rootRaw = r;
      path.push(r.label);
    }
    out.rootRaw = rootRaw;
    out.zoomed = rootRaw !== P.root;
    out.zoomPath = path;
    return out;
  }
  async function makeBase(q, S, size) {
    const out = { kind: 'tree', what: S.id, size: size, unit: S.unit, note: [], missing: '', P: null, source: S };
    if (out.size === 'branches') out.unit = 'branches';
    const sc = q.scope || MSU.scope.get();
    let P = null;
    if (S.id === 'y' || S.id === 'mt' || S.id === 'place') {
      const ctx = { kind: 'samples', level: 1 };
      const res = await CD.records({ measure: 'samples', scope: sc }, ctx);
      if (res.missing && !(out.size === 'branches')) { out.missing = res.missing; return out; }
      if (S.id === 'place') {
        const D = CD.DIMS;
        P = trieProvider([
          { key: function (i) { return CD.keyOf(D.region, i, ctx); }, label: D.region.label, color: D.region.color },
          { key: function (i) { return CD.keyOf(D.country, i, ctx); } },
          { key: function (i) { return CD.keyOf(D.population, i, ctx); } },
        ], 'All samples', {
          recKind: 'samples',
          hubSub: function (raw, PP) { const set = new Set(); PP.recs(raw, false).forEach(function (i) { const c = ctx.set.rows[i][ctx.cols.country]; if (c) set.add(c); }); return nf(set.size) + ' countries'; },
          notes: function () { return ['Region → country → population. Samples with no country or population stop one ring early (grey dotted pieces).']; },
        });
        // samples with no place (no coordinates) are left out, like the v07 charts do
        res.list.forEach(function (i) { if (CD.keyOf(D.region, i, ctx)) P.add(i); });
        const noReg = res.list.length - P.root.value;
        if (noReg > 0) out.note.push(nf(noReg) + ' samples have no place');
      } else {
        if (!ctx.set) ctx.set = MSU.data.get('aadr');
        if (!ctx.cols && ctx.set) { ctx.cols = {}; ctx.set.columns.forEach(function (c, j) { ctx.cols[c] = j; }); }
        if (!ctx.set && out.size !== 'branches') { out.missing = 'The ancient DNA samples (AADR) are not downloaded yet - see the Sources page.'; return out; }
        P = treeProvider(S.id, out.size, res.list || [], ctx);
      }
    } else if (S.id === 'words') {
      const ctx = { kind: 'words', level: 1 };
      const res = await CD.records({ measure: 'words', scope: sc }, ctx);
      if (res.missing) { out.missing = res.missing; return out; }
      const D = CD.DIMS;
      P = trieProvider([
        { key: function (r) { return CD.familyOf(r.lang); }, label: D.family.label, color: D.family.color },
        { key: function (r) { return r.lang; }, label: langName },
        { key: function (r) { return CD.keyOf(D.cgroup, r, ctx); }, label: CD.groupName },
        { key: function (r) { return CD.keyOf(D.concept, r, ctx); } },
      ], 'All words', {
        recKind: 'words',
        hubSub: function (raw, PP) { const set = new Set(); PP.recs(raw, false).forEach(function (w) { set.add(w.ckey); }); return nf(set.size) + ' meanings'; },
        notes: function () { return ['Family → language → concept group → concept (the concept groups are a rough built-in list).']; },
      });
      res.list.forEach(function (w) { P.add(w); });
    } else if (S.id === 'langtree') {
      // v17: family → the language's line (its description's "branch", any length) → language → concept group → concept.
      // Latin sits in "Latin → Romance" next to "Romance", which holds the five daughters.
      const ctx = { kind: 'words', level: 1 };
      const res = await CD.records({ measure: 'words', scope: sc }, ctx);
      if (res.missing) { out.missing = res.missing; return out; }
      const D = CD.DIMS;
      const labels = new Map();
      const paths = new Map(); // lang -> [key ...] (family, line steps, language)
      const pathOf = function (lang) {
        let pth = paths.get(lang);
        if (pth) return pth;
        const fam = CD.familyOf(lang);
        pth = [fam];
        if (fam && !labels.has(fam)) labels.set(fam, D.family.label(fam));
        let pre = fam;
        (MSU.langs ? MSU.langs.branchOf(lang) : []).forEach(function (b) {
          pre = pre + '/' + b;
          const k = 'b:' + pre;
          labels.set(k, b);
          pth.push(k);
        });
        const lk = 'l:' + lang;
        labels.set(lk, langName(lang));
        pth.push(lk);
        paths.set(lang, pth);
        return pth;
      };
      const MAXD = 9; // family + up to 6 line steps + language + concept group
      const levels = [];
      for (let L = 0; L < MAXD; L++) {
        levels.push({
          key: (function (L) { return function (w) {
            const pth = pathOf(w.lang);
            if (L < pth.length) return pth[L];
            if (L === pth.length) { const g = CD.keyOf(D.cgroup, w, ctx); if (g && !labels.has('g:' + g)) labels.set('g:' + g, CD.groupName(g)); return g ? 'g:' + g : ''; }
            return '';
          }; })(L),
          label: function (k) { return labels.get(k) || k; },
          color: L === 0 ? D.family.color : undefined,
        });
      }
      P = trieProvider(levels, 'All words', {
        recKind: 'words',
        hubSub: function (raw, PP) { const set = new Set(); PP.recs(raw, false).forEach(function (w) { set.add(w.lang); }); return nf(set.size) + ' language' + (set.size === 1 ? '' : 's'); },
        notes: function () { return ['Family → its lines → language → concept group. The lines come from each language\'s description (Latin → Romance: Latin, and Romance with its five daughters).']; },
      });
      res.list.forEach(function (w) { P.add(w); });
      out.langPaths = paths;
    } else if (S.id === 'claims') {
      const ctx = { kind: 'claims', level: 1 };
      const res = await CD.records({ measure: 'claims', scope: sc }, ctx);
      if (res.missing) { out.missing = res.missing; return out; }
      const D = CD.DIMS;
      P = trieProvider([
        { key: function (r, L) { return CD.familyOf(L); }, label: D.family.label, color: D.family.color },
        { key: function (r, L) { return L; }, label: langName },
        { key: function (r) { return r.label || 'unknown'; }, label: D.label.label },
        { key: function (r) { return String(r.confidence || 3); }, label: function (k) { return k + ' of 5'; } },
      ], 'All claims', {
        recKind: 'claims', dedupe: true,
        hubSub: function (raw, PP) { return nf(PP.recs(raw, false).length) + ' claims'; },
        notes: function () { return ['A claim counts once for each of its two languages (so the total is twice the claims).']; },
      });
      res.list.forEach(function (c) { if (c.a && c.a.lang) P.add(c, c.a.lang); if (c.b && c.b.lang) P.add(c, c.b.lang); });
    } else if (S.id === 'langs') {
      const set = MSU.data.get('glottolog');
      if (!set) { out.missing = 'Glottolog is not loaded.'; return out; }
      const col = {}; set.columns.forEach(function (c, j) { col[c] = j; });
      if (!set._index) { set._index = {}; set.rows.forEach(function (r, k) { set._index[r[0]] = k; }); }
      const rowOf = function (id) { const k = set._index[id]; return k === undefined ? null : set.rows[k]; };
      const famLabel = function (k) { if (k === ISO) return 'Isolates + unclassified'; const r = rowOf(k); return r ? r[col.name] : k; };
      P = trieProvider([
        { key: function (k) { const r = set.rows[k]; return r[col.family] || ISO; }, label: famLabel, color: function (k) { return k === ISO ? CD.otherColor() : MSU.palettes.colorFor('family', k); } },
        { key: function (k) { const r = set.rows[k]; return r[col.level] === 'dialect' ? r[col.parent] : r[col.glottocode]; }, label: function (id) { const r = rowOf(id); return r ? r[col.name] : id; } },
        { key: function (k) { const r = set.rows[k]; return r[col.level] === 'dialect' ? r[col.glottocode] : ''; }, label: function (id) { const r = rowOf(id); return r ? r[col.name] : id; } },
      ], 'World languages', {
        recKind: 'langs', naLabel: '[the language itself]',
        hubSub: function (raw, PP) { return raw === PP.root ? nf(Array.from(raw.kids.keys()).filter(function (k) { return k !== ISO; }).length) + ' families' : nf(raw.kids.size) + ' parts'; },
        notes: function () { return ['Every language and every dialect counts 1. Dialects sit under their language; "[the language itself]" = the language row.']; },
      });
      let outside = 0;
      for (let k = 0; k < set.rows.length; k++) {
        const r = set.rows[k];
        const lv = r[col.level];
        if (lv !== 'language' && lv !== 'dialect') continue;
        if (sc.region !== 'all') {
          let lat = r[col.lat], lon = r[col.lon];
          if ((lat === null || lon === null) && lv === 'dialect') { const p = rowOf(r[col.parent]); if (p) { lat = p[col.lat]; lon = p[col.lon]; } }
          if (lat === null || lon === null || MSU.scope.regionOf(lat, lon) !== sc.region) { outside++; continue; }
        }
        P.add(k);
      }
      if (sc.region !== 'all') out.note.push(nf(outside) + ' languages + dialects are outside the scope region (or have no place)');
    }
    if (!P) { out.missing = 'Nothing to count.'; return out; }
    if (P.missing) { out.missing = P.missing; return out; }
    out.P = P;
    out.note = out.note.concat(P.notes());
    return out;
  }

  // ---------------------------------------------------------------- shape: the pieces
  // o = { depth (1-6), topN (per parent), minPct (of the whole), other (bool), detail (High detail) }
  function shape(B, o) {
    const out = { kind: 'tree', what: B.what, size: B.size, unit: B.unit, note: (B.note || []).slice(), missing: B.missing || '', zoomed: !!B.zoomed, nodes: [], total: 0,
      measureName: B.source ? B.source.name : 'Pieces', dimName: B.source ? B.source.path : '', depth: o.depth || 3, slivers: 0, recKind: B.P ? B.P.recKind : 'samples', B: B };
    if (out.missing || !B.P) { out.empty = !out.missing; return out; }
    const P = B.P, root = B.rootRaw;
    const depth = MSU.clamp(Math.round(o.depth || 3), 1, 6);
    const extra = o.slivers === false ? 0 : (o.detail ? 6 : 3);
    const maxD = depth + extra;
    const total = root.value;
    out.depth = depth; out.slivers = extra; out.total = total;
    if (!total) { out.empty = true; return out; }
    const minAbs = total * Math.max((o.minPct || 0) / 100, o.detail ? 0.00015 : 0.0008);
    const minSliver = total * (o.detail ? 0.0004 : 0.0015);
    const nodes = out.nodes;
    let capped = false;
    const add = function (nd) { nd.n = nodes.length; nodes.push(nd); if (nd.p >= 0) nodes[nd.p].kids.push(nd.n); return nd; };
    add({ p: -1, d: 0, raw: root, label: root.label, value: total, t: 'node', base: root.base || MSU.palettes.color(0), sib: 0, kids: [], sliver: false });
    const naLabel = P.naLabel || '[not assigned]';
    (function expand(n) {
      const nd = nodes[n];
      if (nd.d >= maxD || nd.t !== 'node') return;
      if (nodes.length > MAX_PIECES) { capped = true; return; }
      const sliver = nd.d + 1 > depth;
      const kids = P.kids(nd.raw);
      if (!kids.length) return;
      let sum = 0;
      const keep = [], drop = [];
      kids.forEach(function (k, i) {
        sum += k.value;
        if (sliver) { if (k.value >= minSliver) keep.push(k); return; }
        if ((o.topN > 0 && i >= o.topN) || k.value < minAbs) drop.push(k); else keep.push(k);
      });
      const pieces = keep.map(function (k) { return { raw: k, value: k.value, t: 'node', label: k.label }; });
      if (!sliver) {
        let dv = 0;
        drop.forEach(function (k) { dv += k.value; });
        // the dropped pieces always become one 'Other (n)' piece, so the ring still adds up to the piece above
        if (drop.length) pieces.push({ raw: null, drop: drop, value: dv, t: 'other', label: 'Other (' + drop.length + ')' });
        const ownV = nd.value - sum;
        if (ownV > 1e-9) pieces.push({ raw: nd.raw, value: ownV, t: 'na', label: naLabel });
        pieces.sort(function (a, b) { return (a.t === 'other') - (b.t === 'other') || b.value - a.value; });
      }
      pieces.forEach(function (pc, i) {
        const base = nd.d === 0 ? (pc.raw && pc.raw.base) || MSU.palettes.color(i) : nd.base;
        const c = add({ p: n, d: nd.d + 1, raw: pc.raw, drop: pc.drop, label: pc.label, value: pc.value, t: pc.t, base: base, sib: i, kids: [], sliver: sliver });
        if (c.t === 'node') expand(c.n);
      });
    })(0);
    if (capped) out.note.push('Too many pieces - High detail stopped at ' + nf(MAX_PIECES));
    // only keep room for the sliver rings that have pieces
    let deepest = 0;
    nodes.forEach(function (nd) { if (nd.d > deepest) deepest = nd.d; });
    out.depth = Math.max(1, Math.min(depth, deepest));
    out.slivers = Math.max(0, Math.min(extra, deepest - out.depth));
    // zoomed in: ring 1 shares one colour family, so its pieces get the sibling shades too
    if (root !== P.root) nodes.forEach(function (nd) { if (nd.d === 1) nd.vary = true; });
    out.hub = hubOf(out, B);
    out.empty = nodes.length < 2;
    return out;
  }
  function hubOf(t, B) {
    const raw = B.rootRaw, P = B.P;
    const unit = t.unit === 'claim sides' ? 'counts' : t.unit;
    let sub = '';
    try { sub = P.hubSub(raw) || ''; } catch (e) { sub = ''; }
    return { title: raw.label, value: nf(t.total) + ' ' + unit, sub: sub, n: t.total };
  }

  // the line from the middle down to piece n, and everything under it (Highlight)
  function lit(t, n) {
    const s = new Set();
    const N = t.nodes;
    if (!N || !N[n]) return s;
    for (let x = n; x >= 0; x = N[x].p) s.add(x);
    (function down(x) { N[x].kids.forEach(function (c) { s.add(c); down(c); }); })(n);
    return s;
  }
  function pathOf(t, n) { const out = []; for (let x = n; x > 0; x = t.nodes[x].p) out.unshift(t.nodes[x].label); return out; }
  function canZoom(t, n) {
    const nd = t.nodes && t.nodes[n];
    if (!nd || nd.t !== 'node' || n === 0) return false;
    if (nd.kids.length) return true;
    if (nd._more === undefined) nd._more = t.B.P.kids(nd.raw).length > 0;
    return nd._more;
  }
  function zoomRef(t, n) { return canZoom(t, n) ? { zref: t.nodes[n].raw.zref, label: t.nodes[n].label } : null; }
  function recordsOf(t, n) {
    const nd = t.nodes[n];
    if (!nd) return null;
    const P = t.B.P;
    let list = [];
    if (nd.t === 'na') list = P.recs(nd.raw, true);
    else if (nd.t === 'other') nd.drop.forEach(function (r) { list = list.concat(P.recs(r, false)); });
    else list = P.recs(nd.raw, false);
    return { title: pathOf(t, n).join(' › ') || nd.label, list: list, kind: P.recKind, empty: t.size === 'branches' ? 'No samples in the scope sit in this branch.' : '' };
  }
  function tip(t, n, o) {
    const nd = t.nodes[n];
    if (!nd) return '';
    const par = t.nodes[nd.p];
    const lines = ['<b>' + esc(nd.label) + '</b>' + (nd.d > 1 ? ' <span class="muted">in ' + esc(par.label) + '</span>' : '')];
    lines.push(nf(nd.value) + ' ' + esc(t.unit === 'claim sides' ? 'counts' : t.unit) + ' · ' + pct(nd.value, par ? par.value : t.total) + ' of the part above · ' + pct(nd.value, t.total) + ' of the whole');
    if (nd.t === 'na') lines.push('<span class="muted">named right here, no deeper level</span>');
    if (nd.t === 'other') lines.push('<span class="muted">' + nd.drop.length + ' small parts together</span>');
    if (nd.t === 'node' && nd.raw) t.B.P.info(nd.raw).forEach(function (x) { lines.push('<span class="muted">' + esc(x) + '</span>'); });
    const z = o && o.zoom && canZoom(t, n);
    lines.push('<span class="muted">' + (z ? 'Click = zoom in · Shift+click = records' : 'Click = records') + '</span>');
    return lines.join('<br>');
  }
  function table(t, o, csv) {
    const rows = [];
    const max = csv ? 20000 : 3000;
    let more = 0;
    (function walk(n) {
      t.nodes[n].kids.forEach(function (c) {
        const nd = t.nodes[c];
        if (nd.sliver) return;
        if (rows.length >= max) { more++; return; }
        const par = t.nodes[nd.p];
        rows.push({ n: c, indent: nd.d - 1, color: nd.t === 'na' ? null : pieceColor(nd, o.hue), muted: nd.t !== 'node', path: pathOf(t, c).join(' / '),
          cells: [nd.label, String(nd.d), nf(nd.value), pct(nd.value, par.value), pct(nd.value, t.total)] });
        walk(c);
      });
    })(0);
    return { head: ['Name', 'Ring', cap(t.unit === 'claim sides' ? 'counts' : t.unit), '% of the part above', '% of the whole'], num: [2, 3, 4], rows: rows,
      foot: ['Total', '', nf(t.total), '', '100%'], totalCol: 2, note: more ? nf(more) + ' more rows not shown (Export → CSV has them all)' : '' };
  }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---------------------------------------------------------------- a made-up tree (self test + benchmark)
  // shape: [3, 4, 5] = 3 parts, each with 4, each with 5 (= 60 leaves). loose: some records stop early ([not assigned]).
  function demo(shapeList, seed, loose, even) {
    const rnd = MSU.rng(seed || 9);
    const words = ['amber', 'bronze', 'cedar', 'delta', 'ember', 'fern', 'granite', 'harbour', 'indigo', 'jade', 'kola', 'lotus'];
    const P = trieProvider(shapeList.map(function (n, L) {
      return { key: function (r) { return r.path[L] || ''; }, label: function (k) { return k; }, color: L === 0 ? function (k) { return MSU.palettes.color(words.indexOf(k.split(' ')[0]) % 10); } : null };
    }), 'All made-up', { recKind: 'demo', hubSub: function () { return 'made-up numbers'; } });
    let id = 0;
    (function grow(prefix, L) {
      for (let i = 0; i < shapeList[L]; i++) {
        const k = L === 0 ? words[i % words.length] + (i >= words.length ? ' ' + i : '') : prefix[L - 1].split(' ')[0].slice(0, 3) + '-' + (i + 1);
        const path = prefix.concat([k]);
        if (L + 1 < shapeList.length) {
          if (loose && rnd() < 0.3) { const n = 1 + Math.floor(rnd() * 4); for (let j = 0; j < n; j++) P.add({ id: id++, path: path }); }
          grow(path, L + 1);
        } else { const n = even ? 10 : 1 + Math.floor(Math.pow(rnd(), 2) * 30); for (let j = 0; j < n; j++) P.add({ id: id++, path: path }); }
      }
    })([], 0);
    return { kind: 'tree', what: 'demo', size: 'samples', unit: 'items', note: [], missing: '', zoom: [], P: P, rootRaw: P.root, zoomed: false, zoomPath: [],
      source: { id: 'demo', name: 'Made-up items', path: 'part → sub-part …' } };
  }
  function demoEmpty() { return { kind: 'tree', what: 'demo', size: 'samples', unit: 'items', note: [], missing: '', zoom: [], P: null, rootRaw: null, source: { id: 'demo', name: 'Nothing', path: '' } }; }

  // ================================================================ the 'tree' kind for the chart engine
  function ui() { return MSU.charts.ui; }
  const TREE = MSU.charts.kind({
    id: 'tree',
    // v18: Glow this - a piece of the Y / mt tree = its branch (or main letter); places: ring 1 = its region
    glowKey: function (t, n) {
      const nd = t.nodes && t.nodes[n];
      if (!nd || !nd.raw) return '';
      if ((t.what === 'y' || t.what === 'mt') && (nd.raw.t === 'n' || (nd.raw.t === 'g' && nd.raw.s >= 0))) return 'hap:' + t.what + ':' + nd.raw.label;
      if (t.what === 'place' && nd.d === 1 && nd.raw.key) return 'region:' + nd.raw.key;
      return '';
    },
    defaults: { what: 'y', size: 'samples', depth: 4, topN: 0, minPct: 0, labels: true },
    rows: ['what', 'size', 'depth', 'topN', 'minPct', 'labels'],
    controls: [
      { id: 'what', label: 'What',
        make: function (d, o, M, api) { return ui().select(SOURCES.map(function (s) { return [s.id, s.name]; }), o.what, function (v) { api.resetZoom(); api.setOpt('what', v); api.refresh(); }, 'ch-what', 'What the rings count'); } },
      { id: 'size', label: 'Size by', show: function (d, o) { return !!source(o.what).sizes; },
        make: function (d, o, M, api) { return ui().select([['samples', 'Samples (in the scope)'], ['branches', 'Branches (the tree itself)']], o.size, function (v) { api.resetZoom(); api.setOpt('size', v); api.refresh(); }, 'ch-size'); } },
      { id: 'depth', label: 'Depth (rings)',
        make: function (d, o, M, api) { return ui().select([1, 2, 3, 4, 5, 6].map(function (n) { return [String(n), String(n)]; }), String(o.depth), function (v) { api.setOpt('depth', Number(v)); api.refresh(true); }, 'ch-depth', 'How many full rings / levels; deeper levels show as thin slivers'); } },
    ],
    fix: function (o) {
      if (!SOURCES.some(function (s) { return s.id === o.what; })) o.what = 'y';
      if (o.size !== 'branches' || !source(o.what).sizes) o.size = 'samples';
      o.depth = MSU.clamp(Math.round(Number(o.depth) || 3), 1, 6);
    },
    query: function (o) { return { what: o.what, size: o.size }; },
    build: build,
    shape: function (B, o, d) { return shape(B, Object.assign({}, o, { slivers: d && d.slivers === false ? false : o.slivers })); },
    table: table, tip: tip, lit: lit, canZoom: canZoom, zoomRef: zoomRef, records: recordsOf,
    title: function (d, t) { return (t.measureName || 'Pieces') + (t.dimName ? ': ' + t.dimName : '') + (t.size === 'branches' ? ' (size = branches)' : ''); },
    foot: function (t, drawn) { return nf(t.nodes.length - 1) + ' pieces' + (drawn && drawn.check && drawn.check.drawn !== undefined ? ' (' + nf(drawn.check.drawn) + ' big enough to draw)' : '') + ', total ' + nf(t.total) + ' ' + t.unit; },
    whatText: function (o) { const s = source(o.what); return s.name + ': ' + s.path + '.'; },
    help: function () { return 'Hover = the numbers. Click a piece = zoom in, click the middle (or the path above) = back out. Shift+click = its records. Grey dotted = [not assigned]: named at that level, no deeper.'; },
    carry: function (o) { return { what: o.what, size: o.size }; },
  });

  // ================================================================ the 'flow' kind (Sankey)
  const FLOW_WHAT = {
    samples: { name: 'Samples', measure: 'samples', unit: 'samples', stages: ['region', 'era', 'hapY', 'hapMt', 'country'], def: ['region', 'hapY', 'hapMt'] },
    words: { name: 'Words', measure: 'words', unit: 'words', stages: ['family', 'language', 'cgroup', 'wsource'], def: ['family', 'language', 'cgroup'] },
  };
  async function buildFlow(q) {
    const W = FLOW_WHAT[q.what] || FLOW_WHAT.samples;
    const out = { kind: 'flow', what: q.what, unit: W.unit, note: [], missing: '', stages: q.stages.filter(Boolean), keys: [], recs: [], ctx: null };
    const ctx = { kind: W.measure, level: 1 };
    const res = await CD.records({ measure: W.measure, scope: q.scope || MSU.scope.get() }, ctx);
    if (res.missing) { out.missing = res.missing; return out; }
    out.ctx = ctx;
    const dims = out.stages.map(function (s) { return CD.DIMS[s]; });
    let skipped = 0;
    res.list.forEach(function (r) {
      const ks = dims.map(function (dm) { return CD.keyOf(dm, r, ctx, 1); });
      if (ks.some(function (k) { return !k; })) { skipped++; return; }
      out.keys.push(ks);
      out.recs.push(r);
    });
    if (skipped) out.note.push(nf(skipped) + ' ' + W.unit + ' miss one of the stages (not shown)');
    if (out.stages.some(function (s) { return /^hap/.test(s); })) out.note.push('Haplogroups at level 1 (the main letter, like the map).');
    return out;
  }
  function shapeFlow(B, o) {
    const out = { kind: 'flow', what: B.what, unit: B.unit, note: (B.note || []).slice(), missing: B.missing, nodes: [], links: [], items: [], total: 0, stages: B.stages,
      measureName: (FLOW_WHAT[B.what] || FLOW_WHAT.samples).name, dimName: (B.stages || []).map(function (s) { return CD.DIMS[s].name; }).join(' → '), recKind: B.what === 'words' ? 'words' : 'samples' };
    if (out.missing) return out;
    if (!B.stages || B.stages.length < 2) { out.missing = 'A Sankey needs at least two stages.'; return out; }
    const topN = o.topN > 0 ? o.topN : 8;
    const n = B.keys.length;
    const ctx = B.ctx;
    // per stage: keep the biggest topN (and above "Only parts above N %"), the rest = Other
    const keepSets = B.stages.map(function (s, j) {
      const cnt = new Map();
      B.keys.forEach(function (ks) { cnt.set(ks[j], (cnt.get(ks[j]) || 0) + 1); });
      const arr = Array.from(cnt.entries()).sort(function (a, b) { return b[1] - a[1]; });
      return new Set(arr.filter(function (e, i) { return i < topN && e[1] / Math.max(1, n) * 100 >= (o.minPct || 0); }).map(function (e) { return e[0]; }));
    });
    const nodeIdx = new Map(), linkIdx = new Map();
    const nodeOf = function (j, k) {
      const key = j + SEP + k;
      let i = nodeIdx.get(key);
      if (i === undefined) {
        const dm = CD.DIMS[B.stages[j]];
        const c = k === OTHER ? null : CD.cat(dm, k, Object.assign({}, ctx, { level: 1 }));
        i = out.nodes.length;
        nodeIdx.set(key, i);
        out.nodes.push({ id: i, col: j, key: k, label: k === OTHER ? 'Other' : c.label, color: k === OTHER ? CD.otherColor() : c.color, value: 0, recs: [], other: k === OTHER });
      }
      return i;
    };
    B.keys.forEach(function (ks, r) {
      const ids = ks.map(function (k, j) { return nodeOf(j, keepSets[j].has(k) ? k : OTHER); });
      ids.forEach(function (i) { out.nodes[i].value++; out.nodes[i].recs.push(B.recs[r]); });
      for (let j = 0; j + 1 < ids.length; j++) {
        const lk = ids[j] + '>' + ids[j + 1];
        let li = linkIdx.get(lk);
        if (li === undefined) { li = out.links.length; linkIdx.set(lk, li); out.links.push({ source: ids[j], target: ids[j + 1], value: 0, recs: [] }); }
        out.links[li].value++;
        out.links[li].recs.push(B.recs[r]);
      }
    });
    out.total = n;
    out.items = out.nodes.map(function (x) { return { type: 'node', i: x.id }; }).concat(out.links.map(function (x, i) { return { type: 'link', i: i }; }));
    out.empty = !n;
    return out;
  }
  function flowLit(t, n) {
    const s = new Set([n]);
    const it = t.items[n];
    if (!it) return s;
    const N = t.nodes.length;
    if (it.type === 'node') t.links.forEach(function (l, i) { if (l.source === it.i || l.target === it.i) { s.add(N + i); s.add(l.source); s.add(l.target); } });
    else { const l = t.links[it.i]; s.add(l.source); s.add(l.target); }
    return s;
  }
  function flowItem(t, n) {
    const it = t.items[n];
    if (!it) return null;
    if (it.type === 'node') { const x = t.nodes[it.i]; return { title: CD.DIMS[t.stages[x.col]].name + ': ' + x.label, value: x.value, recs: x.recs }; }
    const l = t.links[it.i], a = t.nodes[l.source], b = t.nodes[l.target];
    return { title: a.label + ' → ' + b.label, value: l.value, recs: l.recs, from: a, to: b };
  }
  const STAGE_LABELS = ['First', 'Then', 'Then (3rd)'];
  MSU.charts.kind({
    id: 'flow',
    glowKey: function (t, n) { const nd = t.nodes && n < t.nodes.length ? t.nodes[n] : null; return nd && t.stages && MSU.charts.glowKeyOf ? MSU.charts.glowKeyOf(t.stages[nd.col], nd.key) : ''; }, // v18
    defaults: { what: 'samples', s1: '', s2: '', s3: '', topN: 8, minPct: 0, labels: true },
    rows: ['what', 's1', 's2', 's3', 'topN', 'minPct', 'labels'],
    controls: [
      { id: 'what', label: 'What', make: function (d, o, M, api) { return ui().select(Object.keys(FLOW_WHAT).map(function (k) { return [k, FLOW_WHAT[k].name]; }), o.what, function (v) { api.setOpt('what', v); api.setOpt('s1', ''); api.setOpt('s2', ''); api.setOpt('s3', ''); api.refresh(); }, 'ch-what'); } },
    ].concat(['s1', 's2', 's3'].map(function (id, j) {
      return { id: id, label: STAGE_LABELS[j],
        make: function (d, o, M, api) {
          const W = FLOW_WHAT[o.what];
          const list = W.stages.map(function (s) { return [s, CD.DIMS[s].name]; });
          if (j === 2) list.unshift(['-', '(nothing)']);
          return ui().select(list, o[id] || '-', function (v) { api.setOpt(id, v); api.refresh(); }, 'ch-' + id);
        } };
    })),
    fix: function (o) {
      if (!FLOW_WHAT[o.what]) o.what = 'samples';
      const W = FLOW_WHAT[o.what];
      const ok = function (s) { return W.stages.indexOf(s) >= 0; };
      if (!ok(o.s1)) o.s1 = W.def[0];
      if (!ok(o.s2) || o.s2 === o.s1) o.s2 = W.def.find(function (s) { return s !== o.s1; });
      if (o.s3 !== '-' && (!ok(o.s3) || o.s3 === o.s1 || o.s3 === o.s2)) o.s3 = W.def.find(function (s) { return s !== o.s1 && s !== o.s2; }) || '-';
    },
    query: function (o) { return { what: o.what, stages: [o.s1, o.s2, o.s3 === '-' ? '' : o.s3] }; },
    build: buildFlow,
    shape: shapeFlow,
    lit: flowLit,
    tip: function (t, n) {
      const x = flowItem(t, n);
      if (!x) return '';
      return '<b>' + esc(x.title) + '</b><br>' + nf(x.value) + ' ' + esc(t.unit) + ' · ' + pct(x.value, t.total) + ' of all' +
        (x.from ? '<br>' + pct(x.value, x.from.value) + ' of ' + esc(x.from.label) + ' go on to ' + esc(x.to.label) : '') + '<br><span class="muted">Click = records</span>';
    },
    records: function (t, n) { const x = flowItem(t, n); return x ? { title: x.title, list: x.recs, kind: t.recKind } : null; },
    table: function (t) {
      const rows = t.links.map(function (l, i) {
        const a = t.nodes[l.source], b = t.nodes[l.target];
        return { n: t.nodes.length + i, color: a.color, cells: [a.label + ' → ' + b.label, CD.DIMS[t.stages[a.col]].name + ' → ' + CD.DIMS[t.stages[b.col]].name, nf(l.value), pct(l.value, t.total)] };
      });
      return { head: ['Flow', 'Stages', cap(t.unit), '% of all'], num: [2, 3], rows: rows, foot: ['Total (' + t.unit + ' that flow through every stage)', '', nf(t.total), '100%'], totalCol: 2,
        note: 'Each stage pair adds up to the total.' };
    },
    title: function (d, t) { return t.measureName + ': ' + t.dimName; },
    foot: function (t) { return nf(t.nodes.length) + ' boxes, ' + nf(t.links.length) + ' flows, total ' + nf(t.total) + ' ' + t.unit; },
    whatText: function () { return 'Each band = records that have both ends. The width = how many.'; },
    help: function () { return 'Hover = the numbers (Highlight lights up a box\'s flows). Click a box or a band = its records. Top N = boxes per stage, the rest = Other.'; },
  });

  // ================================================================ the 'sets' kind (Venn)
  const SAMPLE_SETS = function () {
    const out = [['hasY', 'Has Y-DNA'], ['hasMt', 'Has mtDNA'], ['dated', 'Has a date (BP)'], ['modern', 'Present-day']];
    MSU.scope.REGIONS.forEach(function (r) { out.push(['r:' + r.id, 'Region: ' + r.name]); });
    ((MSU.map && MSU.map.Y_TOP) || []).forEach(function (k) { out.push(['y:' + k, 'Y-DNA ' + k]); });
    ((MSU.map && MSU.map.MT_TOP) || []).forEach(function (k) { out.push(['mt:' + k, 'mtDNA ' + k]); });
    return out;
  };
  function sampleTest(id, ctx) {
    const C = ctx.cols, rows = ctx.set.rows;
    const yName = function (i) { return CD.hapKey('y', (function () { const r = rows[i]; const iso = r[C.y_isogg], t = r[C.y]; return !MSU.trees.noValue(iso) ? String(iso).trim() : MSU.trees.noValue(t) ? '' : String(t).trim(); })(), 1); };
    const mtName = function (i) { const v = rows[i][C.mt]; return MSU.trees.noValue(v) ? '' : CD.hapKey('mt', String(v).trim(), 1); };
    if (id === 'hasY') return function (i) { return !!yName(i); };
    if (id === 'hasMt') return function (i) { return !!mtName(i); };
    if (id === 'dated') return function (i) { const b = rows[i][C.bp]; return b !== null && b !== undefined && !rows[i][C.modern]; };
    if (id === 'modern') return function (i) { return !!rows[i][C.modern] || rows[i][C.bp] === 0; };
    if (id.slice(0, 2) === 'r:') { const r = id.slice(2); return function (i) { return MSU.scope.regionOf(rows[i][C.lat], rows[i][C.lon]) === r; }; }
    if (id.slice(0, 2) === 'y:') { const k = id.slice(2); return function (i) { return yName(i) === k; }; }
    if (id.slice(0, 3) === 'mt:') { const k = id.slice(3); return function (i) { return mtName(i) === k; }; }
    return function () { return false; };
  }
  function setLabel(what, id) {
    if (what === 'meanings') return langName(id);
    const f = SAMPLE_SETS().find(function (x) { return x[0] === id; });
    return f ? f[1] : id;
  }
  async function buildSets(q) {
    const out = { kind: 'sets', what: q.what, unit: q.what === 'meanings' ? 'meanings' : 'samples', note: [], missing: '', sets: q.sets.filter(Boolean), masks: [], recs: [] };
    if (out.sets.length < 2) { out.missing = 'A Venn needs at least two sets.'; return out; }
    const sc = q.scope || MSU.scope.get();
    if (q.what === 'meanings') {
      const m = MSU.words.model();
      if (!m) { out.missing = 'The word lists are not loaded.'; return out; }
      const by = new Map();
      m.words.forEach(function (w) {
        const j = out.sets.indexOf(w.lang);
        if (j < 0 || sc.languages.indexOf(w.lang) < 0) return;
        let e = by.get(w.ckey);
        if (!e) { const c = m.byKey.get(w.ckey) || { name: w.ckey }; e = { key: w.ckey, name: c.name, mask: 0, words: {} }; by.set(w.ckey, e); }
        e.mask |= 1 << j;
        (e.words[w.lang] = e.words[w.lang] || []).push(w.main);
      });
      by.forEach(function (e) { out.masks.push(e.mask); out.recs.push(e); });
      const off = out.sets.filter(function (l) { return sc.languages.indexOf(l) < 0; });
      if (off.length) out.note.push(off.map(langName).join(', ') + ' not in the scope (empty set)');
      out.recKind = 'concepts';
    } else {
      const ctx = { kind: 'samples', level: 1 };
      const res = await CD.records({ measure: 'samples', scope: sc }, ctx);
      if (res.missing) { out.missing = res.missing; return out; }
      const tests = out.sets.map(function (id) { return sampleTest(id, ctx); });
      res.list.forEach(function (i) {
        let mask = 0;
        tests.forEach(function (f, j) { if (f(i)) mask |= 1 << j; });
        if (mask) { out.masks.push(mask); out.recs.push(i); }
      });
      out.note.push(nf(res.list.length - out.recs.length) + ' samples in the scope are in none of the sets');
      out.recKind = 'samples';
    }
    return out;
  }
  function shapeSets(B) {
    const out = { kind: 'sets', what: B.what, unit: B.unit, note: (B.note || []).slice(), missing: B.missing, sets: [], regions: [], total: 0, recKind: B.recKind,
      measureName: B.what === 'meanings' ? 'Meanings with words' : 'Samples', dimName: (B.sets || []).map(function (s) { return setLabel(B.what, s); }).join(' / ') };
    if (out.missing) return out;
    const k = B.sets.length;
    out.sets = B.sets.map(function (id, j) {
      return { id: id, label: setLabel(B.what, id), color: B.what === 'meanings' ? MSU.palettes.colorFor('language', id) : MSU.palettes.color(j * 3 + 1), size: 0 };
    });
    const by = new Map();
    for (let m = 1; m < (1 << k); m++) by.set(m, { mask: m, value: 0, recs: [] });
    B.masks.forEach(function (m, r) { const e = by.get(m); e.value++; e.recs.push(B.recs[r]); for (let j = 0; j < k; j++) if (m & (1 << j)) out.sets[j].size++; });
    by.forEach(function (e) {
      const ins = out.sets.filter(function (_, j) { return e.mask & (1 << j); }).map(function (s) { return s.label; });
      e.label = ins.length === 1 ? ins[0] + ' only' : ins.length === k ? 'All ' + k : ins.join(' + ') + ' only';
      e.n = out.regions.length;
      out.regions.push(e);
    });
    out.total = B.masks.length;
    out.empty = !out.total;
    return out;
  }
  MSU.charts.kind({
    id: 'sets',
    defaults: { what: 'meanings', a: 'japanese', b: 'hebrew', c: 'yoruba', labels: true },
    rows: ['what', 'a', 'b', 'c', 'labels'],
    controls: [
      { id: 'what', label: 'What', make: function (d, o, M, api) { return ui().select([['meanings', 'Meanings (which languages have words)'], ['samples', 'Samples (groups)']], o.what, function (v) { api.setOpt('what', v); api.setOpt('a', ''); api.setOpt('b', ''); api.setOpt('c', ''); api.refresh(); }, 'ch-what'); } },
    ].concat(['a', 'b', 'c'].map(function (id, j) {
      return { id: id, label: 'Set ' + id.toUpperCase(),
        make: function (d, o, M, api) {
          if (o.what === 'meanings' && ui().langSelect) return ui().langSelect(o[id] || '-', function (v) { api.setOpt(id, v); api.refresh(); }, 'ch-set-' + id, j === 2 ? [['-', '(nothing - two sets)']] : null); // v18: folds by family
          const list = o.what === 'meanings' ? MSU.sources.LANGUAGES.map(function (l) { return [l.id, l.name]; }) : SAMPLE_SETS();
          if (j === 2) list.unshift(['-', '(nothing - two sets)']);
          return ui().select(list, o[id] || '-', function (v) { api.setOpt(id, v); api.refresh(); }, 'ch-set-' + id);
        } };
    })),
    fix: function (o) {
      if (o.what !== 'samples') o.what = 'meanings';
      const ids = o.what === 'meanings' ? MSU.sources.LANGUAGES.map(function (l) { return l.id; }) : SAMPLE_SETS().map(function (x) { return x[0]; });
      const defs = o.what === 'meanings' ? ['japanese', 'hebrew', 'yoruba'] : ['hasY', 'hasMt', 'dated'];
      if (ids.indexOf(o.a) < 0) o.a = defs[0];
      if (ids.indexOf(o.b) < 0 || o.b === o.a) o.b = defs.find(function (x) { return x !== o.a; });
      if (o.c !== '-' && (ids.indexOf(o.c) < 0 || o.c === o.a || o.c === o.b)) o.c = defs.find(function (x) { return x !== o.a && x !== o.b; }) || '-';
    },
    query: function (o) { return { what: o.what, sets: [o.a, o.b, o.c === '-' ? '' : o.c] }; },
    build: buildSets,
    shape: shapeSets,
    tip: function (t, n) {
      const e = t.regions[n];
      if (!e) return '';
      return '<b>' + esc(e.label) + '</b><br>' + nf(e.value) + ' ' + esc(t.unit) + ' · ' + pct(e.value, t.total) + ' of all in the sets<br><span class="muted">Click = records</span>';
    },
    records: function (t, n) { const e = t.regions[n]; return e ? { title: e.label, list: e.recs, kind: t.recKind } : null; },
    table: function (t) {
      const rows = t.regions.map(function (e) { return { n: e.n, cells: [e.label, nf(e.value), pct(e.value, t.total)] }; });
      return { head: ['Part', cap(t.unit), '% of all'], num: [1, 2], rows: rows, foot: ['Total (in at least one set)', nf(t.total), '100%'], totalCol: 1,
        note: t.sets.map(function (s) { return s.label + ': ' + nf(s.size); }).join(' · ') };
    },
    title: function (d, t) { return t.measureName + ': ' + t.dimName; },
    foot: function (t) { return t.sets.map(function (s) { return s.label + ' ' + nf(s.size); }).join(' · ') + ' · in at least one: ' + nf(t.total); },
    whatText: function (o) { return o.what === 'meanings' ? 'A meaning is in a set when that language has at least one word for it (languages in the scope).' : 'Samples in the scope, in up to three groups.'; },
    help: function () { return 'Hover = the numbers. Click a part = its records. The circles are the same size - read the numbers, not the areas.'; },
  });

  MSU.hier = {
    SOURCES: SOURCES, source: source, build: build, shape: shape, demo: demo, demoEmpty: demoEmpty,
    forget: function () { kept.key = ''; kept.refs = null; kept.base = null; }, // the benchmark measures a fresh count
    pieceColor: pieceColor, turn: turn, lit: lit, canZoom: canZoom, pathOf: pathOf, pct: pct,
    buildFlow: buildFlow, shapeFlow: shapeFlow, buildSets: buildSets, shapeSets: shapeSets,
    TREE: TREE,
  };
})();
