// MeeStory U - ancestry.js: published ancestry results loaded from CSV files (MeeStory U v09). No drawing here.
//   MSU.ancestry.parse(text, type, name) -> { ok, error, type, title, source, comps, rows: [{ line, id, pop, vals }], bad: [{ line, why, text }], note }
//     type 'ancestry' = Q-values (sample, population, K1, K2 ... - each row adds up to 1 or 100)
//     type 'pca'      = PC coordinates (sample, population, PC1, PC2 ...)
//     Bad rows are LISTED (never dropped silently): the good rows load, the bad ones are shown with their line number.
//     The formats: docs\DATA-FORMATS.md. A "# source: ..." line credits the data on the chart.
//   list / get / add / remove: the files E loads are kept in the data folder (datasets\ancestry-<name>.csv, pca-<name>.csv);
//   the website keeps them in the browser. One made-up example set of each ships with the app (web\data\examples\).
//   match(id, pop): the AADR sample with that id, or the AADR samples with that population name (PCA: click = show on the map).
// Chart kinds (data side; the drawing is in charts_ancestry.js): 'ancestry' (Ancestry bars), 'pca' (PCA scatter),
//   'chancehist' (the chance check's shuffles as a histogram).
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
  function pct1(v) { return (Math.round(v * 1000) / 10).toLocaleString('en-US') + '%'; }

  const TYPES = {
    ancestry: { name: 'Ancestry (Q-values)', min: 2, what: 'ancestry columns (K1, K2 ...)' },
    pca: { name: 'PCA (PC coordinates)', min: 2, what: 'PC columns (PC1, PC2 ...)' },
  };
  const ID_COLS = ['sample', 'sample_id', 'sampleid', 'id', 'genetic_id', 'individual', 'ind', 'iid', 'indiv'];
  const POP_COLS = ['population', 'pop', 'group', 'group_id', 'group_label', 'fid'];
  const SKIP_COLS = ['lat', 'lon', 'latitude', 'longitude', 'note', 'notes', 'comment', 'country', 'region', 'date', 'bp'];
  const EXAMPLE = { ancestry: 'ancestry_example.csv', pca: 'pca_example.csv' };
  const BROKEN = ['broken_no_population.csv', 'broken_bad_numbers.csv', 'broken_pca_one_axis.csv'];
  const MAX_BAD = 2000;

  // ---------------------------------------------------------------- CSV
  function delimOf(line) {
    const n = function (ch) { let k = 0, q = false; for (const c of line) { if (c === '"') q = !q; else if (!q && c === ch) k++; } return k; };
    const t = n('\t'), s = n(';'), c = n(',');
    return t > c && t >= s ? '\t' : s > c ? ';' : ',';
  }
  function split(line, d) {
    const out = [];
    let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === d) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(function (x) { return x.trim(); });
  }
  function norm(h) { return String(h || '').toLowerCase().trim().replace(/[\s.-]+/g, '_'); }

  function parse(text, type, name) {
    type = TYPES[type] ? type : 'ancestry';
    const T = TYPES[type];
    const res = { ok: false, error: '', type: type, name: name || '', title: '', source: '', comps: [], rows: [], bad: [], badCount: 0, note: [], dataLines: 0 };
    const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/);
    const bad = function (line, why, txt) { res.badCount++; if (res.bad.length < MAX_BAD) res.bad.push({ line: line, why: why, text: String(txt || '').slice(0, 120) }); };
    let head = -1;
    for (let i = 0; i < lines.length; i++) {
      const L = lines[i].trim();
      if (!L) continue;
      if (L.charAt(0) === '#') {
        const m = /^#\s*(source|name|title)\s*:\s*(.+)$/i.exec(L);
        if (m) { if (m[1].toLowerCase() === 'source') res.source = res.source ? res.source + ' ' + m[2].trim() : m[2].trim(); else res.title = m[2].trim(); }
        continue;
      }
      if (head < 0) { head = i; continue; }
    }
    if (head < 0) { res.error = 'The file is empty - no header line (sample, population, ...).'; return res; }
    const d = delimOf(lines[head]);
    const cols = split(lines[head], d);
    const low = cols.map(norm);
    const idCol = low.findIndex(function (c) { return ID_COLS.indexOf(c) >= 0; });
    const popCol = low.findIndex(function (c, j) { return j !== idCol && POP_COLS.indexOf(c) >= 0; });
    if (idCol < 0) { res.error = 'No sample column - the header needs "sample" (or id). Header: ' + cols.join(', '); return res; }
    if (popCol < 0) { res.error = 'No population column - the header needs "population" (or pop / group). Header: ' + cols.join(', '); return res; }
    const valCols = [];
    cols.forEach(function (c, j) { if (j !== idCol && j !== popCol && SKIP_COLS.indexOf(low[j]) < 0) valCols.push(j); });
    const isPC = function (j) { return /^pc_?\d+$/.test(low[j]); };
    if (type === 'ancestry' && valCols.length && valCols.every(isPC)) { res.error = 'This looks like a PCA file (PC1, PC2 ...) - load it in the PCA scatter.'; return res; }
    if (type === 'pca' && valCols.length >= 2 && !valCols.some(isPC) && valCols.length > 6) { res.error = 'This looks like an ancestry file (no PC1, PC2 ... columns) - load it in Ancestry bars.'; return res; }
    if (valCols.length < T.min) { res.error = (type === 'pca' ? 'A PCA file' : 'An ancestry file') + ' needs at least two ' + T.what + ' - this one has ' + valCols.length + '.'; return res; }
    res.comps = valCols.map(function (j) { return cols[j] || 'Part ' + (j + 1); });
    const seen = new Map();
    for (let i = head + 1; i < lines.length; i++) {
      const raw = lines[i];
      const L = raw.trim();
      if (!L || L.charAt(0) === '#') continue;
      res.dataLines++;
      const line = i + 1;
      const c = split(raw, d);
      if (c.length !== cols.length) { bad(line, 'has ' + c.length + ' values, the header has ' + cols.length, L); continue; }
      const id = c[idCol], pop = c[popCol];
      if (!id) { bad(line, 'no sample id', L); continue; }
      if (!pop) { bad(line, 'no population', L); continue; }
      if (seen.has(id)) { bad(line, 'the same sample id as line ' + seen.get(id) + ' (' + id + ')', L); continue; }
      const vals = [];
      let why = '';
      for (let k = 0; k < valCols.length; k++) {
        let s = c[valCols[k]];
        if (d === ';') s = s.replace(',', '.');
        const v = s === '' ? NaN : Number(s);
        if (!isFinite(v)) { why = 'column ' + cols[valCols[k]] + ' is not a number ("' + s + '")'; break; }
        if (type === 'ancestry' && v < 0) { why = 'column ' + cols[valCols[k]] + ' is below 0 (' + s + ')'; break; }
        vals.push(v);
      }
      if (why) { bad(line, why, L); continue; }
      if (type === 'ancestry') {
        let sum = 0;
        vals.forEach(function (v) { sum += v; });
        let k = 0;
        if (Math.abs(sum - 1) <= 0.02) k = sum;
        else if (Math.abs(sum - 100) <= 2) k = sum; // written as percents
        if (!k) { bad(line, 'the parts add up to ' + (Math.round(sum * 1000) / 1000) + ', not 1 (or 100)', L); continue; }
        for (let j = 0; j < vals.length; j++) vals[j] = vals[j] / k;
      }
      seen.set(id, line);
      res.rows.push({ line: line, id: id, pop: pop, vals: vals });
    }
    if (!res.rows.length) {
      res.error = res.dataLines ? 'No usable rows - all ' + nf(res.dataLines) + ' rows have a problem (listed).' : 'The file has a header but no rows.';
      return res;
    }
    res.ok = true;
    if (!res.source) res.note.push('No "# source:" line - add one so the chart can credit the data');
    if (res.badCount) res.note.push(nf(res.badCount) + ' bad row' + (res.badCount === 1 ? '' : 's') + ' not used (listed under "Bad rows")');
    if (!res.title) res.title = String(name || '').replace(/\.(csv|tsv|txt)$/i, '').replace(/^(ancestry|pca)-/, '') || 'Loaded file';
    return res;
  }

  // ---------------------------------------------------------------- the loaded files
  const cache = new Map(); // type:id -> parsed
  const lists = {
    ancestry: [{ id: 'example', name: 'Example (made-up, ships with the app)', builtIn: true }],
    pca: [{ id: 'example', name: 'Example (made-up, ships with the app)', builtIn: true }],
  };
  async function exampleText(file) {
    const E = window.MSU_EXAMPLES;
    if (E && typeof E[file] === 'string') return E[file];
    const r = await fetch('data/examples/' + file, { cache: 'no-store' });
    if (!r.ok) throw new Error('the example file ' + file + ' is missing');
    return await r.text();
  }
  function fileOf(type, id) { return 'datasets/' + type + '-' + id + '.csv'; }
  async function list(type) {
    let files = [];
    try { files = await MSU.host.listFiles('datasets'); } catch (e) { files = []; }
    const pre = type + '-';
    const mine = files.filter(function (f) { return f.indexOf(pre) === 0 && /\.csv$/i.test(f); }).map(function (f) {
      const id = f.slice(pre.length, -4);
      const p = cache.get(type + ':' + id);
      return { id: id, name: p && p.title ? p.title : id.replace(/-/g, ' '), builtIn: false };
    });
    lists[type] = [lists[type][0]].concat(mine);
    listed[type] = true;
    return lists[type].slice();
  }
  const listed = { ancestry: false, pca: false };
  function cachedList(type) { return (lists[type] || []).slice(); }
  // the options' file id is only checked once the files were listed (a file loaded last time is not known before that)
  function knownSet(type, id) { return !listed[type] || cachedList(type).some(function (e) { return e.id === id; }); }
  async function get(type, id) {
    const key = type + ':' + id;
    if (cache.has(key)) return cache.get(key);
    let text = null;
    try { text = id === 'example' ? await exampleText(EXAMPLE[type]) : await MSU.host.readText(fileOf(type, id)); }
    catch (e) { return { ok: false, error: String(e && e.message || e), bad: [], badCount: 0, note: [], rows: [], comps: [] }; }
    if (text === null || text === undefined) return { ok: false, error: 'the file ' + fileOf(type, id) + ' is gone', bad: [], badCount: 0, note: [], rows: [], comps: [] };
    const p = parse(text, type, id === 'example' ? EXAMPLE[type] : id);
    p.id = id;
    p.builtIn = id === 'example';
    if (p.ok) cache.set(key, p);
    return p;
  }
  function slugOf(s) { return String(s || '').toLowerCase().replace(/\.(csv|tsv|txt)$/i, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'file'; }
  // check a file, and keep it when it can be read (bad rows are fine - they are listed). Returns the parsed file (+ id).
  async function add(type, fileName, text) {
    const p = parse(text, type, fileName);
    if (!p.ok) return p;
    const base = slugOf(p.title && p.title !== fileName ? p.title : fileName);
    const have = (await list(type)).map(function (e) { return e.id; });
    let id = base === 'example' ? 'example-2' : base, k = 2;
    while (have.indexOf(id) >= 0) id = base + '-' + (k++);
    await MSU.host.writeText(fileOf(type, id), text);
    p.id = id;
    cache.set(type + ':' + id, p);
    await list(type);
    MSU.emit('ancestry', { type: type, id: id, action: 'add' });
    return p;
  }
  async function remove(type, id) {
    if (id === 'example') return false;
    cache.delete(type + ':' + id);
    try { await MSU.host.deleteText(fileOf(type, id)); } catch (e) { /* gone already */ }
    await list(type);
    MSU.emit('ancestry', { type: type, id: id, action: 'remove' });
    return true;
  }

  // ---------------------------------------------------------------- AADR look-up (PCA / ancestry: show on the map)
  let idx = { set: null, byId: null, byPop: null };
  function match(id, pop) {
    const set = MSU.data.get('aadr');
    if (!set) return { row: -1, pop: [] };
    if (idx.set !== set) {
      const iId = set.columns.indexOf('id'), iG = set.columns.indexOf('group');
      idx = { set: set, byId: new Map(), byPop: new Map() };
      set.rows.forEach(function (r, i) {
        if (iId >= 0 && r[iId]) { const k = String(r[iId]).trim().toLowerCase(); if (!idx.byId.has(k)) idx.byId.set(k, i); }
        if (iG >= 0 && r[iG]) { const k = String(r[iG]).trim().toLowerCase(); let a = idx.byPop.get(k); if (!a) { a = []; idx.byPop.set(k, a); } a.push(i); }
      });
    }
    const k = String(id || '').trim().toLowerCase();
    let row = idx.byId.has(k) ? idx.byId.get(k) : -1;
    if (row < 0 && k.indexOf('.') < 0) { // AADR ids often carry a .AG / .DG / .SG ending
      for (const end of ['.ag', '.dg', '.sg', '.ho']) { if (idx.byId.has(k + end)) { row = idx.byId.get(k + end); break; } }
    }
    return { row: row, pop: idx.byPop.get(String(pop || '').trim().toLowerCase()) || [] };
  }
  function showOnMap(id, pop) {
    const m = match(id, pop);
    if (m.row >= 0) { MSU.shell.open('map'); MSU.map.select('sample', m.row); MSU.shell.status(id + ' on the map'); return 'sample'; }
    if (m.pop.length) { MSU.shell.open('map'); MSU.map.select('sample', m.pop[0]); MSU.shell.status(pop + ': ' + nf(m.pop.length) + ' AADR sample' + (m.pop.length === 1 ? '' : 's') + ' with this population name - showing the first'); return 'population'; }
    return '';
  }

  // ---------------------------------------------------------------- shared bits for the two CSV kinds
  function compColor(j) { const p = MSU.palettes; return j < 10 ? p.color(j) : p.variation(p.color(j % 10), 1.2, Math.floor(j / 10)); }
  const last = { ancestry: null, pca: null };
  function ui() { return MSU.charts.ui; }
  function badRow(b) { return el('div', { class: 'ch-r' }, el('b', null, 'line ' + b.line), el('span', null, ': ' + b.why), el('div', { class: 'muted ch-r-t' }, b.text)); }
  function showBad(api, p, title) {
    return api.showList({ title: title || 'Bad rows in ' + (p.title || p.name), list: p.bad, row: badRow,
      head: p.error ? el('p', { class: 'ch-bad' }, p.error) : null, empty: 'No bad rows.',
      more: p.badCount > p.bad.length ? nf(p.badCount) + ' bad rows in all.' : 'Fix them in the file and load it again.' });
  }
  function loadControls(type) {
    return {
      id: 'load', label: 'File',
      make: function (d, o, M, api) {
        const file = el('input', { type: 'file', accept: '.csv,.tsv,.txt', hidden: true });
        file.addEventListener('change', async function () {
          const f = file.files && file.files[0];
          file.value = '';
          if (!f) return;
          MSU.shell.status('Reading ' + f.name + '…');
          let p;
          try { p = await add(type, f.name, await f.text()); } catch (e) { MSU.shell.status('Could not load ' + f.name + ': ' + (e && e.message || e)); return; }
          if (!p.ok) { MSU.shell.status('Not loaded: ' + p.error); showBad(api, p, 'Not loaded: ' + f.name); return; }
          api.setOpt('set', p.id);
          await api.refresh();
          MSU.shell.status('Loaded ' + f.name + ': ' + nf(p.rows.length) + ' samples' + (p.badCount ? ', ' + nf(p.badCount) + ' bad rows (listed)' : ''));
          if (p.badCount) showBad(api, p);
        });
        const p = last[type];
        const kids = [file, el('button', { class: 'btn small', id: 'ch-load-' + type, title: 'Load a CSV file (format: docs\\DATA-FORMATS.md)', onclick: function () { file.click(); } }, 'Load CSV…')];
        if (o.set !== 'example') kids.push(el('button', { class: 'btn small', id: 'ch-remove-' + type, title: 'Remove this file from MeeStory U (your own copy stays where it was)', onclick: async function () { await remove(type, o.set); api.setOpt('set', 'example'); api.refresh(); } }, 'Remove'));
        if (p && p.badCount) kids.push(el('button', { class: 'btn small', id: 'ch-bad-' + type, onclick: function () { showBad(api, p); } }, 'Bad rows (' + nf(p.badCount) + ')'));
        return el('span', { class: 'ch-inl ch-load' }, kids);
      },
    };
  }
  function setControl(type) {
    return { id: 'set', label: 'Data',
      make: function (d, o, M, api) { return ui().select(cachedList(type).map(function (e) { return [e.id, e.name]; }), o.set, function (v) { api.setOpt('set', v); api.refresh(); }, 'ch-set-' + type, 'Which loaded file'); } };
  }
  async function buildCsv(type, q) {
    const have = await list(type);
    let id = q.set;
    const note = [];
    if (!have.some(function (e) { return e.id === id; })) { note.push('The file "' + id + '" is gone - showing the example'); id = 'example'; }
    const p = await get(type, id);
    last[type] = p;
    const out = { kind: type, parsed: p, missing: p.ok ? '' : 'This file could not be read: ' + p.error, note: note.concat(p.note || []) };
    return out;
  }
  function groupsOf(rows) {
    const by = new Map(), groups = [];
    rows.forEach(function (r, i) {
      let g = by.get(r.pop);
      if (g === undefined) { g = groups.length; by.set(r.pop, g); groups.push({ pop: r.pop, members: [], color: MSU.palettes.colorFor('population', r.pop) }); }
      groups[g].members.push(i);
    });
    return groups;
  }
  function sampleRow(type, P) {
    return function (i) {
      const r = P.rows[i];
      const m = match(r.id, r.pop);
      const parts = r.vals.map(function (v, j) { return { j: j, v: v }; });
      if (type === 'ancestry') parts.sort(function (a, b) { return b.v - a.v; });
      const txt = parts.slice(0, 4).map(function (x) { return P.comps[x.j] + ' ' + (type === 'ancestry' ? pct1(x.v) : (Math.round(x.v * 10000) / 10000)); }).join(' · ');
      return el('div', { class: 'ch-r' },
        m.row >= 0 || m.pop.length ? el('button', { class: 'linkish', title: 'Show it on the map', onclick: function () { showOnMap(r.id, r.pop); } }, r.id) : el('b', null, r.id),
        el('span', { class: 'muted' }, ' ' + r.pop + ' · line ' + r.line), el('span', { class: 'ch-r-h' }, txt));
    };
  }

  // ================================================================ kind 'ancestry' (the striped DNA chart)
  MSU.charts.kind({
    id: 'ancestry',
    defaults: { set: 'example', order: 'pop', labels: true },
    rows: ['set', 'load', 'order', 'labels'],
    controls: [setControl('ancestry'), loadControls('ancestry'),
      { id: 'order', label: 'Order',
        make: function (d, o, M, api) { return ui().select([['pop', 'By population, then by the main part'], ['file', 'As in the file']], o.order, function (v) { api.setOpt('order', v); api.refresh(true); }, 'ch-order'); } }],
    fix: function (o) {
      if (!o.set || !knownSet('ancestry', o.set)) o.set = 'example';
      if (o.order !== 'file') o.order = 'pop';
    },
    query: function (o) { return { set: o.set }; },
    build: function (q) { return buildCsv('ancestry', q); },
    shape: function (B, o) {
      const P = B.parsed;
      const out = { kind: 'ancestry', unit: 'samples', measureName: 'Ancestry', dimName: P.title || '', missing: B.missing, note: (B.note || []).slice(), P: P,
        comps: [], groups: [], items: [], total: 0, empty: false, source: P.source || '' };
      if (out.missing) return out;
      out.comps = P.comps.map(function (name, j) { return { name: name, color: compColor(j) }; });
      const K = P.comps.length;
      const groups = groupsOf(P.rows);
      groups.forEach(function (g) {
        g.mean = new Array(K).fill(0);
        g.members.forEach(function (i) { P.rows[i].vals.forEach(function (v, j) { g.mean[j] += v; }); });
        g.mean = g.mean.map(function (v) { return v / g.members.length; });
        g.main = g.mean.indexOf(Math.max.apply(null, g.mean));
        if (o.order === 'pop') g.members = g.members.slice().sort(function (a, b) { return P.rows[b].vals[g.main] - P.rows[a].vals[g.main] || a - b; });
      });
      groups.forEach(function (g, gi) { g.start = out.items.length; g.count = g.members.length; g.members.forEach(function (i) { out.items.push({ r: i, g: gi }); }); });
      out.groups = groups;
      out.total = out.items.length;
      out.empty = !out.total;
      return out;
    },
    tip: function (t, n) {
      const N = t.items.length;
      if (n >= N) {
        const g = t.groups[n - N];
        if (!g) return '';
        return '<b>' + esc(g.pop) + '</b><br>' + nf(g.count) + ' sample' + (g.count === 1 ? '' : 's') + '<br>' + g.mean.map(function (v, j) { return { v: v, j: j }; }).sort(function (a, b) { return b.v - a.v; }).slice(0, 5)
          .map(function (x) { return esc(t.comps[x.j].name) + ' ' + pct1(x.v) + ' (average)'; }).join('<br>') + '<br><span class="muted">Click = its samples</span>';
      }
      const it = t.items[n];
      if (!it) return '';
      const r = t.P.rows[it.r];
      return '<b>' + esc(r.id) + '</b> · ' + esc(r.pop) + '<br>' + r.vals.map(function (v, j) { return { v: v, j: j }; }).sort(function (a, b) { return b.v - a.v; }).slice(0, 6)
        .map(function (x) { return '<i class="ch-sw" style="background:' + t.comps[x.j].color + '"></i>' + esc(t.comps[x.j].name) + ' ' + pct1(x.v); }).join('<br>') + '<br><span class="muted">Click = its population</span>';
    },
    records: function (t, n) {
      const N = t.items.length;
      const g = n >= N ? t.groups[n - N] : t.items[n] ? t.groups[t.items[n].g] : null;
      if (!g) return null;
      return { title: g.pop + ' (' + (t.P.title || 'loaded file') + ')', list: g.members, row: sampleRow('ancestry', t.P) };
    },
    table: function (t) {
      const K = t.comps.length;
      const rows = t.groups.map(function (g, gi) { return { n: t.items.length + gi, color: g.color, cells: [g.pop, nf(g.count)].concat(g.mean.map(pct1)) }; });
      const all = new Array(K).fill(0);
      t.items.forEach(function (it) { t.P.rows[it.r].vals.forEach(function (v, j) { all[j] += v; }); });
      return { head: ['Population', 'Samples'].concat(t.comps.map(function (c) { return c.name + ' (average)'; })), num: d3.range(1, K + 2), rows: rows,
        foot: ['Total (' + t.groups.length + ' populations)', nf(t.total)].concat(all.map(function (v) { return pct1(v / Math.max(1, t.total)); })), totalCol: 1,
        note: t.source ? 'Source: ' + t.source : 'No source line in the file' };
    },
    title: function (d, t) { return 'Ancestry: ' + (t.dimName || 'loaded file') + (t.comps && t.comps.length ? ' (' + t.comps.length + ' parts)' : ''); },
    foot: function (t) { return nf(t.total) + ' samples in ' + nf(t.groups.length) + ' populations, ' + t.comps.length + ' parts' + (t.source ? ' · source: ' + t.source : ''); },
    whatText: function () { return 'One thin bar per sample; its parts add up to 100%. From a CSV of published results you load (sample, population, K1, K2 ... - see docs\\DATA-FORMATS.md). Not filtered by the scope.'; },
    help: function () { return 'Hover = the numbers. Click a bar or a population name = that population\'s samples (a sample id that is also in AADR opens on the map). Bad rows in a file are listed, not dropped.'; },
  });

  // ================================================================ kind 'pca' (PCA scatter)
  function pcaOptions() { const p = last.pca; const n = p && p.ok ? p.comps.length : 2; return d3.range(1, n + 1).map(function (k) { return [String(k), p && p.ok ? p.comps[k - 1] : 'PC' + k]; }); }
  MSU.charts.kind({
    id: 'pca',
    defaults: { set: 'example', x: 1, y: 2, labels: true },
    rows: ['set', 'load', 'x', 'y', 'labels'],
    controls: [setControl('pca'), loadControls('pca'),
      { id: 'x', label: 'Across (x)', make: function (d, o, M, api) { return ui().select(pcaOptions(), String(o.x), function (v) { api.setOpt('x', Number(v)); api.refresh(true); }, 'ch-pcx'); } },
      { id: 'y', label: 'Up (y)', make: function (d, o, M, api) { return ui().select(pcaOptions(), String(o.y), function (v) { api.setOpt('y', Number(v)); api.refresh(true); }, 'ch-pcy'); } }],
    fix: function (o) {
      if (!o.set || !knownSet('pca', o.set)) o.set = 'example';
      o.x = Math.max(1, Math.round(Number(o.x) || 1));
      o.y = Math.max(1, Math.round(Number(o.y) || 2));
    },
    query: function (o) { return { set: o.set }; },
    build: function (q) { return buildCsv('pca', q); },
    shape: function (B, o) {
      const P = B.parsed;
      const out = { kind: 'pca', unit: 'samples', measureName: 'PCA', dimName: P.title || '', missing: B.missing, note: (B.note || []).slice(), P: P, groups: [], pts: [], total: 0, empty: false, source: P.source || '' };
      if (out.missing) return out;
      const K = P.comps.length;
      const xi = Math.min(K, o.x) - 1;
      let yi = Math.min(K, o.y) - 1;
      if (yi === xi) yi = xi === 0 ? 1 : 0;
      out.xi = xi; out.yi = yi; out.xName = P.comps[xi]; out.yName = P.comps[yi];
      out.groups = groupsOf(P.rows);
      out.groups.forEach(function (g, gi) {
        g.cx = 0; g.cy = 0;
        g.members.forEach(function (i) { const r = P.rows[i]; out.pts.push({ r: i, g: gi, x: r.vals[xi], y: r.vals[yi] }); g.cx += r.vals[xi]; g.cy += r.vals[yi]; });
        g.cx /= g.members.length; g.cy /= g.members.length; g.count = g.members.length;
      });
      out.total = out.pts.length;
      out.empty = !out.total;
      return out;
    },
    lit: function (t, n) {
      const N = t.pts.length;
      const gi = n >= N ? n - N : t.pts[n] ? t.pts[n].g : -1;
      const s = new Set();
      t.pts.forEach(function (p, i) { if (p.g === gi) s.add(i); });
      s.add(N + gi);
      return s;
    },
    click: function (t, n) {
      const p = t.pts[n];
      if (!p) return false;
      const r = t.P.rows[p.r];
      return !!showOnMap(r.id, r.pop);
    },
    tip: function (t, n) {
      const N = t.pts.length;
      if (n >= N) { const g = t.groups[n - N]; return g ? '<b>' + esc(g.pop) + '</b><br>' + nf(g.count) + ' samples<br>middle: ' + esc(t.xName) + ' ' + g.cx.toFixed(4) + ', ' + esc(t.yName) + ' ' + g.cy.toFixed(4) + '<br><span class="muted">Click = its samples</span>' : ''; }
      const p = t.pts[n];
      if (!p) return '';
      const r = t.P.rows[p.r];
      const m = match(r.id, r.pop);
      return '<b>' + esc(r.id) + '</b> · ' + esc(r.pop) + '<br>' + esc(t.xName) + ' ' + p.x.toFixed(4) + ' · ' + esc(t.yName) + ' ' + p.y.toFixed(4) + '<br><span class="muted">' +
        (m.row >= 0 ? 'Click = show it on the map' : m.pop.length ? 'Click = show its population on the map (' + nf(m.pop.length) + ' AADR samples)' : 'Not in the AADR samples (click = its population)') + ' · Shift+click = its population</span>';
    },
    records: function (t, n) {
      const N = t.pts.length;
      const g = n >= N ? t.groups[n - N] : t.pts[n] ? t.groups[t.pts[n].g] : null;
      if (!g) return null;
      return { title: g.pop + ' (' + (t.P.title || 'loaded file') + ')', list: g.members, row: sampleRow('pca', t.P) };
    },
    table: function (t) {
      const rows = t.groups.map(function (g, gi) { return { n: t.pts.length + gi, color: g.color, cells: [g.pop, nf(g.count), g.cx.toFixed(4), g.cy.toFixed(4)] }; });
      return { head: ['Population', 'Samples', t.xName + ' (middle)', t.yName + ' (middle)'], num: [1, 2, 3], rows: rows, foot: ['Total (' + t.groups.length + ' populations)', nf(t.total), '', ''], totalCol: 1,
        note: t.source ? 'Source: ' + t.source : 'No source line in the file' };
    },
    title: function (d, t) { return 'PCA: ' + (t.dimName || 'loaded file') + (t.xName ? ' (' + t.xName + ' × ' + t.yName + ')' : ''); },
    foot: function (t) { return nf(t.total) + ' samples in ' + nf(t.groups.length) + ' populations' + (t.source ? ' · source: ' + t.source : ''); },
    whatText: function () { return 'Each dot = one sample at its PC coordinates from a CSV you load (sample, population, PC1, PC2 ... - see docs\\DATA-FORMATS.md). Close dots = similar DNA in this analysis. Not filtered by the scope.'; },
    help: function () { return 'Hover = the sample (Highlight lights up its population). Click a dot = show it on the map (or its population when the id is not in AADR). Shift+click = its population\'s samples.'; },
  });

  // ================================================================ kind 'chancehist' (the chance check as a histogram)
  const TESTS = [['pair', 'Two word lists (same meanings)'], ['self', 'A list against itself (meanings shuffled once)'], ['semitic', 'Hebrew - Arabic known cognates (method check)'],
    ['romance', 'Latin → a Romance language (method check, word lists)']]; // v17
  // v17: the Romance languages for the "Against" picker (on this PC first; the catalog's when none is here)
  function romanceChoices() {
    const C = MSU.chance;
    const ids = C.romanceIds();
    const list = ids.length ? ids : C.ROMANCE.daughters;
    return list.map(function (id) { return [id, MSU.langs ? MSU.langs.name(id) : id]; });
  }
  function chanceRun(q) {
    const C = MSU.chance;
    const o = { runs: q.runs, seed: 1 };
    if (q.test === 'semitic') {
      const r = C.controlSemitic(o);
      const W = MSU.words.classes;
      r.list = C.SEMITIC.filter(function (x) { const a = W(x[1]).key2; return a && a === W(x[2]).key2; });
      r.listKind = 'semitic';
      return r;
    }
    if (q.test === 'self') { const r = C.controlSelf(q.a, o); r.list = []; r.listKind = 'none'; return r; }
    // two word lists: the same numbers as Words -> Check (not stored in its cache, so other charts are not changed)
    // v17: 'romance' = the same with Latin as the first list
    const rows = C.pairRows(q.a, q.b);
    const r = C.checkKeys(rows.map(function (x) { return x.wa.key2; }), rows.map(function (x) { return x.wb.key2; }), o);
    r.verdict = C.verdict(r);
    r.label = q.test === 'romance' ? 'Latin → ' + MSU.chartdata.langName(q.b) + ' (method check: a known family)' : MSU.chartdata.langName(q.a) + ' ⇄ ' + MSU.chartdata.langName(q.b);
    r.list = rows.filter(function (x) { return x.wa.key2 && x.wa.key2 === x.wb.key2; }).map(function (x) { return { lang: q.a, langB: q.b, c: x.c, wa: x.wa, wb: x.wb }; });
    r.listKind = 'matches';
    return r;
  }
  MSU.charts.kind({
    id: 'chancehist',
    defaults: { test: 'pair', a: 'japanese', b: 'hebrew', rb: 'spanish', runs: 1000, labels: true },
    rows: ['test', 'a', 'b', 'rb', 'runs', 'labels'],
    controls: [
      { id: 'test', label: 'Check', make: function (d, o, M, api) { return ui().select(TESTS, o.test, function (v) { api.setOpt('test', v); api.refresh(); }, 'ch-test'); } },
      { id: 'a', label: 'Language', show: function (d, o) { return o.test !== 'semitic' && o.test !== 'romance'; },
        make: function (d, o, M, api) { return ui().langSelect(o.a, function (v) { api.setOpt('a', v); api.refresh(); }, 'ch-lang-a'); } },
      { id: 'b', label: 'Against', show: function (d, o) { return o.test === 'pair'; },
        make: function (d, o, M, api) { return ui().langSelect(o.b, function (v) { api.setOpt('b', v); api.refresh(); }, 'ch-lang-b'); } },
      { id: 'rb', label: 'Latin against', show: function (d, o) { return o.test === 'romance'; },
        make: function (d, o, M, api) { return ui().select(romanceChoices(), o.rb, function (v) { api.setOpt('rb', v); api.refresh(); }, 'ch-lang-rb'); } },
      { id: 'runs', label: 'Shuffles', make: function (d, o, M, api) { return ui().select([['100', '100'], ['1000', '1,000'], ['5000', '5,000'], ['10000', '10,000']], String(o.runs), function (v) { api.setOpt('runs', Number(v)); api.refresh(); }, 'ch-runs', 'Seed 1 - the same settings always give the same picture'); } },
    ],
    fix: function (o) {
      if (!TESTS.some(function (x) { return x[0] === o.test; })) o.test = 'pair';
      const ids = MSU.sources.LANGUAGES.map(function (l) { return l.id; });
      if (ids.indexOf(o.a) < 0) o.a = 'japanese';
      if (ids.indexOf(o.b) < 0 || o.b === o.a) o.b = ids.find(function (x) { return x !== o.a; });
      o.runs = [100, 1000, 5000, 10000].indexOf(Number(o.runs)) >= 0 ? Number(o.runs) : 1000;
      if (MSU.chance && MSU.chance.ROMANCE.daughters.indexOf(o.rb) < 0) o.rb = 'spanish';
    },
    query: function (o) {
      if (o.test === 'romance') return { test: 'romance', a: 'latin', b: o.rb || 'spanish', runs: o.runs };
      return { test: o.test, a: o.a, b: o.test === 'pair' ? o.b : '', runs: o.runs };
    },
    build: async function (q) {
      const out = { kind: 'chancehist', missing: '', note: [], q: q };
      if (!MSU.chance || (q.test !== 'semitic' && !MSU.words.model())) { out.missing = 'The word lists are not loaded.'; return out; }
      if (q.test === 'romance') {
        const need = [q.a, q.b].filter(function (id) { return !MSU.sources.language(id); });
        if (need.length) { out.missing = 'Latin → Romance needs the language packs: ' + need.map(function (id) { return MSU.langs ? MSU.langs.name(id) : id; }).join(' + ') + ' (Sources → Languages: Get languages).'; return out; }
      }
      out.r = chanceRun(q);
      if (!out.r.n) out.missing = 'Nothing to compare (no meanings both lists have).';
      return out;
    },
    shape: function (B) {
      const out = { kind: 'chancehist', unit: 'shuffles', measureName: 'Chance check', dimName: '', missing: B.missing, note: (B.note || []).slice(), total: 0, empty: false };
      if (out.missing) return out;
      const r = B.r;
      out.r = r;
      out.dimName = r.label || '';
      out.bins = Math.max(r.hist.length, r.observed + 1);
      out.hist = d3.range(out.bins).map(function (c) { return r.hist[c] || 0; });
      out.total = d3.sum(out.hist);
      out.empty = !out.total;
      out.note.push(r.verdict ? r.verdict.text : '');
      // v16: a short word list (ASJP's 40 words) = a weak check, said under the chart
      const sn = MSU.langs && B.q.test !== 'semitic' ? MSU.langs.shortNote(B.q.test === 'pair' || B.q.test === 'romance' ? [B.q.a, B.q.b] : [B.q.a]) : '';
      if (sn) out.note.push('⚠ ' + sn);
      return out;
    },
    tip: function (t, n) {
      const r = t.r;
      if (n === t.bins) return '<b>The real lists: ' + nf(r.observed) + ' matches</b> of ' + nf(r.n) + ' meanings<br>chance about ' + r.mean.toFixed(1) + ' (± ' + r.sd.toFixed(1) + ')<br>' +
        pct1(r.p) + ' of the shuffles as good or better<br><span class="muted">Click = the matching meanings</span>';
      if (n === t.bins + 1) return '<b>Chance level</b><br>the shuffles average ' + r.mean.toFixed(2) + ' matches';
      if (n < 0 || n >= t.bins) return '';
      return '<b>' + nf(n) + ' match' + (n === 1 ? '' : 'es') + '</b><br>' + nf(t.hist[n]) + ' of ' + nf(r.runs) + ' shuffles (' + pct1(t.hist[n] / Math.max(1, r.runs)) + ')';
    },
    records: function (t, n) {
      const r = t.r;
      if (n !== t.bins) return { title: n < t.bins ? nf(t.hist[n]) + ' shuffles gave ' + nf(n) + ' matches' : 'Chance level', list: [], empty: 'A shuffle is a made-up pairing of the meanings - there are no records. Click the marked line for the real matches.' };
      if (r.listKind === 'semitic') return { title: 'Matching known cognates (' + r.list.length + ')', list: r.list, row: function (x) { return el('div', { class: 'ch-r' }, el('b', null, x[0]), el('span', { class: 'muted' }, ' Hebrew ' + x[1] + ' ⇄ Arabic ' + x[2])); } };
      return { title: 'The real matches: ' + (r.label || ''), list: r.list, kind: 'matches', empty: r.listKind === 'none' ? 'A list against itself has no word pairs to list.' : 'No matches.' };
    },
    table: function (t) {
      const r = t.r;
      const rows = t.hist.map(function (v, c) { return { n: c, cells: [nf(c) + (c === r.observed ? '  ◀ the real lists' : ''), nf(v), pct1(v / Math.max(1, r.runs))], muted: !v }; });
      return { head: ['Matches in a shuffle', 'Shuffles', '% of shuffles'], num: [1, 2], rows: rows, foot: ['Total shuffles', nf(t.total), '100%'], totalCol: 1,
        note: 'Real lists: ' + nf(r.observed) + ' of ' + nf(r.n) + ' meanings · chance about ' + r.mean.toFixed(1) + ' · ' + pct1(r.p) + ' of the shuffles as good or better · seed 1' };
    },
    title: function (d, t) { return 'Chance check: ' + (t.dimName || '') + ' - ' + nf(t.r ? t.r.runs : 0) + ' shuffles'; },
    foot: function (t) { return 'real ' + nf(t.r.observed) + ' matches, chance about ' + t.r.mean.toFixed(1) + ', ' + pct1(t.r.p) + ' of the shuffles as good or better'; },
    whatText: function () { return 'The bars: how many matches each shuffle of the meanings gave (made-up pairings). The marked line: the real lists. Far right of the bars = above chance.'; },
    help: function () { return 'Hover = the numbers. Click the marked line = the real matching meanings. A match = the same first two consonant classes (Words → Check). Above chance is a reason to look closer - not proof.'; },
  });

  MSU.ancestry = {
    TYPES: TYPES, EXAMPLE: EXAMPLE, BROKEN: BROKEN,
    parse: parse, list: list, cachedList: cachedList, get: get, add: add, remove: remove,
    exampleText: exampleText, match: match, showOnMap: showOnMap, compColor: compColor, chanceRun: chanceRun,
    forget: function () { cache.clear(); },
  };
})();
