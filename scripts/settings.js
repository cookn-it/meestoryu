// MeeStory U - settings.js: settings.json in the data folder (website: browser storage).
(function () {
  'use strict';
  const MSU = window.MSU;
  const FILE = 'settings.json';
  const DEFAULTS = {
    theme: 'dark',          // 'dark' | 'light' | 'system'
    palette: 'ember-earth', // see palettes.js
    hueVariations: true,    // lighter / darker shades per level
    splash: true,           // play the splash at start
    lastPage: 'map',
    scope: null,            // see scope.js (null = everything)
    downloadsSkipped: false, // "Skip for now" on the first-run download screen
    map: null,              // map.js: projection, layers, colour by, play speed, year labels, view, pies (null = defaults)
    trees: null,            // treeview.js (v04): kind, view, link (light up on the map), lock, sel (selected branch per tree), stars
    words: null,            // wordsview.js (v05): tab, a / b (language pair), concept, search, sort, label, minConf, source
                            //   (v06 + runs, seed, corrAll, scanSame, scanAny, scanPct, scanOn)
    journey: null,          // journey.js (v06): kind, id, rel (relatedness), minN, minShare
    charts: null,           // charts.js (v07): chart, per (each chart's own options), locked, lockedScope, view
    flows: null,            // journey.js (v10): migration flows - on, kind, rel, minN, minShare
    netpins: null,          // connections.js (v10): the Network's pinned nodes per graph { key: { node id: [x, y] (0..1) } }
    notebook: null,         // notebookview.js (v12): tab, noteId, search, report (title, intro, views, notes, activity, redraw, allSources)
    tourDone: false,        // tour.js (v13): the 5-step first-run tour was finished or skipped
    help: null,             // help.js (v13): tab, find
    sourcesTab: 'datasets', // shell.js (v16): the Sources page's tab - 'datasets' | 'languages' (Get languages)
    languages: null,        // langs.js (v16): { from: 'site' | 'lexibank', site: '' (packs address, empty = the default), installed: [ids] }
  };
  let values = Object.assign({}, DEFAULTS);
  let saveTimer = null;
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  const settings = {
    DEFAULTS: DEFAULTS,
    loadError: null,
    load: async function () {
      try {
        const text = await MSU.host.readText(FILE);
        if (text) {
          const parsed = JSON.parse(text);
          values = Object.assign({}, DEFAULTS, parsed);
        }
      } catch (e) {
        settings.loadError = String(e && e.message || e);
        values = Object.assign({}, DEFAULTS);
      }
      return values;
    },
    get: function (k) { return values[k]; },
    all: function () { return Object.assign({}, values); },
    set: function (k, v) {
      if (values[k] === v) return;
      values[k] = v;
      MSU.emit('setting', { key: k, value: v });
      if (k === 'theme') settings.applyTheme();
      settings.saveSoon();
    },
    saveSoon: function () {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(settings.saveNow, 250);
    },
    saveNow: async function () {
      clearTimeout(saveTimer);
      try { await MSU.host.writeText(FILE, JSON.stringify(values, null, 2)); }
      catch (e) { console.error('[MSU] could not save settings', e); MSU.emit('status', 'Could not save settings: ' + e); }
    },
    resolvedTheme: function () {
      const t = values.theme;
      if (t === 'system') return mq && !mq.matches ? 'light' : 'dark';
      return t === 'light' ? 'light' : 'dark';
    },
    applyTheme: function () {
      document.documentElement.setAttribute('data-theme', settings.resolvedTheme());
      MSU.emit('theme', settings.resolvedTheme());
    },
  };
  if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (values.theme === 'system') settings.applyTheme(); });
  MSU.settings = settings;
})();
