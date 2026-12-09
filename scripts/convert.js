// MeeStory U - convert.js: turns each source's raw files into MeeStory U's one data format.
// Shared by tools\fetch_sources.js (Node, on E's PC) and the app (first-run downloads, "Load file...").
//
// The one data format (data\<dataset>.json):
//   { format: "meestory-data", formatVersion: 1, id, kind: "table" | "tree" | "topojson",
//     columns: [...], rows: [[...], ...], skippedCount, skipped: [{ row, reason }] (first 500),
//     sourceVersion, made }
//   tree   = a table with "id" and "parent" columns (the root has parent "").
//   topojson = also has "topology" (the map shapes); rows = one per country.
// Bad source rows are never dropped silently: they go to "skipped" with the reason.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.MSU = root.MSU || {}; root.MSU.convert = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const FORMAT = 'meestory-data';
  const FORMAT_VERSION = 1;
  const SKIP_KEEP = 500;

  function nowIso() { return new Date().toISOString(); }

  function newSet(id, kind, columns, sourceVersion) {
    const set = { format: FORMAT, formatVersion: FORMAT_VERSION, id: id, kind: kind, columns: columns, rows: [],
      skippedCount: 0, skipped: [], sourceVersion: sourceVersion || '', made: nowIso() };
    set.skip = function (row, reason) {
      set.skippedCount++;
      if (set.skipped.length < SKIP_KEEP) set.skipped.push({ row: row, reason: reason });
    };
    return set;
  }
  // The object that is saved (without the helper function).
  function finish(set) {
    const out = {};
    Object.keys(set).forEach(function (k) { if (typeof set[k] !== 'function') out[k] = set[k]; });
    return out;
  }

  // ---------------------------------------------------------------- CSV / TSV
  // RFC 4180 CSV: quoted fields, "" inside quotes, new lines inside quotes. Strips a UTF-8 BOM.
  // Uses slices (not one character at a time) so the 50 MB ASJP file parses quickly.
  // onRow(array, index) - optional: rows are handed over one by one instead of kept (saves memory).
  function parseCSV(text, onRow) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    const rows = [];
    let count = 0;
    const n = text.length;
    let row = [];
    let i = 0;
    const toDelim = function (j) {
      while (j < n) { const d = text.charCodeAt(j); if (d === 44 || d === 10 || d === 13) break; j++; }
      return j;
    };
    while (i < n) {
      if (text.charCodeAt(i) === 34) { // quoted field
        let val = '';
        i++;
        while (i < n) {
          const q = text.indexOf('"', i);
          if (q < 0) { val += text.slice(i); i = n; break; }
          val += text.slice(i, q);
          if (text.charCodeAt(q + 1) === 34) { val += '"'; i = q + 2; continue; }
          i = q + 1;
          break;
        }
        const j = toDelim(i); // (lenient: text between the closing quote and the comma is kept)
        if (j > i) val += text.slice(i, j);
        i = j;
        row.push(val);
      } else {
        const j = toDelim(i);
        row.push(text.slice(i, j));
        i = j;
      }
      if (i >= n) break;
      const c = text.charCodeAt(i);
      if (c === 44) { i++; if (i >= n) row.push(''); continue; }
      if (c === 13) { i++; if (i < n && text.charCodeAt(i) === 10) i++; }
      else i++; // \n
      if (onRow) onRow(row, count++); else rows.push(row);
      row = [];
    }
    if (row.length) { if (onRow) onRow(row, count++); else rows.push(row); }
    return rows;
  }

  // CSV with a header row -> { header, rows: [object, ...] }
  // keep(array, col) - optional: only rows it says yes to become objects (saves memory on big files).
  function csvObjects(text, keep) {
    let header = [];
    const col = function (name) { return header.indexOf(name); };
    const rows = [];
    parseCSV(text, function (a, r) {
      if (r === 0) { header = a.map(function (h) { return h.trim(); }); return; }
      if (a.length === 1 && a[0] === '') return;
      if (keep && !keep(a, col)) return;
      const o = {};
      for (let c = 0; c < header.length; c++) o[header[c]] = a[c] === undefined ? '' : a[c];
      o.__line = r + 1;
      o.__cols = a.length;
      rows.push(o);
    });
    return { header: header, rows: rows };
  }

  function parseTSV(text) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    return text.split('\n').map(function (l) { return l.replace(/\r$/, '').split('\t'); });
  }

  function num(v) {
    if (v === null || v === undefined) return null;
    const s = String(v).trim();
    if (s === '' || s === '..' || s === '-' || /^n\/?a$/i.test(s)) return null;
    const x = Number(s);
    return isFinite(x) ? x : NaN;
  }
  function missing(v) {
    const s = String(v === undefined || v === null ? '' : v).trim();
    return s === '' || s === '..' || /^n\/a/i.test(s) || /^na$/i.test(s);
  }
  function clean(v) { return missing(v) ? '' : String(v).trim(); }

  // ---------------------------------------------------------------- Glottolog (cldf/languages.csv)
  function glottolog(languagesCsv, sourceVersion) {
    const t = csvObjects(languagesCsv);
    const set = newSet('glottolog', 'table', ['glottocode', 'name', 'level', 'family', 'parent', 'macroarea', 'lat', 'lon', 'iso', 'countries'], sourceVersion);
    t.rows.forEach(function (r) {
      const id = (r.Glottocode || r.ID || '').trim();
      if (!/^[a-z0-9]{4}\d{4}$/.test(id)) { set.skip(r.__line, 'no valid Glottocode (' + id + ')'); return; }
      const lat = num(r.Latitude), lon = num(r.Longitude);
      if ((lat !== null && (isNaN(lat) || lat < -90 || lat > 90)) || (lon !== null && (isNaN(lon) || lon < -180 || lon > 180))) {
        set.skip(r.__line, id + ': bad coordinates ' + r.Latitude + ', ' + r.Longitude); return;
      }
      set.rows.push([id, r.Name || '', r.Level || '', r.Family_ID || '', r.Language_ID || '', r.Macroarea || '',
        lat === null ? null : Math.round(lat * 10000) / 10000, lon === null ? null : Math.round(lon * 10000) / 10000,
        r.ISO639P3code || '', r.Countries || '']);
    });
    return finish(set);
  }

  // ---------------------------------------------------------------- word lists (Lexibank CLDF)
  // Segments like "d ú/u u" -> the part after "/" is the cleaned sound: "duu"
  function segmentsToIpa(seg) {
    if (!seg) return '';
    return String(seg).trim().split(/\s+/).map(function (s) {
      if (s === '+' || s === '_') return ' ';
      const k = s.indexOf('/');
      return k >= 0 ? s.slice(k + 1) : s;
    }).join('').replace(/\s+/g, ' ').trim();
  }
  // true when the text has letters outside the Latin / IPA ranges (Hebrew, kana, kanji ...; v18: + Korean Hangul)
  function hasNonLatinScript(s) { return /[Ͱ-ϿЀ-ӿ֐-׿؀-ۿ぀-ヿ㐀-鿿豈-﫿가-힯ᄀ-ᇿ㄰-㆏]/.test(s || ''); }

  // parts: [{ id, langs: ['japanese', ...], primary, primaryFor, version, languagesCsv, parametersCsv, formsCsv, ipa (v22: 'segments' = the IPA is in Segments) }]
  // languages: MSU.sources.LANGUAGES
  // v17: a part may carry borrowingsCsv (WOLD's borrowings.csv): then the words get one more column, borrowed_from =
  // "French: colline" (the language the word was taken from + its word there; "?" when WOLD is not sure).
  function borrowedFrom(csv) {
    const by = {};
    if (!csv) return by;
    csvObjects(csv).rows.forEach(function (r) {
      const id = (r.Target_Form_ID || '').trim(), from = (r.Source_languoid || '').trim();
      if (!id || !from || by[id]) return;
      const word = (r.Source_word || '').trim();
      by[id] = from + (word ? ': ' + word : '') + (/^no$/i.test((r.Source_certain || '').trim()) ? ' (?)' : '');
    });
    return by;
  }
  function words(parts, languages, sourceVersion) {
    const withFrom = parts.some(function (p) { return !!p.borrowingsCsv; });
    const set = newSet('words', 'table',
      ['lang', 'glottocode', 'concepticon', 'concept', 'gloss', 'form', 'ipa', 'asjp', 'script', 'borrowed', 'source', 'doculect', 'primary'].concat(withFrom ? ['borrowed_from'] : []), sourceVersion);
    const byGlotto = {};
    languages.forEach(function (l) { byGlotto[l.glottocode] = l; });
    parts.forEach(function (p) {
      const langs = csvObjects(p.languagesCsv).rows;
      const params = {};
      csvObjects(p.parametersCsv).rows.forEach(function (r) { params[r.ID] = r; });
      // which doculects (Language_ID) belong to our languages
      const docs = {}; // Language_ID -> our language
      // v18: a part may name its doculects (the list's own Language_IDs): Lee & Hasegawa's Ryukyuan lists carry dialect
      // Glottocodes, ABVD has several lists of one language - the catalog says which one to take
      const own = Array.isArray(p.doculects) && p.doculects.length ? languages.find(function (l) { return p.langs.indexOf(l.id) >= 0; }) : null;
      langs.forEach(function (r) {
        if (own) { if (p.doculects.indexOf(String(r.ID).trim()) >= 0) docs[r.ID] = own; return; }
        const L = byGlotto[(r.Glottocode || '').trim()];
        if (L && p.langs.indexOf(L.id) >= 0) docs[r.ID] = L;
      });
      const forms = csvObjects(p.formsCsv, function (a, col) { return !!docs[a[col('Language_ID')]]; }).rows;
      const from = borrowedFrom(p.borrowingsCsv);
      // ASJP has several doculects per language: keep the one with the most words (ties: the shortest name)
      let keepDoc = null;
      if (p.id === 'asjp') {
        const count = {};
        forms.forEach(function (r) { count[r.Language_ID] = (count[r.Language_ID] || 0) + 1; });
        keepDoc = {};
        Object.keys(count).forEach(function (d) {
          const L = docs[d].id;
          const cur = keepDoc[L];
          if (!cur || count[d] > count[cur] || (count[d] === count[cur] && d.length < cur.length)) keepDoc[L] = d;
        });
      }
      forms.forEach(function (r) {
        const L = docs[r.Language_ID];
        if (keepDoc && keepDoc[L.id] !== r.Language_ID) return; // another ASJP doculect of the same language (not an error)
        const value = (r.Value || '').trim();
        const form = (r.Form || '').trim();
        if ((!value && !form) || value === '-' || value === '?') { set.skip(p.id + ':' + r.__line, (r.ID || '?') + ': empty form'); return; }
        const par = params[r.Parameter_ID] || {};
        const gloss = String(r.gloss_in_source || r.gloss || par.Name || '').replace(/^\*/, '').trim();
        const isAsjp = p.id === 'asjp';
        // v22: a list whose Form is its own spelling but whose Segments are IPA (Uto-Aztecan: Classical Nahuatl c = ts,
        // š = ʃ; TuLeD; the WOLD lists of the Americas) - the catalog / sources.js part says ipa: "segments"
        const segIpa = p.ipa === 'segments' ? segmentsToIpa(r.Segments) : '';
        const script = r.original_script ? String(r.original_script).trim() : (hasNonLatinScript(value) ? value : '');
        const primary = p.primary || (p.primaryFor || []).indexOf(L.id) >= 0;
        const row = [
          L.id, L.glottocode, par.Concepticon_ID || '', par.Concepticon_Gloss || '', gloss,
          value || form,
          isAsjp ? segmentsToIpa(r.Segments) : segIpa || (form && !hasNonLatinScript(form) ? form : segmentsToIpa(r.Segments)),
          isAsjp ? form : '',
          script,
          clean(r.Borrowed),
          p.id + (p.version ? ' ' + p.version : ''),
          r.Language_ID,
          primary,
        ];
        if (withFrom) row.push(from[r.ID] || '');
        set.rows.push(row);
      });
    });
    return finish(set);
  }

  // ---------------------------------------------------------------- PhyloTree XML (Haplogrep tree.xml)
  function xmlText(s) {
    return String(s).replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  }
  function phylotreeXml(xml, sourceVersion) {
    const set = newSet('mt_tree', 'tree', ['id', 'parent', 'mutations'], sourceVersion);
    const re = /<haplogroup\s+name\s*=\s*"([^"]*)"[^>]*>|<\/haplogroup\s*>|<poly>([^<]*)<\/poly>/g;
    const stack = []; // { id, row } (row = null when skipped)
    const seen = {};
    let m, n = 0;
    while ((m = re.exec(xml)) !== null) {
      if (m[0].charAt(1) === '/') { stack.pop(); continue; }
      if (m[2] !== undefined) {
        const top = stack[stack.length - 1];
        if (top && top.row) top.row[2] = (top.row[2] ? top.row[2] + ' ' : '') + xmlText(m[2]).trim();
        continue;
      }
      n++;
      const id = xmlText(m[1]).trim();
      const parent = stack.length ? stack[stack.length - 1].id : '';
      if (!id) { set.skip('haplogroup ' + n, 'no name'); stack.push({ id: parent, row: null }); continue; }
      if (seen[id]) { set.skip('haplogroup ' + n, id + ': name used twice'); stack.push({ id: id, row: null }); continue; }
      seen[id] = true;
      const row = [id, parent, ''];
      set.rows.push(row);
      stack.push({ id: id, row: row });
    }
    return finish(set);
  }

  // ---------------------------------------------------------------- YFull YTree (current_tree.json)
  function yfullJson(text, sourceVersion) {
    const set = newSet('y_tree', 'tree', ['id', 'parent', 'snps', 'snp_count', 'formed', 'tmrca'], sourceVersion);
    const rootNode = JSON.parse(text);
    const seen = {};
    const ageOf = function (v) { const x = num(v); return x === null || isNaN(x) ? null : x; };
    const stack = [{ node: rootNode, parent: '', depth: 0 }];
    let n = 0;
    while (stack.length) {
      const it = stack.pop();
      const nd = it.node || {};
      n++;
      let id = String(nd.id === undefined || nd.id === null ? '' : nd.id).trim();
      if (it.depth === 0 && !id) id = 'Y-Adam';
      let keepId = id;
      if (!id) { set.skip('node ' + n, 'no id (child of ' + it.parent + ')'); keepId = it.parent; }
      else if (seen[id]) { set.skip('node ' + n, id + ': id used twice'); keepId = id; }
      else {
        seen[id] = true;
        const groups = String(nd.snps || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        const shortNames = groups.slice(0, 3).map(function (g) { return g.split('/')[0].trim(); });
        set.rows.push([id, it.parent, shortNames.join(', ') + (groups.length > 3 ? ', ...' : ''), groups.length, ageOf(nd.formed), ageOf(nd.tmrca)]);
      }
      const kids = Array.isArray(nd.children) ? nd.children : [];
      for (let k = kids.length - 1; k >= 0; k--) stack.push({ node: kids[k], parent: keepId, depth: it.depth + 1 });
    }
    return finish(set);
  }

  // ---------------------------------------------------------------- Yleaf positions (v11, My DNA)
  // Tab-separated, no header: chr, SNP name, YFull branch, position (hg19), 'A->G', ancestral base, derived base.
  // Only single-base SNPs are kept (an insertion / deletion cannot be read from a consumer kit).
  function yleafPositions(text, sourceVersion) {
    const set = newSet('y_snps', 'table', ['pos', 'name', 'node', 'anc', 'der'], sourceVersion);
    const n = text.length;
    let i = text.charCodeAt(0) === 0xFEFF ? 1 : 0, line = 0;
    while (i < n) {
      let j = text.indexOf('\n', i);
      if (j < 0) j = n;
      let s = text.slice(i, j);
      i = j + 1;
      line++;
      if (s.charCodeAt(s.length - 1) === 13) s = s.slice(0, -1);
      if (!s || s.charAt(0) === '#' || !s.trim()) continue;
      const f = s.split('\t');
      if (f.length < 7) { set.skip('line ' + line, 'fewer than 7 columns'); continue; }
      const posText = f[3].trim(), anc = f[5].trim().toUpperCase(), der = f[6].trim().toUpperCase(), node = f[2].trim();
      if (!/^\d+$/.test(posText)) { set.skip('line ' + line, 'position is not a number: ' + posText); continue; }
      if (!/^[ACGT]$/.test(anc) || !/^[ACGT]$/.test(der) || anc === der) { set.skip('line ' + line, f[1] + ': not a one-base SNP (' + f[5] + ' -> ' + f[6] + ')'); continue; }
      if (!node) { set.skip('line ' + line, f[1] + ': no branch'); continue; }
      set.rows.push([Number(posText), f[1].trim(), node, anc, der]);
    }
    return finish(set);
  }

  // ---------------------------------------------------------------- AADR .anno (tab-separated)
  function findCol(header, tests) {
    for (const t of tests) {
      for (let i = 0; i < header.length; i++) if (t.test(header[i])) return i;
    }
    return -1;
  }
  function aadrAnno(text, sourceVersion) {
    const lines = parseTSV(text);
    const header = (lines[0] || []).map(function (h) { return h.trim(); });
    const col = {
      id: findCol(header, [/^Genetic ID/i, /^Version ID/i, /^Instance ID/i]),
      group: findCol(header, [/^Group ID/i, /^Group Label/i, /^Group/i]),
      locality: findCol(header, [/^Locality/i]),
      country: findCol(header, [/^Political Entity/i, /^Country/i]),
      lat: findCol(header, [/^Lat/i]),
      lon: findCol(header, [/^Long/i]),
      mean: findCol(header, [/Date mean in BP/i, /^Date mean/i]),
      sd: findCol(header, [/Date standard deviation/i]),
      y: findCol(header, [/^Y haplogroup.*terminal mutation/i, /^Y haplogroup/i]),
      yIsogg: findCol(header, [/^Y haplogroup.*ISOGG/i]),
      mt: findCol(header, [/^mtDNA haplogroup/i, /mtDNA haplogroup/i]),
      pub: findCol(header, [/^Publication/i]),
    };
    if (col.id < 0 || col.lat < 0 || col.lon < 0 || col.mean < 0) {
      throw new Error('this does not look like an AADR .anno file (missing columns: ' +
        ['id', 'lat', 'lon', 'mean'].filter(function (k) { return col[k] < 0; }).join(', ') + ')');
    }
    if (col.yIsogg === col.y) col.yIsogg = -1;
    const set = newSet('aadr', 'table', ['id', 'group', 'locality', 'country', 'lat', 'lon', 'bp', 'bp_lo', 'bp_hi', 'y', 'y_isogg', 'mt', 'publication', 'modern'], sourceVersion);
    const get = function (a, i) { return i >= 0 && i < a.length ? a[i] : ''; };
    const seen = {};
    for (let r = 1; r < lines.length; r++) {
      const a = lines[r];
      if (a.length === 1 && a[0].trim() === '') continue;
      const line = r + 1;
      if (a.length < Math.ceil(header.length / 2)) { set.skip(line, 'only ' + a.length + ' of ' + header.length + ' columns'); continue; }
      const id = clean(get(a, col.id));
      if (!id) { set.skip(line, 'no Genetic ID'); continue; }
      if (seen[id]) { set.skip(line, id + ': id used twice'); continue; }
      const lat = num(get(a, col.lat)), lon = num(get(a, col.lon));
      if ((lat !== null && (isNaN(lat) || lat < -90 || lat > 90)) || (lon !== null && (isNaN(lon) || lon < -180 || lon > 180))) {
        set.skip(line, id + ': bad coordinates ' + get(a, col.lat) + ', ' + get(a, col.lon)); continue;
      }
      const mean = num(get(a, col.mean));
      if (mean !== null && (isNaN(mean) || mean < 0)) { set.skip(line, id + ': bad date ' + get(a, col.mean)); continue; }
      let sd = num(get(a, col.sd));
      if (sd === null || isNaN(sd) || sd < 0) sd = 0;
      seen[id] = true;
      set.rows.push([
        id, clean(get(a, col.group)), clean(get(a, col.locality)), clean(get(a, col.country)),
        lat, lon,
        mean, mean === null ? null : Math.max(0, Math.round(mean - 2 * sd)), mean === null ? null : Math.round(mean + 2 * sd),
        clean(get(a, col.y)), clean(get(a, col.yIsogg)), clean(get(a, col.mt)), clean(get(a, col.pub)),
        mean === 0,
      ]);
    }
    return finish(set);
  }

  // Harvard Dataverse dataset listing (api/datasets/:persistentId) -> the .anno file to download
  function dataverseAnno(jsonText, server) {
    const j = JSON.parse(jsonText);
    const v = j && j.data && j.data.latestVersion;
    if (!v || !Array.isArray(v.files)) throw new Error('Dataverse did not list the files');
    const files = v.files.map(function (f) {
      const d = f.dataFile || {};
      return { id: d.id, name: d.originalFileName || d.filename || f.label || '', size: d.originalFileSize || d.filesize || 0, tabular: /\.tab$/i.test(d.filename || '') };
    });
    const tests = [/1240k_public\.anno$/i, /1240K.*\.anno$/i, /_HO_public\.anno$/i, /\.anno$/i];
    let pick = null;
    for (const t of tests) { pick = files.find(function (f) { return t.test(f.name); }); if (pick) break; }
    if (!pick) throw new Error('no .anno file in the Dataverse listing (' + files.length + ' files)');
    const version = (v.versionNumber !== undefined ? v.versionNumber + '.' + (v.versionMinorNumber || 0) : '') + (pick.name ? ' (' + pick.name + ')' : '');
    return {
      url: server.replace(/\/$/, '') + '/api/access/datafile/' + pick.id + (pick.tabular ? '?format=original' : ''),
      name: pick.name, size: pick.size, version: 'Dataverse version ' + version, date: (v.releaseTime || '').slice(0, 10),
    };
  }

  // ---------------------------------------------------------------- world-atlas countries-110m.json
  function worldTopo(text, sourceVersion) {
    const topo = JSON.parse(text);
    const set = newSet('world', 'topojson', ['id', 'name'], sourceVersion);
    const geoms = (topo.objects && topo.objects.countries && topo.objects.countries.geometries) || [];
    geoms.forEach(function (g, i) {
      const name = g.properties && g.properties.name;
      if (!name) { set.skip(i + 1, 'country without a name'); return; }
      set.rows.push([g.id === undefined ? '' : String(g.id), name]);
    });
    const out = finish(set);
    out.topology = topo;
    return out;
  }

  // ---------------------------------------------------------------- v14: the "What happened" events list
  // Source: tools\data_src\events.json (MeeStory U's own text, one event per line). "when" is
  //   "bp 70000-50000" (years before 1950, older first) or "y -1000--930" / "y 1100-1500" (calendar years, minus = BC).
  // Out: bp_from (older end) >= bp_to (younger end), both in years BP (negative = after 1950).
  const EVENT_KINDS = ['migration', 'people', 'languages', 'climate', 'history'];
  const EVENT_SURE = ['well', 'estimate', 'debated'];
  const EVENT_REGIONS = ['all', 'africa', 'west_asia', 'europe', 'south_central_asia', 'north_asia', 'east_asia', 'oceania', 'americas'];
  function yearToBp(y) { return y > 0 ? 1950 - y : 1949 - y; } // 1 BC = year 0 does not exist: -1000 -> 2949 BP (= 1000 BC on the map)
  function parseWhen(when) {
    const s = String(when || '').trim();
    let m = /^bp\s+(\d+)(?:\s*-\s*(\d+))?$/i.exec(s);
    if (m) {
      const a = Number(m[1]), b = m[2] === undefined ? a : Number(m[2]);
      return { from: Math.max(a, b), to: Math.min(a, b) };
    }
    m = /^y\s+(-?\d+)(?:-(-?\d+))?$/i.exec(s);
    if (m) {
      const a = yearToBp(Number(m[1])), b = m[2] === undefined ? a : yearToBp(Number(m[2]));
      return { from: Math.max(a, b), to: Math.min(a, b) };
    }
    return null;
  }
  // text = the source file (JSON). Returns a 'table' dataset.
  function events(text, sourceVersion) {
    let j;
    try { j = JSON.parse(text); } catch (e) { throw new Error('the events list is not valid JSON: ' + e.message); }
    if (!j || j.format !== 'meestory-events-source' || !Array.isArray(j.events)) throw new Error('not a MeeStory U events list (format meestory-events-source)');
    const set = newSet('events', 'table', ['id', 'bp_from', 'bp_to', 'lat', 'lon', 'place', 'region', 'kind', 'sure', 'rank', 'title', 'text', 'source', 'url'], sourceVersion);
    const seen = {};
    j.events.forEach(function (ev, i) {
      const where = (ev && ev.id) || ('event ' + (i + 1));
      if (!ev || typeof ev !== 'object') { set.skip(where, 'not an object'); return; }
      const id = String(ev.id || '').trim();
      if (!/^[a-z0-9][a-z0-9_-]{0,60}$/.test(id)) { set.skip(where, 'id missing or not lowercase letters / digits / -'); return; }
      if (seen[id]) { set.skip(where, 'id used twice'); return; }
      const w = parseWhen(ev.when);
      if (!w) { set.skip(where, 'when "' + ev.when + '" not understood (use "bp 7000-5000" or "y -1000" / "y 1100-1500")'); return; }
      const lat = Number(ev.lat), lon = Number(ev.lon);
      if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) { set.skip(where, 'lat / lon missing or out of range'); return; }
      if (EVENT_KINDS.indexOf(ev.kind) < 0) { set.skip(where, 'kind must be one of ' + EVENT_KINDS.join(', ')); return; }
      if (EVENT_SURE.indexOf(ev.sure) < 0) { set.skip(where, 'sure must be one of ' + EVENT_SURE.join(', ')); return; }
      const region = EVENT_REGIONS.indexOf(ev.region) >= 0 ? ev.region : 'all';
      const rank = [1, 2, 3].indexOf(Number(ev.rank)) >= 0 ? Number(ev.rank) : 2;
      const title = String(ev.title || '').trim(), body = String(ev.text || '').trim(), src = String(ev.source || '').trim(), url = String(ev.url || '').trim();
      if (!title || !body) { set.skip(where, 'title or text missing'); return; }
      if (!src || !/^https?:\/\//.test(url)) { set.skip(where, 'every event needs a source and a link (http...)'); return; }
      seen[id] = true;
      set.rows.push([id, w.from, w.to, lat, lon, String(ev.place || ''), region, ev.kind, ev.sure, rank, title, body, src, url]);
    });
    // oldest first
    set.rows.sort(function (a, b) { return b[1] - a[1] || b[2] - a[2]; });
    return finish(set);
  }

  // ---------------------------------------------------------------- v16: language packs
  // A pack = one downloadable language: its description + its words (the same columns as words.json) + where they came
  // from. Made by tools\make_packs.js (packs on the website) or by the app itself from the raw Lexibank files.
  //   { format: "meestory-pack", formatVersion: 1, id, language: { description }, columns, rows, skippedCount, skipped,
  //     words, concepts, short, sources: [{ id, name, repo, version, url, licence, licenceUrl, citation }],
  //     sourceVersion, made, by, font: null | { family, licence, woff2 (base64) } | v18: { family, licence, parts: [{ file, range, woff2 }] } (a CJK font in pieces) }
  const PACK_FORMAT = 'meestory-pack';
  const SHORT_CONCEPTS = 100; // fewer meanings than this = a short list (ASJP's 40 words): the chance check is weak
  const WORD_COLS = ['lang', 'glottocode', 'concepticon', 'concept', 'gloss', 'form', 'ipa', 'asjp', 'script', 'borrowed', 'source', 'doculect', 'primary'];
  // the description as it is kept in the pack (the catalog's build fields left out)
  function packDescription(desc) {
    const out = {};
    Object.keys(desc || {}).forEach(function (k) { if (['from', 'approxWords', 'fontFile'].indexOf(k) < 0) out[k] = desc[k]; });
    out.format = 'meestory-language';
    out.formatVersion = 1;
    return out;
  }
  function conceptCount(rows) {
    const seen = new Set();
    rows.forEach(function (r) { seen.add(r[2] ? 'c' + r[2] : 'g:' + String(r[3] || r[4] || '').toLowerCase().trim()); });
    return seen.size;
  }
  // desc = a catalog entry (web\data\languages\catalog.json); parts = [{ id, name, repo, version, url, licence, licenceUrl,
  // citation, primary, languagesCsv, parametersCsv, formsCsv, borrowingsCsv (v17, optional) }]; opts = { by, font }
  function pack(desc, parts, opts) {
    opts = opts || {};
    if (!desc || !desc.id || !desc.glottocode) throw new Error('the language description has no id / glottocode');
    const version = parts.map(function (p) { return p.name + ' ' + (p.version || 'master'); }).join('; ');
    const fromOf = {}; // v18: the catalog's doculects per part
    (desc.from || []).forEach(function (f) { if (f && f.part) fromOf[f.part] = f; });
    const ws = words(parts.map(function (p) {
      const f = fromOf[p.id] || {};
      return Object.assign({}, p, { langs: [desc.id], primary: !!p.primary, primaryFor: [], doculects: p.doculects || f.doculects || null, ipa: p.ipa || f.ipa || '' }); // v22: + ipa
    }), [{ id: desc.id, glottocode: desc.glottocode }], version);
    if (!ws.rows.length) throw new Error('no words for ' + desc.name + ' (Glottocode ' + desc.glottocode + ') in ' + parts.map(function (p) { return p.name; }).join(', '));
    // v18: Mandarin - a roman column (pinyin with tone marks). opts.roman(script) = a better reader (tools\make_packs.js uses
    // the pinyin-pro library); else WOLD's own pinyin, and for the other words the syllables WOLD gives each character.
    if (desc.romanize === 'pinyin') addPinyin(ws, opts.roman || null);
    const concepts = conceptCount(ws.rows);
    return {
      format: PACK_FORMAT, formatVersion: 1, id: desc.id, language: packDescription(desc),
      columns: ws.columns, rows: ws.rows, skippedCount: ws.skippedCount, skipped: ws.skipped,
      words: ws.rows.length, concepts: concepts, short: concepts < SHORT_CONCEPTS,
      sources: parts.map(function (p) {
        return { id: p.id, name: p.name, repo: p.repo || '', version: p.version || '', url: p.url || (p.repo ? 'https://github.com/' + p.repo : ''),
          licence: p.licence || '', licenceUrl: p.licenceUrl || '', citation: p.citation || '' };
      }),
      sourceVersion: version, made: nowIso(), by: opts.by || '', font: opts.font || null,
    };
  }
  // ---------------------------------------------------------------- v18: pinyin
  // 'shi4jie4' -> 'shìjiè' (tone numbers -> tone marks; 5 or no number = the neutral tone, no mark; v / u: = ü)
  const MARKS = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', 'ü': 'ǖǘǚǜ' };
  function pinyinSyllable(syl, tone) {
    syl = syl.replace(/u:|v/g, 'ü');
    const t = Number(tone);
    if (!(t >= 1 && t <= 4)) return syl;
    let at = -1;
    const lo = syl.toLowerCase();
    if (lo.indexOf('a') >= 0) at = lo.indexOf('a');
    else if (lo.indexOf('e') >= 0) at = lo.indexOf('e');
    else if (lo.indexOf('ou') >= 0) at = lo.indexOf('o');
    else { for (let i = lo.length - 1; i >= 0; i--) if ('iouü'.indexOf(lo.charAt(i)) >= 0) { at = i; break; } }
    if (at < 0) return syl;
    const v = lo.charAt(at);
    return syl.slice(0, at) + MARKS[v].charAt(t - 1) + syl.slice(at + 1);
  }
  function pinyinMarks(text) {
    return String(text || '').replace(/([a-zA-ZüÜ:]+?)([1-5])|([a-zA-ZüÜ:]+)/g, function (all, a, t, b) { return b !== undefined ? b.replace(/u:|v/g, 'ü') : pinyinSyllable(a, t); });
  }
  function isHan(ch) { return /[㐀-鿿豈-﫿]/.test(ch); }
  function hanOf(s) { return Array.from(String(s || '').split('(')[0]).filter(isHan); }
  // WOLD's words: character -> its most common syllable (only words where characters and syllables line up one to one)
  function learnPinyin(ws) {
    const ci = function (c) { return ws.columns.indexOf(c); };
    const iForm = ci('form'), iScript = ci('script'), iSrc = ci('source');
    const by = new Map();
    ws.rows.forEach(function (r) {
      if (!/^wold/.test(String(r[iSrc] || ''))) return;
      const han = hanOf(r[iScript]);
      const syl = String(r[iForm] || '').toLowerCase().match(/[a-zü:v]+[1-5]?/g) || [];
      if (!han.length || han.length !== syl.length) return;
      han.forEach(function (ch, k) { let m = by.get(ch); if (!m) { m = new Map(); by.set(ch, m); } m.set(syl[k], (m.get(syl[k]) || 0) + 1); });
    });
    const best = new Map();
    by.forEach(function (m, ch) { let top = '', n = -1; m.forEach(function (c, y) { if (c > n) { n = c; top = y; } }); best.set(ch, top); });
    return best;
  }
  function addPinyin(ws, reader) {
    const iForm = ws.columns.indexOf('form'), iScript = ws.columns.indexOf('script'), iSrc = ws.columns.indexOf('source');
    const table = learnPinyin(ws);
    ws.columns = ws.columns.concat(['roman']);
    ws.rows.forEach(function (r) {
      let ro = '';
      if (/^wold/.test(String(r[iSrc] || '')) && /[a-z]/i.test(r[iForm] || '')) ro = pinyinMarks(r[iForm]); // WOLD writes pinyin with numbers
      else {
        const script = r[iScript] || (hanOf(r[iForm]).length ? r[iForm] : '');
        if (reader && script) { try { ro = String(reader(script) || ''); } catch (e) { ro = ''; } }
        if (!ro && script) {
          const han = hanOf(script);
          const sy = han.map(function (ch) { return table.get(ch) || ''; });
          ro = han.length && sy.every(Boolean) ? pinyinMarks(sy.join('')) : '';
        }
      }
      r.push(ro);
    });
  }

  // null = a good pack; otherwise what is wrong (wantId: the language it should be)
  function checkPack(p, wantId) {
    if (!p || p.format !== PACK_FORMAT) return 'not a MeeStory U language pack';
    if (p.formatVersion !== 1) return 'pack format ' + p.formatVersion + ' is newer than this MeeStory U - update the app';
    const L = p.language;
    if (!L || !L.id || L.id !== p.id || !L.name) return 'the pack has no language description';
    if (!/^[a-z][a-z0-9_]{1,40}$/.test(p.id)) return 'bad language id "' + p.id + '"';
    if (wantId && p.id !== wantId) return 'this pack is ' + p.id + ', not ' + wantId;
    if (!Array.isArray(p.columns) || WORD_COLS.some(function (c) { return p.columns.indexOf(c) < 0; })) return 'the word columns are missing';
    if (!Array.isArray(p.rows) || !p.rows.length) return 'the pack has no words';
    const li = p.columns.indexOf('lang');
    if (p.rows.some(function (r) { return !Array.isArray(r) || r[li] !== p.id; })) return 'some words belong to another language';
    if (L.typing && Array.isArray(L.typing.replace)) {
      for (const x of L.typing.replace) { try { new RegExp(x[0], 'g'); } catch (e) { return 'a typing rule is broken: ' + x[0]; } }
    }
    return null;
  }

  // ---------------------------------------------------------------- checks on a loaded dataset
  function check(set) {
    if (!set || set.format !== FORMAT) return 'not a MeeStory U data file';
    if (!Array.isArray(set.columns) || !Array.isArray(set.rows)) return 'no columns / rows';
    if (set.kind === 'tree') {
      const ip = set.columns.indexOf('parent');
      const roots = set.rows.filter(function (r) { return r[ip] === ''; }).length;
      if (roots !== 1) return 'tree has ' + roots + ' roots (want 1)';
    }
    return null;
  }

  // ---------------------------------------------------------------- SHA-256
  // Node: crypto module. Browser: crypto.subtle, or the small JS version below (e.g. if subtle is not offered).
  function utf8(text) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
    return Buffer.from(text, 'utf8');
  }
  function hex(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return s;
  }
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256Js(bytes) {
    const len = bytes.length;
    const total = ((len + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(total);
    buf.set(bytes);
    buf[len] = 0x80;
    const bitsHi = Math.floor(len / 0x20000000), bitsLo = (len << 3) >>> 0;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, bitsHi);
    dv.setUint32(total - 4, bitsLo);
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const W = new Uint32Array(64);
    const rotr = function (x, n) { return (x >>> n) | (x << (32 - n)); };
    for (let off = 0; off < total; off += 64) {
      for (let t = 0; t < 16; t++) W[t] = dv.getUint32(off + t * 4);
      for (let t = 16; t < 64; t++) {
        const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
        const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let t = 0; t < 64; t++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    const out = new Uint8Array(32);
    const odv = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) odv.setUint32(i * 4, H[i]);
    return hex(out);
  }
  // text (string) -> Promise<hex>
  async function sha256Hex(text) {
    if (typeof process !== 'undefined' && process.versions && process.versions.node && typeof require === 'function') {
      return require('crypto').createHash('sha256').update(text, 'utf8').digest('hex');
    }
    const bytes = utf8(text);
    try {
      if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
        return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
      }
    } catch (e) { /* fall back to the JS version */ }
    return sha256Js(bytes);
  }

  // Rows as objects (for pages that prefer names over column numbers).
  function objects(set) {
    const cols = set.columns;
    return set.rows.map(function (r) { const o = {}; for (let i = 0; i < cols.length; i++) o[cols[i]] = r[i]; return o; });
  }

  return {
    FORMAT: FORMAT, FORMAT_VERSION: FORMAT_VERSION,
    parseCSV: parseCSV, csvObjects: csvObjects, parseTSV: parseTSV, segmentsToIpa: segmentsToIpa,
    glottolog: glottolog, words: words, phylotreeXml: phylotreeXml, yfullJson: yfullJson, yleafPositions: yleafPositions,
    aadrAnno: aadrAnno, dataverseAnno: dataverseAnno, worldTopo: worldTopo,
    events: events, parseWhen: parseWhen, yearToBp: yearToBp, EVENT_KINDS: EVENT_KINDS, EVENT_SURE: EVENT_SURE, // v14
    check: check, objects: objects, sha256Hex: sha256Hex, sha256Js: sha256Js,
    pack: pack, checkPack: checkPack, packDescription: packDescription, PACK_FORMAT: PACK_FORMAT, SHORT_CONCEPTS: SHORT_CONCEPTS, WORD_COLS: WORD_COLS, // v16
    borrowedFrom: borrowedFrom, // v17
    pinyinMarks: pinyinMarks, learnPinyin: learnPinyin, // v18
  };
});
