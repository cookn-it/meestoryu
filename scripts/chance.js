// MeeStory U - chance.js: the chance check, the word scan, the correspondence finder and label suggestions
// (MeeStory U v06). No drawing here (wordsview.js draws the Check, Scan and Sound rules tabs).
//
//   MSU.chance.checkPair(a, b, {runs, seed})   -> same-meaning word pairs whose first two consonant classes match,
//                                                 against the same lists with the meanings shuffled 1,000 times
//   MSU.chance.checkKeys(ka, kb, {runs, seed}) -> the check itself on two lists of keys (same length, row i = one meaning)
//   MSU.chance.checkClaims(claims, opts)        -> the same check for E's own claims
//   MSU.chance.controlSelf(lang, opts)          -> method check: a list against itself shuffled (should be near chance)
//   MSU.chance.controlSemitic(opts)             -> method check: Hebrew - Arabic (known related) built-in list
//   MSU.chance.controlRomance(opts)             -> v17 method check: Latin against each Romance language (the packs)
//   MSU.chance.controlJaponic(opts)             -> v18 method check: Japanese against each Ryukyuan language (sisters)
//   MSU.chance.scan({a, b, same, any, pct, on}) -> word pairs whose Levenshtein distance is at most pct % of the
//                                                 longer word (async, in slices so the window stays responsive)
//   MSU.chance.correspond(a, b, rules)          -> which consonant pairs repeat across many same-meaning pairs
//   MSU.chance.suggest(claim, ctx)              -> a label suggestion + the reason (E keeps the final say)
//   MSU.chance.rulesFor(a, b)                   -> the sound rules (Prolog corresponds/4) for a language pair
//   Sounds are written with plain names in rules.pl: k g t d s z sh zh ch j ts p b f v m n ny ng r l w y h kh gh ...
(function () {
  'use strict';
  const MSU = window.MSU;

  // ---------------------------------------------------------------- sounds: fold near-identical ones, plain names
  // Sounds that are the same for comparing words (Japanese ɕ = sh, ɯ = u, ɾ = r ...). The class never changes.
  const FOLD = {
    'ɕ': 'ʃ', 'ʂ': 'ʃ', 'ʑ': 'ʒ', 'ʐ': 'ʒ', 'tɕ': 'tʃ', 'dʑ': 'dʒ', 'ʈʂ': 'tʃ', 'ɖʐ': 'dʒ', 'ɡb': 'gb',
    'ɯ': 'u', 'ʊ': 'u', 'ʉ': 'u', 'y': 'u', 'ʏ': 'u', 'ɨ': 'i', 'ɪ': 'i', 'ɐ': 'a', 'ɑ': 'a', 'æ': 'a', 'ʌ': 'a', 'ɒ': 'o', 'ɔ': 'o',
    'ə': 'e', 'ɛ': 'e', 'ɜ': 'e', 'ɘ': 'e', 'ø': 'e', 'œ': 'e', 'ɵ': 'o', 'ɤ': 'o',
    'ɾ': 'r', 'ɹ': 'r', 'ɽ': 'r', 'ʀ': 'r', 'ɺ': 'r', 'ɻ': 'r', 'ɭ': 'l', 'ɫ': 'l',
    'ɡ': 'g', 'ɸ': 'f', 'β': 'v', 'ʋ': 'w', 'ɦ': 'h', 'χ': 'x', 'ʈ': 't', 'ɖ': 'd', 'ɱ': 'm', 'ɳ': 'n', 'ɴ': 'n', 'ʝ': 'j', 'ɰ': 'w', 'ɥ': 'w',
  };
  // plain names (used in rules.pl and on screen)
  const NAMES = {
    'ʃ': 'sh', 'ʒ': 'zh', 'tʃ': 'ch', 'dʒ': 'j', 'j': 'y', 'x': 'kh', 'ɣ': 'gh', 'ɲ': 'ny', 'ŋ': 'ng', 'ʔ': 'glottal', 'ʕ': 'ayin', 'ħ': 'hh',
    'θ': 'th', 'ð': 'dh', 'ɓ': 'bb', 'ɗ': 'dd', 'ƙ': 'kk', 'ɠ': 'gg', 'ɟ': 'gy', 'ɢ': 'gq', 'ʁ': 'rh', 'ɬ': 'lh', 'ɮ': 'lzh', 'ʎ': 'ly',
    'ʜ': 'hh', 'ʢ': 'ayin', 'ƭ': 'tt', 'ƥ': 'pp', 'ʛ': 'gg',
  };
  function fold(t) { return FOLD[t] || t; }
  function nameOf(t) { t = fold(t); return NAMES[t] || t; }

  // one word -> { snd: [folded sounds], cons: [consonant names] } (a doubled sound counts once, like the sound classes)
  function seqOfSounds(sounds, lang) {
    const W = MSU.words;
    const extra = W.extraOf ? W.extraOf(lang) : null; // v17: the language's own sound classes (French ʁ = R)
    const snd = [], cons = [];
    let prev = '';
    W.tokens(sounds, extra).forEach(function (t) {
      if (t === ' ') { prev = ''; return; }
      const c = W.classOf(t, extra);
      if (!c) return;
      const f = fold(t);
      if (f === prev) return;
      prev = f;
      snd.push(f);
      if (c !== 'V') cons.push(nameOf(t));
    });
    return { snd: snd, cons: cons };
  }
  function seqOf(w) {
    if (!w._seq || w._seqOf !== w.sounds) { w._seq = seqOfSounds(w.sounds, w.lang); w._seqOf = w.sounds; }
    return w._seq;
  }
  // a claim's word -> a word-like object
  function claimWord(cw) {
    cw = cw || {};
    const sounds = MSU.words.soundsOf(cw.lang, cw.translit || cw.script);
    const cl = MSU.words.classes(sounds, cw.lang);
    return { lang: cw.lang, sounds: sounds, classes: cl.classes, key2: cl.key2 };
  }

  // ---------------------------------------------------------------- Levenshtein (edit distance)
  const SYM = new Map();
  function symId(s) { let v = SYM.get(s); if (v === undefined) { v = SYM.size + 1; SYM.set(s, v); } return v; }
  let bufA = new Int32Array(64), bufB = new Int32Array(64);
  // distance between two int arrays; above max -> max + 1 (stops early)
  function lev(a, b, max) {
    const n = a.length, m = b.length;
    if (max === undefined) max = Math.max(n, m);
    if (Math.abs(n - m) > max) return max + 1;
    if (!n) return m;
    if (!m) return n;
    if (bufA.length <= m) { bufA = new Int32Array(m + 16); bufB = new Int32Array(m + 16); }
    let prev = bufA, cur = bufB;
    for (let j = 0; j <= m; j++) prev[j] = j;
    for (let i = 1; i <= n; i++) {
      cur[0] = i;
      let rowMin = i;
      const ai = a[i - 1];
      for (let j = 1; j <= m; j++) {
        const sub = prev[j - 1] + (ai === b[j - 1] ? 0 : 1);
        const del = prev[j] + 1, ins = cur[j - 1] + 1;
        const v = sub < del ? (sub < ins ? sub : ins) : (del < ins ? del : ins);
        cur[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > max) return max + 1;
      const t = prev; prev = cur; cur = t;
    }
    return prev[m];
  }
  // plain text version (the self test checks kitten / sitting = 3)
  function levText(a, b) {
    const A = Array.from(String(a)).map(symId), B = Array.from(String(b)).map(symId);
    return lev(Int32Array.from(A), Int32Array.from(B));
  }
  function codesOf(w, on) {
    const k = on === 'classes' ? '_cc' : '_sc';
    if (!w[k] || w[k + 'Of'] !== w.sounds) {
      const list = on === 'classes' ? Array.from(w.classes || '') : seqOf(w).snd;
      w[k] = Int32Array.from(list.map(function (s) { return symId((on === 'classes' ? 'C:' : '') + s); }));
      w[k + 'Of'] = w.sounds;
    }
    return w[k];
  }
  function maxEdits(la, lb, pct) { return Math.floor(pct / 100 * Math.max(la, lb) + 1e-9); }

  // ---------------------------------------------------------------- the chance check
  function shuffle(arr, rnd) {
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return arr;
  }
  // ka / kb: keys (strings) - row i of both lists = one meaning. '' = no key (never matches).
  function checkKeys(ka, kb, o) {
    o = Object.assign({ runs: 1000, seed: 1 }, o || {});
    const t0 = performance.now();
    const n = Math.min(ka.length, kb.length);
    const dict = new Map();
    const id = function (k) { if (!k) return -1; let v = dict.get(k); if (v === undefined) { v = dict.size; dict.set(k, v); } return v; };
    const A = new Int32Array(n), B = new Int32Array(n);
    for (let i = 0; i < n; i++) { A[i] = id(ka[i]); B[i] = id(kb[i]); }
    let observed = 0;
    for (let i = 0; i < n; i++) if (A[i] >= 0 && A[i] === B[i]) observed++;
    const rnd = MSU.rng(o.seed);
    const perm = Int32Array.from(B);
    const hist = new Int32Array(n + 1);
    let sum = 0, sum2 = 0, asGood = 0;
    for (let r = 0; r < o.runs; r++) {
      shuffle(perm, rnd);
      let c = 0;
      for (let i = 0; i < n; i++) if (A[i] >= 0 && A[i] === perm[i]) c++;
      hist[c]++; sum += c; sum2 += c * c;
      if (c >= observed) asGood++;
    }
    const mean = o.runs ? sum / o.runs : 0;
    const sd = o.runs ? Math.sqrt(Math.max(0, sum2 / o.runs - mean * mean)) : 0;
    let maxC = 0;
    for (let c = 0; c <= n; c++) if (hist[c]) maxC = c;
    return {
      n: n, observed: observed, mean: mean, sd: sd, z: sd > 0 ? (observed - mean) / sd : 0,
      p: o.runs ? asGood / o.runs : 1, asGood: asGood, runs: o.runs, seed: o.seed,
      hist: Array.from(hist.slice(0, Math.max(maxC, observed) + 1)), ms: performance.now() - t0,
    };
  }
  function verdict(r) {
    if (!r || !r.n) return { level: 'none', text: 'Nothing to compare.' };
    if (r.p < 0.01) return { level: 'high', text: 'Well above chance. That is a reason to look closer - not proof: loans, sound-imitating words and baby-talk words (mama, papa) also match.' };
    if (r.p < 0.05) return { level: 'some', text: 'A little above chance. Weak evidence - look at which words match before reading anything into it.' };
    return { level: 'chance', text: 'About what chance gives. These matches are what two unrelated word lists of this size and sound make-up produce.' };
  }

  function cantTell(r) {
    return { level: r.verdict.level, cantTell: true,
      text: 'Can\'t tell. Only ' + r.n + ' meaning' + (r.n === 1 ? '' : 's') + ' to compare - a short word list. With so few words a real but weak link and plain chance look the same, so this result says neither "related" nor "not related". A longer word list is needed.' };
  }

  // same-meaning pairs of a language pair: the first (main) word of each language per concept
  function pairRows(a, b) {
    const m = MSU.words.model();
    if (!m) return [];
    const out = [];
    m.concepts.forEach(function (c) {
      const wa = c.byLang[a], wb = c.byLang[b];
      if (!wa || !wb) return;
      out.push({ c: c, wa: wa[0], wb: wb[0] });
    });
    return out;
  }
  function checkPair(a, b, o) {
    const rows = pairRows(a, b);
    const r = checkKeys(rows.map(function (x) { return x.wa.key2; }), rows.map(function (x) { return x.wb.key2; }), o);
    r.a = a; r.b = b;
    r.matches = rows.filter(function (x) { return x.wa.key2 && x.wa.key2 === x.wb.key2; });
    r.verdict = verdict(r);
    r.short = MSU.langs ? MSU.langs.shortNote([a, b]) : ''; // v16: a short word list = a weak check
    // v19: a short list (ASJP) that does not land well above chance can only say "can't tell" - said plainly. The level
    // stays (the numbers are the numbers); only the words change, so "about chance" is never read as "not related".
    if (r.short && r.verdict.level !== 'high' && r.verdict.level !== 'none') r.verdict = cantTell(r);
    pairCache.set(a + '|' + b, r);
    return r;
  }
  const pairCache = new Map();
  function cachedPair(a, b) {
    if (!MSU.words.model()) return null;
    const k = a + '|' + b;
    if (!pairCache.has(k)) checkPair(a, b, { runs: 1000, seed: 1 });
    return pairCache.get(k);
  }

  function checkClaims(claims, o) {
    const rows = (claims || []).filter(function (c) { return c && c.a && c.b; }).map(function (c) { return { claim: c, wa: claimWord(c.a), wb: claimWord(c.b) }; });
    const r = checkKeys(rows.map(function (x) { return x.wa.key2; }), rows.map(function (x) { return x.wb.key2; }), o);
    r.matches = rows.filter(function (x) { return x.wa.key2 && x.wa.key2 === x.wb.key2; }).map(function (x) { return x.claim; });
    r.verdict = verdict(r);
    r.note = 'What this can show: whether these words share their first two consonant classes more often than the same words paired at random. ' +
      'What it cannot show: that the languages are related. Words picked because they look alike will nearly always beat the shuffles - ' +
      'that is how they were picked. The word-list check above (every meaning, nobody choosing) is the fair test.';
    return r;
  }

  // method checks
  function controlSelf(lang, o) {
    o = Object.assign({ runs: 1000, seed: 1 }, o || {});
    const m = MSU.words.model();
    const keys = m ? m.concepts.filter(function (c) { return c.byLang[lang]; }).map(function (c) { return c.byLang[lang][0].key2; }) : [];
    const other = shuffle(keys.slice(), MSU.rng((o.seed * 7919 + 17) >>> 0)); // the same list, meanings shuffled once
    const r = checkKeys(keys, other, o);
    r.label = MSU.sources.language(lang) ? MSU.sources.language(lang).name + ' vs ' + MSU.sources.language(lang).name + ' (meanings shuffled once)' : lang;
    r.verdict = verdict(r);
    return r;
  }
  // Hebrew - Arabic: 41 well-known Semitic cognates (modern Israeli Hebrew / Modern Standard Arabic, rough IPA).
  // Typed in for MeeStory U v06 as a check of the METHOD (the word lists have no Arabic) - not research data.
  const SEMITIC = [
    ['eye', 'ʕajin', 'ʕajn'], ['hand', 'jad', 'jad'], ['head', 'roʃ', 'raʔs'], ['ear', 'ʔozen', 'ʔuðun'], ['tooth', 'ʃen', 'sinn'],
    ['tongue', 'laʃon', 'lisaan'], ['water', 'majim', 'maaʔ'], ['house', 'bajit', 'bajt'], ['dog', 'kelev', 'kalb'], ['blood', 'dam', 'dam'],
    ['bone', 'ʕetsem', 'ʕaðm'], ['day', 'jom', 'jawm'], ['night', 'lajla', 'lajl'], ['sun', 'ʃemeʃ', 'ʃams'], ['star', 'koχav', 'kawkab'],
    ['earth', 'ʔerets', 'ʔard'], ['king', 'meleχ', 'malik'], ['salt', 'melaħ', 'milħ'], ['three', 'ʃaloʃ', 'θalaaθ'], ['four', 'ʔarbaʕ', 'ʔarbaʕ'],
    ['five', 'χameʃ', 'χams'], ['six', 'ʃeʃ', 'sitt'], ['seven', 'ʃevaʕ', 'sabʕ'], ['eight', 'ʃmone', 'θamaanija'], ['ten', 'ʕeser', 'ʕaʃr'],
    ['death', 'mavet', 'mawt'], ['peace', 'ʃalom', 'salaam'], ['foot', 'regel', 'ridʒl'], ['new', 'χadaʃ', 'ħadiiθ'], ['write', 'katav', 'kataba'],
    ['hear', 'ʃamaʕ', 'samiʕa'], ['male', 'zaχar', 'ðakar'], ['lip', 'safa', 'ʃafa'], ['nose', 'ʔaf', 'ʔanf'], ['son', 'ben', 'ibn'],
    ['daughter', 'bat', 'bint'], ['mother', 'ʔem', 'ʔumm'], ['father', 'ʔav', 'ʔab'], ['brother', 'ʔaχ', 'ʔaχ'], ['horn', 'keren', 'qarn'],
    ['name', 'ʃem', 'ism'],
  ];
  // v17: Latin -> Romance. The word lists themselves (NorthEuraLex packs), not a typed-in list: Latin against each
  // Romance language that is on this PC. A known family, so each should land far above chance (like Hebrew - Arabic).
  const ROMANCE = { parent: 'latin', daughters: ['spanish', 'portuguese', 'french', 'italian', 'romanian'] };
  function romanceIds() {
    const kids = MSU.langs && MSU.langs.daughters ? MSU.langs.daughters(ROMANCE.parent) : [];
    return kids.length ? kids : ROMANCE.daughters.filter(function (id) { return !!MSU.sources.language(id); });
  }
  // -> { list: [result per Romance language], missing: [ids not on this PC], parentMissing }
  function controlRomance(o) {
    o = Object.assign({ runs: 1000, seed: 1 }, o || {});
    const have = function (id) { return !!MSU.sources.language(id); };
    const out = { list: [], missing: [], parentMissing: !have(ROMANCE.parent) };
    ROMANCE.daughters.forEach(function (id) { if (!have(id)) out.missing.push(id); });
    if (out.parentMissing || !MSU.words.model()) { if (out.parentMissing) out.missing.unshift(ROMANCE.parent); return out; }
    romanceIds().forEach(function (id) {
      const rows = pairRows(ROMANCE.parent, id);
      const r = checkKeys(rows.map(function (x) { return x.wa.key2; }), rows.map(function (x) { return x.wb.key2; }), o);
      r.a = ROMANCE.parent; r.b = id;
      r.matches = rows.filter(function (x) { return x.wa.key2 && x.wa.key2 === x.wb.key2; });
      r.label = 'Latin → ' + MSU.sources.language(id).name + ' (word lists, a known family)';
      r.verdict = verdict(r);
      out.list.push(r);
    });
    return out;
  }
  // v18: Japanese - Ryukyuan. Sister languages (both Japonic): Japanese's word list against each Ryukyuan language on this
  // PC (Lee & Hasegawa's lists) should land far above chance. Japanese - Korean / Ainu are the open questions - the same
  // check answers them honestly (Words → Check).
  const RYUKYUAN = ['okinawan', 'amami', 'miyako', 'yaeyama', 'yonaguni'];
  function ryukyuanIds() {
    const list = MSU.langs ? MSU.langs.list().filter(function (d) { return d.family === 'Japonic' && Array.isArray(d.branch) && d.branch[0] === 'Ryukyuan'; }).map(function (d) { return d.id; }) : [];
    return list.length ? list : RYUKYUAN.filter(function (id) { return !!MSU.sources.language(id); });
  }
  function controlJaponic(o) {
    o = Object.assign({ runs: 1000, seed: 1 }, o || {});
    const out = { list: [], missing: [], parentMissing: !MSU.sources.language('japanese') };
    RYUKYUAN.forEach(function (id) { if (!MSU.sources.language(id)) out.missing.push(id); });
    if (out.parentMissing || !MSU.words.model()) return out;
    ryukyuanIds().forEach(function (id) {
      const rows = pairRows('japanese', id);
      const r = checkKeys(rows.map(function (x) { return x.wa.key2; }), rows.map(function (x) { return x.wb.key2; }), o);
      r.a = 'japanese'; r.b = id;
      r.matches = rows.filter(function (x) { return x.wa.key2 && x.wa.key2 === x.wb.key2; });
      r.label = 'Japanese ⇄ ' + MSU.sources.language(id).name + ' (sister languages, a known family)';
      r.verdict = verdict(r);
      out.list.push(r);
    });
    return out;
  }
  function controlSemitic(o) {
    const C = MSU.words.classes;
    const r = checkKeys(SEMITIC.map(function (x) { return C(x[1]).key2; }), SEMITIC.map(function (x) { return C(x[2]).key2; }), o);
    r.label = 'Hebrew vs Arabic (built-in list of ' + SEMITIC.length + ' known cognates)';
    r.verdict = verdict(r);
    return r;
  }

  // ---------------------------------------------------------------- the word scan (Levenshtein)
  // v07 (E: "showed scanning for too long - a progress bar and make it go faster"):
  //  - words with the same sounds are compared once (unique sound strings), then the result is given to each word
  //  - any meaning: only word lengths that CAN be close are tried (length buckets) - most pairs are never touched
  //  - knob at 0%: plain look-up of identical sounds (no edit distance at all)
  //  - hands back control every ~35 ms (not every N pairs), with res.progress 0..1, the phase and the time so far
  let scanToken = 0;
  function uniq(words, on) {
    const by = new Map(), list = [];
    words.forEach(function (w) {
      const c = codesOf(w, on);
      if (!c.length) return;
      const k = c.join(',');
      let u = by.get(k);
      if (!u) { u = { k: k, c: c, len: c.length, words: [] }; by.set(k, u); list.push(u); }
      u.words.push(w);
    });
    return list;
  }
  async function scan(o) {
    o = Object.assign({ a: '', b: '', same: true, any: false, pct: 25, on: 'sounds', keep: 20000, chanceRuns: 100, seed: 1, onProgress: null }, o || {});
    const my = ++scanToken;
    const t0 = performance.now();
    const m = MSU.words.model();
    const res = { a: o.a, b: o.b, same: o.same, any: o.any, pct: o.pct, on: o.on, compared: 0, found: 0, rows: [], cut: false, chance: null, ms: 0, cancelled: false,
      total: 0, progress: 0, phase: 'compare', run: 0, runs: 0, levCalls: 0 };
    if (!m || !o.a || !o.b || o.a === o.b || (!o.same && !o.any)) return res;
    const add = function (wa, wb, d, same) {
      res.found++;
      if (res.rows.length < o.keep) res.rows.push({ wa: wa, wb: wb, d: d, len: Math.max(codesOf(wa, o.on).length, codesOf(wb, o.on).length), same: same });
      else res.cut = true;
    };
    let lastYield = performance.now();
    const tick = async function (force) {
      const now = performance.now();
      if (!force && now - lastYield < 35) return my === scanToken;
      res.ms = now - t0;
      if (o.onProgress) o.onProgress(res);
      await new Promise(function (r) { setTimeout(r, 0); });
      lastYield = performance.now();
      return my === scanToken;
    };
    // the most edits allowed for two lengths (a small table, not worked out per pair)
    const maxTab = [];
    const maxFor = function (la, lb) {
      const row = maxTab[la] || (maxTab[la] = []);
      let v = row[lb];
      if (v === undefined) v = row[lb] = maxEdits(la, lb, o.pct);
      return v;
    };
    const close = function (ua, ub) {
      const max = maxFor(ua.len, ub.len);
      if (Math.abs(ua.len - ub.len) > max) return -1;
      if (max === 0) return ua.k === ub.k ? 0 : -1;
      res.levCalls++;
      const d = lev(ua.c, ub.c, max);
      return d <= max ? d : -1;
    };

    if (o.any) {
      const UA = uniq(m.words.filter(function (w) { return w.lang === o.a; }), o.on);
      const UB = uniq(m.words.filter(function (w) { return w.lang === o.b; }), o.on);
      let nA = 0, nB = 0;
      UA.forEach(function (u) { nA += u.words.length; });
      UB.forEach(function (u) { nB += u.words.length; });
      res.total = nA * nB;
      // B by length
      const byLen = [];
      UB.forEach(function (u) { (byLen[u.len] = byLen[u.len] || []).push(u); });
      const exact = new Map();
      if (o.pct === 0) UB.forEach(function (u) { exact.set(u.k, u); });
      for (let i = 0; i < UA.length; i++) {
        const ua = UA[i];
        if (o.pct === 0) {
          const ub = exact.get(ua.k);
          if (ub) ua.words.forEach(function (wa) { ub.words.forEach(function (wb) { add(wa, wb, 0, wa.ckey === wb.ckey); }); });
        } else {
          for (let lb = 1; lb < byLen.length; lb++) {
            const list = byLen[lb];
            if (!list) continue;
            if (Math.abs(ua.len - lb) > maxFor(ua.len, lb)) continue;
            for (let j = 0; j < list.length; j++) {
              const ub = list[j];
              const d = close(ua, ub);
              if (d >= 0) ua.words.forEach(function (wa) { ub.words.forEach(function (wb) { add(wa, wb, d, wa.ckey === wb.ckey); }); });
            }
          }
        }
        res.compared += ua.words.length * nB;
        res.progress = res.total ? res.compared / res.total : 1;
        if (!(await tick())) { res.cancelled = true; return res; }
      }
    } else {
      const rows = m.concepts.filter(function (c) { return c.byLang[o.a] && c.byLang[o.b]; });
      // one unique-sound list per concept and language (the shuffles reuse them)
      const ul = new Map();
      const U = function (c, lang) { const k = c.key + '|' + lang; let u = ul.get(k); if (!u) { u = uniq(c.byLang[lang], o.on); ul.set(k, u); } return u; };
      const lists = rows.map(function (c) { return { A: U(c, o.a), B: U(c, o.b) }; });
      let pairsPerRun = 0;
      lists.forEach(function (x) { let a = 0, b = 0; x.A.forEach(function (u) { a += u.words.length; }); x.B.forEach(function (u) { b += u.words.length; }); pairsPerRun += a * b; });
      res.total = pairsPerRun;
      res.runs = o.chanceRuns;
      const work = pairsPerRun * (1 + o.chanceRuns) || 1;
      lists.forEach(function (x) {
        x.A.forEach(function (ua) {
          x.B.forEach(function (ub) {
            res.compared += ua.words.length * ub.words.length;
            const d = close(ua, ub);
            if (d >= 0) ua.words.forEach(function (wa) { ub.words.forEach(function (wb) { add(wa, wb, d, true); }); });
          });
        });
      });
      res.progress = res.compared / work;
      // chance: the same lists with the meanings shuffled (o.chanceRuns times)
      res.phase = 'chance';
      const rnd = MSU.rng(o.seed);
      const perm = lists.map(function (_, i) { return i; });
      let sum = 0, asGood = 0;
      for (let r = 0; r < o.chanceRuns; r++) {
        shuffle(perm, rnd);
        let c = 0;
        for (let i = 0; i < lists.length; i++) {
          const LA = lists[i].A, LB = lists[perm[i]].B;
          for (let x = 0; x < LA.length; x++) {
            const ua = LA[x];
            for (let y = 0; y < LB.length; y++) {
              const ub = LB[y];
              if (close(ua, ub) >= 0) c += ua.words.length * ub.words.length;
            }
          }
        }
        sum += c;
        if (c >= res.found) asGood++;
        res.run = r + 1;
        res.progress = (pairsPerRun * (r + 2)) / work;
        if (!(await tick())) { res.cancelled = true; return res; }
      }
      res.chance = { mean: o.chanceRuns ? sum / o.chanceRuns : 0, p: o.chanceRuns ? asGood / o.chanceRuns : 1, runs: o.chanceRuns, seed: o.seed };
    }
    res.rows.sort(function (x, y) { return (x.d / x.len) - (y.d / y.len) || x.d - y.d || (y.same - x.same) || x.wa.i - y.wa.i || x.wb.i - y.wb.i; });
    res.phase = 'done';
    res.progress = 1;
    res.ms = performance.now() - t0;
    if (o.onProgress) o.onProgress(res);
    return res;
  }

  // ---------------------------------------------------------------- the correspondence finder
  const ALIGN = 3; // the first three consonants of each word are lined up
  function aligned(ca, cb) {
    const out = [];
    const n = Math.min(ALIGN, ca.length, cb.length);
    for (let i = 0; i < n; i++) out.push([ca[i], cb[i]]);
    return out;
  }
  function fits(pairs, rules) {
    if (pairs.length < 2) return false;
    return pairs.every(function (p) { return p[0] === p[1] || (rules && rules.has(p[0] + '|' + p[1])); });
  }
  // rules: Set of 'x|y' (sound x in a ~ sound y in b), from rulesFor(a, b)
  function correspond(a, b, rules, o) {
    o = Object.assign({ runs: 200, seed: 1, minRegular: 3 }, o || {});
    const t0 = performance.now();
    const rows = pairRows(a, b).map(function (x) { return { c: x.c, wa: x.wa, wb: x.wb, ca: seqOf(x.wa).cons, cb: seqOf(x.wb).cons }; });
    const pairs = new Map(), cntA = new Map(), cntB = new Map();
    let T = 0;
    rows.forEach(function (x) {
      aligned(x.ca, x.cb).forEach(function (p) {
        const k = p[0] + '|' + p[1];
        let e = pairs.get(k);
        if (!e) { e = { x: p[0], y: p[1], obs: 0, examples: [] }; pairs.set(k, e); }
        e.obs++;
        if (e.examples.length < 12) e.examples.push(x);
        cntA.set(p[0], (cntA.get(p[0]) || 0) + 1);
        cntB.set(p[1], (cntB.get(p[1]) || 0) + 1);
        T++;
      });
    });
    const list = Array.from(pairs.values()).map(function (e) {
      e.exp = T ? cntA.get(e.x) * cntB.get(e.y) / T : 0;
      e.ratio = e.exp > 0 ? e.obs / e.exp : 0;
      e.same = e.x === e.y;
      e.rule = !!(rules && rules.has(e.x + '|' + e.y));
      e.kind = e.obs >= o.minRegular && e.ratio >= 2 ? 'regular' : e.obs === 1 ? 'once' : 'some';
      return e;
    });
    list.sort(function (p, q) { return (q.kind === 'regular') - (p.kind === 'regular') || q.ratio - p.ratio || q.obs - p.obs; });
    // how many same-meaning pairs fit the rules (every lined-up consonant the same or a rule), against shuffled meanings
    let fitN = 0;
    rows.forEach(function (x) { if (fits(aligned(x.ca, x.cb), rules)) fitN++; });
    const rnd = MSU.rng(o.seed);
    const perm = rows.map(function (_, i) { return i; });
    let sum = 0, asGood = 0;
    for (let r = 0; r < o.runs; r++) {
      shuffle(perm, rnd);
      let c = 0;
      for (let i = 0; i < rows.length; i++) if (fits(aligned(rows[i].ca, rows[perm[i]].cb), rules)) c++;
      sum += c;
      if (c >= fitN) asGood++;
    }
    return {
      a: a, b: b, concepts: rows.length, aligned: T, pairs: list, rules: rules ? rules.size : 0,
      regular: list.filter(function (e) { return e.kind === 'regular'; }).length,
      once: list.filter(function (e) { return e.kind === 'once'; }).length,
      fit: { observed: fitN, mean: o.runs ? sum / o.runs : 0, p: o.runs ? asGood / o.runs : 1, runs: o.runs, seed: o.seed },
      fitting: rows.filter(function (x) { return fits(aligned(x.ca, x.cb), rules); }),
      ms: performance.now() - t0,
    };
  }

  // sound rules from Prolog: corresponds(a, X, b, Y) -> Set('X|Y')
  async function rulesFor(a, b) {
    const set = new Set();
    if (!MSU.prolog || !MSU.prolog.ready || !a || !b) return set;
    try {
      const ans = await MSU.prolog.query('corresponds(' + a + ', X, ' + b + ', Y)', 5000);
      const uq = MSU.trees ? MSU.trees.unquote : function (s) { return s; };
      ans.forEach(function (r) { set.add(uq(r.X) + '|' + uq(r.Y)); });
    } catch (e) { set.error = String(e && e.message || e); }
    return set;
  }

  // ---------------------------------------------------------------- label suggestion for a claim
  // ctx: { rules: Set for (claim.a.lang -> claim.b.lang), pair: checkPair result for that pair (or null) }
  // v17: what the word lists themselves say: WOLD's borrowed-from labels (Romanian) and the language tree (Latin ->
  // Romance). null = they say nothing about this pair.
  function listEvidence(claim, A, B) {
    const W = MSU.words, LG = MSU.langs;
    if (!W.listWords || !LG) return null;
    const name = function (id) { return LG.name(id); };
    const sides = [[claim.a, claim.b, A, B], [claim.b, claim.a, B, A]];
    for (const x of sides) {
      const lw = W.listWords(x[0].lang, x[0].script || x[0].translit).concat(x[0].translit ? W.listWords(x[0].lang, x[0].translit) : []);
      const bw = lw.find(function (w) { return W.isBorrowed(w); });
      if (!bw) continue;
      const from = String(bw.borrowedFrom || '');
      const fromLang = from.split(':')[0].trim();
      const other = name(x[1].lang);
      const same = fromLang && other && fromLang.toLowerCase() === String(other).toLowerCase();
      const isParent = LG.parentOf(x[0].lang) === x[1].lang;
      return { label: 'borrowed', fromList: true,
        why: 'WOLD lists ' + name(x[0].lang) + ' ' + (bw.form || '') + ' as ' + String(bw.borrowed).replace(/^\s*\d\.\s*/, '') + (from ? ' from ' + from : '') + '. ' +
          (same ? (isParent ? 'A later loan taken from ' + other + ' (a learned word) - not one inherited from it, even though ' + name(x[0].lang) + ' comes from ' + other + '.' : 'Taken from ' + other + ' itself.')
            : fromLang ? 'Taken from ' + fromLang + ', not from ' + other + ' - if the two still match, ' + fromLang + ' may have the word from ' + other + ' or both from a third.' : '') };
    }
    // the language tree: a Romance word against Latin with the same first two consonant classes, and no sign of a loan
    const pa = LG.parentOf(claim.a.lang), pb = LG.parentOf(claim.b.lang);
    const kidParent = pa === claim.b.lang ? [claim.a, claim.b] : pb === claim.a.lang ? [claim.b, claim.a] : null;
    if (kidParent && A.key2 && A.key2 === B.key2) {
      return { label: 'inherited', fromList: true,
        why: name(kidParent[0].lang) + ' comes from ' + name(kidParent[1].lang) + ' (the language tree) and the first two consonant classes match (' + A.key2 + '). ' +
          'Words passed down like this are inherited - unless a list marks the word as a later loan.' };
    }
    return null;
  }
  function suggest(claim, ctx) {
    ctx = ctx || {};
    if (!claim || !claim.a || !claim.b) return null;
    const A = claimWord(claim.a), B = claimWord(claim.b);
    const sa = seqOfSounds(A.sounds, A.lang), sb = seqOfSounds(B.sounds, B.lang);
    if (!sa.snd.length || !sb.snd.length) return { label: 'unknown', why: 'No sounds to compare - type the transcription of both words.' };
    const ia = Int32Array.from(sa.snd.map(symId)), ib = Int32Array.from(sb.snd.map(symId));
    const d = lev(ia, ib), len = Math.max(ia.length, ib.length), pct = len ? Math.round(100 * d / len) : 100;
    const al = aligned(sa.cons, sb.cons);
    const byRule = al.filter(function (p) { return p[0] !== p[1] && ctx.rules && ctx.rules.has(p[0] + '|' + p[1]); }).length;
    const same = al.filter(function (p) { return p[0] === p[1]; }).length;
    const keyMatch = !!A.key2 && A.key2 === B.key2;
    const pairChance = ctx.pair && ctx.pair.n ? ctx.pair.p >= 0.05 : null;
    const pairText = ctx.pair && ctx.pair.n ? ' The two word lists match ' + (pairChance ? 'no more than chance' : 'more than chance') + ' (check: ' + ctx.pair.observed + ' vs about ' + ctx.pair.mean.toFixed(1) + ').' : '';
    const base = { distance: d, pct: pct, keyMatch: keyMatch, byRule: byRule, same: same, lined: al.length };
    const ev = listEvidence(claim, A, B); // v17: the word lists' own labels come first
    if (ev) return Object.assign(base, ev, { why: ev.why + pairText });
    if (al.length >= 2 && byRule > 0 && byRule + same === al.length) {
      return Object.assign(base, { label: 'inherited', why: 'Every lined-up consonant fits your sound rules (' + byRule + ' by a rule). Regular sound rules are what inherited words look like (old loans can follow rules too).' + pairText });
    }
    if (pct <= 10 && pairChance !== false) {
      return Object.assign(base, { label: 'borrowed', why: 'Nearly the same word (' + d + ' edit' + (d === 1 ? '' : 's') + '). In languages with no regular sound rules between them, near-identical words are most often loans - or chance.' + pairText });
    }
    if (keyMatch) {
      return Object.assign(base, { label: pairChance ? 'chance' : 'unknown', why: 'The first two consonant classes match (' + A.key2 + '), but no sound rule covers it yet.' + pairText + (pairChance ? ' So a match like this is expected by chance.' : '') });
    }
    return Object.assign(base, { label: 'chance', why: 'The first two consonant classes differ (' + (A.key2 || '-') + ' vs ' + (B.key2 || '-') + ') and no sound rule links them' + (pct < 100 ? '; ' + pct + '% of the sounds differ' : '') + '.' + pairText });
  }

  // ---------------------------------------------------------------- auto-made Prolog facts: sound_class(Name, Class)
  function prologText() {
    const W = MSU.words;
    const seen = new Map();
    const raw = 'pbfvɸβɓƥtdθðʈɖɗƭszʃʒɕʑʂʐkgɡxɣqɢχʁcɟƙɠʛmɱnɲŋɳɴrlɾɹɽɭʎɫɬɮɺɻwʋɰɥjʝhɦʔħʕ'.split('').concat(['tʃ', 'dʒ', 'tɕ', 'dʑ', 'ts', 'dz', 'kp', 'gb']);
    raw.forEach(function (t) {
      const c = W.classOf(t);
      if (!c || c === 'V') return;
      const nm = nameOf(t);
      if (!seen.has(nm)) seen.set(nm, c);
    });
    const q = function (s) { return "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"; };
    const lines = ['% auto-made by MeeStory U (chance.js): the Dolgopolsky class of every sound name'];
    seen.forEach(function (c, nm) { lines.push('sound_class(' + q(nm) + ', ' + q(c) + ').'); });
    return lines.join('\n') + '\n';
  }

  MSU.chance = {
    ALIGN: ALIGN, SEMITIC: SEMITIC,
    fold: fold, nameOf: nameOf, seqOfSounds: seqOfSounds, seqOf: seqOf, claimWord: claimWord,
    lev: lev, levText: levText, codesOf: codesOf, maxEdits: maxEdits,
    checkKeys: checkKeys, checkPair: checkPair, cachedPair: cachedPair, checkClaims: checkClaims,
    controlSelf: controlSelf, controlSemitic: controlSemitic, verdict: verdict, cantTell: cantTell, pairRows: pairRows,
    ROMANCE: ROMANCE, controlRomance: controlRomance, romanceIds: romanceIds, listEvidence: listEvidence, // v17
    RYUKYUAN: RYUKYUAN, controlJaponic: controlJaponic, ryukyuanIds: ryukyuanIds, // v18
    scan: scan, cancelScan: function () { scanToken++; },
    correspond: correspond, rulesFor: rulesFor, suggest: suggest, prologText: prologText,
    clearCache: function () { pairCache.clear(); },
  };
})();
