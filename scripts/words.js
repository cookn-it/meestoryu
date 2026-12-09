// MeeStory U - words.js: the word lists as one model + sounds, sound classes, romaji / kana and claims (MeeStory U v05).
//   No drawing here (wordsview.js draws the Words page).
//
//   MSU.words.model()            -> { words: [...], concepts: [...], byKey: Map, langs: [...] } (built once per words.json)
//   MSU.words.soundsOf(lang, s)  -> a rough IPA string from what E typed (romaji, kana, Hebrew letters or Latin
//                                   transliteration, Yoruba / Igbo / Hausa spelling)
//   MSU.words.classes(sounds, lang) -> { classes: 'KVKV', key2: 'KK' } Dolgopolsky sound classes; key2 = the first two
//                                   consonant classes (a word that starts with a vowel starts with H) - used by v06
//   MSU.words.romaji(ipa)        -> Hepburn-style romaji from the Japanese IPA in the word lists
//   MSU.words.kana(romaji)       -> hiragana from romaji (made from the sounds, so it is a reading, not the dictionary one)
//   MSU.words.claims             -> list / save / remove E's word claims (MSU.store, kind "claims")
(function () {
  'use strict';
  const MSU = window.MSU;

  // ---------------------------------------------------------------- Dolgopolsky sound classes
  // Dolgopolsky (1964/1986): P labial obstruents, T dental obstruents, S sibilants, K velar + postvelar obstruents and
  // the palato-alveolar affricates (tʃ dʒ), M m, N other nasals, R liquids, W w, J j, H laryngeals (and a word that
  // starts with a vowel), V vowels. Diacritics, tones and length are left out.
  const CLASS = {};
  function put(cls, chars) { for (const c of chars) CLASS[c] = cls; }
  put('P', 'pbfvɸβɓƥ');
  put('T', 'tdθðʈɖɗƭ');
  put('S', 'szʃʒɕʑʂʐ');
  put('K', 'kgɡxɣqɢχʁcɟƙɠʛǀǃǂǁʘ');
  put('M', 'mɱ');
  put('N', 'nɲŋɳɴ');
  put('R', 'rlɾɹɽɭʎɫɬɮʀɺɻ');
  put('W', 'wʋɰʍɥ');
  put('J', 'jʝ');
  put('H', 'hɦʔħʕʜʢ');
  put('V', 'aeiouyɐɑɒæɛɜəɘɵɞɤɔɯɪʏʊɨʉøœɶʌɚɝ');
  // two letters that are one sound
  const MULTI = { 'tʃ': 'K', 'dʒ': 'K', 'tɕ': 'K', 'dʑ': 'K', 'ʈʂ': 'K', 'ɖʐ': 'K', 'ts': 'S', 'dz': 'S', 'kp': 'K', 'gb': 'K', 'ɡb': 'K' };
  const STRIP = /[ʰʲʷˀˤⁿːˑˈˌʼ'’`\-.,;:!?0-9˥˦˧˨˩()[\]/\\|_*"$~+=]/g;

  // v17: a language may give some sounds another class (its description's "soundClasses", e.g. French and Portuguese
  // ʁ = R: their r-sound, not a K). extra = that table (or null); MSU.langs.soundClassesOf(lang) gives it.
  function extraOf(lang) { return lang && MSU.langs && MSU.langs.soundClassesOf ? MSU.langs.soundClassesOf(lang) : null; }

  // sounds -> tokens (one per sound; ' ' between words)
  function tokens(sounds, extra) {
    let s = String(sounds || '').replace(/ç/g, 'h').replace(/Ç/g, 'h'); // ç would lose its cedilla below (Japanese hi)
    s = s.normalize('NFD').toLowerCase().replace(/[̀-ͯ]/g, '').replace(STRIP, '');
    const out = [];
    let i = 0;
    while (i < s.length) {
      const two = s.substr(i, 2);
      if (MULTI[two]) { out.push(two); i += 2; continue; }
      const c = s.charAt(i++);
      if (/\s/.test(c)) { if (out.length && out[out.length - 1] !== ' ') out.push(' '); continue; }
      if (CLASS[c] || (extra && extra[c])) out.push(c);
    }
    return out;
  }
  function classOf(tok, extra) { return (extra && extra[tok]) || MULTI[tok] || CLASS[tok] || ''; }

  // { classes, key2 } - geminates count once, a run of vowels is one V. lang (v17, optional) = its own sound classes
  function classes(sounds, lang) {
    const extra = extraOf(lang);
    const toks = tokens(sounds, extra);
    let out = '', prev = '';
    for (const t of toks) {
      if (t === ' ') { prev = ''; continue; }
      if (t === prev) continue;
      prev = t;
      const c = classOf(t, extra);
      if (c === 'V' && out.charAt(out.length - 1) === 'V') continue;
      out += c;
    }
    const cons = [];
    if (out.charAt(0) === 'V') cons.push('H');
    for (const c of out) if (c !== 'V') cons.push(c);
    return { classes: out, key2: cons.slice(0, 2).join('') };
  }

  // ---------------------------------------------------------------- kana <-> romaji
  const KROWS = {
    '': 'あいうえお', k: 'かきくけこ', g: 'がぎぐげご', s: 'さしすせそ', z: 'ざじずぜぞ', t: 'たちつてと', d: 'だぢづでど',
    n: 'なにぬねの', h: 'はひふへほ', b: 'ばびぶべぼ', p: 'ぱぴぷぺぽ', m: 'まみむめも', r: 'らりるれろ',
  };
  const VOW = 'aiueo';
  const R2K = {}; // romaji syllable -> hiragana
  Object.keys(KROWS).forEach(function (c) { for (let i = 0; i < 5; i++) R2K[c + VOW[i]] = KROWS[c][i]; });
  Object.assign(R2K, {
    ya: 'や', yu: 'ゆ', yo: 'よ', yi: 'い', ye: 'いぇ', wa: 'わ', wi: 'うぃ', wu: 'う', we: 'うぇ', wo: 'を',
    shi: 'し', chi: 'ち', tsu: 'つ', fu: 'ふ', ji: 'じ', si: 'し', ti: 'てぃ', tu: 'とぅ', di: 'でぃ', du: 'どぅ', hu: 'ふ', zi: 'じ',
    fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ', tsa: 'つぁ', tsi: 'つぃ', tse: 'つぇ', tso: 'つぉ',
    she: 'しぇ', che: 'ちぇ', je: 'じぇ',
  });
  const SMALL = { a: 'ゃ', u: 'ゅ', o: 'ょ' };
  [['ky', 'き'], ['gy', 'ぎ'], ['ny', 'に'], ['hy', 'ひ'], ['by', 'び'], ['py', 'ぴ'], ['my', 'み'], ['ry', 'り'], ['sh', 'し'], ['ch', 'ち'], ['j', 'じ']]
    .forEach(function (p) { Object.keys(SMALL).forEach(function (v) { R2K[p[0] + v] = p[1] + SMALL[v]; }); });
  const ONSETS = ['tsy', 'ch', 'sh', 'ts', 'ky', 'gy', 'ny', 'hy', 'by', 'py', 'my', 'ry', 'k', 'g', 's', 'z', 't', 'd', 'n', 'h', 'b', 'p', 'm', 'y', 'r', 'w', 'f', 'j'];
  const MACRON = { 'ā': ['a', 'あ'], 'ī': ['i', 'い'], 'ū': ['u', 'う'], 'ē': ['e', 'い'], 'ō': ['o', 'う'] };

  function kana(romaji) {
    const s = String(romaji || '').toLowerCase();
    let out = '', i = 0;
    while (i < s.length) {
      const c = s.charAt(i);
      if (c === ' ') { out += ' '; i++; continue; }
      if (c === "'") { i++; continue; }
      if (MACRON[c]) { out += R2K[MACRON[c][0]] + MACRON[c][1]; i++; continue; }
      if (VOW.indexOf(c) >= 0) { out += R2K[c]; i++; continue; }
      const nx = s.charAt(i + 1);
      if (c === 'n' && (nx === '' || nx === "'" || nx === ' ' || (VOW.indexOf(nx) < 0 && !MACRON[nx] && nx !== 'y'))) { out += 'ん'; i++; continue; }
      if (c === nx && c !== 'n' && /[a-z]/.test(c)) { out += 'っ'; i++; continue; }
      if (c === 't' && nx === 'c') { out += 'っ'; i++; continue; } // tchi -> っち
      let done = false;
      for (const o of ONSETS) {
        if (s.substr(i, o.length) !== o) continue;
        const v = s.charAt(i + o.length);
        const base = MACRON[v] ? MACRON[v][0] : v;
        const k = R2K[o + base];
        if (k) { out += k + (MACRON[v] ? MACRON[v][1] : ''); i += o.length + 1; done = true; break; }
      }
      if (!done) i++; // not a Japanese syllable: skipped
    }
    return out;
  }

  // kana (hiragana or katakana) -> romaji
  const K2R = {};
  Object.keys(R2K).forEach(function (r) { const k = R2K[r]; if (!K2R[k]) K2R[k] = r; });
  // Hepburn spellings where two romaji give the same kana
  Object.assign(K2R, { 'し': 'shi', 'ち': 'chi', 'つ': 'tsu', 'ふ': 'fu', 'じ': 'ji', 'い': 'i', 'う': 'u', 'を': 'o', 'ん': 'n', 'ぢ': 'ji', 'づ': 'zu',
    'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o' });
  function toHira(s) { return String(s).replace(/[ァ-ヶ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x60); }); }
  function hasKana(s) { return /[ぁ-ゖァ-ヺー]/.test(s || ''); }
  function kanaToRomaji(text) {
    const s = toHira(text);
    let out = '', i = 0, gem = false;
    while (i < s.length) {
      const two = s.substr(i, 2), one = s.charAt(i);
      let r = null;
      if (K2R[two] && two.length === 2) { r = K2R[two]; i += 2; }
      else if (one === 'っ') { gem = true; i++; continue; }
      else if (one === 'ー') { const v = out.match(/[aiueo]$/); if (v) out += v[0]; i++; continue; }
      else if (K2R[one]) { r = K2R[one]; i++; }
      else { if (/\s/.test(one)) out += ' '; i++; continue; }
      if (gem) { out += r.charAt(0) === 'c' ? 't' : r.charAt(0); gem = false; }
      out += r;
    }
    return out;
  }

  // Japanese IPA (word lists) -> romaji
  const RV = { 'ɯ': 'u', 'ɨ': 'u', 'ɐ': 'a', 'ɑ': 'a', 'ə': 'a', 'ɛ': 'e', 'ɔ': 'o', 'ɸ': 'f', 'ɾ': 'r', 'ɹ': 'r', 'ɴ': 'n', 'ŋ': 'n', 'ɰ': 'w', 'ɡ': 'g', 'β': 'b', 'ʔ': '' };
  const LONG = { a: 'ā', i: 'ī', u: 'ū', e: 'ē', o: 'ō' };
  function romaji(ipa) {
    let s = String(ipa || '').replace(/ç/g, 'h').normalize('NFD').toLowerCase().replace(/[̀-ͯ]/g, '');
    s = s.replace(/j/g, 'y')                       // the IPA glide first (j -> y), before romaji j is made
      .replace(/tɕ|tʃ/g, 'ch').replace(/dʑ|dʒ|ʑ|ʒ/g, 'j').replace(/ɕ|ʃ/g, 'sh').replace(/ɲ/g, 'ny');
    s = s.replace(/[ɯɨɐɑəɛɔɸɾɹɴŋɰɡβʔ]/g, function (c) { return RV[c]; });
    s = s.replace(/ʲ(?=[ie])/g, '').replace(/ʲ/g, 'y').replace(/ny(?=[ie])/g, 'n');
    s = s.replace(/([aeiou])ː/g, function (_, v) { return LONG[v]; }).replace(/([^aeiouāīūēō\s])ː/g, '$1$1');
    return s.replace(/[^a-zāīūēō' ]/g, '').replace(/\s+/g, ' ').trim();
  }

  // ---------------------------------------------------------------- v18: Korean Hangul (Revised Romanization + sounds)
  // A Hangul syllable = initial + vowel + final (jamo). RR here is the plain letter-by-letter form (a final before a silent ㅇ
  // moves over: 사람이 = sarami); the sound changes between syllables (nasal assimilation ...) are left out.
  const H_INI_R = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
  const H_INI_I = ['k', 'k͈', 'n', 't', 't͈', 'ɾ', 'm', 'p', 'p͈', 's', 's͈', '', 'tɕ', 'tɕ͈', 'tɕʰ', 'kʰ', 'tʰ', 'pʰ', 'h'];
  const H_VOW_R = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
  const H_VOW_I = ['a', 'ɛ', 'ja', 'jɛ', 'ʌ', 'e', 'jʌ', 'je', 'o', 'wa', 'wɛ', 'ø', 'jo', 'u', 'wʌ', 'we', 'wi', 'ju', 'ɯ', 'ɯi', 'i'];
  const H_FIN_R = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
  const H_FIN_LINK = { 1: 'g', 2: 'kk', 7: 'd', 8: 'r', 17: 'b', 19: 's', 20: 'ss', 22: 'j', 23: 'ch', 24: 'k', 25: 't', 26: 'p', 27: '' };
  const H_FIN_I = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ŋ', 't', 't', 'k', 't', 'p', 't'];
  function hasHangul(s) { return /[가-힣]/.test(s || ''); }
  function hangulParts(text) {
    const out = [];
    for (const ch of String(text || '')) {
      const c = ch.codePointAt(0) - 0xAC00;
      if (c >= 0 && c < 11172) out.push({ l: Math.floor(c / 588), v: Math.floor((c % 588) / 28), t: c % 28 });
      else out.push({ other: ch });
    }
    return out;
  }
  function hangulRoman(text) {
    const p = hangulParts(text);
    let out = '';
    p.forEach(function (x, i) {
      if (x.other !== undefined) { out += /\s/.test(x.other) ? ' ' : x.other; return; }
      out += H_INI_R[x.l] + H_VOW_R[x.v];
      if (!x.t) return;
      const nx = p[i + 1];
      if (nx && nx.other === undefined && nx.l === 11 && H_FIN_LINK[x.t] !== undefined) out += H_FIN_LINK[x.t];
      else out += H_FIN_R[x.t];
    });
    return out.replace(/\s+/g, ' ').trim();
  }
  function hangulSounds(text) {
    let out = '';
    hangulParts(text).forEach(function (x) {
      if (x.other !== undefined) { if (/\s/.test(x.other)) out += ' '; return; }
      out += H_INI_I[x.l] + H_VOW_I[x.v] + H_FIN_I[x.t];
    });
    return out.replace(/\s+/g, ' ').trim();
  }
  // v18: Mandarin - the pinyin of a typed character string = the pack's own word with that script (or '')
  function pinyinOfScript(lang, text) {
    if (building) return ''; // (while the word model is being built)
    const ws = listWords(lang, text);
    for (const w of ws) if (w.roman) return w.roman;
    return '';
  }

  // ---------------------------------------------------------------- what E typed -> sounds
  function hasHebrew(s) { return /[א-ת]/.test(s || ''); }
  function hasKanji(s) { return /[㐀-鿿豈-﫿]/.test(s || ''); }
  function nfc(s) { return String(s === undefined || s === null ? '' : s).normalize('NFC').trim(); }

  // v16: how what you type becomes sounds lives in each language's description (web\data\languages\<id>.json,
  // "typing": kana -> romaji, script letters -> sounds, then the replace rules) - MSU.langs.typed. The five Phase 1
  // languages have the same rules as before (Japanese romaji / kana, Hebrew letters or Latin, Yoruba / Igbo / Hausa spelling).
  // sounds from what E typed. text = the transcription (or the script form when there is no transcription).
  function soundsOf(lang, text) {
    const s = nfc(text).toLowerCase();
    if (!s) return '';
    return MSU.langs ? MSU.langs.typed(lang, s) : s;
  }
  // right-to-left scripts (Hebrew, Arabic ...)
  function hasRtl(s) { return /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(s || ''); }
  function isRomaji(lang) { const d = MSU.langs && MSU.langs.get(lang); return !!(d && d.transcription === 'romaji'); }
  // v18: "romanize": "pinyin" (Mandarin) | "rr" (Korean) | '' (none)
  function romanizeOf(lang) { const d = MSU.langs && MSU.langs.get(lang); return d && (d.romanize === 'pinyin' || d.romanize === 'rr') ? d.romanize : ''; }

  // ---------------------------------------------------------------- the word model (words.json)
  let M = null, mSet = null, mLangs = 0, builds = 0;
  const COLS = ['lang', 'glottocode', 'concepticon', 'concept', 'gloss', 'form', 'ipa', 'asjp', 'script', 'borrowed', 'source', 'doculect', 'primary', 'borrowed_from', 'roman'];

  function wordSounds(w) {
    // WOLD gives Hausa (and Swahili) spelling, not IPA: the description's word.spellingFrom says so (v16)
    if (MSU.langs && MSU.langs.spellingSource(w.lang, w.source)) return soundsOf(w.lang, w.form);
    return w.ipa || soundsOf(w.lang, w.form);
  }
  function conceptKey(id, gloss) { return id ? 'c' + id : 'g:' + String(gloss || '').toLowerCase().trim(); }

  let building = false;
  function build() {
    if (building) return M;
    building = true;
    try { return buildNow(); } finally { building = false; }
  }
  function buildNow() {
    const set = MSU.data && MSU.data.get('words');
    if (!set) return null;
    const lstamp = MSU.langs ? MSU.langs.stamp() : 0;
    if (M && mSet === set && mLangs === lstamp) return M;
    const t0 = performance.now();
    const langs = MSU.sources.LANGUAGES.map(function (l) { return l.id; });
    const words = [], byKey = new Map(), concepts = [], byForm = new Map();
    // v16: words.json (the built-in languages - six since v21) + the words of every language pack on this PC (same columns)
    const tables = [set].concat(MSU.langs ? MSU.langs.packs() : []);
    let k = 0;
    tables.forEach(function (tb) {
    const ci = {};
    COLS.forEach(function (c) { ci[c] = tb.columns.indexOf(c); });
    tb.rows.forEach(function (r) {
      const g = function (c) { const j = ci[c]; return j < 0 ? '' : (r[j] === null || r[j] === undefined ? '' : r[j]); };
      const w = {
        i: k++, lang: g('lang'), concepticon: String(g('concepticon')), concept: g('concept'), gloss: g('gloss'),
        form: nfc(g('form')), ipa: nfc(g('ipa')), asjp: g('asjp'), script: nfc(g('script')), borrowed: g('borrowed'),
        source: g('source'), primary: !!g('primary'),
        borrowedFrom: String(g('borrowed_from') || ''), // v17: WOLD - the language it was taken from ("French: colline")
      };
      w.isAsjp = /^asjp/.test(w.source);
      w.sounds = wordSounds(w);
      const c = classes(w.sounds, w.lang);
      w.classes = c.classes; w.key2 = c.key2;
      const ro = isRomaji(w.lang); // v16: "transcription": "romaji" in the description (Japanese)
      if (ro) { w.romaji = romaji(w.ipa || w.form); w.kana = kana(w.romaji); }
      // v18: a roman form - Mandarin pinyin (the pack's roman column), Korean Revised Romanization (made from the Hangul)
      const rz = romanizeOf(w.lang);
      w.roman = nfc(g('roman'));
      if (!w.roman && rz === 'rr' && hasHangul(w.script || w.form)) w.roman = hangulRoman(w.script || w.form);
      // what the cell shows big: the script, else the best spelling we have
      w.main = w.script || (ro ? w.romaji : rz && w.roman ? w.roman : w.isAsjp ? w.ipa : w.form);
      w.trans = ro ? w.romaji + (w.kana ? ' · ' + w.kana : '') : w.roman && w.roman !== w.main ? w.roman : (w.ipa && w.ipa !== w.main ? '/' + w.ipa + '/' : '');
      w.hay = [w.form, w.ipa, w.script, w.romaji || '', w.kana || '', w.roman, w.gloss, w.asjp, w.concept, w.borrowedFrom].join(' ').toLowerCase();
      words.push(w);
      // v17: find a list word from what a claim says (its spelling or script form) - the claim label suggestion uses it
      [w.form, w.script].forEach(function (f) {
        const fk = w.lang + '|' + String(f || '').toLowerCase();
        if (!f) return;
        const a = byForm.get(fk);
        if (!a) byForm.set(fk, [w]); else if (a.indexOf(w) < 0) a.push(w);
      });
      const key = conceptKey(w.concepticon, w.concept || w.gloss);
      w.ckey = key; // v06: the word's concept (scan + chance check)
      let cc = byKey.get(key);
      if (!cc) {
        cc = { key: key, id: w.concepticon, name: String(w.concept || w.gloss).toLowerCase(), byLang: {}, nLangs: 0, n: 0, hay: '' };
        byKey.set(key, cc);
        concepts.push(cc);
      }
      (cc.byLang[w.lang] = cc.byLang[w.lang] || []).push(w);
      cc.n++;
    });
    });
    concepts.forEach(function (cc) {
      cc.nLangs = Object.keys(cc.byLang).length;
      Object.keys(cc.byLang).forEach(function (l) {
        cc.byLang[l].sort(function (a, b) { return (b.primary - a.primary) || (a.i - b.i); });
      });
      cc.hay = Object.keys(cc.byLang).map(function (l) { return cc.byLang[l].map(function (w) { return w.hay; }).join(' '); }).join(' ');
    });
    M = { words: words, concepts: concepts, byKey: byKey, byForm: byForm, langs: langs, ms: performance.now() - t0, stamp: ++builds };
    mSet = set; mLangs = lstamp;
    return M;
  }

  // ---------------------------------------------------------------- claims (E's word matches)
  const LABELS = [
    { id: 'inherited', name: 'Inherited', what: 'from a shared parent language' },
    { id: 'borrowed', name: 'Borrowed', what: 'one language took it from the other (or both from a third)' },
    { id: 'chance', name: 'Chance', what: 'looks alike by accident' },
    { id: 'unknown', name: 'Unknown', what: 'not decided yet' },
  ];
  function cleanWord(w) {
    w = w || {};
    return { lang: MSU.sources.language(w.lang) ? w.lang : '', script: nfc(w.script), translit: nfc(w.translit), meaning: nfc(w.meaning), concept: nfc(w.concept) };
  }
  // A claim as it is saved. Throws a plain message when something needed is missing.
  function cleanClaim(c) {
    c = c || {};
    const out = {
      a: cleanWord(c.a), b: cleanWord(c.b),
      source: { book: nfc(c.source && c.source.book), page: nfc(c.source && c.source.page), link: nfc(c.source && c.source.link) },
      label: LABELS.some(function (l) { return l.id === c.label; }) ? c.label : 'unknown',
      confidence: MSU.clamp(Math.round(Number(c.confidence) || 3), 1, 5),
      note: nfc(c.note),
    };
    if (c.id) out.id = String(c.id);
    if (c.created) out.created = c.created;
    ['a', 'b'].forEach(function (k) {
      const w = out[k];
      if (!w.lang) throw new Error('word ' + k.toUpperCase() + ': pick its language');
      if (!w.script && !w.translit) throw new Error('word ' + k.toUpperCase() + ': type the word (script form or transcription)');
    });
    return out;
  }
  function wordClasses(w) { w = w || {}; return classes(soundsOf(w.lang, w.translit || w.script), w.lang); }
  // v17: the list words a claim's word stands for (same language, same spelling or script form) - [] when none
  function listWords(lang, text) {
    const m = build();
    if (!m || !lang || !text) return [];
    return m.byForm.get(lang + '|' + nfc(text).toLowerCase()) || [];
  }
  // WOLD's "clearly / probably borrowed" (1. and 2.; 3. perhaps and lower = not counted)
  function isBorrowed(w) { return !!w && /^\s*[12]\./.test(String(w.borrowed || '')); }

  let claimSpace = 'main';
  const claims = {
    LABELS: LABELS,
    space: function () { return MSU.store.space(claimSpace); },
    useSpace: function (name) { claimSpace = name || 'main'; }, // the self test uses its own space
    list: async function () { return await claims.space().list('claims'); },
    get: async function (id) { return await claims.space().get('claims', id); },
    save: async function (c) { return await claims.space().put('claims', cleanClaim(c)); },
    remove: async function (id) { return await claims.space().remove('claims', id); },
    clean: cleanClaim,
    // filter: { a, b (language pair, any order), concept, search, label, minConf, source }
    matches: function (c, f) {
      f = f || {};
      const la = c.a && c.a.lang, lb = c.b && c.b.lang;
      if (f.a && f.b && !((la === f.a && lb === f.b) || (la === f.b && lb === f.a))) return false;
      if (f.a && !f.b && la !== f.a && lb !== f.a) return false;
      if (f.b && !f.a && la !== f.b && lb !== f.b) return false;
      if (f.label && c.label !== f.label) return false;
      if (f.minConf && (c.confidence || 0) < f.minConf) return false;
      const low = function (s) { return String(s || '').normalize('NFC').toLowerCase(); };
      if (f.concept) {
        const q = low(f.concept);
        if ([c.a && c.a.meaning, c.b && c.b.meaning, c.a && c.a.concept, c.b && c.b.concept].join(' ').toLowerCase().indexOf(q) < 0) return false;
      }
      if (f.source) {
        const q = low(f.source);
        if (low([c.source && c.source.book, c.source && c.source.page, c.source && c.source.link].join(' ')).indexOf(q) < 0) return false;
      }
      if (f.search) {
        const q = low(f.search);
        const hay = low([c.a.script, c.a.translit, c.a.meaning, c.b.script, c.b.translit, c.b.meaning, c.note,
          c.source && c.source.book].join(' '));
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    },
  };

  MSU.words = {
    LANG_SOUNDS: MSU.sources.LANGUAGES.map(function (l) { return l.id; }), // (v16: the languages with typing rules = all of them)
    model: build,
    reset: function () { M = null; mSet = null; mLangs = 0; }, // the benchmark builds the model again
    tokens: tokens,
    classOf: classOf, // v06: Dolgopolsky class of one token ('K', 'V' ...); v17: (tok, extra) = a language's own classes
    classes: classes, // (sounds, lang) - v17: lang = that language's own sound classes (optional)
    extraOf: extraOf, // v17
    listWords: listWords, isBorrowed: isBorrowed, // v17
    soundsOf: soundsOf,
    classify: function (lang, text) { return classes(soundsOf(lang, text), lang); },
    wordClasses: wordClasses,
    romaji: romaji,
    kana: kana,
    hasHangul: hasHangul, hangulRoman: hangulRoman, hangulSounds: hangulSounds, pinyinOfScript: pinyinOfScript, romanizeOf: romanizeOf, // v18
    kanaToRomaji: kanaToRomaji,
    hasHebrew: hasHebrew, hasKana: hasKana, hasKanji: hasKanji, hasRtl: hasRtl, isRomaji: isRomaji,
    conceptKey: conceptKey,
    claims: claims,
    // right-to-left for Hebrew (v16: and Arabic) script
    dirOf: function (text) { return hasRtl(text) ? 'rtl' : 'ltr'; },
  };
})();
