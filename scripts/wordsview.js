// MeeStory U - wordsview.js: the Words page (MeeStory U v05, v06).
//   Tabs: Word table (concept x language, only the rows on screen are drawn), Claims (E's word matches),
//   v06: Check (chance check, method checks, your claims, correspondence finder), Scan (look-alike words by
//   Levenshtein distance, a knob for the threshold), Sound rules (the Knowledge Base: edit rules.pl, ask Prolog).
//   Filters: language pair, concept, search; on Claims also label, confidence and source.
//   Right panel: all the words of a concept (click a cell) or the claim editor.
//   Settings "words": tab, a, b (language pair), concept, search, sort, label, minConf, source;
//   v06: runs, seed (chance check), corrAll, scanSame, scanAny, scanPct, scanOn ('sounds' | 'classes').
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const RH = 74; // table row height (px)
  const OPT_DEFAULTS = { tab: 'table', a: '', b: '', concept: '', search: '', sort: 'langs', label: '', minConf: 0, source: '',
    runs: 1000, seed: 1, corrAll: false, scanSame: true, scanAny: false, scanPct: 25, scanOn: 'sounds' };
  const TABS = ['table', 'claims', 'check', 'scan', 'rules'];
  // v16: the html lang tag, the letter buttons, the editor's hints and fonts come from each language's description
  // (web\data\languages\<id>.json or its pack) - MSU.langs
  const LANG_TAG = new Proxy({}, { get: function (_, id) { return MSU.langs.htmlLang(String(id)); } });
  // letters that are hard to type on an English keyboard (the editor's letter buttons)
  const LETTERS = new Proxy({}, { get: function (_, id) { const d = MSU.langs.get(String(id)); return d && d.letters || []; } });
  function editorText(lang, k, def) { const d = MSU.langs.get(lang); return d && d.editor && d.editor[k] || def; }
  const TONE_NAMES = { '́': 'high tone (acute)', '̀': 'low tone (grave)', '̄': 'mid tone (macron)', '̂': 'falling tone (circumflex)' };

  const W = {
    built: false, sec: null, body: null, sizer: null, head: null, pool: [], panel: null, foot: null, claimsBox: null, bar: null,
    rows: [], cols: [], rowsStamp: '', claims: [], claimsLoaded: false, sel: null, draft: null, editId: null,
    lastInput: null, error: '', delArm: 0,
    // v06
    checkBox: null, scanBox: null, rulesBox: null, ck: null, ctl: null, corr: null, corrSel: null, rulesStamp: 0, rulesByPair: new Map(),
    scan: null, scanning: null, scanShow: 300, kb: null, kbArm: 0, knob: null,
  };

  function opts() { return Object.assign({}, OPT_DEFAULTS, MSU.settings.get('words') || {}); }
  function setOpt(k, v) { const o = opts(); o[k] = v; MSU.settings.set('words', o); W.rowsStamp = ''; }
  function langName(id) { const l = MSU.sources.language(id); return l ? l.name : id; }
  // v16: a short word list (ASJP's 40 words) makes the chance check weak - said wherever it is compared
  function shortWarn(ids) {
    const t = MSU.langs.shortNote(ids);
    return t ? el('div', { class: 'short-warn', role: 'note' }, '⚠ ' + t) : null;
  }
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  function isActive() { return W.built && MSU.shell && MSU.shell.current === 'words'; }
  function low(s) { return String(s || '').normalize('NFC').toLowerCase().trim(); }

  // ---------------------------------------------------------------- the word table
  function colsFor() {
    const o = opts();
    const scopeL = MSU.scope.get().languages;
    const pair = [o.a, o.b].filter(function (l, i, a) { return l && MSU.sources.language(l) && a.indexOf(l) === i; });
    if (pair.length === 2) return pair;
    if (pair.length === 1) return pair.concat(scopeL.filter(function (l) { return l !== pair[0]; }));
    return scopeL.slice();
  }
  function pairOf() { const o = opts(); return [o.a, o.b].filter(function (l) { return l && MSU.sources.language(l); }); }

  function computeRows() {
    const m = MSU.words.model();
    W.cols = colsFor();
    if (!m) { W.rows = []; return; }
    const o = opts(), pair = pairOf();
    const qc = low(o.concept), qs = low(o.search);
    const cols = W.cols;
    W.rows = m.concepts.filter(function (c) {
      if (!cols.some(function (l) { return c.byLang[l]; })) return false;
      for (const l of pair) if (!c.byLang[l]) return false;
      if (qc && c.name.indexOf(qc) < 0 && c.id !== qc) return false;
      if (qs && c.hay.indexOf(qs) < 0 && c.name.indexOf(qs) < 0) return false;
      return true;
    });
    const inCols = function (c) { let n = 0; for (const l of cols) if (c.byLang[l]) n++; return n; };
    if (o.sort === 'az') W.rows.sort(function (a, b) { return a.name.localeCompare(b.name); });
    else if (o.sort === 'id') W.rows.sort(function (a, b) { return (Number(a.id) || 1e9) - (Number(b.id) || 1e9) || a.name.localeCompare(b.name); });
    else W.rows.sort(function (a, b) { return inCols(b) - inCols(a) || a.name.localeCompare(b.name); });
    W.rowsStamp = stamp();
  }
  function stamp() { const m = MSU.words.model(); return (m ? m.stamp : 0) + '|' + JSON.stringify(opts()) + '|' + MSU.scope.get().languages.join(','); }
  function ensureRows() { if (W.rowsStamp !== stamp()) computeRows(); }

  function wordHtml(w, big) {
    const tag = LANG_TAG[w.lang] || '';
    const dir = MSU.words.dirOf(w.main);
    return '<div class="wd-main' + (big ? ' big' : '') + '" lang="' + tag + '" dir="' + dir + '">' + esc(w.main) + '</div>' +
      (w.trans ? '<div class="wd-trans">' + esc(w.trans) + '</div>' : '') +
      '<div class="wd-sub"><span class="wd-gloss">' + esc(w.gloss) + '</span>' +
      (w.classes ? '<span class="wd-cls" title="Dolgopolsky sound classes (first two consonants: ' + esc(w.key2) + ')">' + esc(w.classes) + '</span>' : '') + '</div>';
  }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function setGrid() {
    const t = '210px repeat(' + W.cols.length + ', minmax(170px, 1fr))';
    W.sec.style.setProperty('--wt-cols', t);
  }

  function renderHead() {
    if (W.headStamp === W.rowsStamp) return; // only when the rows change (not on every scroll frame)
    W.headStamp = W.rowsStamp;
    W.head.innerHTML = '';
    W.head.appendChild(el('div', { class: 'wt-hc' }, 'Concept'));
    W.headGlow = -1;
    W.cols.forEach(function (l) {
      const n = W.rows.reduce(function (s, c) { return s + (c.byLang[l] ? 1 : 0); }, 0);
      W.head.appendChild(el('div', { class: 'wt-hc', 'data-glow': 'lang:' + l, title: 'Right-click = Glow ' + langName(l) }, el('b', null, langName(l)), el('span', { class: 'muted' }, ' ' + fmt(n)),
        MSU.langs.isShort(l) ? el('span', { class: 'badge warn short-badge', title: MSU.langs.shortNote([l]) }, 'short list') : null));
    });
  }

  function renderTable() {
    if (!W.built) return;
    const m = MSU.words.model();
    W.missing.hidden = !!m;
    if (!m) { W.missing.innerHTML = '<b>The word lists are not loaded.</b><br>' + esc(MSU.data.errors.words || 'web\\data\\words.json is missing - run.bat / build-EXE.bat fetch it by themselves.'); return; }
    ensureRows();
    setGrid();
    renderHead();
    const box = W.body;
    W.sizer.style.height = (W.rows.length * RH + 6) + 'px';
    const h = box.clientHeight || 600;
    const first = Math.max(0, Math.floor(box.scrollTop / RH) - 2);
    const count = Math.max(0, Math.min(W.rows.length - first, Math.ceil(h / RH) + 5));
    while (W.pool.length < count) { const d = el('div', { class: 'wt-row', role: 'row' }); W.sizer.appendChild(d); W.pool.push(d); }
    for (let j = 0; j < W.pool.length; j++) {
      const d = W.pool[j];
      if (j >= count) { d.hidden = true; continue; }
      const i = first + j, c = W.rows[i];
      d.hidden = false;
      d.style.top = (i * RH) + 'px';
      d.dataset.key = c.key;
      d.className = 'wt-row' + (W.sel && W.sel.key === c.key ? ' sel' : '');
      let html = '<div class="wt-c wt-concept" role="rowheader" data-glow="concept:' + esc(c.key) + '"><div class="wt-cname">' + esc(c.name) + '</div><div class="muted wt-cmeta">' +
        (c.id ? 'Concepticon ' + esc(c.id) + ' · ' : '') + c.nLangs + ' language' + (c.nLangs > 1 ? 's' : '') + '</div></div>';
      W.cols.forEach(function (l) {
        const ws = c.byLang[l];
        const on = W.sel && W.sel.key === c.key && W.sel.lang === l;
        if (!ws) { html += '<div class="wt-c empty" role="cell" data-lang="' + l + '">·</div>'; return; }
        html += '<div class="wt-c' + (on ? ' on' : '') + '" role="cell" data-lang="' + l + '" data-glow="lang:' + l + '|concept:' + esc(c.key) + '" tabindex="-1">' + wordHtml(ws[0]) +
          (ws.length > 1 ? '<span class="wt-more" title="' + ws.length + ' words - click to see them all">+' + (ws.length - 1) + '</span>' : '') + '</div>';
      });
      d.innerHTML = html;
    }
    // v18: Glow this - a glowing language (its column) or meaning (its row)
    if (MSU.glow && (MSU.glow.list().length || W.glowed)) {
      W.glowed = MSU.glow.decorate(W.sizer) > 0;
      if (W.headGlow !== MSU.glow.stamp()) { W.headGlow = MSU.glow.stamp(); MSU.glow.decorate(W.head); }
    }
    const all = m.concepts.length;
    W.foot.textContent = fmt(W.rows.length) + ' of ' + fmt(all) + ' concepts · ' + fmt(m.words.length) + ' words · columns: ' +
      W.cols.map(langName).join(', ') + (pairOf().length === 2 ? ' (pair: only concepts both have)' : '') +
      ' · sound classes: Dolgopolsky (first two consonants = the key used by the chance check)';
  }

  function scrollToKey(key) {
    ensureRows();
    const i = W.rows.findIndex(function (c) { return c.key === key; });
    if (i < 0) return -1;
    const box = W.body, h = box.clientHeight || 400, y = i * RH;
    if (y < box.scrollTop || y + RH > box.scrollTop + h) box.scrollTop = Math.max(0, y - h / 2 + RH);
    renderTable();
    return i;
  }

  // ---------------------------------------------------------------- the right panel: a concept's words
  function selectCell(key, lang) {
    const m = MSU.words.model();
    if (!m || !m.byKey.get(key)) return;
    W.sel = { key: key, lang: lang || '' };
    W.draft = null; W.editId = null;
    renderTable();
    renderPanel();
  }
  function renderPanel() {
    const P = W.panel;
    P.innerHTML = '';
    if (W.draft) { renderEditor(); return; }
    const m = MSU.words.model();
    const c = W.sel && m ? m.byKey.get(W.sel.key) : null;
    const t = opts().tab;
    if (t === 'check' || t === 'scan' || t === 'rules') { if (tabHelp(P, t)) return; }
    if (!c) {
      P.appendChild(el('div', { class: 'wp-empty muted' }, t === 'claims' ? 'Pick a claim to edit it, or + New claim.' : 'Click a word to see every word for that concept, its sounds and source.'));
      return;
    }
    P.appendChild(el('div', { class: 'wp-title' }, c.name));
    P.appendChild(el('div', { class: 'muted wp-meta' }, (c.id ? 'Concepticon ' + c.id + ' · ' : '') + c.n + ' words in ' + c.nLangs + ' languages'));
    const order = Object.keys(c.byLang).sort(function (a, b) { return (b === W.sel.lang) - (a === W.sel.lang) || m.langs.indexOf(a) - m.langs.indexOf(b); });
    order.forEach(function (l) {
      const box = el('div', { class: 'wp-lang' + (l === W.sel.lang ? ' on' : '') }, el('div', { class: 'wp-lname' }, langName(l),
        MSU.notebook ? MSU.notebook.noteButton({ type: 'word', key: c.key, lang: l }, 'wp-note-btn') : null)); // v12
      c.byLang[l].forEach(function (w) {
        const card = el('div', { class: 'wp-word' });
        card.innerHTML = wordHtml(w, true) +
          '<div class="wp-facts">' +
          (w.ipa ? '<span>IPA <b>' + esc(w.ipa) + '</b></span>' : '') +
          (w.asjp ? '<span>ASJP code <b>' + esc(w.asjp) + '</b></span>' : '') +
          (w.romaji ? '<span>kana (made from the sounds) <b lang="ja">' + esc(w.kana) + '</b></span>' : '') +
          '<span>sound classes <b class="mono">' + esc(w.classes || '-') + '</b> key <b class="mono">' + esc(w.key2 || '-') + '</b></span>' +
          '<span>source <b>' + esc(w.source) + '</b>' + (w.primary ? '' : ' (extra list)') + '</span>' +
          (w.borrowed ? '<span>borrowing <b>' + esc(w.borrowed) + '</b>' + (w.borrowedFrom ? ' from <b>' + esc(w.borrowedFrom) + '</b>' : '') + '</span>' : '') + '</div>';
        const use = function (side) { return function () { startClaimFromWord(side, w, c); }; };
        card.appendChild(el('div', { class: 'wp-use' },
          el('button', { class: 'btn small', onclick: use('a'), title: 'Start a claim with this as word A' }, 'Word A'),
          el('button', { class: 'btn small', onclick: use('b'), title: 'Use as word B of the claim you are making' }, 'Word B')));
        box.appendChild(card);
      });
      P.appendChild(box);
    });
    const related = W.claims.filter(function (k) { return k && k.a && k.b && [k.a.concept, k.b.concept].indexOf(c.name) >= 0; });
    if (related.length) {
      P.appendChild(el('div', { class: 'wp-lname', style: 'margin-top:10px' }, 'Your claims for "' + c.name + '"'));
      related.forEach(function (k) { P.appendChild(claimRow(k, true)); });
    }
  }

  function wordFromRow(w, c) {
    const isJa = MSU.words.isRomaji(w.lang);
    return { lang: w.lang, script: w.script || (isJa ? '' : w.main), translit: isJa ? w.romaji : (w.ipa || w.form), meaning: w.gloss || c.name, concept: c.name };
  }
  function startClaimFromWord(side, w, c) {
    const keep = W.draft && !W.editId ? W.draft : null;
    const d = keep || blankDraft();
    d[side] = wordFromRow(w, c);
    W.draft = d; W.editId = d.id || null;
    setTab('claims');
  }

  // ---------------------------------------------------------------- claims list
  function blankDraft() {
    const pair = pairOf();
    const sc = MSU.scope.get().languages.filter(function (l) { return MSU.sources.language(l); });
    const first = pair[0] || sc[0] || 'japanese', second = pair[1] || sc.filter(function (l) { return l !== first; })[0] || 'hebrew';
    return { a: { lang: first, script: '', translit: '', meaning: '', concept: '' },
      b: { lang: second, script: '', translit: '', meaning: '', concept: '' },
      source: { book: '', page: '', link: '' }, label: 'unknown', confidence: 3, note: '' };
  }
  async function loadClaims() {
    try { W.claims = await MSU.words.claims.list(); } catch (e) { W.claims = []; W.error = 'could not read your claims: ' + (e && e.message || e); }
    W.claimsLoaded = true;
    W.claims.sort(function (a, b) { return String(b.updated || '').localeCompare(String(a.updated || '')); });
    refreshTabs();
  }
  function filteredClaims() {
    const o = opts();
    const f = { a: o.a, b: o.b, concept: o.concept, search: o.search, label: o.label, minConf: Number(o.minConf) || 0, source: o.source };
    return W.claims.filter(function (c) { return c && c.a && c.b && MSU.words.claims.matches(c, f); });
  }
  function wordBlock(w) {
    w = w || { lang: '' }; // an imported claim may miss a word
    const cl = MSU.words.wordClasses(w);
    return el('div', { class: 'cl-word' },
      el('span', { class: 'cl-lang' }, langName(w.lang)),
      w.script ? el('span', { class: 'cl-script', lang: LANG_TAG[w.lang] || '', dir: MSU.words.dirOf(w.script) }, w.script) : null,
      w.translit ? el('span', { class: 'cl-tr' }, w.translit) : null,
      w.meaning ? el('span', { class: 'muted' }, '‘' + w.meaning + '’') : null,
      cl.classes ? el('span', { class: 'wd-cls', title: 'sound classes, key ' + cl.key2 }, cl.classes) : null);
  }
  function dots(n) { let s = ''; for (let i = 1; i <= 5; i++) s += i <= n ? '●' : '○'; return s; }
  function claimRow(c, small) {
    const row = el('div', { class: 'cl-row' + (W.editId === c.id ? ' on' : '') + (small ? ' small' : ''), 'data-id': c.id, role: 'button', tabindex: '0',
      onclick: function () { editClaim(c.id); }, onkeydown: function (ev) { if (ev.key === 'Enter') editClaim(c.id); } },
    wordBlock(c.a), el('span', { class: 'cl-x', 'aria-hidden': 'true' }, '⇄'), wordBlock(c.b),
    el('span', { class: 'cl-labs' }, el('span', { class: 'cl-label lab-' + (c.label || 'unknown') }, c.label || 'unknown'), suggestChip(c)),
    el('span', { class: 'cl-conf', title: 'confidence ' + c.confidence + ' of 5' }, dots(c.confidence)),
    el('span', { class: 'cl-src muted' }, [c.source && c.source.book, c.source && c.source.page ? 'p. ' + c.source.page : ''].filter(Boolean).join(', ')));
    return row;
  }
  function renderClaims() {
    const box = W.claimsBox;
    box.innerHTML = '';
    if (!W.claimsLoaded) { box.appendChild(el('div', { class: 'muted wp-empty' }, 'Loading your claims…')); return; }
    const list = filteredClaims();
    if (!W.claims.length) box.appendChild(el('div', { class: 'wp-empty' }, el('b', null, 'No claims yet. '), 'A claim is a word match you found (in a book, or your own idea): two words, their meanings, where it is from, a label and how sure you are. Click + New claim, or click a word in the Word table and use Word A / Word B.'));
    else if (!list.length) box.appendChild(el('div', { class: 'muted wp-empty' }, 'No claims match the filters.'));
    list.forEach(function (c) { box.appendChild(claimRow(c)); });
    W.foot.textContent = list.length + ' of ' + W.claims.length + ' claims · saved in your research (Settings: Export / Import) · a claim never changes its label by itself - you decide';
  }
  async function editClaim(id) {
    const c = W.claims.find(function (k) { return k.id === id; }) || await MSU.words.claims.get(id);
    if (!c) return;
    W.draft = JSON.parse(JSON.stringify(c));
    W.editId = id; W.error = ''; W.delArm = 0;
    if (opts().tab !== 'claims') setTab('claims'); else { renderClaims(); renderPanel(); }
  }

  // ---------------------------------------------------------------- the claim editor
  function field(label, input, hint) {
    // a <label> only around one text box / list (a label around buttons would click the first one)
    const tag = /^(INPUT|SELECT|TEXTAREA)$/.test(input.tagName) ? 'label' : 'div';
    return el(tag, { class: 'ce-f' }, el('span', { class: 'ce-l' }, label), input, hint ? el('span', { class: 'ce-h muted' }, hint) : null);
  }
  function renderEditor() {
    const P = W.panel, d = W.draft;
    P.innerHTML = '';
    P.appendChild(el('div', { class: 'wp-title' }, W.editId ? 'Edit claim' : 'New claim'));
    const form = el('div', { class: 'ce' });
    ['a', 'b'].forEach(function (k) {
      const w = d[k];
      const box = el('div', { class: 'ce-word' }, el('div', { class: 'ce-side' }, 'Word ' + k.toUpperCase()));
      const sel = el('select', { 'data-f': k + '.lang', 'aria-label': 'Language of word ' + k.toUpperCase(), onchange: function () { w.lang = sel.value; renderEditor(); } });
      fillLangSelect(sel, w.lang, false, true);
      const selBox = MSU.langpick ? MSU.langpick.wrap(sel) : sel; // v18
      const preview = el('div', { class: 'ce-prev mono' });
      const upd = function () {
        const cl = MSU.words.wordClasses(w);
        let extra = '';
        if (MSU.words.isRomaji(w.lang)) {
          if (MSU.words.hasKana(w.script) && !w.translit) extra = ' · romaji ' + MSU.words.kanaToRomaji(w.script);
          else if (w.translit) extra = ' · kana ' + MSU.words.kana(w.translit);
        }
        preview.textContent = cl.classes ? 'sound classes ' + cl.classes + ' · key ' + (cl.key2 || '-') + extra : 'sound classes: type the transcription (or the script)';
      };
      const inp = function (f, ph, extra) {
        const i = el('input', Object.assign({ type: 'text', value: w[f] || '', placeholder: ph, 'data-f': k + '.' + f, spellcheck: 'false',
          oninput: function () { w[f] = i.value; if (f === 'script') i.dir = MSU.words.dirOf(i.value); upd(); },
          onfocus: function () { W.lastInput = i; W.lastLang = w.lang; paintLetters(); } }, extra || {}));
        return i;
      };
      const script = inp('script', editorText(w.lang, 'script', 'ọ̀rọ̀'), { lang: LANG_TAG[w.lang] || '', dir: MSU.langs.rtl(w.lang) && !w.script ? 'rtl' : MSU.words.dirOf(w.script) });
      box.appendChild(field('Language', selBox));
      box.appendChild(field('Word (as written)', script, editorText(w.lang, 'scriptHint', 'with tone marks and dots if you have them')));
      box.appendChild(field('Transcription', inp('translit', editorText(w.lang, 'translit', 'oro')), 'romaji / Latin letters - the sound classes come from this'));
      box.appendChild(field('Meaning', inp('meaning', 'eye')));
      box.appendChild(preview);
      upd();
      form.appendChild(box);
    });
    form.appendChild(el('div', { class: 'ce-letters', id: 'ce-letters' }));
    const sv = function (f) { return function (ev) { d.source[f] = ev.target.value; }; };
    form.appendChild(el('div', { class: 'ce-row3' },
      field('Source: book / article', el('input', { type: 'text', value: d.source.book || '', 'data-f': 'source.book', oninput: sv('book') })),
      field('Page', el('input', { type: 'text', value: d.source.page || '', 'data-f': 'source.page', oninput: sv('page'), style: 'width:80px' })),
      field('Link', el('input', { type: 'text', value: d.source.link || '', 'data-f': 'source.link', oninput: sv('link'), placeholder: 'https://…' }))));
    const lab = el('div', { class: 'seg small', role: 'radiogroup', 'aria-label': 'Label' });
    MSU.words.claims.LABELS.forEach(function (l) {
      lab.appendChild(el('button', { class: d.label === l.id ? 'on' : '', role: 'radio', 'aria-checked': String(d.label === l.id), title: l.what, 'data-label': l.id,
        onclick: function () { d.label = l.id; renderEditor(); } }, l.name));
    });
    const conf = el('div', { class: 'seg small', role: 'radiogroup', 'aria-label': 'Confidence' });
    for (let n = 1; n <= 5; n++) {
      conf.appendChild(el('button', { class: Number(d.confidence) === n ? 'on' : '', role: 'radio', 'aria-checked': String(Number(d.confidence) === n), 'data-conf': n,
        title: ['', 'a hunch', 'some reason', 'likely', 'strong', 'near certain'][n], onclick: function () { d.confidence = n; renderEditor(); } }, String(n)));
    }
    form.appendChild(el('div', { class: 'ce-row3' }, field('Label', lab), field('Confidence', conf)));
    const sg = suggestFor(d);
    if (sg) {
      form.appendChild(el('div', { class: 'ce-sugg' },
        el('span', null, 'Suggestion: ', el('b', { class: 'lab-text-' + sg.label }, sg.label), d.label === sg.label ? ' (same as yours)' : ''),
        d.label !== sg.label ? el('button', { class: 'btn small', onclick: function () { d.label = sg.label; renderEditor(); } }, 'Use it') : null,
        el('div', { class: 'muted ce-h' }, sg.why)));
    }
    const note = el('textarea', { rows: '3', 'data-f': 'note', oninput: function () { d.note = note.value; } });
    note.value = d.note || '';
    form.appendChild(field('Note', note));
    if (W.error) form.appendChild(el('div', { class: 'ce-err', role: 'alert' }, W.error));
    const del = W.editId ? el('button', { class: 'btn', onclick: function () { deleteClaim(); } }, W.delArm && Date.now() - W.delArm < 4000 ? 'Click again to delete' : 'Delete') : null;
    form.appendChild(el('div', { class: 'ce-btns' },
      el('button', { class: 'btn primary', onclick: function () { saveDraft(); } }, 'Save'),
      el('button', { class: 'btn', onclick: function () { W.draft = null; W.editId = null; W.error = ''; renderClaims(); renderPanel(); } }, 'Cancel'),
      el('span', { class: 'grow' }),
      W.editId && MSU.notebook ? MSU.notebook.noteButton({ type: 'claim', id: W.editId, label: MSU.notebook.claimLabel(d) }, 'ce-note-btn') : null, // v12
      del));
    form.appendChild(el('p', { class: 'muted ce-h' }, 'The label is yours: the app suggests one (from the chance check and your sound rules), but never changes it.'));
    P.appendChild(form);
    paintLetters();
  }
  function paintLetters() {
    const box = MSU.$('#ce-letters', W.panel);
    if (!box) return;
    box.innerHTML = '';
    const lang = W.lastInput && W.lastInput.isConnected ? W.lastLang : (W.draft ? W.draft.a.lang : '');
    const set = LETTERS[lang] || [];
    const ld = MSU.langs.get(lang);
    if (!set.length) { box.appendChild(el('span', { class: 'muted ce-h' }, ld && ld.lettersNote ? ld.lettersNote : 'Click a word box to get its special letters here.')); return; }
    box.appendChild(el('span', { class: 'muted ce-h' }, langName(lang) + ' letters: '));
    set.forEach(function (ch) {
      const isMark = /^[̀-ͯ]$/.test(ch);
      box.appendChild(el('button', { class: 'btn small ce-key', title: isMark ? TONE_NAMES[ch] + ' - type the vowel first' : ch,
        onmousedown: function (ev) { ev.preventDefault(); insertText(ch); } }, isMark ? '◌' + ch : ch));
    });
  }
  function insertText(t) {
    const i = W.lastInput;
    if (!i || !i.isConnected) return;
    const a = i.selectionStart === null ? i.value.length : i.selectionStart, b = i.selectionEnd === null ? a : i.selectionEnd;
    const v = (i.value.slice(0, a) + t + i.value.slice(b)).normalize('NFC');
    const pos = (i.value.slice(0, a) + t).normalize('NFC').length;
    i.value = v;
    i.setSelectionRange(pos, pos);
    i.dispatchEvent(new Event('input'));
    i.focus();
  }

  async function saveDraft() {
    W.error = '';
    let rec = null;
    try {
      const d = Object.assign({}, W.draft);
      if (W.editId) d.id = W.editId;
      rec = await MSU.words.claims.save(d);
    } catch (e) {
      W.error = String(e && e.message || e);
      renderPanel();
      return { ok: false, error: W.error };
    }
    W.editId = rec.id;
    W.draft = JSON.parse(JSON.stringify(rec));
    await loadClaims();
    renderClaims(); renderPanel();
    MSU.shell.status('Claim saved: ' + (rec.a.script || rec.a.translit) + ' ⇄ ' + (rec.b.script || rec.b.translit));
    return { ok: true, rec: rec };
  }
  async function deleteClaim(force) {
    if (!W.editId) return false;
    if (!force && !(W.delArm && Date.now() - W.delArm < 4000)) { W.delArm = Date.now(); renderPanel(); return false; }
    const ok = await MSU.words.claims.remove(W.editId);
    W.draft = null; W.editId = null; W.delArm = 0;
    await loadClaims();
    renderClaims(); renderPanel();
    if (ok) MSU.shell.status('Claim deleted');
    return ok;
  }

  // ================================================================ v06: label suggestions on claims
  function pairKey(a, b) { return a + '|' + b; }
  // the sound rules of a pair (Prolog corresponds/4), loaded once per pair until rules.pl changes
  function loadRulesFor(a, b) {
    const k = pairKey(a, b);
    if (W.rulesByPair.has(k)) return W.rulesByPair.get(k).promise;
    const entry = { set: null, stamp: W.rulesStamp, promise: null };
    entry.promise = MSU.chance.rulesFor(a, b).then(function (set) { entry.set = set; return set; });
    W.rulesByPair.set(k, entry);
    return entry.promise;
  }
  let suggRerender = 0;
  function suggestFor(c) {
    if (!MSU.chance || !c || !c.a || !c.b || !c.a.lang || !c.b.lang) return null;
    const a = c.a.lang, b = c.b.lang;
    const e = W.rulesByPair.get(pairKey(a, b));
    if (!e) {
      loadRulesFor(a, b).then(function () {
        clearTimeout(suggRerender);
        suggRerender = setTimeout(function () { if (isActive() && opts().tab === 'claims') renderClaims(); if (W.draft) renderPanel(); }, 30);
      });
    }
    let pair = null;
    try { pair = a !== b ? MSU.chance.cachedPair(a, b) : null; } catch (err) { pair = null; }
    return MSU.chance.suggest(c, { rules: e && e.set ? e.set : null, pair: pair });
  }
  function suggestChip(c) {
    const sg = suggestFor(c);
    if (!sg) return null;
    return el('span', { class: 'cl-sugg' + (sg.label === c.label ? ' same' : ''), title: 'Suggested: ' + sg.label + '\n' + sg.why }, 'suggest: ' + sg.label);
  }

  // ================================================================ v06: Check tab
  function pairReady() { const p = pairOf(); return p.length === 2 && p[0] !== p[1] ? p : null; }
  function pairNote(box, what) {
    box.appendChild(el('div', { class: 'wp-empty' }, el('b', null, 'Pick a language pair first. '), 'Set Pair (A ⇄ B) in the toolbar - ' + what));
  }
  function ckCard(title, sub) {
    const c = el('div', { class: 'ck-card' }, el('h3', null, title));
    if (sub) c.appendChild(el('p', { class: 'muted ck-sub' }, sub));
    return c;
  }
  function pctText(p) { return p < 0.001 ? 'fewer than 0.1%' : (Math.round(p * 1000) / 10) + '%'; }
  function resultLines(r) {
    return el('div', { class: 'ck-res' },
      el('div', { class: 'ck-big' }, fmt(r.observed) + ' match' + (r.observed === 1 ? '' : 'es') + ' of ' + fmt(r.n) + ' meanings'),
      el('div', { class: 'ck-line' }, 'Chance gives about ' + r.mean.toFixed(1) + ' (± ' + r.sd.toFixed(1) + ') · ' + pctText(r.p) + ' of ' +
        fmt(r.runs) + ' shuffles do as well · seed ' + r.seed),
      el('div', { class: 'ck-verdict lv-' + r.verdict.level }, r.verdict.text));
  }
  // bars = how many matches each shuffle gave; the line = what the real lists gave
  function drawHist(c, r) {
    const w = c.clientWidth || 520, h = 64, dpr = window.devicePixelRatio || 1;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.height = h + 'px';
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(c);
    const muted = cs.getPropertyValue('--muted').trim() || '#888', acc = cs.getPropertyValue('--accent').trim() || '#d4a017';
    const n = Math.max(r.hist.length, r.observed + 1);
    const top = Math.max.apply(null, r.hist.concat([1]));
    const bw = (w - 8) / n;
    ctx.fillStyle = muted; ctx.globalAlpha = 0.55;
    for (let i = 0; i < r.hist.length; i++) {
      if (!r.hist[i]) continue;
      const bh = Math.max(1, (h - 16) * r.hist[i] / top);
      ctx.fillRect(4 + i * bw, h - 12 - bh, Math.max(1, bw - 1), bh);
    }
    ctx.globalAlpha = 1;
    const x = 4 + (r.observed + 0.5) * bw;
    ctx.fillStyle = acc; ctx.fillRect(x - 1.5, 0, 3, h - 12);
    ctx.font = '11px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif');
    ctx.fillStyle = muted; ctx.textBaseline = 'bottom';
    ctx.fillText('0', 4, h); ctx.textAlign = 'right'; ctx.fillText(String(n - 1), w - 4, h);
    ctx.textAlign = x > w - 90 ? 'right' : 'left'; ctx.fillStyle = acc; ctx.textBaseline = 'top';
    ctx.fillText(' real lists: ' + r.observed, x > w - 90 ? x - 4 : x + 4, 0);
  }
  function wordLine(w) {
    return el('span', { class: 'ck-w' }, el('span', { lang: LANG_TAG[w.lang] || '', dir: MSU.words.dirOf(w.main || w.script || '') }, w.main || w.script || w.translit || ''),
      el('span', { class: 'wd-cls' }, ' ' + (w.key2 || '')));
  }
  function renderCheck() {
    const box = W.checkBox;
    box.innerHTML = '';
    const o = opts(), p = pairReady();
    if (!MSU.words.model()) { box.appendChild(el('div', { class: 'wp-empty' }, 'The word lists are not loaded.')); return; }
    if (!p) { pairNote(box, 'the check compares the two languages meaning by meaning.'); W.foot.textContent = 'Check: pick a language pair'; return; }
    const runs = [100, 1000, 10000].indexOf(Number(o.runs)) >= 0 ? Number(o.runs) : 1000;
    const seed = Math.max(1, Math.round(Number(o.seed) || 1));
    const key = p.join('|') + '|' + runs + '|' + seed;
    if (!W.ck || W.ck.key !== key) W.ck = { key: key, res: MSU.chance.checkPair(p[0], p[1], { runs: runs, seed: seed }) };
    const r = W.ck.res;
    // 1. the chance check
    const c1 = ckCard('Chance check: ' + langName(p[0]) + ' ⇄ ' + langName(p[1]),
      'Every meaning both lists have, first word of each. A match = the same first two consonant classes (Dolgopolsky key). ' +
      'Then the meanings are shuffled ' + fmt(runs) + ' times: that is what chance gives for lists of this size and sound make-up.');
    const runsSel = el('select', { id: 'ck-runs', 'aria-label': 'Shuffles', onchange: function () { setOpt('runs', Number(runsSel.value)); renderCheck(); } });
    [100, 1000, 10000].forEach(function (n) { runsSel.appendChild(el('option', { value: String(n), selected: n === runs }, fmt(n) + ' shuffles')); });
    const seedIn = el('input', { type: 'number', id: 'ck-seed', min: '1', step: '1', value: String(seed), style: 'width:90px', 'aria-label': 'Seed',
      onchange: function () { setOpt('seed', Math.max(1, Math.round(Number(seedIn.value) || 1))); renderCheck(); } });
    c1.appendChild(el('div', { class: 'ck-ctl' }, runsSel, el('span', { class: 'muted' }, 'seed'), seedIn,
      el('button', { class: 'btn small', title: 'The same seed always gives the same result. A new seed = new shuffles.', onclick: function () { setOpt('seed', 1 + Math.floor(Math.random() * 99999)); renderCheck(); } }, 'New seed'),
      el('span', { class: 'muted' }, Math.round(r.ms) + ' ms')));
    c1.appendChild(resultLines(r));
    const sw1 = shortWarn(p);
    if (sw1) c1.appendChild(sw1);
    const hc = el('canvas', { class: 'ck-hist', role: 'img', 'aria-label': 'How many matches each shuffle gave, and the real lists' });
    c1.appendChild(hc);
    const det = el('details', { class: 'ck-det' }, el('summary', null, 'The ' + fmt(r.matches.length) + ' matching meanings'));
    const ml = el('div', { class: 'ck-list' });
    r.matches.slice(0, 400).forEach(function (x) {
      ml.appendChild(el('button', { class: 'ck-li', onclick: function () { W.corrSel = null; setTab('table'); selectCell(x.c.key, p[0]); scrollToKey(x.c.key); } },
        el('span', { class: 'ck-cn' }, x.c.name), wordLine(x.wa), el('span', { class: 'muted' }, ' ⇄ '), wordLine(x.wb)));
    });
    det.appendChild(ml);
    c1.appendChild(det);
    box.appendChild(c1);
    requestAnimationFrame(function () { drawHist(hc, r); });

    // 2. method checks
    const c2 = ckCard('Method checks', 'Is the check itself fair? A known related pair should come out well above chance; a list against itself with the meanings shuffled should come out about at chance.');
    const ctlKey = seed + '|' + runs + '|' + (MSU.langs ? MSU.langs.stamp() : 0);
    if (W.ctl && W.ctl.key === ctlKey) {
      W.ctl.list.forEach(function (x) {
        c2.appendChild(el('div', { class: 'ck-ctlrow' }, el('b', null, x.label), el('span', null, ': ' + x.observed + ' of ' + x.n + ', chance about ' + x.mean.toFixed(1) + ' (' + pctText(x.p) + ' as good) - '),
          el('span', { class: 'lv-' + x.verdict.level }, x.verdict.level === 'chance' ? 'about chance' : 'above chance')));
      });
      c2.appendChild(romanceRows(W.ctl.romance));
      c2.appendChild(japonicRows(W.ctl.japonic));
    } else {
      c2.appendChild(el('button', { class: 'btn', id: 'ck-controls', onclick: function () {
        W.ctl = { key: ctlKey, seed: seed, runs: runs, list: [MSU.chance.controlSemitic({ runs: runs, seed: seed }), MSU.chance.controlSelf(p[0], { runs: runs, seed: seed })],
          romance: MSU.chance.controlRomance({ runs: runs, seed: seed }),
          japonic: MSU.chance.controlJaponic ? MSU.chance.controlJaponic({ runs: runs, seed: seed }) : null }; // v18
        renderCheck();
      } }, 'Run the method checks'));
    }
    box.appendChild(c2);

    // 3. E's claims for this pair
    const mine = W.claims.filter(function (c) { return c && c.a && c.b && ((c.a.lang === p[0] && c.b.lang === p[1]) || (c.a.lang === p[1] && c.b.lang === p[0])); });
    const c3 = ckCard('Your claims: ' + langName(p[0]) + ' ⇄ ' + langName(p[1]), null);
    if (!mine.length) c3.appendChild(el('p', { class: 'muted' }, 'No claims for this pair yet.'));
    else {
      const cr = MSU.chance.checkClaims(mine, { runs: runs, seed: seed });
      c3.appendChild(el('div', { class: 'ck-line' }, fmt(cr.observed) + ' of ' + fmt(cr.n) + ' claims share the first two consonant classes; the same words paired at random give about ' +
        cr.mean.toFixed(1) + ' (' + pctText(cr.p) + ' of shuffles do as well).'));
      c3.appendChild(el('p', { class: 'muted ck-sub' }, cr.note));
    }
    box.appendChild(c3);

    // 4. the correspondence finder
    box.appendChild(renderCorr(p));
    W.foot.textContent = 'Check ' + langName(p[0]) + ' ⇄ ' + langName(p[1]) + ' · ' + fmt(r.n) + ' meanings · seed ' + seed + ' (same seed = same result) · a high score is a reason to look closer, not proof';
  }

  // v17: Latin → Romance - Latin's word list against each Romance language's (a known family: far above chance)
  function romanceRows(R) {
    const box = el('div', { class: 'ck-romance' }, el('div', { class: 'ck-sub muted' }, 'Latin → Romance (the word lists themselves, every meaning both have, nobody choosing):'));
    if (!R) return box;
    R.list.forEach(function (x) {
      const far = x.p < 0.01 && x.observed > x.mean + 3 * Math.max(1, x.sd);
      box.appendChild(el('div', { class: 'ck-ctlrow', 'data-romance': x.b },
        el('button', { class: 'btn small', title: 'Run the chance check for this pair (Pair in the toolbar)', onclick: function () { setPair('latin', x.b); } }, '⇄'), ' ',
        el('b', null, x.label), el('span', null, ': ' + fmt(x.observed) + ' of ' + fmt(x.n) + ', chance about ' + x.mean.toFixed(1) + ' (' + pctText(x.p) + ' as good) - '),
        el('span', { class: 'lv-' + x.verdict.level }, far ? 'far above chance' : x.verdict.level === 'chance' ? 'about chance' : 'above chance')));
    });
    if (R.missing.length) {
      box.appendChild(el('div', { class: 'muted ck-ctlrow' }, (R.parentMissing ? 'Needs Latin + at least one Romance language. ' : '') + 'Not on this PC yet: ' + R.missing.map(function (id) { return MSU.langs.name(id); }).join(', ') + '. ',
        el('button', { class: 'btn small', onclick: function () { if (MSU.langsview) MSU.langsview.open(); } }, '＋ Get languages')));
    }
    return box;
  }

  // v18: Japanese ⇄ Ryukyuan - sister languages (a known family: far above chance). Korean / Ainu: the open questions.
  function japonicRows(R) {
    const box = el('div', { class: 'ck-romance ck-japonic' }, el('div', { class: 'ck-sub muted' }, 'Japanese ⇄ Ryukyuan (sister languages - the word lists themselves, every meaning both have):'));
    if (!R) return box;
    R.list.forEach(function (x) {
      const far = x.p < 0.01 && x.observed > x.mean + 3 * Math.max(1, x.sd);
      box.appendChild(el('div', { class: 'ck-ctlrow', 'data-japonic': x.b },
        el('button', { class: 'btn small', title: 'Run the chance check for this pair (Pair in the toolbar)', onclick: function () { setPair('japanese', x.b); } }, '⇄'), ' ',
        el('b', null, x.label), el('span', null, ': ' + fmt(x.observed) + ' of ' + fmt(x.n) + ', chance about ' + x.mean.toFixed(1) + ' (' + pctText(x.p) + ' as good) - '),
        el('span', { class: 'lv-' + x.verdict.level }, far ? 'far above chance' : x.verdict.level === 'chance' ? 'about chance' : 'above chance')));
    });
    if (R.missing.length) {
      box.appendChild(el('div', { class: 'muted ck-ctlrow' }, 'Not on this PC yet: ' + R.missing.map(function (id) { return MSU.langs.name(id); }).join(', ') + '. ',
        el('button', { class: 'btn small', onclick: function () { if (MSU.langsview) MSU.langsview.open(); } }, '＋ Get languages')));
    }
    box.appendChild(el('div', { class: 'muted ck-ctlrow' }, 'Japanese ⇄ Korean and Japanese ⇄ Ainu are open "related?" questions: pick the pair above and run the chance check - it is the honest answer, either way.'));
    return box;
  }

  function renderCorr(p) {
    const o = opts();
    const card = ckCard('Correspondence finder',
      'The first three consonants of each same-meaning pair, lined up. A sound pair that turns up in many words and far more often than chance would put it there looks REGULAR (that is what inherited words show). ' +
      'One that turns up once is most likely chance. "Fits your rules" = every lined-up consonant is the same or covered by a sound rule.');
    const key = p.join('|') + '|' + W.rulesStamp;
    if (!W.corr || W.corr.key !== key) {
      card.appendChild(el('p', { class: 'muted' }, 'Working…'));
      const myKey = key;
      loadRulesFor(p[0], p[1]).then(function (rules) {
        if (W.corr && W.corr.key === myKey) return;
        W.corr = { key: myKey, rules: rules, res: MSU.chance.correspond(p[0], p[1], rules) };
        if (isActive() && opts().tab === 'check' && pairReady() && pairReady().join('|') + '|' + W.rulesStamp === myKey) renderCheck();
      });
      return card;
    }
    const res = W.corr.res, rules = W.corr.rules;
    if (rules && rules.error) card.appendChild(el('p', { class: 'ce-err' }, 'Prolog: ' + rules.error));
    card.appendChild(el('div', { class: 'ck-line' }, fmt(res.fit.observed) + ' of ' + fmt(res.concepts) + ' meaning pairs fit your rules (' + fmt(res.rules) + ' rule' + (res.rules === 1 ? '' : 's') +
      ' for this pair); with the meanings shuffled about ' + res.fit.mean.toFixed(1) + ' do (' + pctText(res.fit.p) + ' of ' + res.fit.runs + ' shuffles as good). ' +
      fmt(res.regular) + ' sound pairs look regular, ' + fmt(res.once) + ' turn up only once.'));
    const all = el('input', { type: 'checkbox', checked: !!o.corrAll, onchange: function () { setOpt('corrAll', all.checked); renderCheck(); } });
    card.appendChild(el('label', { class: 'check ck-all' }, all, 'Also show sound pairs seen only once'));
    const list = res.pairs.filter(function (e) { return o.corrAll || e.obs >= 2; }).slice(0, 80);
    const tbl = el('div', { class: 'co-tbl', role: 'table', 'aria-label': 'Sound pairs' },
      el('div', { class: 'co-row co-head', role: 'row' }, el('span', null, langName(p[0]) + ' ⇄ ' + langName(p[1])), el('span', null, 'word pairs'), el('span', null, 'chance'),
        el('span', null, '× chance'), el('span', null, 'looks'), el('span', null, 'rule'), el('span', null, '')));
    list.forEach(function (e) {
      const on = W.corrSel && W.corrSel.x === e.x && W.corrSel.y === e.y;
      const row = el('div', { class: 'co-row' + (on ? ' on' : '') + ' k-' + e.kind, role: 'row', tabindex: '0',
        onclick: function (ev) { if (ev.target.closest('button')) return; W.corrSel = { x: e.x, y: e.y }; renderCheck(); renderPanel(); },
        onkeydown: function (ev) { if (ev.key === 'Enter') { W.corrSel = { x: e.x, y: e.y }; renderCheck(); renderPanel(); } } },
      el('span', { class: 'co-snd mono' }, e.x + ' ⇄ ' + e.y + (e.same ? ' (same)' : '')),
      el('span', null, String(e.obs)), el('span', { class: 'muted' }, e.exp.toFixed(1)), el('span', null, e.ratio.toFixed(1) + '×'),
      el('span', { class: 'co-kind' }, e.kind === 'regular' ? 'regular' : e.kind === 'once' ? 'once - chance?' : 'a few'),
      el('span', { class: 'co-rule' }, e.rule ? '✓' : e.same ? '=' : ''),
      e.same ? el('span') : el('button', { class: 'btn small', title: e.rule ? 'Take this sound rule out of rules.pl' : 'Add sound_rule(' + p[0] + ', ' + p[1] + ', ' + e.x + ', ' + e.y + ') to rules.pl',
        onclick: function () { toggleRule(p[0], p[1], e.x, e.y, e.rule); } }, e.rule ? '− rule' : '+ rule'));
      tbl.appendChild(row);
    });
    card.appendChild(tbl);
    if (!list.length) card.appendChild(el('p', { class: 'muted' }, 'No sound pair turns up twice.'));
    return card;
  }
  function q(s) { return "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"; }
  function reEsc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  async function toggleRule(a, b, x, y, has) {
    let text = MSU.prolog.rulesText || '';
    if (!MSU.prolog.ready) { MSU.shell.status('Prolog is not ready: ' + (MSU.prolog.lastError || '')); return { ok: false }; }
    if (!has) {
      const line = 'sound_rule(' + a + ', ' + b + ', ' + q(x) + ', ' + q(y) + ').';
      const lines = text.split(/\r?\n/);
      let at = -1;
      lines.forEach(function (l, i) { if (/^\s*sound_rule\s*\(/.test(l)) at = i; });
      if (at >= 0) lines.splice(at + 1, 0, line); else lines.push(line);
      text = lines.join('\n');
    } else {
      const atom = function (s) { return "(?:'" + reEsc(s) + "'|" + reEsc(s) + ')'; };
      const re1 = new RegExp('^\\s*sound_rule\\s*\\(\\s*' + a + '\\s*,\\s*' + b + '\\s*,\\s*' + atom(x) + '\\s*,\\s*' + atom(y) + '\\s*\\)\\s*\\.\\s*(%.*)?$', 'm');
      const re2 = new RegExp('^\\s*sound_rule\\s*\\(\\s*' + b + '\\s*,\\s*' + a + '\\s*,\\s*' + atom(y) + '\\s*,\\s*' + atom(x) + '\\s*\\)\\s*\\.\\s*(%.*)?$', 'm');
      const before = text;
      text = text.replace(re1, '').replace(re2, '').replace(/\n{3,}/g, '\n\n');
      if (text === before) { MSU.shell.status('That rule is written another way in rules.pl - change it on the Sound rules tab.'); return { ok: false }; }
    }
    const res = await MSU.prolog.saveRules(text);
    MSU.shell.status(res.ok ? (has ? 'Sound rule taken out: ' : 'Sound rule added: ') + langName(a) + ' ' + x + ' ⇄ ' + langName(b) + ' ' + y : 'rules.pl not changed: ' + res.error);
    return res;
  }

  // ================================================================ v06: Scan tab
  function scanKey() { const o = opts(), p = pairReady(); return p ? [p.join('|'), !!o.scanSame, !!o.scanAny, Number(o.scanPct), o.scanOn].join('|') : ''; }
  function conceptOf(w) { const m = MSU.words.model(); return m && m.byKey.get(w.ckey) || { name: w.gloss || '' }; }
  function editsText(pct) {
    const e4 = MSU.chance.maxEdits(4, 4, pct), e8 = MSU.chance.maxEdits(8, 8, pct);
    return pct === 0 ? 'only words with the very same sounds' : 'a 4-sound word may differ by ' + e4 + ' sound' + (e4 === 1 ? '' : 's') + ', an 8-sound word by ' + e8;
  }
  function sw(id, label, on, onchange, title) {
    const i = el('input', { type: 'checkbox', id: id, checked: !!on, onchange: function () { onchange(i.checked); } });
    return el('label', { class: 'switch', title: title || '' }, i, el('span', { class: 'sw', 'aria-hidden': 'true' }), el('span', null, label));
  }
  function renderScan() {
    const box = W.scanBox;
    const hadFocus = document.activeElement && document.activeElement.id === 'sc-knob'; // keep the keyboard on the knob
    box.innerHTML = '';
    const o = opts(), p = pairReady();
    if (!MSU.words.model()) { box.appendChild(el('div', { class: 'wp-empty' }, 'The word lists are not loaded.')); return; }
    const card = ckCard('Scan for look-alike words' + (p ? ': ' + langName(p[0]) + ' ⇄ ' + langName(p[1]) : ''),
      'Compares the sounds of the words (Levenshtein edit distance: how many sounds must change, be added or dropped). The knob sets how close two words must be.');
    const pct = MSU.clamp(Number(o.scanPct), 0, 60);
    W.knob = MSU.knob({ id: 'sc-knob', label: 'Levenshtein', min: 0, max: 60, step: 5, value: pct, def: 25,
      format: function (v) { return '≤ ' + v + '%'; },
      title: 'At most this share of the longer word may differ',
      onInput: function (v) { const t = MSU.$('#sc-edits', box); if (t) t.textContent = editsText(v); },
      onChange: function (v) { setOpt('scanPct', v); if (W.scan || W.scanning) runScan(); else renderScan(); } }); // v07: a turn while scanning starts the new scan right away
    const runBtn = el('button', { class: 'btn primary', id: 'sc-run', disabled: !p || (!o.scanSame && !o.scanAny) || !!W.scanning, onclick: function () { runScan(); } }, W.scanning ? 'Scanning…' : 'Scan');
    const on = el('div', { class: 'seg small', role: 'radiogroup', 'aria-label': 'Compare' },
      el('button', { class: o.scanOn !== 'classes' ? 'on' : '', role: 'radio', 'aria-checked': String(o.scanOn !== 'classes'), title: 'The sounds themselves (near-identical ones count as the same: Japanese ɕ = sh, ɯ = u ...)', onclick: function () { setOpt('scanOn', 'sounds'); renderScan(); } }, 'Sounds'),
      el('button', { class: o.scanOn === 'classes' ? 'on' : '', role: 'radio', 'aria-checked': String(o.scanOn === 'classes'), title: 'Dolgopolsky sound classes (looser: k = g = q ...)', onclick: function () { setOpt('scanOn', 'classes'); renderScan(); } }, 'Sound classes'));
    card.appendChild(el('div', { class: 'sc-ctl' },
      el('div', { class: 'sc-sw' },
        sw('sc-same', 'Same meaning', o.scanSame, function (v) { setOpt('scanSame', v); renderScan(); }, 'Compare words that mean the same (eye with eye)'),
        sw('sc-any', 'Any meaning', o.scanAny, function (v) { setOpt('scanAny', v); renderScan(); }, 'Compare every word with every word (finds many more look-alikes - most of them chance)')),
      W.knob.el,
      el('div', { class: 'sc-opts' }, el('div', null, el('span', { class: 'muted' }, 'Compare '), on), el('div', { class: 'muted sc-edits', id: 'sc-edits' }, editsText(pct))),
      el('span', { class: 'grow' }), runBtn));
    if (!p) pairNote(card, 'the scan compares the two languages of the pair.');
    else if (!o.scanSame && !o.scanAny) card.appendChild(el('p', { class: 'ce-err' }, 'Turn on Same meaning, Any meaning or both.'));
    if (p) { const sw2 = shortWarn(p); if (sw2) card.appendChild(sw2); }
    const prog = el('div', { class: 'muted sc-prog', id: 'sc-prog' }, W.scanning ? 'Scanning…' : '');
    card.appendChild(prog);
    // v07 (E's idea): a progress bar, the time left and a Stop button
    card.appendChild(el('div', { class: 'sc-bar', id: 'sc-bar', hidden: !W.scanning },
      el('progress', { id: 'sc-progress', max: '1000', value: String(Math.round((W.scanProgress || 0) * 1000)), 'aria-label': 'Scan progress' }),
      el('span', { class: 'muted sc-eta', id: 'sc-eta' }, ''),
      el('button', { class: 'btn small', id: 'sc-stop', onclick: stopScan }, 'Stop')));
    box.appendChild(card);
    if (hadFocus) W.knob.el.focus();
    if (W.scan && W.scan.key === scanKey()) box.appendChild(scanResults(W.scan.res));
    else if (W.scan && !W.scanning) box.appendChild(el('p', { class: 'muted wp-empty' }, 'The settings changed - press Scan.'));
    W.foot.textContent = 'Scan · Levenshtein ≤ ' + pct + '% of the longer word · ' + (o.scanOn === 'classes' ? 'sound classes' : 'sounds') +
      ' · look-alikes are not proof: with any meaning, most close pairs are chance';
  }
  function stopScan() {
    if (!W.scanning) return;
    MSU.chance.cancelScan();
    W.scanning = null;
    W.scanProgress = 0;
    renderScan();
    const pr = MSU.$('#sc-prog', W.scanBox);
    if (pr) pr.textContent = 'Stopped. Press Scan to start again.';
  }
  function showProgress(r) {
    W.scanProgress = r.progress || 0;
    const bar = MSU.$('#sc-bar', W.scanBox), pg = MSU.$('#sc-progress', W.scanBox), eta = MSU.$('#sc-eta', W.scanBox), pr = MSU.$('#sc-prog', W.scanBox);
    if (bar) bar.hidden = false;
    if (pg) pg.value = Math.round(W.scanProgress * 1000);
    if (pr && r.total) {
      pr.textContent = r.phase === 'chance'
        ? 'Chance check: meanings shuffled ' + r.run + ' of ' + r.runs + ' times · ' + fmt(r.found) + ' close pairs found'
        : 'Scanning… ' + fmt(r.compared) + ' of ' + fmt(r.total) + ' pairs, ' + fmt(r.found) + ' close so far';
    }
    if (eta) {
      const p = W.scanProgress;
      const left = p > 0.02 && r.ms > 300 ? r.ms / p * (1 - p) / 1000 : null;
      eta.textContent = Math.round(p * 100) + '%' + (left === null ? '' : left < 1 ? ' · under a second left' : ' · about ' + Math.ceil(left) + ' s left');
    }
  }
  async function runScan() {
    const o = opts(), p = pairReady();
    if (!p || (!o.scanSame && !o.scanAny)) return null;
    const key = scanKey();
    W.scanShow = 300;
    // v07: the last few scans are kept - turning the knob back is instant
    W.scanCache = W.scanCache || new Map();
    if (W.scanCache.has(key)) {
      MSU.chance.cancelScan();
      W.scanning = null;
      W.scan = { key: key, res: W.scanCache.get(key) };
      renderScan();
      return W.scan.res;
    }
    W.scanning = key;
    W.scanProgress = 0;
    renderScan();
    const res = await MSU.chance.scan({ a: p[0], b: p[1], same: !!o.scanSame, any: !!o.scanAny, pct: MSU.clamp(Number(o.scanPct), 0, 60), on: o.scanOn === 'classes' ? 'classes' : 'sounds',
      onProgress: showProgress });
    if (W.scanning !== key) return res; // a newer scan started (or Stop)
    W.scanning = null;
    W.scanProgress = 0;
    if (!res.cancelled) {
      W.scan = { key: key, res: res };
      W.scanCache.set(key, res);
      while (W.scanCache.size > 8) W.scanCache.delete(W.scanCache.keys().next().value);
    }
    if (isActive() && opts().tab === 'scan') renderScan();
    return res;
  }
  function wordMini(w) {
    return el('div', { class: 'sc-w' },
      el('div', { class: 'wd-main', lang: LANG_TAG[w.lang] || '', dir: MSU.words.dirOf(w.main) }, w.main),
      w.trans ? el('div', { class: 'wd-trans' }, w.trans) : null,
      el('div', { class: 'wd-sub' }, el('span', { class: 'wd-gloss' }, w.gloss || ''), w.classes ? el('span', { class: 'wd-cls' }, w.classes) : null));
  }
  function scanResults(res) {
    const out = el('div', { class: 'sc-res' });
    const pr = res.pct;
    const lines = [fmt(res.found) + ' close pair' + (res.found === 1 ? '' : 's') + ' (Levenshtein ≤ ' + pr + '%) of ' + fmt(res.compared) + ' compared · ' + (res.ms / 1000).toFixed(1) + ' s'];
    if (res.chance) lines.push('Same meaning, meanings shuffled ' + res.chance.runs + ' times: chance gives about ' + res.chance.mean.toFixed(1) + ' close pairs (' + pctText(res.chance.p) + ' of shuffles as many). ' +
      (res.chance.p < 0.05 ? 'More than chance - look at which words they are.' : 'About what chance gives.'));
    if (res.any) lines.push('Any meaning compares every word with every word, so close pairs with different meanings are expected by chance: they are look-alikes, not evidence. ✓ = same meaning.');
    out.appendChild(el('div', { class: 'ck-card' }, lines.map(function (t, i) { return el(i ? 'p' : 'div', { class: i ? 'muted ck-sub' : 'ck-big' }, t); })));
    const list = el('div', { class: 'sc-list' });
    res.rows.slice(0, W.scanShow).forEach(function (r) {
      const ca = conceptOf(r.wa), cb = conceptOf(r.wb);
      list.appendChild(el('div', { class: 'sc-row' + (r.same ? ' same' : '') },
        wordMini(r.wa),
        el('div', { class: 'sc-d', title: r.d + ' of ' + r.len + ' sounds differ' }, el('b', null, r.d + ' edit' + (r.d === 1 ? '' : 's')), el('span', { class: 'muted' }, Math.round(100 * r.d / r.len) + '%')),
        wordMini(r.wb),
        el('div', { class: 'sc-mean' }, r.same ? el('span', { class: 'sc-same' }, '✓ same meaning: ' + ca.name) : el('span', { class: 'muted' }, ca.name + ' / ' + cb.name)),
        el('button', { class: 'btn small', title: 'Start a claim with these two words', onclick: function () {
          const d = blankDraft(); d.a = wordFromRow(r.wa, ca); d.b = wordFromRow(r.wb, cb);
          W.draft = d; W.editId = null; W.error = ''; setTab('claims');
        } }, 'Claim…')));
    });
    out.appendChild(list);
    if (res.rows.length > W.scanShow) {
      out.appendChild(el('div', { class: 'row', style: 'margin:8px 0' }, el('span', { class: 'muted' }, 'Showing ' + fmt(W.scanShow) + ' of ' + fmt(res.rows.length) + (res.cut ? ' (the scan keeps the first ' + fmt(res.rows.length) + ')' : '') + ' '),
        el('button', { class: 'btn small', onclick: function () { W.scanShow += 300; renderScan(); } }, 'Show 300 more')));
    }
    return out;
  }

  // ================================================================ v06: Sound rules tab (the Knowledge Base)
  function renderRules() {
    const box = W.rulesBox;
    box.innerHTML = '';
    const P = MSU.prolog;
    if (!W.kb || !W.kb.dirty) W.kb = { text: P.rulesText || '', dirty: false, msg: W.kb ? W.kb.msg : '', err: W.kb ? W.kb.err : '' };
    const card = ckCard('Knowledge Base: rules.pl', (P.rulesSource || '') + ' · Prolog ' + (P.ready ? 'ready (' + P.clauseCount + ' clauses)' : 'NOT ready: ' + (P.lastError || '')));
    const ta = el('textarea', { class: 'kb-text mono', spellcheck: 'false', 'aria-label': 'rules.pl', rows: '18',
      oninput: function () { W.kb.text = ta.value; if (!W.kb.dirty) { W.kb.dirty = true; dirtyTag.hidden = false; } },
      onkeydown: function (ev) { if ((ev.ctrlKey || ev.metaKey) && (ev.key === 's' || ev.key === 'S')) { ev.preventDefault(); save(); } } });
    ta.value = W.kb.text;
    const dirtyTag = el('span', { class: 'kb-dirty', hidden: !W.kb.dirty }, 'not saved');
    const save = async function () {
      W.kb.msg = 'Checking…'; W.kb.err = ''; msgEl.textContent = W.kb.msg; msgEl.className = 'muted';
      const res = await P.saveRules(W.kb.text);
      if (res.ok) { W.kb.dirty = false; W.kb.msg = 'Saved and in use (' + P.clauseCount + ' clauses). The finder and the suggestions now use these rules.'; W.kb.err = ''; }
      else { W.kb.err = res.error; W.kb.msg = ''; }
      renderRules();
    };
    const armed = W.kbArm && Date.now() - W.kbArm < 4000;
    card.appendChild(ta);
    card.appendChild(el('div', { class: 'row kb-btns' },
      el('button', { class: 'btn primary', id: 'kb-save', title: 'Ctrl+S', onclick: save }, 'Save + use'),
      el('button', { class: 'btn', disabled: !W.kb.dirty, onclick: function () { W.kb = null; renderRules(); } }, 'Undo my changes'),
      el('button', { class: 'btn', title: 'Go back to the rules.pl that comes with MeeStory U (your own rules are lost - Export your research first if unsure)', onclick: async function () {
        if (!armed) { W.kbArm = Date.now(); renderRules(); return; }
        W.kbArm = 0;
        const res = await P.resetRules();
        W.kb = { text: P.rulesText, dirty: false, msg: res.ok ? 'Back to the built-in rules.pl.' : '', err: res.ok ? '' : res.error };
        renderRules();
      } }, armed ? 'Click again: built-in rules' : 'Built-in rules…'),
      dirtyTag));
    const msgEl = el('div', { class: W.kb.err ? 'ce-err' : 'muted', role: 'status' }, W.kb.err ? 'Not saved - Prolog says: ' + W.kb.err : W.kb.msg);
    card.appendChild(msgEl);
    box.appendChild(card);

    // ask Prolog
    const p = pairReady();
    const qc = ckCard('Ask Prolog', 'Type a question (a goal) and press Enter. Variables start with a capital letter.');
    const qi = el('input', { type: 'text', class: 'kb-q mono', id: 'kb-q', spellcheck: 'false', 'aria-label': 'Prolog question',
      value: W.kbQ || (p ? 'corresponds(' + p[0] + ', X, ' + p[1] + ', Y).' : 'corresponds(hebrew, X, japanese, Y).'),
      onkeydown: function (ev) { if (ev.key === 'Enter') ask(); } });
    const ans = el('div', { class: 'kb-ans mono' });
    const ask = async function () {
      W.kbQ = qi.value;
      ans.textContent = '…';
      try {
        const rows = await P.query(qi.value, 200);
        ans.textContent = '';
        if (!rows.length) ans.textContent = 'no';
        rows.forEach(function (r) { const ks = Object.keys(r); ans.appendChild(el('div', null, ks.length ? ks.map(function (k) { return k + ' = ' + r[k]; }).join(', ') : 'yes')); });
        if (rows.length === 200) ans.appendChild(el('div', { class: 'muted' }, '(first 200 answers)'));
      } catch (e) { ans.textContent = ''; ans.appendChild(el('div', { class: 'ce-err' }, String(e && e.message || e))); }
    };
    qc.appendChild(el('div', { class: 'row' }, el('span', { class: 'mono muted' }, '?-'), qi, el('button', { class: 'btn', onclick: ask }, 'Ask')));
    qc.appendChild(ans);
    qc.appendChild(el('p', { class: 'muted ck-sub' }, 'Try: corresponds(hebrew, X, japanese, Y).   loose_match(hebrew, ch, japanese, k).   sound_class(sh, C).   same_family(hausa, hebrew).   descends_from(mt(\'L3e\'), A).'));
    box.appendChild(qc);
    W.foot.textContent = 'Sound rules · rules.pl ' + (MSU.host.isDesktop ? 'in the data folder' : 'in this browser') + ' · a rule is your idea to test - the Check tab shows how many words fit it against chance';
  }

  function tabHelp(P, t) {
    if (t === 'check' && W.corrSel && W.corr && W.corr.res) {
      const e = W.corr.res.pairs.find(function (x) { return x.x === W.corrSel.x && x.y === W.corrSel.y; });
      if (e) {
        const p = [W.corr.res.a, W.corr.res.b];
        P.appendChild(el('div', { class: 'wp-title mono' }, e.x + ' ⇄ ' + e.y));
        P.appendChild(el('div', { class: 'muted wp-meta' }, langName(p[0]) + ' ' + e.x + ' lines up with ' + langName(p[1]) + ' ' + e.y + ' in ' + e.obs + ' word pair' + (e.obs === 1 ? '' : 's') +
          '; chance would put it there about ' + e.exp.toFixed(1) + ' times.' + (e.rule ? ' A sound rule covers it.' : '')));
        e.examples.forEach(function (x) {
          P.appendChild(el('button', { class: 'ck-li', onclick: function () { setTab('table'); selectCell(x.c.key, p[0]); scrollToKey(x.c.key); } },
            el('span', { class: 'ck-cn' }, x.c.name), wordLine(x.wa), el('span', { class: 'muted' }, ' ⇄ '), wordLine(x.wb)));
        });
        if (e.obs > e.examples.length) P.appendChild(el('p', { class: 'muted' }, '(first ' + e.examples.length + ' of ' + e.obs + ')'));
        return true;
      }
    }
    const texts = {
      check: ['The chance check', 'Two word lists always share some look-alikes. The check counts them, then shuffles the meanings many times to see how many chance alone gives. Same seed = same result, so a run can be repeated. Click a sound pair in the finder to see its words here.'],
      scan: ['Scan', 'Same meaning: eye with eye. Any meaning: every word with every word. The knob is the Levenshtein threshold: how much of the longer word may differ. Click Claim… to save a pair as a claim (it gets a label suggestion there).'],
      rules: ['Sound names', 'p b f v t d s z k g q · kh (x, Hebrew ח) · gh · sh · zh · ch (tʃ, Japanese chi) · j (dʒ, Japanese ji) · ts · dz · kp gb (Yoruba) · m n ny ng · r l · w y · h hh (ħ) · glottal (ʔ, Hebrew א) · ayin (ʕ, Hebrew ע) · th dh · bb dd kk (Hausa ɓ ɗ ƙ). Write a rule as sound_rule(hebrew, japanese, sh, s). and press Save + use.'],
    };
    const tx = texts[t];
    if (!tx) return false;
    P.appendChild(el('div', { class: 'wp-title' }, tx[0]));
    P.appendChild(el('p', { class: 'muted', style: 'line-height:1.6' }, tx[1]));
    return true;
  }

  // ---------------------------------------------------------------- toolbar, tabs
  function refreshTabs() {
    if (!W.built) return;
    const o = opts();
    MSU.$$('#wt-tab button', W.bar).forEach(function (b) { const on = b.dataset.tab === o.tab; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    const cnt = MSU.$('#wt-claimcount', W.bar);
    if (cnt) cnt.textContent = W.claimsLoaded ? ' (' + W.claims.length + ')' : '';
    MSU.$$('.wt-claimonly', W.bar).forEach(function (x) { x.hidden = o.tab !== 'claims'; });
    MSU.$$('.wt-tableonly', W.bar).forEach(function (x) { x.hidden = o.tab !== 'table'; });
    MSU.$$('.wt-filteronly', W.bar).forEach(function (x) { x.hidden = o.tab !== 'table' && o.tab !== 'claims'; });
    W.tableBox.hidden = o.tab !== 'table';
    W.claimsBox.hidden = o.tab !== 'claims';
    W.checkBox.hidden = o.tab !== 'check';
    W.scanBox.hidden = o.tab !== 'scan';
    W.rulesBox.hidden = o.tab !== 'rules';
  }
  function tabOf(t) { return TABS.indexOf(t) >= 0 ? t : 'table'; }
  function renderCurrent() {
    const t = opts().tab;
    if (t === 'claims') renderClaims();
    else if (t === 'check') renderCheck();
    else if (t === 'scan') renderScan();
    else if (t === 'rules') renderRules();
    else renderTable();
  }
  function setTab(t) {
    setOpt('tab', tabOf(t));
    refreshTabs();
    renderCurrent();
    renderPanel();
  }
  function refilter() {
    W.rowsStamp = '';
    if (opts().tab === 'table') { W.body.scrollTop = 0; renderTable(); } else renderCurrent();
    if (opts().tab !== 'table' && opts().tab !== 'claims') renderPanel();
  }

  function buildToolbar() {
    const o = opts();
    const bar = el('div', { class: 'tr-toolbar wt-toolbar' });
    const tab = el('div', { class: 'seg small', id: 'wt-tab', role: 'radiogroup', 'aria-label': 'Words view' },
      el('button', { 'data-tab': 'table', role: 'radio', onclick: function () { setTab('table'); } }, 'Word table'),
      el('button', { 'data-tab': 'claims', role: 'radio', onclick: function () { setTab('claims'); } }, 'Claims', el('span', { id: 'wt-claimcount' }, '')),
      el('button', { 'data-tab': 'check', role: 'radio', title: 'Chance check, method checks, your claims and the correspondence finder', onclick: function () { setTab('check'); } }, 'Check'),
      el('button', { 'data-tab': 'scan', role: 'radio', title: 'Find look-alike words between the two languages (Levenshtein distance)', onclick: function () { setTab('scan'); } }, 'Scan'),
      el('button', { 'data-tab': 'rules', role: 'radio', title: 'Sound rules: the Knowledge Base (rules.pl) and Prolog questions', onclick: function () { setTab('rules'); } }, 'Sound rules'));
    const langSel = function (k) {
      const s = el('select', { id: 'wt-' + k, 'aria-label': k === 'a' ? 'First language of the pair' : 'Second language of the pair',
        onchange: function () { setOpt(k, s.value); refilter(); } });
      fillLangSelect(s, o[k], true, false);
      return MSU.langpick ? MSU.langpick.wrap(s) : s; // v18: families fold open / closed
    };
    let tmr = 0;
    const txt = function (k, ph, w) {
      const i = el('input', { type: 'search', id: 'wt-' + k, value: o[k] || '', placeholder: ph, spellcheck: 'false', style: 'width:' + w + 'px', 'aria-label': ph,
        oninput: function () { clearTimeout(tmr); tmr = setTimeout(function () { setOpt(k, i.value); refilter(); }, 150); } });
      return i;
    };
    const label = el('select', { id: 'wt-label', 'aria-label': 'Label', onchange: function () { setOpt('label', label.value); refilter(); } },
      el('option', { value: '' }, 'any label'));
    MSU.words.claims.LABELS.forEach(function (l) { label.appendChild(el('option', { value: l.id, selected: o.label === l.id }, l.name)); });
    const conf = el('select', { id: 'wt-conf', 'aria-label': 'Confidence at least', onchange: function () { setOpt('minConf', Number(conf.value)); refilter(); } },
      el('option', { value: '0' }, 'any confidence'));
    for (let n = 1; n <= 5; n++) conf.appendChild(el('option', { value: String(n), selected: Number(o.minConf) === n }, n + '+ ' + dots(n)));
    const sort = el('select', { id: 'wt-sort', 'aria-label': 'Sort', onchange: function () { setOpt('sort', sort.value); refilter(); } },
      el('option', { value: 'langs', selected: o.sort === 'langs' }, 'most languages first'),
      el('option', { value: 'az', selected: o.sort === 'az' }, 'A–Z'),
      el('option', { value: 'id', selected: o.sort === 'id' }, 'Concepticon number'));
    bar.appendChild(tab);
    bar.appendChild(el('span', { class: 'wt-grp' }, el('span', { class: 'muted' }, 'Pair'), langSel('a'), el('span', { class: 'muted' }, '⇄'), langSel('b')));
    bar.appendChild(el('span', { class: 'wt-grp wt-filteronly' }, txt('concept', 'Concept (eye, water …)', 170), txt('search', 'Search any word, sound or gloss', 210)));
    bar.appendChild(el('span', { class: 'wt-grp wt-claimonly' }, label, conf, txt('source', 'Source (book …)', 150)));
    bar.appendChild(el('span', { class: 'wt-grp wt-tableonly' }, el('span', { class: 'muted' }, 'Sort'), sort));
    bar.appendChild(el('span', { class: 'grow' }));
    bar.appendChild(el('button', { class: 'btn small', id: 'wt-getlangs', title: 'Download more languages (language packs) - Sources page', onclick: function () { if (MSU.langsview) MSU.langsview.open(); } }, '＋ Get languages'));
    bar.appendChild(el('button', { class: 'btn small primary', id: 'wt-new', onclick: function () { W.draft = blankDraft(); W.editId = null; W.error = ''; setTab('claims'); } }, '+ New claim'));
    return bar;
  }

  // v16: a language picker grouped by family. fromScope = the scope's languages (+ the one picked now); else every language
  function fillLangSelect(s, cur, anyRow, all) {
    s.innerHTML = '';
    if (anyRow) s.appendChild(el('option', { value: '' }, 'any'));
    let ids = all ? MSU.sources.LANGUAGES.map(function (l) { return l.id; }) : MSU.scope.get().languages.filter(function (l) { return MSU.sources.language(l); });
    if (cur && MSU.sources.language(cur) && ids.indexOf(cur) < 0) ids = ids.concat([cur]);
    MSU.langs.families(ids).forEach(function (g) {
      const og = el('optgroup', { label: g.family });
      g.langs.forEach(function (l) { og.appendChild(el('option', { value: l.id, selected: cur === l.id }, l.name + (MSU.langs.isShort(l.id) ? ' (short list)' : ''))); });
      s.appendChild(og);
    });
    s.value = cur && MSU.sources.language(cur) ? cur : '';
    if (MSU.langpick) MSU.langpick.sync(s); // v18
  }
  // v17: set the language pair (the Romance method check's ⇄ buttons) and show the Check tab for it
  function setPair(a, b) {
    const o = opts(); o.a = a; o.b = b; MSU.settings.set('words', o); W.rowsStamp = ''; W.ck = null; W.corr = null;
    refillPairs(); refreshTabs(); setTab('check');
  }
  function refillPairs() {
    const o = opts();
    ['a', 'b'].forEach(function (k) { const s = MSU.$('#wt-' + k); if (s) fillLangSelect(s, o[k], true, false); });
  }

  function build(sec) {
    sec.classList.add('words-page');
    W.sec = sec;
    W.bar = buildToolbar();
    W.head = el('div', { class: 'wt-head', role: 'row' });
    W.sizer = el('div', { class: 'wt-sizer', role: 'rowgroup' });
    W.body = el('div', { class: 'wt-body', tabindex: '0', role: 'table', 'aria-label': 'Words by concept and language' }, W.sizer);
    W.missing = el('div', { class: 'tr-missing', hidden: true });
    W.tableBox = el('div', { class: 'wt-table' }, W.head, W.body, W.missing);
    W.claimsBox = el('div', { class: 'wt-claims', hidden: true });
    W.checkBox = el('div', { class: 'wt-claims wt-check', hidden: true, role: 'region', 'aria-label': 'Chance check' });
    W.scanBox = el('div', { class: 'wt-claims wt-scan', hidden: true, role: 'region', 'aria-label': 'Scan for look-alike words' });
    W.rulesBox = el('div', { class: 'wt-claims wt-rules', hidden: true, role: 'region', 'aria-label': 'Sound rules (Knowledge Base)' });
    W.panel = el('div', { class: 'tr-panel wt-panel', id: 'wt-panel', role: 'region', 'aria-label': 'Word details or claim editor' });
    W.foot = el('div', { class: 'tr-foot muted', id: 'wt-foot' });
    sec.appendChild(W.bar);
    sec.appendChild(el('div', { class: 'tr-main' }, el('div', { class: 'wt-left' }, W.tableBox, W.claimsBox, W.checkBox, W.scanBox, W.rulesBox), W.panel));
    sec.appendChild(W.foot);
    W.built = true;
    let raf = 0;
    W.body.addEventListener('scroll', function () { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; renderTable(); }); });
    W.body.addEventListener('click', function (ev) {
      const cell = ev.target.closest('.wt-c');
      const row = ev.target.closest('.wt-row');
      if (!row) return;
      selectCell(row.dataset.key, cell && cell.dataset.lang || '');
    });
    window.addEventListener('resize', function () { if (isActive() && opts().tab === 'table') renderTable(); });
    MSU.on('page', function (id) { if (id === 'words') { refreshTabs(); renderCurrent(); renderPanel(); } });
    MSU.on('glow', function () { if (W.built) { W.glowed = true; W.headGlow = -1; if (isActive() && opts().tab === 'table') renderTable(); } }); // v18
    MSU.on('scope', function () { refillPairs(); W.rowsStamp = ''; if (isActive() && opts().tab === 'table') renderTable(); });
    // v16: a language pack came or went -> the pickers, the table and the checks follow ('data' redraws the rest)
    MSU.on('langs', function (e) {
      if (e && e.removed) { const o = opts(); if (o.a === e.removed) setOpt('a', ''); if (o.b === e.removed) setOpt('b', ''); }
      refillPairs(); W.headStamp = '';
      if (e && e.font && isActive()) renderCurrent();
    });
    MSU.on('data', function () { W.rowsStamp = ''; W.ck = null; W.corr = null; W.scan = null; if (W.scanCache) W.scanCache.clear(); if (MSU.chance) MSU.chance.clearCache(); if (isActive()) renderCurrent(); });
    // v06: rules.pl changed (Knowledge Base, + rule) -> the finder, the suggestions and the KB text follow
    MSU.on('prolog', function () {
      W.rulesStamp++; W.rulesByPair.clear(); W.corr = null;
      if (W.kb && !W.kb.dirty) W.kb = null;
      if (!isActive()) return;
      const t = opts().tab;
      if (t === 'check' || t === 'rules' || t === 'claims') renderCurrent();
      if (W.draft) renderPanel();
    });
    MSU.on('store', function (e) {
      if (!e || e.space !== MSU.words.claims.space().name || (e.kind && e.kind !== 'claims')) return;
      loadClaims().then(function () { if (isActive() && opts().tab === 'claims' && !W.draft) renderClaims(); });
    });
    refreshTabs();
    renderPanel();
    loadClaims();
  }

  // ---------------------------------------------------------------- v12: notebook links + saved views
  // show one concept (and language) in the word table; filters that hide it are cleared
  function openConcept(key, lang) {
    const m = MSU.words.model();
    if (!m || !m.byKey.get(key)) return false;
    MSU.shell.open('words');
    if (opts().tab !== 'table') setTab('table');
    ensureRows();
    if (!W.rows.some(function (c) { return c.key === key; })) {
      const o = opts(); o.concept = ''; o.search = ''; o.a = ''; o.b = ''; MSU.settings.set('words', o); W.rowsStamp = '';
      refreshTabs(); renderCurrent();
    }
    scrollToKey(key);
    selectCell(key, lang || '');
    return true;
  }
  async function openClaim(id) {
    const c = await MSU.words.claims.get(id);
    if (!c) return false;
    MSU.shell.open('words');
    await loadClaims();
    await editClaim(id);
    return W.editId === id;
  }
  // a saved view put the 'words' settings back
  function reload() {
    if (!W.built) return;
    W.rowsStamp = ''; W.draft = null; W.editId = null; W.sel = null;
    refreshTabs();
    if (isActive()) { renderCurrent(); renderPanel(); }
  }

  MSU.wordsview = {
    build: build,
    openConcept: openConcept, openClaim: openClaim, reload: reload,
    state: function () {
      return {
        tab: opts().tab, rows: W.rows.length, cols: W.cols.slice(), renderedRows: W.pool.filter(function (d) { return !d.hidden; }).length,
        claims: W.claims.length, shownClaims: W.claimsBox ? MSU.$$('.cl-row', W.claimsBox).length : 0,
        scanning: !!W.scanning, scanFound: W.scan ? W.scan.res.found : 0,
        panelText: W.panel ? W.panel.textContent : '', error: W.error, editId: W.editId, sel: W.sel,
      };
    },
    // hooks for the self test only
    test: {
      setTab: setTab,
      setFilters: function (f) { const o = Object.assign(opts(), f || {}); MSU.settings.set('words', o); W.rowsStamp = ''; refreshTabs(); renderCurrent(); },
      options: opts,
      restore: function (o) { MSU.settings.set('words', o); W.rowsStamp = ''; W.draft = null; W.editId = null; W.sel = null; refreshTabs(); },
      renderTable: renderTable,
      rowKeys: function () { ensureRows(); return W.rows.map(function (c) { return c.key; }); },
      // the drawn cell of one concept + language (scrolls it into view)
      cell: function (key, lang) {
        if (scrollToKey(key) < 0) return null;
        const row = W.pool.find(function (d) { return !d.hidden && d.dataset.key === key; });
        return row ? row.querySelector('.wt-c[data-lang="' + lang + '"]') : null;
      },
      selectCell: selectCell,
      useSpace: async function (name) { MSU.words.claims.useSpace(name); await loadClaims(); },
      loadClaims: loadClaims,
      newClaim: function (d) { W.draft = Object.assign(blankDraft(), JSON.parse(JSON.stringify(d || {}))); W.editId = null; W.error = ''; setTab('claims'); },
      edit: editClaim,
      draft: function () { return W.draft; },
      input: function (f) { return W.panel.querySelector('[data-f="' + f + '"]'); },
      insertText: function (inputEl, t) { W.lastInput = inputEl; insertText(t); },
      save: saveDraft,
      remove: function () { return deleteClaim(true); },
      renderClaims: renderClaims,
      setPair: setPair, // v17
      // v06
      renderCurrent: renderCurrent,
      runScan: runScan,
      stopScan: stopScan,
      clearScanCache: function () { if (W.scanCache) W.scanCache.clear(); },
      scanBar: function () { const b = MSU.$('#sc-bar', W.scanBox), p = MSU.$('#sc-progress', W.scanBox); return { shown: !!b && !b.hidden, value: p ? Number(p.value) / 1000 : -1, eta: (MSU.$('#sc-eta', W.scanBox) || {}).textContent || '' }; },
      scanResult: function () { return W.scan ? W.scan.res : null; },
      scanRows: function () { return W.scanBox ? MSU.$$('.sc-row', W.scanBox).length : 0; },
      knob: function () { return W.knob; },
      check: function () { return W.ck ? W.ck.res : null; },
      corr: function () { return W.corr ? W.corr.res : null; },
      corrReady: async function () { for (let i = 0; i < 100 && !(W.corr && W.corr.res); i++) await MSU.sleep(30); return W.corr ? W.corr.res : null; },
      suggest: suggestFor,
      loadRules: loadRulesFor,
      kbText: function () { const t = W.rulesBox && W.rulesBox.querySelector('textarea'); return t ? t.value : null; },
      boxText: function (t) { const b = { check: W.checkBox, scan: W.scanBox, rules: W.rulesBox }[t]; return b ? b.textContent : ''; },
    },
  };
})();
