// MeeStory U - notebookview.js (v12): the Notebook page - Notes | Saved views | Activity | Report.
// Settings "notebook": { tab, noteId, search, report: { title, intro, views: [id], notes: [id], activity, redraw, allSources } }
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const TABS = [['notes', 'Notes'], ['views', 'Saved views'], ['activity', 'Activity'], ['report', 'Report']];
  const REPORT_DEFAULTS = { title: '', intro: '', views: [], notes: [], activity: false, redraw: true, allSources: false };

  const N = {
    built: false, sec: null, bar: null, panes: {}, list: null, editor: null, search: null,
    notes: [], views: [], cur: null, saveTimer: 0, dirty: false, delArm: 0, picker: null, lastReport: null, busy: false,
  };

  function opts() {
    const o = Object.assign({ tab: 'notes', noteId: '', search: '' }, MSU.settings.get('notebook') || {});
    o.report = Object.assign({}, REPORT_DEFAULTS, o.report || {});
    if (!TABS.some(function (t) { return t[0] === o.tab; })) o.tab = 'notes';
    return o;
  }
  function setOpt(k, v) { const o = opts(); o[k] = v; MSU.settings.set('notebook', o); }
  function setReport(k, v) { const o = opts(); o.report[k] = v; MSU.settings.set('notebook', o); }
  function isActive() { return N.built && MSU.shell.current === 'notebook'; }
  function nb() { return MSU.notebook; }
  function day(s) { return String(s || '').slice(0, 10); }
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }
  function msg(box, text, cls) { if (box) { box.textContent = text; box.className = 'nb-msg ' + (cls || 'muted'); } MSU.shell.status(text); }

  // ---------------------------------------------------------------- tabs
  function setTab(t) {
    setOpt('tab', t);
    MSU.$$('#nb-tab button', N.bar).forEach(function (b) { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    Object.keys(N.panes).forEach(function (k) { N.panes[k].hidden = k !== t; });
    return render();
  }
  async function render() {
    const t = opts().tab;
    if (t === 'notes') return renderNotes();
    if (t === 'views') return renderViews();
    if (t === 'activity') return renderActivity();
    if (t === 'report') return renderReport();
  }

  // ---------------------------------------------------------------- Notes
  async function loadNotes() { N.notes = await nb().notes.list(); return N.notes; }
  async function renderNotes() {
    await flush();
    await loadNotes();
    renderList();
    const want = opts().noteId;
    const n = N.notes.find(function (x) { return x.id === want; }) || null;
    renderEditor(n);
  }
  function renderList() {
    const box = N.list;
    box.innerHTML = '';
    const q = String(N.search.value || '').toLowerCase().trim();
    const list = N.notes.filter(function (n) {
      if (!q) return true;
      const hay = [n.title, n.text].concat((n.links || []).map(function (l) { return l.label; })).join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    if (!N.notes.length) box.appendChild(el('div', { class: 'muted nb-empty' }, 'No notes yet. ＋ New note starts one - or use the ＋ Note buttons on the Map (a sample), Trees (a branch), Words (a word or a claim) and Charts.'));
    else if (!list.length) box.appendChild(el('div', { class: 'muted nb-empty' }, 'No notes match.'));
    const cur = opts().noteId;
    list.forEach(function (n) {
      const nl = (n.links || []).length;
      box.appendChild(el('button', { class: 'nb-item' + (n.id === cur ? ' on' : ''), 'data-note': n.id, onclick: function () { selectNote(n.id); } },
        el('div', { class: 'nb-item-title' }, n.title),
        el('div', { class: 'muted nb-item-meta' }, day(n.updated) + (nl ? ' · ' + nl + ' link' + (nl === 1 ? '' : 's') : '') + (n.text ? ' · ' + String(n.text).replace(/\s+/g, ' ').slice(0, 60) : ''))));
    });
  }
  async function selectNote(id) {
    await flush();
    setOpt('noteId', id || '');
    const n = id ? await nb().notes.get(id) : null;
    renderList();
    renderEditor(n);
    return n;
  }
  async function newNote(fields) {
    await flush();
    const n = await nb().notes.save(Object.assign({ title: 'New note ' + MSU.stamp().slice(0, 16), text: '', links: [] }, fields || {}));
    await show('notes', n.id);
    const t = MSU.$('#nb-title', N.editor); if (t) { t.focus(); t.select(); }
    return n;
  }

  function renderEditor(n) {
    const E = N.editor;
    E.innerHTML = '';
    N.cur = n ? JSON.parse(JSON.stringify(n)) : null;
    N.dirty = false; N.delArm = 0; N.picker = null;
    if (!n) {
      E.appendChild(el('div', { class: 'nb-empty muted' },
        el('p', null, el('b', null, 'Your research notebook. '), 'A note is free text plus links to the things it is about: words, claims, samples, branches and charts (saved views). Click a link to go there.'),
        el('p', null, 'Pick a note on the left, or ', el('button', { class: 'btn small primary', onclick: function () { newNote(); } }, '＋ New note'), '.')));
      return;
    }
    const title = el('input', { type: 'text', id: 'nb-title', class: 'nb-title', dir: 'auto', 'aria-label': 'Title', value: n.title, oninput: function () { N.cur.title = title.value; changed(); } });
    const text = el('textarea', { id: 'nb-text', class: 'nb-text', rows: '12', dir: 'auto', 'aria-label': 'Note', placeholder: 'Write here. Plain text - what you found, what you think, what to check next.', oninput: function () { N.cur.text = text.value; changed(); } });
    text.value = n.text || '';
    E.appendChild(title);
    E.appendChild(text);
    const linksHead = el('div', { class: 'nb-links-head' }, el('b', null, 'Links'), el('span', { class: 'muted' }, ' - click one to go there'), el('span', { class: 'grow' }),
      el('button', { class: 'btn small', id: 'nb-addlink', onclick: function () { togglePicker(); } }, '＋ Link…'));
    E.appendChild(linksHead);
    const pick = el('div', { class: 'nb-picker', id: 'nb-picker', hidden: true });
    E.appendChild(pick);
    const lbox = el('div', { class: 'nb-links', id: 'nb-links' });
    E.appendChild(lbox);
    renderLinks();
    const del = el('button', { class: 'btn small', id: 'nb-del', onclick: function () { deleteNote(); } }, 'Delete note');
    E.appendChild(el('div', { class: 'nb-foot row' },
      el('span', { class: 'muted', id: 'nb-saved' }, 'Written ' + day(n.created) + (day(n.updated) !== day(n.created) ? ' · changed ' + day(n.updated) : '') + ' · saved on this PC'),
      el('span', { class: 'grow' }), del));
  }
  function changed() {
    N.dirty = true;
    const s = MSU.$('#nb-saved', N.editor); if (s) s.textContent = 'Saving…';
    clearTimeout(N.saveTimer);
    N.saveTimer = setTimeout(flush, 700);
  }
  async function flush() {
    clearTimeout(N.saveTimer);
    if (!N.dirty || !N.cur) return null;
    N.dirty = false;
    try {
      const saved = await nb().notes.save(N.cur);
      N.cur.updated = saved.updated; N.cur.title = saved.title;
      const i = N.notes.findIndex(function (x) { return x.id === saved.id; });
      if (i >= 0) N.notes[i] = saved; else N.notes.unshift(saved);
      const s = MSU.$('#nb-saved', N.editor); if (s) s.textContent = 'Saved ' + MSU.stamp().slice(11, 16) + ' · on this PC';
      const item = N.list && MSU.$('.nb-item[data-note="' + saved.id + '"] .nb-item-title', N.list); if (item) item.textContent = saved.title;
      return saved;
    } catch (e) { msg(null, 'Could not save the note: ' + (e && e.message || e)); return null; }
  }
  async function deleteNote() {
    if (!N.cur) return false;
    if (!N.delArm || Date.now() - N.delArm > 4000) {
      N.delArm = Date.now();
      const b = MSU.$('#nb-del', N.editor); if (b) b.textContent = 'Click again to delete';
      return false;
    }
    N.dirty = false; clearTimeout(N.saveTimer);
    const id = N.cur.id;
    await nb().notes.remove(id);
    setOpt('noteId', '');
    MSU.shell.status('Note deleted');
    await renderNotes();
    return true;
  }

  function renderLinks() {
    const box = MSU.$('#nb-links', N.editor);
    if (!box || !N.cur) return;
    box.innerHTML = '';
    const links = N.cur.links || [];
    if (!links.length) { box.appendChild(el('div', { class: 'muted nb-nolinks' }, 'No links yet. ＋ Link… finds a word, claim, sample, branch or saved view.')); return; }
    links.forEach(function (l) {
      const T = nb().TYPES[l.type] || { name: l.type, icon: '•' };
      const detail = el('span', { class: 'muted nb-link-detail' }, '');
      const go = el('button', { class: 'nb-link-go', 'data-type': l.type, 'data-id': nb().linkId(l), title: 'Go there', onclick: function () { nb().open(l); } },
        el('span', { class: 'nb-link-icon', 'aria-hidden': 'true' }, T.icon), el('span', { class: 'nb-link-type' }, T.name), el('span', { class: 'nb-link-label' }, l.label), detail);
      const rm = el('button', { class: 'tbtn nb-link-rm', title: 'Remove this link (the thing itself stays)', 'aria-label': 'Remove link', onclick: function () {
        N.cur.links = (N.cur.links || []).filter(function (x) { return !nb().sameLink(x, l); });
        renderLinks(); changed();
      } }, '✕');
      const row = el('div', { class: 'nb-link' }, go, rm);
      box.appendChild(row);
      nb().resolve(l).then(function (r) {
        detail.textContent = r.detail ? ' · ' + r.detail : '';
        if (!r.ok) row.classList.add('gone');
      });
    });
  }
  function addLink(l) {
    if (!N.cur) return false;
    const c = nb().cleanLink(l);
    N.cur.links = (N.cur.links || []).filter(function (x) { return !nb().sameLink(x, c); }).concat([c]);
    renderLinks(); changed();
    return true;
  }
  function togglePicker(open) {
    const P = MSU.$('#nb-picker', N.editor);
    if (!P) return;
    const show = open === undefined ? P.hidden : open;
    P.hidden = !show;
    if (!show) return;
    P.innerHTML = '';
    const type = el('select', { id: 'nb-ltype', 'aria-label': 'Link to' });
    Object.keys(nb().TYPES).forEach(function (k) { type.appendChild(el('option', { value: k }, nb().TYPES[k].name)); });
    const q = el('input', { type: 'search', id: 'nb-lq', placeholder: 'Type to find (e.g. eye, L3, R-M269, Loschbour)…', style: 'flex:1;min-width:160px' });
    const res = el('div', { class: 'nb-lres', id: 'nb-lres' });
    let tok = 0;
    const run = async function () {
      const my = ++tok;
      const list = await nb().search(type.value, q.value, 14);
      if (my !== tok) return;
      res.innerHTML = '';
      if (!list.length) res.appendChild(el('div', { class: 'muted', style: 'padding:4px 6px;font-size:12.5px' }, q.value || type.value === 'claim' || type.value === 'view' ? 'Nothing found.' : 'Type a few letters.'));
      list.forEach(function (l) {
        res.appendChild(el('button', { class: 'menu-item nb-lres-item', onclick: function () { addLink(l); q.focus(); } }, el('span', null, nb().TYPES[l.type].icon), el('span', null, l.label), el('span', { class: 'muted' }, '＋')));
      });
    };
    type.addEventListener('change', run);
    q.addEventListener('input', run);
    P.appendChild(el('div', { class: 'row', style: 'gap:8px;flex-wrap:nowrap' }, type, q, el('button', { class: 'btn small', onclick: function () { togglePicker(false); } }, 'Done')));
    P.appendChild(res);
    P.appendChild(el('div', { class: 'muted', style: 'font-size:11.5px;margin-top:4px' }, 'Tip: the ＋ Note buttons on the other pages add the thing you are looking at.'));
    N.picker = { type: type, q: q, run: run };
    run();
    q.focus();
  }

  // ---------------------------------------------------------------- Saved views
  async function renderViews() {
    const P = N.panes.views;
    P.innerHTML = '';
    N.views = await MSU.views.list();
    const page = MSU.views.workPage();
    P.appendChild(el('div', { class: 'nb-views-head row' },
      el('button', { class: 'btn primary', id: 'nb-saveview', onclick: async function () {
        const v = await MSU.views.save('', page);
        MSU.shell.status('View saved: ' + v.name);
        renderViews();
      } }, '☆ Save the ' + (MSU.views.PAGE_NAMES[page] || page) + ' page as a view'),
      el('span', { class: 'muted' }, 'A view keeps the page, the scope, the chart and its options, and the palette. One click brings them all back. The top bar\'s ☆ Views menu has them too.')));
    if (!N.views.length) { P.appendChild(el('div', { class: 'nb-empty muted' }, 'No saved views yet.')); return; }
    const grid = el('div', { class: 'nb-views' });
    N.views.slice().reverse().forEach(function (v) {
      const thumb = el('div', { class: 'nb-thumb' });
      if (v.chart && v.chart.svg) thumb.appendChild(el('img', { alt: '', src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(v.chart.svg) }));
      else thumb.appendChild(el('div', { class: 'nb-thumb-page' }, MSU.views.PAGE_NAMES[v.page] || v.page));
      const name = el('div', { class: 'nb-view-name' }, v.name);
      let arm = 0;
      const delBtn = el('button', { class: 'btn small', onclick: async function () {
        if (!arm || Date.now() - arm > 4000) { arm = Date.now(); delBtn.textContent = 'Click again'; return; }
        await MSU.views.remove(v.id); renderViews();
      } }, 'Delete');
      const card = el('div', { class: 'nb-view', 'data-view': v.id },
        el('button', { class: 'nb-thumb-btn', title: 'Open this view', onclick: function () { MSU.views.apply(v); } }, thumb),
        name,
        el('div', { class: 'muted nb-view-meta' }, MSU.views.describe(v)),
        el('div', { class: 'muted nb-view-meta' }, 'Saved ' + day(v.created)),
        el('div', { class: 'row nb-view-btns' },
          el('button', { class: 'btn small primary', onclick: function () { MSU.views.apply(v); } }, 'Open'),
          MSU.notebook.noteButton({ type: 'view', id: v.id, label: v.name }),
          el('button', { class: 'btn small', onclick: function () {
            const inp = el('input', { type: 'text', value: v.name, style: 'width:100%' });
            const ok = async function () { await MSU.views.rename(v.id, inp.value); renderViews(); };
            inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') ok(); if (ev.key === 'Escape') renderViews(); });
            inp.addEventListener('blur', ok);
            name.innerHTML = ''; name.appendChild(inp); inp.focus(); inp.select();
          } }, 'Rename'),
          delBtn));
      grid.appendChild(card);
    });
    P.appendChild(grid);
  }

  // ---------------------------------------------------------------- Activity
  async function renderActivity() {
    const P = N.panes.activity;
    P.innerHTML = '';
    P.appendChild(el('div', { class: 'muted' }, 'Counting…'));
    const days = await nb().days();
    const cal = nb().calendar(days);
    const claims = await MSU.words.claims.list();
    const ot = nb().claimsOverTime(claims);
    const notes = await nb().notes.list(), views = await MSU.views.list();
    P.innerHTML = '';
    P.appendChild(el('div', { class: 'nb-stats row' },
      stat(nf(cal.active), 'research days (last year)'), stat(nf(notes.length), 'notes'), stat(nf(claims.length), 'claims'), stat(nf(views.length), 'saved views')));
    const c1 = el('div', { class: 'nb-svg', id: 'nb-cal' }); c1.innerHTML = nb().calendarSvg(cal);
    const c2 = el('div', { class: 'nb-svg', id: 'nb-claims' }); c2.innerHTML = nb().claimsSvg(ot);
    const dayBox = el('div', { class: 'nb-day', id: 'nb-day' }, el('span', { class: 'muted' }, 'Click a day to see what you saved then.'));
    c1.addEventListener('click', function (ev) {
      const r = ev.target && ev.target.closest ? ev.target.closest('[data-day]') : null;
      if (r) showDay(dayBox, r.getAttribute('data-day'), notes, claims, views, days);
    });
    P.appendChild(c1);
    P.appendChild(dayBox);
    P.appendChild(c2);
    P.appendChild(el('p', { class: 'muted', style: 'font-size:12px;max-width:760px' }, 'A research day = a day you saved or deleted a note, claim or view. Days before MeeStory U v12 count what was made that day. Both pictures can go into a report (Report → Research activity).'));
    N.lastActivity = { cal: cal, ot: ot };
  }
  function stat(n, t) { return el('div', { class: 'nb-stat' }, el('div', { class: 'nb-stat-n' }, n), el('div', { class: 'muted' }, t)); }
  function showDay(box, d, notes, claims, views, days) {
    box.innerHTML = '';
    const rec = days[d];
    box.appendChild(el('b', null, d + ': ' + (rec ? rec.n : 0) + ' save' + (rec && rec.n === 1 ? '' : 's')));
    const made = [];
    notes.forEach(function (n) { if (day(n.created) === d || day(n.updated) === d) made.push(['Note', n.title, function () { setTab('notes').then(function () { selectNote(n.id); }); }]); });
    claims.forEach(function (c) { if (day(c.created) === d || day(c.updated) === d) made.push(['Claim', nb().claimLabel(c), function () { MSU.wordsview.openClaim(c.id); }]); });
    views.forEach(function (v) { if (day(v.created) === d || day(v.updated) === d) made.push(['View', v.name, function () { MSU.views.apply(v); }]); });
    if (!made.length) { box.appendChild(el('span', { class: 'muted' }, ' - nothing that is still here (deleted since, or only changed)')); return; }
    const ul = el('div', { class: 'nb-day-list' });
    made.slice(0, 30).forEach(function (m) { ul.appendChild(el('button', { class: 'mr-link', onclick: m[2] }, m[0] + ': ' + m[1])); });
    box.appendChild(ul);
  }

  // ---------------------------------------------------------------- Report
  async function renderReport() {
    const P = N.panes.report;
    P.innerHTML = '';
    const o = opts().report;
    const views = await MSU.views.list(), notes = await nb().notes.list();
    // drop ids that are gone
    const vIds = o.views.filter(function (id) { return views.some(function (v) { return v.id === id; }); });
    const nIds = o.notes.filter(function (id) { return notes.some(function (n) { return n.id === id; }); });
    const form = el('div', { class: 'rp-form' });
    const title = el('input', { type: 'text', id: 'rp-title', placeholder: 'MeeStory U research report', value: o.title, oninput: function () { setReport('title', title.value); } });
    const intro = el('textarea', { id: 'rp-intro', rows: '3', placeholder: 'A few lines at the top (optional)', oninput: function () { setReport('intro', intro.value); } });
    intro.value = o.intro || '';
    form.appendChild(el('label', { class: 'rp-f' }, el('span', null, 'Title'), title));
    form.appendChild(el('label', { class: 'rp-f' }, el('span', null, 'Introduction'), intro));
    const pickList = function (id, head, items, chosen, key, label, sub) {
      const box = el('div', { class: 'rp-pick', id: id });
      const all = el('button', { class: 'btn small', onclick: function () { const on = chosen.length < items.length; setReport(key, on ? items.map(function (x) { return x.id; }) : []); renderReport(); } }, chosen.length < items.length ? 'All' : 'None');
      box.appendChild(el('div', { class: 'rp-pick-head' }, el('b', null, head), el('span', { class: 'muted' }, ' ' + chosen.length + ' of ' + items.length), el('span', { class: 'grow' }), items.length ? all : null));
      if (!items.length) box.appendChild(el('div', { class: 'muted', style: 'font-size:12.5px' }, key === 'views' ? 'No saved views yet - Charts: ☆ Save view (or ＋ Note).' : 'No notes yet.'));
      items.forEach(function (x) {
        const cb = el('input', { type: 'checkbox', 'data-id': x.id, onchange: function () {
          const cur = opts().report[key].filter(function (k) { return k !== x.id && items.some(function (y) { return y.id === k; }); });
          if (cb.checked) cur.push(x.id);
          // keep the order of the list
          setReport(key, items.map(function (y) { return y.id; }).filter(function (k) { return cur.indexOf(k) >= 0; }));
          refreshCount(box, key, items.length);
        } });
        cb.checked = chosen.indexOf(x.id) >= 0;
        box.appendChild(el('label', { class: 'check rp-item' }, cb, el('span', null, label(x), el('span', { class: 'muted' }, sub(x)))));
      });
      return box;
    };
    const chartViews = views.filter(function (v) { return v.chart; }).concat(views.filter(function (v) { return !v.chart; }));
    form.appendChild(pickList('rp-views', 'Charts (saved views)', chartViews, vIds, 'views', function (v) { return v.name; }, function (v) { return ' · ' + MSU.views.describe(v); }));
    form.appendChild(pickList('rp-notes', 'Notes', notes, nIds, 'notes', function (n) { return n.title; }, function (n) { return ' · ' + (n.links || []).length + ' links · ' + day(n.updated); }));
    const ck = function (id, key, text, hint) {
      const c = el('input', { type: 'checkbox', id: id, onchange: function () { setReport(key, c.checked); } });
      c.checked = !!o[key];
      return el('label', { class: 'check rp-opt', title: hint || '' }, c, text);
    };
    form.appendChild(el('div', { class: 'rp-opts' },
      ck('rp-activity', 'activity', 'Research activity (the calendar + claims over time)'),
      ck('rp-redraw', 'redraw', 'Draw the charts again now (light colours for paper, today\'s data)', 'Off = the pictures as they were when each view was saved'),
      ck('rp-all', 'allSources', 'List every dataset in the sources (not only the ones used)')));
    const out = el('div', { class: 'nb-msg muted', id: 'rp-msg' }, 'Every chart carries its source line and, for word matches, its chance check.');
    const btn = function (id, text, fn, primary) {
      return el('button', { class: 'btn' + (primary ? ' primary' : ''), id: id, onclick: async function () {
        if (N.busy) return;
        N.busy = true;
        MSU.$$('.rp-btns button', P).forEach(function (b) { b.disabled = true; });
        try { await fn(); } catch (e) { msg(out, 'Failed: ' + (e && e.message || e), 'bad'); console.error(e); }
        finally { N.busy = false; MSU.$$('.rp-btns button', P).forEach(function (b) { b.disabled = false; }); }
      } }, text);
    };
    const frame = el('iframe', { id: 'rp-frame', class: 'rp-frame', title: 'Report preview' });
    form.appendChild(el('div', { class: 'row rp-btns' },
      btn('rp-preview', 'Preview', async function () { msg(out, 'Making the report…'); const r = await MSU.report.build(opts().report); N.lastReport = r; showPreview(frame, r.html); msg(out, done(r, 'Preview ready'), r.missing.length ? 'bad' : 'good'); }, true),
      btn('rp-save', 'Save HTML', async function () { msg(out, 'Making the report…'); const r = await MSU.report.save(opts().report); N.lastReport = r; showPreview(frame, r.html); msg(out, done(r, r.where ? 'Saved ' + r.where : 'Saved (see your browser downloads)'), r.missing.length ? 'bad' : 'good'); }),
      btn('rp-print-btn', 'Print / PDF…', async function () { msg(out, 'Making the report…'); const r = await MSU.report.build(opts().report); N.lastReport = r; showPreview(frame, r.html); await MSU.report.print(null, r); msg(out, done(r, 'Sent to the printer - pick "Microsoft Print to PDF" for a PDF'), 'good'); }),
      el('span', { class: 'grow' }),
      btn('rp-bibcsv', 'Bibliography CSV', async function () { const b = await MSU.report.saveBibliography(opts().report, 'csv'); msg(out, b.list.length + ' sources · ' + (b.where ? 'saved ' + b.where : 'saved (see your browser downloads)'), 'good'); }),
      btn('rp-bibtex', 'BibTeX', async function () { const b = await MSU.report.saveBibliography(opts().report, 'bibtex'); msg(out, b.list.length + ' sources · ' + (b.where ? 'saved ' + b.where : 'saved (see your browser downloads)'), 'good'); })));
    form.appendChild(out);
    P.appendChild(el('div', { class: 'rp-wrap' }, form, el('div', { class: 'rp-prev' }, frame)));
    if (N.lastReport) showPreview(frame, N.lastReport.html);
  }
  function done(r, first) {
    const ok = r.charts.filter(function (c) { return c.ok; }).length;
    return first + ' · ' + ok + ' of ' + r.charts.length + ' views, ' + r.notes + ' notes, ' + r.sources.length + ' sources · ' + Math.round(r.ms) + ' ms' + (r.missing.length ? ' · missing: ' + r.missing.join('; ') : '');
  }
  function refreshCount(box, key, total) {
    const c = box.querySelector('.rp-pick-head .muted');
    if (c) c.textContent = ' ' + opts().report[key].length + ' of ' + total;
  }
  function showPreview(frame, html) {
    try { const d = frame.contentWindow.document; d.open(); d.write(html); d.close(); }
    catch (e) { console.warn('[MSU] report preview', e); }
  }

  // open the page on a tab (and a note) and wait until it is drawn
  async function show(tab, noteId) {
    setOpt('tab', tab);
    if (noteId !== undefined) setOpt('noteId', noteId);
    if (isActive()) return await setTab(tab);
    MSU.shell.open('notebook');
    return await N.renderP;
  }

  // ---------------------------------------------------------------- the page
  function build(sec) {
    sec.classList.add('nb-page');
    N.sec = sec;
    const tabs = el('div', { class: 'seg small', id: 'nb-tab', role: 'radiogroup', 'aria-label': 'Notebook' });
    TABS.forEach(function (t) { tabs.appendChild(el('button', { 'data-tab': t[0], role: 'radio', onclick: function () { setTab(t[0]); } }, t[1])); });
    N.bar = el('div', { class: 'tr-toolbar nb-toolbar' }, tabs, el('span', { class: 'grow' }),
      el('button', { class: 'btn small primary', id: 'nb-new', onclick: function () { newNote(); } }, '＋ New note'));
    sec.appendChild(N.bar);
    N.search = el('input', { type: 'search', id: 'nb-search', placeholder: 'Find in notes…', value: opts().search, oninput: function () { setOpt('search', N.search.value); renderList(); } });
    N.list = el('div', { class: 'nb-list', id: 'nb-list', role: 'list' });
    N.editor = el('div', { class: 'nb-editor', id: 'nb-editor' });
    N.panes.notes = el('div', { class: 'nb-pane nb-notes' }, el('div', { class: 'nb-left' }, N.search, N.list), N.editor);
    N.panes.views = el('div', { class: 'nb-pane nb-pad' });
    N.panes.activity = el('div', { class: 'nb-pane nb-pad' });
    N.panes.report = el('div', { class: 'nb-pane nb-pad' });
    const main = el('div', { class: 'nb-main' });
    Object.keys(N.panes).forEach(function (k) { N.panes[k].hidden = true; main.appendChild(N.panes[k]); });
    sec.appendChild(main);
    N.built = true;
    MSU.on('page', function (id) {
      if (id === 'notebook') N.renderP = setTab(opts().tab);
      else flush();
    });
    // a link added from another page (+ Note) / a view saved from the top bar
    MSU.on('notebook', function (e) { if (e && e.id && !isActive()) setOpt('noteId', e.id); if (isActive()) render(); });
    MSU.on('store', function (e) {
      if (!e || !isActive() || e.space !== nb().spaceName()) return;
      if (e.kind === 'views' && opts().tab === 'views') renderViews();
    });
  }

  MSU.notebookview = {
    build: build,
    openTab: function (t) { return show(t); },
    openNote: async function (id) { await show('notes', id); return N.cur; },
    newNote: newNote,
    state: function () {
      return { tab: opts().tab, noteId: opts().noteId, notes: N.notes.length, listed: N.list ? MSU.$$('.nb-item', N.list).length : 0,
        editing: N.cur ? N.cur.id : '', links: N.cur ? (N.cur.links || []).length : 0, linkRows: N.editor ? MSU.$$('.nb-link', N.editor).length : 0,
        views: N.panes.views ? MSU.$$('.nb-view', N.panes.views).length : 0, dirty: N.dirty };
    },
    // the self test
    test: {
      setTab: setTab, render: render, flush: flush, selectNote: selectNote, addLink: addLink,
      setText: function (t) { const x = MSU.$('#nb-text', N.editor); if (!x) return false; x.value = t; x.dispatchEvent(new Event('input')); return true; },
      linkButtons: function () { return N.editor ? MSU.$$('.nb-link-go', N.editor) : []; },
      pane: function (k) { return N.panes[k]; },
      lastReport: function () { return N.lastReport; },
    },
  };
})();
