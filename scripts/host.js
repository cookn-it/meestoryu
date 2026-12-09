// MeeStory U - host.js: the only place that knows if we run as the desktop app (Tauri) or as the website.
(function () {
  'use strict';
  const MSU = window.MSU;
  const tauri = window.__TAURI__ && window.__TAURI__.core ? window.__TAURI__.core : null;
  const LS_PREFIX = 'meestoryu:file:';

  function invoke(cmd, args) {
    if (!tauri) return Promise.reject(new Error('not the desktop app'));
    return tauri.invoke(cmd, args || {});
  }
  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { window.localStorage.removeItem(k); } catch (e) { /* nothing */ } }

  // Website: files in a sub folder ("research/...", "datasets/...") live in IndexedDB (big files, no 5 MB limit).
  // Plain names (settings.json, rules.pl) stay in localStorage like in v01.
  const idb = {
    dbp: null,
    open: function () {
      if (idb.dbp) return idb.dbp;
      idb.dbp = new Promise(function (resolve, reject) {
        if (!window.indexedDB) { reject(new Error('this browser has no IndexedDB')); return; }
        const r = window.indexedDB.open('meestoryu', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('files'); };
        r.onsuccess = function () { resolve(r.result); };
        r.onerror = function () { reject(r.error || new Error('IndexedDB would not open')); };
      });
      idb.dbp.catch(function () { idb.dbp = null; });
      return idb.dbp;
    },
    run: async function (mode, fn) {
      const db = await idb.open();
      return new Promise(function (resolve, reject) {
        const tx = db.transaction('files', mode);
        const req = fn(tx.objectStore('files'));
        tx.oncomplete = function () { resolve(req ? req.result : undefined); };
        tx.onerror = function () { reject(tx.error || new Error('IndexedDB error')); };
        tx.onabort = function () { reject(tx.error || new Error('IndexedDB aborted (disk full?)')); };
      });
    },
    get: function (k) { return idb.run('readonly', function (st) { return st.get(k); }); },
    put: function (k, v) { return idb.run('readwrite', function (st) { return st.put(v, k); }); },
    del: function (k) { return idb.run('readwrite', function (st) { return st.delete(k); }); },
    keys: function () { return idb.run('readonly', function (st) { return st.getAllKeys(); }); },
  };
  const inFolder = function (name) { return name.indexOf('/') > 0; };

  const host = {
    ready: false,
    isDesktop: !!tauri,
    kind: tauri ? 'desktop' : 'website',
    cli: { selftest: false, bench: false, debug: false, portable: false, outdir: null },
    dataDir: null,
    reports: {}, // website: report name -> text (for the Save buttons)

    init: async function () {
      if (tauri) {
        host.cli = await invoke('cli_info');
        try { host.dataDir = await invoke('data_dir'); } catch (e) { host.dataDir = null; host.dataDirError = String(e); }
      } else {
        const q = new URLSearchParams(window.location.search);
        const on = function (k) { const v = q.get(k); return v !== null && v !== '0' && v !== 'false'; };
        host.cli = { selftest: on('selftest'), bench: on('selftest') || on('bench'), debug: false, portable: false, outdir: null };
      }
      host.ready = true;
      return host;
    },

    // Where this copy runs, for report headers.
    describe: function () {
      if (!tauri) return 'website (' + (location.protocol === 'file:' ? 'opened from a file' : location.host) + ')';
      return host.cli.debug ? 'desktop, run from source (run.bat)' : 'desktop exe' + (host.cli.portable ? ' (portable)' : ' (installed)');
    },

    // Text files in the app's data folder: "name" or "research/name", "datasets/name", "downloads/name".
    // Website: plain names in local storage, sub folder names in IndexedDB.
    readText: async function (name) {
      if (tauri) return await invoke('read_data_file', { name: name });
      if (inFolder(name)) { const v = await idb.get(LS_PREFIX + name); return v === undefined ? null : v; }
      return lsGet(LS_PREFIX + name);
    },
    writeText: async function (name, text) {
      if (tauri) return await invoke('write_data_file', { name: name, text: text });
      if (inFolder(name)) { await idb.put(LS_PREFIX + name, text); return; }
      if (!lsSet(LS_PREFIX + name, text)) throw new Error('the browser would not save ' + name);
    },
    deleteText: async function (name) {
      if (tauri) return await invoke('delete_data_file', { name: name });
      if (inFolder(name)) { await idb.del(LS_PREFIX + name); return true; }
      lsDel(LS_PREFIX + name);
      return true;
    },
    // file names in a sub folder ("research", "datasets")
    listFiles: async function (folder) {
      if (tauri) return await invoke('list_data_files', { folder: folder });
      const pre = LS_PREFIX + folder + '/';
      return (await idb.keys()).filter(function (k) { return String(k).indexOf(pre) === 0; }).map(function (k) { return String(k).slice(pre.length); }).sort();
    },

    // Download a text file from the internet (first-run downloads). onProgress(received, total|null).
    // Desktop: Rust downloads it into the data folder's downloads\ (no browser limits), then we read it.
    // Website: fetch() - works when the site allows it (CORS); otherwise use "Load file...".
    fetchText: async function (id, url, onProgress) {
      if (tauri) {
        const ev = window.__TAURI__ && window.__TAURI__.event;
        if (!ev || !ev.listen) throw new Error('the desktop event system is not available');
        const name = 'downloads/' + id + '.download';
        let unlisten = null;
        try {
          let finish = null, fail = null;
          const done = new Promise(function (resolve, reject) { finish = resolve; fail = reject; });
          unlisten = await ev.listen('msu-download', function (e) {
            const p = e.payload || {};
            if (p.id !== id) return;
            if (!p.done) { if (onProgress) onProgress(p.received, p.total); return; }
            if (p.error) fail(new Error(p.error)); else { if (onProgress) onProgress(p.received, p.received); finish(); }
          });
          await invoke('download_to_data', { id: id, url: url, name: name });
          await done;
          const text = await invoke('read_data_file', { name: name });
          try { await invoke('delete_data_file', { name: name }); } catch (e) { /* not important */ }
          if (text === null || text === undefined) throw new Error('the download finished but the file is missing');
          return text;
        } finally { if (unlisten) unlisten(); }
      }
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + url);
      const total = Number(r.headers.get('content-length')) || null;
      if (!r.body || !r.body.getReader) return await r.text();
      const reader = r.body.getReader();
      const dec = new TextDecoder('utf-8');
      const parts = [];
      let got = 0;
      for (;;) {
        const step = await reader.read();
        if (step.done) break;
        got += step.value.length;
        parts.push(dec.decode(step.value, { stream: true }));
        if (onProgress) onProgress(got, total);
      }
      parts.push(dec.decode());
      return parts.join('');
    },

    // Save an exported project. Desktop: into Downloads (returns the full path). Website: a browser download.
    saveExport: async function (name, text) {
      if (tauri) return await invoke('save_export', { name: name, text: text });
      host.download(name, text, 'application/json');
      return null;
    },

    // Save a chart picture / table (v07). data = text or a Uint8Array. Desktop: Downloads\MeeStory U charts\ (returns
    // the full path). Website: a browser download (returns null).
    saveFile: async function (name, data, type) {
      if (tauri) {
        const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
        return await invoke('save_chart', { name: name, bytes: Array.from(bytes) });
      }
      const blob = new Blob([data], { type: type || 'application/octet-stream' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      return null;
    },

    // Self test / benchmark reports. Desktop: written to --outdir (or next to the exe). Website: kept for the Save button.
    writeReport: async function (name, text) {
      if (tauri) return await invoke('write_report', { name: name, text: text });
      host.reports[name] = text;
      return null;
    },

    // v13: the website's offline copy (web\sw.js). Only over http(s) - not the desktop app, not a site opened from a file.
    // Returns { on, why }. Never throws: the site works the same without it (only not offline).
    offline: { on: false, why: 'not started', controlled: false },
    registerOffline: async function () {
      const o = host.offline;
      if (tauri) { o.why = 'desktop app (always offline)'; return o; }
      if (!/^https?:$/.test(location.protocol)) { o.why = 'opened from a file (no offline copy needed)'; return o; }
      if (!('serviceWorker' in navigator)) { o.why = 'this browser has no service workers'; return o; }
      try {
        const reg = await navigator.serviceWorker.register('sw.js');
        o.on = true; o.why = 'kept by the browser after the first visit';
        o.controlled = !!navigator.serviceWorker.controller;
        // a new version was put on the site: the next start uses it
        reg.addEventListener('updatefound', function () {
          const w = reg.installing;
          if (w && navigator.serviceWorker.controller) w.addEventListener('statechange', function () {
            if (w.state === 'activated' && MSU.shell) MSU.shell.status('A new version of MeeStory U is on the site - reload the page (F5) to use it.');
          });
        });
      } catch (e) { o.why = 'could not start: ' + (e && e.message || e); }
      return o;
    },

    msSinceStart: async function () {
      if (tauri) { try { return await invoke('ms_since_start'); } catch (e) { /* fall through */ } }
      return performance.now();
    },

    quit: async function (code) {
      if (tauri) { try { await invoke('quit', { code: code | 0 }); } catch (e) { window.close(); } }
    },

    // Website: download a text file (reports get Windows line ends; JSON stays as it is).
    download: function (name, text, type) {
      const blob = new Blob([type ? text : text.replace(/\r?\n/g, '\r\n')], { type: type || 'text/plain' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    },
  };
  MSU.host = host;
})();
