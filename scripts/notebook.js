// MeeStory U - notebook.js (v12): the research notebook - notes with links, and the activity log.
//
//   A note:  { id, title, text, links: [link, ...], created, updated }      (store kind 'notes')
//   A link:  { type: 'word' | 'claim' | 'sample' | 'branch' | 'view', id, label, ... }
//     word   - key (concept key, e.g. 'c1248'), lang ('japanese' ...), id = key + '|' + lang
//     claim  - id = the claim's id (Words -> Claims)
//     sample - id = the AADR sample id (e.g. 'Loschbour.DG')
//     branch - tree ('y' | 'mt'), id = the branch name (e.g. 'R-M269')
//     view   - id = a saved view's id (views.js); a chart is linked as a saved view of the Charts page
//     track  - (v15) what = 'branch' | 'sample' | 'mine', tree ('y' | 'mt'; '' for a sample), id = the branch / sample id
//              opening it tracks that line on the Map again (track.js)
//   MSU.notebook.open(link) goes there (the right page, the right thing selected).
//
//   Activity (store kind 'activity', one record per day: { id: 'YYYY-MM-DD', n, kinds: { notes, claims, views } }):
//   every save / delete of a note, claim or view in the notebook's space adds 1 to that day.
//   Days from before v12 (no activity record) count the notes / claims / views created that day.
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };

  const TYPES = {
    word: { name: 'Word', icon: 'あ' },
    claim: { name: 'Claim', icon: '⇄' },
    sample: { name: 'Sample', icon: '●' },
    branch: { name: 'Branch', icon: '⑂' },
    view: { name: 'Saved view', icon: '☆' },
    track: { name: 'Tracking', icon: '⌖' }, // v15
  };
  const TRACKED = ['notes', 'claims', 'views'];

  let spaceName = 'main';
  let pending = Promise.resolve();

  function space() { return MSU.store.space(spaceName); }
  function day(d) { return MSU.stamp(d ? new Date(d) : new Date()).slice(0, 10); }
  function langName(id) { const l = MSU.sources.language(id); return l ? l.name : id || ''; }
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }

  // ---------------------------------------------------------------- links
  function linkId(l) {
    if (!l) return '';
    if (l.type === 'word') return (l.key || '') + '|' + (l.lang || '');
    if (l.type === 'branch') return (l.tree || '') + ':' + (l.id || '');
    if (l.type === 'track') return (l.what || '') + ':' + (l.tree || '') + ':' + (l.id || '');
    return String(l.id || '');
  }
  function sameLink(a, b) { return a && b && a.type === b.type && linkId(a) === linkId(b); }
  function cleanLink(l) {
    if (!l || !TYPES[l.type]) throw new Error('a link needs a type: ' + Object.keys(TYPES).join(', '));
    const out = { type: l.type, label: String(l.label || '').slice(0, 200) };
    if (l.type === 'word') {
      let key = l.key, lang = l.lang;
      if (!key && typeof l.id === 'string' && l.id.indexOf('|') > 0) { key = l.id.split('|')[0]; lang = l.id.split('|')[1]; }
      if (!key) throw new Error('a word link needs its concept key');
      out.key = String(key); out.lang = MSU.sources.language(lang) ? lang : '';
      out.id = out.key + '|' + out.lang;
    } else if (l.type === 'branch') {
      if (l.tree !== 'y' && l.tree !== 'mt') throw new Error('a branch link needs its tree (y or mt)');
      if (!l.id) throw new Error('a branch link needs the branch name');
      out.tree = l.tree; out.id = String(l.id);
    } else if (l.type === 'track') { // v15
      const what = ['branch', 'sample', 'mine'].indexOf(l.what) >= 0 ? l.what : '';
      if (!what) throw new Error('a tracking link needs what it tracks (branch, sample or mine)');
      if (what !== 'sample' && l.tree !== 'y' && l.tree !== 'mt') throw new Error('a tracking link needs its tree (y or mt)');
      if (what !== 'mine' && !l.id) throw new Error('a tracking link needs the branch or sample id');
      out.what = what; out.tree = what === 'sample' ? '' : l.tree; out.id = String(l.id || '');
    } else {
      if (!l.id) throw new Error('a ' + TYPES[l.type].name.toLowerCase() + ' link needs its id');
      out.id = String(l.id);
    }
    if (!out.label) out.label = defaultLabel(out);
    return out;
  }
  function defaultLabel(l) {
    if (l.type === 'word') {
      const m = MSU.words && MSU.words.model();
      const c = m && m.byKey.get(l.key);
      const w = c && l.lang && c.byLang[l.lang] ? c.byLang[l.lang][0] : null;
      return (c ? c.name : l.key) + (w ? ' · ' + w.main : '') + (l.lang ? ' (' + langName(l.lang) + ')' : '');
    }
    if (l.type === 'branch') return (l.tree === 'y' ? 'Y-DNA ' : 'mtDNA ') + l.id;
    if (l.type === 'track') return 'Track ' + (l.what === 'sample' ? 'sample ' + l.id : l.what === 'mine' ? 'my ' + (l.tree === 'y' ? 'Y-DNA' : 'mtDNA') + ' line' : (l.tree === 'y' ? 'Y-DNA ' : 'mtDNA ') + l.id);
    return TYPES[l.type].name + ' ' + l.id;
  }
  function claimLabel(c) {
    const w = function (x) { return (x.script || x.translit || '?') + (x.meaning ? ' "' + x.meaning + '"' : '') + ' (' + langName(x.lang) + ')'; };
    return w(c.a) + ' ⇄ ' + w(c.b);
  }

  // Is the thing still there? -> { ok, label, detail }
  async function resolve(l) {
    try { l = cleanLink(l); } catch (e) { return { ok: false, label: '', detail: e.message }; }
    if (l.type === 'word') {
      const m = MSU.words && MSU.words.model();
      if (!m) return { ok: false, label: l.label, detail: 'the word lists are not loaded' };
      const c = m.byKey.get(l.key);
      if (!c) return { ok: false, label: l.label, detail: 'this concept is not in the word lists any more' };
      const ws = l.lang ? c.byLang[l.lang] || [] : [];
      return { ok: true, label: defaultLabel(l), detail: ws.length ? ws.map(function (w) { return w.main + (w.trans ? ' ' + w.trans : ''); }).slice(0, 3).join(', ') : c.n + ' words in ' + c.nLangs + ' languages' };
    }
    if (l.type === 'claim') {
      const c = await MSU.words.claims.get(l.id);
      if (!c) return { ok: false, label: l.label, detail: 'this claim was deleted' };
      return { ok: true, label: claimLabel(c), detail: (c.label || 'unknown') + ', confidence ' + c.confidence + ' of 5' + (c.source && c.source.book ? ', ' + c.source.book + (c.source.page ? ' p. ' + c.source.page : '') : ''), claim: c };
    }
    if (l.type === 'sample') {
      const i = MSU.map && MSU.map.findSample ? MSU.map.findSample(l.id) : -1;
      if (i < 0) return { ok: false, label: l.label, detail: MSU.data.ready('aadr') ? 'this sample is not in the AADR file on this PC' : 'the AADR samples are not downloaded yet' };
      const o = MSU.map.sampleInfo(i);
      return { ok: true, label: 'Sample ' + l.id, detail: [o.group, [o.locality, o.country].filter(Boolean).join(', '), o.date].filter(Boolean).join(' · ') };
    }
    if (l.type === 'branch') {
      if (!MSU.trees.ready(l.tree)) return { ok: false, label: l.label, detail: 'the ' + (l.tree === 'y' ? 'Y-DNA' : 'mtDNA') + ' tree is not loaded' };
      const m = MSU.trees.model(l.tree);
      if (!m || m.byId.get(l.id) === undefined) return { ok: false, label: l.label, detail: 'this branch is not in the tree' };
      return { ok: true, label: defaultLabel(l), detail: l.tree === 'y' ? 'YFull YTree' : 'PhyloTree Build 17' };
    }
    if (l.type === 'track') { // v15
      if (l.what === 'sample') {
        const set = MSU.data.get('aadr');
        const hit = set && MSU.track ? MSU.track.findSample(l.id) : null;
        if (!hit) return { ok: false, label: l.label, detail: set ? 'this sample is not in the AADR file on this PC' : 'the AADR samples are not downloaded yet' };
        return { ok: true, label: defaultLabel(l), detail: [hit.group, hit.country].filter(Boolean).join(' · ') + ' - its Y and mtDNA lines back to the roots' };
      }
      if (!MSU.trees.ready(l.tree)) return { ok: false, label: l.label, detail: 'the ' + (l.tree === 'y' ? 'Y-DNA' : 'mtDNA') + ' tree is not loaded' };
      if (l.what === 'mine') {
        const u = MSU.mydna ? MSU.mydna.you(l.tree) : null;
        return u ? { ok: true, label: defaultLabel(l), detail: 'your branch ' + u.id + ' (My DNA)' } : { ok: false, label: l.label, detail: 'no My DNA result on this PC' };
      }
      const m = MSU.trees.model(l.tree);
      if (!m || m.byId.get(l.id) === undefined) return { ok: false, label: l.label, detail: 'this branch is not in the tree' };
      return { ok: true, label: defaultLabel(l), detail: 'its trail through time + its line from the root' };
    }
    if (l.type === 'view') {
      const v = await MSU.views.get(l.id);
      if (!v) return { ok: false, label: l.label, detail: 'this saved view was deleted' };
      return { ok: true, label: v.name, detail: MSU.views.describe(v), view: v };
    }
    return { ok: false, label: l.label, detail: 'unknown link' };
  }

  // Go there. Returns true when the thing was found and shown.
  async function open(l) {
    try { l = cleanLink(l); } catch (e) { MSU.shell.status(e.message); return false; }
    let ok = false;
    if (l.type === 'word') ok = MSU.wordsview.openConcept(l.key, l.lang);
    else if (l.type === 'claim') ok = await MSU.wordsview.openClaim(l.id);
    else if (l.type === 'sample') ok = MSU.map.openSample(l.id);
    else if (l.type === 'branch') ok = MSU.treeview.show(l.tree, l.id);
    else if (l.type === 'view') { const v = await MSU.views.get(l.id); ok = !!v && (await MSU.views.apply(v)); }
    else if (l.type === 'track') ok = !!MSU.track && MSU.track.openLink(l); // v15
    if (!ok) MSU.shell.status('Could not open ' + (l.label || defaultLabel(l)) + ' - it is not there any more (or its data is not loaded)');
    return ok;
  }

  // Suggestions for the link picker: type + typed text -> up to n links
  function search(type, text, n) {
    n = n || 12;
    const q = String(text || '').normalize('NFC').toLowerCase().trim();
    const out = [];
    if (type === 'word') {
      const m = MSU.words && MSU.words.model();
      if (!m || !q) return Promise.resolve(out);
      // the concept named exactly that first, then names that start with it, then the rest
      const cands = [];
      for (const c of m.concepts) {
        if (c.name.indexOf(q) < 0 && c.hay.indexOf(q) < 0) continue;
        cands.push({ c: c, r: c.name === q ? 0 : c.name.indexOf(q) === 0 ? 1 : c.name.indexOf(q) >= 0 ? 2 : 3 });
        if (cands.length >= 400) break;
      }
      cands.sort(function (a, b) { return a.r - b.r; });
      for (const x of cands) {
        const c = x.c;
        if (out.length >= n) break;
        const langs = Object.keys(c.byLang);
        // the language whose word matched (else every language of the concept, one link each)
        const hit = langs.filter(function (lg) { return c.byLang[lg].some(function (w) { return w.hay.indexOf(q) >= 0; }); });
        (hit.length && c.name.indexOf(q) < 0 ? hit : langs).forEach(function (lg) { if (out.length < n) out.push(cleanLink({ type: 'word', key: c.key, lang: lg })); });
      }
      return Promise.resolve(out);
    }
    if (type === 'claim') {
      return MSU.words.claims.list().then(function (list) {
        list.filter(function (c) { return !q || MSU.words.claims.matches(c, { search: q }); }).slice(-n).reverse()
          .forEach(function (c) { out.push(cleanLink({ type: 'claim', id: c.id, label: claimLabel(c) })); });
        return out;
      });
    }
    if (type === 'sample') {
      const set = MSU.map && MSU.map.samplesSet ? MSU.map.samplesSet() : null;
      if (!set || !q) return Promise.resolve(out);
      const iId = set.columns.indexOf('id'), iG = set.columns.indexOf('group');
      for (let i = 0; i < set.rows.length && out.length < n; i++) {
        const r = set.rows[i];
        if (String(r[iId]).toLowerCase().indexOf(q) >= 0 || String(r[iG] || '').toLowerCase().indexOf(q) >= 0) out.push(cleanLink({ type: 'sample', id: r[iId], label: 'Sample ' + r[iId] + (r[iG] ? ' · ' + r[iG] : '') }));
      }
      return Promise.resolve(out);
    }
    if (type === 'branch') {
      if (!q) return Promise.resolve(out);
      ['mt', 'y'].forEach(function (tree) {
        if (!MSU.trees.ready(tree)) return;
        (MSU.trees.search(tree, text, n) || []).forEach(function (h) {
          const id = h.id !== undefined ? h.id : h.name !== undefined ? h.name : (typeof h.v === 'number' ? MSU.trees.id(tree, h.v) : null);
          if (id && out.length < n * 2) out.push(cleanLink({ type: 'branch', tree: tree, id: id }));
        });
      });
      return Promise.resolve(out.slice(0, n));
    }
    if (type === 'track') { // v15: branches of both trees, then samples (id or population)
      if (!q) return Promise.resolve(out);
      ['y', 'mt'].forEach(function (tree) {
        if (!MSU.trees.ready(tree)) return;
        (MSU.trees.search(tree, text, n) || []).forEach(function (h) { const id = MSU.trees.id(tree, h.v); if (id && out.length < n) out.push(cleanLink({ type: 'track', what: 'branch', tree: tree, id: id })); });
      });
      if (MSU.track) MSU.track.searchSamples(text, n).forEach(function (s) { if (out.length < n * 2) out.push(cleanLink({ type: 'track', what: 'sample', id: s.id, label: 'Track sample ' + s.id + (s.group ? ' · ' + s.group : '') })); });
      return Promise.resolve(out.slice(0, n));
    }
    if (type === 'view') {
      return MSU.views.list().then(function (list) {
        list.filter(function (v) { return !q || String(v.name).toLowerCase().indexOf(q) >= 0; }).slice(-n).reverse()
          .forEach(function (v) { out.push(cleanLink({ type: 'view', id: v.id, label: v.name })); });
        return out;
      });
    }
    return Promise.resolve(out);
  }

  // ---------------------------------------------------------------- notes
  function cleanNote(n) {
    n = n || {};
    const out = { title: String(n.title || '').slice(0, 200), text: String(n.text || ''), links: [] };
    (Array.isArray(n.links) ? n.links : []).forEach(function (l) {
      try { const c = cleanLink(l); if (!out.links.some(function (x) { return sameLink(x, c); })) out.links.push(c); } catch (e) { /* a broken link is dropped */ }
    });
    if (n.id) out.id = String(n.id);
    if (n.created) out.created = n.created;
    if (!out.title.trim()) out.title = firstLine(out.text) || 'Untitled note';
    return out;
  }
  function firstLine(t) { return String(t || '').split(/\r?\n/).map(function (s) { return s.trim(); }).find(Boolean) || ''; }

  const notes = {
    list: async function () {
      const l = await space().list('notes');
      return l.sort(function (a, b) { return String(b.updated).localeCompare(String(a.updated)); });
    },
    get: async function (id) { return await space().get('notes', id); },
    save: async function (n) { return await space().put('notes', cleanNote(n)); },
    remove: async function (id) { return await space().remove('notes', id); },
    // add a link to a note (id) or to a new note (id empty) -> the saved note
    addLink: async function (id, link, newTitle) {
      const c = cleanLink(link);
      const n = id ? await notes.get(id) : { title: newTitle || c.label, text: '', links: [] };
      if (!n) throw new Error('that note was deleted');
      n.links = (n.links || []).filter(function (x) { return !sameLink(x, c); }).concat([c]);
      return await notes.save(n);
    },
    removeLink: async function (id, link) {
      const n = await notes.get(id);
      if (!n) return null;
      n.links = (n.links || []).filter(function (x) { return !sameLink(x, link); });
      return await notes.save(n);
    },
    // notes that link to this thing
    linking: async function (link) {
      const all = await notes.list();
      return all.filter(function (n) { return (n.links || []).some(function (x) { return sameLink(x, link); }); });
    },
  };

  // ---------------------------------------------------------------- activity
  function bump(kind, when) {
    const d = day(when);
    const sp = space();
    pending = pending.then(async function () {
      const rec = (await sp.get('activity', d)) || { id: d, n: 0, kinds: {} };
      rec.n = (rec.n || 0) + 1;
      rec.kinds = Object.assign({}, rec.kinds);
      rec.kinds[kind] = (rec.kinds[kind] || 0) + 1;
      await sp.put('activity', rec);
    }).catch(function (e) { console.warn('[MSU] activity', e); });
    return pending;
  }
  MSU.on('store', function (ev) {
    if (!ev || ev.space !== spaceName || TRACKED.indexOf(ev.kind) < 0) return;
    if (ev.action !== 'put' && ev.action !== 'remove') return;
    bump(ev.kind);
  });

  // { 'YYYY-MM-DD': { n, kinds } } - activity records, plus created dates for days without one (older research)
  async function days() {
    const sp = space();
    const out = {};
    (await sp.list('activity')).forEach(function (r) { if (/^\d{4}-\d\d-\d\d$/.test(r.id)) out[r.id] = { n: r.n || 0, kinds: Object.assign({}, r.kinds), logged: true }; });
    for (const k of TRACKED) {
      (await sp.list(k)).forEach(function (r) {
        if (!r.created) return;
        const d = day(r.created);
        if (out[d] && out[d].logged) return;
        const x = out[d] || (out[d] = { n: 0, kinds: {}, logged: false });
        x.n++; x.kinds[k] = (x.kinds[k] || 0) + 1;
      });
    }
    return out;
  }

  // the calendar: weeks (columns, Monday first) x 7 days, ending this week. -> { cells: [{ day, n, col, row }], weeks, max, total, active }
  function calendar(dayMap, weeks, today) {
    weeks = weeks || 53;
    const end = today ? new Date(today + 'T12:00:00') : new Date();
    end.setHours(12, 0, 0, 0);
    const dow = (end.getDay() + 6) % 7; // Monday = 0
    const start = new Date(end); start.setDate(end.getDate() - dow - (weeks - 1) * 7);
    const cells = [];
    let max = 0, total = 0, active = 0;
    for (let c = 0; c < weeks; c++) {
      for (let r = 0; r < 7; r++) {
        const d = new Date(start); d.setDate(start.getDate() + c * 7 + r);
        if (d > end) continue;
        const key = day(d);
        const n = dayMap[key] ? dayMap[key].n : 0;
        if (n > max) max = n;
        total += n; if (n) active++;
        cells.push({ day: key, n: n, col: c, row: r, kinds: dayMap[key] ? dayMap[key].kinds : {} });
      }
    }
    return { cells: cells, weeks: weeks, max: max, total: total, active: active, from: cells.length ? cells[0].day : '', to: day(end) };
  }

  // claims added over time: weekly (or monthly when the span is long) buckets -> { buckets: [{ label, from, n, total }], step }
  function claimsOverTime(claims) {
    const ds = (claims || []).map(function (c) { return c.created ? new Date(c.created) : null; }).filter(function (d) { return d && !isNaN(d); }).sort(function (a, b) { return a - b; });
    if (!ds.length) return { buckets: [], step: 'week', total: 0 };
    const first = ds[0], last = new Date();
    const spanDays = (last - first) / 864e5;
    const step = spanDays > 7 * 104 ? 'month' : 'week';
    const keyOf = function (d) {
      if (step === 'month') return d.getFullYear() + '-' + MSU.pad2(d.getMonth() + 1);
      const m = new Date(d); m.setHours(12, 0, 0, 0); m.setDate(m.getDate() - (m.getDay() + 6) % 7);
      return day(m);
    };
    const buckets = [];
    const idx = {};
    const cur = new Date(first); cur.setHours(12, 0, 0, 0);
    if (step === 'month') cur.setDate(1); else cur.setDate(cur.getDate() - (cur.getDay() + 6) % 7);
    while (cur <= last && buckets.length < 400) {
      const k = keyOf(cur);
      idx[k] = buckets.length;
      buckets.push({ label: k, from: k, n: 0, total: 0 });
      if (step === 'month') cur.setMonth(cur.getMonth() + 1); else cur.setDate(cur.getDate() + 7);
    }
    ds.forEach(function (d) { const i = idx[keyOf(d)]; if (i !== undefined) buckets[i].n++; });
    let run = 0;
    buckets.forEach(function (b) { run += b.n; b.total = run; });
    return { buckets: buckets, step: step, total: run };
  }

  // ---------------------------------------------------------------- the two activity pictures (SVG text, for the page and the report)
  function themeColors(light) {
    const dark = light === undefined ? MSU.settings.resolvedTheme() === 'dark' : !light;
    return dark ? { bg: '#181c25', text: '#ebe7df', muted: '#9aa1ad', empty: '#262d3b', line: '#2b3242' } : { bg: '#ffffff', text: '#1f2229', muted: '#6a6f78', empty: '#ebe7de', line: '#dcd7cc' };
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function calendarSvg(cal, light) {
    const C = themeColors(light);
    const acc = MSU.palettes.current().colors[1];
    const cs = 12, gap = 3, left = 34, top = 46, W = left + cal.weeks * (cs + gap) + 16, H = top + 7 * (cs + gap) + 34;
    const lv = function (n) { if (!n) return 0; if (cal.max <= 4) return Math.min(4, n); return Math.min(4, 1 + Math.floor(3 * (n - 1) / Math.max(1, cal.max - 1))); };
    const op = [0, 0.3, 0.5, 0.75, 1];
    const p = [];
    p.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" font-family="Noto Sans, Segoe UI, sans-serif" role="img" aria-label="Research days">');
    p.push('<rect width="' + W + '" height="' + H + '" fill="' + C.bg + '"/>');
    p.push('<text x="14" y="20" font-size="14" font-weight="700" fill="' + C.text + '">Research days</text>');
    p.push('<text x="14" y="36" font-size="11" fill="' + C.muted + '">' + esc(nf(cal.active) + ' active days, ' + nf(cal.total) + ' saves (notes, claims, views) · ' + cal.from + ' – ' + cal.to) + '</text>');
    ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].forEach(function (t, r) { if (t) p.push('<text x="' + (left - 6) + '" y="' + (top + r * (cs + gap) + cs - 2) + '" font-size="9" text-anchor="end" fill="' + C.muted + '">' + t + '</text>'); });
    let lastM = -1;
    cal.cells.forEach(function (c) {
      if (c.row === 0) {
        const m = Number(c.day.slice(5, 7)) - 1;
        if (m !== lastM && c.col < cal.weeks - 1) { p.push('<text x="' + (left + c.col * (cs + gap)) + '" y="' + (top - 5) + '" font-size="9" fill="' + C.muted + '">' + MONTHS[m] + '</text>'); lastM = m; }
      }
      const l = lv(c.n);
      const fill = l ? acc : C.empty;
      p.push('<rect class="cal-day" data-day="' + c.day + '" data-n="' + c.n + '" x="' + (left + c.col * (cs + gap)) + '" y="' + (top + c.row * (cs + gap)) + '" width="' + cs + '" height="' + cs + '" rx="2" fill="' + fill + '"' + (l ? ' fill-opacity="' + op[l] + '"' : '') + '><title>' + c.day + ': ' + c.n + (c.n === 1 ? ' save' : ' saves') + '</title></rect>');
    });
    const ly = top + 7 * (cs + gap) + 12;
    p.push('<text x="' + (W - 16 - 5 * (cs + 2) - 34) + '" y="' + (ly + 9) + '" font-size="9" fill="' + C.muted + '">Less</text>');
    for (let i = 0; i < 5; i++) p.push('<rect x="' + (W - 16 - (5 - i) * (cs + 2) - 4) + '" y="' + ly + '" width="' + cs + '" height="' + cs + '" rx="2" fill="' + (i ? acc : C.empty) + '"' + (i ? ' fill-opacity="' + op[i] + '"' : '') + '/>');
    p.push('<text x="' + (W - 14) + '" y="' + (ly + 9) + '" font-size="9" text-anchor="end" fill="' + C.muted + '">More</text>');
    p.push('</svg>');
    return p.join('');
  }

  function claimsSvg(ot, light) {
    const C = themeColors(light);
    const acc = MSU.palettes.current().colors[1], acc2 = MSU.palettes.current().colors[3];
    const W = 760, H = 250, L = 46, R = 46, T = 46, B = 34;
    const p = [];
    p.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" font-family="Noto Sans, Segoe UI, sans-serif" role="img" aria-label="Claims added over time">');
    p.push('<rect width="' + W + '" height="' + H + '" fill="' + C.bg + '"/>');
    p.push('<text x="14" y="20" font-size="14" font-weight="700" fill="' + C.text + '">Claims added over time</text>');
    const b = ot.buckets;
    if (!b.length) {
      p.push('<text x="' + W / 2 + '" y="' + H / 2 + '" font-size="13" text-anchor="middle" fill="' + C.muted + '">No claims yet.</text></svg>');
      return p.join('');
    }
    p.push('<text x="14" y="36" font-size="11" fill="' + C.muted + '">' + esc(nf(ot.total) + ' claims · bars = added per ' + ot.step + ', line = the running total') + '</text>');
    const pw = W - L - R, ph = H - T - B;
    const maxN = Math.max(1, d3max(b, 'n')), maxT = Math.max(1, ot.total);
    const bw = pw / b.length;
    const yN = function (v) { return T + ph - v / maxN * ph; }, yT = function (v) { return T + ph - v / maxT * ph; };
    p.push('<line x1="' + L + '" y1="' + (T + ph) + '" x2="' + (L + pw) + '" y2="' + (T + ph) + '" stroke="' + C.line + '"/>');
    [0, maxN].forEach(function (v) { p.push('<text x="' + (L - 6) + '" y="' + (yN(v) + 4) + '" font-size="10" text-anchor="end" fill="' + C.muted + '">' + nf(v) + '</text>'); });
    [0, maxT].forEach(function (v) { p.push('<text x="' + (L + pw + 6) + '" y="' + (yT(v) + 4) + '" font-size="10" fill="' + acc2 + '">' + nf(v) + '</text>'); });
    b.forEach(function (x, i) {
      if (x.n) p.push('<rect class="cl-bar" data-n="' + x.n + '" x="' + (L + i * bw + bw * 0.12).toFixed(1) + '" y="' + yN(x.n).toFixed(1) + '" width="' + Math.max(1, bw * 0.76).toFixed(1) + '" height="' + (T + ph - yN(x.n)).toFixed(1) + '" fill="' + acc + '"><title>' + esc(x.label + ': ' + x.n + ' added, ' + x.total + ' in all') + '</title></rect>');
    });
    p.push('<path d="' + b.map(function (x, i) { return (i ? 'L' : 'M') + (L + (i + 0.5) * bw).toFixed(1) + ',' + yT(x.total).toFixed(1); }).join('') + '" fill="none" stroke="' + acc2 + '" stroke-width="2"/>');
    const every = Math.max(1, Math.ceil(b.length / 8));
    b.forEach(function (x, i) { if (i % every === 0) p.push('<text x="' + (L + (i + 0.5) * bw).toFixed(1) + '" y="' + (T + ph + 16) + '" font-size="9.5" text-anchor="middle" fill="' + C.muted + '">' + esc(x.label) + '</text>'); });
    p.push('</svg>');
    return p.join('');
  }
  function d3max(list, k) { let m = 0; list.forEach(function (x) { if (x[k] > m) m = x[k]; }); return m; }

  // ---------------------------------------------------------------- "+ Note" from other pages
  // A small menu under a button: add this link to a new note or to one of the recent notes.
  // link = a link, or a function that returns one (or a promise of one) - e.g. the Charts page saves a view first.
  function linkMenu(anchor, link) {
    const old = MSU.$('#nb-link-menu');
    if (old) { old.remove(); return; }
    const menu = el('div', { id: 'nb-link-menu', class: 'menu', role: 'menu', style: 'min-width:280px;max-width:380px' }, el('div', { class: 'menu-head' }, 'Add to the notebook'));
    const getLink = async function () { const l = typeof link === 'function' ? await link() : link; return cleanLink(l); };
    const done = function (n) {
      MSU.shell.status('Linked to the note "' + n.title + '" (Notebook page)');
      MSU.emit('notebook', { id: n.id });
    };
    const item = function (label, sub, fn, id) {
      return el('button', { class: 'menu-item', role: 'menuitem', id: id, onclick: async function () {
        close();
        try { done(await fn()); } catch (e) { MSU.shell.status('Could not add the link: ' + (e && e.message || e)); }
      } }, el('span', null, ''), el('span', null, label, sub ? el('div', { class: 'muted', style: 'font-size:11.5px' }, sub) : null), el('span'));
    };
    menu.appendChild(item('＋ New note', 'starts a note with this link', async function () { const l = await getLink(); return await notes.addLink('', l, l.label); }, 'nb-lm-new'));
    const list = el('div', { style: 'max-height:280px;overflow:auto' }, el('div', { class: 'muted', style: 'padding:6px 10px;font-size:12px' }, 'Loading your notes…'));
    menu.appendChild(list);
    menu.appendChild(el('button', { class: 'menu-item', role: 'menuitem', onclick: function () { close(); MSU.shell.open('notebook'); } }, el('span'), el('span', { class: 'muted' }, 'Open the Notebook page'), el('span')));
    notes.list().then(function (all) {
      list.innerHTML = '';
      if (!all.length) list.appendChild(el('div', { class: 'muted', style: 'padding:6px 10px;font-size:12px' }, 'No notes yet.'));
      all.slice(0, 10).forEach(function (n) {
        list.appendChild(item(n.title, (n.links || []).length + ' link' + ((n.links || []).length === 1 ? '' : 's') + ' · ' + String(n.updated || '').slice(0, 10),
          async function () { return await notes.addLink(n.id, await getLink()); }));
      });
    });
    const r = anchor.getBoundingClientRect();
    menu.style.top = Math.min(window.innerHeight - 380, r.bottom + 4) + 'px';
    menu.style.left = Math.max(8, Math.min(window.innerWidth - 390, r.left)) + 'px';
    document.body.appendChild(menu);
    const f = menu.querySelector('.menu-item'); if (f) f.focus();
    function close(ev) {
      if (ev && ev.type === 'keydown' && ev.key !== 'Escape') return;
      if (ev && ev.type === 'mousedown' && (menu.contains(ev.target) || anchor.contains(ev.target))) return;
      menu.remove();
      document.removeEventListener('mousedown', close, true);
      document.removeEventListener('keydown', close, true);
    }
    document.addEventListener('mousedown', close, true);
    document.addEventListener('keydown', close, true);
    return menu;
  }
  // the small "+ Note" button other pages put next to a thing
  function noteButton(link, cls) {
    const b = el('button', { class: 'btn small nb-note-btn' + (cls ? ' ' + cls : ''), title: 'Add this to a note in the Notebook', onclick: function (ev) { ev.stopPropagation(); linkMenu(b, link); } }, '＋ Note');
    return b;
  }

  MSU.notebook = {
    TYPES: TYPES,
    space: space,
    spaceName: function () { return spaceName; },
    useSpace: function (name) { spaceName = name || 'main'; }, // the self test uses its own space
    notes: notes,
    cleanLink: cleanLink, cleanNote: cleanNote, linkId: linkId, sameLink: sameLink, defaultLabel: defaultLabel, claimLabel: claimLabel,
    resolve: resolve, open: open, search: search,
    bump: bump, days: days, calendar: calendar, claimsOverTime: claimsOverTime, calendarSvg: calendarSvg, claimsSvg: claimsSvg,
    idle: function () { return pending; },
    linkMenu: linkMenu, noteButton: noteButton,
    day: day,
  };
})();
