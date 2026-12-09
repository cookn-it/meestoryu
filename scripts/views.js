// MeeStory U - views.js (v12): saved views - the page, the scope, the chart, its options and the palette in one click
// (like Cay Thieng's saved analyses).
//
//   A view (store kind 'views'):
//   { id, name, page, scope, palette, hueVariations,
//     settings: { map, trees, words, charts, journey, flows, track },  <- the pages' own settings, copied as they were
//                                                                     (v15: track = what the Map is tracking, track.js)
//     chart: null | { id, name, kind, title, opts, drill, svg, tableSource },   <- Charts page: what was drawn (svg = a picture)
//     created, updated }
//   MSU.views.capture(name) -> a view of what is on the screen now (not saved);  save(name) -> saved
//   MSU.views.apply(view)   -> puts everything back and opens the page
//   MSU.views.sourcesOf(view) / sourceLine(view) / chanceLines(view) - what the report prints under a chart
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const KEYS = ['map', 'trees', 'words', 'charts', 'journey', 'flows', 'track']; // v15: + track
  const PAGE_NAMES = { map: 'Map', trees: 'Trees', words: 'Words', charts: 'Charts', mydna: 'My DNA' };
  const WORK_PAGES = ['map', 'trees', 'words', 'charts', 'mydna'];

  let lastWork = null;
  MSU.on('page', function (id) { if (WORK_PAGES.indexOf(id) >= 0) lastWork = id; });

  function copy(x) { return x === undefined ? null : JSON.parse(JSON.stringify(x)); }
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }
  function space() { return MSU.notebook.space(); }
  // the page a view is "of": the page on screen - or, from the Notebook / Sources / Settings, the last work page
  function workPage() {
    const cur = MSU.shell.current;
    if (WORK_PAGES.indexOf(cur) >= 0) return cur;
    return lastWork || 'map';
  }

  function capture(name, page) {
    page = page || workPage();
    const v = {
      name: '', page: page, scope: MSU.scope.get(), palette: MSU.palettes.current().id,
      hueVariations: MSU.settings.get('hueVariations') !== false, settings: {}, chart: null,
    };
    KEYS.forEach(function (k) { v.settings[k] = copy(MSU.settings.get(k)); });
    if (page === 'charts' && MSU.charts && MSU.charts.viewState) v.chart = MSU.charts.viewState();
    v.name = String(name || '').trim() || autoName(v);
    return v;
  }
  function autoName(v) {
    const parts = [];
    if (v.chart && v.chart.title) parts.push(v.chart.title);
    else if (v.page === 'trees' && v.settings.trees && v.settings.trees.sel) {
      const k = v.settings.trees.kind || 'mt', s = v.settings.trees.sel[k];
      parts.push('Trees' + (s ? ': ' + (k === 'y' ? 'Y-DNA ' : 'mtDNA ') + s : ''));
    } else if (v.page === 'words' && v.settings.words) {
      const w = v.settings.words;
      parts.push('Words: ' + (w.tab || 'table') + (w.a && w.b ? ' ' + langName(w.a) + ' ⇄ ' + langName(w.b) : ''));
    } else if (v.page === 'map' && v.settings.track && v.settings.track.on) { // v15
      const t = v.settings.track;
      parts.push('Map: tracking ' + (t.what === 'sample' ? 'sample ' + t.id : t.what === 'mine' ? 'my ' + (t.tree === 'y' ? 'Y-DNA' : 'mtDNA') + ' line' : (t.tree === 'y' ? 'Y-DNA ' : 'mtDNA ') + t.id));
    } else parts.push(PAGE_NAMES[v.page] || v.page);
    const st = scopeText(v.scope);
    if (st && st.indexOf('Everything') !== 0) parts.push(st);
    return parts.join(' · ').slice(0, 120);
  }
  function langName(id) { const l = MSU.sources.language(id); return l ? l.name : id; }
  function scopeText(sc) {
    if (!sc) return '';
    const parts = [];
    if (sc.region && sc.region !== 'all') { const r = MSU.scope.REGIONS.find(function (x) { return x.id === sc.region; }); parts.push(r ? r.name : sc.region); }
    if (sc.fromBP !== null && sc.fromBP !== undefined || sc.toBP !== null && sc.toBP !== undefined) parts.push((sc.fromBP === null || sc.fromBP === undefined ? 'any' : nf(sc.fromBP) + ' BP') + ' – ' + (sc.toBP === null || sc.toBP === undefined ? 'today' : nf(sc.toBP) + ' BP'));
    if (sc.branch) parts.push((sc.branch.tree === 'y' ? 'Y-DNA ' : 'mtDNA ') + sc.branch.id);
    const n = (sc.languages || []).length;
    if (!parts.length && n === MSU.sources.LANGUAGES.length) return 'Everything · ' + n + ' languages';
    parts.push(n === MSU.sources.LANGUAGES.length ? n + ' languages' : n <= 2 ? (sc.languages || []).map(langName).join(' + ') || 'no languages' : n + ' languages');
    return parts.join(' · ');
  }
  function describe(v) {
    const parts = [PAGE_NAMES[v.page] || v.page];
    if (v.chart) parts.push(v.chart.name);
    parts.push(scopeText(v.scope));
    const p = MSU.palettes.get ? MSU.palettes.get(v.palette) : null;
    parts.push((p ? p.name : v.palette) + ' palette');
    return parts.join(' · ');
  }

  async function save(name, page) {
    const v = capture(name, page);
    return await space().put('views', v);
  }
  async function list() { return (await space().list('views')).sort(function (a, b) { return String(a.created).localeCompare(String(b.created)); }); }
  async function get(id) { return await space().get('views', id); }
  async function remove(id) { return await space().remove('views', id); }
  async function rename(id, name) {
    const v = await get(id);
    if (!v) return null;
    v.name = String(name || '').trim() || v.name;
    return await space().put('views', v);
  }

  // put a view back: palette, scope, every page's settings, then open its page
  async function apply(v) {
    if (!v || !v.page) return false;
    const s = v.settings || {};
    if (v.palette && MSU.palettes.current().id !== v.palette && MSU.palettes.get(v.palette)) MSU.palettes.set(v.palette);
    if (typeof v.hueVariations === 'boolean' && (MSU.settings.get('hueVariations') !== false) !== v.hueVariations) { MSU.settings.set('hueVariations', v.hueVariations); MSU.palettes.apply(); }
    ['map', 'trees', 'words', 'journey', 'flows', 'track'].forEach(function (k) { if (k in s) MSU.settings.set(k, copy(s[k])); });
    if (v.scope) MSU.scope.set(copy(v.scope));
    try { if (MSU.map && MSU.map.reload) MSU.map.reload(); } catch (e) { console.warn('[MSU] view: map', e); }
    try { if (MSU.treeview && MSU.treeview.reload) MSU.treeview.reload(); } catch (e) { console.warn('[MSU] view: trees', e); }
    try { if (MSU.wordsview && MSU.wordsview.reload) MSU.wordsview.reload(); } catch (e) { console.warn('[MSU] view: words', e); }
    // the flows knobs follow (set() writes the options filled in with their defaults - put the saved copy back after)
    try { if (MSU.journey && MSU.journey.flows && s.flows) { MSU.journey.flows.set({}); MSU.settings.set('flows', copy(s.flows)); } } catch (e) { console.warn('[MSU] view: flows', e); }
    // v15: tracking follows the view (a view saved while tracking tracks it again; one saved without stops it)
    try { if ('track' in s && MSU.track) MSU.track.restore(); } catch (e) { console.warn('[MSU] view: track', e); }
    let p = null;
    if ('charts' in s && MSU.charts && MSU.charts.applyView) p = MSU.charts.applyView(s.charts, v.chart ? v.chart.drill : []);
    MSU.shell.open(v.page);
    if (p) { try { await p; } catch (e) { console.warn('[MSU] view: charts', e); } }
    if (v.page === 'charts' && MSU.charts.test && MSU.charts.test.idle) { try { await MSU.charts.test.idle(); } catch (e) { /* drawn later */ } }
    MSU.shell.status('Saved view: ' + v.name);
    MSU.emit('view', { id: v.id });
    return true;
  }

  // what a view looks at, compared field by field (the self test: "a saved view restores everything")
  function differences(a, b) {
    const out = [];
    const same = function (x, y) { return JSON.stringify(x === undefined ? null : x) === JSON.stringify(y === undefined ? null : y); };
    if (a.page !== b.page) out.push('page ' + b.page + ' (want ' + a.page + ')');
    if (!same(a.scope, b.scope)) out.push('scope');
    if (a.palette !== b.palette) out.push('palette ' + b.palette + ' (want ' + a.palette + ')');
    if (a.hueVariations !== b.hueVariations) out.push('hue variations');
    KEYS.forEach(function (k) {
      let x = (a.settings || {})[k], y = (b.settings || {})[k];
      // the map's zoom is saved as fractions of the window: compare to 3 places
      if (k === 'map' && x && y) { x = roundView(x); y = roundView(y); }
      if (!same(x, y)) out.push(k + ' settings');
    });
    if (a.chart || b.chart) {
      if (!a.chart || !b.chart || a.chart.id !== b.chart.id) out.push('chart');
      else if (!same(a.chart.opts, b.chart.opts)) out.push('chart options');
    }
    return out;
  }
  function roundView(m) {
    const c = copy(m);
    if (c.view) Object.keys(c.view).forEach(function (k) { if (typeof c.view[k] === 'number') c.view[k] = Math.round(c.view[k] * 1000) / 1000; });
    return c;
  }

  // ---------------------------------------------------------------- what a chart is made from
  // -> ['aadr', 'y_tree', ...] dataset ids, plus 'claims' (your word claims) and 'file' (a CSV you loaded)
  function sourcesOf(v) {
    const c = v && v.chart;
    if (!c) {
      if (!v) return [];
      // v14: + the events list when the "What happened" box is on
      if (v.page === 'map') {
        const mo = v.settings && v.settings.map, tk = v.settings && v.settings.track;
        const out0 = ['aadr', 'glottolog', 'world'].concat(mo && mo.events === false ? [] : ['events']);
        // v15: a view that tracks a line also used the tree(s)
        if (tk && tk.on) { if (tk.what === 'sample') out0.push('y_tree', 'mt_tree'); else out0.push(tk.tree === 'y' ? 'y_tree' : 'mt_tree'); }
        return out0;
      }
      if (v.page === 'trees') { const k = v.settings && v.settings.trees && v.settings.trees.kind; return k === 'y' ? ['y_tree', 'aadr'] : ['mt_tree', 'aadr']; }
      if (v.page === 'words') return ['words', 'claims'];
      if (v.page === 'mydna') return ['y_tree', 'mt_tree', 'y_snps'];
      return [];
    }
    const o = c.opts || {};
    const out = [];
    const add = function () { for (let i = 0; i < arguments.length; i++) if (out.indexOf(arguments[i]) < 0) out.push(arguments[i]); };
    const hap = function (s) { s = String(s || ''); if (/hapY/.test(s)) add('y_tree'); if (/hapMt/.test(s)) add('mt_tree'); };
    const all = [o.dim, o.series, o.s1, o.s2, o.s3].join(' ');
    if (c.kind === 'table') {
      if (o.measure === 'samples' || o.measure === 'share') { add('aadr'); hap(all); }
      if (/^(words|matches|pairs|chance)$/.test(o.measure)) add('words');
      if (o.measure === 'words' && /family/.test(all)) add('glottolog');
      if (o.measure === 'claims') add('claims');
    } else if (c.kind === 'tree') {
      if (o.what === 'y') { if (o.size !== 'branches') add('aadr'); add('y_tree'); }
      else if (o.what === 'mt') { if (o.size !== 'branches') add('aadr'); add('mt_tree'); }
      else if (o.what === 'place') add('aadr');
      else if (o.what === 'words' || o.what === 'langtree') add('words', 'glottolog'); // v17: the language tree
      else if (o.what === 'claims') add('claims', 'glottolog');
      else if (o.what === 'langs') add('glottolog');
    } else if (c.kind === 'flow') {
      if (o.what === 'words') { add('words'); if (/family/.test(all)) add('glottolog'); } else { add('aadr'); hap(all || 'hapY hapMt'); }
    } else if (c.kind === 'sets') {
      add(o.what === 'samples' ? 'aadr' : 'words');
    } else if (c.kind === 'links') {
      const tree = o.tree === 'mt' ? 'mt_tree' : 'y_tree';
      if (o.what === 'claims' || o.what === 'borrowed') add('claims');
      else if (o.what === 'matches') add('words');
      else if (o.what === 'regions') add('aadr', tree);
      else add('aadr', tree, 'words', 'claims');
    } else if (c.kind === 'genelang') {
      add('aadr', o.tree === 'mt' ? 'mt_tree' : 'y_tree', 'glottolog');
    } else if (c.kind === 'ancestry' || c.kind === 'pca') {
      add('file');
    } else if (c.kind === 'chancehist') {
      add('words');
    }
    return out;
  }
  function datasetShort(id) {
    const d = MSU.sources.get(id);
    return d ? d.name : id;
  }
  // "Source: Ancient DNA samples (AADR) - Mallick et al. 2024 ...; ..."
  function sourceLine(v) {
    const ids = sourcesOf(v);
    if (!ids.length) return 'Source: made-up example data';
    const parts = ids.map(function (id) {
      if (id === 'claims') return 'your own word claims (each with its own source - see the bibliography)';
      if (id === 'file') return 'a CSV file you loaded' + (v.chart && v.chart.tableSource ? ' - ' + v.chart.tableSource : ' (no "# source:" line in the file)');
      const d = MSU.sources.get(id);
      if (!d) return id;
      const e = MSU.data && MSU.data.entry ? MSU.data.entry(id) : d;
      return d.name + (e && e.version ? ' ' + e.version : '') + ' (' + d.licence.replace(/ - .*$/, '') + ')';
    });
    return 'Source: ' + parts.join('; ');
  }

  // the chance check for a chart that counts word matches (Words -> Check: 1,000 shuffles, seed 1)
  function pairLine(a, b) {
    const r = MSU.chance && MSU.chance.cachedPair(a, b);
    if (!r) return langName(a) + ' - ' + langName(b) + ': the word lists are not loaded';
    return langName(a) + ' - ' + langName(b) + ': ' + nf(r.observed) + ' of ' + nf(r.n) + ' meanings match, chance gives about ' + r.mean.toFixed(1) +
      ' (' + pct(r.p) + ' of 1,000 shuffles do as well) - ' + shortVerdict(r) +
      (MSU.langs && MSU.langs.shortNote([a, b]) && /^well above/.test(shortVerdict(r)) ? ' - short list, the check is weak' : ''); // v16 (v19: else the verdict already says "can't tell")
  }
  function pct(p) { return (Math.round(p * 1000) / 10).toLocaleString('en-US') + '%'; }
  function shortVerdict(r) {
    const v = MSU.chance.verdict(r);
    if (v.level !== 'high' && v.level !== 'none' && MSU.langs && MSU.langs.shortNote([r.a, r.b])) return 'can\'t tell (a short word list)'; // v19
    return v.level === 'high' ? 'well above chance (a reason to look closer, not proof)' : v.level === 'some' ? 'a little above chance (weak evidence)' : v.level === 'chance' ? 'about what chance gives' : 'nothing to compare';
  }
  async function claimsLine(scope, onlyLabel) {
    let list = await MSU.words.claims.list();
    const langs = (scope && scope.languages) || MSU.sources.LANGUAGES.map(function (l) { return l.id; });
    list = list.filter(function (c) { return c.a && c.b && langs.indexOf(c.a.lang) >= 0 && langs.indexOf(c.b.lang) >= 0 && (!onlyLabel || c.label === onlyLabel); });
    if (!list.length) return 'Your claims: none in this scope, so nothing to check';
    const r = MSU.chance.checkClaims(list, { runs: 1000, seed: 1 });
    return 'Your ' + nf(list.length) + (onlyLabel ? ' ' + onlyLabel : '') + ' claim' + (list.length === 1 ? '' : 's') + ': ' + nf(r.observed) + ' share their first two consonant classes, chance gives about ' + r.mean.toFixed(1) +
      ' (' + pct(r.p) + ' of 1,000 shuffles do as well) - ' + shortVerdict(r);
  }
  async function chanceLines(v) {
    const c = v && v.chart;
    if (!c || !MSU.chance || !MSU.words.model()) return [];
    const o = c.opts || {};
    const sc = (v.settings && v.settings.charts && v.settings.charts.locked && v.settings.charts.lockedScope) || v.scope || MSU.scope.get();
    const langs = (sc.languages || []).slice();
    const out = [];
    const allPairs = function () {
      const ps = [];
      for (let i = 0; i < langs.length; i++) for (let j = i + 1; j < langs.length; j++) ps.push([langs[i], langs[j]]);
      ps.slice(0, 10).forEach(function (p) { out.push(pairLine(p[0], p[1])); });
    };
    if (c.kind === 'table') {
      if (o.measure === 'matches' || o.measure === 'chance') langs.filter(function (l) { return l !== o.with; }).forEach(function (l) { out.push(pairLine(l, o.with)); });
      else if (o.measure === 'pairs') allPairs();
      else if (o.measure === 'claims') out.push(await claimsLine(sc));
    } else if (c.kind === 'links') {
      if (o.what === 'matches') allPairs();
      else if (o.what === 'claims' || o.what === 'mixed') out.push(await claimsLine(sc));
      else if (o.what === 'borrowed') out.push(await claimsLine(sc, 'borrowed'));
    } else if (c.kind === 'chancehist') {
      if (o.test === 'pair' || !o.test) out.push(pairLine(o.a, o.b));
      else if (o.test === 'romance') out.push(pairLine('latin', o.rb || 'spanish') + ' (method check: Latin → Romance, a known family)'); // v17
      else out.push('Method check (' + o.test + '): the shuffles of a list against a known case - see the chart');
    } else if (c.kind === 'tree' && o.what === 'claims') out.push(await claimsLine(sc));
    return out.map(function (s) { return 'Chance check: ' + s; });
  }

  // a fresh picture of a chart view (today's data; light = for printing) -> { svg, title, empty, error }
  async function drawChart(v, light) {
    if (!v || !v.chart || !MSU.charts.renderView) return { svg: '', title: '', empty: true, error: 'not a chart' };
    const sc = v.scope || MSU.scope.get();
    const pal = MSU.palettes.current().id;
    const swap = v.palette && v.palette !== pal && MSU.palettes.get(v.palette);
    if (swap) MSU.palettes.set(v.palette);
    try {
      return await MSU.charts.renderView((v.settings || {}).charts, v.chart.drill || [], sc, { w: 900, h: 560 }, light ? 'light' : '');
    } finally { if (swap) MSU.palettes.set(pal); }
  }

  // ---------------------------------------------------------------- the top bar's Views menu
  function menu(anchor) {
    const old = MSU.$('#views-menu');
    if (old) { old.remove(); return; }
    const m = el('div', { id: 'views-menu', class: 'menu', role: 'menu', style: 'min-width:320px;max-width:420px' }, el('div', { class: 'menu-head' }, 'Saved views'));
    const nameIn = el('input', { type: 'text', id: 'views-name', placeholder: 'Name (empty = made from what is shown)', style: 'flex:1;min-width:0' });
    const saveBtn = el('button', { class: 'btn small primary', id: 'views-save', onclick: async function () {
      try {
        const v = await save(nameIn.value);
        MSU.shell.status('View saved: ' + v.name);
        close();
      } catch (e) { MSU.shell.status('Could not save the view: ' + (e && e.message || e)); }
    } }, '☆ Save');
    nameIn.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') saveBtn.click(); });
    m.appendChild(el('div', { class: 'row', style: 'gap:6px;padding:6px 8px;flex-wrap:nowrap' }, nameIn, saveBtn));
    m.appendChild(el('div', { class: 'muted', style: 'font-size:11.5px;padding:0 10px 6px' }, 'Saves the ' + (PAGE_NAMES[workPage()] || workPage()) + ' page as it is: scope, ' + (workPage() === 'charts' ? 'chart, options, ' : '') + 'palette.'));
    const box = el('div', { style: 'max-height:340px;overflow:auto;border-top:1px solid var(--line);padding-top:4px' }, el('div', { class: 'muted', style: 'padding:6px 10px' }, 'Loading…'));
    m.appendChild(box);
    m.appendChild(el('button', { class: 'menu-item', role: 'menuitem', onclick: function () { close(); MSU.notebookview.openTab('views'); } }, el('span'), el('span', { class: 'muted' }, 'Manage saved views (Notebook)'), el('span')));
    list().then(function (all) {
      box.innerHTML = '';
      if (!all.length) box.appendChild(el('div', { class: 'muted', style: 'padding:6px 10px;font-size:12.5px' }, 'No saved views yet.'));
      all.slice().reverse().forEach(function (v) {
        box.appendChild(el('button', { class: 'menu-item', role: 'menuitem', 'data-view': v.id, title: describe(v), onclick: function () { close(); apply(v); } },
          el('span', null, '☆'), el('span', null, v.name, el('div', { class: 'muted', style: 'font-size:11.5px' }, describe(v))), el('span')));
      });
    });
    const r = anchor.getBoundingClientRect();
    m.style.top = (r.bottom + 4) + 'px';
    m.style.left = Math.max(8, Math.min(window.innerWidth - 430, r.right - 380)) + 'px';
    document.body.appendChild(m);
    nameIn.focus();
    function close(ev) {
      if (ev && ev.type === 'keydown' && ev.key !== 'Escape') return;
      if (ev && ev.type === 'mousedown' && (m.contains(ev.target) || anchor.contains(ev.target))) return;
      m.remove();
      document.removeEventListener('mousedown', close, true);
      document.removeEventListener('keydown', close, true);
    }
    document.addEventListener('mousedown', close, true);
    document.addEventListener('keydown', close, true);
    return m;
  }

  MSU.views = {
    KEYS: KEYS, PAGE_NAMES: PAGE_NAMES,
    capture: capture, save: save, list: list, get: get, remove: remove, rename: rename, apply: apply,
    describe: describe, scopeText: scopeText, differences: differences, workPage: workPage,
    sourcesOf: sourcesOf, sourceLine: sourceLine, chanceLines: chanceLines, datasetShort: datasetShort, drawChart: drawChart,
    menu: menu,
  };
})();
