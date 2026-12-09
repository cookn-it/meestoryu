// MeeStory U - mydna.js: your own DNA (MeeStory U v11). No drawing here (mydnaview.js draws the My DNA page).
//
//   MSU.mydna.readFile(file)      -> kit   (a raw DNA file: 23andMe, AncestryDNA, FamilyTreeDNA, MyHeritage; .txt / .csv,
//                                           or the .zip / .gz the company sends). Read HERE, in the app - never uploaded.
//   MSU.mydna.parseText(text, name) -> kit  (keeps only the Y and mtDNA calls + counts; the raw text is dropped)
//   MSU.mydna.analyze(kit, opts)  -> { y, mt } - the haplogroup on each tree:
//       evidence: every Y marker of the Yleaf list (y_snps, hg19) / every mtDNA mutation of PhyloTree that the kit has a call for
//       says YES (the derived base) or NO (the ancestral base) for its branch.
//       walk: from the root, step down to the next branch the kit has markers for, always the step with the best score
//       (yes - no, plus the best line below it, so one odd marker does not stop the walk). It stops where no step scores
//       above 0. The walk runs in Prolog (walk/2 over kit_step/5 facts); the same walk in JS checks it.
//   MSU.mydna.use(kit)            -> reads + walks + keeps the result in memory (pins on the tree, the map, the sunburst)
//   MSU.mydna.save() / forget()   -> only the result (branch names + counts) can be saved, only when the user chooses.
//                                    Forget clears the kit, the result and the saved result.
//   MSU.mydna.you(kind)           -> { kind, id, v } of the user's branch (live result first, then the saved one) or null
//   MSU.mydna.mapPin(kind)        -> where to put the 'You' pin on the map (where most ancient samples of the branch were found)
(function () {
  'use strict';
  const MSU = window.MSU;
  const KITS = { '23andme': '23andMe', ancestry: 'AncestryDNA', ftdna: 'FamilyTreeDNA', myheritage: 'MyHeritage' };
  // mtDNA spots PhyloTree itself leaves out of haplogroup calls (length changes and very fast-changing spots)
  const MT_HOT = new Set([309, 310, 315, 523, 524, 3107, 16182, 16183, 16193, 16519]);
  const STORE_KIND = 'mydna', STORE_ID = 'me';
  const SHOW = 8;           // markers listed per result
  const PROLOG_LIMIT = 3000000;
  const ANC = { '23': 'X', '24': 'Y', '25': 'XY', '26': 'MT', 'M': 'MT', 'MT': 'MT', 'MITO': 'MT', 'CHRM': 'MT', 'CHRMT': 'MT', 'CHRY': 'Y', 'CHRX': 'X' };

  const S = {
    kit: null,        // the last file read (Y + mt calls and counts only)
    result: null,     // { y, mt, file, made } of the kit
    saved: null,      // the saved result (from research\main.json, kind 'mydna')
    space: 'main',    // the self test uses its own space
    ack: false,       // the privacy notice was accepted (this session only)
    pins: { y: null, mt: null, key: '' },
    busy: false,
  };

  function KitError(msg) { const e = new Error(msg); e.kit = true; return e; }
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }

  // ================================================================ reading the file
  // zip: the biggest .txt / .csv / .tsv inside (23andMe, AncestryDNA, MyHeritage send zips). gz: FamilyTreeDNA's .csv.gz.
  async function inflate(bytes, format) {
    if (typeof DecompressionStream === 'undefined') throw KitError('This window cannot open packed files (.zip / .gz). Unpack it first and open the .txt or .csv inside.');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function unzip(bytes, name) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw KitError(name + ' looks like a .zip but its file list is missing (damaged or cut short). Download it again.');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const entries = [];
    for (let k = 0; k < count && p + 46 <= bytes.length; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const off = dv.getUint32(p + 42, true);
      const fname = new TextDecoder('utf-8').decode(bytes.subarray(p + 46, p + 46 + nlen));
      entries.push({ name: fname, flags: flags, method: method, csize: csize, usize: usize, off: off });
      p += 46 + nlen + xlen + clen;
    }
    const pick = entries.filter(function (e) { return /\.(txt|csv|tsv)$/i.test(e.name) && !/(^|\/)__MACOSX\//.test(e.name) && !/\/$/.test(e.name); })
      .sort(function (a, b) { return b.usize - a.usize; })[0];
    if (!pick) throw KitError(name + ' has no .txt or .csv file inside (it has: ' + (entries.map(function (e) { return e.name; }).slice(0, 5).join(', ') || 'nothing') + ').');
    if (pick.flags & 1) throw KitError(name + ' is password protected. Unpack it with the password first (Windows: right-click > Extract All), then open the .txt or .csv inside.');
    if (dv.getUint32(pick.off, true) !== 0x04034b50) throw KitError(name + ' is damaged (a file inside does not start where the list says).');
    const start = pick.off + 30 + dv.getUint16(pick.off + 26, true) + dv.getUint16(pick.off + 28, true);
    const data = bytes.subarray(start, start + pick.csize);
    if (pick.method === 0) return { bytes: data, inner: pick.name };
    if (pick.method === 8) return { bytes: await inflate(data, 'deflate-raw'), inner: pick.name };
    throw KitError(name + ' is packed in a way this app cannot open (method ' + pick.method + '). Unpack it first and open the .txt or .csv inside.');
  }
  async function readFile(file) {
    const t0 = performance.now();
    const name = file.name || 'the file';
    let bytes = new Uint8Array(await file.arrayBuffer());
    let inner = '';
    if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 0x03 && bytes[3] === 0x04) {
      const z = await unzip(bytes, name); bytes = z.bytes; inner = z.inner;
    } else if (bytes.length >= 2 && bytes[0] === 0x1F && bytes[1] === 0x8B) {
      bytes = await inflate(bytes, 'gzip'); inner = name.replace(/\.gz$/i, '');
    }
    let text = new TextDecoder('utf-8').decode(bytes);
    bytes = null;
    const kit = parseText(text, name + (inner ? ' (' + inner + ')' : ''));
    text = null; // the raw text is not kept
    kit.bytes = file.size || 0;
    kit.ms = performance.now() - t0;
    return kit;
  }

  // ---------------------------------------------------------------- parsing
  function detect(text) {
    // the first 300 lines: the header line, comments (the genome build), which company
    let i = 0, line = 0;
    const n = text.length;
    let comments = '';
    while (i < n && line < 300) {
      let j = text.indexOf('\n', i);
      if (j < 0) j = n;
      let s = text.slice(i, j);
      if (s.charCodeAt(s.length - 1) === 13) s = s.slice(0, -1);
      const lineStart = i;
      i = j + 1;
      line++;
      const t = s.trim();
      if (!t) continue;
      if (/^#\s*rsid\s+chromosome\s+position\s+genotype\s*$/i.test(t) || /^rsid\tchromosome\tposition\tgenotype$/i.test(t)) return { format: '23andme', sep: '\t', dataStart: i, headerLine: line, comments: comments };
      if (/^rsid\s+chromosome\s+position\s+allele1\s+allele2\s*$/i.test(t)) return { format: 'ancestry', sep: '\t', dataStart: i, headerLine: line, comments: comments };
      if (/^"?rsid"?\s*,\s*"?chromosome"?\s*,\s*"?position"?\s*,\s*"?result"?\s*$/i.test(t)) {
        const mh = /myheritage/i.test(comments) || /^##/m.test(comments);
        return { format: mh ? 'myheritage' : 'ftdna', sep: ',', dataStart: i, headerLine: line, comments: comments };
      }
      if (t.charAt(0) === '#') { comments += t + '\n'; continue; }
      // an old 23andMe file without the header comment: rsid <tab> chromosome <tab> position <tab> genotype
      if (/^(rs|i)\d+\t[0-9XYMT]{1,2}\t\d+\t[ACGTDI-]{1,2}$/i.test(t)) return { format: '23andme', sep: '\t', dataStart: lineStart, headerLine: 0, comments: comments };
    }
    return null;
  }
  function buildOf(comments) {
    let m = /##reference\s*=\s*(?:build|grch)?\s*(3[678])/i.exec(comments) || /\bbuild\s*(3[678])/i.exec(comments) || /\bgrch\s*(3[678])/i.exec(comments);
    if (m) return { build: Number(m[1]), said: true };
    if (/\bhg19\b/i.test(comments)) return { build: 37, said: true };
    if (/\bhg38\b/i.test(comments)) return { build: 38, said: true };
    return { build: 37, said: false };
  }
  // one base for a Y / mtDNA call ('A', 'AA', 'A A'), null for no call or a mixed call
  function oneBase(g) {
    if (g.length === 1) return /^[ACGT]$/.test(g) ? g : null;
    if (g.length === 2 && g.charAt(0) === g.charAt(1) && /^[ACGT]$/.test(g.charAt(0))) return g.charAt(0);
    return null;
  }
  function parseText(text, name) {
    name = name || 'the file';
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    if (!text.trim()) throw KitError(name + ' is empty.');
    if (/[\u0000-\u0008\u000E-\u001A]/.test(text.slice(0, 4000))) throw KitError(name + ' is not a text file. Open the raw DNA file itself (.txt or .csv), or the .zip / .gz the company sent.');
    const d = detect(text);
    if (!d) throw KitError(name + ' does not look like a raw DNA file from 23andMe, AncestryDNA, FamilyTreeDNA or MyHeritage: none of their header lines (rsid, chromosome, position, ...) is in the first 300 lines. Download the raw data again from the company\'s website (look for "Download raw DNA data").');
    const b = buildOf(d.comments);
    const kit = {
      name: name, format: d.format, formatName: KITS[d.format], build: b.build, buildSaid: b.said, rows: 0,
      auto: 0, xRows: 0, xCalled: 0, xHet: 0,
      y: new Map(), yRows: 0, yNoCall: 0, yMixed: 0,
      mt: new Map(), mtRows: 0, mtNoCall: 0, mtMixed: 0,
      bad: 0, badLines: [], bytes: text.length, ms: 0,
    };
    const csv = d.sep === ',', anc = d.format === 'ancestry';
    const n = text.length;
    let i = d.dataStart, line = d.headerLine;
    while (i < n) {
      let j = text.indexOf('\n', i);
      if (j < 0) j = n;
      let s = text.slice(i, j);
      i = j + 1;
      line++;
      const c0 = s.charCodeAt(0);
      if (c0 === 35 || !s) continue; // '#'
      if (s.charCodeAt(s.length - 1) === 13) s = s.slice(0, -1);
      const f = csv ? s.replace(/"/g, '').split(',') : s.split('\t');
      if (f.length < (anc ? 5 : 4)) {
        if (!s.trim()) continue;
        kit.bad++; if (kit.badLines.length < 5) kit.badLines.push(line); continue;
      }
      let ch = f[1].trim().toUpperCase();
      if (ch.indexOf('CHR') === 0 && ch.length > 3 && !ANC[ch]) ch = ch.slice(3);
      ch = ANC[ch] || ch;
      const pos = +f[2];
      if (!(pos > 0)) { kit.bad++; if (kit.badLines.length < 5) kit.badLines.push(line); continue; }
      const g = (anc ? f[3] + f[4] : f[3]).replace(/\s+/g, '').toUpperCase();
      kit.rows++;
      if (ch === 'Y') {
        kit.yRows++;
        const a = oneBase(g);
        if (a) { if (!kit.y.has(pos)) kit.y.set(pos, a); }
        else if (g.length === 2 && g.charAt(0) !== g.charAt(1) && /^[ACGT]{2}$/.test(g)) kit.yMixed++;
        else kit.yNoCall++;
      } else if (ch === 'MT') {
        kit.mtRows++;
        const a = oneBase(g);
        if (a) { if (!kit.mt.has(pos)) kit.mt.set(pos, a); }
        else if (g.length === 2 && g.charAt(0) !== g.charAt(1) && /^[ACGT]{2}$/.test(g)) kit.mtMixed++;
        else kit.mtNoCall++;
      } else if (ch === 'X') {
        kit.xRows++;
        if (/^[ACGT]{2}$/.test(g)) { kit.xCalled++; if (g.charAt(0) !== g.charAt(1)) kit.xHet++; }
      } else kit.auto++;
    }
    if (!kit.rows) throw KitError(name + ' has the ' + KITS[d.format] + ' header line but no markers under it. The download may have stopped early - download it again.');
    // no Y calls: a woman's file (or a kit that tests no Y markers)
    kit.noY = kit.y.size < 3;
    kit.xMixedShare = kit.xCalled ? kit.xHet / kit.xCalled : 0;
    kit.looksFemale = kit.noY && (kit.yRows > 0 || kit.xMixedShare > 0.02);
    return kit;
  }

  // ================================================================ evidence + the walk
  // mtDNA mutations of every branch, parsed once per tree: [{ pos, base, back }] ('263A', '152C!' = back to an older base)
  function mtMuts(m) {
    if (m._myMuts) return m._myMuts;
    const col = m.col('mutations');
    const out = new Array(m.n);
    const re = /^[ACGT]?(\d+)([ACGT])(!*)$/i;
    for (let v = 0; v < m.n; v++) {
      const list = [];
      const t = col >= 0 ? m.set.rows[m.rowOf[v]][col] : '';
      if (t) String(t).split(/\s+/).forEach(function (tok) {
        const x = re.exec(tok);
        if (!x) return; // insertions (315.1C), deletions (523d) - a chip cannot read them
        const pos = Number(x[1]);
        if (MT_HOT.has(pos)) return;
        list.push({ pos: pos, base: x[2].toUpperCase(), back: x[3].length > 0, text: tok });
      });
      out[v] = list;
    }
    m._myMuts = out;
    return out;
  }
  // rows of the Y marker list: [pos, name, node, anc, der]
  function evidenceY(kit, m, rows) {
    const D = new Int32Array(m.n), A = new Int32Array(m.n);
    const marks = new Map();
    let unmapped = 0, other = 0, used = 0;
    for (let k = 0; k < rows.length; k++) {
      const r = rows[k];
      const a = kit.y.get(r[0]);
      if (a === undefined) continue;
      const v = m.byId.get(r[2]);
      if (v === undefined) { unmapped++; continue; }
      let yes;
      if (a === r[4]) { D[v]++; yes = true; } else if (a === r[3]) { A[v]++; yes = false; } else { other++; continue; }
      used++;
      let l = marks.get(v); if (!l) marks.set(v, l = []);
      l.push({ name: r[1], pos: r[0], call: a, want: r[4], yes: yes });
    }
    return { D: D, A: A, marks: marks, used: used, unmapped: unmapped, other: other };
  }
  function evidenceMt(kit, m) {
    const muts = mtMuts(m);
    const D = new Int32Array(m.n), A = new Int32Array(m.n);
    const marks = new Map();
    let used = 0;
    for (let v = 1; v < m.n; v++) {
      const list = muts[v];
      for (let k = 0; k < list.length; k++) {
        const mu = list[k];
        const a = kit.mt.get(mu.pos);
        if (a === undefined) continue;
        let yes;
        if (a === mu.base) {
          // a back mutation returns to an older base, which people outside the branch have too: never a YES on its own
          if (mu.back) continue;
          D[v]++; yes = true;
        } else { A[v]++; yes = false; }
        used++;
        let l = marks.get(v); if (!l) marks.set(v, l = []);
        l.push({ name: mu.text, pos: mu.pos, call: a, want: mu.base, yes: yes });
      }
    }
    return { D: D, A: A, marks: marks, used: used, unmapped: 0, other: 0 };
  }
  // The walk in JS (the self test and the page compare Prolog with it).
  //   tested = branches the kit has markers for; step = from a tested branch (or the root) to the next tested one below it.
  //   best[v] = (yes - no at v) + the best step below v (0 if none is above 0).
  function walk(m, ev) {
    const n = m.n, par = m.parent, D = ev.D, A = ev.A;
    const tested = new Uint8Array(n);
    for (let v = 1; v < n; v++) if (D[v] + A[v] > 0) tested[v] = 1;
    const nta = new Int32Array(n).fill(-1); // nearest tested branch above (not the root)
    const up = new Int32Array(n).fill(0);   // the step's start: nearest tested branch above, or the root (0)
    const kids = new Map();
    for (let v = 1; v < n; v++) {
      const p = par[v];
      nta[v] = tested[p] ? p : nta[p];
      if (!tested[v]) continue;
      const cp = nta[v] >= 0 ? nta[v] : 0;
      up[v] = cp;
      let l = kids.get(cp); if (!l) kids.set(cp, l = []);
      l.push(v);
    }
    const best = new Int32Array(n);
    for (let v = n - 1; v >= 1; v--) {
      if (!tested[v]) continue;
      let mx = 0;
      const l = kids.get(v);
      if (l) for (let k = 0; k < l.length; k++) if (best[l[k]] > mx) mx = best[l[k]];
      best[v] = D[v] - A[v] + mx;
    }
    let cur = 0;
    const steps = [0];
    for (let guard = 0; guard < 1000; guard++) {
      const l = kids.get(cur);
      if (!l) break;
      let pick = -1;
      for (let k = 0; k < l.length; k++) if (best[l[k]] > 0 && (pick < 0 || best[l[k]] > best[pick])) pick = l[k];
      if (pick < 0) break;
      cur = pick;
      steps.push(cur);
    }
    let facts = 0;
    for (let v = 1; v < n; v++) if (tested[v] && best[v] > 0) facts++;
    return { end: cur, steps: steps, tested: tested, best: best, up: up, kids: kids, facts: facts };
  }

  // ---------------------------------------------------------------- the walk in Prolog
  function atom(id) { return "'" + String(id).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'"; }
  function prologProgram(m, ev, w) {
    const lines = [
      '% MeeStory U ' + MSU.version.VERSION_TAG + ' - My DNA walk on the ' + m.name + ' tree (made from your kit, kept in memory only)',
      '% kit_step(From, Branch, Yes, No, Best): the next branch down that your kit has markers for.',
      '%   Yes / No = how many of the branch\'s markers your kit says yes / no to.',
      '%   Best = Yes - No, plus the best step below it (so one odd marker does not stop the walk).',
      ':- use_module(library(lists)).',
      ':- dynamic(kit_step/5).',
      'walk(B, [B|P]) :- next_step(B, C), !, walk(C, P).',
      'walk(B, [B]).',
      'next_step(B, C) :- findall(S-K, kit_step(B, K, _, _, S), [S0-K0|T]), best_step(T, S0, K0, C).',
      'best_step([], _, K, K).',
      'best_step([S-K|T], S0, K0, C) :- ( S > S0 -> best_step(T, S, K, C) ; best_step(T, S0, K0, C) ).',
      'kit_says_yes(B) :- kit_step(_, B, Y, N, _), Y > N.',
      '',
    ];
    for (let v = 1; v < m.n; v++) {
      if (!w.tested[v] || w.best[v] <= 0) continue;
      lines.push('kit_step(' + atom(m.ids[w.up[v]]) + ', ' + atom(m.ids[v]) + ', ' + ev.D[v] + ', ' + ev.A[v] + ', ' + w.best[v] + ').');
    }
    return lines.join('\n') + '\n';
  }
  async function prologWalk(m, program) {
    const t0 = performance.now();
    const s = await MSU.prolog.scratch(program, PROLOG_LIMIT);
    const ans = await s.query('walk(' + atom(m.ids[0]) + ', _P), member(B, _P)', 2000);
    const ids = ans.map(function (a) { return MSU.trees.unquote(a.B); });
    return { ids: ids, end: ids.length ? ids[ids.length - 1] : '', ms: performance.now() - t0 };
  }

  // ---------------------------------------------------------------- one tree
  async function yRows(opts) {
    if (opts && opts.yMarkers) return opts.yMarkers;
    const set = await MSU.data.ensure('y_snps');
    return set ? set.rows : null;
  }
  function treeName(kind) { return kind === 'y' ? 'Y-DNA' : 'mtDNA'; }
  async function analyzeOne(kit, kind, opts) {
    const m = MSU.trees.model(kind);
    const base = { kind: kind, ok: false, tree: treeName(kind) };
    if (!m) {
      const ds = MSU.sources.get(MSU.trees.DATASET[kind]);
      return Object.assign(base, { reason: 'notree', msg: 'The ' + ds.name + ' is not on this PC yet' + (ds.shipped ? ' (run build-EXE.bat or run.bat).' : ' - it is downloaded once (Sources page).') });
    }
    if (kind === 'y') {
      if (kit.noY) return Object.assign(base, { reason: 'noy', msg: kit.looksFemale
        ? 'No Y-DNA markers in this file - a woman\'s file (only men have a Y chromosome). Your mtDNA result is below; your father\'s line would need a Y test of a man in it (your father, a brother, an uncle on that side).'
        : 'No Y-DNA markers in this file (this kit does not test any, or they were not called). Only the mtDNA result is shown.' });
      if (kit.buildSaid && kit.build !== 37) return Object.assign(base, { reason: 'build', msg: 'This file uses genome build ' + kit.build + '; the Y marker list is for build 37 (hg19), so the Y-DNA result is skipped. The mtDNA result does not depend on the build.' });
      const rows = await yRows(opts);
      if (!rows) return Object.assign(base, { reason: 'nosnps', msg: 'Your Y-DNA result needs the Y marker list (Yleaf, about 10 MB), downloaded once on this PC.' });
    } else if (!kit.mt.size) {
      return Object.assign(base, { reason: 'nomt', msg: 'No mtDNA markers in this file (' + kit.formatName + ' files ' + (kit.format === 'ftdna' ? 'from Family Finder usually have none' : 'sometimes have none') + '). Only the Y-DNA result is shown.' });
    }
    const t0 = performance.now();
    const ev = kind === 'y' ? evidenceY(kit, m, await yRows(opts)) : evidenceMt(kit, m);
    const w = walk(m, ev);
    const end = w.end;
    const line = MSU.trees.walkUp(m, end).reverse(); // root .. end (every branch on the way)
    const yes = [], no = [];
    line.forEach(function (v) { (ev.marks.get(v) || []).forEach(function (mk) { (mk.yes ? yes : no).push(Object.assign({ branch: m.ids[v] }, mk)); }); });
    const lo = end, hi = end + m.size[end];
    let testedBelow = 0, yesBelow = 0, sub = 0;
    for (let v = lo + 1; v < hi; v++) { if (!m.star[v]) sub++; if (w.tested[v]) { testedBelow++; if (ev.D[v] > 0) yesBelow++; } }
    let why;
    if (end === 0) why = 'None of your kit\'s ' + treeName(kind) + ' markers fit a branch well enough to step down from the root.';
    else if (!sub) why = 'This is a tip of the tree - it cannot go deeper.';
    else if (!testedBelow) why = 'Your kit has no markers for the ' + nf(sub) + ' branches under it, so the result stops here. ' +
      (kind === 'y' ? 'Consumer kits test a few hundred Y markers; a full Y test (like Big Y or a Y-700) would go deeper.' : 'Consumer kits test a few thousand mtDNA spots; a full mtDNA sequence would go deeper.');
    else why = 'Your kit has markers for ' + nf(testedBelow) + ' of the ' + nf(sub) + ' branches under it, and they do not fit (they say no' + (yesBelow ? ', or yes and no about equally' : '') + '), so the result stops here.';
    const res = Object.assign(base, {
      ok: true, id: m.ids[end], v: end, depth: m.depth[end], line: line.map(function (v) { return m.ids[v]; }),
      steps: w.steps.map(function (v) { return m.ids[v]; }), yes: yes, no: no, yesCount: yes.length, noCount: no.length,
      used: ev.used, unmapped: ev.unmapped, other: ev.other, tested: w.tested.reduce(function (a, b) { return a + b; }, 0),
      sub: sub, testedBelow: testedBelow, broad: !!sub && !testedBelow, why: why, facts: w.facts, jsMs: performance.now() - t0,
      calls: kind === 'y' ? kit.y.size : kit.mt.size,
      dataset: (MSU.data.entry(MSU.trees.DATASET[kind]).version || ''),
      prolog: { state: 'pending' },
    });
    res.program = prologProgram(m, ev, w);
    return res;
  }

  async function runProlog(r) {
    if (!r || !r.ok || !r.program) return r;
    const m = MSU.trees.model(r.kind);
    if (!MSU.prolog || !window.pl) { r.prolog = { state: 'error', msg: 'the Prolog engine is not loaded' }; return r; }
    try {
      const p = await prologWalk(m, r.program);
      const same = p.end === r.id && p.ids.join('|') === r.steps.join('|');
      r.prolog = { state: same ? 'same' : 'differs', end: p.end, steps: p.ids, ms: p.ms, facts: r.facts };
    } catch (e) {
      r.prolog = { state: 'error', msg: String(e && e.message || e), facts: r.facts };
    }
    return r;
  }

  async function analyze(kit, opts) {
    opts = opts || {};
    const y = await analyzeOne(kit, 'y', opts);
    const mt = await analyzeOne(kit, 'mt', opts);
    if (opts.prolog !== false) { await runProlog(y); await runProlog(mt); }
    return { y: y, mt: mt, file: summary(kit), made: new Date().toISOString() };
  }
  function summary(kit) {
    return { name: kit.name, format: kit.format, formatName: kit.formatName, build: kit.build, buildSaid: kit.buildSaid, rows: kit.rows,
      yCalls: kit.y.size, yRows: kit.yRows, mtCalls: kit.mt.size, mtRows: kit.mtRows, bad: kit.bad, badLines: kit.badLines.slice(),
      looksFemale: kit.looksFemale, noY: kit.noY, ms: kit.ms, bytes: kit.bytes };
  }

  // ================================================================ keeping (only the result), pins
  function brief(r) {
    if (!r || !r.ok) return null;
    return { id: r.id, tree: r.tree, depth: r.depth, yesCount: r.yesCount, noCount: r.noCount, sub: r.sub, testedBelow: r.testedBelow, broad: r.broad,
      decidedBy: r.yes.slice(-SHOW).map(function (x) { return x.name; }), why: r.why, dataset: r.dataset };
  }
  async function loadSaved() {
    try { S.saved = await MSU.store.space(S.space).get(STORE_KIND, STORE_ID); }
    catch (e) { S.saved = null; console.warn('[MSU] My DNA: the saved result could not be read', e); }
    changed();
    return S.saved;
  }
  async function save() {
    if (!S.result) throw new Error('nothing to save - read a file first');
    const rec = { id: STORE_ID, y: brief(S.result.y), mt: brief(S.result.mt),
      file: { formatName: S.result.file.formatName, build: S.result.file.build, rows: S.result.file.rows }, savedAt: new Date().toISOString(),
      note: 'Only the haplogroup result of My DNA (MeeStory U ' + MSU.version.VERSION_TAG + '). The raw DNA file is not kept.' };
    S.saved = await MSU.store.space(S.space).put(STORE_KIND, rec);
    changed();
    return S.saved;
  }
  async function forget() {
    S.kit = null; S.result = null;
    let removed = false;
    try { removed = await MSU.store.space(S.space).remove(STORE_KIND, STORE_ID); }
    catch (e) { console.warn('[MSU] My DNA: could not remove the saved result', e); }
    S.saved = null;
    S.ack = false;
    changed();
    return removed;
  }
  function changed() {
    S.pins = { y: null, mt: null, key: '' };
    MSU.emit('mydna', { live: !!S.result, saved: !!S.saved });
    if (MSU.map && MSU.map.redraw) MSU.map.redraw();
  }
  async function use(kit, opts) {
    S.kit = kit;
    S.result = await analyze(kit, opts);
    changed();
    return S.result;
  }
  function you(kind) {
    const m = MSU.trees.model(kind);
    if (!m) return null;
    const live = S.result && S.result[kind] && S.result[kind].ok ? S.result[kind] : null;
    const r = live || (S.saved && S.saved[kind]) || null;
    if (!r || !r.id) return null;
    const v = m.byId.get(r.id);
    return v === undefined ? null : { kind: kind, id: r.id, v: v, live: !!live };
  }
  // the map pin: the region where most ancient samples of the branch (or the nearest branch above with 3+) were found
  function mapPin(kind) {
    const u = you(kind);
    if (!u) return null;
    const set = MSU.data.get('aadr');
    const rec = set ? MSU.trees.realSamples(kind) : null;
    if (!rec) return null;
    const key = kind + ':' + u.id + ':' + rec.stamp;
    if (S.pins[kind] && S.pins[kind].key === key) return S.pins[kind];
    const m = rec.model;
    let v = u.v;
    while (v > 0 && MSU.trees.branchCount(rec, v) < 3) v = m.parent[v];
    const iLat = set.columns.indexOf('lat'), iLon = set.columns.indexOf('lon');
    const lo = v, hi = v + m.size[v];
    const regs = new Map();
    for (let i = 0; i < rec.node.length; i++) {
      const x = rec.node[i];
      if (x < lo || x >= hi) continue;
      const lat = Number(set.rows[i][iLat]), lon = Number(set.rows[i][iLon]);
      if (set.rows[i][iLat] === null || set.rows[i][iLon] === null || isNaN(lat) || isNaN(lon)) continue;
      const g = MSU.scope.regionOf(lat, lon) || 'other';
      let r = regs.get(g); if (!r) regs.set(g, r = { n: 0, lat: 0, sx: 0, sy: 0 });
      r.n++; r.lat += lat; r.sx += Math.cos(lon * Math.PI / 180); r.sy += Math.sin(lon * Math.PI / 180);
    }
    let best = null, total = 0;
    regs.forEach(function (r, g) { total += r.n; if (!best || r.n > best.r.n) best = { g: g, r: r }; });
    if (!best) { S.pins[kind] = null; return null; }
    const reg = MSU.scope.REGIONS.find(function (x) { return x.id === best.g; });
    const pin = { key: key, kind: kind, id: u.id, at: m.ids[v], same: v === u.v, lat: best.r.lat / best.r.n, lon: Math.atan2(best.r.sy, best.r.sx) * 180 / Math.PI,
      region: reg ? reg.name : 'elsewhere', n: best.r.n, total: total };
    S.pins[kind] = pin;
    return pin;
  }

  // ================================================================ public
  MSU.mydna = {
    KITS: KITS,
    MT_HOT: MT_HOT,
    readFile: readFile,
    parseText: parseText,
    analyze: analyze,
    use: use,
    runProlog: runProlog,
    save: save,
    forget: forget,
    loadSaved: loadSaved,
    you: you,
    mapPin: mapPin,
    kit: function () { return S.kit; },
    result: function () { return S.result; },
    saved: function () { return S.saved; },
    hasAnything: function () { return !!(S.kit || S.result || S.saved); },
    acknowledged: function () { return S.ack; },
    acknowledge: function (on) { S.ack = on !== false; },
    // hooks for the self test (selftest.js): a separate store space, and putting the user's own state back afterwards
    test: {
      walk: walk, evidenceY: evidenceY, evidenceMt: evidenceMt, unzip: unzip, inflate: inflate, prologProgram: prologProgram,
      snapshot: function () { return { kit: S.kit, result: S.result, saved: S.saved, space: S.space, ack: S.ack }; },
      restore: function (snap) { Object.assign(S, snap); changed(); },
      useSpace: function (name) { S.space = name || 'main'; },
      // the Yleaf-format test list (tools\testkits\test_y_markers.tsv) as marker rows
      markerRows: function (text) { return MSU.convert.yleafPositions(text, 'test').rows; },
    },
  };
  MSU.on('data', function () { S.pins = { y: null, mt: null, key: '' }; });
})();
