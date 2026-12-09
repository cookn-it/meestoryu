// MeeStory U - connections.js: what the connection charts count (MeeStory U v10). No drawing here (charts_connections.js).
// Two new chart kinds for the chart engine (charts.js):
//   'links'    - nodes + weighted links, for the Chord diagram, Arc diagram and Network:
//                claims    your word claims between languages (both languages in the scope; label filter)
//                borrowed  only the claims labelled Borrowed
//                matches   sound matches between the scope's languages (the same match as Words -> Check)
//                regions   regions linked by the haplogroups found in both (Y or mtDNA, level 1-4; scope time window)
//                mixed     (Network) words, languages, regions and haplogroups: a claim joins two words, a word its
//                          language, a language the region where it is spoken today, a region its main haplogroups.
//                          A language and a haplogroup in the same region are NOT a link between genes and words.
//              Marks: node i = data-n i, link j = data-n (nodes + j).
//   'genelang' - Genes vs languages: per region the haplogroup shares (AADR samples) and the language family shares
//                (Glottolog, where spoken today) + a match score (how alike the two patterns tie this region to the others).
//              Marks: region i = data-n i.
(function () {
  'use strict';
  const MSU = window.MSU;
  const CD = MSU.chartdata;
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }
  function pct(v, of) { if (!of) return '0%'; const p = v / of * 100; return (p >= 10 ? Math.round(p) : p >= 1 ? Math.round(p * 10) / 10 : Math.round(p * 100) / 100) + '%'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
  function el() { return MSU.el.apply(null, arguments); }
  function ui() { return MSU.charts.ui; }
  function regionsList() { return MSU.scope.REGIONS.filter(function (r) { return r.id !== 'all'; }); }
  function regionName(id) { const r = MSU.scope.REGIONS.find(function (x) { return x.id === id; }) || WEST_AFRICA.areas.find(function (x) { return x.id === id; }); return r ? r.name : id; }
  function hapDim(tree) { return CD.DIMS[tree === 'y' ? 'hapY' : 'hapMt']; }
  function treeName(tree) { return tree === 'y' ? 'Y-DNA' : 'mtDNA'; }
  // the samples in a scope (region ignored: these charts compare regions)
  async function scopeSamples(scope, when) {
    const s = JSON.parse(JSON.stringify(scope || MSU.scope.get()));
    s.region = 'all';
    if (when === 'r2000') { s.fromBP = 2000; s.toBP = null; }
    else if (when === 'r500') { s.fromBP = 500; s.toBP = null; }
    const ctx = { kind: 'samples', level: 1 };
    const r = await CD.records({ measure: 'samples', scope: s }, ctx);
    return { list: r.list || [], missing: r.missing || '', ctx: ctx, scope: s };
  }
  function regionOfRow(ctx, i) { const r = ctx.set.rows[i]; return MSU.scope.regionOf(r[ctx.cols.lat], r[ctx.cols.lon]) || ''; }

  // ================================================================ kind 'links'
  const WHAT = {
    claims: { name: 'Your claims (between languages)', unit: 'claims' },
    borrowed: { name: 'Borrowings (claims labelled Borrowed)', unit: 'claims' },
    matches: { name: 'Sound matches (Words → Check)', unit: 'matches' },
    regions: { name: 'Shared haplogroups between regions', unit: 'shared haplogroups' },
    mixed: { name: 'Words, languages, regions + haplogroups', unit: 'links' },
  };
  const TYPE_NAME = { lang: 'Language', word: 'Word', region: 'Region', hap: 'Haplogroup' };
  const MAX_CLAIMS_NET = 150;
  const HAPS_PER_REGION = 4;

  function langNode(id) { return { id: 'l:' + id, key: id, label: CD.langName(id), type: 'lang', color: MSU.palettes.colorFor('language', id), value: 0 }; }
  function regionNode(id) { return { id: 'r:' + id, key: id, label: regionName(id), type: 'region', color: MSU.palettes.colorFor('region', id), value: 0 }; }
  // a graph: add nodes / links, links between the same two nodes are merged
  function Graph() {
    const g = { nodes: [], links: [], byId: new Map(), byPair: new Map() };
    g.node = function (n) { let x = g.byId.get(n.id); if (!x) { x = n; x.i = g.nodes.length; g.nodes.push(x); g.byId.set(n.id, x); } return x; };
    g.link = function (a, b, w, rec, kind) {
      const i = Math.min(a.i, b.i), j = Math.max(a.i, b.i), key = i + '|' + j;
      let l = g.byPair.get(key);
      if (!l) { l = { s: i, t: j, w: 0, recs: [], kind: kind || '', labels: {} }; g.byPair.set(key, l); g.links.push(l); }
      l.w += w;
      if (rec !== undefined) l.recs.push(rec);
      return l;
    };
    return g;
  }

  async function buildLinks(q) {
    const out = { kind: 'links', what: q.what, missing: '', note: [], nodes: [], links: [], unit: WHAT[q.what].unit, recKind: '', tree: q.tree, level: q.level };
    const s = q.scope;
    const langs = MSU.sources.LANGUAGES.map(function (l) { return l.id; }).filter(function (id) { return s.languages.indexOf(id) >= 0; });
    const g = Graph();
    if (q.what === 'claims' || q.what === 'borrowed') {
      let all = [];
      try { all = await MSU.words.claims.list(); } catch (e) { out.missing = 'Your claims could not be read: ' + (e && e.message || e); return out; }
      langs.forEach(function (id) { g.node(langNode(id)); });
      let loops = 0, used = 0;
      all.forEach(function (c) {
        if (!c || !c.a || !c.b || s.languages.indexOf(c.a.lang) < 0 || s.languages.indexOf(c.b.lang) < 0) return;
        if (q.what === 'borrowed' && c.label !== 'borrowed') return;
        if (q.label && q.what === 'claims' && c.label !== q.label) return;
        used++;
        if (c.a.lang === c.b.lang) { loops++; return; }
        const l = g.link(g.byId.get('l:' + c.a.lang), g.byId.get('l:' + c.b.lang), 1, c, 'claim');
        l.labels[c.label] = (l.labels[c.label] || 0) + 1;
      });
      out.recKind = 'claims';
      out.claims = used; out.loops = loops;
      if (loops) out.note.push(nf(loops) + ' claim' + (loops === 1 ? '' : 's') + ' inside one language left out (a link needs two languages)');
      if (!used) out.missing = q.what === 'borrowed' ? 'No claims labelled Borrowed between the scope\'s languages yet (Words page → Claims).' : 'No claims between the scope\'s languages yet - add some on the Words page (Claims).';
    } else if (q.what === 'matches') {
      if (!MSU.words.model()) { out.missing = 'The word lists are not loaded.'; return out; }
      langs.forEach(function (id) { g.node(langNode(id)); });
      out.compared = {};
      for (let x = 0; x < langs.length; x++) {
        for (let y = x + 1; y < langs.length; y++) {
          const A = langs[x], B = langs[y];
          const rows = MSU.chance.pairRows(A, B);
          const ms = rows.filter(function (r) { return r.wa.key2 && r.wa.key2 === r.wb.key2; });
          out.compared[A + '|' + B] = rows.length;
          if (!ms.length) continue;
          const l = g.link(g.byId.get('l:' + A), g.byId.get('l:' + B), 0, undefined, 'match');
          ms.forEach(function (r) { l.w++; l.recs.push({ lang: A, langB: B, c: r.c, wa: r.wa, wb: r.wb }); });
          l.compared = rows.length;
        }
      }
      out.recKind = 'matches';
      if (langs.length < 2) out.missing = 'Pick at least two languages in the scope.';
    } else if (q.what === 'regions') {
      const S = await scopeSamples(s, 'scope');
      if (S.missing) { out.missing = S.missing; return out; }
      const dim = hapDim(q.tree), ctx = S.ctx;
      const by = new Map(); // region -> Map(hap -> samples)
      let n = 0;
      S.list.forEach(function (i) {
        const reg = regionOfRow(ctx, i);
        if (!reg) return;
        const k = CD.keyOf(dim, i, ctx, q.level);
        if (!k) return;
        let m = by.get(reg); if (!m) { m = new Map(); by.set(reg, m); }
        m.set(k, (m.get(k) || 0) + 1);
        n++;
      });
      const regs = regionsList().map(function (r) { return r.id; }).filter(function (id) { return by.has(id); });
      regs.forEach(function (id) { const nd = g.node(regionNode(id)); nd.samples = Array.from(by.get(id).values()).reduce(function (a, b) { return a + b; }, 0); nd.haps = by.get(id).size; });
      for (let x = 0; x < regs.length; x++) {
        for (let y = x + 1; y < regs.length; y++) {
          const A = by.get(regs[x]), B = by.get(regs[y]);
          const shared = [];
          A.forEach(function (na, k) { const nb = B.get(k); if (nb) shared.push({ hap: k, a: na, b: nb, ra: regs[x], rb: regs[y] }); });
          if (!shared.length) continue;
          shared.sort(function (p, r) { return Math.min(r.a, r.b) - Math.min(p.a, p.b) || (p.hap < r.hap ? -1 : 1); });
          const l = g.link(g.byId.get('r:' + regs[x]), g.byId.get('r:' + regs[y]), shared.length, undefined, 'shared');
          l.recs = shared;
        }
      }
      out.recKind = 'shared';
      out.samples = n;
      out.tree = q.tree; out.level = q.level;
      if (!n) out.missing = 'No samples with a ' + treeName(q.tree) + ' haplogroup in this scope.';
    } else if (q.what === 'mixed') {
      // languages -> the region where each is spoken today (Glottolog)
      langs.forEach(function (id) {
        const ln = g.node(langNode(id));
        const L = MSU.sources.language(id), row = L ? MSU.data.glottolog(L.glottocode) : null;
        const reg = row && row.lat !== null && row.lat !== '' ? MSU.scope.regionOf(Number(row.lat), Number(row.lon)) : '';
        if (reg) g.link(ln, g.node(regionNode(reg)), 1, { from: ln.label, to: regionName(reg), why: 'spoken there today (Glottolog)' }, 'spoken');
      });
      // claims: word <-> word, word <-> its language
      let all = [];
      try { all = await MSU.words.claims.list(); } catch (e) { all = []; out.note.push('your claims could not be read'); }
      const cl = all.filter(function (c) { return c && c.a && c.b && s.languages.indexOf(c.a.lang) >= 0 && s.languages.indexOf(c.b.lang) >= 0 && c.a.lang !== c.b.lang; })
        .sort(function (p, r) { return (r.confidence || 0) - (p.confidence || 0); });
      if (cl.length > MAX_CLAIMS_NET) out.note.push('the ' + MAX_CLAIMS_NET + ' most confident of ' + nf(cl.length) + ' claims');
      cl.slice(0, MAX_CLAIMS_NET).forEach(function (c) {
        const ws = [c.a, c.b].map(function (w) {
          const text = w.script || w.translit;
          const lc = MSU.palettes.colorFor('language', w.lang);
          const wn = g.node({ id: 'w:' + w.lang + ':' + text, key: text, label: text + (w.script && w.translit && w.translit !== w.script ? ' (' + w.translit + ')' : ''), type: 'word', lang: w.lang,
            color: MSU.palettes.mix(lc, '#FFFFFF', 0.35), value: 0, meaning: w.meaning || w.concept || '' });
          g.link(wn, g.byId.get('l:' + w.lang) || g.node(langNode(w.lang)), 1, { from: wn.label, to: CD.langName(w.lang), why: 'a word of this language' }, 'word');
          return wn;
        });
        const l = g.link(ws[0], ws[1], 1, c, 'claim');
        l.labels[c.label] = (l.labels[c.label] || 0) + 1;
      });
      // regions -> their main haplogroups (samples in the scope's time window)
      const regNodes = g.nodes.filter(function (x) { return x.type === 'region'; });
      if (regNodes.length) {
        const S = await scopeSamples(s, 'scope');
        if (!S.missing) {
          const dim = hapDim(q.tree), ctx = S.ctx;
          const want = new Set(regNodes.map(function (x) { return x.key; }));
          const by = new Map();
          S.list.forEach(function (i) {
            const reg = regionOfRow(ctx, i);
            if (!want.has(reg)) return;
            const k = CD.keyOf(dim, i, ctx, 1);
            if (!k) return;
            let m = by.get(reg); if (!m) { m = new Map(); by.set(reg, m); }
            m.set(k, (m.get(k) || 0) + 1);
          });
          by.forEach(function (m, reg) {
            const rn = g.byId.get('r:' + reg);
            Array.from(m.entries()).sort(function (p, r) { return r[1] - p[1]; }).slice(0, HAPS_PER_REGION).forEach(function (e) {
              const hn = g.node({ id: 'h:' + e[0], key: e[0], label: treeName(q.tree).replace('-DNA', '') + ' ' + e[0], type: 'hap', color: dim.color(e[0], { level: 1 }), value: 0 });
              g.link(rn, hn, e[1], { from: rn.label, to: hn.label, why: nf(e[1]) + ' samples there', n: e[1] }, 'found');
            });
          });
        } else out.note.push('no haplogroups: ' + S.missing);
      }
      out.recKind = 'mixed';
      out.tree = q.tree;
      out.note.push('a language and a haplogroup in the same region are not a link between genes and words');
    }
    // node totals
    g.links.forEach(function (l) { g.nodes[l.s].value += l.w; g.nodes[l.t].value += l.w; });
    out.nodes = g.nodes; out.links = g.links;
    if (!out.missing && !g.links.length) out.missing = 'No links for these options.';
    return out;
  }

  function shapeLinks(B, o) {
    const out = { kind: 'links', what: B.what, unit: B.unit, recKind: B.recKind, missing: B.missing, note: (B.note || []).slice(), nodes: [], links: [], total: 0, empty: false,
      dimName: WHAT[B.what] ? WHAT[B.what].name : '', tree: B.tree, level: B.level, compared: B.compared, claims: B.claims, loops: B.loops };
    if (out.missing) return out;
    const minW = Math.max(1, Number(o.minW) || 1);
    let links = B.links.filter(function (l) { return l.w >= minW; });
    if (o.topN) links = links.slice().sort(function (a, b) { return b.w - a.w; }).slice(0, o.topN);
    const hidden = B.links.length - links.length;
    if (hidden) out.note.push(nf(hidden) + ' smaller link' + (hidden === 1 ? '' : 's') + ' hidden (Smallest link / Top N)');
    // nodes: the ones with a link left (chord + arc keep the scope's languages even without links)
    const keepAll = B.what === 'claims' || B.what === 'borrowed' || B.what === 'matches';
    const used = new Set();
    links.forEach(function (l) { used.add(l.s); used.add(l.t); });
    const map = new Map();
    B.nodes.forEach(function (n, i) {
      if (!keepAll && !used.has(i)) return;
      const c = Object.assign({}, n, { value: 0, deg: 0 });
      c.i = out.nodes.length;
      map.set(i, c.i);
      out.nodes.push(c);
    });
    out.links = links.map(function (l, j) {
      const c = Object.assign({}, l, { s: map.get(l.s), t: map.get(l.t), j: j });
      out.nodes[c.s].value += c.w; out.nodes[c.t].value += c.w;
      out.nodes[c.s].deg++; out.nodes[c.t].deg++;
      out.total += c.w;
      return c;
    });
    out.empty = !out.links.length;
    out.key = B.what + '|' + (B.tree || '') + '|' + (B.level || '') + '|' + out.nodes.map(function (n) { return n.id; }).join(',');
    return out;
  }
  // the piece behind data-n: { node } or { link }
  function item(t, n) {
    const N = t.nodes.length;
    if (n >= 0 && n < N) return { node: t.nodes[n] };
    if (n >= N && n < N + t.links.length) return { link: t.links[n - N] };
    return null;
  }
  function linkName(t, l) { return t.nodes[l.s].label + ' ⇄ ' + t.nodes[l.t].label; }
  function labelText(l) {
    const ks = Object.keys(l.labels || {});
    if (!ks.length) return '';
    return ks.map(function (k) { const L = MSU.words.claims.LABELS.find(function (x) { return x.id === k; }); return (L ? L.name : k) + ' ' + l.labels[k]; }).join(' · ');
  }
  function linkTip(t, l) {
    const a = t.nodes[l.s], b = t.nodes[l.t];
    let h = '<b>' + esc(a.label) + ' ⇄ ' + esc(b.label) + '</b><br>';
    if (t.what === 'matches') h += nf(l.w) + ' sound match' + (l.w === 1 ? '' : 'es') + (l.compared ? ' of ' + nf(l.compared) + ' meanings both have (' + pct(l.w, l.compared) + ')' : '');
    else if (t.what === 'regions') h += nf(l.w) + ' ' + treeName(t.tree) + ' haplogroup' + (l.w === 1 ? '' : 's') + ' (level ' + t.level + ') found in both: ' + esc(l.recs.slice(0, 6).map(function (x) { return x.hap; }).join(', ')) + (l.recs.length > 6 ? ' …' : '');
    else if (l.kind === 'claim') h += nf(l.w) + ' claim' + (l.w === 1 ? '' : 's') + (labelText(l) ? '<br>' + esc(labelText(l)) : '');
    else if (l.recs[0] && l.recs[0].why) h += esc(l.recs[0].why);
    h += '<br><span class="muted">' + pct(l.w, t.total) + ' of all · click = records</span>';
    return h;
  }
  function nodeTip(t, nd) {
    const mine = t.links.filter(function (l) { return l.s === nd.i || l.t === nd.i; }).sort(function (a, b) { return b.w - a.w; });
    let h = '<b>' + esc(nd.label) + '</b> <span class="muted">' + esc(TYPE_NAME[nd.type] || '') + '</span>';
    if (nd.meaning) h += '<br>"' + esc(nd.meaning) + '"';
    h += '<br>' + nf(mine.length) + ' link' + (mine.length === 1 ? '' : 's') + ', ' + nf(nd.value) + ' ' + esc(t.unit);
    mine.slice(0, 5).forEach(function (l) { const o = t.nodes[l.s === nd.i ? l.t : l.s]; h += '<br>· ' + esc(o.label) + ' ' + nf(l.w); });
    if (mine.length > 5) h += '<br>…';
    return h + '<br><span class="muted">Click = records</span>';
  }
  function sharedRow(x) {
    return el('div', { class: 'ch-r' }, el('b', null, x.hap), el('span', { class: 'muted' }, ' ' + regionName(x.ra) + ' ' + nf(x.a) + ' · ' + regionName(x.rb) + ' ' + nf(x.b) + ' samples'));
  }
  function whyRow(x) {
    if (x && x.a && x.b) return el('div', { class: 'ch-r' }, el('b', null, (x.a.script || x.a.translit) + ' ⇄ ' + (x.b.script || x.b.translit)),
      el('span', { class: 'muted' }, ' ' + CD.langName(x.a.lang) + ' / ' + CD.langName(x.b.lang) + ' · ' + (x.a.meaning || x.b.meaning || '') + ' · ' + x.label + ' · ' + x.confidence + '/5'));
    return el('div', { class: 'ch-r' }, el('b', null, x.from + ' ⇄ ' + x.to), el('span', { class: 'muted' }, ' ' + x.why));
  }
  function recordsFor(t, recs, title) {
    if (t.recKind === 'shared') return { title: title, list: recs, row: sharedRow };
    if (t.recKind === 'mixed') return { title: title, list: recs, row: whyRow };
    return { title: title, list: recs, kind: t.recKind };
  }

  MSU.charts.kind({
    id: 'links',
    defaults: { what: 'claims', label: '', tree: 'y', level: 1, minW: 1, topN: 0, labels: true },
    rows: ['what', 'label', 'tree', 'level', 'minW', 'topN', 'pins', 'labels'],
    controls: [
      { id: 'what', label: 'What', make: function (d, o, M, api) {
        return ui().select((d.whats || Object.keys(WHAT)).map(function (k) { return [k, WHAT[k].name]; }), o.what, function (v) { api.setOpt('what', v); api.refresh(); }, 'ch-what'); } },
      { id: 'label', label: 'Label', show: function (d, o) { return o.what === 'claims'; },
        make: function (d, o, M, api) { return ui().select([['', 'All labels']].concat(MSU.words.claims.LABELS.map(function (l) { return [l.id, l.name]; })), o.label, function (v) { api.setOpt('label', v); api.refresh(); }, 'ch-label'); } },
      { id: 'tree', label: 'Tree', show: function (d, o) { return o.what === 'regions' || o.what === 'mixed'; },
        make: function (d, o, M, api) { return ui().select([['y', 'Y-DNA'], ['mt', 'mtDNA']], o.tree, function (v) { api.setOpt('tree', v); api.refresh(); }, 'ch-tree'); } },
      { id: 'level', label: 'Haplogroup level', show: function (d, o) { return o.what === 'regions'; },
        make: function (d, o, M, api) { return ui().select([1, 2, 3, 4].map(function (n) { return [String(n), n === 1 ? '1 - main letter' : String(n)]; }), String(o.level), function (v) { api.setOpt('level', Number(v)); api.refresh(); }, 'ch-level', 'Two regions are linked by every haplogroup (at this level) found in both'); } },
      { id: 'minW', label: 'Smallest link', make: function (d, o, M, api) { return ui().num(o.minW, 1, 1000, 1, function (v) { api.setOpt('minW', v); api.refresh(true); }, 'ch-minw', 'hide links smaller than this'); } },
      { id: 'pins', label: 'Pins', show: function (d) { return d.id === 'network'; },
        make: function (d, o, M, api) {
          return el('span', { class: 'ch-inl' }, el('button', { class: 'btn small', id: 'ch-unpin', onclick: function () { if (MSU.connections.unpinAll()) api.redraw(); } }, 'Release all'),
            el('span', { class: 'muted' }, ' drag = pin, double-click = release'));
        } },
    ],
    fix: function (o, d) {
      const ok = d.whats || Object.keys(WHAT);
      if (ok.indexOf(o.what) < 0) o.what = ok[0];
      if (o.tree !== 'mt') o.tree = 'y';
      o.level = MSU.clamp(Math.round(Number(o.level) || 1), 1, 4);
      o.minW = MSU.clamp(Math.round(Number(o.minW) || 1), 1, 1000);
      if (o.label && !MSU.words.claims.LABELS.some(function (l) { return l.id === o.label; })) o.label = '';
    },
    query: function (o) { return { what: o.what, label: o.what === 'claims' ? o.label : '', tree: o.what === 'regions' || o.what === 'mixed' ? o.tree : '', level: o.what === 'regions' ? o.level : 1 }; },
    build: buildLinks,
    shape: shapeLinks,
    lit: function (t, n) {
      const x = item(t, n);
      if (!x) return null;
      const N = t.nodes.length, on = new Set();
      if (x.link) { on.add(n); on.add(x.link.s); on.add(x.link.t); return on; }
      on.add(n);
      t.links.forEach(function (l, j) { if (l.s === n || l.t === n) { on.add(N + j); on.add(l.s); on.add(l.t); } });
      return on;
    },
    tip: function (t, n) { const x = item(t, n); return !x ? '' : x.link ? linkTip(t, x.link) : nodeTip(t, x.node); },
    records: function (t, n) {
      const x = item(t, n);
      if (!x) return null;
      if (x.link) return recordsFor(t, x.link.recs, linkName(t, x.link));
      const seen = new Set(), recs = [];
      t.links.forEach(function (l) { if (l.s !== n && l.t !== n) return; l.recs.forEach(function (r) { if (!seen.has(r)) { seen.add(r); recs.push(r); } }); });
      return recordsFor(t, recs, x.node.label + ' - all its links');
    },
    table: function (t) {
      const N = t.nodes.length;
      const rows = t.links.map(function (l, j) { return { l: l, j: j }; }).sort(function (a, b) { return b.l.w - a.l.w; }).map(function (x) {
        const a = t.nodes[x.l.s], b = t.nodes[x.l.t];
        return { n: N + x.j, color: a.color, cells: [a.label + ' ⇄ ' + b.label, (TYPE_NAME[a.type] || '') + ' – ' + (TYPE_NAME[b.type] || ''), nf(x.l.w), pct(x.l.w, t.total)] };
      });
      return { head: ['Link', 'Between', t.unit.charAt(0).toUpperCase() + t.unit.slice(1), '% of all'], num: [2, 3], rows: rows, foot: ['Total (' + nf(t.links.length) + ' links, ' + nf(N) + ' nodes)', '', nf(t.total), '100%'], totalCol: 2,
        note: t.what === 'regions' ? 'A link = the haplogroups found in both regions (each counted once per pair).' : t.what === 'matches' ? 'Each pair of languages once.' : '' };
    },
    title: function (d, t) { return d.name + ': ' + (t.dimName || '') + (t.what === 'regions' ? ' (' + treeName(t.tree) + ', level ' + t.level + ')' : ''); },
    foot: function (t) { return nf(t.nodes.length) + ' nodes, ' + nf(t.links.length) + ' links, ' + nf(t.total) + ' ' + t.unit; },
    whatText: function (o) {
      return {
        claims: 'Your word claims between the scope\'s languages: a thicker band = more claims. A claim is your idea with its label and source - not a proven link.',
        borrowed: 'Only the claims you labelled Borrowed: which language took words from which (or both from a third).',
        matches: 'Sound matches between every two scope languages (same first two consonant classes, Words → Check). Some matches always happen by chance - the Chance histogram shows how many.',
        regions: 'Two regions are joined by every haplogroup found in both (AADR samples in the scope\'s time window). Sharing a haplogroup is a reason to look closer, not proof of a move.',
        mixed: 'Words, languages, regions and haplogroups in one picture: claims join words, words join their language, a language joins the region where it is spoken today, a region its main haplogroups. Genes and languages are separate layers.',
      }[o.what] || '';
    },
    help: function (d) { return 'Hover = the numbers (Highlight lights up the links). Click = the records.' + (d.id === 'network' ? ' Drag a node = move + pin it; double-click = release it.' : ''); },
  });

  // ================================================================ kind 'genelang' (genes vs languages per region)
  // v19: Area "West Africa" = six rough boxes inside West Africa instead of the 8 world regions (Nigeria in two: the south
  // with Yoruba, Igbo, Edo, Efik, Izon, Tiv and the north with Hausa, Fulfulde, Kanuri). Checked in this order, first match
  // wins; box = [west lon, south lat, east lon, north lat]; spot = [lat, lon] for the pie.
  const WEST_AFRICA = {
    id: 'west_africa', name: 'West Africa', box: [-18, 2, 19, 21],
    areas: [
      { id: 'wa_atlantic', name: 'Atlantic coast (Senegal - Liberia)', spot: [11.5, -12.5], test: function (la, lo) { return lo < -7.5; } },
      { id: 'wa_guinea', name: 'Gulf of Guinea (Côte d\'Ivoire - Benin)', spot: [7.6, -1.5], test: function (la, lo) { return lo < 2.8 && la < 11; } },
      { id: 'wa_sahel', name: 'Sahel (Mali, Burkina Faso, west Niger)', spot: [15, -2], test: function (la, lo) { return lo < 4 && la >= 11; } },
      { id: 'wa_cameroon_chad', name: 'Cameroon + Chad', spot: [7, 14.5], test: function (la, lo) { return lo >= 14.7 || (lo >= 9.8 && la < 9); } },
      { id: 'wa_nigeria_south', name: 'Southern Nigeria', spot: [6.4, 6.6], test: function (la, lo) { return la < 9; } },
      { id: 'wa_nigeria_north', name: 'Northern Nigeria + Niger', spot: [12.2, 9.5], test: function () { return true; } },
    ],
    areaOf: function (lat, lon) {
      lat = Number(lat); lon = Number(lon);
      if (!isFinite(lat) || !isFinite(lon)) return '';
      const b = WEST_AFRICA.box;
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) return '';
      const a = WEST_AFRICA.areas.find(function (x) { return x.test(lat, lon); });
      return a ? a.id : '';
    },
  };
  const AREA_LIST = [['world', 'The world (8 regions)'], ['west_africa', 'West Africa (6 areas, Nigeria in two)']];
  function areaFn(area) { return area === 'west_africa' ? WEST_AFRICA.areaOf : function (lat, lon) { return MSU.scope.regionOf(lat, lon); }; }
  function unitsOf(area) { return area === 'west_africa' ? WEST_AFRICA.areas : regionsList(); }
  const MIN_SAMPLES = 5;
  const PARTS = 5;
  const WHEN = [['r2000', 'Last 2,000 years + present-day (closer to today\'s languages)'], ['r500', 'Last 500 years + present-day'], ['scope', 'The scope\'s time window']];
  function overlap(a, b) { let s = 0; a.forEach(function (v, k) { const w = b.get(k); if (w) s += Math.min(v, w); }); return s; }
  function shares(m) { let t = 0; m.forEach(function (v) { t += v; }); const out = new Map(); m.forEach(function (v, k) { out.set(k, t ? v / t : 0); }); return out; }
  function pearson(x, y) {
    const n = x.length;
    if (n < 3) return null;
    const mx = x.reduce(function (a, b) { return a + b; }, 0) / n, my = y.reduce(function (a, b) { return a + b; }, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) * (x[i] - mx); syy += (y[i] - my) * (y[i] - my); }
    return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
  }
  function familyName(id) { if (id === '__iso') return 'Isolates (no family)'; const g = MSU.data.glottolog(id); return g ? g.name : id; }
  function familyColor(id) { return id === '__iso' ? CD.otherColor() : MSU.palettes.colorFor('family', id); }

  async function buildGeneLang(q) {
    const area = q.area === 'west_africa' ? 'west_africa' : 'world'; // v19
    const where = areaFn(area);
    const out = { kind: 'genelang', missing: '', note: [], q: q, tree: q.tree, level: q.level, when: q.when, area: area };
    const glot = MSU.data.get('glottolog');
    if (!glot) { out.missing = 'Glottolog is not loaded.'; return out; }
    const S = await scopeSamples(q.scope, q.when);
    if (S.missing) { out.missing = S.missing; return out; }
    const dim = hapDim(q.tree), ctx = S.ctx;
    const G = new Map(), L = new Map(), recs = new Map();
    let noHap = 0;
    S.list.forEach(function (i) {
      const row = ctx.set.rows[i];
      const reg = where(row[ctx.cols.lat], row[ctx.cols.lon]) || '';
      if (!reg) return;
      const k = CD.keyOf(dim, i, ctx, q.level);
      if (!k) { noHap++; return; }
      let m = G.get(reg); if (!m) { m = new Map(); G.set(reg, m); recs.set(reg, []); }
      m.set(k, (m.get(k) || 0) + 1);
      recs.get(reg).push(i);
    });
    const c = function (n) { return glot.columns.indexOf(n); };
    const iLevel = c('level'), iLat = c('lat'), iLon = c('lon'), iFam = c('family');
    glot.rows.forEach(function (r) {
      if (r[iLevel] !== 'language' || r[iLat] === null || r[iLat] === '' || r[iLon] === null || r[iLon] === '') return;
      const reg = where(Number(r[iLat]), Number(r[iLon]));
      if (!reg) return;
      const f = r[iFam] || '__iso';
      let m = L.get(reg); if (!m) { m = new Map(); L.set(reg, m); }
      m.set(f, (m.get(f) || 0) + 1);
    });
    const regs = [];
    const left = [];
    unitsOf(area).forEach(function (R) {
      const g = G.get(R.id), l = L.get(R.id);
      const ng = g ? Array.from(g.values()).reduce(function (a, b) { return a + b; }, 0) : 0;
      const nl = l ? Array.from(l.values()).reduce(function (a, b) { return a + b; }, 0) : 0;
      if (ng < MIN_SAMPLES || !nl) { left.push(R.name + ' (' + nf(ng) + ' samples, ' + nf(nl) + ' languages)'); return; }
      regs.push({ id: R.id, name: R.name, ng: ng, nl: nl, g: g, l: l, gs: shares(g), ls: shares(l), recs: recs.get(R.id), spot: R.spot || null });
    });
    // similarity of every two regions, in genes and in languages (the overlap of their shares, 0..1)
    const gx = [], lx = [];
    regs.forEach(function (A) { A.sim = {}; });
    for (let x = 0; x < regs.length; x++) {
      for (let y = x + 1; y < regs.length; y++) {
        const A = regs[x], B = regs[y];
        const gs = overlap(A.gs, B.gs), ls = overlap(A.ls, B.ls);
        A.sim[B.id] = { g: gs, l: ls }; B.sim[A.id] = { g: gs, l: ls };
        gx.push(gs); lx.push(ls);
      }
    }
    regs.forEach(function (A) {
      const ks = Object.keys(A.sim);
      if (!ks.length) { A.score = null; return; }
      const d = ks.reduce(function (s, k) { return s + Math.abs(A.sim[k].g - A.sim[k].l); }, 0) / ks.length;
      A.score = 1 - d;
    });
    // v17: your languages (the scope's) in each region, by their line (Latin → Romance in Europe)
    const sc = q.scope || MSU.scope.get();
    const mineBy = new Map();
    (sc.languages || []).forEach(function (id) {
      const d = MSU.sources.language(id);
      if (!d) return;
      const g = MSU.data.glottolog(d.glottocode);
      const lat = g && g.lat !== null && g.lat !== undefined ? Number(g.lat) : d.place ? d.place[1] : null;
      const lon = g && g.lon !== null && g.lon !== undefined ? Number(g.lon) : d.place ? d.place[0] : null;
      if (lat === null || lon === null || isNaN(lat) || isNaN(lon)) return;
      const reg = where(lat, lon);
      if (!reg) return;
      const line = (MSU.langs && MSU.langs.lineName(id)) || d.family || 'Other';
      const fam = g && g.family ? g.family : '';
      let m = mineBy.get(reg); if (!m) { m = new Map(); mineBy.set(reg, m); }
      let e = m.get(line); if (!e) { e = { line: line, family: fam, langs: [] }; m.set(line, e); }
      e.langs.push({ id: id, name: d.name, lat: lat, lon: lon });
    });
    regs.forEach(function (R) { const m = mineBy.get(R.id); R.mine = m ? Array.from(m.values()).sort(function (a, b) { return b.langs.length - a.langs.length || a.line.localeCompare(b.line); }) : []; });
    // v19: your languages in an area that has too few samples still show on the language map (no pie, no score)
    const shown = new Set(regs.map(function (R) { return R.id; }));
    out.mineOut = [];
    mineBy.forEach(function (m, reg) { if (!shown.has(reg)) m.forEach(function (e) { out.mineOut.push(Object.assign({ area: reg }, e)); }); });
    out.regs = regs;
    out.r = pearson(gx, lx);
    out.left = left;
    out.noHap = noHap;
    out.tree = q.tree; out.level = q.level; out.when = q.when;
    if (left.length) out.note.push('left out (fewer than ' + MIN_SAMPLES + ' samples or no languages): ' + left.join(', '));
    if (regs.length < 2) out.missing = 'Fewer than two ' + (area === 'west_africa' ? 'West African areas' : 'regions') + ' have both samples (' + MIN_SAMPLES + '+) and languages - widen the time window' +
      (area === 'west_africa' ? ' (Samples from: the scope\'s time window, with the scope\'s time range wide open).' : '.');
    return out;
  }
  function partsOf(shareMap, countMap, colorOf, nameOf) {
    const all = Array.from(countMap.entries()).sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); });
    const top = all.slice(0, PARTS).map(function (e) { return { key: e[0], label: nameOf(e[0]), n: e[1], share: shareMap.get(e[0]), color: colorOf(e[0]) }; });
    const rest = all.slice(PARTS);
    if (rest.length) {
      const n = rest.reduce(function (s, e) { return s + e[1]; }, 0);
      top.push({ key: '__other', label: 'Other (' + rest.length + ')', n: n, share: rest.reduce(function (s, e) { return s + shareMap.get(e[0]); }, 0), color: CD.otherColor() });
    }
    return top;
  }
  function shapeGeneLang(B, o) {
    const out = { kind: 'genelang', unit: 'samples', missing: B.missing, note: (B.note || []).slice(), total: 0, empty: false, regs: [], layout: o.layout, tree: B.tree, level: B.level, when: B.when, r: B.r,
      dimName: treeName(B.tree) + ' vs language families', area: B.area || 'world', // v19
      fit: B.area === 'west_africa' ? WEST_AFRICA.box : null,
      mineOut: (B.mineOut || []).map(function (e) { return { line: e.line, area: e.area, color: e.family ? familyColor(e.family) : CD.otherColor(), langs: e.langs.slice() }; }) };
    if (out.missing) return out;
    const dim = hapDim(B.tree);
    out.regs = B.regs.map(function (R) {
      out.total += R.ng;
      return { id: R.id, name: R.name, ng: R.ng, nl: R.nl, score: R.score, sim: R.sim, recs: R.recs, spot: R.spot || null,
        mine: (R.mine || []).map(function (e) { return { line: e.line, color: e.family ? familyColor(e.family) : CD.otherColor(), langs: e.langs.slice() }; }), // v17
        hap: partsOf(R.gs, R.g, function (k) { return dim.color(k, { level: B.level }); }, function (k) { return k; }),
        fam: partsOf(R.ls, R.l, familyColor, familyName) };
    });
    const sc = out.regs.filter(function (R) { return R.score !== null; }).map(function (R) { return R.score; });
    out.mean = sc.length ? sc.reduce(function (a, b) { return a + b; }, 0) / sc.length : null;
    out.empty = !out.regs.length;
    out.note.push('match score: 100% = genes and languages tie the region to the others equally strongly');
    if (out.area === 'west_africa') out.note.push('West Africa: six rough areas (Nigeria in two). Few ancient samples come from here - most are present-day people, so the genes side is thin');
    if (out.mineOut.length) out.note.push('your languages in areas with too few samples: ' + out.mineOut.map(function (e) { return e.langs.map(function (l) { return l.name; }).join(', ') + ' (' + regionName(e.area) + ')'; }).join('; '));
    if (B.r !== null && B.r !== undefined) out.note.push('genes vs languages over all region pairs: r = ' + B.r.toFixed(2));
    return out;
  }
  function pctS(v) { return v === null || v === undefined ? '–' : Math.round(v * 100) + '%'; }
  function regionTip(t, R) {
    let h = '<b>' + esc(R.name) + '</b> · match score <b>' + pctS(R.score) + '</b>';
    h += '<br>Genes: ' + nf(R.ng) + ' samples - ' + R.hap.slice(0, 3).map(function (p) { return esc(p.label) + ' ' + pctS(p.share); }).join(', ');
    h += '<br>Languages: ' + nf(R.nl) + ' - ' + R.fam.slice(0, 3).map(function (p) { return esc(p.label) + ' ' + pctS(p.share); }).join(', ');
    if (R.mine && R.mine.length) h += '<br>Your languages here: ' + R.mine.map(function (e) { return esc(e.line) + ' (' + e.langs.map(function (l) { return esc(l.name); }).join(', ') + ')'; }).join('; ');
    const closest = function (k) { return Object.keys(R.sim).sort(function (a, b) { return R.sim[b][k] - R.sim[a][k]; })[0]; };
    const cg = closest('g'), cl = closest('l');
    if (cg) h += '<br><span class="muted">Closest in genes: ' + esc(regionName(cg)) + ' (' + pctS(R.sim[cg].g) + '); in languages: ' + esc(regionName(cl)) + ' (' + pctS(R.sim[cl].l) + ')</span>';
    return h + '<br><span class="muted">Click = the shares in the records</span>';
  }
  function partRow(x) {
    return el('div', { class: 'ch-r' }, el('i', { class: 'ch-sw', style: 'background:' + x.color }), el('b', null, x.label), el('span', { class: 'muted' }, ' ' + x.what + ' · ' + nf(x.n) + ' · ' + pctS(x.share)));
  }
  MSU.charts.kind({
    id: 'genelang',
    defaults: { tree: 'y', level: 1, when: 'r2000', layout: 'side', labels: true, area: 'world' },
    rows: ['area', 'tree', 'level', 'when', 'layout', 'labels'],
    controls: [
      { id: 'area', label: 'Area', make: function (d, o, M, api) { return ui().select(AREA_LIST, o.area, function (v) { api.setOpt('area', v); api.refresh(); }, 'ch-area', 'West Africa: six areas, Nigeria in two (south / north) - with the Nigerian languages as dots'); } }, // v19
      { id: 'tree', label: 'Genes', make: function (d, o, M, api) { return ui().select([['y', 'Y-DNA haplogroups'], ['mt', 'mtDNA haplogroups']], o.tree, function (v) { api.setOpt('tree', v); api.refresh(); }, 'ch-tree'); } },
      { id: 'level', label: 'Haplogroup level', make: function (d, o, M, api) { return ui().select([1, 2, 3].map(function (n) { return [String(n), n === 1 ? '1 - main letter' : String(n)]; }), String(o.level), function (v) { api.setOpt('level', Number(v)); api.refresh(); }, 'ch-level'); } },
      { id: 'when', label: 'Samples from', make: function (d, o, M, api) { return ui().select(WHEN, o.when, function (v) { api.setOpt('when', v); api.refresh(); }, 'ch-when', 'Languages are where they are spoken today - recent samples compare more fairly'); } },
      { id: 'layout', label: 'Maps', make: function (d, o, M, api) { return ui().select([['side', 'Side by side'], ['overlay', 'Overlaid (inner = genes, ring = languages)']], o.layout, function (v) { api.setOpt('layout', v); api.redraw(); }, 'ch-layout'); } },
    ],
    fix: function (o) {
      if (o.tree !== 'mt') o.tree = 'y';
      o.level = MSU.clamp(Math.round(Number(o.level) || 1), 1, 3);
      if (!WHEN.some(function (w) { return w[0] === o.when; })) o.when = 'r2000';
      if (o.layout !== 'overlay') o.layout = 'side';
      if (o.area !== 'west_africa') o.area = 'world'; // v19
    },
    query: function (o) { return { tree: o.tree, level: o.level, when: o.when, area: o.area === 'west_africa' ? 'west_africa' : 'world' }; },
    build: buildGeneLang,
    shape: shapeGeneLang,
    tip: function (t, n) { const R = t.regs[n]; return R ? regionTip(t, R) : ''; },
    glowKey: function (t, n) { const R = t.regs && t.regs[n]; return R && t.area !== 'west_africa' ? 'region:' + R.id : ''; }, // v18 (v19: West Africa's areas are not map regions)
    records: function (t, n) {
      const R = t.regs[n];
      if (!R) return null;
      const list = R.hap.map(function (p) { return Object.assign({ what: treeName(t.tree) + ' haplogroup' }, p); }).concat(R.fam.map(function (p) { return Object.assign({ what: 'language family' }, p); }))
        .concat((R.mine || []).map(function (e) { return { label: e.line, color: e.color, what: 'your languages: ' + e.langs.map(function (l) { return l.name; }).join(', '), n: e.langs.length, share: null }; })); // v17
      return { title: R.name + ' - genes and languages (match score ' + pctS(R.score) + ')', list: list, row: partRow };
    },
    table: function (t) {
      const rows = t.regs.map(function (R, i) {
        return { n: i, color: MSU.palettes.colorFor('region', R.id), cells: [R.name, nf(R.ng), R.hap[0] ? R.hap[0].label + ' ' + pctS(R.hap[0].share) : '–', nf(R.nl), R.fam[0] ? R.fam[0].label + ' ' + pctS(R.fam[0].share) : '–', pctS(R.score),
          (R.mine || []).map(function (e) { return e.line + ' (' + e.langs.length + ')'; }).join(', ') || '–'] };
      });
      return { head: ['Region', 'Samples', 'Main haplogroup', 'Languages', 'Main family', 'Match score', 'Your languages'], num: [1, 3, 5], rows: rows,
        foot: ['Total', nf(t.total), '', nf(t.regs.reduce(function (s, R) { return s + R.nl; }, 0)), '', 'average ' + pctS(t.mean), nf(t.regs.reduce(function (s, R) { return s + (R.mine || []).reduce(function (a, e) { return a + e.langs.length; }, 0); }, 0))], totalCol: 1,
        note: 'Match score: for every other region, how much this one shares with it in haplogroups and in language families (the overlap of their shares); 100% minus the average difference.' };
    },
    title: function (d, t) { return 'Genes vs languages' + (t.area === 'west_africa' ? ' in West Africa' : '') + ': ' + treeName(t.tree) + ' haplogroups (level ' + t.level + ') and language families'; },
    foot: function (t) { return nf(t.regs.length) + (t.area === 'west_africa' ? ' areas, ' : ' regions, ') + nf(t.total) + ' samples, average match score ' + pctS(t.mean) + (t.r !== null && t.r !== undefined ? ', r = ' + t.r.toFixed(2) : ''); },
    whatText: function (o) {
      return 'Left: the main haplogroups of each region (ancient DNA samples, ' + (WHEN.find(function (w) { return w[0] === o.when; }) || WHEN[0])[1].toLowerCase() + '). Right: the language families spoken there today (Glottolog). ' +
        'The score under each region: do genes and languages tie it to the other regions in the same way? Genes and languages are separate layers - a high score does not mean these people spoke these languages.' +
        (o.area === 'west_africa' ? ' West Africa (v19): six rough areas instead of the world regions - Nigeria in two (the south: Yoruba, Igbo, Edo, Efik, Izon, Tiv; the north: Hausa, Fulfulde, Kanuri). Your languages are the ringed dots with their names.' : '');
    },
    help: function () { return 'Hover a region = its shares and score. Click = the shares in the records. Regions are rough boxes; a region needs ' + MIN_SAMPLES + '+ samples and at least one language.'; },
  });

  // ================================================================ the Network's node positions + pins (kept per graph)
  const NET = { pos: new Map(), pins: null };
  function pinStore() {
    if (!NET.pins) { NET.pins = {}; const s = MSU.settings.get('netpins'); if (s && typeof s === 'object') NET.pins = JSON.parse(JSON.stringify(s)); }
    return NET.pins;
  }
  MSU.connections = {
    WHAT: WHAT, MIN_SAMPLES: MIN_SAMPLES, WEST_AFRICA: WEST_AFRICA, // v19
    buildLinks: buildLinks, shapeLinks: shapeLinks, buildGeneLang: buildGeneLang, shapeGeneLang: shapeGeneLang,
    // positions as 0..1 of the drawing box, per graph key
    positions: function (key) { let m = NET.pos.get(key); if (!m) { m = new Map(); NET.pos.set(key, m); if (NET.pos.size > 20) NET.pos.delete(NET.pos.keys().next().value); } return m; },
    pins: function (key) { const p = pinStore(); return p[key] || {}; },
    pin: function (key, id, x, y) { const p = pinStore(); p[key] = p[key] || {}; p[key][id] = [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]; savePins(); },
    unpin: function (key, id) { const p = pinStore(); if (p[key] && p[key][id]) { delete p[key][id]; if (!Object.keys(p[key]).length) delete p[key]; savePins(); return true; } return false; },
    // the self test puts E's pins back exactly as they were
    restorePins: function (saved) { clearTimeout(pinTimer); NET.pins = saved && typeof saved === 'object' ? JSON.parse(JSON.stringify(saved)) : {}; NET.pos.clear(); MSU.settings.set('netpins', saved || null); },
    unpinAll: function () { const p = pinStore(); const had = Object.keys(p).length > 0; NET.pins = {}; savePins(); NET.pos.clear(); return had || true; },
    // a made-up graph for the self test / benchmark: n nodes, about 1.4 links per node
    demoGraph: function (n, seed) {
      const rnd = MSU.rng(seed || 5);
      const types = ['lang', 'word', 'region', 'hap'];
      const nodes = [], links = [];
      for (let i = 0; i < n; i++) nodes.push({ id: 'd' + i, key: 'd' + i, label: 'Node ' + i, type: types[i % 4], color: MSU.palettes.color(i % 10), value: 0 });
      const seen = new Set();
      for (let i = 1; i < n; i++) {
        const j = Math.floor(rnd() * i);
        links.push({ s: j, t: i, w: 1 + Math.floor(rnd() * 5), recs: [], kind: 'demo', labels: {} }); seen.add(j + '|' + i);
        if (rnd() < 0.4) { const k = Math.floor(rnd() * n); const a = Math.min(i, k), b = Math.max(i, k); if (a !== b && !seen.has(a + '|' + b)) { seen.add(a + '|' + b); links.push({ s: a, t: b, w: 1 + Math.floor(rnd() * 3), recs: [], kind: 'demo', labels: {} }); } }
      }
      return { kind: 'links', what: 'mixed', missing: '', note: [], nodes: nodes, links: links, unit: 'links', recKind: 'mixed' };
    },
  };
  let pinTimer = 0;
  function savePins() { clearTimeout(pinTimer); pinTimer = setTimeout(function () { MSU.settings.set('netpins', JSON.parse(JSON.stringify(NET.pins || {}))); }, 300); } // a copy: settings.set skips the same object
})();
