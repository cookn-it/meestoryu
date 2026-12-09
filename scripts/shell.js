// MeeStory U - shell.js: the app window - left bar, top bar (scope chip, Chart Palette menu, theme), pages, status bar.
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };

  // Simple line icons (24x24)
  const ICONS = {
    map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
    trees: '<circle cx="12" cy="4.5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="12" cy="19" r="2"/><circle cx="19" cy="19" r="2"/><path d="M12 6.5v6M5 17v-4.5h14V17M12 12.5V17"/>',
    words: '<path d="M4 6h9M8.5 6v12M15 10h6M18 10v8"/><path d="M3 21l3-3M21 4l-3 3"/>',
    charts: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5V12l6 6"/><circle cx="12" cy="12" r="3"/>',
    mydna: '<path d="M7 2c0 6.5 10 6.5 10 13 0 3-1.2 5-2 7"/><path d="M17 2c0 6.5-10 6.5-10 13 0 3 1.2 5 2 7"/><path d="M8.6 6h6.8M7.4 17.5h9.2M9.6 11.6h4.8"/>',
    notebook: '<path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z"/><path d="M6 3v18M9.5 8h5M9.5 12h5"/><path d="M4 7h3M4 11h3M4 15h3"/>',
    sources: '<path d="M4 19V5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2 2 2 0 0 0 2 2h12"/><path d="M9 8h6M9 12h4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.6-.9 1.2-1.8-.5-1-.2-2.2 1.3-2.2H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="14.5" cy="7" r="1.2"/><circle cx="17" cy="11" r="1.2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    scope: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.2a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.8v.7"/><circle cx="12" cy="17" r=".6"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  };
  function icon(name, cls) {
    const span = document.createElement('span');
    span.innerHTML = '<svg viewBox="0 0 24 24" class="' + (cls || '') + '" aria-hidden="true">' + ICONS[name] + '</svg>';
    return span.firstChild;
  }

  // The pages. "coming" = the version that fills the page (from ROADMAP.md).
  const PAGES = [
    { id: 'map', label: 'Map', title: 'Map', what: 'The world map: ancient DNA samples and languages, with a time slider, migration flows and sample density.' },
    { id: 'trees', label: 'Trees', title: 'Haplogroup Trees', what: 'Y-DNA and mtDNA haplogroup trees, linked to the map.' },
    { id: 'words', label: 'Words', title: 'Words', what: 'Word lists, the claim editor, scripts and sound classes.' },
    { id: 'charts', label: 'Charts', title: 'Charts', what: 'Compare charts (v07); sunburst, treemap, icicle, circle packing, donut, waffle, Sankey and Venn (v08); across time, heatmap, ancestry bars, PCA and the chance histogram (v09); chord, arc, network and genes vs languages (v10).' },
    { id: 'mydna', label: 'My DNA', title: 'My DNA', what: 'Load your own raw DNA file (it stays on this PC): your Y-DNA and mtDNA haplogroups, the markers that decided them, and a \'You\' pin on the tree, the map and the sunburst.' },
    { id: 'notebook', label: 'Notebook', title: 'Notebook', what: 'Your research notebook (notes linked to words, claims, samples, branches and charts), saved views, your research days and reports.' },
    { id: 'sources', label: 'Sources', title: 'Sources', what: 'Every dataset MeeStory U uses, with its licence, citation, row count and date.' },
    { id: 'settings', label: 'Settings', title: 'Settings' },
    { id: 'help', label: 'Help', title: 'Help & About', what: 'How MeeStory U works, the keyboard keys, the tour, and About + credits.' }, // v13
  ];

  const shell = {
    PAGES: PAGES,
    current: null,

    build: function () {
      buildLeftbar();
      buildTopbar();
      buildPages();
      buildStatusbar();
      MSU.on('palette', function () { refreshPaletteBits(); });
      MSU.on('theme', function () { refreshThemeButton(); });
      MSU.on('status', function (t) { shell.status(t); });
      MSU.on('prolog', refreshStatus);
      MSU.on('data', function () { refreshStatus(); if (shell.current === 'sources') renderSources(); });
      MSU.on('scope', refreshScopeChip);
      MSU.on('store', function () { if (shell.current === 'settings') refreshResearch(); });
      const start = MSU.settings.get('lastPage');
      shell.open(PAGES.some(function (p) { return p.id === start; }) ? start : 'map');
      refreshPaletteBits();
      refreshThemeButton();
      refreshStatus();
      refreshScopeChip();
    },

    open: function (id) {
      const page = PAGES.find(function (p) { return p.id === id; });
      if (!page) return false;
      MSU.$$('.page').forEach(function (s) { s.classList.toggle('active', s.dataset.page === id); });
      MSU.$$('.navbtn').forEach(function (b) {
        const on = b.dataset.page === id;
        b.classList.toggle('active', on);
        if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      });
      MSU.$('#page-title').textContent = page.title;
      shell.current = id;
      MSU.settings.set('lastPage', id);
      if (id === 'settings') { refreshSettingsPage(); refreshResearch(); }
      if (id === 'sources') renderSources();
      MSU.emit('page', id);
      return true;
    },

    status: function (text) {
      const s = MSU.$('#status-text');
      if (s) s.textContent = text;
    },

    // v1.0: the MeeStory U menu under the logo. Up / Down move, Enter picks, Escape closes. Exit only on the desktop app.
    appMenuItems: function () {
      const items = [
        { id: 'about', label: 'About MeeStory U', key: '', run: function () { shell.open('help'); if (MSU.help) MSU.help.tab('about'); } },
        { id: 'help', label: 'Help', key: 'F1', run: function () { shell.open('help'); if (MSU.help) MSU.help.tab('help'); } },
        { id: 'keys', label: 'Keyboard keys', key: '', run: function () { shell.open('help'); if (MSU.help) MSU.help.tab('keys'); } },
        { id: 'tour', label: 'Take the tour', key: '', run: function () { if (MSU.tour) MSU.tour.start(); } },
        { sep: true },
        { id: 'settings', label: 'Settings', key: 'Alt+8', run: function () { shell.open('settings'); } },
        { id: 'export', label: 'Export project…', key: '', run: function () { exportProject(); } },
      ];
      if (MSU.host.isDesktop) items.push({ sep: true }, { id: 'exit', label: 'Exit', key: 'Alt+F4', run: function () { MSU.host.quit(0); } });
      return items;
    },
    toggleAppMenu: function (anchor) {
      const old = MSU.$('#app-menu');
      // v1.0b: closing by a second click must also take the key + mouse listeners away (they ate every Up / Down key after)
      if (old) { if (shell._appMenuDone) shell._appMenuDone(); else { old.remove(); anchor.setAttribute('aria-expanded', 'false'); } return; }
      const menu = el('div', { id: 'app-menu', class: 'menu app-menu', role: 'menu', 'aria-label': 'MeeStory U menu' },
        el('div', { class: 'menu-head' }, MSU.fullName));
      const done = function () {
        menu.remove(); anchor.setAttribute('aria-expanded', 'false');
        document.removeEventListener('mousedown', close, true);
        document.removeEventListener('keydown', close, true);
        if (shell._appMenuDone === done) shell._appMenuDone = null;
      };
      shell._appMenuDone = done;
      shell.appMenuItems().forEach(function (it) {
        if (it.sep) { menu.appendChild(el('div', { class: 'menu-sep', role: 'separator' })); return; }
        menu.appendChild(el('button', { class: 'menu-item', role: 'menuitem', 'data-item': it.id, 'aria-keyshortcuts': it.key || null,
          onclick: function () { done(); it.run(); } },
          el('span', { class: 'tick' }, ''), el('span', null, it.label), el('span', { class: 'muted menu-key' }, it.key)));
      });
      const r = anchor.getBoundingClientRect();
      menu.style.top = r.top + 'px';
      menu.style.left = (r.right + 6) + 'px';
      document.body.appendChild(menu);
      anchor.setAttribute('aria-expanded', 'true');
      const btns = function () { return MSU.$$('#app-menu .menu-item'); };
      if (btns()[0]) btns()[0].focus();
      function close(ev) {
        // v1.0b: if the menu is gone some other way, just let go - never keep eating keys
        if (!menu.isConnected) { done(); return; }
        if (ev.type === 'keydown') {
          if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && menu.contains(document.activeElement)) {
            const b = btns(), i = b.indexOf(document.activeElement);
            const j = ev.key === 'ArrowDown' ? (i + 1) % b.length : (i - 1 + b.length) % b.length;
            if (b[j]) b[j].focus();
            ev.preventDefault(); ev.stopPropagation(); return;
          }
          if (ev.key !== 'Escape') return;
          ev.preventDefault(); ev.stopPropagation();
          done(); anchor.focus(); return;
        }
        if (ev.type === 'mousedown' && (menu.contains(ev.target) || anchor.contains(ev.target))) return;
        done();
      }
      document.addEventListener('mousedown', close, true);
      document.addEventListener('keydown', close, true);
    },

    // Chart Palette drop-down (like FolderSizes)
    togglePaletteMenu: function (anchor) {
      const old = MSU.$('#palette-menu');
      if (old) { old.remove(); return; }
      const menu = el('div', { id: 'palette-menu', class: 'menu', role: 'menu' }, el('div', { class: 'menu-head' }, 'Chart Palette'));
      const cur = MSU.palettes.current().id;
      MSU.palettes.list.forEach(function (p) {
        const item = el('button', { class: 'menu-item', role: 'menuitemradio', 'aria-checked': String(p.id === cur), 'data-pal': p.id,
          onclick: function () { MSU.palettes.set(p.id); menu.remove(); anchor.focus(); } },
          el('span', { class: 'tick' }, p.id === cur ? '✓' : ''), el('span', null, p.name), MSU.palettes.swatchStrip(p));
        menu.appendChild(item);
      });
      const r = anchor.getBoundingClientRect();
      menu.style.top = (r.bottom + 4) + 'px';
      menu.style.left = Math.max(8, Math.min(window.innerWidth - 320, r.left)) + 'px';
      document.body.appendChild(menu);
      const first = menu.querySelector('[aria-checked="true"]') || menu.querySelector('.menu-item');
      if (first) first.focus();
      const close = function (ev) {
        if (ev.type === 'keydown' && ev.key !== 'Escape') return;
        if (ev.type === 'mousedown' && (menu.contains(ev.target) || anchor.contains(ev.target))) return;
        menu.remove();
        document.removeEventListener('mousedown', close, true);
        document.removeEventListener('keydown', close, true);
      };
      document.addEventListener('mousedown', close, true);
      document.addEventListener('keydown', close, true);
    },
  };

  function buildLeftbar() {
    const bar = MSU.$('#leftbar');
    bar.innerHTML = '';
    // v1.0: the logo is a button - click it for the MeeStory U menu (About, Help, tour, Settings, Export, Exit)
    const brand = el('button', { class: 'brand', id: 'app-menu-btn', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': 'MeeStory U menu',
      title: MSU.fullName + ' - menu', onclick: function () { shell.toggleAppMenu(brand); } },
      el('img', { src: 'favicon.png', alt: '' }), el('span', null, 'MeeStory U'), el('span', { class: 'brand-caret', 'aria-hidden': 'true' }, '▾'));
    bar.appendChild(brand);
    PAGES.forEach(function (p) {
      if (p.id === 'settings') bar.appendChild(el('div', { class: 'leftbar-spacer' }));
      const k = PAGES.indexOf(p) + 1;
      const key = p.id === 'help' ? 'F1' : k <= 9 ? 'Alt+' + k : '';
      const b = el('button', { class: 'navbtn', 'data-page': p.id, title: p.title + (key ? '  (' + key + ')' : ''), 'aria-keyshortcuts': key || null,
        onclick: function () { shell.open(p.id); } }, icon(p.id), el('span', null, p.label));
      bar.appendChild(b);
    });
  }

  function buildTopbar() {
    const bar = MSU.$('#topbar');
    bar.innerHTML = '';
    bar.appendChild(el('div', { id: 'page-title' }, ''));
    // Scope chip: every page reads one scope (dataset, region, time range, languages) - scope.js
    const chip = el('button', { id: 'scope-chip', class: 'chip', 'aria-haspopup': 'dialog', title: 'What every page is looking at - click to change',
      onclick: function () { MSU.scope.openPopover(chip); } },
      icon('scope'), el('span', { class: 'chip-label' }, 'Scope'), el('span', { id: 'scope-text' }, ''));
    bar.appendChild(chip);
    bar.appendChild(el('div', { class: 'topbar-spacer' }));
    // v12: saved views (the page, scope, chart, options and palette in one click)
    const viewsBtn = el('button', { id: 'views-btn', class: 'tbtn', 'aria-haspopup': 'menu', title: 'Saved views: save what you see, bring it back in one click',
      onclick: function () { MSU.views.menu(viewsBtn); } }, icon('star'), el('span', null, 'Views'));
    bar.appendChild(viewsBtn);
    if (MSU.glow) bar.appendChild(MSU.glow.button()); // v18: ✦ Glow - what glows now
    const palBtn = el('button', { id: 'palette-btn', class: 'tbtn', 'aria-haspopup': 'menu', title: 'Chart Palette',
      onclick: function () { shell.togglePaletteMenu(palBtn); } }, icon('palette'), el('span', { id: 'palette-name' }, ''), el('span', { id: 'palette-strip' }));
    bar.appendChild(palBtn);
    bar.appendChild(el('button', { id: 'theme-btn', class: 'tbtn', title: 'Light / dark',
      onclick: function () { MSU.settings.set('theme', MSU.settings.resolvedTheme() === 'dark' ? 'light' : 'dark'); refreshSettingsPage(); } }));
  }

  function buildPages() {
    const host = MSU.$('#pages');
    host.innerHTML = '';
    PAGES.forEach(function (p) {
      const sec = el('section', { class: 'page', 'data-page': p.id, 'aria-label': p.title });
      if (p.id === 'map') { MSU.map.build(sec); host.appendChild(sec); return; } // full-window map (map.js), title in the top bar
      if (p.id === 'trees') { MSU.treeview.build(sec); host.appendChild(sec); return; } // full-window trees (treeview.js, v04)
      if (p.id === 'words') { MSU.wordsview.build(sec); host.appendChild(sec); return; } // full-window words (wordsview.js, v05)
      if (p.id === 'charts') { MSU.charts.build(sec); host.appendChild(sec); return; } // full-window charts (charts.js, v07)
      if (p.id === 'mydna') { MSU.mydnaview.build(sec); host.appendChild(sec); return; } // My DNA (mydnaview.js, v11)
      if (p.id === 'notebook') { MSU.notebookview.build(sec); host.appendChild(sec); return; } // Notebook (notebookview.js, v12)
      if (p.id === 'help') { MSU.help.build(sec); host.appendChild(sec); return; } // Help & About (help.js, v13)
      sec.appendChild(el('h1', null, p.title));
      if (p.id === 'settings') buildSettings(sec);
      else if (p.id === 'sources') { sec.appendChild(el('p', { class: 'lead' }, p.what)); sec.appendChild(el('div', { id: 'sources-body' })); }
      else {
        sec.appendChild(el('p', { class: 'lead' }, p.what));
        const card = el('div', { class: 'empty-card' }, icon(p.id, 'big'),
          el('div', null, el('div', { class: 'when' }, 'Coming in MeeStory U ' + p.coming), el('div', { class: 'what' }, p.what)));
        sec.appendChild(card);
      }
      host.appendChild(sec);
    });
  }

  function buildSettings(sec) {
    sec.appendChild(el('p', { class: 'lead' }, 'Look, splash and where MeeStory U keeps its files.'));

    const theme = el('div', { class: 'card' }, el('h2', null, 'Theme'));
    const seg = el('div', { class: 'seg', id: 'theme-seg', role: 'radiogroup' });
    [['light', 'Light'], ['dark', 'Dark'], ['system', 'Match Windows']].forEach(function (t) {
      seg.appendChild(el('button', { 'data-theme': t[0], role: 'radio', onclick: function () { MSU.settings.set('theme', t[0]); refreshSettingsPage(); } }, t[1]));
    });
    theme.appendChild(seg);
    sec.appendChild(theme);

    const pal = el('div', { class: 'card' }, el('h2', null, 'Chart Palette'),
      el('p', { class: 'muted', style: 'margin:-6px 0 12px' }, 'Every chart and the map use these colours. The same value keeps the same colour everywhere.'));
    const grid = el('div', { class: 'palette-grid', id: 'palette-grid' });
    MSU.palettes.list.forEach(function (p) {
      grid.appendChild(el('button', { class: 'pal-card', 'data-pal': p.id, onclick: function () { MSU.palettes.set(p.id); } },
        el('div', { class: 'pal-name' }, el('span', null, p.name), el('span', { class: 'tick' }, '')),
        MSU.palettes.swatchStrip(p), el('div', { class: 'pal-mood' }, p.mood), cvdLine(p)));
    });
    pal.appendChild(grid);
    const hv = el('input', { type: 'checkbox', id: 'hue-variations', onchange: function () { MSU.settings.set('hueVariations', hv.checked); MSU.palettes.apply(); } });
    pal.appendChild(el('div', { style: 'margin-top:12px' }, el('label', { class: 'check' }, hv, 'Hue variations (lighter / darker shades per level)')));
    sec.appendChild(pal);

    if (MSU.map) sec.appendChild(MSU.map.settingsCard());

    const sp = el('div', { class: 'card' }, el('h2', null, 'Splash'));
    const cb = el('input', { type: 'checkbox', id: 'splash-on', onchange: function () { MSU.settings.set('splash', cb.checked); } });
    sp.appendChild(el('div', { class: 'row' },
      el('label', { class: 'check' }, cb, 'Play the splash when MeeStory U starts'),
      el('button', { class: 'btn', id: 'play-splash', onclick: function () { MSU.splash.run({ reduced: MSU.splash.prefersReducedMotion() }); } }, 'Play it now')));
    sp.appendChild(el('p', { class: 'muted', style: 'margin:10px 0 0;font-size:12.5px' },
      'When Windows "Show animations" is off (reduce motion), a 2-second still picture is shown instead.'));
    sec.appendChild(sp);

    const files = el('div', { class: 'card' }, el('h2', null, 'Files'));
    files.appendChild(el('div', { id: 'files-info', class: 'mono' }, ''));
    sec.appendChild(files);

    const res = el('div', { class: 'card', id: 'research-card' }, el('h2', null, 'Your research'));
    res.appendChild(el('p', { class: 'muted', style: 'margin:-6px 0 10px' },
      'Your notes, word claims and saved views are kept on this PC (desktop: the research folder in the data folder; website: this browser). ' +
      'Export makes one .meestory.json file you can back up or move to another PC; Import adds a file back (same items are replaced).'));
    res.appendChild(el('div', { id: 'research-info', class: 'mono', style: 'white-space:pre-wrap;margin-bottom:10px' }, ''));
    const imp = el('input', { type: 'file', id: 'import-file', accept: '.json,.meestory.json', hidden: true, onchange: function () {
      const f = imp.files && imp.files[0];
      imp.value = '';
      if (f) importProject(f);
    } });
    res.appendChild(el('div', { class: 'row' },
      el('button', { class: 'btn primary', id: 'export-btn', onclick: exportProject }, 'Export project'),
      el('button', { class: 'btn', id: 'import-btn', onclick: function () { imp.click(); } }, 'Import project…'), imp,
      el('span', { id: 'research-msg', class: 'muted' }, '')));
    sec.appendChild(res);

    const about = el('div', { class: 'card' }, el('h2', null, 'About'),
      el('div', null, MSU.fullName + '  (' + MSU.version.VERSION + ', ' + MSU.version.DATE + ') by Cook’N-IT'),
      el('div', { class: 'muted', style: 'margin-top:6px;font-size:12.5px' }, 'Libraries, fonts and datasets with their licences: Help → About, the Sources page, CREDITS.md and the LICENSES folder.'),
      el('div', { class: 'row', style: 'margin-top:10px' },
        el('button', { class: 'btn', id: 'settings-about', onclick: function () { shell.open('help'); if (MSU.help) MSU.help.tab('about'); } }, 'About + credits'),
        el('button', { class: 'btn', id: 'settings-tour', onclick: function () { if (MSU.tour) MSU.tour.start(); } }, 'Take the tour again')));
    sec.appendChild(about);
  }

  // v13: how well a palette's colours stay apart for colour-blind sight (a11y.js)
  function cvdLine(p) {
    if (!MSU.a11y) return null;
    const r = MSU.a11y.cvdScore(p.colors);
    return el('div', { class: 'pal-cvd ' + (r.ok ? 'good' : 'muted'), title: 'Smallest colour difference between two of its colours for normal, red-green (protan, deutan) and blue-yellow (tritan) sight: ' + r.min.toFixed(1) + ' (10 or more = easy to tell apart)' },
      r.ok ? '✓ Colour-blind safe' : 'Some colours look alike for colour-blind sight (' + r.type + ')');
  }

  function refreshSettingsPage() {
    const t = MSU.settings.get('theme');
    MSU.$$('#theme-seg button').forEach(function (b) { const on = b.dataset.theme === t; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    const cur = MSU.palettes.current().id;
    MSU.$$('#palette-grid .pal-card').forEach(function (c) { const on = c.dataset.pal === cur; c.classList.toggle('on', on); c.querySelector('.tick').textContent = on ? '✓' : ''; });
    const cb = MSU.$('#splash-on'); if (cb) cb.checked = !!MSU.settings.get('splash');
    const hv = MSU.$('#hue-variations'); if (hv) hv.checked = MSU.settings.get('hueVariations') !== false;
    const info = MSU.$('#files-info');
    if (info) {
      const lines = [];
      if (MSU.host.isDesktop) {
        lines.push('Data folder: ' + (MSU.host.dataDir || '(not available: ' + MSU.host.dataDirError + ')'));
        lines.push('Rules:       ' + (MSU.host.dataDir ? MSU.host.dataDir + '\\rules.pl' : 'rules.pl') + '   (edit it, then restart)');
        lines.push('Settings:    settings.json in the data folder');
        lines.push('Research:    research\\main.json in the data folder (Export makes a copy you can move)');
        lines.push('Downloads:   datasets\\ in the data folder (YFull Y tree, AADR, Y marker list - downloaded once)');
        lines.push('My DNA:      your raw DNA file is never copied or kept; a saved result (2 haplogroups) is in research\\main.json');
        lines.push('Notebook:    notes, saved views and research days are in research\\main.json too');
        lines.push('Reports:     Notebook → Report saves HTML / CSV / BibTeX into Downloads\\MeeStory U charts\\');
        if (MSU.host.cli.portable) lines.push('Portable mode: portable.txt is next to the exe, so the data folder is next to it too.');
      } else {
        lines.push('Website: settings, your research and the downloaded datasets are kept in this browser. Rules: data/rules.pl on the site.');
      }
      if (MSU.data && MSU.data.manifest) lines.push('Datasets:    ' + MSU.sources.DATASETS.filter(function (d) { return MSU.data.ready(d.id) || MSU.data.status[d.id] === 'ondisk'; }).length + ' of ' + MSU.sources.DATASETS.length + ' on this PC (Sources page)');
      else if (MSU.data && MSU.data.manifestError) lines.push('Datasets:    ' + MSU.data.manifestError);
      if (MSU.prolog.ready) lines.push('Prolog:      ready, ' + MSU.prolog.clauseCount + ' clauses from ' + MSU.prolog.rulesSource);
      else if (MSU.prolog.lastError) lines.push('Prolog:      ' + MSU.prolog.lastError);
      info.textContent = lines.join('\n');
      info.style.whiteSpace = 'pre-wrap';
    }
  }

  function buildStatusbar() {
    const bar = MSU.$('#statusbar');
    bar.innerHTML = '';
    bar.appendChild(el('span', { class: 'grow', id: 'status-text' }, 'Ready'));
    bar.appendChild(el('span', { id: 'status-data' }, el('i', { class: 'dot', id: 'data-dot' }), 'Data: loading'));
    bar.appendChild(el('span', { id: 'status-prolog' }, el('i', { class: 'dot', id: 'prolog-dot' }), 'Prolog: starting'));
    bar.appendChild(el('span', { id: 'status-palette' }, ''));
    bar.appendChild(el('span', { id: 'status-host' }, MSU.host.isDesktop ? 'Desktop' : 'Website'));
    bar.appendChild(el('span', { id: 'status-version' }, MSU.fullName));
  }

  function refreshStatus() {
    const dot = MSU.$('#prolog-dot');
    const s = MSU.$('#status-prolog');
    if (!s) return;
    const text = MSU.prolog.ready ? 'Prolog: ready (' + MSU.prolog.clauseCount + ' rules)' : MSU.prolog.lastError ? 'Prolog: error' : 'Prolog: starting';
    s.lastChild.textContent = text;
    if (dot) { dot.classList.toggle('ok', MSU.prolog.ready); dot.classList.toggle('bad', !MSU.prolog.ready && !!MSU.prolog.lastError); }
    if (MSU.prolog.lastError) s.title = MSU.prolog.lastError;
    const ds = MSU.$('#status-data'), dd = MSU.$('#data-dot');
    if (ds && MSU.data) {
      const all = MSU.sources.DATASETS.length;
      const ready = MSU.sources.DATASETS.filter(function (d) { return MSU.data.ready(d.id); }).length;
      const bad = MSU.sources.DATASETS.filter(function (d) { return MSU.data.status[d.id] === 'error' || (d.shipped && MSU.data.status[d.id] === 'missing'); }).length;
      ds.lastChild.textContent = MSU.data.status.glottolog === undefined ? 'Data: loading' : 'Data: ' + ready + ' of ' + all;
      ds.title = bad ? 'Some datasets are missing or damaged - see the Sources page' : ready < all ? 'Datasets still to download - see the Sources page' : 'All datasets ready';
      if (dd) { dd.classList.toggle('ok', ready === all); dd.classList.toggle('bad', bad > 0); }
    }
    refreshSettingsPage();
  }

  function refreshScopeChip() {
    const t = MSU.$('#scope-text');
    if (t && MSU.scope) t.textContent = MSU.scope.text();
    const c = MSU.$('#scope-chip');
    if (c && MSU.scope) c.classList.toggle('on', !MSU.scope.isAll());
  }

  // ---------------- Sources page ----------------
  // Links: website = open in a new tab; desktop = copy (the desktop window has no browser tabs).
  function link(url, text) {
    if (!url) return el('span', { class: 'muted' }, '-');
    return el('a', { href: url, target: '_blank', rel: 'noopener', title: MSU.host.isDesktop ? 'Click to copy the link' : url,
      onclick: function (ev) { if (MSU.host.isDesktop) { ev.preventDefault(); copy(url, 'Link copied: ' + url); } } }, text || url);
  }
  function copy(text, msg) {
    const done = function () { shell.status(msg || 'Copied'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    else { fallbackCopy(text); done(); }
  }
  function fallbackCopy(text) {
    const ta = el('textarea', { style: 'position:fixed;left:-9999px' });
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) { /* nothing more to do */ }
    ta.remove();
  }
  function n(v) { return v === null || v === undefined ? '-' : Number(v).toLocaleString('en-US'); }

  // v16: two tabs - Datasets (as before) | Languages (Get languages, langsview.js). Settings "sourcesTab".
  function renderSources() {
    const outer = MSU.$('#sources-body');
    if (!outer || !MSU.data) return;
    outer.innerHTML = '';
    const tab = MSU.settings.get('sourcesTab') === 'languages' && MSU.langsview ? 'languages' : 'datasets';
    const seg = el('div', { class: 'seg src-tabs', role: 'tablist', 'aria-label': 'Sources' });
    [['datasets', 'Datasets'], ['languages', 'Languages (Get languages)']].forEach(function (t) {
      seg.appendChild(el('button', { class: tab === t[0] ? 'on' : '', role: 'tab', 'aria-selected': String(tab === t[0]), 'data-srctab': t[0],
        onclick: function () { MSU.settings.set('sourcesTab', t[0]); renderSources(); } }, t[1]));
    });
    outer.appendChild(seg);
    const body = el('div', { id: 'sources-tab-body' });
    outer.appendChild(body);
    if (tab === 'languages') { MSU.langsview.renderInto(body); return; }
    const list = MSU.data.list();
    const ready = list.filter(function (d) { return MSU.data.ready(d.id) || MSU.data.status[d.id] === 'ondisk'; }).length;
    const toGet = MSU.data.missingFirstRun().length;
    const top = el('div', { class: 'card src-summary' },
      el('div', null, el('strong', null, ready + ' of ' + list.length + ' datasets ready'),
        toGet ? el('span', { class: 'muted' }, ' · ' + toGet + ' to download once (not shipped - see their licence)') : null),
      el('p', { class: 'muted', style: 'margin:8px 0 0;font-size:12.5px' },
        'Honest research: genes, languages and identity are separate layers. A dataset only says what it says - a shared word or a shared haplogroup is never shown as proof of a link.'));
    if (MSU.data.manifestError) top.appendChild(el('p', { class: 'bad', style: 'margin:8px 0 0' }, 'The shipped datasets are missing: ' + MSU.data.manifestError));
    if (toGet) top.appendChild(el('div', { style: 'margin-top:10px' }, el('button', { class: 'btn primary', onclick: function () { MSU.downloads.show(); } }, icon('download'), ' Download the missing datasets')));
    body.appendChild(top);

    list.forEach(function (d) {
      const st = MSU.data.status[d.id];
      const badge = st === 'ready' ? (d.shipped ? ['Shipped with the app', 'good'] : ['Downloaded ' + (d.downloaded || ''), 'good'])
        : st === 'ondisk' ? ['Downloaded ' + (d.downloaded || '') + ' (loaded when ' + (d.lazy ? 'My DNA' : 'a page') + ' needs it)', 'good']
        : st === 'error' ? ['Damaged - ' + (MSU.data.errors[d.id] || ''), 'bad']
          : d.shipped ? ['Missing - run build-EXE.bat / fetch_sources', 'bad'] : ['Not downloaded yet' + (d.lazy ? ' (only My DNA needs it)' : ''), d.lazy ? 'muted' : 'warn'];
      const set = MSU.data.get(d.id);
      const card = el('div', { class: 'card src-card', 'data-ds': d.id });
      card.appendChild(el('div', { class: 'src-head' }, el('h2', null, d.name), el('span', { class: 'badge ' + badge[1] }, badge[0])));
      card.appendChild(el('p', { class: 'muted', style: 'margin:-4px 0 10px' }, d.what || ''));
      const tbl = el('div', { class: 'kv' });
      const kv = function (k, v) { tbl.appendChild(el('div', { class: 'k' }, k)); tbl.appendChild(el('div', { class: 'v' }, v)); };
      kv('Version', d.version || '-');
      kv('Date', d.date || '-');
      kv('Licence', link(d.licenceUrl, d.licence));
      kv('Rows', set ? n(set.rows.length) + (set.skippedCount ? ' (' + n(set.skippedCount) + ' source rows skipped - see below)' : '') : d.rows ? n(d.rows) : '-');
      kv('Source', link(d.sourceUrl || d.url || d.homepage, d.sourceUrl || d.url || d.homepage));
      kv('Home page', link(d.homepage));
      kv('Kept', d.shipped ? 'inside the app (web\\data\\' + d.file + ')' : (MSU.host.isDesktop ? 'data folder\\datasets\\' + d.file : 'this browser'));
      if (d.sha256) kv('SHA-256', el('span', { class: 'mono', style: 'font-size:11.5px;word-break:break-all' }, d.sha256));
      card.appendChild(tbl);
      card.appendChild(el('div', { class: 'cite' }, el('div', { class: 'k' }, 'How to cite'), el('div', null, d.citation || '-'),
        el('button', { class: 'btn small', onclick: function () { copy(d.citation || '', 'Citation copied'); } }, 'Copy citation')));
      if (set && set.skippedCount) {
        const det = el('details', { class: 'skipped' }, el('summary', null, n(set.skippedCount) + ' source rows were skipped (not used) - why'));
        const pre = el('pre', { class: 'mono' });
        pre.textContent = set.skipped.map(function (x) { return 'row ' + x.row + ': ' + x.reason; }).join('\n') + (set.skippedCount > set.skipped.length ? '\n... and ' + (set.skippedCount - set.skipped.length) + ' more' : '');
        det.appendChild(pre);
        card.appendChild(det);
      }
      if (!d.shipped) {
        card.appendChild(el('div', { class: 'row', style: 'margin-top:10px' },
          el('button', { class: 'btn' + (st === 'ready' ? '' : ' primary'), onclick: function () { MSU.downloads.show(d.id); } }, st === 'ready' ? 'Download again / load a file' : 'Download / load a file')));
      }
      body.appendChild(card);
    });

    // libraries and fonts (from CREDITS.md, made into scripts\generated\credits.js by tools\vendor.js)
    const credits = window.MSU_CREDITS || [];
    const lib = el('div', { class: 'card' }, el('h2', null, 'Libraries and fonts'));
    if (!credits.length) lib.appendChild(el('p', { class: 'muted' }, 'See CREDITS.md and the LICENSES folder.'));
    else {
      const t = el('table', { class: 'tbl' }, el('thead', null, el('tr', null, el('th', null, 'What'), el('th', null, 'Version'), el('th', null, 'Licence'), el('th', null, 'Used for'))));
      const tb = el('tbody');
      credits.forEach(function (c) { tb.appendChild(el('tr', null, el('td', null, c.what), el('td', null, c.version), el('td', null, c.licence), el('td', null, c.usedFor))); });
      t.appendChild(tb);
      lib.appendChild(t);
      lib.appendChild(el('p', { class: 'muted', style: 'font-size:12px;margin:10px 0 0' }, 'Full licence texts: the LICENSES folder next to MeeStoryU.exe (website: LICENSES\\ in the zip).'));
    }
    body.appendChild(lib);
  }

  // ---------------- Your research (Settings) ----------------
  async function refreshResearch() {
    const info = MSU.$('#research-info');
    if (!info || !MSU.store) return;
    try {
      const c = await MSU.store.main.counts();
      const parts = Object.keys(c).map(function (k) { return k + ': ' + c[k]; });
      info.textContent = 'Project "main" - ' + parts.join(', ');
    } catch (e) { info.textContent = 'Could not read your research: ' + (e && e.message || e); }
  }
  function researchMsg(t, cls) { const m = MSU.$('#research-msg'); if (m) { m.textContent = t; m.className = cls || 'muted'; } shell.status(t); }
  async function exportProject() {
    try {
      const text = await MSU.store.main.exportText();
      const where = await MSU.host.saveExport(MSU.store.exportName(), text);
      researchMsg(where ? 'Exported to ' + where : 'Exported (see your browser downloads)', 'good');
    } catch (e) { researchMsg('Export failed: ' + (e && e.message || e), 'bad'); }
  }
  async function importProject(file) {
    try {
      const r = await MSU.store.main.importText(await file.text());
      researchMsg('Imported ' + file.name + ': ' + r.added + ' added, ' + r.replaced + ' replaced' + (r.skipped ? ', ' + r.skipped + ' skipped' : ''), 'good');
      refreshResearch();
    } catch (e) { researchMsg('Import failed: ' + (e && e.message || e), 'bad'); }
  }

  function refreshPaletteBits() {
    const p = MSU.palettes.current();
    const n = MSU.$('#palette-name'); if (n) n.textContent = p.name;
    const st = MSU.$('#palette-strip'); if (st) { st.innerHTML = ''; st.appendChild(MSU.palettes.swatchStrip(p, 6)); }
    const sp = MSU.$('#status-palette'); if (sp) sp.textContent = 'Palette: ' + p.name;
    refreshSettingsPage();
  }

  function refreshThemeButton() {
    const b = MSU.$('#theme-btn');
    if (!b) return;
    const dark = MSU.settings.resolvedTheme() === 'dark';
    b.innerHTML = '';
    b.appendChild(icon(dark ? 'sun' : 'moon'));
    b.appendChild(el('span', null, dark ? 'Light' : 'Dark'));
    b.title = dark ? 'Switch to the light theme' : 'Switch to the dark theme';
  }

  shell.renderSources = renderSources;
  shell.refreshScopeChip = refreshScopeChip;
  shell.copy = copy;
  MSU.shell = shell;
})();
