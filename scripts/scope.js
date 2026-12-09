// MeeStory U - scope.js: the ONE scope object every page reads (the scope chip in the top bar).
//   { dataset: 'all' | <sample dataset id>, region: 'all' | <region id>, fromBP: number|null, toBP: number|null,
//     languages: ['japanese', ...], branch: null | { tree: 'y' | 'mt', id: 'D-M174' } }
//   branch (MeeStory U v04) = Scope + Lock from the Trees page: only that haplogroup branch (the Map hides the rest).
// Pages call MSU.scope.get() and listen to MSU.on('scope', ...). Kept in settings.json.
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };

  // Rough boxes, checked in this order (lat / lon in degrees). The map's Shift+click uses regionOf() too.
  const REGIONS = [
    { id: 'all', name: 'Whole world' },
    { id: 'africa', name: 'Africa', test: function (la, lo) { return la >= -36 && la <= 37.5 && lo >= -18 && lo <= 52 && !(la > 12 && lo > 34); } },
    { id: 'west_asia', name: 'West Asia', test: function (la, lo) { return la >= 12 && la <= 43 && lo >= 26 && lo <= 63; } },
    { id: 'europe', name: 'Europe', test: function (la, lo) { return la >= 34 && la <= 72 && lo >= -25 && lo <= 60; } },
    { id: 'south_central_asia', name: 'South + Central Asia', test: function (la, lo) { return la >= 5 && la <= 56 && lo > 60 && lo <= 92; } },
    { id: 'north_asia', name: 'North Asia (Siberia)', test: function (la, lo) { return la > 50 && lo > 60; } },
    { id: 'oceania', name: 'Oceania', test: function (la, lo) { return (la < 0 && lo >= 130) || lo <= -140; } },
    { id: 'east_asia', name: 'East + Southeast Asia', test: function (la, lo) { return la >= -11 && la <= 56 && lo > 92 && lo <= 160; } },
    { id: 'americas', name: 'The Americas', test: function (la, lo) { return lo > -140 && lo < -30; } },
  ];

  function defaults() {
    return { dataset: 'all', region: 'all', fromBP: null, toBP: null, languages: MSU.sources.LANGUAGES.map(function (l) { return l.id; }), branch: null };
  }
  let cur = null;

  function normalise(s) {
    const d = defaults();
    s = Object.assign({}, d, s || {});
    if (!REGIONS.some(function (r) { return r.id === s.region; })) s.region = 'all';
    // v16: a language pack that is set aside (self test) or not read yet (start-up) stays in the scope
    const ids = MSU.langs ? MSU.langs.knownIds() : d.languages;
    s.languages = (Array.isArray(s.languages) ? s.languages : d.languages).filter(function (l, i, a) { return ids.indexOf(l) >= 0 && a.indexOf(l) === i; });
    const n = function (v) { const x = Number(v); return v === null || v === '' || v === undefined || !isFinite(x) || x < 0 ? null : Math.round(x); };
    s.fromBP = n(s.fromBP); s.toBP = n(s.toBP);
    if (s.fromBP !== null && s.toBP !== null && s.toBP > s.fromBP) { const t = s.fromBP; s.fromBP = s.toBP; s.toBP = t; }
    if (s.dataset !== 'all' && !MSU.sources.get(s.dataset)) s.dataset = 'all';
    const b = s.branch;
    const branch = b && (b.tree === 'y' || b.tree === 'mt') && typeof b.id === 'string' && b.id ? { tree: b.tree, id: b.id } : null;
    return { dataset: s.dataset, region: s.region, fromBP: s.fromBP, toBP: s.toBP, languages: s.languages, branch: branch };
  }

  const scope = {
    REGIONS: REGIONS,
    get: function () { if (!cur) cur = normalise(MSU.settings.get('scope')); return JSON.parse(JSON.stringify(cur)); },
    set: function (partial) {
      cur = normalise(Object.assign(scope.get(), partial || {}));
      MSU.settings.set('scope', scope.get());
      MSU.emit('scope', scope.get());
      return scope.get();
    },
    reset: function () { return scope.set(defaults()); },
    defaults: function () { return defaults(); }, // v21: a new PC's first scope (every built-in language, Tagalog too; v22: + Classical Nahuatl)
    isAll: function () { const s = scope.get(), d = defaults(); return JSON.stringify(s) === JSON.stringify(d); },

    regionOf: function (lat, lon) {
      if (lat === null || lon === null || lat === undefined || lon === undefined) return null;
      for (let i = 1; i < REGIONS.length; i++) if (REGIONS[i].test(lat, lon)) return REGIONS[i].id;
      return null;
    },
    inRegion: function (lat, lon) { const s = scope.get(); return s.region === 'all' || scope.regionOf(lat, lon) === s.region; },
    // a sample dated bpLo..bpHi (years before 1950) overlaps the scope's time range
    inTime: function (bpLo, bpHi) {
      const s = scope.get();
      if (s.fromBP === null && s.toBP === null) return true;
      if (bpLo === null || bpLo === undefined) return false;
      const hi = bpHi === null || bpHi === undefined ? bpLo : bpHi;
      return (s.fromBP === null || bpLo <= s.fromBP) && (s.toBP === null || hi >= s.toBP);
    },
    hasLanguage: function (id) { return scope.get().languages.indexOf(id) >= 0; },
    hasDataset: function (id) { const s = scope.get(); return s.dataset === 'all' || s.dataset === id; },

    text: function () {
      const s = scope.get();
      const parts = [];
      if (s.dataset !== 'all') parts.push((MSU.sources.get(s.dataset) || {}).name || s.dataset);
      if (s.region !== 'all') parts.push(REGIONS.find(function (r) { return r.id === s.region; }).name);
      if (s.fromBP !== null || s.toBP !== null) parts.push(fmtBP(s.fromBP, 'any') + ' – ' + fmtBP(s.toBP, 'today'));
      if (s.branch) parts.push((s.branch.tree === 'y' ? 'Y-DNA ' : 'mtDNA ') + s.branch.id);
      const n = s.languages.length;
      const langs = n === MSU.sources.LANGUAGES.length ? n + ' languages'
        : n === 0 ? 'no languages'
          : n <= 2 ? s.languages.map(function (l) { const x = MSU.sources.language(l); return x ? x.name : l; }).join(' + ') : n + ' languages';
      if (!parts.length) return 'Everything · ' + langs;
      return parts.concat([langs]).join(' · ');
    },

    // The pop-over under the scope chip.
    openPopover: function (anchor) {
      const old = MSU.$('#scope-pop');
      if (old) { old.remove(); return; }
      const s = scope.get();
      const pop = el('div', { id: 'scope-pop', class: 'menu scope-pop', role: 'dialog', 'aria-label': 'Scope' });
      pop.appendChild(el('div', { class: 'menu-head' }, 'Scope - what every page looks at'));

      const ds = el('select', { id: 'scope-dataset' }, el('option', { value: 'all' }, 'All datasets'));
      MSU.sources.DATASETS.filter(function (d) { return d.kind === 'table' && d.id !== 'words' && d.id !== 'glottolog'; }).forEach(function (d) {
        ds.appendChild(el('option', { value: d.id }, d.name + (MSU.data && MSU.data.ready(d.id) ? '' : ' (not downloaded yet)')));
      });
      ds.value = s.dataset;
      const rg = el('select', { id: 'scope-region' });
      REGIONS.forEach(function (r) { rg.appendChild(el('option', { value: r.id }, r.name)); });
      rg.value = s.region;
      const from = el('input', { id: 'scope-from', type: 'number', min: '0', step: '100', placeholder: 'any', value: s.fromBP === null ? '' : String(s.fromBP) });
      const to = el('input', { id: 'scope-to', type: 'number', min: '0', step: '100', placeholder: 'today', value: s.toBP === null ? '' : String(s.toBP) });
      // v16: grouped by family (Glottolog's top family); a family name ticks / unticks all of its languages
      const langBox = el('div', { class: 'scope-langs' });
      const fams = MSU.langs ? MSU.langs.families() : [{ family: '', langs: MSU.sources.LANGUAGES }];
      // v18: each family folds open / closed (▸ / ▾) - long lists stay short. Folded by default when there are more than
      // 10 languages and none of the family's is ticked; what you fold is kept (settings "langFold").
      const nAll = fams.reduce(function (n, g) { return n + g.langs.length; }, 0);
      fams.forEach(function (g) {
        const grp = el('div', { class: 'scope-fam' });
        const boxes = [];
        g.langs.forEach(function (l) {
          const cb = el('input', { type: 'checkbox', 'data-lang': l.id });
          cb.checked = s.languages.indexOf(l.id) >= 0;
          boxes.push(cb);
          grp.appendChild(el('label', { class: 'check' }, cb, l.name + (MSU.langs && MSU.langs.isShort(l.id) ? ' (short)' : '')));
        });
        if (fams.length > 1) {
          const count = el('span', { class: 'muted scope-famcount' });
          const upd = function () { count.textContent = boxes.filter(function (b) { return b.checked; }).length + ' of ' + boxes.length; };
          upd();
          grp.addEventListener('change', upd);
          const nameBtn = el('button', { class: 'linkbtn scope-famname', type: 'button', title: 'Tick or untick all of ' + g.family,
            onclick: function () { const on = !boxes.every(function (b) { return b.checked; }); boxes.forEach(function (b) { b.checked = on; }); upd(); apply(); } }, g.family);
          const def = nAll > 10 && !boxes.some(function (b) { return b.checked; });
          langBox.appendChild(MSU.langpick ? MSU.langpick.foldHead('scope', g.family, def, grp, count, nameBtn) : nameBtn);
        }
        langBox.appendChild(grp);
      });
      if (MSU.langsview) {
        langBox.appendChild(el('button', { class: 'btn small', type: 'button', style: 'margin-top:6px', onclick: function () { pop.remove(); MSU.langsview.open(); } }, '＋ Get languages'));
      }
      const apply = function () {
        scope.set({
          branch: scope.get().branch,
          dataset: ds.value, region: rg.value, fromBP: from.value, toBP: to.value,
          languages: MSU.$$('input[data-lang]', pop).filter(function (c) { return c.checked; }).map(function (c) { return c.dataset.lang; }),
        });
      };
      [ds, rg, from, to].forEach(function (x) { x.addEventListener('change', apply); });
      langBox.addEventListener('change', apply);

      const br = el('div', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' });
      if (s.branch) {
        br.appendChild(el('button', { class: 'chip on small', title: 'Open it on the Trees page', onclick: function () { pop.remove(); if (MSU.treeview) MSU.treeview.show(s.branch.tree, s.branch.id); } },
          (s.branch.tree === 'y' ? 'Y-DNA ' : 'mtDNA ') + s.branch.id));
        br.appendChild(el('button', { class: 'btn small', id: 'scope-branch-clear', onclick: function () { scope.set({ branch: null }); pop.remove(); scope.openPopover(anchor); } }, 'Clear'));
      } else br.appendChild(el('span', { class: 'muted' }, 'none - pick one on the Trees page (Use as scope)'));
      pop.appendChild(el('div', { class: 'scope-grid' },
        el('label', null, 'Branch'), br,
        el('label', { for: 'scope-dataset' }, 'Samples'), ds,
        el('label', { for: 'scope-region' }, 'Region'), rg,
        el('label', { for: 'scope-from' }, 'Time (years BP)'), el('div', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' }, from, el('span', { class: 'muted' }, 'to'), to),
        el('label', null, 'Languages'), langBox));
      pop.appendChild(el('p', { class: 'muted', style: 'font-size:12px;margin:8px 2px' },
        'BP = years before 1950. Regions are rough boxes. On the Map: Shift+click a place = its region; the time slider sets the time range.'));
      pop.appendChild(el('div', { class: 'row', style: 'justify-content:flex-end' },
        el('button', { class: 'btn', onclick: function () { scope.reset(); pop.remove(); scope.openPopover(anchor); } }, 'Reset'),
        el('button', { class: 'btn primary', onclick: function () { apply(); close(); } }, 'Done')));

      const r = anchor.getBoundingClientRect();
      pop.style.top = (r.bottom + 4) + 'px';
      pop.style.left = Math.max(8, Math.min(window.innerWidth - 420, r.left)) + 'px';
      document.body.appendChild(pop);
      ds.focus();
      const close = function (ev) {
        if (ev && ev.type === 'keydown' && ev.key !== 'Escape') return;
        if (ev && ev.type === 'mousedown' && (pop.contains(ev.target) || anchor.contains(ev.target))) return;
        pop.remove();
        document.removeEventListener('mousedown', close, true);
        document.removeEventListener('keydown', close, true);
      };
      document.addEventListener('mousedown', close, true);
      document.addEventListener('keydown', close, true);
    },
  };

  function fmtBP(v, none) { return v === null ? none : v.toLocaleString('en-US') + ' BP'; }

  MSU.scope = scope;
})();
