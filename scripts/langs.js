// MeeStory U - langs.js (v16): languages as data.
//   Every language has a description (web\data\languages\<id>.json: name, Glottocode, ISO, family, scripts, right-to-left,
//   font, transcription, letter buttons, typing rules, sound classes, word source). Seven languages are built in - the five
//   Phase 1 languages + Tagalog (v21) + Classical Nahuatl (v22) - their words ship in web\data\words.json; more come as packs ("Get languages", langsview.js).
//   tools\vendor.js puts the descriptions + the catalog into scripts\generated\languages.js (window.MSU_LANGUAGE_FILES),
//   so they are there at once (the splash and the scope need them before anything is read from disk).
//
//   MSU.langs.list()            every language this copy has (built-in first, then the packs by name)
//   MSU.langs.get(id)           its description (null = not here)
//   MSU.langs.families(ids)     [{ family, langs: [desc ...] }] - for pickers grouped by family
//   MSU.langs.typed(lang, s)    what you typed -> rough sounds (the description's typing rules)
//   MSU.langs.isShort(id)       a short word list (ASJP's 40 words): the chance check is weak
//   MSU.langs.soundClassesOf(id) / branchOf / parentOf / daughters / lineName (v17: own sound classes, Latin -> Romance)
//   MSU.langs.catalog()         the languages you can download + where their words come from
//   MSU.langs.install(text, how) / remove(id) / downloadFromSite(id, ui) / downloadFromLexibank(id, ui) / siteIndex()
//   Packs are kept in the data folder\languages\ (website: this browser) - offline after the download.
//   MSU.sources.LANGUAGES / MSU.sources.language(id) follow this list (every older page reads them).
(function () {
  'use strict';
  const MSU = window.MSU;
  const FILES = window.MSU_LANGUAGE_FILES || null;
  const RECORD = 'languages/installed.json';
  const DEFAULT_SITE = 'https://cookn-it.github.io/meestoryu/packs/'; // v20: the Cook'N-IT team account on GitHub
  const SOURCE_MODES = ['site', 'lexibank'];

  const S = {
    builtIn: [],          // descriptions, in the catalog's builtIn order (Phase 1 order, then Tagalog, then Classical Nahuatl)
    packs: new Map(),     // id -> pack (words + description)
    record: { format: 'meestory-installed-languages', formatVersion: 1, packs: {} },
    errors: {},           // id -> why an installed pack could not be read
    list: null, stamp: 1, loaded: false, aside: null, index: null, fonts: {}, compiled: new Map(), stats: null,
    prolog: Promise.resolve(), // the Prolog restarts, one after the other
  };

  // ---------------------------------------------------------------- descriptions
  if (FILES && Array.isArray(FILES.builtIn)) S.builtIn = FILES.builtIn.slice();
  else {
    // scripts\generated\languages.js is missing (run run.bat / build-EXE.bat - tools\vendor.js makes it): names only
    console.error('[MSU] scripts/generated/languages.js is missing - the languages have no typing rules');
    S.builtIn = (MSU.sources.LANGUAGES || []).map(function (l) { return Object.assign({ family: '', typing: {}, letters: [] }, l); });
  }
  const BUILT_IN_IDS = S.builtIn.map(function (d) { return d.id; });
  // v21: languages that became built in after v20 (Tagalog was a pack before; v22: Classical Nahuatl never was one). A PC that has one as a pack: the pack is taken
  // over quietly at start-up (file + record removed - the built-in words are the same list, ABVD 277), and the language
  // joins your saved scope once (a new PC has every built-in language in its first scope anyway).
  const PHASE1_IDS = ['japanese', 'hebrew', 'yoruba', 'igbo', 'hausa'];
  const S_TAKEN = []; // ids taken over at this start-up (for the status line / self test)
  const staticLanguage = MSU.sources.language;

  function rebuild() {
    const packs = Array.from(S.packs.values()).map(function (p) { return p.language; })
      .sort(function (a, b) { return a.name.localeCompare(b.name); });
    S.list = S.builtIn.concat(packs);
    S.stats = null;
  }
  rebuild();

  function get(id) {
    if (!id) return null;
    for (const d of S.list) if (d.id === id) return d;
    return null;
  }

  // ---------------------------------------------------------------- typing rules
  function compiled(d) {
    let c = S.compiled.get(d);
    if (c) return c;
    const t = d.typing || {};
    const letters = t.scriptLetters || {};
    const keys = Object.keys(letters);
    c = {
      fromKana: !!t.fromKana,
      fromHangul: !!t.fromHangul, fromHanzi: !!t.fromHanzi, // v18
      letters: letters,
      hasLetter: keys.length ? new RegExp('[' + keys.join('').replace(/[\]\\^-]/g, '\\$&') + ']') : null,
      strip: t.scriptStrip ? new RegExp(t.scriptStrip, 'g') : null,
      replace: (t.replace || []).map(function (x) { return [new RegExp(x[0], 'g'), x[1]]; }),
      spellingFrom: (d.words && d.words.spellingFrom) || [],
      classes: soundClassTable(d.soundClasses), // v17
    };
    S.compiled.set(d, c);
    return c;
  }
  // v17: a description's own sound classes ({ "ʁ": "R" }) - only the Dolgopolsky letters count; null = none
  const CLASS_LETTERS = 'PTSKMNRWJHV';
  function soundClassTable(t) {
    if (!t || typeof t !== 'object') return null;
    const out = {};
    let n = 0;
    Object.keys(t).forEach(function (k) {
      const v = String(t[k] || '').toUpperCase();
      if (k && v.length === 1 && CLASS_LETTERS.indexOf(v) >= 0) { out[String(k).normalize('NFC')] = v; n++; }
    });
    return n ? out : null;
  }
  function soundClassesOf(lang) { const d = get(lang); return d ? compiled(d).classes : null; }

  // s = already NFC + lower case (words.soundsOf does that)
  function typed(lang, s) {
    const d = get(lang);
    if (!d) return s;
    const c = compiled(d);
    if (c.fromKana && MSU.words && MSU.words.hasKana(s)) s = MSU.words.kanaToRomaji(s);
    // v18: Korean Hangul -> sounds letter by letter (jamo); Chinese characters -> the pinyin of the pack's own word
    if (c.fromHangul && MSU.words && MSU.words.hasHangul(s)) return MSU.words.hangulSounds(s);
    if (c.fromHanzi && MSU.words && MSU.words.hasKanji(s)) { const py = MSU.words.pinyinOfScript(lang, s); if (py) s = py.toLowerCase(); }
    if (c.hasLetter && c.hasLetter.test(s)) {
      if (c.strip) s = s.replace(c.strip, '');
      let out = '';
      for (const ch of s) out += c.letters[ch] !== undefined ? c.letters[ch] : ch;
      return out;
    }
    for (const r of c.replace) s = s.replace(r[0], r[1]);
    return s;
  }
  // a word from the lists whose "IPA" is really the spelling (WOLD Hausa / Swahili): its sounds come from the typing rules
  function spellingSource(lang, source) {
    const d = get(lang);
    if (!d) return false;
    return compiled(d).spellingFrom.some(function (p) { return String(source || '').indexOf(p) === 0; });
  }

  // ---------------------------------------------------------------- families + short lists
  function families(ids) {
    const list = ids ? ids.map(get).filter(Boolean) : S.list;
    const by = new Map();
    list.forEach(function (d) {
      const f = d.family || 'Other';
      if (!by.has(f)) by.set(f, []);
      by.get(f).push(d);
    });
    return Array.from(by.keys()).sort(function (a, b) { return a.localeCompare(b); }).map(function (f) { return { family: f, langs: by.get(f) }; });
  }
  // meanings + words per language (from the word model; kept until the words change)
  function stats() {
    const m = MSU.words && MSU.words.model();
    const key = m ? m.stamp : 0;
    if (S.stats && S.stats.key === key) return S.stats.by;
    const by = {};
    if (m) {
      m.concepts.forEach(function (c) {
        Object.keys(c.byLang).forEach(function (l) { const x = by[l] || (by[l] = { concepts: 0, words: 0 }); x.concepts++; x.words += c.byLang[l].length; });
      });
    }
    S.stats = { key: key, by: by };
    return by;
  }
  function shortLimit() { return (MSU.convert && MSU.convert.SHORT_CONCEPTS) || 100; }
  function isShort(id) { const x = stats()[id]; return !!x && x.concepts > 0 && x.concepts < shortLimit(); }
  function name(id) { const d = get(id) || catalogEntry(id); return d ? d.name : id; } // v18: + the catalog's name (not on this PC yet)
  // one line for the pages that compare languages; '' when none of them is short
  function shortNote(ids) {
    const s = (ids || []).filter(function (id, i, a) { return a.indexOf(id) === i && isShort(id); });
    if (!s.length) return '';
    return 'Short list - the chance check is weak: ' + s.map(function (id) { return name(id) + ' has only ' + stats()[id].concepts + ' meanings'; }).join(', ') +
      ' (ASJP\'s short list of 40-100 words). With so few words it can only say "can\'t tell".';
  }

  // ---------------------------------------------------------------- packs on this PC
  // v18b: temp = a pack used in memory only (the self test's samples): its font goes again with dropTemp(),
  // so a real pack of the same font installed later loads its own (full) pieces
  function loadFont(pack, temp) {
    const f = pack.font;
    const parts = f && Array.isArray(f.parts) ? f.parts.filter(function (x) { return x && x.woff2; }) : null; // v18: a CJK font in pieces
    if (!f || !f.family || (!f.woff2 && !(parts && parts.length)) || S.fonts[f.family] || typeof FontFace === 'undefined') return;
    try {
      const faces = parts && parts.length
        ? parts.map(function (x) { return new FontFace(f.family, 'url(data:font/woff2;base64,' + x.woff2 + ')', x.range ? { unicodeRange: x.range } : {}); })
        : [new FontFace(f.family, 'url(data:font/woff2;base64,' + f.woff2 + ')')];
      S.fonts[f.family] = 'loading';
      const own = { pack: pack.id, temp: !!temp, faces: faces, style: null, gone: false };
      S.fontOwner = S.fontOwner || {};
      S.fontOwner[f.family] = own;
      const tag = pack.language && pack.language.htmlLang;
      if (tag && /^[a-z-]{2,12}$/.test(tag)) {
        // the pages put lang="xx" on words: those in this language use the pack's font (same weight as the app's own rules)
        const css = ['.wd-main', '.cl-script', '.ce input', '.ck-w ', ''].map(function (p) { return p + '[lang=' + tag + ']'; }).join(', ') +
          ' { font-family: "' + f.family.replace(/"/g, '') + '", var(--font-ui); }';
        const st = document.createElement('style');
        st.setAttribute('data-pack-font', pack.id);
        st.textContent = css;
        document.head.appendChild(st);
        own.style = st;
      }
      Promise.all(faces.map(function (face) { return face.load(); })).then(function (list) {
        if (own.gone) return; // dropped while it loaded
        list.forEach(function (ff) { document.fonts.add(ff); });
        S.fonts[f.family] = 'ready'; MSU.emit('langs', { font: f.family });
      }, function (e) { if (!own.gone) S.fonts[f.family] = 'failed'; console.warn('[MSU] font ' + f.family, e); });
    } catch (e) { S.fonts[f.family] = 'failed'; }
  }
  // v18b: take away the fonts that came with in-memory packs (and load a real pack's font again if one uses the same family)
  function dropTempFonts() {
    const owners = S.fontOwner || {};
    Object.keys(owners).forEach(function (family) {
      const own = owners[family];
      if (!own || !own.temp) return;
      own.gone = true;
      try { own.faces.forEach(function (ff) { if (document.fonts && document.fonts.delete) document.fonts.delete(ff); }); } catch (e) { /* nothing to undo */ }
      if (own.style && own.style.parentNode) own.style.parentNode.removeChild(own.style);
      delete owners[family];
      delete S.fonts[family];
    });
    S.packs.forEach(function (p) { if (p && p.font && p.font.family && !S.fonts[p.font.family]) loadFont(p); });
  }
  function register(pack) {
    S.packs.set(pack.id, pack);
    loadFont(pack);
  }
  async function writeRecord() { await MSU.host.writeText(RECORD, JSON.stringify(S.record, null, 1)); }
  function settingsIds() { const o = MSU.settings.get('languages') || {}; return Array.isArray(o.installed) ? o.installed : []; }
  function saveSettingsIds() {
    const o = Object.assign({}, MSU.settings.get('languages') || {});
    o.installed = Object.keys(S.record.packs);
    MSU.settings.set('languages', o);
  }

  // what changed: { added | removed | loaded | aside }. quiet = do not touch the scope (the self test's set-aside)
  function changed(e, quiet) {
    S.stamp++;
    rebuild();
    if (!quiet && MSU.scope) {
      const sc = MSU.scope.get();
      if (e.added && sc.languages.indexOf(e.added) < 0) MSU.scope.set({ languages: sc.languages.concat([e.added]) });
      if (e.removed && sc.languages.indexOf(e.removed) >= 0) MSU.scope.set({ languages: sc.languages.filter(function (l) { return l !== e.removed; }) });
    }
    if (MSU.facts) MSU.facts.fromData();
    // Prolog's auto-made facts follow (language/1, family/2 ...): a fresh session with the same rules. One after the
    // other, so the last session always has the newest facts (a quick install + remove must not leave an old one).
    if (MSU.prolog && MSU.prolog.rulesText && !e.loaded) {
      S.prolog = S.prolog.then(function () { return MSU.prolog.start(MSU.prolog.rulesText); })
        .catch(function (err) { console.warn('[MSU] Prolog after a language change', err); });
    }
    MSU.emit('langs', e);
    MSU.emit('data', { id: 'languages', langs: true });
  }

  // v21: a pack of a language that is built in now (Tagalog) - not an error: its file and record go, quietly
  async function takeOverBuiltIns() {
    const ids = Object.keys(S.record.packs).filter(function (id) { return BUILT_IN_IDS.indexOf(id) >= 0; });
    if (!ids.length) return [];
    for (const id of ids) {
      try { await MSU.host.deleteText('languages/' + id + '.json'); } catch (e) { /* gone already */ }
      delete S.record.packs[id];
      delete S.errors[id];
      S.packs.delete(id);
      if (S_TAKEN.indexOf(id) < 0) S_TAKEN.push(id);
    }
    try { await writeRecord(); } catch (e) { console.warn('[MSU] languages/installed.json', e); }
    saveSettingsIds();
    console.info('[MSU] built in now, the pack was taken over: ' + ids.join(', '));
    return ids;
  }
  // v21: a language that became built in joins your saved scope once (settings languages.builtInSeen remembers it)
  function joinNewBuiltIns() {
    const o = Object.assign({}, MSU.settings.get('languages') || {});
    const seen = Array.isArray(o.builtInSeen) ? o.builtInSeen : PHASE1_IDS;
    const fresh = BUILT_IN_IDS.filter(function (id) { return seen.indexOf(id) < 0; });
    if (!fresh.length && Array.isArray(o.builtInSeen)) return [];
    if (fresh.length && MSU.scope) {
      const sc = MSU.scope.get();
      const add = fresh.filter(function (id) { return sc.languages.indexOf(id) < 0; });
      if (add.length) MSU.scope.set({ languages: sc.languages.concat(add) });
    }
    o.builtInSeen = BUILT_IN_IDS.slice();
    MSU.settings.set('languages', o);
    return fresh;
  }

  // At start-up (main.js): read the packs kept on this PC.
  async function loadInstalled() {
    S.errors = {};
    try {
      const t = await MSU.host.readText(RECORD);
      if (t) { const j = JSON.parse(t); if (j && j.packs) S.record = j; }
    } catch (e) { console.warn('[MSU] languages/installed.json', e); }
    try { await takeOverBuiltIns(); } catch (e) { console.warn('[MSU] taking over a built-in pack', e); }
    try { joinNewBuiltIns(); } catch (e) { console.warn('[MSU] new built-in language into the scope', e); }
    for (const id of Object.keys(S.record.packs)) {
      if (BUILT_IN_IDS.indexOf(id) >= 0) continue; // built in (the take-over above could not finish): never a second copy
      try {
        const text = await MSU.host.readText('languages/' + id + '.json');
        if (text === null || text === undefined) throw new Error('the file is missing');
        const p = JSON.parse(text);
        const problem = MSU.convert.checkPack(p, id);
        if (problem) throw new Error(problem);
        register(p);
      } catch (e) { S.errors[id] = String(e && e.message || e); }
    }
    S.loaded = true;
    if (S.packs.size || Object.keys(S.errors).length) changed({ loaded: true }, true);
    return S.packs.size;
  }

  // text = a pack file. info = { how: 'site' | 'lexibank' | 'file' | 'test', from, sha256 (the expected SHA-256), version }
  async function install(text, info) {
    info = info || {};
    const sha = await MSU.convert.sha256Hex(text);
    if (info.sha256 && sha !== info.sha256) {
      throw new Error('SHA-256 does not match (the download is damaged or the pack changed on the site) - nothing was saved. Try again or use "Update".');
    }
    let p;
    try { p = JSON.parse(text); } catch (e) { throw new Error('not a JSON file'); }
    const problem = MSU.convert.checkPack(p, info.want);
    if (problem) throw new Error(problem);
    if (BUILT_IN_IDS.indexOf(p.id) >= 0) throw new Error(p.language.name + ' is built in - it cannot be replaced by a pack');
    await MSU.host.writeText('languages/' + p.id + '.json', text);
    S.record.packs[p.id] = {
      name: p.language.name, sha256: sha, bytes: text.length, words: p.rows.length, concepts: p.concepts || 0,
      how: info.how || 'file', from: info.from || '', version: info.version || p.sourceVersion || '', installed: new Date().toISOString().slice(0, 10),
    };
    await writeRecord();
    saveSettingsIds();
    const had = S.packs.has(p.id);
    register(p);
    delete S.errors[p.id];
    changed(had ? { updated: p.id } : { added: p.id });
    return S.record.packs[p.id];
  }

  async function remove(id) {
    if (BUILT_IN_IDS.indexOf(id) >= 0) throw new Error('a built-in language cannot be removed');
    try { await MSU.host.deleteText('languages/' + id + '.json'); } catch (e) { /* gone already */ }
    delete S.record.packs[id];
    delete S.errors[id];
    await writeRecord();
    saveSettingsIds();
    const had = S.packs.delete(id);
    if (had) changed({ removed: id });
    return had;
  }

  // ---------------------------------------------------------------- where downloads come from (E, 7 Dec 2026: both, you pick)
  function sourceOpts() {
    const o = Object.assign({ from: 'site', site: '' }, MSU.settings.get('languages') || {});
    if (SOURCE_MODES.indexOf(o.from) < 0) o.from = 'site';
    return o;
  }
  function setSource(partial) {
    const o = Object.assign({}, MSU.settings.get('languages') || {}, partial || {});
    MSU.settings.set('languages', o);
    if (partial && 'site' in partial) S.index = null;
    MSU.emit('langs', { source: true });
  }
  // the packs folder: what you typed in, else (the website) this site's own packs\, else (desktop) the Cook'N-IT GitHub Pages site
  function baseSiteUrl() {
    let u = String(sourceOpts().site || '').trim();
    if (!u) u = !MSU.host.isDesktop && /^https?:$/.test(location.protocol) ? new URL('packs/', location.href).href : DEFAULT_SITE;
    return u.replace(/\/?$/, '/');
  }
  // v20: a site that moved left a packs.json with "movedTo" - the app followed it once and remembers { from, to }
  function siteUrl() {
    const u = baseSiteUrl(), m = sourceOpts().moved;
    return m && m.from === u && typeof m.to === 'string' && /^https:\/\//.test(m.to) ? m.to : u;
  }
  // the address a "movedTo" may lead to: https:// only, a real address, not the same site (throws otherwise)
  function movedTarget(movedTo, from) {
    let to = String(movedTo || '').trim();
    if (!/^https:\/\//i.test(to)) throw new Error(from + 'packs.json says the packs moved, but to an address that is not https:// ("' + to + '") - not followed');
    try { to = new URL(to).href; } catch (e) { throw new Error(from + 'packs.json says the packs moved, but "' + to + '" is not an address'); }
    to = to.replace(/packs\.json$/, '').replace(/\/?$/, '/');
    if (to === String(from).replace(/\/?$/, '/')) throw new Error(from + 'packs.json says the packs moved to the same address - not followed');
    return to;
  }
  async function readIndex(url) {
    const text = await MSU.host.fetchText('packs_index', url + 'packs.json', null);
    let j;
    try { j = JSON.parse(text); } catch (e) { throw new Error(url + 'packs.json is not a pack list'); }
    if (!j || j.format !== 'meestory-packs' || !Array.isArray(j.packs)) throw new Error(url + 'packs.json is not a MeeStory U pack list');
    return j;
  }
  function cat() { return (FILES && FILES.catalog) || { parts: {}, languages: [] }; }
  function catalogEntry(id) { return cat().languages.find(function (l) { return l.id === id; }) || null; }

  // packs.json on the site -> { url, packs: [...], movedFrom } (kept for this session)
  // v20: if it says "movedTo", the new address is asked once (never a second move - no loops) and remembered
  async function siteIndex(force) {
    const url = siteUrl();
    if (!force && S.index && S.index.askedUrl === url) return S.index;
    let j = await readIndex(url), at = url, movedFrom = '';
    if (j.movedTo) {
      const to = movedTarget(j.movedTo, url);
      const j2 = await readIndex(to);
      if (j2.movedTo) throw new Error(to + 'packs.json says the packs moved again - type the newest address into "Packs address"');
      j = j2; at = to; movedFrom = url;
      const o = Object.assign({}, MSU.settings.get('languages') || {});
      o.moved = { from: baseSiteUrl(), to: to, when: new Date().toISOString().slice(0, 10) };
      MSU.settings.set('languages', o);
      MSU.emit('langs', { source: true, moved: to });
    }
    S.index = { url: at, askedUrl: siteUrl(), movedFrom: movedFrom, packs: j.packs, made: j.made || '', app: j.app || '' };
    return S.index;
  }

  async function downloadFromSite(id, ui) {
    ui = ui || {};
    const ph = ui.phase || function () {};
    ph('Asking ' + siteUrl() + ' for its pack list');
    const idx = await siteIndex(true);
    if (idx.movedFrom) ph('The packs moved to ' + idx.url + ' - using (and remembering) the new address');
    const e = idx.packs.find(function (x) { return x.id === id; });
    if (!e) throw new Error('the site has no pack for ' + name(id) + ' (yet)');
    ph('Downloading ' + e.file + (e.bytes ? ' (' + (e.bytes / 1048576).toFixed(1) + ' MB)' : ''));
    const text = await MSU.host.fetchText('pack_' + id, idx.url + e.file, ui.progress);
    ph('Checking SHA-256 and saving');
    return await install(text, { how: 'site', from: idx.url + e.file, sha256: e.sha256, version: e.version || '', want: id });
  }

  // the raw Lexibank CLDF files from GitHub, converted on this PC (bigger downloads, nothing to host)
  async function lexibankFile(repo, file, ui) {
    let last = null;
    for (const ref of ['master', 'main']) {
      const url = 'https://raw.githubusercontent.com/' + repo + '/' + ref + '/cldf/' + file;
      try { return { text: await MSU.host.fetchText('lx_' + repo.replace(/[^a-z0-9]/gi, '_') + '_' + file.replace(/[^a-z0-9]/gi, '_'), url, ui.progress), url: url, ref: ref }; }
      catch (e) { last = e; if (!/404/.test(String(e && e.message))) break; }
    }
    throw last;
  }
  async function downloadFromLexibank(id, ui) {
    ui = ui || {};
    const ph = ui.phase || function () {};
    const c = catalogEntry(id);
    if (!c) throw new Error(name(id) + ' is not in the catalog');
    const parts = [];
    for (const f of c.from || []) {
      const P = cat().parts[f.part];
      if (!P) throw new Error('unknown word list ' + f.part);
      const got = {};
      // v17: borrowings.csv too when the catalog asks for it (WOLD: which language a borrowed word came from)
      for (const file of ['languages.csv', 'parameters.csv', 'forms.csv'].concat(f.borrowings ? ['borrowings.csv'] : [])) {
        ph(P.name + ': downloading ' + file + (file === 'forms.csv' && P.approxMB ? ' (about ' + P.approxMB + ' MB)' : file === 'borrowings.csv' && P.borrowingsMB ? ' (about ' + P.borrowingsMB + ' MB)' : ''));
        got[file] = await lexibankFile(P.repo, file, ui);
      }
      parts.push({ id: f.part, name: P.name, repo: P.repo, version: got['forms.csv'].ref + ' branch (' + new Date().toISOString().slice(0, 10) + ')',
        url: 'https://github.com/' + P.repo, licence: P.licence, licenceUrl: P.licenceUrl, citation: P.citation, primary: !!f.primary,
        languagesCsv: got['languages.csv'].text, parametersCsv: got['parameters.csv'].text, formsCsv: got['forms.csv'].text,
        borrowingsCsv: got['borrowings.csv'] ? got['borrowings.csv'].text : '' });
    }
    ph('Converting on this PC');
    await MSU.nextFrame();
    const p = MSU.convert.pack(c, parts, { by: 'MeeStory U ' + MSU.version.VERSION_TAG + ' (Lexibank files converted on this PC)' });
    parts.length = 0; // let the big CSV texts go
    ph('Saving');
    return await install(JSON.stringify(p), { how: 'lexibank', from: c.from.map(function (f) { return 'https://github.com/' + cat().parts[f.part].repo; }).join(' '), want: id });
  }
  async function download(id, ui) {
    return sourceOpts().from === 'lexibank' ? downloadFromLexibank(id, ui) : downloadFromSite(id, ui);
  }

  // ---------------------------------------------------------------- the self test sets your packs aside (the older
  // checks count the built-in languages only) and puts them back at the end. Nothing on disk changes.
  function setAside() {
    if (S.aside) return;
    S.aside = new Map(S.packs);
    if (!S.aside.size) return; // nothing to set aside: nothing changes
    S.packs.clear();
    changed({ aside: true }, true);
  }
  function putBack() {
    if (!S.aside) return;
    const n = S.aside.size;
    S.aside.forEach(function (p, id) { if (!S.packs.has(id)) S.packs.set(id, p); });
    S.aside = null;
    if (n) changed({ aside: false }, true);
  }

  // ---------------------------------------------------------------- v17: the self test's Romance packs live in memory only
  // (never written to disk; your own packs are set aside by the self test and come back at the end)
  function useTemp(list) {
    setAside();
    S.temp = (S.temp || []).concat(list.map(function (p) { return p.id; }));
    list.forEach(function (p) { S.packs.set(p.id, p); loadFont(p, true); }); // v18b: + the pack's font (it was never loaded here)
    changed({ temp: true }, true);
  }
  function dropTemp() {
    if (!S.temp) return;
    S.temp.forEach(function (id) { S.packs.delete(id); });
    S.temp = null;
    dropTempFonts();
    changed({ temp: false }, true);
  }

  // ---------------------------------------------------------------- v17: lines + daughters (Latin -> Romance)
  // description "branch" = the line below the family (["Italic", "Latin → Romance", "Romance", "Ibero-Romance"]),
  // "parent" = the MeeStory U language it comes from ("latin")
  function branchOf(id) { const d = get(id); return d && Array.isArray(d.branch) ? d.branch.slice() : []; }
  function parentOf(id) { const d = get(id); return d && d.parent && d.parent !== id ? d.parent : ''; }
  function daughters(id) { return S.list.filter(function (d) { return d.parent === id; }).map(function (d) { return d.id; }); }
  // a short name for the line a language belongs to (the second step: "Latin → Romance"; else the first; else '')
  function lineName(id) { const b = branchOf(id); return b[1] || b[0] || ''; }

  MSU.langs = {
    DEFAULT_SITE: DEFAULT_SITE,
    list: function () { return S.list; },
    builtIn: function () { return S.builtIn; },
    get: get,
    name: name,
    isBuiltIn: function (id) { return BUILT_IN_IDS.indexOf(id) >= 0; },
    takenOver: function () { return S_TAKEN.slice(); }, // v21: built-in languages whose old pack was taken over at start-up
    takeOverBuiltIns: takeOverBuiltIns, joinNewBuiltIns: joinNewBuiltIns, // v21 (the self test runs them on a pretend record)
    test: { putRecord: function (id, r) { S.record.packs[id] = r; } }, // v21: the self test's pretend old Tagalog pack
    isInstalled: function (id) { return S.packs.has(id); },
    // ids the scope may keep while they are not loaded (a pack set aside by the self test, or not read yet at start-up)
    knownIds: function () {
      const ids = S.list.map(function (d) { return d.id; });
      if (S.aside) S.aside.forEach(function (p, id) { if (ids.indexOf(id) < 0) ids.push(id); });
      if (!S.loaded) settingsIds().forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
      return ids;
    },
    families: families,
    typed: typed,
    spellingSource: spellingSource,
    rtl: function (id) { const d = get(id); return !!(d && d.rtl); },
    htmlLang: function (id) { const d = get(id); return d && d.htmlLang || ''; },
    isShort: isShort,
    shortNote: shortNote,
    stats: function (id) { return stats()[id] || { concepts: 0, words: 0 }; },
    // the words of the packs, for words.js (rows in the words.json columns)
    packs: function () { return Array.from(S.packs.values()); },
    pack: function (id) { return S.packs.get(id) || null; },
    record: function (id) { return S.record.packs[id] || null; },
    errors: function () { return Object.assign({}, S.errors); },
    prologSettled: function () { return S.prolog; }, // resolves when Prolog has the newest language facts
    stamp: function () { return S.stamp; },
    fontState: function (family) { return S.fonts[family] || ''; },
    catalog: cat,
    catalogEntry: catalogEntry,
    loadInstalled: loadInstalled,
    install: install,
    remove: remove,
    sourceOpts: sourceOpts,
    setSource: setSource,
    siteUrl: siteUrl,
    baseSiteUrl: baseSiteUrl, movedTarget: movedTarget, // v20
    siteIndex: siteIndex,
    download: download,
    downloadFromSite: downloadFromSite,
    downloadFromLexibank: downloadFromLexibank,
    setAside: setAside,
    putBack: putBack,
    useTemp: useTemp, dropTemp: dropTemp, // v17
    soundClassesOf: soundClassesOf, // v17
    branchOf: branchOf, parentOf: parentOf, daughters: daughters, lineName: lineName, // v17
  };

  // every older page reads MSU.sources.LANGUAGES / MSU.sources.language(id): they now follow this list
  Object.defineProperty(MSU.sources, 'LANGUAGES', { get: function () { return S.list; }, configurable: true, enumerable: true });
  MSU.sources.language = function (id) { return get(id) || null; };
  MSU.sources.staticLanguage = staticLanguage; // the built-in six as tools\fetch_sources.js knows them
})();
