// MeeStory U - langsview.js (v16; v17: lines + "Download all of Latin → Romance"; v22: regions with sub-groups): "Get languages" - the Sources page's Languages tab (+ the Words page / scope buttons).
//   Every language: built in, on this PC (a pack) or one you can download. Its family, words, word list, licence, size.
//   Download / Remove / Update; Load a pack file for a PC without internet. Packs stay on this PC (desktop: the data
//   folder\languages\; website: this browser) and work offline after.
//   Where downloads come from (E, 7 Dec 2026: "is it possible to have both and let the user decide?" - yes):
//     site     = MeeStory U's own website (packs\ - made by build-EXE.bat web from the Lexibank lists; small, ready to use)
//     lexibank = the raw Lexibank files from GitHub, converted on this PC (bigger downloads, nothing to host)
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const V = { box: null, rows: {}, busy: {}, msg: '', msgCls: 'muted', indexErr: '' };

  function nf(n) { return Number(n || 0).toLocaleString('en-US'); }
  function mb(bytes) { return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB'; }
  function say(t, cls) { V.msg = t; V.msgCls = cls || 'muted'; const m = V.box && MSU.$('#gl-msg', V.box); if (m) { m.textContent = t; m.className = cls || 'muted'; } if (MSU.shell) MSU.shell.status(t); }

  // every language to show: built-in + on this PC + the catalog + (site mode) what the site's packs.json lists
  function entries() {
    const out = new Map();
    MSU.langs.builtIn().forEach(function (d) { out.set(d.id, { id: d.id, d: d, state: 'builtin' }); });
    MSU.langs.packs().forEach(function (p) { out.set(p.id, { id: p.id, d: p.language, state: 'installed', pack: p }); });
    MSU.langs.catalog().languages.forEach(function (c) { if (!out.has(c.id)) out.set(c.id, { id: c.id, d: c, state: 'available', cat: c }); else out.get(c.id).cat = c; });
    const idx = MSU.langs.sourceOpts().from === 'site' && V.index ? V.index : null;
    if (idx) idx.packs.forEach(function (x) {
      if (!out.has(x.id)) out.set(x.id, { id: x.id, d: { id: x.id, name: x.name, family: x.family || 'Other' }, state: 'available', siteOnly: true });
      out.get(x.id).site = x;
    });
    Object.keys(MSU.langs.errors()).forEach(function (id) { const e = out.get(id); if (e) e.error = MSU.langs.errors()[id]; });
    return Array.from(out.values());
  }

  function sizeText(e) {
    const from = MSU.langs.sourceOpts().from;
    if (from === 'site') {
      if (e.site) return mb(e.site.bytes || 0) + ' download';
      return V.index ? 'not on the site yet' : 'size: press "Check the site"';
    }
    const c = e.cat;
    if (!c) return 'not in the catalog (site only)';
    const parts = MSU.langs.catalog().parts;
    const tot = Math.round((c.from || []).reduce(function (s, f) { const P = parts[f.part] || {}; return s + (P.approxMB || 0) + (f.borrowings ? P.borrowingsMB || 0 : 0); }, 0) * 10) / 10;
    return 'about ' + tot + ' MB from GitHub (converted here)';
  }
  function listsText(e) {
    if (e.pack) return (e.pack.sources || []).map(function (s) { return s.name; }).join(' + ');
    if (e.cat) { const parts = MSU.langs.catalog().parts; return (e.cat.from || []).map(function (f) { return (parts[f.part] || {}).name || f.part; }).join(' + '); }
    if (e.site) return (e.site.sources || []).join(' + ');
    return (e.d.words && e.d.words.lists || []).join(' + ');
  }
  function licenceText(e) {
    if (e.pack) return Array.from(new Set((e.pack.sources || []).map(function (s) { return s.licence; }))).join(', ') || '-';
    if (e.site && e.site.licence) return e.site.licence;
    return 'CC BY 4.0';
  }
  function wordsText(e) {
    if (e.state === 'builtin' || e.pack) {
      const st = MSU.langs.stats(e.id);
      return st.words ? nf(st.words) + ' words, ' + nf(st.concepts) + ' meanings' : (e.pack ? nf(e.pack.rows.length) + ' words' : 'words not loaded');
    }
    if (e.site) return nf(e.site.words) + ' words, ' + nf(e.site.concepts) + ' meanings';
    if (e.cat) return 'about ' + nf(e.cat.approxWords) + ' words';
    return '';
  }
  function isShortEntry(e) {
    if (e.state === 'builtin' || e.pack) return MSU.langs.isShort(e.id);
    if (e.site) return !!e.site.short;
    return !!(e.cat && e.cat.approxWords && e.cat.approxWords < 100);
  }
  function needsUpdate(e) {
    if (!e.pack || !e.site) return false;
    const r = MSU.langs.record(e.id);
    return !!(r && r.sha256 && e.site.sha256 && r.sha256 !== e.site.sha256);
  }

  function row(e) {
    const st = el('div', { class: 'gl-status muted' });
    const bar = el('div', { class: 'dl-bar', hidden: true }, el('i'));
    const btns = el('div', { class: 'gl-btns' });
    const busy = !!V.busy[e.id];
    const from = MSU.langs.sourceOpts().from;
    if (e.state === 'builtin') {
      st.textContent = 'Built into MeeStory U (web\\data\\words.json).';
    } else if (e.state === 'installed') {
      const r = MSU.langs.record(e.id) || {};
      st.textContent = 'On this PC since ' + (r.installed || '?') + ' (' + (r.how === 'lexibank' ? 'converted here from Lexibank' : r.how === 'site' ? 'from the website' : 'from a file') + ')' +
        (needsUpdate(e) ? ' - a newer pack is on the site.' : '. Works offline.');
      if (needsUpdate(e)) btns.appendChild(el('button', { class: 'btn small primary', disabled: busy, 'data-act': 'update', onclick: function () { get(e.id); } }, 'Update'));
      else if (e.cat || e.site) btns.appendChild(el('button', { class: 'btn small', disabled: busy, 'data-act': 'again', title: 'Download it again from ' + (from === 'site' ? 'the website' : 'Lexibank'), onclick: function () { get(e.id); } }, 'Download again'));
      btns.appendChild(el('button', { class: 'btn small', disabled: busy, 'data-act': 'remove', onclick: function () { drop(e.id); } }, 'Remove'));
    } else {
      st.textContent = e.error ? 'Could not be read: ' + e.error + ' - download it again.' : 'Not on this PC.';
      const can = from === 'site' ? !V.index || !!e.site : !!e.cat;
      btns.appendChild(el('button', { class: 'btn small primary', disabled: busy || !can, 'data-act': 'download', title: can ? '' : 'Not available from this place - try the other one', onclick: function () { get(e.id); } }, 'Download'));
    }
    if (e.error && e.state !== 'available') st.textContent += ' (' + e.error + ')';
    const short = isShortEntry(e);
    const d = e.d;
    const r = el('div', { class: 'gl-row', 'data-lang': e.id },
      el('div', { class: 'gl-name' }, el('b', { lang: d.htmlLang || '' }, d.name), ' ',
        d.glottocode ? el('span', { class: 'muted mono', style: 'font-size:11px' }, d.glottocode) : null,
        short ? el('span', { class: 'badge warn short-badge', title: 'Only ASJP\'s 40-word list: the chance check is weak' }, 'short list') : null),
      el('div', { class: 'gl-meta' },
        el('div', null, wordsText(e) + ' · ' + (listsText(e) || '-')),
        el('div', null, 'Licence: ' + licenceText(e) + (e.state === 'builtin' ? '' : ' · ' + sizeText(e)) +
          (d.rtl ? ' · right-to-left' : '') + (d.font && d.font !== 'Noto Sans' ? ' · font ' + d.font : '')),
        // v17: where it sits in its family (the Language tree chart) and the language it comes from
        Array.isArray(d.branch) && d.branch.length ? el('div', { class: 'gl-line' }, 'Line: ' + (d.family || '') + ' › ' + d.branch.join(' › ') +
          (d.parent ? ' · comes from ' + MSU.langs.name(d.parent) : '')) : null,
        // v21: who speaks it (the forest peoples group: each people by its own name)
        d.people ? el('div', { class: 'gl-line' }, 'Spoken by: ' + d.people) : null),
      btns, bar, st);
    V.rows[e.id] = { st: st, bar: bar, btns: btns };
    return r;
  }

  function progress(id, pct, text, cls) {
    const R = V.rows[id];
    if (!R) return;
    R.bar.hidden = pct === null;
    if (pct !== null) R.bar.firstChild.style.width = Math.max(0, Math.min(100, pct)) + '%';
    R.bar.classList.toggle('bad', cls === 'bad');
    R.bar.classList.toggle('good', cls === 'good');
    if (text) { R.st.textContent = text; R.st.className = 'gl-status ' + (cls || 'muted'); }
  }

  async function get(id) {
    if (V.busy[id]) return;
    V.busy[id] = true;
    const t0 = performance.now();
    const ui = {
      phase: function (t) { progress(id, 3, t + '…'); },
      progress: function (got, total) {
        progress(id, total ? got / total * 95 : 50, (total ? Math.round(got / total * 100) + '% · ' : '') + mb(got) + (total ? ' of ' + mb(total) : '') + ' · ' + Math.round((performance.now() - t0) / 1000) + ' s');
      },
    };
    try {
      const rec = await MSU.langs.download(id, ui);
      say(MSU.langs.name(id) + ' is ready: ' + nf(rec.words) + ' words. It is in the scope now (Words page, chance check, charts).', 'good');
    } catch (e) {
      console.error('[MSU] language ' + id, e);
      progress(id, 0, 'Could not get it: ' + (e && e.message || e) + '. Try again, switch "Download from", or use "Load a pack file…".', 'bad');
      say('Could not get ' + MSU.langs.name(id) + ': ' + (e && e.message || e), 'bad');
      V.busy[id] = false;
      return;
    }
    V.busy[id] = false;
    render();
  }
  // v17: a whole line at once (Latin → Romance = 6 packs), one after the other
  async function getMany(ids) {
    for (const id of ids) {
      if (MSU.langs.isInstalled(id) || MSU.langs.isBuiltIn(id)) continue;
      await get(id);
      if (!MSU.langs.isInstalled(id)) return false; // stopped at the first one that failed (its row says why)
    }
    return true;
  }
  // v19: the groups (catalog "groups": ["Nigeria"]) and their languages - the packs that name the group + the languages
  // (built in or packs) spoken in the country of that name (Nigeria: Yoruba, Igbo, Hausa)
  function groupNote(g) { const n = (MSU.langs.catalog() || {}).groupNotes; return n && typeof n[g] === 'string' ? n[g] : ''; }
  function groupKey(g) { return String(g || '').toLowerCase().replace(/[^a-z0-9]+/g, '_'); }
  // v22: a group may have sub-groups - "Native North America › Plains" = region "Native North America", sub-group
  // "Plains": one box per region ("Download all of <region>") with a button per sub-group under it
  const SUB = ' › ';
  function splitGroup(g) { g = String(g || ''); const i = g.indexOf(SUB); return i < 0 ? [g, ''] : [g.slice(0, i), g.slice(i + SUB.length)]; }
  function groupsOf(list) {
    const by = new Map(); // region -> { list, subs: Map(sub -> list) }
    list.forEach(function (e) {
      const d = e.cat || e.d || {};
      (Array.isArray(d.groups) ? d.groups : []).forEach(function (g) {
        const s = splitGroup(g);
        if (!s[0]) return;
        if (!by.has(s[0])) by.set(s[0], { list: [], subs: new Map() });
        const G = by.get(s[0]);
        if (G.list.indexOf(e) < 0) G.list.push(e);
        if (s[1]) { if (!G.subs.has(s[1])) G.subs.set(s[1], []); const arr = G.subs.get(s[1]); if (arr.indexOf(e) < 0) arr.push(e); }
      });
    });
    // + the languages (built in or packs) spoken in the country of that name (Nigeria: Yoruba, Igbo, Hausa)
    by.forEach(function (G, g) {
      list.forEach(function (e) {
        const there = Array.isArray(e.d && e.d.countries) && e.d.countries.indexOf(groupKey(g)) >= 0;
        if (there && G.list.indexOf(e) < 0) G.list.push(e);
      });
      G.list.sort(function (a, b) { return list.indexOf(a) - list.indexOf(b); }); // the list's own order (as before v22)
    });
    return Array.from(by.keys()).sort().map(function (g) {
      const G = by.get(g);
      return { name: g, list: G.list, subs: Array.from(G.subs.keys()).map(function (s) { return { name: s, full: g + SUB + s, list: G.subs.get(s) }; }) };
    });
  }
  // the languages of one line (branch[1], e.g. "Latin → Romance") that you can download
  function lineOf(d) { return Array.isArray(d.branch) && d.branch.length > 1 ? d.branch[1] : ''; }
  async function drop(id) {
    const nm = MSU.langs.name(id);
    V.busy[id] = true;
    try { await MSU.langs.remove(id); say(nm + ' was removed from this PC (your claims that use it are kept).', 'good'); }
    catch (e) { say('Could not remove ' + nm + ': ' + (e && e.message || e), 'bad'); }
    V.busy[id] = false;
    render();
  }
  async function loadFile(file) {
    say('Reading ' + file.name + '…');
    try {
      const rec = await MSU.langs.install(await file.text(), { how: 'file', from: 'file: ' + file.name });
      say(rec.name + ' is ready from ' + file.name + ': ' + nf(rec.words) + ' words.', 'good');
    } catch (e) { say(file.name + ' did not work: ' + (e && e.message || e), 'bad'); }
    render();
  }
  async function checkSite() {
    V.indexErr = '';
    say('Asking ' + MSU.langs.siteUrl() + ' for its pack list…');
    try {
      V.index = await MSU.langs.siteIndex(true);
      say((V.index.movedFrom ? 'The packs moved to ' + V.index.url + ' (remembered). ' : '') + 'The site has ' + V.index.packs.length + ' language pack' + (V.index.packs.length === 1 ? '' : 's') + '.', 'good');
    }
    catch (e) { V.index = null; V.indexErr = String(e && e.message || e); say('Could not read the site\'s pack list: ' + V.indexErr, 'bad'); }
    render();
  }

  function sourceBox() {
    const o = MSU.langs.sourceOpts();
    const radio = function (id, title, sub) {
      const inp = el('input', { type: 'radio', name: 'gl-from', value: id, checked: o.from === id, onchange: function () { MSU.langs.setSource({ from: id }); V.index = null; render(); } });
      return el('label', { class: 'radio' + (o.from === id ? ' on' : ''), 'data-from': id }, inp, el('span', null, el('b', null, title), el('small', null, sub)));
    };
    const box = el('div', { class: 'gl-top' },
      el('div', { class: 'gl-src', role: 'radiogroup', 'aria-label': 'Download from' },
        el('span', { class: 'muted' }, 'Download from:'),
        radio('site', 'MeeStory U website', 'Ready-made packs from the Lexibank lists (CC BY 4.0). Small downloads, quick.'),
        radio('lexibank', 'Lexibank on GitHub', 'The original word-list files, converted on this PC. Bigger downloads (13-55 MB per list), nothing needs to be hosted.')));
    if (o.from === 'site') {
      const url = el('input', { type: 'url', id: 'gl-site', value: o.site || '', placeholder: MSU.langs.siteUrl(), spellcheck: 'false', 'aria-label': 'Packs address',
        onchange: function () { MSU.langs.setSource({ site: url.value.trim() }); V.index = null; render(); } });
      box.appendChild(el('div', { class: 'gl-site' }, el('span', { class: 'muted' }, 'Packs address'), url,
        el('button', { class: 'btn small', id: 'gl-check', onclick: checkSite }, 'Check the site'),
        el('span', { class: 'muted', style: 'font-size:12px' }, o.site ? '' : '(empty = ' + MSU.langs.siteUrl() + ')')));
      if (V.indexErr) box.appendChild(el('div', { class: 'bad', style: 'font-size:12.5px' }, 'The site did not answer: ' + V.indexErr + '. Is the website with its packs\\ folder on GitHub Pages yet? Meanwhile pick "Lexibank on GitHub".'));
    }
    const file = el('input', { type: 'file', accept: '.json', hidden: true, onchange: function () { if (file.files && file.files[0]) loadFile(file.files[0]); file.value = ''; } });
    box.appendChild(el('div', { class: 'row' },
      el('button', { class: 'btn small', id: 'gl-file', title: 'A pack file (.json) from the website\'s packs folder - for a PC without internet', onclick: function () { file.click(); } }, 'Load a pack file…'), file,
      el('span', { class: 'muted', style: 'font-size:12px' }, 'Kept ' + (MSU.host.isDesktop ? 'in the data folder\\languages\\' : 'in this browser') + ' - works offline after. A new language goes into the scope by itself.')));
    box.appendChild(el('div', { id: 'gl-msg', class: V.msgCls, role: 'status' }, V.msg));
    return box;
  }

  function render() {
    if (!V.box) return;
    V.box.innerHTML = '';
    V.rows = {};
    const top = el('div', { class: 'card' }, el('h2', null, 'Get languages'),
      el('p', { class: 'muted', style: 'margin:-4px 0 10px' }, MSU.langs.builtIn().length + ' languages are built in (' + MSU.langs.builtIn().map(function (d) { return d.name; }).join(', ') + '). More come as language packs: one language each, with its word list, letters, typing rules and sources. ' +
        'A pack with only ASJP\'s 40 words is marked "short list" - the chance check can only say "can\'t tell" with so few words.'),
      sourceBox());
    V.box.appendChild(top);
    const list = entries();
    const byFam = new Map();
    list.forEach(function (e) { const f = e.d.family || 'Other'; if (!byFam.has(f)) byFam.set(f, []); byFam.get(f).push(e); });
    const card = el('div', { class: 'card' });
    const famKeys = Array.from(byFam.keys()).sort(function (a, b) { return a.localeCompare(b); });
    // v18: each family folds open / closed; folded at first when nothing of it is on this PC (built in or a pack)
    card.appendChild(el('div', { class: 'gl-foldall' },
      el('button', { class: 'btn small', type: 'button', id: 'gl-openall', onclick: function () { famKeys.forEach(function (f) { MSU.langpick.setFolded('get', f, false); }); render(); } }, 'Open all'),
      el('button', { class: 'btn small', type: 'button', id: 'gl-foldall', onclick: function () { famKeys.forEach(function (f) { MSU.langpick.setFolded('get', f, true); }); render(); } }, 'Fold all')));
    // v19: groups across families (a description's "groups", e.g. "Nigeria" = Kanuri, Efik, Tiv, Izon, Fulfulde, Edo):
    // one button for all of a group's packs, + the built-in languages of that country
    groupsOf(list).forEach(function (G) {
      const canGet = function (arr) { return arr.filter(function (e) { return e.state === 'available' && (e.cat || e.site); }).map(function (e) { return e.id; }); };
      const ids = canGet(G.list);
      const have = G.list.filter(function (e) { return e.state !== 'available'; }).map(function (e) { return e.d.name; });
      const box = el('div', { class: 'gl-lineall gl-group' + (G.subs.length ? ' gl-region' : ''), 'data-group': G.name },
        ids.length >= 2 ? el('button', { class: 'btn small', 'data-act': 'line', 'data-line': G.name, disabled: ids.some(function (id) { return V.busy[id]; }),
          title: ids.map(MSU.langs.name).join(', '), onclick: function () { getMany(ids).then(render); } }, 'Download all of ' + G.name + ' (' + ids.length + ')')
          : el('strong', null, G.name + ':'),
        el('span', { class: 'muted', style: 'font-size:12px' }, ' ' + (ids.length ? (G.subs.length ? ids.length + ' to get' : 'to get: ' + ids.map(MSU.langs.name).join(', ')) : 'all of its packs are on this PC') +
          (have.length ? ' · here already: ' + have.join(', ') : '')),
        // v21: the catalog's "groupNotes" (Central African forest peoples: the name, whose languages, what is missing)
        groupNote(G.name) ? el('div', { class: 'muted gl-groupnote', style: 'font-size:12px;margin-top:3px' }, groupNote(G.name)) : null);
      // v22: the sub-groups of a region (Native North America › Plains …): a button each + who is in it
      G.subs.forEach(function (sg) {
        const sIds = canGet(sg.list);
        const sHave = sg.list.filter(function (e) { return e.state !== 'available'; }).map(function (e) { return e.d.name; });
        const btn = sIds.length ? el('button', { class: 'btn small', 'data-act': 'subline', 'data-line': sg.full, disabled: sIds.some(function (id) { return V.busy[id]; }),
          title: sIds.map(MSU.langs.name).join(', '), onclick: function () { getMany(sIds).then(render); } },
          sIds.length >= 2 ? 'Download all of ' + sg.name + ' (' + sIds.length + ')' : 'Download ' + sg.name + ': ' + MSU.langs.name(sIds[0])) : el('strong', null, sg.name + ':');
        box.appendChild(el('div', { class: 'gl-sub', 'data-sub': sg.full, style: 'margin:4px 0 0 18px' }, btn,
          el('span', { class: 'muted', style: 'font-size:12px' }, ' ' + (sIds.length ? sIds.map(MSU.langs.name).join(', ') : 'all on this PC') +
            (sHave.length ? ' · here already: ' + sHave.join(', ') : '')),
          groupNote(sg.full) ? el('div', { class: 'muted gl-groupnote', style: 'font-size:12px;margin-top:2px' }, groupNote(sg.full)) : null));
      });
      card.appendChild(box);
    });
    famKeys.forEach(function (f) {
      const body = el('div', { class: 'gl-fambody' });
      const mine = byFam.get(f).filter(function (e) { return e.state !== 'available'; }).length;
      const head = el('h3', { class: 'gl-famname' }, f, el('span', { class: 'muted gl-famcount' }, ' ' + byFam.get(f).length + (mine ? ' · ' + mine + ' on this PC' : '')));
      const g = el('div', { class: 'gl-fam', 'data-family': f }, MSU.langpick ? MSU.langpick.foldHead('get', f, !mine, body, null, head) : head, body);
      // v17: a line with several packs (Latin → Romance) gets one button for all of them
      const lines = new Map();
      byFam.get(f).forEach(function (e) { const ln = lineOf(e.d); if (ln && e.state === 'available' && (e.cat || e.site)) { if (!lines.has(ln)) lines.set(ln, []); lines.get(ln).push(e.id); } });
      // v18: a family with 3+ packs to get and no line that covers them all gets one button for the family (Austronesian)
      const famIds = byFam.get(f).filter(function (e) { return e.state === 'available' && (e.cat || e.site); }).map(function (e) { return e.id; });
      if (famIds.length >= 3 && !Array.from(lines.values()).some(function (ids) { return ids.length === famIds.length; })) lines.set(f, famIds);
      lines.forEach(function (ids, ln) {
        if (ids.length < 2) return;
        body.appendChild(el('div', { class: 'gl-lineall' }, el('button', { class: 'btn small', 'data-act': 'line', 'data-line': ln, disabled: ids.some(function (id) { return V.busy[id]; }),
          title: ids.map(MSU.langs.name).join(', '), onclick: function () { getMany(ids).then(render); } }, 'Download all of ' + ln + ' (' + ids.length + ')'),
          el('span', { class: 'muted', style: 'font-size:12px' }, ' ' + ids.map(MSU.langs.name).join(', '))));
      });
      byFam.get(f).sort(function (a, b) { return a.d.name.localeCompare(b.d.name); }).forEach(function (e) { body.appendChild(row(e)); });
      card.appendChild(g);
    });
    const n = MSU.langs.packs().length;
    card.insertBefore(el('div', { class: 'muted', style: 'font-size:12.5px' }, MSU.langs.builtIn().length + ' built in · ' + n + ' pack' + (n === 1 ? '' : 's') + ' on this PC · ' +
      list.filter(function (e) { return e.state === 'available'; }).length + ' to download'), card.firstChild);
    V.box.appendChild(card);
  }

  MSU.langsview = {
    // into the Sources page's Languages tab (shell.renderSources calls this)
    renderInto: function (box) { V.box = box; render(); },
    render: render,
    open: function () {
      MSU.settings.set('sourcesTab', 'languages');
      if (MSU.shell.current === 'sources' && MSU.shell.renderSources) MSU.shell.renderSources();
      else MSU.shell.open('sources');
    },
    isShown: function () { return !!(V.box && V.box.isConnected); },
    get: get,
    getMany: getMany, // v17
    remove: drop,
    checkSite: checkSite,
    test: { entries: entries, groupsOf: groupsOf, splitGroup: splitGroup, rowEl: function (id) { return V.box && MSU.$('.gl-row[data-lang="' + id + '"]', V.box); }, setIndex: function (x) { V.index = x; } },
  };
  MSU.on('langs', function (e) { if (e && e.font) return; if (V.box && V.box.isConnected && !Object.keys(V.busy).some(function (k) { return V.busy[k]; })) render(); });
})();
