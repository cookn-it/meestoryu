// MeeStory U - data.js: loads the datasets (one data format, see convert.js) and keeps them in memory.
//   shipped datasets      web\data\<file>  (website opened from a file: web\data\js\<name>.js copies)
//   first-run downloads   data folder\datasets\<file> + datasets\local.json (website: IndexedDB)
// Every page asks MSU.data.get(id) and reads MSU.scope for what to show.
(function () {
  'use strict';
  const MSU = window.MSU;
  const LOCAL_FILE = 'datasets/local.json';
  const scriptLoads = {};

  // website opened from a file: load web\data\js\<name>.js once, which fills window.MSU_DATA_FILES
  function loadScript(file) {
    if (scriptLoads[file]) return scriptLoads[file];
    scriptLoads[file] = new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = 'data/js/' + file.replace(/\.json$/, '.js');
      s.onload = function () { resolve(); };
      s.onerror = function () { delete scriptLoads[file]; reject(new Error('data/js/' + file.replace(/\.json$/, '.js') + ' is missing')); };
      document.head.appendChild(s);
    });
    return scriptLoads[file];
  }

  async function shippedText(file) {
    const fromScript = function () { return window.MSU_DATA_FILES && window.MSU_DATA_FILES[file]; };
    if (fromScript()) return fromScript();
    if (location.protocol !== 'file:') {
      try {
        // v13: 'no-cache' = the browser asks the site if the file changed (a quick 304) instead of downloading it again
        const r = await fetch('data/' + file, { cache: 'no-cache' });
        if (r.ok) return await r.text();
      } catch (e) { /* try the script copy */ }
    }
    try { await loadScript(file); } catch (e) { /* reported below */ }
    if (fromScript()) return fromScript();
    throw new Error('web\\data\\' + file + ' is missing - run build-EXE.bat or run.bat (they fetch the datasets), or node tools\\fetch_sources.js');
  }

  const data = {
    manifest: null,
    manifestError: null,
    local: { format: 'meestory-local', datasets: {} }, // records of the first-run downloads
    sets: {},     // id -> dataset (columns, rows ...)
    status: {},   // id -> 'ready' | 'missing' | 'error' | 'ondisk' (v11: a lazy dataset that is downloaded but not loaded yet)
    errors: {},   // id -> message
    loadMs: 0,

    // Registry entry + manifest entry (+ the local download record) for one dataset.
    entry: function (id) {
      const reg = MSU.sources.get(id) || { id: id };
      const man = data.manifest && (data.manifest.datasets || []).find(function (d) { return d.id === id; });
      const out = Object.assign({}, reg, man || {});
      if (!reg.shipped && data.local.datasets[id]) Object.assign(out, data.local.datasets[id]);
      return out;
    },
    list: function () { return MSU.sources.DATASETS.map(function (d) { return data.entry(d.id); }); },

    loadManifest: async function () {
      data.manifestError = null;
      try {
        data.manifest = JSON.parse(await shippedText('manifest.json'));
        if (data.manifest.format !== 'meestory-manifest') throw new Error('web\\data\\manifest.json is not a MeeStory U manifest');
      } catch (e) {
        data.manifest = null;
        data.manifestError = String(e && e.message || e);
      }
      try {
        const t = await MSU.host.readText(LOCAL_FILE);
        if (t) { const j = JSON.parse(t); if (j && j.datasets) data.local = j; }
      } catch (e) { console.warn('[MSU] datasets/local.json could not be read', e); }
      return data.manifest;
    },

    // The raw text of a dataset file (shipped or downloaded). null = not there.
    readText: async function (id) {
      const reg = MSU.sources.get(id);
      if (!reg) throw new Error('unknown dataset ' + id);
      if (reg.shipped) return await shippedText(reg.file);
      return await MSU.host.readText('datasets/' + reg.file);
    },

    // pre = (v13) the text already read by loadAll: { text } or { error }
    load: async function (id, pre) {
      const reg = MSU.sources.get(id);
      delete data.errors[id];
      try {
        if (reg.shipped && !data.manifest) throw new Error(data.manifestError || 'no manifest');
        if (pre && pre.error) throw pre.error;
        const text = pre ? pre.text : await data.readText(id);
        if (text === null || text === undefined) { data.status[id] = 'missing'; delete data.sets[id]; return null; }
        const set = JSON.parse(text);
        const problem = MSU.convert.check(set);
        if (problem) throw new Error(problem);
        data.sets[id] = set;
        data.status[id] = 'ready';
        return set;
      } catch (e) {
        delete data.sets[id];
        data.status[id] = reg.shipped && /missing/.test(String(e && e.message)) ? 'missing' : 'error';
        data.errors[id] = String(e && e.message || e);
        return null;
      }
    },

    loadAll: async function () {
      const t0 = performance.now();
      await data.loadManifest();
      // v13: every file is read at the same time (disk / IndexedDB / the website's server), then parsed one by one in
      // the usual order - on the website the downloads no longer wait for each other.
      const eager = MSU.sources.DATASETS.filter(function (d) { return !d.lazy; });
      const reads = eager.map(function (d) {
        if (d.shipped && !data.manifest) return Promise.resolve(null); // load() reports the missing manifest
        return data.readText(d.id).then(function (t) { return { text: t }; }, function (e) { return { error: e }; });
      });
      const texts = await Promise.all(reads);
      data.readMs = performance.now() - t0;
      for (const d of MSU.sources.DATASETS) {
        // v11: a lazy dataset (only My DNA uses it) is loaded when it is asked for - MSU.data.ensure(id)
        if (d.lazy) {
          if (!data.sets[d.id]) { delete data.errors[d.id]; data.status[d.id] = data.local.datasets[d.id] ? 'ondisk' : 'missing'; }
          continue; // (already loaded: kept as it is)
        }
        await data.load(d.id, texts[eager.indexOf(d)] || undefined);
      }
      data.loadMs = performance.now() - t0;
      MSU.emit('data', { all: true });
      return data.sets;
    },

    // v11: load a lazy dataset now (if it is on this PC). Returns the dataset or null.
    ensure: async function (id) {
      if (data.sets[id]) return data.sets[id];
      return await data.load(id);
    },
    get: function (id) { return data.sets[id] || null; },
    ready: function (id) { return data.status[id] === 'ready'; },
    col: function (id, name) { const s = data.sets[id]; return s ? s.columns.indexOf(name) : -1; },
    objects: function (id) { const s = data.sets[id]; return s ? MSU.convert.objects(s) : []; },
    rowCount: function (id) { const s = data.sets[id]; return s ? s.rows.length : 0; },

    // first-run datasets that are not on this PC yet
    missingFirstRun: function () {
      // (v11: a lazy dataset is offered where it is needed - My DNA - not at start-up)
      return MSU.sources.DATASETS.filter(function (d) { return !d.shipped && !d.lazy && data.status[d.id] !== 'ready'; });
    },

    // Save a first-run download (already converted) and use it right away.
    // res = { set, version, date, sourceUrl }
    saveDownloaded: async function (id, res) {
      const reg = MSU.sources.get(id);
      const problem = MSU.convert.check(res.set);
      if (problem) throw new Error(problem);
      const rows = res.set.rows.length;
      if (rows < reg.expect.min || rows > reg.expect.max) {
        throw new Error(rows + ' rows - expected ' + reg.expect.min + ' to ' + reg.expect.max + '. Is this the right file?');
      }
      const text = JSON.stringify(res.set);
      const sha = await MSU.convert.sha256Hex(text);
      await MSU.host.writeText('datasets/' + reg.file, text);
      data.local.datasets[id] = {
        version: res.version || '', date: res.date || '', sourceUrl: res.sourceUrl || '', sha256: sha,
        rows: rows, skipped: res.set.skippedCount || 0, downloaded: new Date().toISOString().slice(0, 10), how: res.how || 'download',
      };
      await MSU.host.writeText(LOCAL_FILE, JSON.stringify(data.local, null, 2));
      data.sets[id] = JSON.parse(text);
      data.status[id] = 'ready';
      delete data.errors[id];
      MSU.emit('data', { id: id });
      return data.local.datasets[id];
    },

    // SHA-256 check of one dataset file against the manifest (shipped) or local.json (downloaded).
    verify: async function (id) {
      const e = data.entry(id);
      const text = await data.readText(id);
      if (text === null || text === undefined) return { ok: false, missing: true };
      const got = await MSU.convert.sha256Hex(text);
      return { ok: !!e.sha256 && got === e.sha256, want: e.sha256, got: got };
    },

    // Helpers for the five languages.
    wordCount: function (lang) {
      const s = data.sets.words;
      if (!s) return 0;
      const i = s.columns.indexOf('lang');
      let n = 0;
      for (const r of s.rows) if (r[i] === lang) n++;
      return n;
    },
    glottolog: function (glottocode) {
      const s = data.sets.glottolog;
      if (!s) return null;
      if (!s._index) { s._index = {}; s.rows.forEach(function (r, k) { s._index[r[0]] = k; }); }
      const k = s._index[glottocode];
      if (k === undefined) return null;
      const o = {};
      s.columns.forEach(function (c, j) { o[c] = s.rows[k][j]; });
      return o;
    },
  };
  MSU.data = data;
})();
