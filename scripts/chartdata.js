// MeeStory U - chartdata.js: what the charts count (MeeStory U v07). No drawing here.
//   MSU.chartdata.build(q) -> a table { cats, series, values[c][s], recs[c][s], den[c][s], unit, note ... }
//     q = { measure, dim, series, level, with, scope, filters: [{ dim, key, level }] }
//   MSU.chartdata.shape(table, o) -> the same table after Show as / Top N / Other / Only parts above N % / sort
// Measures: samples, share (haplogroup share), words, claims, matches, chance (chance score), pairs (v09: every pair of
//           scope languages - the language x language heatmap).
// Dims: region, country, population, era, hapY, hapMt, language, langB (v09), family, cgroup (concept group), concept,
//       wsource, label, confidence, csource, pair.
// The same value gets the same colour as on the map (palettes.colorFor with the map's groups).
(function () {
  'use strict';
  const MSU = window.MSU;
  const OTHER = '__other';

  function nf(n) { return Math.round(n).toLocaleString('en-US'); }
  function noValue(v) { return MSU.trees && MSU.trees.noValue ? MSU.trees.noValue(v) : (!v || /^(n\/?a\b|na$|\.\.|unknown|none|-+$|\?)/i.test(String(v).trim())); }
  function langName(id) { const l = MSU.sources.language(id); return l ? l.name : id; }
  function otherColor() { return MSU.map && MSU.map.colors ? MSU.map.colors().other : '#8A909B'; }
  function hash(s) { let h = 0; s = String(s); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }

  // ---------------------------------------------------------------- concept groups (a rough built-in list - E can ask for changes)
  const GROUPS = [
    ['body', 'Body', 'eye ear nose mouth tooth teeth tongue lip head hair face neck hand arm finger thumb leg foot knee belly stomach heart liver blood bone skin breast back shoulder nail navel horn tail feather wing claw chin cheek forehead brain beard elbow hip thigh lung kidney intestine bowels guts body sweat tear tears urine saliva spit vein wound eyebrow eyelid palm heel toe buttocks penis vagina womb flesh fat'],
    ['people', 'People + family', 'man woman child person father mother brother sister son daughter husband wife name friend king chief people baby boy girl grandfather grandmother uncle aunt family guest stranger enemy slave master god priest doctor thief old_man elder twin orphan widow neighbour neighbor'],
    ['animals', 'Animals', 'dog cat fish bird snake louse cow goat sheep pig horse chicken hen cock rooster egg animal ant fly mosquito worm elephant lion leopard monkey rat mouse frog crocodile tortoise turtle bee spider bat deer wolf bear fox duck pigeon crow owl eagle vulture hawk insect termite butterfly crab shell camel donkey buffalo hyena squirrel rabbit hare lizard scorpion meat_animal'],
    ['plants', 'Plants + food', 'tree leaf root bark seed flower fruit grass wood stick salt meat bread rice food milk oil honey corn maize millet yam cassava banana bean beans onion pepper wine beer soup flour sugar plant forest thorn branch palm_tree kola nut cotton tobacco'],
    ['nature', 'Nature + sky', 'sun moon star water rain river sea lake stone rock sand earth soil ground mountain hill fire smoke ash ashes cloud wind sky night day dust ice snow lightning thunder fog mist rainbow shadow island valley cave field world light darkness flood wave spring well'],
    ['numbers', 'Numbers', 'one two three four five six seven eight nine ten twenty hundred thousand first second half number'],
    ['qualities', 'Colours + qualities', 'red black white green yellow blue big small little long short new old good bad hot warm cold full dry wet heavy light_weight round sharp blunt straight thick thin wide narrow far near deep sweet bitter sour rotten clean dirty strong weak true right left young beautiful ugly smooth rough soft hard fast slow many few'],
    ['actions', 'Actions + senses', 'eat drink bite see hear know sleep die kill swim fly walk come give say sing lie sit stand burn cook wash laugh cry weep think fear fall hit cut split stab scratch dig blow breathe vomit suck smell hunt fight throw tie sew count play dance work buy sell steal pull push hold take carry bring go run jump rise climb bend turn squeeze rub wipe pour flow freeze swell grow live speak tell call ask answer love want write read learn teach open close build sow plant fish_v hide find lose begin end finish wait'],
    ['things', 'Things + home', 'house rope knife pot road village door bed clothes cloth hat shoe shoes boat canoe spear bow arrow axe hoe drum mat basket roof wall fence box bag needle thread string money market town city iron gold silver copper tool gun ring bridge path bowl cup spoon plate'],
    ['small', 'Small words', 'i me you thou we they he she it this that who what where when how not all many some other here there and with if because yes no'],
    ['time', 'Time', 'year month week today tomorrow yesterday morning evening noon time season dry_season rainy_season hour now always never'],
  ];
  const GROUP_OF = new Map();
  GROUPS.forEach(function (g) { g[2].split(/\s+/).forEach(function (w) { if (w && !GROUP_OF.has(w)) GROUP_OF.set(w.replace(/_/g, ' '), g[0]); }); });
  const GROUP_NAME = { other: 'Other meanings' };
  GROUPS.forEach(function (g) { GROUP_NAME[g[0]] = g[1]; });
  const GROUP_ORDER = GROUPS.map(function (g) { return g[0]; }).concat(['other']);
  function conceptGroup(name) {
    let t = String(name || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z\s'-]/g, ' ').trim();
    if (!t) return 'other';
    t = t.replace(/^(to|the|a|an)\s+/, '');
    if (GROUP_OF.has(t)) return GROUP_OF.get(t);
    const parts = t.split(/[\s-]+/);
    for (const p of parts) if (GROUP_OF.has(p)) return GROUP_OF.get(p);
    // plural / -ing forms
    for (const p of parts) {
      const s = p.replace(/(ies)$/, 'y').replace(/(es|s|ing)$/, '');
      if (GROUP_OF.has(s)) return GROUP_OF.get(s);
    }
    return 'other';
  }

  // ---------------------------------------------------------------- the scope (a chart may hold its own copy = Lock)
  function inTime(s, lo, hi) {
    if (s.fromBP === null && s.toBP === null) return true;
    if (lo === null || lo === undefined) return false;
    const h = hi === null || hi === undefined ? lo : hi;
    return (s.fromBP === null || lo <= s.fromBP) && (s.toBP === null || h >= s.toBP);
  }

  // ---------------------------------------------------------------- haplogroup levels
  // level 1 = the main letter (the map's colours); level k = the first k parts of the ISOGG name (R1b1a -> R, R1, R1b, R1b1 ...)
  function hapName(kind, set, i, cols) {
    const r = set.rows[i];
    if (kind === 'y') {
      const iso = r[cols.y_isogg], t = r[cols.y];
      if (!noValue(iso)) return String(iso).trim();
      return noValue(t) ? '' : String(t).trim();
    }
    const m = r[cols.mt];
    return noValue(m) ? '' : String(m).trim();
  }
  function hapKey(kind, name, level) {
    if (!name) return '';
    const top = MSU.map ? (kind === 'y' ? MSU.map.topY(name) : MSU.map.topMt(name)) : name.charAt(0).toUpperCase();
    if (!top) return '';
    if (level <= 1) return top;
    const clean = name.replace(/[*~?]+/g, '').split(/[\s,;/(]+/)[0];
    if (clean.indexOf('-') > 0) return clean; // a terminal SNP name (R-M269) cannot be split into levels
    const parts = clean.match(/^[A-Z]+|\d+|[a-z]+|'[^\s]*/g) || [clean];
    let key = parts.slice(0, Math.max(1, level)).join('');
    if (key.indexOf(top) !== 0) key = top + ' ' + key;
    return key;
  }
  function hapColor(kind, key, level) {
    const top = key.split(/[\s0-9a-z'-]/)[0] || key.charAt(0);
    const base = MSU.palettes.colorFor(kind === 'y' ? 'y_top' : 'mt_top', top);
    if (level <= 1) return base;
    return MSU.palettes.variation(base, Math.min(4, level - 1) * 0.6, hash(key) % 7);
  }

  // ---------------------------------------------------------------- dims
  // key(rec, ctx) -> string ('' = no value: not counted, reported in the note)
  const ERA_PRESENT = 'present';
  const DIMS = {
    region: { name: 'Region', kinds: ['samples', 'share'], drill: 'country', order: 'value',
      key: function (i, c) { const r = c.set.rows[i]; return MSU.scope.regionOf(r[c.cols.lat], r[c.cols.lon]) || ''; },
      label: function (k) { const r = MSU.scope.REGIONS.find(function (x) { return x.id === k; }); return r ? r.name : k; },
      color: function (k) { return MSU.palettes.colorFor('region', k); } },
    country: { name: 'Country', kinds: ['samples', 'share'], drill: 'population', order: 'value',
      key: function (i, c) { return String(c.set.rows[i][c.cols.country] || '').trim(); },
      color: function (k) { return MSU.palettes.colorFor('country', k); } },
    population: { name: 'Population', kinds: ['samples', 'share'], order: 'value',
      key: function (i, c) { return String(c.set.rows[i][c.cols.group] || '').trim(); },
      color: function (k) { return MSU.palettes.colorFor('population', k); } },
    era: { name: 'Era (time step)', kinds: ['samples', 'share'], drill: 'region', order: 'natural',
      key: function (i, c) {
        const r = c.set.rows[i];
        if (r[c.cols.modern] || r[c.cols.bp] === 0) return ERA_PRESENT;
        const bp = r[c.cols.bp];
        if (bp === null || bp === undefined) return '';
        const b = MSU.journey ? MSU.journey.binOf(bp) : -1;
        return b < 0 ? (bp > 50000 ? 'b0' : '') : 'b' + b;
      },
      label: function (k) { return k === ERA_PRESENT ? 'Present-day' : MSU.journey ? MSU.journey.binLabel(Number(k.slice(1))) : k; },
      sortKey: function (k) { return k === ERA_PRESENT ? 999 : Number(k.slice(1)); },
      color: function (k) { const n = MSU.journey ? MSU.journey.BINS.length : 14; const t = k === ERA_PRESENT ? 1 : Number(k.slice(1)) / Math.max(1, n - 1); return MSU.palettes.color(Math.round(t * 9)); } },
    hapY: { name: 'Y haplogroup', kinds: ['samples', 'share'], drill: 'hapY', level: true, order: 'value',
      key: function (i, c) { return hapKey('y', hapName('y', c.set, i, c.cols), c.level); },
      color: function (k, c) { return hapColor('y', k, c.level); } },
    hapMt: { name: 'mtDNA haplogroup', kinds: ['samples', 'share'], drill: 'hapMt', level: true, order: 'value',
      key: function (i, c) { return hapKey('mt', hapName('mt', c.set, i, c.cols), c.level); },
      color: function (k, c) { return hapColor('mt', k, c.level); } },

    language: { name: 'Language', kinds: ['words', 'claims', 'matches', 'chance'], drill: 'cgroup', order: 'natural',
      key: function (r, c) { return c.kind === 'claims' ? (r.a && r.a.lang) || '' : r.lang || ''; },
      label: langName,
      sortKey: function (k) { return MSU.sources.LANGUAGES.findIndex(function (l) { return l.id === k; }); },
      color: function (k) { return MSU.palettes.colorFor('language', k); } },
    // v09: the second language of a pair (measure 'pairs')
    langB: { name: 'Second language', kinds: ['pairs'], order: 'natural',
      key: function (r) { return r.langB || ''; },
      label: langName,
      sortKey: function (k) { return MSU.sources.LANGUAGES.findIndex(function (l) { return l.id === k; }); },
      color: function (k) { return MSU.palettes.colorFor('language', k); } },
    family: { name: 'Language family', kinds: ['words'], drill: 'language', order: 'value',
      key: function (r) { return familyOf(r.lang); },
      label: function (k) { const g = MSU.data.glottolog(k); return g ? g.name : k; },
      color: function (k) { return MSU.palettes.colorFor('family', k); } },
    cgroup: { name: 'Concept group', kinds: ['words', 'claims', 'matches'], drill: 'concept', order: 'natural',
      key: function (r, c) { return conceptGroup(c.kind === 'claims' ? claimMeaning(r) : c.kind === 'matches' ? r.c.name : conceptOfWord(r, c).name); },
      label: function (k) { return GROUP_NAME[k] || k; },
      sortKey: function (k) { return GROUP_ORDER.indexOf(k); },
      color: function (k) { return MSU.palettes.colorFor('cgroup', k); } },
    concept: { name: 'Concept (meaning)', kinds: ['words', 'claims', 'matches'], order: 'value',
      key: function (r, c) { return c.kind === 'claims' ? claimMeaning(r) : c.kind === 'matches' ? r.c.name : conceptOfWord(r, c).name; },
      color: function (k) { return MSU.palettes.colorFor('concept', k); } },
    wsource: { name: 'Word list', kinds: ['words'], order: 'value',
      key: function (r) { return String(r.source || '').split(/[-_:]/)[0].toLowerCase(); },
      label: function (k) { const p = (MSU.sources.get('words').parts || []).find(function (x) { return x.id === k; }); return p ? p.name : k; },
      color: function (k) { return MSU.palettes.colorFor('wsource', k); } },

    label: { name: 'Label', kinds: ['claims'], drill: 'confidence', order: 'natural',
      key: function (r) { return r.label || 'unknown'; },
      label: function (k) { const l = MSU.words.claims.LABELS.find(function (x) { return x.id === k; }); return l ? l.name : k; },
      sortKey: function (k) { return MSU.words.claims.LABELS.findIndex(function (x) { return x.id === k; }); },
      color: function (k) { return MSU.palettes.colorFor('label', k); } },
    confidence: { name: 'Confidence', kinds: ['claims'], order: 'natural',
      key: function (r) { return String(r.confidence || 3); },
      label: function (k) { return k + ' of 5'; },
      sortKey: function (k) { return Number(k); },
      color: function (k) { return MSU.palettes.shade(MSU.palettes.color(1), (Number(k) - 3) * -0.15); } },
    csource: { name: 'Source', kinds: ['claims'], order: 'value',
      key: function (r) {
        const s = r.source || {};
        if (s.book) return String(s.book).trim();
        if (s.link) { const m = /^\w+:\/\/([^/]+)/.exec(String(s.link)); return m ? m[1].replace(/^www\./, '') : String(s.link); }
        return '(no source)';
      },
      color: function (k) { return MSU.palettes.colorFor('csource', k); } },
    pair: { name: 'Language pair', kinds: ['claims'], order: 'value',
      key: function (r) { const a = r.a && r.a.lang, b = r.b && r.b.lang; if (!a || !b) return ''; return [a, b].sort().join('|'); },
      label: function (k) { return k.split('|').map(langName).join(' ⇄ '); },
      color: function (k) { return MSU.palettes.colorFor('pair', k); } },
  };
  Object.keys(DIMS).forEach(function (id) { DIMS[id].id = id; });

  function familyOf(lang) {
    const l = MSU.sources.language(lang);
    const g = l && MSU.data.glottolog(l.glottocode);
    return g ? (g.family || g.glottocode) : '';
  }
  function claimMeaning(r) { return String((r.a && (r.a.meaning || r.a.concept)) || (r.b && (r.b.meaning || r.b.concept)) || '').toLowerCase().trim(); }
  function conceptOfWord(w, c) { return c.m.byKey.get(w.ckey) || { name: '' }; }

  // ---------------------------------------------------------------- measures
  const MEASURES = [
    { id: 'samples', name: 'Samples', what: 'ancient DNA samples (AADR) in the scope', unit: 'samples', dims: ['region', 'country', 'population', 'era', 'hapY', 'hapMt'], def: { dim: 'region', series: 'hapY' } },
    { id: 'share', name: 'Haplogroup share', what: 'each haplogroup as a share of the samples (100% per bar)', unit: '%', dims: ['region', 'country', 'population', 'era', 'hapY', 'hapMt'], def: { dim: 'region', series: 'hapMt' } },
    { id: 'words', name: 'Words', what: 'words in the word lists for the scope languages', unit: 'words', dims: ['language', 'family', 'cgroup', 'concept', 'wsource'], def: { dim: 'language', series: 'wsource' } },
    { id: 'claims', name: 'Claims', what: 'your word claims (both languages in the scope)', unit: 'claims', dims: ['label', 'confidence', 'csource', 'pair', 'language', 'cgroup', 'concept'], def: { dim: 'label', series: 'confidence' } },
    { id: 'matches', name: 'Matches', what: 'meanings where the two words start with the same two consonant classes (the chance-check key)', unit: 'matches', dims: ['language', 'cgroup', 'concept'], def: { dim: 'cgroup', series: 'language' }, usesWith: true, hasDen: true },
    // v09: every pair of scope languages (both ways, so a language x language table is symmetric); "% of meanings compared" = the match share
    { id: 'pairs', name: 'Language pair matches', what: 'meanings where two scope languages\' words start with the same two consonant classes - every pair of languages', unit: 'matches', dims: ['language', 'langB', 'cgroup', 'concept'], def: { dim: 'language', series: 'langB' }, hasDen: true, defShowAs: 'rate' },
    { id: 'chance', name: 'Chance score', what: 'matches ÷ what chance gives (1.0 = chance level), 1,000 shuffles, seed 1', unit: '× chance', dims: ['language'], def: { dim: 'language', series: '' }, usesWith: true, noSeries: true },
  ];
  function measure(id) { return MEASURES.find(function (m) { return m.id === id; }) || MEASURES[0]; }
  function dimsFor(mid) { return measure(mid).dims.map(function (d) { return DIMS[d]; }); }

  // ---------------------------------------------------------------- records for a measure
  async function records(q, ctx) {
    const s = q.scope;
    const mid = q.measure;
    if (mid === 'samples' || mid === 'share') {
      const set = MSU.data.get('aadr');
      if (!set) return { list: [], missing: 'The ancient DNA samples (AADR) are not downloaded yet - see the Sources page.' };
      ctx.set = set;
      ctx.cols = {};
      set.columns.forEach(function (c, j) { ctx.cols[c] = j; });
      if (s.dataset !== 'all' && s.dataset !== 'aadr') return { list: [], missing: 'The scope looks at another dataset.' };
      const C = ctx.cols;
      let br = null;
      if (s.branch && MSU.trees && MSU.trees.ready(s.branch.tree)) {
        const v = MSU.trees.node(s.branch.tree, s.branch.id);
        const sm = MSU.trees.samples(set, s.branch.tree);
        if (v >= 0 && sm) br = { v: v, m: sm.model, node: sm.node };
      }
      const list = [];
      for (let i = 0; i < set.rows.length; i++) {
        const r = set.rows[i];
        if (s.region !== 'all' && MSU.scope.regionOf(r[C.lat], r[C.lon]) !== s.region) continue;
        if (!inTime(s, r[C.bp_lo], r[C.bp_hi])) continue;
        if (br) { const nd = br.node[i]; if (nd < 0 || !MSU.trees.inBranch(br.m, br.v, nd)) continue; }
        list.push(i);
      }
      return { list: list };
    }
    const m = MSU.words.model();
    ctx.m = m;
    if (mid === 'words') {
      if (!m) return { list: [], missing: 'The word lists are not loaded.' };
      return { list: m.words.filter(function (w) { return s.languages.indexOf(w.lang) >= 0; }) };
    }
    if (mid === 'claims') {
      let all = [];
      try { all = await MSU.words.claims.list(); } catch (e) { return { list: [], missing: 'Your claims could not be read: ' + (e && e.message || e) }; }
      if (!m) ctx.m = { byKey: new Map() };
      return { list: all.filter(function (c) { return c && c.a && c.b && s.languages.indexOf(c.a.lang) >= 0 && s.languages.indexOf(c.b.lang) >= 0; }) };
    }
    if (mid === 'matches' || mid === 'chance') {
      if (!m) return { list: [], missing: 'The word lists are not loaded.' };
      const w = q.with;
      const langs = s.languages.filter(function (l) { return l !== w; });
      ctx.compared = {};
      const list = [];
      langs.forEach(function (L) {
        const rows = MSU.chance.pairRows(L, w);
        ctx.compared[L] = { lang: L, langB: w, rows: rows };
        rows.forEach(function (x) { if (x.wa.key2 && x.wa.key2 === x.wb.key2) list.push({ lang: L, langB: w, c: x.c, wa: x.wa, wb: x.wb }); });
      });
      return { list: list, langs: langs };
    }
    if (mid === 'pairs') {
      if (!m) return { list: [], missing: 'The word lists are not loaded.' };
      ctx.compared = {};
      const list = [];
      s.languages.forEach(function (A) {
        s.languages.forEach(function (B) {
          if (A === B) return;
          const rows = MSU.chance.pairRows(A, B);
          ctx.compared[A + '|' + B] = { lang: A, langB: B, rows: rows };
          rows.forEach(function (x) { if (x.wa.key2 && x.wa.key2 === x.wb.key2) list.push({ lang: A, langB: B, c: x.c, wa: x.wa, wb: x.wb }); });
        });
      });
      return { list: list, langs: s.languages.slice() };
    }
    return { list: [] };
  }

  function keyOf(dim, r, ctx, level) {
    const old = ctx.level;
    if (level !== undefined) ctx.level = level;
    let k;
    try { k = dim.key(r, ctx); } finally { ctx.level = old; }
    return k === null || k === undefined ? '' : String(k);
  }

  // ---------------------------------------------------------------- build
  async function build(q) {
    q = Object.assign({ measure: 'samples', dim: 'region', series: '', level: 1, with: 'hebrew', scope: MSU.scope.get(), filters: [] }, q || {});
    const M = measure(q.measure);
    const ctx = { kind: q.measure === 'share' ? 'samples' : q.measure === 'pairs' ? 'matches' : q.measure, level: Math.max(1, q.level | 0) };
    if (M.dims.indexOf(q.dim) < 0) q.dim = M.def.dim;
    if (M.noSeries || (q.series && M.dims.indexOf(q.series) < 0) || q.series === q.dim) q.series = '';
    const dim = DIMS[q.dim], ser = q.series ? DIMS[q.series] : null;
    const t = {
      measure: M.id, measureName: M.name, unit: M.unit, what: M.what, dim: q.dim, dimName: dim.name, series: q.series, seriesName: ser ? ser.name : '',
      cats: [], ser: [], values: [], recs: [], den: null, note: [], missing: '', total: 0, level: ctx.level, with: q.with, kind: ctx.kind,
    };
    const res = await records(q, ctx);
    if (res.missing) { t.missing = res.missing; return t; }
    let list = res.list;
    // drill filters
    (q.filters || []).forEach(function (f) {
      const d = DIMS[f.dim];
      if (!d) return;
      if (q.measure === 'claims' && f.dim === 'language') { list = list.filter(function (r) { return r.a.lang === f.key || r.b.lang === f.key; }); return; }
      list = list.filter(function (r) { return keyOf(d, r, ctx, f.level) === f.key; });
    });

    if (M.id === 'chance') {
      // one value per language: matches / chance (cached chance check, 1,000 shuffles, seed 1)
      (res.langs || []).forEach(function (L) {
        const r = MSU.chance.cachedPair(L, q.with) || MSU.chance.checkPair(L, q.with, { runs: 1000, seed: 1 });
        if (!r || !r.n) return;
        const ratio = r.mean > 0 ? r.observed / r.mean : 0;
        t.cats.push(cat(dim, L, ctx));
        t.values.push([Math.round(ratio * 100) / 100]);
        t.recs.push([list.filter(function (x) { return x.lang === L; })]);
        t.note.push(langName(L) + ' ⇄ ' + langName(q.with) + ': ' + r.observed + ' of ' + nf(r.n) + ' meanings match, chance about ' + r.mean.toFixed(1));
      });
      t.ser = [{ key: '', label: M.name, color: MSU.palettes.color(0) }];
      t.unit = '× chance';
      finishTotals(t);
      t.note.push('1.0 = what chance gives. Above 1 is a reason to look closer, not proof.');
      return t;
    }

    const cIdx = new Map(), sIdx = new Map();
    let noCat = 0, noSer = 0;
    const addCount = function (ck, sk, r) {
      let ci = cIdx.get(ck);
      if (ci === undefined) { ci = t.cats.length; cIdx.set(ck, ci); t.cats.push(cat(dim, ck, ctx)); t.values.push([]); t.recs.push([]); }
      let si = sIdx.get(sk);
      if (si === undefined) { si = t.ser.length; sIdx.set(sk, si); t.ser.push(ser ? cat(ser, sk, ctx) : { key: '', label: M.name, color: MSU.palettes.color(0) }); }
      t.values[ci][si] = (t.values[ci][si] || 0) + 1;
      (t.recs[ci][si] = t.recs[ci][si] || []).push(r);
    };
    const each = function (r, ck) {
      if (!ser) { addCount(ck, '', r); return; }
      if (q.measure === 'claims' && q.series === 'language') { [r.a.lang, r.b.lang].forEach(function (sk) { addCount(ck, sk, r); }); return; }
      const sk = keyOf(ser, r, ctx);
      if (!sk) { noSer++; return; }
      addCount(ck, sk, r);
    };
    list.forEach(function (r) {
      if (q.measure === 'claims' && q.dim === 'language') { [r.a.lang, r.b.lang].forEach(function (ck) { if (ck) each(r, ck); }); return; }
      const ck = keyOf(dim, r, ctx);
      if (!ck) { noCat++; return; }
      each(r, ck);
    });
    // fill holes
    t.values.forEach(function (row, ci) { for (let si = 0; si < t.ser.length; si++) { if (!row[si]) row[si] = 0; if (!t.recs[ci][si]) t.recs[ci][si] = []; } });

    // matches: how many meanings were compared (for "% of meanings compared")
    if (M.hasDen && ctx.compared) {
      t.den = t.cats.map(function (c) { return t.ser.map(function () { return 0; }); });
      Object.keys(ctx.compared).forEach(function (key) {
        const e = ctx.compared[key];
        e.rows.forEach(function (x) {
          const rec = { lang: e.lang, langB: e.langB, c: x.c, wa: x.wa, wb: x.wb };
          if ((q.filters || []).some(function (f) { return keyOf(DIMS[f.dim], rec, ctx, f.level) !== f.key; })) return;
          const ck = keyOf(dim, rec, ctx), sk = ser ? keyOf(ser, rec, ctx) : '';
          const ci = cIdx.get(ck), si = sIdx.get(sk);
          if (ci !== undefined && si !== undefined) t.den[ci][si]++;
        });
      });
      if (M.id === 'pairs') t.note.push('Every pair of the scope languages, both ways (A ⇄ B = B ⇄ A). "% of meanings compared" = the match share. A match = the same first two consonant classes - most are chance (see Words → Check).');
      else {
        const parts = Object.keys(ctx.compared).map(function (L) { return langName(L) + ' ' + nf(ctx.compared[L].rows.length); });
        t.note.push('Meanings compared with ' + langName(q.with) + ': ' + (parts.join(', ') || 'none') + '. A match = the same first two consonant classes - most are chance (see Words → Check).');
      }
    }
    if (noCat) t.note.push(nf(noCat) + ' ' + M.unit + ' have no ' + dim.name.toLowerCase() + ' (not shown)');
    if (noSer) t.note.push(nf(noSer) + ' ' + M.unit + ' have no ' + ser.name.toLowerCase() + ' (not shown)');
    if (q.measure === 'claims' && (q.dim === 'language' || q.series === 'language')) t.note.push('A claim counts once for each of its two languages.');
    if (M.id === 'share') t.note.push('Haplogroup share: each bar is 100% of its samples that have a haplogroup.');
    finishTotals(t);
    return t;
  }

  function cat(dim, key, ctx) {
    return { key: key, label: dim.label ? dim.label(key, ctx) : key, color: dim.color ? dim.color(key, ctx) : MSU.palettes.colorFor(dim.id, key), dim: dim.id,
      sortKey: dim.sortKey ? dim.sortKey(key, ctx) : null };
  }
  function finishTotals(t) {
    t.total = 0;
    t.values.forEach(function (row) { row.forEach(function (v) { t.total += v; }); });
    t.empty = !t.cats.length || t.total === 0;
  }

  // ---------------------------------------------------------------- shape: Show as, Top N, Other, Only parts above N %, sort
  // o = { showAs: 'count' | 'pctCat' | 'pctAll' | 'rate', topN, other (bool), minPct, sort: 'value' | 'natural' | 'az', topSeries }
  function shape(t, o) {
    o = Object.assign({ showAs: 'count', topN: 0, other: true, minPct: 0, sort: '', topSeries: 8 }, o || {});
    const out = Object.assign({}, t, { cats: t.cats.slice(), ser: t.ser.slice(), values: t.values.map(function (r) { return r.slice(); }),
      recs: t.recs.map(function (r) { return r.slice(); }), den: t.den ? t.den.map(function (r) { return r.slice(); }) : null, note: t.note.slice(), hidden: 0 });
    if (out.empty || out.missing) return out;
    const catTotal = function (ci) { return out.values[ci].reduce(function (a, b) { return a + b; }, 0); };

    // series: the biggest topSeries, the rest -> Other
    if (out.ser.length > o.topSeries && o.topSeries > 0) {
      const st = out.ser.map(function (s, si) { let n = 0; out.values.forEach(function (r) { n += r[si]; }); return { si: si, n: n }; });
      st.sort(function (a, b) { return b.n - a.n; });
      const keep = st.slice(0, o.topSeries).map(function (x) { return x.si; }).sort(function (a, b) { return a - b; });
      const drop = st.slice(o.topSeries).map(function (x) { return x.si; });
      const merge = function (row) { const k = keep.map(function (si) { return row[si]; }); return k; };
      out.values = out.values.map(function (row) { const k = merge(row); k.push(drop.reduce(function (a, si) { return a + row[si]; }, 0)); return k; });
      out.recs = out.recs.map(function (row) { const k = merge(row); k.push([].concat.apply([], drop.map(function (si) { return row[si]; }))); return k; });
      if (out.den) out.den = out.den.map(function (row) { const k = merge(row); k.push(drop.reduce(function (a, si) { return a + row[si]; }, 0)); return k; });
      out.ser = keep.map(function (si) { return out.ser[si]; }).concat([{ key: OTHER, label: 'Other (' + drop.length + ')', color: otherColor(), other: true }]);
    }

    // Top N categories (by total), the rest -> Other
    const order = out.cats.map(function (_, ci) { return ci; });
    order.sort(function (a, b) { return catTotal(b) - catTotal(a); });
    let keepC = order;
    let dropC = [];
    if (o.topN > 0 && order.length > o.topN) { keepC = order.slice(0, o.topN); dropC = order.slice(o.topN); }
    // Only parts above N % of the whole
    if (o.minPct > 0) {
      const all = out.total || 1;
      const small = keepC.filter(function (ci) { return catTotal(ci) / all * 100 < o.minPct; });
      keepC = keepC.filter(function (ci) { return small.indexOf(ci) < 0; });
      dropC = dropC.concat(small);
    }
    let otherCat = null;
    if (dropC.length && o.other) {
      const vals = out.ser.map(function (_, si) { return dropC.reduce(function (a, ci) { return a + out.values[ci][si]; }, 0); });
      const recs = out.ser.map(function (_, si) { return [].concat.apply([], dropC.map(function (ci) { return out.recs[ci][si]; })); });
      const den = out.den ? out.ser.map(function (_, si) { return dropC.reduce(function (a, ci) { return a + out.den[ci][si]; }, 0); }) : null;
      otherCat = { c: { key: OTHER, label: 'Other (' + dropC.length + ')', color: otherColor(), other: true }, vals: vals, recs: recs, den: den };
    } else if (dropC.length) out.hidden = dropC.length;

    // sort what is kept
    const sortBy = o.sort || (DIMS[out.dim] && DIMS[out.dim].order) || 'value';
    if (sortBy === 'natural') keepC.sort(function (a, b) {
      const x = out.cats[a].sortKey, y = out.cats[b].sortKey;
      if (x !== null && y !== null && x !== undefined && y !== undefined) return x - y;
      return String(out.cats[a].label).localeCompare(String(out.cats[b].label));
    });
    else if (sortBy === 'az') keepC.sort(function (a, b) { return String(out.cats[a].label).localeCompare(String(out.cats[b].label)); });
    else keepC.sort(function (a, b) { return catTotal(b) - catTotal(a); });

    const cats = keepC.map(function (ci) { return out.cats[ci]; });
    const values = keepC.map(function (ci) { return out.values[ci]; });
    const recs = keepC.map(function (ci) { return out.recs[ci]; });
    const den = out.den ? keepC.map(function (ci) { return out.den[ci]; }) : null;
    if (otherCat) { cats.push(otherCat.c); values.push(otherCat.vals); recs.push(otherCat.recs); if (den) den.push(otherCat.den); }
    out.cats = cats; out.values = values; out.recs = recs; out.den = den;
    out.counts = values.map(function (r) { return r.slice(); }); // the counts behind the shown values

    // Show as
    const showAs = o.showAs === 'rate' && !out.den ? 'count' : o.showAs;
    if (showAs === 'pctCat') {
      out.values = out.values.map(function (row) { const n = row.reduce(function (a, b) { return a + b; }, 0) || 1; return row.map(function (v) { return round1(v / n * 100); }); });
      out.unit = '%';
    } else if (showAs === 'pctAll') {
      const n = values.reduce(function (a, row) { return a + row.reduce(function (x, y) { return x + y; }, 0); }, 0) || 1;
      out.values = out.values.map(function (row) { return row.map(function (v) { return round1(v / n * 100); }); });
      out.unit = '%';
    } else if (showAs === 'rate') {
      out.values = out.values.map(function (row, ci) { return row.map(function (v, si) { const d = out.den[ci][si]; return d ? round1(v / d * 100) : 0; }); });
      out.unit = '% of compared';
    }
    out.showAs = showAs;
    out.total = 0;
    out.values.forEach(function (row) { row.forEach(function (v) { out.total += v; }); });
    out.total = round1(out.total);
    out.empty = !out.cats.length || out.counts.every(function (r) { return r.every(function (v) { return !v; }); });
    if (out.hidden) out.note.push(out.hidden + ' small parts hidden (Other is off)');
    return out;
  }
  function round1(v) { return Math.round(v * 10) / 10; }

  // a made-up table (self test, and the chart picker's little previews)
  function demo(nCats, nSer, seed) {
    const rnd = MSU.rng(seed || 3);
    const t = { measure: 'demo', measureName: 'Demo', unit: 'items', what: 'made-up numbers', dim: 'demo', dimName: 'Group', series: nSer > 1 ? 'demo2' : '', seriesName: nSer > 1 ? 'Part' : '',
      cats: [], ser: [], values: [], recs: [], den: null, note: [], missing: '', total: 0, level: 1, kind: 'demo' };
    const words = ['amber', 'bronze', 'cedar', 'delta', 'ember', 'fern', 'granite', 'harbour', 'indigo', 'jade', 'kola', 'lotus', 'millet', 'nile', 'ochre', 'palm', 'quartz', 'river', 'savanna', 'teak'];
    for (let s = 0; s < Math.max(1, nSer); s++) t.ser.push({ key: 's' + s, label: nSer > 1 ? 'Part ' + (s + 1) : 'Demo', color: MSU.palettes.color(s) });
    for (let c = 0; c < nCats; c++) {
      t.cats.push({ key: 'c' + c, label: words[c % words.length] + (c >= words.length ? ' ' + c : ''), color: MSU.palettes.color(c), sortKey: c });
      const row = [], rr = [];
      for (let s = 0; s < t.ser.length; s++) { const v = 1 + Math.floor(rnd() * 40); row.push(v); rr.push([]); }
      t.values.push(row); t.recs.push(rr);
    }
    finishTotals(t);
    return t;
  }
  function emptyTable() { const t = demo(0, 1); t.empty = true; return t; }

  MSU.chartdata = {
    OTHER: OTHER, DIMS: DIMS, MEASURES: MEASURES, GROUPS: GROUPS,
    measure: measure, dimsFor: dimsFor, build: build, shape: shape, demo: demo, emptyTable: emptyTable,
    records: records, keyOf: keyOf, cat: cat, familyOf: familyOf, otherColor: otherColor, // v08: the hierarchy / flow / set charts count the same records
    conceptGroup: conceptGroup, groupName: function (k) { return GROUP_NAME[k] || k; }, hapKey: hapKey,
    langName: langName, nf: nf,
  };
})();
