// MeeStory U - selftest.js: the self test + benchmark framework.
// Lines: OK / FAIL / SLOW / INFO.  Last line: ALL GOOD, NOT GOOD, or STOPPED during step ...
// Desktop: writes selftest.txt (run from source) or selftest_exe.txt (the exe) + benchmark.txt (--bench), then closes.
// Website (index.html?selftest=1): shows the results with Save buttons.
(function () {
  'use strict';
  const MSU = window.MSU;
  const STEP_TIMEOUT_MS = 30000;
  const BUDGET = { firstWindowMs: 3000, splashFps: 50, splashEndMs: 8500, dataLoadMs: 2000, mapFrameMs: 33, mapPanFrameMs: 33, treeOpenMs: 1000, treeRadialMs: 1000, wordsMs: 500,
    chanceMs: 2000, scanMs: 3000, journeyMs: 100, // v06
    chartOneMs: 500, chartsAllMs: 3000, scanSameMs: 2000, // v07
    sunburstYMs: 500, treemap5kMs: 1000, // v08
    timeChartMs: 500, barcodeMs: 1000, matrixMs: 500, ancestry5kMs: 1000, pca5kMs: 1000, chanceHistMs: 2000, // v09
    networkFrameMs: 33, flowsMs: 300, hexFrameMs: 33, geneLangMs: 1000, // v10
    dnaReadMs: 4000, // v11
    reportMs: 3000, // v12
    a11yPageMs: 300, // v13
    eventsMs: 200, // v14
    trackMs: 500 }; // v15
  // FolderSizes' palette names - ours must all be different (E, 5 Dec 2026)
  const FOLDERSIZES_NAMES = ['postmodern', 'photodesign', 'office', 'nature', 'natural', 'harvest', 'earth tone', 'danville', 'modern office', 'modern edge', 'modern dark'];

  function newRun() { return { lines: [], bench: [], ok: 0, fail: 0, slow: 0, info: 0, step: '', stopped: null }; }
  let R = newRun();

  function add(kind, section, msg, toBench) {
    const text = (kind + '     ').slice(0, 5) + ' [' + section + '] ' + msg;
    R.lines.push(text);
    if (toBench) R.bench.push(text);
    R[kind.toLowerCase()]++;
  }
  const ok = function (s, m) { add('OK', s, m); };
  const fail = function (s, m) { add('FAIL', s, m); };
  const info = function (s, m, b) { add('INFO', s, m, b); };
  const check = function (s, cond, okMsg, failMsg) { if (cond) ok(s, okMsg); else fail(s, failMsg || okMsg); return !!cond; };
  const timed = function (s, name, ms, budget) {
    const msg = name + ': ' + Math.round(ms) + ' ms (budget ' + budget + ' ms)';
    add(ms <= budget ? 'OK' : 'SLOW', s, msg, true);
  };

  async function step(name, fn) {
    R.step = name;
    let timer;
    const timeout = new Promise(function (_, rej) { timer = setTimeout(function () { rej(new Error('TIMEOUT')); }, STEP_TIMEOUT_MS); });
    try {
      await Promise.race([fn(), timeout]);
    } catch (e) {
      if (e && e.message === 'TIMEOUT') { R.stopped = 'STOPPED during step ' + name + ': no answer after ' + (STEP_TIMEOUT_MS / 1000) + ' s'; throw e; }
      fail(name, 'crashed: ' + (e && e.message || e));
      console.error(e);
    } finally { clearTimeout(timer); }
  }

  // ---------------- sections ----------------
  async function testShell() {
    const S = 'Shell';
    for (const p of MSU.shell.PAGES) {
      MSU.shell.open(p.id);
      await MSU.nextFrame();
      const sec = MSU.$('.page[data-page="' + p.id + '"]');
      const btn = MSU.$('.navbtn[data-page="' + p.id + '"]');
      check(S, sec && sec.classList.contains('active') && sec.offsetParent !== null && btn && btn.classList.contains('active'),
        'page ' + p.label + ' opens', 'page ' + p.label + ' did not open');
    }
    check(S, MSU.shell.PAGES.length === 9, 'left bar has 9 pages', 'left bar has ' + MSU.shell.PAGES.length + ' pages (want 9 - v13 added Help)');
    const chip = MSU.$('#scope-chip');
    check(S, chip && chip.offsetParent !== null, 'scope chip in the top bar', 'scope chip missing');
    const ver = MSU.$('#status-version');
    check(S, ver && ver.textContent.indexOf(MSU.version.VERSION_TAG) >= 0, 'status bar shows ' + MSU.fullName, 'status bar has no version');
    // theme
    const before = MSU.settings.get('theme');
    MSU.settings.set('theme', 'light');
    const bgLight = getComputedStyle(document.body).backgroundColor;
    const lightOk = document.documentElement.getAttribute('data-theme') === 'light';
    MSU.settings.set('theme', 'dark');
    const bgDark = getComputedStyle(document.body).backgroundColor;
    const darkOk = document.documentElement.getAttribute('data-theme') === 'dark';
    MSU.settings.set('theme', before);
    check(S, lightOk && darkOk && bgLight !== bgDark, 'light / dark theme switch', 'theme switch did not change the colours (' + bgLight + ' / ' + bgDark + ')');
    // palette menu
    const btn = MSU.$('#palette-btn');
    MSU.shell.togglePaletteMenu(btn);
    const items = MSU.$$('#palette-menu .menu-item').length;
    const menu = MSU.$('#palette-menu'); if (menu) menu.remove();
    check(S, items === 12, 'Chart Palette menu lists 12 palettes', 'Chart Palette menu lists ' + items + ' palettes');
    // v1.0: the logo is the MeeStory U menu (the test never clicks Exit)
    const logo = MSU.$('#app-menu-btn');
    if (logo) MSU.shell.toggleAppMenu(logo);
    const am = MSU.$('#app-menu');
    const ids = MSU.$$('#app-menu .menu-item').map(function (b) { return b.dataset.item; });
    const want = ['about', 'help', 'keys', 'tour', 'settings', 'export'].concat(MSU.host.isDesktop ? ['exit'] : []);
    const opened = !!am && logo.getAttribute('aria-expanded') === 'true' && document.activeElement && am.contains(document.activeElement);
    if (logo) MSU.shell.toggleAppMenu(logo);
    const closed = !MSU.$('#app-menu') && logo && logo.getAttribute('aria-expanded') === 'false';
    // v1.0b: after it closes, Up / Down must reach the page again (v1.0 kept eating them - the 3 knob FAILs)
    const probe = document.createElement('button');
    probe.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(probe);
    let keysSeen = 0;
    probe.addEventListener('keydown', function () { keysSeen++; });
    ['ArrowUp', 'ArrowDown'].forEach(function (k) { probe.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); });
    probe.remove();
    const keysFree = keysSeen === 2;
    const aboutItem = MSU.shell.appMenuItems().find(function (it) { return it.id === 'about'; });
    if (aboutItem) aboutItem.run();
    await MSU.nextFrame();
    const aboutOk = MSU.shell.current === 'help' && !!MSU.$('#about-version');
    check(S, !!logo && opened && closed && keysFree && want.join() === ids.join() && aboutOk,
      'logo menu: ' + ids.length + ' items (' + ids.join(', ') + '), opens + closes (arrow keys free after), About opens Help → About' + (MSU.host.isDesktop ? '' : ' (no Exit on the website)'),
      'logo menu: button ' + !!logo + ', opened ' + opened + ', closed ' + closed + ', arrow keys free after ' + keysFree + ' (' + keysSeen + ' of 2), items ' + ids.join() + ' (want ' + want.join() + '), About ' + aboutOk);
    MSU.shell.open('map');
  }

  async function testPalettes() {
    const S = 'Palettes';
    const list = MSU.palettes.list;
    check(S, list.length === 12, '12 palettes load', list.length + ' palettes load (want 12)');
    let bad = [];
    list.forEach(function (p) {
      const valid = p.colors.length === 10 && p.colors.every(function (c) { return /^#[0-9A-F]{6}$/i.test(c); });
      const unique = new Set(p.colors.map(function (c) { return c.toUpperCase(); })).size === 10;
      if (!valid || !unique) bad.push(p.name + (valid ? ' (repeated colour)' : ' (needs 10 colours #RRGGBB)'));
    });
    check(S, !bad.length, 'each palette has 10 different colours', 'bad palettes: ' + bad.join(', '));
    const ids = new Set(list.map(function (p) { return p.id; })), names = new Set(list.map(function (p) { return p.name; }));
    check(S, ids.size === 12 && names.size === 12, 'palette names are unique', 'two palettes share a name or id');
    const clash = list.filter(function (p) { return FOLDERSIZES_NAMES.indexOf(p.name.toLowerCase()) >= 0; }).map(function (p) { return p.name; });
    check(S, !clash.length, 'all palette names are our own (none from FolderSizes)', 'FolderSizes names used: ' + clash.join(', '));
    // switching
    const orig = MSU.palettes.current().id;
    bad = [];
    list.forEach(function (p) {
      MSU.palettes.set(p.id);
      const v = getComputedStyle(document.documentElement).getPropertyValue('--pal-0').trim().toUpperCase();
      if (v !== p.colors[0].toUpperCase() || MSU.settings.get('palette') !== p.id) bad.push(p.name);
    });
    check(S, !bad.length, 'switching to each palette updates the colours + settings', 'switch failed for: ' + bad.join(', '));
    const status = MSU.$('#status-palette');
    check(S, status && status.textContent.indexOf(MSU.palettes.current().name) >= 0, 'status bar shows the palette name', 'status bar palette name is stale');
    MSU.palettes.set(orig);
    // kept in settings.json
    await MSU.settings.saveNow();
    const saved = await MSU.host.readText('settings.json');
    let savedId = null;
    try { savedId = JSON.parse(saved).palette; } catch (e) { /* stays null */ }
    check(S, savedId === orig, 'palette kept in settings.json (' + orig + ')', 'settings.json palette = ' + savedId + ' (want ' + orig + ')');
    // hue variations
    const c = list[0].colors[0];
    const l0 = MSU.palettes.luminance(MSU.palettes.variation(c, 0, 0));
    const l2 = MSU.palettes.luminance(MSU.palettes.variation(c, 2, 0));
    const sA = MSU.palettes.variation(c, 1, 1), sB = MSU.palettes.variation(c, 1, 2);
    check(S, l2 > l0 && sA !== sB, 'hue variations: deeper levels lighter, siblings differ', 'hue variations do not change the shade');
    // same value, same colour
    const k1 = MSU.palettes.colorFor('selftest', 'yoruba'), k2 = MSU.palettes.colorFor('selftest', 'igbo'), k3 = MSU.palettes.colorFor('selftest', 'yoruba');
    check(S, k1 === k3 && k1 !== k2, 'the same value gets the same colour', 'colorFor gave different colours for the same value');
  }

  async function testFiles() {
    const S = 'Files';
    const probe = 'MeeStory U probe ' + Date.now();
    await MSU.host.writeText('selftest_probe.txt', probe);
    const back = await MSU.host.readText('selftest_probe.txt');
    check(S, back === probe, 'data folder write + read back', 'data folder read back "' + back + '"');
    if (MSU.host.isDesktop) info(S, 'data folder: ' + MSU.host.dataDir);
    if (MSU.settings.loadError) fail(S, 'settings.json could not be read: ' + MSU.settings.loadError);
  }

  async function testProlog() {
    const S = 'Prolog';
    if (!check(S, !!(window.pl && window.pl.create), 'Tau Prolog engine loaded', 'Tau Prolog not loaded (web\\vendor\\tau-prolog missing)')) return;
    if (!check(S, MSU.prolog.ready, 'rules.pl loads (' + MSU.prolog.clauseCount + ' clauses, ' + MSU.prolog.rulesSource + ')', 'Prolog not ready: ' + MSU.prolog.lastError)) return;
    const langs = await MSU.prolog.query('language(X)');
    const nB = MSU.langs ? MSU.langs.builtIn().length : 7; // v21: 6 built-in languages (+ Tagalog); v22: 7 (+ Classical Nahuatl)
    check(S, langs.length === nB, 'auto-made facts: ' + nB + ' languages', 'auto-made facts: ' + langs.length + ' languages (want ' + nB + ', the built-in ones)');
    const t0 = performance.now();
    const yes = await MSU.prolog.ask('same_family(hausa, hebrew)');
    check(S, yes, 'rule same_family(hausa, hebrew) answers yes', 'same_family(hausa, hebrew) answered no');
    const none = await MSU.prolog.query('same_family(japanese, X)');
    check(S, none.length === 0, 'rule same_family(japanese, X) has no answers', 'same_family(japanese, X) gave ' + JSON.stringify(none));
    const fam = await MSU.prolog.query('family_members(niger_congo, L)');
    const L = fam.length ? fam[0].L : '';
    check(S, L === '[yoruba,igbo]', 'family_members(niger_congo, L) = ' + L, 'family_members(niger_congo, L) = ' + (L || 'no answer') + ' (want [yoruba,igbo])');
    info(S, '4 queries in ' + Math.round(performance.now() - t0) + ' ms; engine start ' + Math.round(MSU.timing.prologMs || 0) + ' ms', true);
    if (MSU.data.ready('glottolog')) {
      const gf = await MSU.prolog.query('glottolog_family(yoruba, F)');
      const F = gf.length ? gf[0].F : '';
      check(S, F === "'Atlantic-Congo'", 'facts from the data: glottolog_family(yoruba, F) = ' + F, 'glottolog_family(yoruba, F) = ' + (F || 'no answer') + " (want 'Atlantic-Congo')");
    } else fail(S, 'facts from the data: Glottolog not loaded');
  }


  async function testData() {
    const S = 'Data';
    const D = MSU.data;
    if (!check(S, !!D.manifest, 'manifest loads (web\\data\\manifest.json, sources list ' + (D.manifest && D.manifest.sourcesVersion) + ')',
      'manifest missing: ' + D.manifestError + ' - build-EXE.bat / run.bat fetch the data by themselves; or run node tools\\fetch_sources.js')) return;
    check(S, D.manifest.sourcesVersion === MSU.sources.SOURCES_VERSION, 'manifest matches this version\'s sources list',
      'manifest is from sources list ' + D.manifest.sourcesVersion + ', this app wants ' + MSU.sources.SOURCES_VERSION + ' - run node tools\\fetch_sources.js');
    for (const d of MSU.sources.DATASETS) {
      const e = D.entry(d.id);
      let set = D.get(d.id);
      // v11: a lazy dataset (the Y marker list - only My DNA needs it) is loaded now when it is on this PC
      if (d.lazy && !set) {
        if (D.status[d.id] !== 'ondisk') { info(S, d.name + ': not downloaded on this PC (only My DNA needs it - My DNA page or Sources: Download)'); continue; }
        set = await D.ensure(d.id);
      }
      if (!d.shipped && !set) {
        if (D.status[d.id] === 'error') fail(S, d.name + ': downloaded copy is damaged - ' + D.errors[d.id] + ' (Sources page: Download again)');
        else info(S, d.name + ': not downloaded on this PC yet (first-run download) - start MeeStory U normally, let it download, then test again');
        continue;
      }
      if (!check(S, !!set, d.name + ' loads', d.name + ' did not load: ' + (D.errors[d.id] || D.status[d.id]))) continue;
      const v = await D.verify(d.id);
      check(S, v.ok, d.name + ': SHA-256 matches ' + (d.shipped ? 'the manifest' : 'the download record'),
        d.name + ': SHA-256 does not match (want ' + String(v.want).slice(0, 12) + '..., got ' + String(v.got).slice(0, 12) + '...)');
      const rows = set.rows.length;
      check(S, rows === e.rows && rows >= d.expect.min && rows <= d.expect.max,
        d.name + ': ' + rows.toLocaleString('en-US') + ' rows (expected ' + d.expect.min.toLocaleString('en-US') + '-' + d.expect.max.toLocaleString('en-US') + ')',
        d.name + ': ' + rows + ' rows, record says ' + e.rows + ', expected ' + d.expect.min + '-' + d.expect.max);
      if (set.skippedCount) info(S, d.name + ': ' + set.skippedCount + ' source rows skipped (listed on the Sources page)');
    }
    // the five languages
    const missingG = MSU.sources.LANGUAGES.filter(function (l) { return !D.glottolog(l.glottocode); }).map(function (l) { return l.name; });
    check(S, D.ready('glottolog') && !missingG.length, MSU.sources.LANGUAGES.length + ' languages in Glottolog', 'not in Glottolog: ' + (missingG.join(', ') || 'Glottolog not loaded'));
    const counts = MSU.sources.LANGUAGES.map(function (l) { return { n: l.name, c: D.wordCount(l.id) }; });
    const few = counts.filter(function (x) { return x.c < 30; });
    check(S, D.ready('words') && !few.length, counts.length + ' languages have words (' + counts.map(function (x) { return x.n + ' ' + x.c; }).join(', ') + ')',
      'too few words: ' + few.map(function (x) { return x.n + ' ' + x.c; }).join(', '));
    // trees: one root each
    ['mt_tree', 'y_tree'].forEach(function (id) {
      const set = D.get(id);
      const name = MSU.sources.get(id).name;
      if (!set) { if (MSU.sources.get(id).shipped) fail(S, name + ' not loaded'); else info(S, name + ': root check waits for the first-run download'); return; }
      const ip = set.columns.indexOf('parent');
      const roots = set.rows.filter(function (r) { return r[ip] === ''; });
      check(S, roots.length === 1, name + ' has a root (' + (roots[0] ? roots[0][0] : '?') + ')', name + ' has ' + roots.length + ' roots (want 1)');
    });
    // the scope object
    const before = MSU.scope.get();
    MSU.scope.set({ region: 'africa', languages: ['yoruba', 'igbo'], fromBP: 5000, toBP: 1000 });
    const chip = MSU.$('#scope-text') ? MSU.$('#scope-text').textContent : '';
    const sOk = MSU.scope.get().region === 'africa' && chip.indexOf('Africa') >= 0 && chip.indexOf('Yoruba') >= 0 &&
      MSU.scope.inRegion(7.4, 3.9) && !MSU.scope.inRegion(35.7, 139.7) && MSU.scope.inTime(2000, 3000) && !MSU.scope.inTime(100, 200);
    MSU.scope.set(before);
    check(S, sOk, 'scope: set, chip text, region + time filters', 'scope did not work (chip: "' + chip + '")');
  }

  // ---------------- Map (MeeStory U v03) ----------------
  const PLACES = [
    { id: 'newyork', name: 'New York', lat: 40.71, lon: -74.01 },
    { id: 'london', name: 'London', lat: 51.51, lon: -0.13 },
    { id: 'lagos', name: 'Lagos', lat: 6.52, lon: 3.38 },
    { id: 'jerusalem', name: 'Jerusalem', lat: 31.78, lon: 35.22 },
    { id: 'tokyo', name: 'Tokyo', lat: 35.68, lon: 139.69 },
  ];
  async function frames(n) { for (let i = 0; i < (n || 2); i++) await MSU.nextFrame(); }

  async function testMap() {
    const S = 'Map';
    const M = MSU.map;
    if (!check(S, !!M, 'map module loaded', 'map.js not loaded')) return;
    MSU.shell.open('map');
    await frames(3);
    const laid = M.test.ready();
    let st = M.state();
    if (!check(S, laid && st.w > 200 && st.h > 150, 'map page lays out (' + st.w + 'x' + st.h + ', ' + st.projection + ')', 'map did not lay out (' + st.w + 'x' + st.h + ')')) return;
    check(S, st.outlineKind === 'countries' && st.outlines >= 150, 'country outlines from Natural Earth (' + st.outlines + ' shapes)',
      'country outlines: ' + st.outlines + ' ' + (st.outlineKind || 'none') + ' shapes (want the world dataset\'s countries)');
    const mapBefore = MSU.settings.get('map');
    const scopeBefore = MSU.scope.get();
    const palBefore = MSU.palettes.current().id;
    try {
      MSU.scope.reset();
      // 5 known places, every projection
      for (const pr of M.PROJECTIONS) {
        M.setProjection(pr.id);
        await frames(1);
        M.test.setView(1, 0, 0);
        st = M.state();
        const P = {};
        PLACES.forEach(function (pl) { P[pl.id] = M.test.project(pl.lat, pl.lon); });
        const inside = PLACES.every(function (pl) { const p = P[pl.id]; return p[0] > 0 && p[0] < st.w && p[1] > 0 && p[1] < st.h; });
        const order = P.newyork[0] < P.london[0] && P.london[0] < P.lagos[0] && P.lagos[0] < P.jerusalem[0] && P.jerusalem[0] < P.tokyo[0];
        const ns = P.london[1] < P.jerusalem[1] && P.jerusalem[1] < P.lagos[1] && P.tokyo[1] < P.lagos[1];
        // left / right edge of the world at the equator, so a wide window (blank sides) does not matter
        const eL = M.test.project(0, -179.9)[0], eR = M.test.project(0, 179.9)[0], ew = eR - eL;
        const sides = ew > 0 && P.tokyo[0] > eL + ew * 0.7 && P.newyork[0] < eL + ew * 0.35;
        const where = PLACES.map(function (pl) { return pl.name + ' ' + Math.round(P[pl.id][0]) + ',' + Math.round(P[pl.id][1]); }).join('; ');
        check(S, inside && order && ns && sides, pr.name + ': 5 places on the right side of the map (' + where + ')',
          pr.name + ': places in the wrong spots (inside=' + inside + ', west-east=' + order + ', north-south=' + ns + ', sides=' + sides + '): ' + where);
      }
      MSU.settings.set('map', mapBefore);
      M.test.reset();
      M.test.setView(1, 0, 0);
      // samples: AADR, or made-up ones when it is not downloaded yet
      st = M.state();
      if (st.samplesSource !== 'aadr') {
        info(S, 'Ancient DNA samples (AADR) not downloaded on this PC: the sample checks use 3,000 made-up test samples');
        M.test.useTestSamples(3000);
      }
      M.setOption('samples', true); M.setOption('languages', true); M.setOption('pies', false); M.highlight(null);
      M.test.drawNow();
      st = M.state();
      check(S, st.languages >= 5000 && st.families === 9, 'Languages layer: ' + st.languages.toLocaleString('en-US') + ' Glottolog languages, 9 families with their own colour',
        'Languages layer: ' + st.languages + ' languages, ' + st.families + ' coloured families (want 5,000+ and 9)');
      // layers on / off
      M.setOption('samples', false); M.test.drawNow(); const d1 = M.state().drawn;
      M.setOption('samples', true); M.test.drawNow(); const d2 = M.state().drawn;
      M.setOption('languages', false); M.test.drawNow(); const d3 = M.state().drawn;
      M.setOption('languages', true); M.test.drawNow(); const d4 = M.state().drawn;
      check(S, d1.samples === 0 && d1.langs > 0 && d2.samples > 0 && d3.langs === 0 && d3.samples > 0 && d4.langs > 0,
        'layers on / off (samples ' + d2.samples.toLocaleString('en-US') + ' drawn, off 0; languages ' + d4.langs.toLocaleString('en-US') + ', off 0)',
        'layers on / off did not work (samples off/on ' + d1.samples + '/' + d2.samples + ', languages off/on ' + d3.langs + '/' + d4.langs + ')');
      // the time filter: counts on the map = counts worked out from the data itself
      const set = M.test.samplesSet();
      const c = function (n) { return set.columns.indexOf(n); };
      const iLat = c('lat'), iLon = c('lon'), iBp = c('bp'), iLo = c('bp_lo'), iHi = c('bp_hi');
      const wins = [[null, null], [45000, 20000], [10000, 5000], [3000, 1000], [500, null]];
      const res = [];
      let allSame = true;
      for (const w of wins) {
        MSU.scope.set({ fromBP: w[0], toBP: w[1] });
        const got = M.state().visibleSamples;
        let want = 0;
        for (const r of set.rows) {
          if (r[iLat] === null || r[iLon] === null || r[iLat] === '' || r[iLon] === '') continue;
          if (w[0] === null && w[1] === null) { want++; continue; }
          const lo = r[iLo] !== null && r[iLo] !== undefined ? r[iLo] : r[iBp], hi = r[iHi] !== null && r[iHi] !== undefined ? r[iHi] : r[iBp];
          if (MSU.scope.inTime(lo, hi)) want++;
        }
        if (got !== want) allSame = false;
        res.push((w[0] === null ? 'any' : w[0]) + '-' + (w[1] === null ? 'today' : w[1]) + ': ' + got + (got === want ? '' : ' (data says ' + want + ')'));
      }
      MSU.scope.set({ fromBP: null, toBP: null });
      check(S, allSame, 'time filter counts match the data (' + res.join(', ') + ')', 'time filter counts differ: ' + res.join(', '));
      check(S, MSU.map.fmtYear(3000, 'bp') === '3,000 BP' && MSU.map.fmtYear(3000, 'ad') === '1,051 BC' && MSU.map.fmtYear(0, 'ad') === 'AD 1950' && MSU.map.fmtYear(950, 'ad') === 'AD 1000',
        'year labels (3,000 BP = 1,051 BC, 950 BP = AD 1000)', 'year labels wrong: ' + MSU.map.fmtYear(3000, 'ad') + ' / ' + MSU.map.fmtYear(950, 'ad'));
      // hover / click: a sample
      M.test.drawNow();
      st = M.state();
      const vis = M.test.visibleSamples();
      let sx = null, si = -1;
      for (const i of vis) { const p = M.test.sampleXY(i); if (p[0] > 320 && p[0] < st.w - 420 && p[1] > 20 && p[1] < st.h - 20) { sx = p; si = i; break; } }
      if (sx) {
        const hit = M.test.pickAt(sx[0], sx[1]);
        const okHit = hit && hit.kind === 'sample';
        if (okHit) M.test.showRecord('sample', hit.i);
        const rec = M.test.recordText();
        const id = okHit ? M.test.samplesSet().rows[hit.i][0] : '?';
        check(S, okHit && M.state().recordOpen && rec.indexOf(id) >= 0 && rec.indexOf('mt haplogroup') >= 0,
          'hover / click a sample -> record panel (' + id + ')', 'sample click: hit=' + JSON.stringify(hit) + ', panel open=' + M.state().recordOpen);
      } else fail(S, 'no sample on screen to click');
      // a language: Yoruba
      const yx = M.test.languageXY('yoruba');
      if (yx) {
        M.setOption('samples', false);
        const hit = M.test.pickAt(yx[0], yx[1]);
        const okHit = hit && hit.kind === 'language';
        if (okHit) M.test.showRecord('language', hit.i);
        const rec = M.test.recordText();
        check(S, okHit && rec.indexOf('Yoruba') >= 0 && rec.indexOf('Atlantic-Congo') >= 0 && /in MeeStory U's word lists/.test(rec),
          'click a language -> record panel (Yoruba, Atlantic-Congo, words count)', 'language click: hit=' + JSON.stringify(hit) + ', panel: ' + rec.slice(0, 120));
        // Shift+click = lock the scope to that region, again = whole world
        const r1 = M.test.lockRegionAt(yx[0], yx[1], hit);
        const sc1 = MSU.scope.get().region;
        const r2 = M.test.lockRegionAt(yx[0], yx[1], hit);
        const sc2 = MSU.scope.get().region;
        check(S, r1 === 'africa' && sc1 === 'africa' && r2 === 'all' && sc2 === 'all', 'Shift+click locks the scope to the region (Africa), again = whole world',
          'Shift+click: region ' + r1 + ' / ' + sc1 + ', again ' + r2 + ' / ' + sc2);
        M.setOption('samples', true);
        M.test.closeRecord();
      } else fail(S, 'Yoruba is not on the map (Glottolog point missing?)');
      // map colours follow the Chart Palette; Old Atlas has its own tuned map colours
      MSU.palettes.set('old-atlas');
      const oa = M.state().landFill;
      const tuned = MSU.palettes.get('old-atlas').map[MSU.settings.resolvedTheme() === 'dark' ? 'dark' : 'light'].land;
      MSU.palettes.set('harbour-light');
      const hl = M.state().landFill;
      check(S, oa === tuned && hl && hl !== oa, 'map colours follow the Chart Palette (Old Atlas tuned land ' + oa + ', Harbour Light ' + hl + ')',
        'map colours did not change with the palette (' + oa + ' / ' + hl + ', want ' + tuned + ')');
      MSU.palettes.set(palBefore);
      // the view is kept when you leave the page
      M.test.setView(3, -st.w * 0.6, -st.h * 0.5);
      MSU.shell.open('sources'); await frames(2);
      MSU.shell.open('map'); await frames(3);
      const v = M.state();
      check(S, Math.abs(v.k - 3) < 0.01 && Math.abs(v.x + st.w * 0.6) < 1, 'view kept when you leave the page (zoom ' + v.k.toFixed(2) + ')', 'view not kept: zoom ' + v.k + ', x ' + v.x);
    } finally {
      try { M.test.closeRecord(); M.test.useTestSamples(0); } catch (e) { /* reported above */ }
      MSU.palettes.set(palBefore);
      MSU.settings.set('map', mapBefore);
      MSU.scope.set(scopeBefore);
      M.test.reset();
    }
  }

  // ---------------- Trees (MeeStory U v04) ----------------
  const nf = function (n) { return Number(n).toLocaleString('en-US'); };
  // known lines up the trees (checked in the real files, 5 Dec 2026)
  const CHAINS = {
    mt: [['D4a1', 'D4a', 'D4', 'D'], ['H1', 'H', 'HV'], ['U5b1', 'U5b', 'U5', 'U'], ['L3e1a', 'L3e1', 'L3e', 'L3']],
    y: [['D-M64.1', 'D-M174', 'D'], ['R-M269', 'R1b', 'R1', 'R'], ['E-M2', 'E']],
  };
  function chainOk(m, names) {
    const start = m.byId.get(names[0]);
    if (start === undefined) return names[0] + ' is not in the tree';
    const up = MSU.trees.walkUp(m, start).map(function (v) { return m.ids[v]; });
    let at = 0;
    for (let j = 1; j < names.length; j++) {
      const k = up.indexOf(names[j]);
      if (k <= at) return names[j] + ' is not above ' + names[j - 1] + ' (line: ' + up.slice(0, 8).join(' < ') + ' ...)';
      at = k;
    }
    return '';
  }

  async function testTrees() {
    const S = 'Trees';
    const TR = MSU.trees, TV = MSU.treeview, M = MSU.map;
    if (!check(S, !!(TR && TV), 'trees module loaded', 'trees.js / treeview.js not loaded')) return;
    const treesBefore = MSU.settings.get('trees'), mapBefore = MSU.settings.get('map'), scopeBefore = MSU.scope.get();
    try {
      MSU.scope.reset();
      MSU.settings.set('trees', Object.assign({}, treesBefore || {}, { lock: true, link: true, sel: {}, stars: false }));
      // 1. the models: one root, every row joined, pre-order ranges add up
      for (const kind of ['mt', 'y']) {
        const name = TR.NAME[kind] + ' tree';
        TR.reset();
        const t0 = performance.now();
        const m = TR.model(kind);
        const ms = performance.now() - t0;
        if (!m) {
          if (kind === 'y' && !MSU.data.ready('y_tree')) info(S, name + ': YFull not downloaded on this PC - the Y-DNA checks wait for it');
          else fail(S, name + ' did not build (' + (MSU.data.errors[TR.DATASET[kind]] || 'no data') + ')');
          continue;
        }
        let bad = 0;
        for (let v = 1; v < m.n; v++) { const p = m.parent[v]; if (p < 0 || p >= v || v >= p + m.size[p] || m.depth[v] !== m.depth[p] + 1) bad++; }
        const root = kind === 'y' ? 'Y-Adam' : 'mtMRCA';
        check(S, m.ids[0] === root && m.size[0] === m.n && m.n === m.rows && !bad,
          name + ': root ' + m.ids[0] + ', ' + nf(m.n) + ' branches, all joined, ' + m.maxDepth + ' levels (built in ' + Math.round(ms) + ' ms)',
          name + ': root ' + m.ids[0] + ' (want ' + root + '), ' + nf(m.n) + ' of ' + nf(m.rows) + ' rows joined, ' + m.orphans + ' with a missing parent, ' + bad + ' bad ranges');
        // 2. known lines
        const problems = CHAINS[kind].map(function (c) { return chainOk(m, c); });
        check(S, problems.every(function (p) { return !p; }), name + ': known lines ' + CHAINS[kind].map(function (c) { return c.join(' -> '); }).join('; '),
          name + ': known lines wrong: ' + problems.filter(Boolean).join('; '));
      }
      // ISOGG names (the handoff's D1a2a -> D1a2 -> D1 -> D): learned from AADR's ISOGG column
      if (TR.ready('y') && MSU.data.ready('aadr')) {
        const names = ['D1a2a', 'D1a2', 'D1', 'D'];
        const res = names.map(function (n) { return TR.resolve('y', n); });
        const m = TR.model('y');
        const how = names.map(function (n, j) { return n + ' = ' + (res[j] ? m.ids[res[j].v] + (res[j].how === 'name' ? '' : ' (' + res[j].how + ')') : '?'); }).join(', ');
        if (res.some(function (r) { return !r; })) info(S, 'ISOGG names: not all found (' + how + ') - the AADR samples do not use them all');
        else {
          let inOrder = true;
          for (let j = 0; j + 1 < res.length; j++) if (!TR.inBranch(m, res[j + 1].v, res[j].v)) inOrder = false;
          check(S, inOrder, 'ISOGG names in order D1a2a -> D1a2 -> D1 -> D (' + how + ')', 'ISOGG names out of order: ' + how);
        }
      } else info(S, 'ISOGG name check waits for the YFull tree + AADR downloads');

      // 3. Prolog descends_from / depth / parent = the JS walk
      if (MSU.prolog.ready) {
        let checked = 0, wrong = [];
        const t0 = performance.now();
        for (const kind of ['mt', 'y']) {
          const m = TR.model(kind);
          if (!m) continue;
          const rnd = MSU.rng(kind === 'y' ? 41 : 17);
          const picks = [0, m.byId.get(kind === 'y' ? 'D-M64.1' : 'D4a1')].filter(function (v) { return v !== undefined; });
          while (picks.length < 14) picks.push(Math.floor(rnd() * m.n));
          for (const v of picks) {
            const js = TR.walkUp(m, v).slice(1).map(function (u) { return m.ids[u]; });
            const ans = await MSU.prolog.query('descends_from(' + TR.term(kind, v) + ', ' + kind + '(A))', 400);
            const pr = ans.map(function (a) { return TR.unquote(a.A); });
            const dep = await MSU.prolog.query('depth(' + TR.term(kind, v) + ', D)', 1);
            const d = dep.length ? Number(dep[0].D) : -1;
            if (pr.join('|') !== js.join('|') || d !== m.depth[v]) wrong.push(kind + ' ' + m.ids[v] + ': Prolog ' + pr.length + ' up / depth ' + d + ', JS ' + js.length + ' / ' + m.depth[v]);
            checked++;
          }
          // parent(C, X): the children of one branch
          const p = m.byId.get(kind === 'y' ? 'D' : 'L3');
          if (p !== undefined) {
            const kidsJs = TR.children(m, p, true).map(function (u) { return m.ids[u]; }).sort();
            const ans = await MSU.prolog.query('parent(' + kind + '(C), ' + TR.term(kind, p) + ')', 5000);
            const kidsPl = ans.map(function (a) { return TR.unquote(a.C); }).sort();
            if (kidsPl.join('|') !== kidsJs.join('|')) wrong.push(kind + ' children of ' + m.ids[p] + ': Prolog ' + kidsPl.length + ', JS ' + kidsJs.length);
            checked++;
          }
        }
        const yes = await MSU.prolog.ask("descends_from(mt('D4a1'), mt('D'))");
        const no = await MSU.prolog.ask("descends_from(mt('D'), mt('D4a1'))");
        if (!yes || no) wrong.push("descends_from(mt('D4a1'), mt('D')) = " + yes + ', the other way round = ' + no);
        check(S, checked > 0 && !wrong.length, 'Prolog descends_from/2, depth/2, parent/2 give the same answers as the JS walk (' + checked + ' branches, ' + Math.round(performance.now() - t0) + ' ms)',
          'Prolog and the JS walk differ: ' + (wrong.slice(0, 4).join('; ') || 'nothing checked'));
      } else fail(S, 'Prolog not ready - tree rules not checked: ' + MSU.prolog.lastError);

      // 4. sample names -> the tree (unknown ones kept and listed)
      for (const kind of ['y', 'mt']) {
        const name = TR.NAME[kind];
        if (!TR.ready(kind) || !MSU.data.ready('aadr')) { info(S, name + ' sample names: wait for the ' + (TR.ready(kind) ? 'AADR' : 'tree') + ' download'); continue; }
        const st = TR.stats(kind);
        const found = st.withValue - st.unknown;
        check(S, st.withValue > 0 && found > 0, name + ' sample names: ' + nf(found) + ' of ' + nf(st.withValue) + ' found (' + nf(st.exact) + ' same name, ' + nf(st.snp) + ' SNP, ' + nf(st.isogg) + ' ISOGG, ' + nf(st.closest) + ' closest parent; ' + Math.round(st.ms) + ' ms)',
          name + ' sample names: none found in the tree (' + nf(st.withValue) + ' with a name)');
        if (st.unknown) {
          const list = Array.from(st.unknownNames.entries()).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 8).map(function (e) { return e[0] + (e[1] > 1 ? ' x' + e[1] : ''); });
          info(S, name + ': ' + nf(st.unknownNames.size) + ' names not in the tree (' + nf(st.unknown) + ' samples), kept + listed on the Trees page: ' + list.join(', '));
        }
      }
      // 5. search
      {
        const r1 = TR.search('mt', 'L3', 5);
        let msg = 'L3 -> ' + (r1[0] ? TR.id('mt', r1[0].v) : 'nothing');
        let good = r1.length && TR.id('mt', r1[0].v) === 'L3';
        if (TR.ready('y')) {
          const r2 = TR.search('y', 'M174', 5);
          msg += ', M174 -> ' + (r2[0] ? TR.id('y', r2[0].v) : 'nothing');
          good = good && r2.length && TR.id('y', r2[0].v) === 'D-M174';
          if (MSU.data.ready('aadr')) {
            const r3 = TR.search('y', 'D1a2a', 5);
            const m = TR.model('y'), d = m.byId.get('D');
            msg += ', D1a2a -> ' + (r3[0] ? m.ids[r3[0].v] + ' (' + r3[0].kind + ')' : 'nothing');
            good = good && r3.length && d !== undefined && TR.inBranch(m, d, r3[0].v);
          }
        }
        check(S, good, 'search box: ' + msg, 'search box: ' + msg);
      }

      // 6. the page: collapsible + radial
      MSU.shell.open('trees');
      await frames(2);
      TV.test.setKind('mt');
      TV.test.setView('outline');
      TV.test.closeAll();
      await frames(2);
      const mm = TR.model('mt');
      const vL3 = mm ? mm.byId.get('L3') : undefined;
      if (mm && vL3 !== undefined) {
        TV.test.renderOutline();
        const before = TV.state();
        TV.test.select(vL3);
        await frames(1);
        const st = TV.state();
        check(S, before.rows > 1 && before.renderedRows > 0 && st.selectedId === 'L3' && TV.test.rowOf(vL3) >= 0 && /L3/.test(st.panelText) && /Line to the root/.test(st.panelText),
          'collapsible tree: ' + nf(before.rows) + ' rows open at the start, search + select L3 opens its line and the branch panel',
          'collapsible tree: rows ' + before.rows + ', drawn ' + before.renderedRows + ', selected ' + st.selectedId + ', row ' + TV.test.rowOf(vL3));
        // open / close L3e. v04's test toggled L3e while its row was hidden under a closed L3 (selecting L3 opens
        // only the line above L3), so the row count could not change. v05: put L3e's row on screen first, closed.
        const vE = mm.byId.get('L3e');
        const kids = vE === undefined ? -1 : TR.children(mm, vE, !!(MSU.settings.get('trees') || {}).stars).length;
        if (vE !== undefined) {
          TV.test.showRow(vE);
          if (TV.test.isOpen(vE)) TV.test.toggle(vE);
          check(S, TV.test.rowOf(vE) >= 0, 'L3e row is on screen (its line opened)', 'L3e row is not on screen after opening its line');
        }
        const r0 = TV.state().rows;
        if (vE !== undefined) TV.test.toggle(vE);
        const r1 = TV.state().rows;
        if (vE !== undefined) TV.test.toggle(vE);
        const r2 = TV.state().rows;
        check(S, kids > 0 && r1 - r0 === kids && r2 === r0, 'open / close a branch (L3e: ' + kids + ' sub-branches)', 'open / close L3e: rows ' + r0 + ' -> ' + r1 + ' -> ' + r2 + ' (L3e has ' + kids + ')');
        TV.test.setView('radial');
        await frames(2);
        TV.test.resetRadial();
        TV.test.drawRadial();
        const rd = TV.state().radial;
        check(S, rd && rd.segs > mm.n * 0.9 && rd.labels > 0, 'radial tree draws (' + (rd ? nf(rd.nodes) + ' branches, ' + rd.labels + ' labels' : 'nothing') + ')', 'radial tree: ' + JSON.stringify(rd));
        TV.test.setView('outline');
      } else fail(S, 'mtDNA tree has no L3 - page checks skipped');

      // 7. linked to the map: a branch lights up its samples; a sample opens its branch
      MSU.shell.open('map');
      await frames(2);
      M.test.ready();
      let st = M.state();
      if (st.samplesSource !== 'aadr') { info(S, 'link checks use 3,000 made-up samples (AADR not downloaded)'); M.test.useTestSamples(3000); }
      M.setOption('samples', true);
      const set = M.test.samplesSet();
      const nodes = TR.sampleNodes(set, 'mt');
      const want = function (branchV) {
        let n = 0;
        M.test.visibleSamples().forEach(function (i) { const u = nodes[i]; if (u >= 0 && TR.walkUp(mm, u).indexOf(branchV) >= 0) n++; });
        return n;
      };
      const lit = M.highlight('mt', 'L3');
      const wantL3 = want(vL3);
      check(S, lit > 0 && lit === M.state().lit && lit === wantL3, 'click a branch -> its samples light up on the map (mt L3: ' + nf(lit) + ' samples, the JS walk says ' + nf(wantL3) + ')',
        'branch light-up: map says ' + lit + ', the JS walk says ' + wantL3);
      // a sample -> its branch in the tree
      const litList = M.test.litSamples();
      if (litList.length) {
        const i = litList[0];
        M.test.showRecord('sample', i);
        const btn = M.test.treeButton('mt');
        if (btn) btn.click();
        await frames(2);
        const ts = TV.state();
        const wantId = TR.id('mt', nodes[i]);
        check(S, !!btn && MSU.shell.current === 'trees' && ts.kind === 'mt' && ts.selectedId === wantId,
          'click a sample -> its branch opens in the tree (' + set.rows[i][0] + ' -> ' + wantId + ')',
          'sample -> tree: button ' + !!btn + ', page ' + MSU.shell.current + ', selected ' + ts.selectedId + ' (want ' + wantId + ')');
        MSU.shell.open('map'); await frames(1);
        M.test.closeRecord();
      } else fail(S, 'no lit sample to click');

      // 8. pies: haplogroup share per region (all visible samples with a haplogroup, inside a region box)
      M.highlight(null);
      M.setOption('colorBy', 'mt');
      M.setOption('pies', true);
      const iLat = set.columns.indexOf('lat'), iLon = set.columns.indexOf('lon'), iMt = set.columns.indexOf('mt');
      // (the map keeps lat / lon as 32-bit numbers: the same rounding here, so a sample on a box edge counts the same)
      const regionOf = function (r) { return MSU.scope.regionOf(Math.fround(Number(r[iLat])), Math.fround(Number(r[iLon]))); };
      let wantPie = 0;
      M.test.visibleSamples().forEach(function (i) { const r = set.rows[i]; if (MSU.map.topMt(r[iMt]) && regionOf(r)) wantPie++; });
      st = M.state();
      const pies = M.test.pies();
      const partsOk = pies.every(function (p) { return p.parts.length <= 6 && p.parts.reduce(function (s, q) { return s + q.n; }, 0) === p.n; });
      check(S, st.pies > 0 && st.pieTotal === wantPie && partsOk, 'haplogroup share per region: ' + st.pies + ' pies, ' + nf(st.pieTotal) + ' samples (' + pies.slice(0, 3).map(function (p) { return p.name + ' ' + p.parts[0].label + ' ' + Math.round(100 * p.parts[0].n / p.n) + '%'; }).join(', ') + ')',
        'pies: ' + st.pies + ' pies, ' + st.pieTotal + ' samples, the data says ' + wantPie + ', parts add up: ' + partsOk);
      M.highlight('mt', 'L3');
      const litPies = M.state().pieTotal;
      let wantLitPie = 0;
      M.test.litSamples().forEach(function (i) { const r = set.rows[i]; if (regionOf(r)) wantLitPie++; });
      check(S, litPies === wantLitPie, 'pies with a lit branch = its sub-branches (' + nf(litPies) + ' samples)', 'pies with L3 lit: ' + litPies + ', want ' + wantLitPie);
      M.setOption('pies', false);
      M.highlight(null);

      // 9. Scope + Lock: a branch as the scope, the map follows; locked = clicks do not move it
      MSU.scope.set({ branch: null });
      MSU.settings.set('trees', Object.assign({}, MSU.settings.get('trees') || {}, { lock: true }));
      const vH = mm.byId.get('H');
      TV.test.select(vH);
      const lockedOk = MSU.scope.get().branch === null;
      MSU.scope.set({ branch: { tree: 'mt', id: 'L3' } });
      const chip = MSU.$('#scope-text') ? MSU.$('#scope-text').textContent : '';
      const vis = M.state().visibleSamples;
      let wantVis = 0;
      for (let i = 0; i < set.rows.length; i++) {
        const r = set.rows[i];
        if (r[iLat] === null || r[iLon] === null || r[iLat] === '' || r[iLon] === '') continue;
        const u = nodes[i];
        if (u >= 0 && TR.walkUp(mm, u).indexOf(vL3) >= 0) wantVis++;
      }
      MSU.settings.set('trees', Object.assign({}, MSU.settings.get('trees') || {}, { lock: false }));
      TV.test.select(vH);
      const follows = MSU.scope.get().branch;
      check(S, lockedOk && chip.indexOf('mtDNA L3') >= 0 && vis === wantVis && follows && follows.id === 'H',
        'Scope + Lock: mt L3 as the scope -> the map shows its ' + nf(vis) + ' samples, chip "' + chip + '"; locked = a click keeps the scope, unlocked = it follows (H)',
        'Scope + Lock: locked kept=' + lockedOk + ', chip "' + chip + '", map ' + vis + ' (want ' + wantVis + '), unlocked follows=' + (follows ? follows.id : 'no'));
    } finally {
      try { M.highlight(null); M.test.closeRecord(); M.test.useTestSamples(0); } catch (e) { /* reported above */ }
      MSU.settings.set('trees', treesBefore);
      MSU.settings.set('map', mapBefore);
      MSU.scope.set(scopeBefore);
      try { M.test.reset(); TV.test.closeAll(); } catch (e) { /* reported above */ }
      MSU.shell.open('map');
    }
  }

  // benchmark: open the full Y tree (build + samples + every branch open in the collapsible view), then the radial
  async function benchTrees(S) {
    const TR = MSU.trees, TV = MSU.treeview;
    if (!TR || !TV) return;
    const kind = TR.ready('y') ? 'y' : 'mt';
    if (!TR.ready(kind)) { fail(S, 'trees: no tree to open'); return; }
    if (kind === 'mt') info(S, 'trees: the YFull Y tree is not downloaded on this PC, so the benchmark opens the mtDNA tree', true);
    const treesBefore = MSU.settings.get('trees');
    try {
      MSU.shell.open('trees');
      await frames(2);
      TV.test.setKind(kind);
      TV.test.setView('outline');
      await frames(2);
      TR.reset();
      TV.test.closeAll();
      const t0 = performance.now();
      const m = TR.model(kind);
      const t1 = performance.now();
      TR.realSamples(kind);
      const t2 = performance.now();
      TV.test.openAll();
      TV.test.renderOutline();
      const t3 = performance.now();
      timed(S, 'open the full ' + TR.NAME[kind] + ' tree (' + nf(m.n) + ' branches, all open)', t3 - t0, BUDGET.treeOpenMs);
      info(S, 'trees: build ' + Math.round(t1 - t0) + ' ms, samples ' + Math.round(t2 - t1) + ' ms, collapsible view ' + Math.round(t3 - t2) + ' ms (' + nf(TV.state().rows) + ' rows)', true);
      TV.test.setView('radial');
      await frames(2);
      TV.test.resetRadial();
      const t4 = performance.now();
      TV.test.drawRadial();
      const t5 = performance.now();
      const rd = TV.state().radial;
      timed(S, 'radial: lay out + draw the whole ' + TR.NAME[kind] + ' tree' + (rd ? ' (' + nf(rd.nodes) + ' branches)' : ''), t5 - t4, BUDGET.treeRadialMs);
      const t6 = performance.now();
      TV.test.drawRadial();
      info(S, 'radial: next frames ' + Math.round(performance.now() - t6) + ' ms (layout kept)', true);
    } finally {
      TV.test.closeAll();
      MSU.settings.set('trees', treesBefore);
      TV.test.setKind((treesBefore && treesBefore.kind) || 'y');
      TV.test.setView((treesBefore && treesBefore.view) || 'outline');
      MSU.shell.open('map');
    }
  }

  // ---------------- Words (MeeStory U v05) ----------------
  // 20 known words -> Dolgopolsky sound classes + key (first two consonant classes; a word that starts with a vowel starts with H)
  // lang '' = IPA straight from the word lists
  const KNOWN_WORDS = [
    ['japanese', 'kuchi', 'KVKV', 'KK'], ['japanese', 'mimi', 'MVMV', 'MM'], ['japanese', 'hana', 'HVNV', 'HN'],
    ['japanese', 'watashi', 'WVTVSV', 'WT'], ['japanese', 'みみ', 'MVMV', 'MM'],
    ['hebrew', 'ajin', 'VJVN', 'HJ'], ['hebrew', 'עין', 'HJN', 'HJ'], ['hebrew', 'שלום', 'SRWM', 'SR'], ['hebrew', 'ozen', 'VSVN', 'HS'],
    ['hausa', 'ƙásáa', 'KVSV', 'KS'], ['hausa', 'tàɓóo', 'TVPV', 'TP'], ['hausa', 'yàashíi', 'JVSV', 'JS'], ['hausa', 'cikii', 'KVKV', 'KK'],
    ['yoruba', 'ọ̀rọ̀', 'VRV', 'HR'], ['yoruba', 'gbogbo', 'KVKV', 'KK'], ['yoruba', 'oju', 'VKV', 'HK'],
    ['igbo', 'anya', 'VNV', 'HN'], ['igbo', 'ụlọ', 'VRV', 'HR'], ['igbo', 'nkịta', 'NKVTV', 'NK'],
    ['', 'kɯt͡ɕi', 'KVKV', 'KK'],
  ];
  const KNOWN_ROMAJI = [['mʲimʲi', 'mimi', 'みみ'], ['kɯt͡ɕi', 'kuchi', 'くち'], ['hänä', 'hana', 'はな'], ['wɐtɐʃi', 'watashi', 'わたし'], ['kʲibo̞ː', 'kibō', 'きぼう']];

  async function testWords() {
    const S = 'Words';
    const WD = MSU.words, WV = MSU.wordsview;
    if (!check(S, !!WD && !!WV, 'words module loaded', 'words.js / wordsview.js not loaded')) return;
    const bare = function (x) { return String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
    const t0 = performance.now();
    const m = WD.model();
    const ms = performance.now() - t0;
    if (!check(S, !!m, 'word model', 'word model not made - word lists not loaded (' + (MSU.data.errors.words || MSU.data.status.words) + ')')) return;
    const per = MSU.sources.LANGUAGES.map(function (l) { return { n: l.name, c: m.words.filter(function (w) { return w.lang === l.id; }).length }; });
    check(S, m.words.length === MSU.data.rowCount('words') && per.every(function (x) { return x.c > 0; }),
      'word model: ' + nf(m.words.length) + ' words, ' + nf(m.concepts.length) + ' concepts, all ' + per.length + ' languages (built in ' + Math.round(ms) + ' ms)',
      'word model: ' + m.words.length + ' words (data has ' + MSU.data.rowCount('words') + '), ' + per.map(function (x) { return x.n + ' ' + x.c; }).join(', '));

    // a known concept in each language: EYE (Concepticon 1248)
    const eye = m.byKey.get('c1248');
    const want = {
      japanese: function (w) { return w.script === '目'; }, hebrew: function (w) { return w.script === 'עין'; },
      yoruba: function (w) { return bare(w.form) === 'oju'; }, igbo: function (w) { return /ɲ/.test(w.ipa); }, hausa: function (w) { return bare(w.form) === 'idoo' || bare(w.form) === 'ido'; },
      tagalog: function (w) { return bare(w.form) === 'mata'; }, // v21: built in (ABVD matá, ASJP mata)
      nahuatl: function (w) { return /telolo/.test(bare(w.form)) || w.ipa === 'iʃ'; }, // v22: built in (Uto-Aztecan iiš-telolo-tl, ASJP iS)
    };
    const found = [], bad = [];
    Object.keys(want).forEach(function (l) {
      const ws = eye && eye.byLang[l] || [];
      const hit = ws.find(want[l]);
      if (hit) found.push(hit.main); else bad.push(MSU.sources.language(l).name + ': ' + (ws.map(function (w) { return w.main; }).join(' / ') || 'no word'));
    });
    check(S, eye && !bad.length, 'a known concept in each language: eye = ' + found.join(', '), 'concept eye: ' + (eye ? bad.join('; ') : 'Concepticon 1248 not in the word lists'));
    const jaEye = eye && (eye.byLang.japanese || []).find(want.japanese);
    check(S, jaEye && jaEye.romaji === 'me' && jaEye.kana === 'め', 'Japanese shows romaji + kana: 目 = me, め', 'Japanese eye: romaji ' + (jaEye && jaEye.romaji) + ', kana ' + (jaEye && jaEye.kana));

    // sound classes
    const wrong = [];
    KNOWN_WORDS.forEach(function (k) {
      const r = k[0] ? WD.classify(k[0], k[1]) : WD.classes(k[1]);
      if (r.classes !== k[2] || r.key2 !== k[3]) wrong.push(k[1] + ' = ' + r.classes + '/' + r.key2 + ' (want ' + k[2] + '/' + k[3] + ')');
    });
    check(S, !wrong.length, 'sound classes for ' + KNOWN_WORDS.length + ' known words (kuchi KVKV, עין HJN, ƙásáa KVSV, ọ̀rọ̀ VRV, nkịta NKVTV …)',
      'sound classes: ' + wrong.length + ' of ' + KNOWN_WORDS.length + ' wrong: ' + wrong.slice(0, 6).join('; '));
    const rw = [];
    KNOWN_ROMAJI.forEach(function (k) { const r = WD.romaji(k[0]), kk = WD.kana(r); if (r !== k[1] || kk !== k[2]) rw.push(k[0] + ' -> ' + r + ' ' + kk + ' (want ' + k[1] + ' ' + k[2] + ')'); });
    if (WD.kanaToRomaji('きょう') !== 'kyou') rw.push('きょう -> ' + WD.kanaToRomaji('きょう') + ' (want kyou)');
    check(S, !rw.length, 'romaji + kana from the IPA (mʲimʲi = mimi みみ, kɯt͡ɕi = kuchi くち, kʲibo̞ː = kibō きぼう)', 'romaji / kana: ' + rw.join('; '));

    // the page
    const before = WV.test.options();
    const clear = { tab: 'table', a: '', b: '', concept: '', search: '', sort: 'langs', label: '', minConf: 0, source: '' };
    const sp = MSU.store.space('selftest_words');
    try {
      MSU.shell.open('words');
      WV.test.setFilters(clear);
      await frames(2);
      const scopeL = MSU.scope.get().languages;
      let st = WV.state();
      const wantAll = m.concepts.filter(function (c) { return scopeL.some(function (l) { return c.byLang[l]; }); }).length;
      check(S, st.rows === wantAll && st.renderedRows > 0 && st.cols.join() === scopeL.join(),
        'word table: ' + nf(st.rows) + ' concepts x ' + st.cols.length + ' languages, ' + st.renderedRows + ' rows drawn',
        'word table: ' + st.rows + ' rows (want ' + wantAll + '), drawn ' + st.renderedRows + ', columns ' + st.cols.join(','));
      // language pair
      WV.test.setFilters({ a: 'japanese', b: 'hebrew' });
      st = WV.state();
      const wantPair = m.concepts.filter(function (c) { return c.byLang.japanese && c.byLang.hebrew; }).length;
      check(S, st.rows === wantPair && st.cols.join() === 'japanese,hebrew', 'filter: language pair Japanese ⇄ Hebrew = ' + nf(st.rows) + ' concepts both have',
        'pair filter: ' + st.rows + ' rows (want ' + wantPair + '), columns ' + st.cols.join(','));
      // scripts: Hebrew right-to-left, Japanese kanji + romaji
      // v06 fix: read the Hebrew cell BEFORE asking for the Japanese one - cell() draws the row again, and the old
      // Hebrew element (no longer on the page) then has no computed direction (v05 FAIL "direction " = empty).
      const heCell = WV.test.cell('c1248', 'hebrew');
      const heMain = heCell && heCell.querySelector('.wd-main');
      const heDir = heMain ? (heMain.isConnected ? getComputedStyle(heMain).direction : 'not on the page') : '?';
      const jaCell = WV.test.cell('c1248', 'japanese');
      const jaMain = jaCell && jaCell.querySelector('.wd-main');
      check(S, heMain && heMain.getAttribute('dir') === 'rtl' && heDir === 'rtl' && heMain.getAttribute('lang') === 'he' && heMain.textContent === 'עין',
        'Hebrew shows right-to-left (עין, dir rtl)', 'Hebrew cell: ' + (heMain ? heMain.textContent + ', dir ' + heMain.getAttribute('dir') + ', direction ' + heDir : 'not drawn'));
      const jaTr = jaCell && jaCell.querySelector('.wd-trans');
      check(S, jaMain && jaMain.textContent === '目' && jaMain.getAttribute('lang') === 'ja' && jaTr && /^me\b/.test(jaTr.textContent),
        'Japanese cell: kanji + romaji + kana (' + (jaMain ? jaMain.textContent : '') + ' ' + (jaTr ? jaTr.textContent : '') + ')',
        'Japanese cell: ' + (jaCell ? jaCell.textContent : 'not drawn'));
      // fonts for the scripts (bundled: Noto Sans JP / Hebrew / Noto Sans for the tone marks and hooked letters)
      if (document.fonts && document.fonts.load) {
        const fl = [['Noto Sans JP', '目耳'], ['Noto Sans Hebrew', 'עין'], ['Noto Sans', 'ọ̀rọ̀ ṣ ị ụ ṅ ɓ ɗ ƙ ƴ']];
        const miss = [];
        for (const f of fl) { try { const faces = await document.fonts.load('16px "' + f[0] + '"', f[1]); if (!faces.length) miss.push(f[0]); } catch (e) { miss.push(f[0] + ' (' + e.message + ')'); } }
        check(S, !miss.length, 'fonts for the scripts load (Noto Sans JP, Noto Sans Hebrew, Noto Sans for tone marks + hooked letters)', 'fonts not found: ' + miss.join(', '));
      }
      // concept + search
      WV.test.setFilters({ a: '', b: '', concept: 'water' });
      const keysW = WV.test.rowKeys();
      const allWater = keysW.every(function (k) { return m.byKey.get(k).name.indexOf('water') >= 0; });
      WV.test.setFilters({ concept: '', search: 'עין' });
      const keysS = WV.test.rowKeys();
      check(S, keysW.length > 0 && allWater && keysS.indexOf('c1248') >= 0, 'filter: concept "water" (' + keysW.length + ' concepts), search עין finds eye',
        'concept "water": ' + keysW.length + ' rows (all water: ' + allWater + '); search עין: ' + keysS.slice(0, 5).join(', '));

      // claims: save / edit / delete (in a test space - E's claims are not touched)
      await sp.destroy();
      await WV.test.useSpace('selftest_words');
      WV.test.newClaim({ a: { lang: 'yoruba', script: '', translit: 'oju', meaning: 'eye' }, b: { lang: 'hebrew', script: 'עין', translit: 'ayin', meaning: 'eye' },
        source: { book: 'Selftest book', page: '12', link: '' }, label: 'chance', confidence: 2, note: 'self test' });
      await frames(1);
      const yIn = WV.test.input('a.script');
      if (yIn) { yIn.value = ''; ['ọ', '̀', 'r', 'ọ', '̀'].forEach(function (t) { WV.test.insertText(yIn, t); }); }
      const heIn = WV.test.input('b.script');
      check(S, heIn && heIn.dir === 'rtl', 'claim editor: Hebrew box is right-to-left', 'claim editor: Hebrew box dir = ' + (heIn ? heIn.dir : 'missing'));
      const res = await WV.test.save();
      const want1 = 'ọ̀rọ̀'.normalize('NFC');
      sp.doc = null; // read back from the file
      const back = res.ok ? await MSU.words.claims.get(res.rec.id) : null;
      check(S, back && back.a.script === want1 && back.b.script === 'עין' && back.label === 'chance' && back.confidence === 2 && back.source.page === '12',
        'claim save + read back (Yoruba ọ̀rọ̀ typed with the letter buttons, Hebrew עין, label, confidence, source)',
        'claim save: ' + (res.ok ? JSON.stringify(back) : res.error));
      if (back) {
        await WV.test.edit(back.id);
        const d = WV.test.draft();
        d.label = 'borrowed'; d.confidence = 4;
        await WV.test.save();
        sp.doc = null;
        const b2 = await MSU.words.claims.get(back.id);
        check(S, b2 && b2.label === 'borrowed' && b2.confidence === 4 && b2.created === back.created && (await MSU.words.claims.list()).length === 1,
          'claim edit (label chance -> borrowed, confidence 2 -> 4, still 1 claim)', 'claim edit: ' + JSON.stringify(b2));
      }
      WV.test.newClaim({ a: { lang: 'yoruba', script: '', translit: '' }, b: { lang: 'hebrew', script: 'עין' } });
      const bad1 = await WV.test.save();
      check(S, !bad1.ok && /word A/.test(bad1.error), 'a claim without word A is refused (' + (bad1.error || '') + ')', 'empty word A was saved');
      // filters on the claim list
      await MSU.words.claims.save({ a: { lang: 'japanese', translit: 'mimi', meaning: 'ear' }, b: { lang: 'yoruba', translit: 'eti', meaning: 'ear' }, label: 'unknown', confidence: 1, source: { book: 'Other notes' } });
      await WV.test.loadClaims();
      const shown = function (f) { WV.test.setFilters(Object.assign({}, clear, { tab: 'claims' }, f)); return WV.state().shownClaims; };
      const fr = [shown({}), shown({ a: 'hebrew', b: 'yoruba' }), shown({ label: 'borrowed' }), shown({ minConf: 4 }), shown({ source: 'other' }), shown({ search: 'mimi' }), shown({ concept: 'ear' })];
      check(S, fr.join() === '2,1,1,1,1,1,1', 'claim filters: all 2, pair 1, label 1, confidence 1, source 1, search 1, concept 1', 'claim filters gave ' + fr.join(', ') + ' (want 2,1,1,1,1,1,1)');
      if (back) {
        await WV.test.edit(back.id);
        const gone = await WV.test.remove();
        check(S, gone && !(await MSU.words.claims.get(back.id)) && (await MSU.words.claims.list()).length === 1, 'claim delete', 'claim delete did not work');
      }
    } finally {
      await WV.test.useSpace('main');
      try { await sp.destroy(); } catch (e) { fail(S, 'could not delete the test claims: ' + (e && e.message || e)); }
      WV.test.restore(before);
      MSU.shell.open('map');
    }
  }

  // benchmark: build the word model again + draw the word table
  async function benchWords(S) {
    if (!MSU.words || !MSU.data.ready('words')) { info(S, 'words: word lists not loaded - no words benchmark', true); return; }
    const before = MSU.wordsview.test.options();
    try {
      MSU.shell.open('words');
      MSU.wordsview.test.setFilters({ tab: 'table', a: '', b: '', concept: '', search: '', sort: 'langs' });
      await frames(2);
      MSU.words.reset();
      const t0 = performance.now();
      const m = MSU.words.model();
      const t1 = performance.now();
      MSU.wordsview.test.renderTable();
      const t2 = performance.now();
      timed(S, 'words: build the word model + draw the table (' + nf(m.words.length) + ' words)', t2 - t0, BUDGET.wordsMs);
      info(S, 'words: model ' + Math.round(t1 - t0) + ' ms, table ' + Math.round(t2 - t1) + ' ms', true);
    } finally {
      MSU.wordsview.test.restore(before);
      MSU.shell.open('map');
    }
  }

  // ================================================================ v06: Chance (chance check, scan, suggestions)
  async function testChance() {
    const S = 'Chance';
    const C = MSU.chance, WV = MSU.wordsview;
    if (!check(S, !!C && !!MSU.knob, 'chance module + knobs loaded', 'chance.js / knob.js not loaded')) return;
    const lv = [C.levText('kitten', 'sitting'), C.levText('', 'abc'), C.levText('flaw', 'lawn'), C.levText('same', 'same')];
    check(S, lv.join() === '3,3,2,0', 'Levenshtein: kitten/sitting 3, ""/abc 3, flaw/lawn 2, same/same 0', 'Levenshtein gave ' + lv.join(', ') + ' (want 3, 3, 2, 0)');
    // method checks (the built-in list needs no word lists)
    const sem = C.controlSemitic({ runs: 1000, seed: 1 });
    check(S, sem.p < 0.05 && sem.observed > sem.mean, 'method check: Hebrew - Arabic (' + sem.n + ' known cognates) ' + sem.observed + ' matches, chance about ' + sem.mean.toFixed(1) + ' -> above chance',
      'method check Hebrew - Arabic: ' + sem.observed + ' matches, chance about ' + sem.mean.toFixed(1) + ', ' + Math.round(sem.p * 1000) / 10 + '% of shuffles as good (want above chance)');
    // suggestions (a made-up rule set, so E's rules.pl does not matter)
    const cl = function (a, b) { return { a: { lang: 'hebrew', translit: a }, b: { lang: 'japanese', translit: b } }; };
    const sg = [
      C.suggest(cl('shaka', 'saka'), { rules: new Set(['sh|s']) }).label,
      C.suggest(cl('shaka', 'saka'), { rules: new Set() }).label,
      C.suggest(cl('kasa', 'kasa'), { rules: new Set() }).label,
      C.suggest(cl('dam', 'mimi'), { rules: new Set() }).label,
    ];
    check(S, sg.join() === 'inherited,unknown,borrowed,chance', 'label suggestions: rule fits = inherited, look-alike = unknown, same word = borrowed, different = chance',
      'label suggestions gave ' + sg.join(', ') + ' (want inherited, unknown, borrowed, chance)');
    // claim check on a made-up list (3 of 3 share the key)
    const cc = C.checkClaims([cl('kasa', 'kasa'), cl('dam', 'dama'), cl('mimi', 'mimi')], { runs: 200, seed: 1 });
    check(S, cc.n === 3 && cc.observed === 3 && /cannot show/.test(cc.note), 'claim check: 3 of 3 made-up claims match, with the plain note', 'claim check: ' + cc.observed + ' of ' + cc.n);

    if (!MSU.data.ready('words') || !MSU.words.model()) { fail(S, 'word lists not loaded - no word-list checks'); return; }
    const r1 = C.checkPair('japanese', 'hebrew', { runs: 1000, seed: 7 }), r2 = C.checkPair('japanese', 'hebrew', { runs: 1000, seed: 7 });
    const histSum = r1.hist.reduce(function (s, x) { return s + x; }, 0);
    check(S, r1.observed === r2.observed && r1.mean === r2.mean && r1.p === r2.p && histSum === 1000 && r1.observed <= r1.n,
      'same seed -> same result (Japanese - Hebrew: ' + r1.observed + ' of ' + nf(r1.n) + ', chance about ' + r1.mean.toFixed(1) + ', ' + Math.round(r1.p * 1000) / 10 + '% as good)',
      'chance check not repeatable: ' + [r1.observed, r1.mean, r1.p].join('/') + ' vs ' + [r2.observed, r2.mean, r2.p].join('/') + ', shuffles counted ' + histSum);
    const self = C.controlSelf('japanese', { runs: 1000, seed: 1 });
    check(S, Math.abs(self.z) < 3, 'method check: Japanese against itself shuffled = about chance (' + self.observed + ' vs ' + self.mean.toFixed(1) + ')',
      'Japanese against itself shuffled: ' + self.observed + ' vs chance ' + self.mean.toFixed(1) + ' (z ' + self.z.toFixed(1) + ', want within 3)');
    info(S, 'Japanese - Yoruba: ' + (function () { const r = C.checkPair('japanese', 'yoruba', { runs: 1000, seed: 1 }); return r.observed + ' of ' + r.n + ', chance about ' + r.mean.toFixed(1) + ' (' + Math.round(r.p * 1000) / 10 + '% as good)'; })());

    // the Words page tabs
    const before = WV.test.options();
    try {
      MSU.shell.open('words');
      WV.test.setFilters({ tab: 'check', a: 'japanese', b: 'hebrew', runs: 1000, seed: 1 });
      await frames(2);
      const ck = WV.test.check();
      check(S, ck && ck.n > 0 && /Chance check/.test(WV.test.boxText('check')), 'Check tab: chance check shown (' + (ck ? ck.observed + ' of ' + ck.n : '-') + ')', 'Check tab: no result (' + WV.test.boxText('check').slice(0, 80) + ')');
      const co = await WV.test.corrReady();
      check(S, co && co.pairs.length > 0 && co.aligned > 0, 'correspondence finder: ' + (co ? nf(co.pairs.length) + ' sound pairs, ' + co.regular + ' look regular, ' + co.once + ' once' : ''), 'correspondence finder gave nothing');
      // a rule changes the finder (in memory - E's rules.pl is not touched)
      if (co) {
        const e = co.pairs.find(function (x) { return !x.same && !x.rule && x.obs >= 2; });
        if (e) {
          const base = C.correspond('japanese', 'hebrew', new Set(), { runs: 50 });
          const withR = C.correspond('japanese', 'hebrew', new Set([e.x + '|' + e.y]), { runs: 50 });
          const p2 = withR.pairs.find(function (x) { return x.x === e.x && x.y === e.y; });
          check(S, withR.fit.observed >= base.fit.observed && p2 && p2.rule && withR.rules === 1, 'a sound rule changes the finder (' + e.x + ' ⇄ ' + e.y + ': fits ' + base.fit.observed + ' -> ' + withR.fit.observed + ')',
            'a rule did not change the finder: ' + base.fit.observed + ' -> ' + withR.fit.observed);
        } else info(S, 'no sound pair seen twice to try a rule with');
      }
      // Scan
      WV.test.setFilters({ tab: 'scan', scanSame: true, scanAny: false, scanPct: 0, scanOn: 'sounds' });
      await frames(1);
      const s0 = await WV.test.runScan();
      const allSame = s0 && s0.rows.every(function (r) { return r.d === 0 && r.same; });
      check(S, s0 && !s0.cancelled && allSame && s0.chance, 'Scan, same meaning, knob at 0%: ' + (s0 ? nf(s0.found) + ' identical-sounding pairs, chance about ' + s0.chance.mean.toFixed(1) : ''),
        'Scan at 0%: ' + (s0 ? s0.found + ' found, all identical + same meaning: ' + allSame : 'no result'));
      WV.test.setFilters({ scanPct: 25 });
      const s25 = await WV.test.runScan();
      await frames(1);
      check(S, s25 && s25.found >= s0.found && s25.rows.every(function (r) { return r.d <= C.maxEdits(r.len, r.len, 25); }) && (s25.found === 0 || WV.test.scanRows() > 0),
        'Scan, knob at 25%: ' + (s25 ? nf(s25.found) + ' pairs (' + (s25.found > s0.found ? 'more than' : 'the same as') + ' at 0%), rows drawn ' + WV.test.scanRows() : ''), 'Scan at 25%: ' + (s25 ? s25.found + ' (0%: ' + s0.found + '), rows ' + WV.test.scanRows() : 'no result'));
      const sAny = (WV.test.setFilters({ scanSame: false, scanAny: true, scanPct: 0 }), await WV.test.runScan());
      check(S, sAny && sAny.found >= s0.found && sAny.rows.some(function (r) { return r.same; }) === (s0.found > 0), 'Scan, any meaning at 0%: ' + (sAny ? nf(sAny.found) + ' pairs of ' + nf(sAny.compared) + ' (' + sAny.rows.filter(function (r) { return r.same; }).length + ' with the same meaning)' : ''),
        'Scan any meaning: ' + (sAny ? sAny.found + ' (same meaning only: ' + s0.found + ')' : 'no result'));
      // the knob: keys turn it
      const kn = WV.test.knob();
      if (kn) {
        const v0 = kn.value(), v1 = kn.key('ArrowUp'), v2 = kn.key('Home');
        check(S, v1 === Math.min(60, v0 + 5) && v2 === 0 && kn.el.getAttribute('role') === 'slider', 'Levenshtein knob: arrow up = +5%, Home = 0% (role slider)', 'knob: ' + v0 + ' -> ' + v1 + ' -> ' + v2);
        for (let i = 0; i < 300 && WV.state().scanning; i++) await MSU.sleep(30); // the knob starts a new scan
      } else fail(S, 'Levenshtein knob not drawn');
      // suggestions on claims (pair cache + rules from Prolog)
      const sgx = WV.test.suggest({ a: { lang: 'japanese', translit: 'kasa' }, b: { lang: 'hebrew', translit: 'kasa' }, label: 'unknown' });
      check(S, sgx && ['inherited', 'borrowed', 'chance', 'unknown'].indexOf(sgx.label) >= 0 && sgx.why, 'claim editor gets a label suggestion (' + (sgx ? sgx.label : '-') + ')', 'no label suggestion');
    } finally {
      WV.test.restore(before);
      MSU.shell.open('map');
    }
  }

  // ================================================================ v07: Charts (the chart engine + the 12 Compare charts)
  const COMPARE_IDS = ['bar', 'column', 'grouped', 'stacked', 'stacked100', 'lollipop', 'dot', 'dumbbell', 'diverging', 'radar', 'multiples', 'cloud'];
  async function testCharts() {
    const S = 'Charts';
    const C = MSU.charts, T = C && C.test, CD = MSU.chartdata;
    if (!check(S, !!C && !!CD && !!T, 'chart engine loaded', 'charts.js / chartdata.js not loaded')) return;
    const ids = C.list().map(function (d) { return d.id; });
    check(S, COMPARE_IDS.every(function (id) { return ids.indexOf(id) >= 0; }) && ids.length >= 12, '12 Compare charts registered (' + COMPARE_IDS.map(function (id) { const d = C.list().find(function (x) { return x.id === id; }); return d ? d.name : id; }).join(', ') + '; ' + ids.length + ' charts in all)',
      'registered charts: ' + ids.join(', ') + ' (want ' + COMPARE_IDS.join(', ') + ')');

    // every chart: made-up data and no data; Table total = chart total; PNG + SVG export (in memory - no files written)
    // (the table charts: Compare + v08's Donut and Waffle. Sunburst, Treemap ... have their own made-up tree in Composition)
    const bad = [], badEmpty = [], badTot = [], badExp = [];
    let minPng = Infinity, minSvg = Infinity;
    const tableCharts = C.list().filter(function (d) { return T.kindOf(d.id) === 'table'; });
    for (const d of tableCharts) {
      const nSer = d.series === 'no' ? 1 : d.series === 'two' ? 2 : 3;
      let r = null;
      try { r = T.drawWith(d.id, CD.demo(8, nSer, 5), { labels: true }); }
      catch (e) { bad.push(d.id + ': ' + (e && e.message || e)); continue; }
      try {
        if (r.empty || r.error || r.marks < 1) bad.push(d.id + ': ' + (r.error || 'drew nothing'));
        else if (Math.abs(r.total - r.tableTotal) > 0.05) badTot.push(d.id + ' chart ' + r.total + ' vs table ' + r.tableTotal);
        else {
          if (!/^<\?xml/.test(r.svgText) || r.svgText.indexOf('<svg') < 0) badExp.push(d.id + ' SVG');
          minSvg = Math.min(minSvg, r.svgText.length);
          const png = await T.pngOf(r.node);
          if (!png || png.size < 500) badExp.push(d.id + ' PNG ' + (png ? png.size : 0) + ' bytes');
          else minPng = Math.min(minPng, png.size);
        }
      } catch (e) { badExp.push(d.id + ': ' + (e && e.message || e)); }
      finally { r.cleanup(); }
      try {
        const e = T.drawWith(d.id, CD.emptyTable());
        if (!e.empty || !e.node.querySelector('.ch-empty') || e.error) badEmpty.push(d.id);
        e.cleanup();
      } catch (e) { badEmpty.push(d.id + ': ' + (e && e.message || e)); }
    }
    check(S, !bad.length, 'every table chart draws with made-up data (' + tableCharts.length + ' of ' + tableCharts.length + ')', 'charts that did not draw: ' + bad.join('; '));
    check(S, !badEmpty.length, 'every chart draws "nothing to show" with no data', 'no-data problems: ' + badEmpty.join('; '));
    check(S, !badTot.length, 'Table total = chart total on every chart', 'totals differ: ' + badTot.join('; '));
    check(S, !badExp.length && isFinite(minPng), 'export makes a PNG and an SVG for every chart (smallest PNG ' + nf(minPng) + ' bytes, SVG ' + nf(minSvg) + ' chars)', 'export: ' + badExp.join('; '));

    // the page with real data
    const before = T.state();
    const scopeBefore = MSU.scope.get();
    const sp = MSU.store.space('selftest_charts');
    try {
      MSU.scope.reset();
      MSU.shell.open('charts');
      await frames(2);
      const set = MSU.data.get('aadr');
      if (set) {
        await T.choose('bar');
        let t = await T.set({ measure: 'samples', dim: 'region', series: '', topN: 0, minPct: 0, showAs: 'count', log: false, labels: true, sort: '', other: true });
        const iLat = set.columns.indexOf('lat'), iLon = set.columns.indexOf('lon');
        let want = 0;
        set.rows.forEach(function (r) { if (MSU.scope.regionOf(r[iLat], r[iLon])) want++; });
        const dr = T.drawn();
        check(S, t && t.total === want && dr && Math.abs(dr.total - t.total) < 0.05 && dr.marks >= t.cats.length,
          'Bar: samples by region = the data (' + nf(want) + ' samples in ' + (t ? t.cats.length : 0) + ' regions), chart = table',
          'Bar samples by region: table ' + (t && t.total) + ', chart ' + (dr && dr.total) + ', want ' + want);
        // control table: each chart shows only its options
        const cBar = T.controls();
        await T.choose('stacked');
        const cSt = T.controls();
        await T.choose('radar');
        const cRad = T.controls();
        check(S, cBar.indexOf('series') < 0 && cBar.indexOf('log') >= 0 && cSt.indexOf('series') >= 0 && cSt.indexOf('log') < 0 && cRad.indexOf('log') < 0,
          'control table: each chart shows only its options (Bar: no Split by; Stacked: Split by, no log; Radar: no log)',
          'controls - Bar: ' + cBar.join(',') + ' | Stacked: ' + cSt.join(',') + ' | Radar: ' + cRad.join(','));
        await T.choose('bar');
        t = T.shaped();
        // Table view
        const shownT = T.view('table');
        await frames(1);
        const totTxt = T.tableTotalText(), rowsT = T.tableRows();
        T.view('chart');
        check(S, shownT && rowsT === t.cats.length && totTxt === nf(t.total), 'Table view: ' + rowsT + ' rows, total ' + totTxt + ' (= the chart)', 'Table view: ' + rowsT + ' rows (want ' + t.cats.length + '), total "' + totTxt + '" (want ' + nf(t.total) + ')');
        check(S, T.csv().trim().split(/\r?\n/).length === t.cats.length + 1, 'table as CSV: a header + ' + t.cats.length + ' rows', 'CSV lines: ' + T.csv().trim().split(/\r?\n/).length);
        // Top N + Other, Only parts above N %
        const t3 = await T.set({ topN: 3, other: true });
        const t3off = await T.set({ topN: 3, other: false });
        const tMin = await T.set({ topN: 0, other: false, minPct: 5 });
        const minOk = tMin && tMin.cats.every(function (c, ci) { return H(tMin, ci) / want * 100 >= 5; });
        check(S, t3 && t3.cats.length === Math.min(4, t.cats.length) && t3.total === t.total && t3off.cats.length === Math.min(3, t.cats.length) && minOk,
          'Top 3 + Other keeps the total (' + nf(t3 ? t3.total : 0) + '), Other off drops the rest, "only parts above 5%" keeps ' + (tMin ? tMin.cats.length : 0) + ' regions',
          'Top N / Other / min %: ' + [t3 && t3.cats.length, t3 && t3.total, t3off && t3off.cats.length, minOk].join(' / '));
        await T.set({ topN: 0, other: true, minPct: 0 });
        // log scale + labels
        await T.set({ log: true });
        const dLog = T.drawn();
        await T.set({ log: false, labels: false });
        const textsOff = T.drawn().svg.querySelectorAll('text').length;
        await T.set({ labels: true });
        const textsOn = T.drawn().svg.querySelectorAll('text').length;
        check(S, dLog && !dLog.empty && Math.abs(dLog.total - t.total) < 0.05 && textsOn > textsOff, 'log scale draws (same total); labels on / off (' + textsOn + ' / ' + textsOff + ' texts)',
          'log: ' + (dLog && dLog.total) + '; texts on ' + textsOn + ', off ' + textsOff);
        // hover, click = records, Shift+click = drill
        t = T.shaped();
        const tip = T.tip(0);
        check(S, tip.indexOf(t.cats[0].label.replace(/&/g, '&amp;')) >= 0 && /Click = records/.test(tip), 'hover: tooltip for ' + t.cats[0].label, 'tooltip: ' + tip.slice(0, 80));
        const rec = T.click(0, 0);
        check(S, rec && rec.n === t.counts[0][0], 'click = its records (' + t.cats[0].label + ': ' + nf(rec ? rec.n : 0) + ' samples)', 'records: ' + (rec ? rec.n : '-') + ' (want ' + t.counts[0][0] + ')');
        const n0 = t.counts[0][0], name0 = t.cats[0].label;
        T.drill(0);
        await waitCharts();
        const td = T.shaped();
        check(S, td && td.dim === 'country' && T.crumbs().length === 1 && td.total === n0, 'Shift+click = one level down: ' + name0 + ' -> its ' + (td ? td.cats.length : 0) + ' countries (' + nf(td ? td.total : 0) + ' samples)',
          'drill: dim ' + (td && td.dim) + ', crumbs ' + T.crumbs().join(' > ') + ', total ' + (td && td.total) + ' (want ' + n0 + ')');
        T.up(0);
        await waitCharts();
        check(S, T.shaped().dim === 'region' && !T.crumbs().length, 'back up to All (region)', 'back up: dim ' + T.shaped().dim);
        // haplogroup levels: R -> R1 ...
        let th = await T.set({ dim: 'hapY', level: 1, topN: 0 });
        const top = th && th.cats[0];
        const topCount = top ? H(th, 0) : 0;
        if (top) {
          T.drill(0);
          await waitCharts();
          th = T.shaped();
          const okKids = th && th.level === 2 && th.cats.every(function (c) { return c.other || c.key.indexOf(top.key) === 0 || c.key.indexOf('-') > 0; });
          check(S, okKids && th.total === topCount, 'haplogroup drill: Y ' + top.label + ' -> level 2 (' + th.cats.slice(0, 4).map(function (c) { return c.label; }).join(', ') + ' …)',
            'haplogroup drill: level ' + (th && th.level) + ', total ' + (th && th.total) + ' (want ' + topCount + '), ' + (th ? th.cats.slice(0, 6).map(function (c) { return c.key; }).join(', ') : ''));
          T.up(0);
          await waitCharts();
        }
        // same value = same colour as the map
        const tr = await T.set({ dim: 'region', level: 1 });
        const af = tr.cats.find(function (c) { return c.key === 'africa'; });
        const ty = await T.set({ dim: 'hapY' });
        const rY = ty.cats.find(function (c) { return c.key === 'R'; });
        check(S, (!af || af.color === MSU.palettes.colorFor('region', 'africa')) && (!rY || rY.color === MSU.palettes.colorFor('y_top', 'R')),
          'same value = same colour (Africa, Y haplogroup R = the map\'s R)', 'colours: Africa ' + (af && af.color) + ', R ' + (rY && rY.color) + ' vs ' + MSU.palettes.colorFor('y_top', 'R'));
        // Scope + Lock
        await T.set({ dim: 'region' });
        const all = T.shaped().total;
        await T.lock(true);
        MSU.scope.set({ region: 'africa' });
        await waitCharts();
        const locked = T.shaped().total;
        await T.lock(false);
        const unlocked = T.shaped().total;
        const afN = (tr.cats.find(function (c) { return c.key === 'africa'; }) || { key: '' });
        const wantAf = afN.key ? tr.counts[tr.cats.indexOf(afN)].reduce(function (a, b) { return a + b; }, 0) : 0;
        check(S, locked === all && unlocked === wantAf, 'Scope + Lock: locked keeps ' + nf(locked) + ' samples when the scope changes to Africa, unlocked follows (' + nf(unlocked) + ')',
          'Lock: all ' + all + ', locked ' + locked + ', unlocked ' + unlocked + ' (want ' + wantAf + ')');
        MSU.scope.reset();
        await waitCharts();
        // 100% stacked: each bar = 100%
        await T.choose('stacked100');
        const t100 = await T.set({ measure: 'share', dim: 'region', series: 'hapMt', topN: 0, minPct: 0, other: true });
        const rowsOk = t100 && !t100.empty && t100.values.every(function (r) { const n = r.reduce(function (a, b) { return a + b; }, 0); return Math.abs(n - 100) <= 0.6; });
        check(S, rowsOk, '100% stacked bar: every region adds up to 100% (' + (t100 ? t100.cats.length : 0) + ' regions, ' + (t100 ? t100.ser.length : 0) + ' haplogroups)',
          '100% stacked: row sums ' + (t100 ? t100.values.slice(0, 4).map(function (r) { return Math.round(r.reduce(function (a, b) { return a + b; }, 0) * 10) / 10; }).join(', ') : '-'));
        // export from the page (in memory)
        const svgT = T.svgText();
        const png = await T.pngOf(T.drawn().svg);
        check(S, /^<\?xml/.test(svgT) && svgT.length > 1000 && png && png.size > 1000, 'Export: SVG ' + nf(svgT.length) + ' chars, PNG ' + nf(png ? png.size : 0) + ' bytes (not saved during the test)',
          'page export: SVG ' + svgT.length + ', PNG ' + (png ? png.size : 0));
      } else info(S, 'ancient DNA samples not downloaded - no sample charts tested');

      // Dumbbell: Japanese vs Yoruba matches per concept group (against Hebrew)
      if (MSU.words.model()) {
        await T.choose('dumbbell');
        const tdb = await T.set({ measure: 'matches', dim: 'cgroup', series: 'language', with: 'hebrew', serA: 'japanese', serB: 'yoruba', showAs: 'count', topN: 0, minPct: 0, other: true });
        const wj = MSU.chance.checkPair('japanese', 'hebrew', { runs: 100, seed: 1 }).matches.length, wy = MSU.chance.checkPair('yoruba', 'hebrew', { runs: 100, seed: 1 }).matches.length;
        const keys = tdb ? tdb.ser.map(function (x) { return x.key; }).join(',') : '';
        check(S, tdb && keys === 'japanese,yoruba' && tdb.total === wj + wy && Math.abs(T.drawn().total - tdb.total) < 0.05,
          'Dumbbell: Japanese vs Yoruba matches per concept group (against Hebrew: ' + wj + ' + ' + wy + ' = ' + (tdb ? tdb.total : 0) + ', ' + (tdb ? tdb.cats.length : 0) + ' groups)',
          'Dumbbell: series ' + keys + ', total ' + (tdb && tdb.total) + ' (want ' + (wj + wy) + ')');
        const tr = await T.set({ showAs: 'rate' });
        check(S, tr && tr.unit === '% of compared' && tr.values.every(function (r) { return r.every(function (v) { return v >= 0 && v <= 100; }); }), 'Dumbbell as "% of meanings compared" (0-100%)', 'rate: ' + (tr && tr.unit));
        await T.choose('radar');
        const twd = await T.set({ measure: 'words', dim: 'cgroup', series: 'language', topN: 10, minPct: 0, other: true, showAs: 'count' });
        const wAll = MSU.words.model().words.length;
        check(S, twd && twd.cats.length >= 3 && T.drawn() && !T.drawn().empty && twd.counts.reduce(function (a, r) { return a + r.reduce(function (x, y) { return x + y; }, 0); }, 0) === wAll,
          'Radar: words per concept group, one shape per language (' + nf(wAll) + ' words, ' + (twd ? twd.cats.length : 0) + ' spokes)', 'Radar words: ' + (twd && twd.total) + ' (want ' + wAll + ')');
      }

      // Bar of claims by label (a test space - E's claims are not touched)
      MSU.words.claims.useSpace('selftest_charts');
      await MSU.words.claims.save({ a: { lang: 'japanese', translit: 'kasa' }, b: { lang: 'hebrew', translit: 'kasa' }, label: 'inherited', confidence: 2, source: { book: 'Book A' } });
      await MSU.words.claims.save({ a: { lang: 'yoruba', translit: 'oju' }, b: { lang: 'hebrew', translit: 'ayin' }, label: 'inherited', confidence: 3, source: { book: 'Book A' } });
      await MSU.words.claims.save({ a: { lang: 'hausa', translit: 'ido' }, b: { lang: 'japanese', translit: 'me' }, label: 'chance', confidence: 5, source: { book: 'Book B' } });
      await T.choose('bar');
      const tc = await T.set({ measure: 'claims', dim: 'label', series: '', topN: 0, minPct: 0, showAs: 'count', other: true, sort: '' });
      const got = tc ? tc.cats.map(function (c, ci) { return c.key + ' ' + H(tc, ci); }).join(', ') : '';
      check(S, got === 'inherited 2, chance 1', 'Bar: claims by label (made-up claims: inherited 2, chance 1)', 'claims by label: ' + got);
      const tcl = await T.set({ dim: 'language' });
      check(S, tcl && tcl.total === 6, 'claims by language: each claim counts for both its languages (3 claims = 6)', 'claims by language total ' + (tcl && tcl.total));
    } finally {
      MSU.words.claims.useSpace('main');
      try { await sp.destroy(); } catch (e) { fail(S, 'could not delete the test claims: ' + (e && e.message || e)); }
      MSU.scope.set(scopeBefore);
      T.restore(before);
      MSU.shell.open('map');
    }
  }
  function H(t, ci) { return t.values[ci].reduce(function (a, b) { return a + b; }, 0); }
  // the page refreshes by itself after a click / scope change - wait for it
  async function waitCharts() { await frames(1); await MSU.charts.test.idle(); await frames(1); }

  // ================================================================ v08: Composition (sunburst, treemap and friends)
  const V08_IDS = ['sunburst', 'treemap', 'icicle', 'pack', 'donut', 'waffle', 'sankey', 'venn'];
  const TREE_IDS = ['sunburst', 'treemap', 'icicle', 'pack'];
  // the uid of a drawing (c12-) changes every time - take it out before comparing two drawings
  function sameSvg(a) { return String(a || '').replace(/c\d+-/g, 'c-'); }
  async function testComposition() {
    const S = 'Composition';
    const C = MSU.charts, T = C && C.test, HI = MSU.hier;
    if (!check(S, !!HI && !!T && !!C.kinds.tree, 'hierarchy module loaded (kinds: ' + Object.keys((C && C.kinds) || {}).join(', ') + ')', 'hierdata.js / charts_hierarchy.js not loaded')) return;
    const ids = C.list().map(function (d) { return d.id; });
    const missing = V08_IDS.filter(function (id) { return ids.indexOf(id) < 0; });
    check(S, !missing.length, '8 new charts registered (' + V08_IDS.map(function (id) { const d = C.get(id); return d && d.id === id ? d.name : id; }).join(', ') + ')', 'not registered: ' + missing.join(', '));

    // made-up tree: every hierarchy chart draws, Table total = chart total, PNG + SVG, and "nothing to show"
    const demo = HI.demo([5, 4, 6], 21, true);
    const bad = [], badTot = [], badExp = [], badEmpty = [];
    for (const id of TREE_IDS) {
      let r = null;
      try { r = T.drawWith(id, demo, { depth: 3 }); } catch (e) { bad.push(id + ': ' + (e && e.message || e)); continue; }
      try {
        if (r.empty || r.error || r.marks < 10) bad.push(id + ': ' + (r.error || 'drew ' + r.marks + ' pieces'));
        else if (Math.abs(r.total - r.tableTotal) > 0.05) badTot.push(id + ' chart ' + r.total + ' vs table ' + r.tableTotal);
        else {
          if (!/^<\?xml/.test(r.svgText) || r.svgText.indexOf('<svg') < 0) badExp.push(id + ' SVG');
          const png = await T.pngOf(r.node);
          if (!png || png.size < 500) badExp.push(id + ' PNG ' + (png ? png.size : 0) + ' bytes');
        }
      } catch (e) { badExp.push(id + ': ' + (e && e.message || e)); }
      finally { r.cleanup(); }
      try {
        const e = T.drawWith(id, HI.demoEmpty());
        if (!e.empty || !e.node.querySelector('.ch-empty') || e.error) badEmpty.push(id);
        e.cleanup();
      } catch (e) { badEmpty.push(id + ': ' + (e && e.message || e)); }
    }
    check(S, !bad.length, 'Sunburst, Treemap, Icicle, Circle packing draw a made-up tree', 'did not draw: ' + bad.join('; '));
    check(S, !badTot.length, 'Table total = chart total on all four', 'totals differ: ' + badTot.join('; '));
    check(S, !badExp.length, 'export makes a PNG and an SVG of all four', 'export: ' + badExp.join('; '));
    check(S, !badEmpty.length, 'all four draw "nothing to show" with no data', 'no-data problems: ' + badEmpty.join('; '));

    // sunburst ring sums = the piece above (with Top N + Only parts above making 'Other' pieces)
    const s1 = T.drawWith('sunburst', demo, { depth: 3, topN: 3, minPct: 1 });
    try {
      const N = s1.shaped.nodes;
      let worst = 0;
      N.forEach(function (nd) {
        if (!nd.kids.length || nd.kids.some(function (c) { return N[c].sliver; })) return;
        let sum = 0;
        nd.kids.forEach(function (c) { sum += N[c].value; });
        worst = Math.max(worst, Math.abs(sum - nd.value));
      });
      const nNa = N.filter(function (nd) { return nd.t === 'na'; }).length, nOther = N.filter(function (nd) { return nd.t === 'other'; }).length;
      const span = s1.check ? s1.check.spanErr : 1;
      check(S, worst < 1e-6 && span < 1e-9 && nNa > 0 && nOther > 0,
        'sunburst ring sums = the piece above (' + (N.length - 1) + ' pieces, ' + nNa + ' [not assigned], ' + nOther + ' Other; angles add up)',
        'ring sums off by ' + worst + ', angles off by ' + span + ', [not assigned] ' + nNa + ', Other ' + nOther);
    } finally { s1.cleanup(); }

    // treemap: the boxes share the area the way the values share the total
    const tm = T.drawWith('treemap', demo, { depth: 3 }, { w: 900, h: 600 });
    try {
      const k = tm.check || {};
      check(S, k.areaErr < 0.03 && Math.abs(k.leafSum - tm.shaped.total) < 1e-6,
        'treemap areas add to the total (boxes ' + nf(k.leafSum) + ' = ' + nf(tm.shaped.total) + ', top boxes off by ' + (Math.round(k.areaErr * 1000) / 10) + '% of the area)',
        'treemap: boxes ' + k.leafSum + ' vs ' + tm.shaped.total + ', area off by ' + k.areaErr);
    } finally { tm.cleanup(); }

    // the look toggles change the drawing (each one on its own)
    const OFF = { depth: 2, doughnut: false, explode: false, gradient: false, rounded: false, hue: false, detail: false };
    const b0 = T.drawWith('sunburst', demo, OFF);
    const baseTxt = sameSvg(b0.svgText);
    b0.cleanup();
    const changed = [], same = [];
    for (const k of ['doughnut', 'explode', 'gradient', 'rounded', 'hue', 'detail']) {
      const o = Object.assign({}, OFF);
      o[k] = true;
      const r = T.drawWith('sunburst', demo, o);
      (sameSvg(r.svgText) !== baseTxt ? changed : same).push(k);
      r.cleanup();
    }
    check(S, !same.length, 'toggles change the drawing: ' + changed.join(', '), 'toggles that changed nothing: ' + same.join(', '));
    // the same toggles on the treemap and the icicle
    const tSame = [];
    for (const id of ['treemap', 'icicle']) {
      for (const k of ['gradient', 'rounded', 'hue']) {
        const o0 = { depth: 3, gradient: false, rounded: false, hue: false }, o1 = Object.assign({}, o0);
        o1[k] = true;
        const a = T.drawWith(id, demo, o0), b = T.drawWith(id, demo, o1);
        if (sameSvg(a.svgText) === sameSvg(b.svgText)) tSame.push(id + ' ' + k);
        a.cleanup(); b.cleanup();
      }
    }
    check(S, !tSame.length, 'Treemap + Icicle: Gradient fills, Rounded corners, Hue variations change the drawing', 'no change: ' + tSame.join(', '));

    // the page with real data
    const before = T.state();
    const scopeBefore = MSU.scope.get();
    try {
      MSU.scope.reset();
      MSU.shell.open('charts');
      await frames(2);
      const set = MSU.data.get('aadr');
      if (set && MSU.trees.ready('y')) {
        await T.choose('sunburst');
        let t = await T.set({ what: 'y', size: 'samples', depth: 4, topN: 0, minPct: 0, detail: false, zoom: true, highlight: true });
        const m = MSU.trees.model('y'), sm = MSU.trees.samples(set, 'y');
        let want = 0, wantR = 0;
        const iR = m.keys.indexOf('R');
        for (let i = 0; i < sm.node.length; i++) { const v = sm.node[i]; if (v >= 0) { want++; if (v > 0 && m.top[v] === iR) wantR++; } }
        const dr = T.drawn();
        check(S, t && t.total === want && dr && Math.abs(dr.total - want) < 0.05 && t.hub && t.hub.value.indexOf(nf(want)) === 0,
          'Sunburst: all samples on the Y-DNA tree = ' + nf(want) + ' (middle: "' + (t && t.hub ? t.hub.title + ' / ' + t.hub.value + ' / ' + t.hub.sub : '') + '")',
          'Sunburst Y: total ' + (t && t.total) + ', drawn ' + (dr && dr.total) + ', want ' + want + (t && t.missing ? ' - ' + t.missing : ''));
        const ring1 = t.nodes[0].kids.map(function (c) { return t.nodes[c]; }).filter(function (nd) { return nd.t === 'node'; });
        const R = ring1.find(function (nd) { return nd.label === 'R'; });
        check(S, R && R.value === wantR && R.base === MSU.palettes.colorFor('y_top', 'R') && MSU.hier.pieceColor(R, false) === R.base,
          'ring 1 = the map\'s main branches in the map\'s colours (' + ring1.map(function (nd) { return nd.label; }).join(', ') + '; R ' + nf(wantR) + ' samples)',
          'ring 1: R ' + (R ? R.value + ' (want ' + wantR + '), colour ' + R.base + ' vs ' + MSU.palettes.colorFor('y_top', 'R') : 'missing') + ' - ' + ring1.map(function (nd) { return nd.label; }).join(', '));
        // Table view of the pieces
        const shownT = T.view('table');
        await frames(1);
        const totTxt = T.tableTotalText(), rowsT = T.tableRows();
        T.view('chart');
        check(S, shownT && rowsT > ring1.length && totTxt === nf(want), 'Table view: ' + nf(rowsT) + ' pieces, total ' + totTxt + ' (= the chart)', 'Table view: ' + rowsT + ' rows, total "' + totTxt + '" (want ' + nf(want) + ')');
        // Highlight: hovering a ring-1 piece fades the other branches
        const nR = R ? R.n : -1;
        const dimmed = nR > 0 ? T.hover(nR) : 0;
        T.hover(null);
        check(S, dimmed > 0, 'Highlight: hovering R fades ' + nf(dimmed) + ' pieces of the other branches', 'Highlight: nothing faded');
        // Shift+click = records (no zoom)
        if (nR > 0) await T.clickPiece(nR, true);
        const crumbsShift = T.crumbs().length;
        const recN = nR > 0 ? T.records(nR) : null;
        check(S, recN && recN.n === wantR && crumbsShift === 0, 'Shift+click R = its ' + nf(wantR) + ' samples in the records (no zoom)', 'records of R: ' + (recN && recN.n) + ' (want ' + wantR + '), zoomed ' + crumbsShift);
        // zoom in / out keeps the scope
        MSU.scope.set({ region: 'africa' });
        await waitCharts();
        t = T.shaped();
        const all = t.total;
        const big = t.nodes[0].kids.map(function (c) { return t.nodes[c]; }).filter(function (nd) { return MSU.hier.canZoom(t, nd.n); }).sort(function (a, b) { return b.value - a.value; })[0];
        if (big) {
          const zt = await T.clickPiece(big.n);
          await waitCharts();
          const zIn = T.shaped(), crumbsIn = T.crumbs().slice(), scopeIn = MSU.scope.get().region;
          await T.clickHub();
          await waitCharts();
          const zOut = T.shaped();
          check(S, zt && zIn.hub.title === big.label && zIn.total === big.value && crumbsIn.length === 1 && scopeIn === 'africa' && zOut.total === all && !T.crumbs().length && MSU.scope.get().region === 'africa',
            'zoom in / out keeps the scope: Africa (' + nf(all) + ') → click ' + big.label + ' (' + nf(big.value) + ') → click the middle → back (' + nf(zOut.total) + ')',
            'zoom: in ' + (zIn && zIn.hub && zIn.hub.title) + ' ' + (zIn && zIn.total) + ' (want ' + big.label + ' ' + big.value + '), path ' + crumbsIn.join(' > ') + ', scope ' + scopeIn + ', out ' + (zOut && zOut.total) + ' (want ' + all + ')');
          // Enable Zoom off: a click shows the records instead
          await T.toggle('zoom', false);
          await T.clickPiece(big.n);
          await waitCharts();
          const offCrumbs = T.crumbs().length;
          await T.toggle('zoom', true);
          check(S, offCrumbs === 0, 'Enable Zoom off: a click shows the records and does not zoom', 'Enable Zoom off still zoomed (' + offCrumbs + ')');
        } else info(S, 'no piece to zoom into in Africa');
        MSU.scope.reset();
        await waitCharts();
        // Treemap keeps what is counted; a click goes in, the path goes back
        await T.choose('treemap');
        const tt = await T.set({ depth: 3, minPct: 0, topN: 0 });
        const tk = T.drawn() && T.drawn().check;
        check(S, tt && tt.what === 'y' && tt.total === want && tk && tk.areaErr < 0.03 && Math.abs(tk.leafSum - want) < 0.05,
          'Treemap: the same ' + nf(want) + ' samples, ' + nf(tk ? tk.boxes : 0) + ' boxes, areas add to the total', 'Treemap: what ' + (tt && tt.what) + ', total ' + (tt && tt.total) + ', boxes ' + (tk && tk.leafSum) + ', area off ' + (tk && tk.areaErr));
        const tBig = tt.nodes[0].kids.map(function (c) { return tt.nodes[c]; }).filter(function (nd) { return MSU.hier.canZoom(tt, nd.n); }).sort(function (a, b) { return b.value - a.value; })[0];
        if (tBig) {
          await T.clickPiece(tBig.n);
          await waitCharts();
          const inT = T.shaped(), path = T.crumbs().slice();
          T.up(0);
          await waitCharts();
          check(S, inT.total === tBig.value && path.length === 1 && path[0] === tBig.label && T.shaped().total === want, 'Treemap: click ' + tBig.label + ' = go in (path: All › ' + path.join(' › ') + '), "All" = back',
            'Treemap go in: ' + inT.total + ' (want ' + tBig.value + '), path ' + path.join(' > '));
        }
        // mtDNA, the Y tree itself, and places
        const tmt = await T.set({ what: 'mt', size: 'samples' });
        const smt = MSU.trees.samples(set, 'mt');
        let wantMt = 0;
        if (smt) for (let i = 0; i < smt.node.length; i++) if (smt.node[i] >= 0) wantMt++;
        const tbr = await T.set({ what: 'y', size: 'branches' });
        const tpl = await T.set({ what: 'place', size: 'samples' });
        const iLat = set.columns.indexOf('lat'), iLon = set.columns.indexOf('lon');
        let wantPl = 0;
        set.rows.forEach(function (r) { if (MSU.scope.regionOf(r[iLat], r[iLon])) wantPl++; });
        check(S, tmt.total === wantMt && tbr.total === m.n && tpl.total === wantPl,
          'mtDNA tree ' + nf(wantMt) + ' samples, the Y tree itself ' + nf(m.n) + ' branches, places ' + nf(wantPl) + ' samples (region → country → population)',
          'mt ' + tmt.total + ' (want ' + wantMt + '), Y branches ' + tbr.total + ' (want ' + m.n + '), places ' + tpl.total + ' (want ' + wantPl + ')');
      } else info(S, 'AADR or the Y-DNA tree not loaded - no sample sunburst checks');

      // languages: words and world languages
      if (MSU.words.model()) {
        await T.choose('sunburst');
        const tw = await T.set({ what: 'words', size: 'samples', depth: 4 });
        const nw = MSU.words.model().words.length;
        const fams = tw.nodes[0].kids.map(function (c) { return tw.nodes[c].label; });
        check(S, tw.total === nw && fams.length >= 2, 'Languages: words ' + nf(nw) + ', family → language → concept group → concept (ring 1: ' + fams.join(', ') + ')', 'words: ' + tw.total + ' (want ' + nw + ')');
      }
      const gset = MSU.data.get('glottolog');
      if (gset) {
        const il = gset.columns.indexOf('level');
        let wantL = 0;
        gset.rows.forEach(function (r) { if (r[il] === 'language' || r[il] === 'dialect') wantL++; });
        const tl = await T.set({ what: 'langs', depth: 3 });
        check(S, tl.total === wantL, 'World languages: ' + nf(wantL) + ' languages + dialects, ' + tl.hub.sub, 'Glottolog: ' + tl.total + ' (want ' + wantL + ')');
      }

      // Donut + Waffle (tables)
      if (set) {
        await T.choose('donut');
        const td = await T.set({ measure: 'samples', dim: 'region', series: '', topN: 5, minPct: 0, other: true, showAs: 'count' });
        await T.choose('waffle');
        const tw2 = await T.set({ measure: 'samples', dim: 'region', series: '', topN: 5, minPct: 0, other: true, showAs: 'count' });
        const wk = T.drawn() && T.drawn().check;
        check(S, td && tw2 && td.total === tw2.total && Math.abs(T.drawn().total - tw2.total) < 0.05 && wk && wk.squares === 100,
          'Donut + Waffle: samples by region, top 5 + Other = ' + nf(td ? td.total : 0) + ', the waffle has 100 squares', 'Donut ' + (td && td.total) + ', Waffle ' + (tw2 && tw2.total) + ', squares ' + (wk && wk.squares));
        // Sankey: region -> Y haplogroup -> mtDNA haplogroup
        await T.choose('sankey');
        const ts = await T.set({ what: 'samples', s1: 'region', s2: 'hapY', s3: 'hapMt', topN: 8, minPct: 0 });
        const sk = T.drawn() && T.drawn().check;
        check(S, ts && !ts.empty && sk && sk.flowErr === 0 && Math.abs(T.drawn().total - ts.total) < 0.05,
          'Sankey: region → Y haplogroup → mtDNA haplogroup, ' + nf(ts ? ts.total : 0) + ' samples, ' + (sk ? sk.boxes + ' boxes, ' + sk.bands + ' bands' : '') + ', in = out at every middle box',
          'Sankey: ' + (ts && (ts.missing || ts.total)) + ', flow error ' + (sk && sk.flowErr) + ', drawn ' + (T.drawn() && T.drawn().total));
      }
      // Venn: the meanings Japanese, Hebrew, Yoruba have words for
      if (MSU.words.model()) {
        await T.choose('venn');
        const tv = await T.set({ what: 'meanings', a: 'japanese', b: 'hebrew', c: 'yoruba' });
        const sets = { japanese: new Set(), hebrew: new Set(), yoruba: new Set() };
        MSU.words.model().words.forEach(function (w) { if (sets[w.lang]) sets[w.lang].add(w.ckey); });
        const union = new Set();
        Object.keys(sets).forEach(function (k) { sets[k].forEach(function (c) { union.add(c); }); });
        let all3 = 0;
        sets.japanese.forEach(function (c) { if (sets.hebrew.has(c) && sets.yoruba.has(c)) all3++; });
        const r7 = tv && tv.regions ? tv.regions.find(function (e) { return e.mask === 7; }) : null;
        check(S, tv && tv.total === union.size && tv.sets[0].size === sets.japanese.size && r7 && r7.value === all3 && Math.abs(T.drawn().total - union.size) < 0.05,
          'Venn: Japanese ' + nf(sets.japanese.size) + ', Hebrew ' + nf(sets.hebrew.size) + ', Yoruba ' + nf(sets.yoruba.size) + ' meanings; all three ' + nf(all3) + ', at least one ' + nf(union.size),
          'Venn: total ' + (tv && tv.total) + ' (want ' + union.size + '), all three ' + (r7 && r7.value) + ' (want ' + all3 + ')');
      }
    } finally {
      MSU.scope.set(scopeBefore);
      T.restore(before);
      MSU.shell.open('map');
    }
  }

  // v08 benchmarks: the sunburst of the full Y tree, a treemap with 5,000 boxes
  async function benchV08(S) {
    const T = MSU.charts && MSU.charts.test;
    if (!T || !MSU.hier) return;
    const before = T.state();
    const scopeBefore = MSU.scope.get();
    try {
      MSU.scope.reset();
      if (MSU.trees.ready('y')) {
        MSU.shell.open('charts');
        await frames(1);
        await T.choose('sunburst');
        await T.set({ what: 'mt', size: 'samples', depth: 4, detail: false });
        MSU.hier.forget();
        const t0 = performance.now();
        const t = await T.set({ what: 'y', size: 'branches', depth: 6, topN: 0, minPct: 0, detail: false });
        const ms = performance.now() - t0;
        const k = T.drawn() && T.drawn().check;
        timed(S, 'sunburst of the full Y tree (' + nf(t ? t.total : 0) + ' branches, 6 rings, ' + nf(k ? k.drawn : 0) + ' pieces drawn)', ms, BUDGET.sunburstYMs);
        const t1 = performance.now();
        await T.toggle('detail', true);
        info(S, 'sunburst of the full Y tree with High detail: ' + Math.round(performance.now() - t1) + ' ms (' + nf(T.drawn() && T.drawn().check ? T.drawn().check.drawn : 0) + ' pieces)', true);
      } else info(S, 'the Y-DNA tree is not loaded - no sunburst benchmark', true);
      const demo = MSU.hier.demo([10, 20, 25], 5, false, true);
      const t2 = performance.now();
      const r = T.drawWith('treemap', demo, { depth: 3, detail: true }, { w: 1200, h: 760 });
      const ms2 = performance.now() - t2;
      const boxes = r.check ? r.check.boxes : 0;
      r.cleanup();
      timed(S, 'treemap: ' + nf(boxes) + ' boxes (made-up tree)', ms2, BUDGET.treemap5kMs);
    } finally { MSU.scope.set(scopeBefore); T.restore(before); MSU.shell.open('map'); }
  }

  // ================================================================ v09: Time, Matrix, Ancestry (+ the chance histogram)
  const V09_IDS = ['area', 'stream', 'stackarea', 'line', 'bump', 'barcode', 'heatmap', 'admix', 'pca', 'chancehist'];
  const TIME_IDS = ['area', 'stream', 'stackarea', 'line', 'bump'];
  function aadrCols(set) { const C = {}; set.columns.forEach(function (c, j) { C[c] = j; }); return C; }
  async function testV09() {
    const C = MSU.charts, T = C && C.test, CD = MSU.chartdata, A = MSU.ancestry;
    let S = 'Time';
    if (!check(S, !!T && !!A && !!C.kinds.ancestry && !!C.kinds.pca && !!C.kinds.chancehist, 'time, matrix + ancestry modules loaded (kinds: ' + Object.keys((C && C.kinds) || {}).join(', ') + ')',
      'charts_time.js / ancestry.js / charts_ancestry.js not loaded')) return;
    const ids = C.list().map(function (d) { return d.id; });
    const missing = V09_IDS.filter(function (id) { return ids.indexOf(id) < 0; });
    check(S, !missing.length, '10 new charts registered (' + V09_IDS.map(function (id) { const d = C.get(id); return d && d.id === id ? d.name : id; }).join(', ') + ')', 'not registered: ' + missing.join(', '));

    // made-up data: the stacked layers add up to each step's total, the bump ranks are 1..k at every step
    const demo = CD.demo(8, 4, 7);
    const sa = T.drawWith('stackarea', demo, { labels: true }), sg = T.drawWith('stream', demo, { labels: true }), bu = T.drawWith('bump', demo, {});
    try {
      check(S, sa.check && sa.check.stackErr < 1e-6 && sg.check && sg.check.stackErr < 1e-6 && bu.check && bu.check.rankErr === 0 && bu.check.maxRank === 4,
        'made-up data: the layers add up to each step\'s total (stacked area, streamgraph); bump ranks 1-4 at every step',
        'stacked off by ' + (sa.check && sa.check.stackErr) + ', stream off by ' + (sg.check && sg.check.stackErr) + ', bump rank errors ' + (bu.check && bu.check.rankErr) + ' (max rank ' + (bu.check && bu.check.maxRank) + ')');
    } finally { sa.cleanup(); sg.cleanup(); bu.cleanup(); }

    const before = T.state();
    const scopeBefore = MSU.scope.get();
    const set = MSU.data.get('aadr');
    try {
      MSU.scope.reset();
      MSU.shell.open('charts');
      await frames(2);
      if (T.locked()) await T.lock(false);
      if (set) {
        const cols = aadrCols(set);
        const ctx = { kind: 'samples', level: 1, set: set, cols: cols };
        // era buckets: every sample with a date (or present-day) is in exactly one time step
        let want = 0, dated = 0, withY = 0, wantRY = 0, allY = 0, japan = 0;
        for (let i = 0; i < set.rows.length; i++) {
          const r = set.rows[i];
          const hasDate = !!r[cols.modern] || (r[cols.bp] !== null && r[cols.bp] !== undefined);
          if (hasDate) want++;
          const e = CD.keyOf(CD.DIMS.era, i, ctx), y = CD.keyOf(CD.DIMS.hapY, i, ctx);
          if (e) dated++;
          if (y) allY++;
          if (e && y) { withY++; if (String(r[cols.country] || '').trim() === 'Japan') japan++; }
          if (y && MSU.scope.regionOf(r[cols.lat], r[cols.lon])) wantRY++;
        }
        const tEra = await CD.build({ measure: 'samples', dim: 'era', series: '', scope: MSU.scope.get() });
        check(S, tEra.total === want && dated === want && tEra.cats.length >= 5,
          'era buckets add up: ' + nf(want) + ' samples with a date or present-day in ' + tEra.cats.length + ' time steps (= the data)',
          'era buckets: table ' + tEra.total + ', keyed ' + dated + ', want ' + want);
        // the page: streamgraph of Y haplogroups by era
        await T.choose('stream');
        let t = await T.set({ measure: 'samples', series: 'hapY', level: 1, showAs: 'count', country: '', labels: true, log: false });
        let dr = T.drawn();
        const natural = t && t.cats.every(function (c, i) { return i === 0 || c.sortKey === null || t.cats[i - 1].sortKey <= c.sortKey; });
        check(S, t && t.total === withY && dr && Math.abs(dr.total - t.total) < 0.05 && natural && dr.check && dr.check.stackErr < 1e-6,
          'Streamgraph: Y haplogroups by time step = ' + nf(withY) + ' samples, oldest step first, chart = table',
          'Streamgraph: table ' + (t && t.total) + ', chart ' + (dr && dr.total) + ', want ' + withY + ', in order ' + natural + (t && t.missing ? ' - ' + t.missing : ''));
        // every across-time chart draws the same numbers
        const bad = [];
        for (const id of TIME_IDS) {
          await T.choose(id);
          const t2 = T.shaped(), d2 = T.drawn();
          if (!t2 || t2.empty || !d2 || d2.empty || Math.abs(d2.total - t2.total) > 0.05 || d2.marks < t2.cats.length) bad.push(id + ' (' + (d2 && (d2.error || d2.total)) + ' vs ' + (t2 && t2.total) + ')');
        }
        check(S, !bad.length, 'Area, Streamgraph, Stacked area, Line, Bump chart draw the real data, chart = table', 'did not match: ' + bad.join('; '));
        // Stacked area as "% of each group": every time step = 100%
        await T.choose('stackarea');
        t = await T.set({ showAs: 'pctCat' });
        let worst = 0;
        if (t && !t.empty) t.values.forEach(function (row) { worst = Math.max(worst, Math.abs(row.reduce(function (a, b) { return a + b; }, 0) - 100)); });
        check(S, t && !t.empty && worst <= 0.6, 'Stacked area as "% of each group": every time step adds up to 100% (rounding ' + worst.toFixed(1) + ')', 'a time step is off 100% by ' + worst);
        await T.set({ showAs: 'count' });
        // Country = Japan (E's hands-on check)
        await T.choose('stream');
        t = await T.set({ country: 'Japan' });
        if (japan) check(S, t && t.total === japan, 'Country = Japan: ' + nf(japan) + ' samples - Y haplogroups over time in Japan', 'Japan: chart ' + (t && t.total) + ', want ' + japan);
        else info(S, 'no AADR samples from Japan with a date and a Y haplogroup (Country = Japan shows nothing)');
        await T.set({ country: '' });
        // Barcode: one tick per sample
        await T.choose('barcode');
        t = await T.set({ measure: 'samples', dim: 'hapY', level: 1, topN: 12, other: true, minPct: 0, country: '' });
        const db = T.drawn();
        check(S, t && t.total === allY && db && db.total === t.total && db.check && db.check.ticks === t.total,
          'Barcode: one tick per sample (' + nf(db && db.check ? db.check.ticks : 0) + ' ticks in ' + (t ? t.cats.length : 0) + ' rows, ' + nf(db && db.check ? db.check.noDate : 0) + ' with no date in the grey box), chart = table',
          'Barcode: ticks ' + (db && db.check && db.check.ticks) + ', table ' + (t && t.total) + ', want ' + allY);

        // ---- Matrix
        S = 'Matrix';
        await T.choose('heatmap');
        t = await T.set({ measure: 'samples', dim: 'region', series: 'hapY', level: 1, showAs: 'count', topN: 0, minPct: 0, other: true, country: '', log: false, labels: true });
        let dh = T.drawn();
        check(S, t && t.total === wantRY && dh && Math.abs(dh.total - t.total) < 0.05 && dh.check && dh.check.cells === t.cats.length * t.ser.length,
          'Heatmap region × Y haplogroup: ' + nf(wantRY) + ' samples in ' + (t ? t.cats.length + ' × ' + t.ser.length : 0) + ' cells, chart = table = the data',
          'Heatmap: table ' + (t && t.total) + ', chart ' + (dh && dh.total) + ', want ' + wantRY + ', cells ' + (dh && dh.check && dh.check.cells));
        T.view('table');
        await frames(1);
        const totTxt = T.tableTotalText();
        T.view('chart');
        check(S, t && totTxt === nf(t.total), 'Table view total = the matrix total (' + totTxt + ')', 'Table view total "' + totTxt + '" (want ' + (t && nf(t.total)) + ')');
        check(S, T.controls().indexOf('preset') >= 0 && T.controls().indexOf('country') >= 0, 'Quick pick (5 matrices) + Country rows in the options', 'options: ' + T.controls().join(', '));
        t = await T.set({ dim: 'era' });
        check(S, t && t.total === withY, 'Heatmap era × Y haplogroup = the streamgraph\'s ' + nf(withY) + ' samples', 'era × Y: ' + (t && t.total) + ', want ' + withY);
      } else info(S, 'the ancient DNA samples (AADR) are not downloaded - the real-data time + matrix checks were skipped');

      S = 'Matrix';
      if (MSU.words.model()) {
        await T.choose('heatmap');
        const t = await T.set({ measure: 'pairs', dim: 'language', series: 'langB', showAs: 'rate', topN: 0, minPct: 0, other: true, log: false });
        const ok = t && !t.empty && !t.missing;
        let asym = 0, diag = 0, diagBad = 0, jh = null;
        if (ok) {
          const ck = t.cats.map(function (c) { return c.key; }), sk = t.ser.map(function (s) { return s.key; });
          ck.forEach(function (a, ci) {
            sk.forEach(function (b, si) {
              if (a === b) { diag++; if (t.den[ci][si] || t.counts[ci][si]) diagBad++; return; }
              const ci2 = ck.indexOf(b), si2 = sk.indexOf(a);
              if (ci2 >= 0 && si2 >= 0) asym = Math.max(asym, Math.abs(t.values[ci][si] - t.values[ci2][si2]));
              if (a === 'japanese' && b === 'hebrew') jh = { n: t.counts[ci][si], of: t.den[ci][si], v: t.values[ci][si] };
            });
          });
        }
        const rows = MSU.chance.pairRows('japanese', 'hebrew');
        const wantJH = rows.filter(function (x) { return x.wa.key2 && x.wa.key2 === x.wb.key2; }).length;
        check(S, ok && asym < 0.05 && diag > 0 && !diagBad && jh && jh.n === wantJH && jh.of === rows.length,
          'Language × language match share: the same both ways, the diagonal blank, Japanese ⇄ Hebrew ' + (jh ? nf(jh.n) + ' of ' + nf(jh.of) + ' = ' + jh.v + '%' : '?'),
          'language matrix: ' + (t && t.missing ? t.missing : 'asym ' + asym + ', diagonal ' + diag + ' (' + diagBad + ' not blank), Japanese-Hebrew ' + JSON.stringify(jh) + ' want ' + wantJH + ' of ' + rows.length));

        // ---- the chance histogram
        S = 'Chance';
        await T.choose('chancehist');
        const h = await T.set({ test: 'pair', a: 'japanese', b: 'hebrew', runs: 1000, labels: true });
        const dh2 = T.drawn();
        const ref = MSU.chance.checkPair('japanese', 'hebrew', { runs: 1000, seed: 1 }); // = Words -> Check
        const again = MSU.ancestry.chanceRun({ test: 'pair', a: 'japanese', b: 'hebrew', runs: 1000 });
        const sameHist = h && h.r && again.hist.join(',') === h.r.hist.join(',');
        check(S, h && h.total === 1000 && dh2 && dh2.total === 1000 && h.r.observed === ref.observed && Math.abs(h.r.mean - ref.mean) < 1e-9 && sameHist,
          'Chance histogram: 1,000 shuffles as bars (they add up to 1,000), the real line at ' + (h && h.r ? h.r.observed : '?') + ' = Words → Check, same seed = same bars',
          'histogram: bars ' + (h && h.total) + ', drawn ' + (dh2 && dh2.total) + ', real ' + (h && h.r && h.r.observed) + ' vs ' + (ref && ref.observed) + ', same bars ' + sameHist);
        const rec = h ? T.records(h.bins) : null;
        check(S, rec && rec.n === h.r.observed, 'click the real line = its ' + (rec ? rec.n : 0) + ' matching meanings', 'records of the real line: ' + (rec && rec.n) + ' (want ' + (h && h.r && h.r.observed) + ')');
        const sem = await T.set({ test: 'semitic', runs: 1000 });
        check(S, sem && sem.total === 1000 && sem.r.p < 0.05, 'method check as a histogram: Hebrew - Arabic far right of the shuffles (' + (sem ? sem.r.observed + ' vs chance ' + sem.r.mean.toFixed(1) : '?') + ')', 'Hebrew - Arabic histogram: ' + (sem && sem.r ? sem.r.observed + ', p ' + sem.r.p : 'none'));
      } else info(S, 'the word lists are not loaded - language matrix + chance histogram skipped');
    } finally { MSU.scope.set(scopeBefore); T.restore(before); MSU.shell.open('map'); }

    // ---- Ancestry (the files that ship with the app - no download needed)
    S = 'Ancestry';
    const exA = await A.get('ancestry', 'example'), exP = await A.get('pca', 'example');
    check(S, exA.ok && exP.ok && exA.rows.length === 60 && exA.comps.length === 4 && exP.rows.length === 60 && exP.comps.length >= 2 && !!exA.source && !exA.badCount && !exP.badCount,
      'example files load (ancestry: ' + exA.rows.length + ' samples, K = ' + (exA.comps || []).length + '; PCA: ' + exP.rows.length + ' samples, ' + (exP.comps || []).length + ' PCs; with a source line)',
      'examples: ancestry ' + (exA.ok ? exA.rows.length : exA.error) + ', PCA ' + (exP.ok ? exP.rows.length : exP.error));
    const b1 = A.parse(await A.exampleText('broken_no_population.csv'), 'ancestry', 'broken_no_population.csv');
    const b2 = A.parse(await A.exampleText('broken_bad_numbers.csv'), 'ancestry', 'broken_bad_numbers.csv');
    const b3 = A.parse(await A.exampleText('broken_pca_one_axis.csv'), 'pca', 'broken_pca_one_axis.csv');
    const lines2 = b2.bad.map(function (b) { return b.line; }).join(', ');
    const why2 = b2.bad.map(function (b) { return b.why; }).join(' | ');
    check(S, !b1.ok && /population/.test(b1.error) && b2.ok && b2.rows.length === 3 && b2.badCount === 3 && lines2 === '5, 7, 8' && /not a number/.test(why2) && /below 0/.test(why2) && /add up/.test(why2) && !b3.ok && /two/.test(b3.error),
      'CSV loader catches the 3 broken example files (no population column = refused; 3 bad rows listed at lines ' + lines2 + '; a PCA file with one PC = refused)',
      'broken files: 1 ' + (b1.ok ? 'loaded' : b1.error) + ' | 2 rows ' + b2.rows.length + ', bad ' + b2.badCount + ' at ' + lines2 + ' (' + why2 + ') | 3 ' + (b3.ok ? 'loaded' : b3.error));
    const wrong = A.parse(await A.exampleText('pca_example.csv'), 'ancestry', 'pca_example.csv');
    const per = A.parse('# source: self test\nsample,population,A,B\nx1,P,60,40\nx1,P,50,50\nx2,P,0.3\n', 'ancestry', 'percent.csv');
    check(S, !wrong.ok && /PCA/.test(wrong.error) && per.ok && per.rows.length === 1 && Math.abs(per.rows[0].vals[0] - 0.6) < 1e-9 && per.badCount === 2 && /same sample id/.test(per.bad[0].why) && /values/.test(per.bad[1].why),
      'loader: a PCA file in Ancestry bars is refused; percents (60 / 40) read as 0.6 / 0.4; a repeated id and a short row are listed',
      'loader: PCA in ancestry ' + (wrong.ok ? 'loaded' : wrong.error) + '; percents ' + (per.ok ? per.rows.map(function (r) { return r.vals.join('/'); }).join(' ') : per.error) + '; bad ' + per.bad.map(function (b) { return b.why; }).join(' | '));
    // the bars: every bar's parts add up to 100%
    const ra = T.drawWith('admix', { parsed: exA, missing: '', note: [] }, { labels: true });
    try {
      check(S, !ra.empty && ra.total === 60 && ra.tableTotal === 60 && ra.check && ra.check.sumErr < 1e-6 && ra.check.pxErr < 0.01 && ra.marks >= 60 && ra.check.groups === 5,
        'Ancestry bars: 60 thin bars in 5 populations, every bar adds up to 100% (worst ' + (ra.check ? ra.check.sumErr.toExponential(1) : '?') + '), chart = table',
        'Ancestry bars: drawn ' + ra.total + ', table ' + ra.tableTotal + ', off 100% by ' + (ra.check && ra.check.sumErr) + ' (' + (ra.check && ra.check.pxErr) + ' px), marks ' + ra.marks + (ra.error ? ' - ' + ra.error : ''));
      const png = await T.pngOf(ra.node);
      check(S, png && png.size > 500 && /^<\?xml/.test(ra.svgText), 'Ancestry bars export: PNG ' + nf(png ? png.size : 0) + ' bytes, SVG ' + nf(ra.svgText.length) + ' chars', 'Ancestry bars export failed');
    } finally { ra.cleanup(); }
    const re = T.drawWith('admix', { parsed: b1, missing: 'This file could not be read: ' + b1.error, note: [] });
    const reOk = re.empty && !!re.node.querySelector('.ch-empty');
    re.cleanup();
    check(S, reOk, 'a refused file draws its reason instead of a chart', 'a refused file did not show its reason');
    // PCA scatter
    const p1 = T.drawWith('pca', { parsed: exP, missing: '', note: [] }, { x: 1, y: 2 }), p2 = T.drawWith('pca', { parsed: exP, missing: '', note: [] }, { x: 2, y: 3 });
    try {
      check(S, !p1.empty && p1.total === 60 && p1.tableTotal === 60 && p1.check && p1.check.points === 60 && p2.check && p2.check.xi === 1 && p2.check.yi === 2 && sameSvg(p1.svgText) !== sameSvg(p2.svgText),
        'PCA scatter: 60 dots in 5 coloured populations; PC2 × PC3 draws again', 'PCA: drawn ' + p1.total + ', table ' + p1.tableTotal + ', axes ' + (p2.check && p2.check.xi + '/' + p2.check.yi) + (p1.error ? ' - ' + p1.error : ''));
    } finally { p1.cleanup(); p2.cleanup(); }
    // load a file, read it back from the data folder, remove it
    let added = null;
    try {
      added = await A.add('ancestry', 'selftest-ancestry.csv', '# source: MeeStory U self test\nsample,population,K1,K2\nST1,Self test,0.5,0.5\nST2,Self test,0.2,0.8\nST3,Self test,bad,1\n');
      const inList = added.ok && (await A.list('ancestry')).some(function (e) { return e.id === added.id; });
      A.forget();
      const back = added.ok ? await A.get('ancestry', added.id) : { ok: false };
      const gone = added.ok ? await A.remove('ancestry', added.id) : false;
      const after = (await A.list('ancestry')).some(function (e) { return added && e.id === added.id; });
      check(S, added.ok && inList && back.ok && back.rows.length === 2 && back.badCount === 1 && gone && !after,
        'load a CSV (2 rows + 1 bad row listed), read it back from ' + (MSU.host.isDesktop ? 'the data folder' : 'the browser') + ', remove it',
        'load / read back / remove: ' + (added.ok ? 'added ' + added.id : added.error) + ', listed ' + inList + ', back ' + (back.ok ? back.rows.length + ' rows' : back.error) + ', removed ' + gone + ', still listed ' + after);
      added = null;
    } finally { if (added && added.ok) await A.remove('ancestry', added.id); }
    // the page: PCA click = show the sample on the map (an AADR id in a small file)
    if (set) {
      const cols = aadrCols(set);
      let i0 = -1;
      for (let i = 0; i < set.rows.length && i0 < 0; i++) { const r = set.rows[i]; if (r[cols.id] && isFinite(Number(r[cols.lat])) && r[cols.lat] !== null && r[cols.lat] !== '') i0 = i; }
      let pa = null;
      const before2 = T.state();
      try {
        const sid = String(set.rows[i0][cols.id]).trim(), pop = String(set.rows[i0][cols.group] || 'Self test').replace(/[,"]/g, ' ').trim();
        pa = await A.add('pca', 'selftest-pca.csv', '# source: MeeStory U self test\nsample,population,PC1,PC2\n' + sid + ',' + pop + ',0.01,0.02\nNOT_IN_AADR_1,Nowhere (self test),0.03,-0.01\n');
        MSU.shell.open('charts');
        await frames(2);
        await T.choose('pca');
        const tp = await T.set({ set: pa.id, x: 1, y: 2, labels: true });
        const n0 = tp && tp.pts ? tp.pts.findIndex(function (p) { return tp.P.rows[p.r].id === sid; }) : -1;
        if (n0 >= 0) await T.clickPiece(n0);
        await frames(2);
        const ms = MSU.map.state();
        const wantRow = A.match(sid, pop).row;
        const none = A.match('NOT_IN_AADR_1', 'Nowhere (self test)');
        check(S, n0 >= 0 && wantRow >= 0 && String(set.rows[wantRow][cols.id]).trim() === sid && ms.selected && ms.selected.kind === 'sample' && ms.selected.i === wantRow && none.row < 0 && !none.pop.length,
          'PCA: click a dot = the sample on the map (' + sid + '); an id that is not in AADR = its records instead',
          'PCA click: dot ' + n0 + ', map selected ' + JSON.stringify(ms.selected) + ' (want sample ' + wantRow + '), unknown id found ' + none.row);
      } finally { if (pa && pa.ok) await A.remove('pca', pa.id); T.restore(before2); MSU.shell.open('map'); }
    } else info(S, 'AADR not downloaded - the PCA click-to-map check was skipped');
  }
  // v09 benchmarks: the across-time charts, the barcode of all samples, the language matrix, 5,000 ancestry bars / PCA dots
  async function benchV09(S) {
    const T = MSU.charts && MSU.charts.test, A = MSU.ancestry;
    if (!T || !A) return;
    const before = T.state();
    const scopeBefore = MSU.scope.get();
    try {
      MSU.scope.reset();
      MSU.shell.open('charts');
      await frames(1);
      if (MSU.data.get('aadr')) {
        await T.choose('bar');
        const t0 = performance.now();
        await T.choose('stream');
        await T.set({ measure: 'samples', series: 'hapY', level: 1, showAs: 'count', country: '' });
        timed(S, 'streamgraph: count + draw Y haplogroups by time step (all samples)', performance.now() - t0, BUDGET.timeChartMs);
        const t1 = performance.now();
        await T.choose('barcode');
        const tb = await T.set({ measure: 'samples', dim: 'hapY', level: 1, topN: 12, country: '' });
        timed(S, 'barcode: ' + nf(tb ? tb.total : 0) + ' samples, one tick each', performance.now() - t1, BUDGET.barcodeMs);
      } else info(S, 'AADR not downloaded - no streamgraph / barcode benchmark', true);
      if (MSU.words.model()) {
        await T.choose('heatmap');
        await T.set({ measure: 'samples', dim: 'region', series: 'hapY', showAs: 'count' });
        const t2 = performance.now();
        await T.set({ measure: 'pairs', dim: 'language', series: 'langB', showAs: 'rate' });
        timed(S, 'heatmap: language × language match share (every pair, both ways)', performance.now() - t2, BUDGET.matrixMs);
      }
      // 5,000 made-up samples, K = 6: parse + draw the bars; the same as PCA dots
      const rnd = MSU.rng(21);
      const qa = ['# source: made-up (benchmark)', 'sample,population,K1,K2,K3,K4,K5,K6'], pc = ['# source: made-up (benchmark)', 'sample,population,PC1,PC2,PC3'];
      for (let i = 0; i < 5000; i++) {
        const v = [0, 0, 0, 0, 0, 0].map(function () { return rnd() + 0.01; });
        const s = v.reduce(function (a, b) { return a + b; }, 0);
        const pop = 'Bench ' + (i % 40);
        qa.push('B' + i + ',' + pop + ',' + v.map(function (x) { return (x / s).toFixed(6); }).join(','));
        pc.push('B' + i + ',' + pop + ',' + (rnd() - 0.5).toFixed(5) + ',' + (rnd() - 0.5).toFixed(5) + ',' + (rnd() - 0.5).toFixed(5));
      }
      const t3 = performance.now();
      const P = A.parse(qa.join('\n'), 'ancestry', 'bench.csv');
      const r = T.drawWith('admix', { parsed: P, missing: '', note: [] }, {}, { w: 1200, h: 600 });
      const ms3 = performance.now() - t3;
      r.cleanup();
      timed(S, 'ancestry bars: read + draw 5,000 made-up samples (K = 6)', ms3, BUDGET.ancestry5kMs);
      const t4 = performance.now();
      const Q = A.parse(pc.join('\n'), 'pca', 'bench.csv');
      const r2 = T.drawWith('pca', { parsed: Q, missing: '', note: [] }, { x: 1, y: 2 }, { w: 1200, h: 600 });
      const ms4 = performance.now() - t4;
      r2.cleanup();
      timed(S, 'PCA scatter: read + draw 5,000 made-up dots', ms4, BUDGET.pca5kMs);
      if (MSU.words.model()) {
        const t5 = performance.now();
        A.chanceRun({ test: 'pair', a: 'japanese', b: 'hebrew', runs: 10000 });
        timed(S, 'chance histogram: 10,000 shuffles (Japanese ⇄ Hebrew)', performance.now() - t5, BUDGET.chanceHistMs);
      }
    } finally { MSU.scope.set(scopeBefore); T.restore(before); MSU.shell.open('map'); }
  }

  // ================================================================ v10: Connections (chord, arc, network), flows, density, genes vs languages
  const V10_IDS = ['chord', 'arc', 'network', 'genelang'];
  async function testV10() {
    const C = MSU.charts, T = C && C.test, X = MSU.connections, CD = MSU.chartdata;
    let S = 'Connections';
    if (!check(S, !!T && !!X && !!C.kinds.links && !!C.kinds.genelang, 'connections module loaded (kinds: ' + Object.keys((C && C.kinds) || {}).join(', ') + ')',
      'connections.js / charts_connections.js not loaded')) return;
    const ids = C.list().map(function (d) { return d.id; });
    const missing = V10_IDS.filter(function (id) { return ids.indexOf(id) < 0; });
    check(S, !missing.length, '4 new charts registered (' + V10_IDS.map(function (id) { const d = C.get(id); return d && d.id === id ? d.name : id; }).join(', ') + ')', 'not registered: ' + missing.join(', '));

    // made-up graph: the chord's arcs = the row sums, every chart = the table
    const demo = X.demoGraph(14, 3);
    const wantW = demo.links.reduce(function (s, l) { return s + l.w; }, 0);
    const ch = T.drawWith('chord', demo, {}), ar = T.drawWith('arc', demo, {}), nw = T.drawWith('network', demo, {});
    try {
      const k = ch.check || {};
      check(S, !ch.empty && k.arcErr < 1e-6 && Math.abs(k.groupSum - 2 * wantW) < 1e-6 && ch.total === wantW && ch.tableTotal === wantW,
        'chord sums (made-up): every arc = its row of the matrix, arcs add up to 2 × the links (' + nf(k.groupSum) + ' = 2 × ' + nf(wantW) + '), chart = table',
        'chord: arc off by ' + k.arcErr + ', arcs ' + k.groupSum + ' vs 2 × ' + wantW + ', chart ' + ch.total + ', table ' + ch.tableTotal + (ch.error ? ' - ' + ch.error : ''));
      const nc = nw.check || {};
      check(S, !ar.empty && !nw.empty && ar.total === wantW && nw.total === wantW && nc.nodes === demo.nodes.length && nc.links === demo.links.length && ar.marks >= demo.nodes.length + demo.links.length,
        'Arc diagram + Network draw the made-up graph (' + demo.nodes.length + ' nodes, ' + demo.links.length + ' links, chart = table)',
        'arc ' + (ar.error || ar.total) + ', network ' + (nw.error || nw.total) + ' (' + nc.nodes + ' nodes, ' + nc.links + ' links), want ' + wantW);
      const sv = nw.svgText || '';
      check(S, sv.indexOf('<line') > 0 && sv.indexOf('<circle') > 0, 'Network exports as SVG (' + nf(sv.length) + ' chars)', 'Network SVG export is empty');
    } finally { ch.cleanup(); ar.cleanup(); if (nw.check && nw.check.stop) nw.check.stop(); nw.cleanup(); }
    // no data
    const none = T.drawWith('chord', { kind: 'links', what: 'claims', missing: 'nothing', note: [], nodes: [], links: [], unit: 'claims' }, {});
    check(S, none.empty, 'Chord draws "nothing to show" with no data', 'Chord with no data drew something');
    none.cleanup();

    const before = T.state();
    const scopeBefore = MSU.scope.get();
    const pinsBefore = MSU.settings.get('netpins');
    const sp = MSU.store.space('selftest_links');
    try {
      MSU.scope.reset();
      const sc = MSU.scope.get();
      // made-up claims in a test space (E's claims are not touched)
      MSU.words.claims.useSpace('selftest_links');
      const mk = function (a, ta, b, tb, label, conf) { return MSU.words.claims.save({ a: { lang: a, translit: ta, meaning: 'test' }, b: { lang: b, translit: tb, meaning: 'test' }, label: label, confidence: conf, source: { book: 'Self test' } }); };
      await mk('japanese', 'kasa', 'hebrew', 'kasa', 'inherited', 2);
      await mk('japanese', 'me', 'hebrew', 'ayin', 'borrowed', 3);
      await mk('yoruba', 'oju', 'igbo', 'anya', 'chance', 1);
      await mk('hebrew', 'sefer', 'hausa', 'safar', 'borrowed', 4);
      await mk('japanese', 'mimi', 'japanese', 'mimi', 'unknown', 1);
      const L = await X.buildLinks({ what: 'claims', label: '', scope: sc });
      const lw = L.links.map(function (l) { return L.nodes[l.s].key.slice(0, 2) + '-' + L.nodes[l.t].key.slice(0, 2) + ' ' + l.w; }).sort().join(', ');
      check(S, !L.missing && L.links.length === 3 && L.claims === 5 && L.loops === 1 && L.links.reduce(function (s, l) { return s + l.w; }, 0) === 4,
        'link counts = data: 5 made-up claims -> 3 language pairs (' + lw + '), 1 claim inside one language left out',
        'claims: ' + (L.missing || L.links.length + ' links (' + lw + '), ' + L.claims + ' claims, ' + L.loops + ' loops'));
      const Bw = await X.buildLinks({ what: 'borrowed', scope: sc });
      check(S, Bw.links.length === 2 && Bw.links.every(function (l) { return l.recs.every(function (c) { return c.label === 'borrowed'; }); }), 'Borrowings: only the 2 claims labelled Borrowed (2 links)', 'borrowed: ' + Bw.links.length + ' links ' + (Bw.missing || ''));
      MSU.shell.open('charts');
      await frames(2);
      if (T.locked()) await T.lock(false);
      await T.choose('chord');
      let t = await T.set({ what: 'claims', label: '', minW: 1, topN: 0, labels: true, highlight: true });
      let dr = T.drawn();
      const kk = dr && dr.check || {};
      check(S, t && t.total === 4 && dr && dr.total === 4 && kk.arcErr < 1e-6 && kk.groupSum === 8,
        'Chord of the claims: 4 between languages, the 5 arcs add up to 8 (each claim at both ends)', 'Chord claims: table ' + (t && (t.missing || t.total)) + ', chart ' + (dr && (dr.error || dr.total)) + ', arcs ' + kk.groupSum);
      const rec = T.records(t ? t.nodes.length : 0);
      const lit = T.hover(0);
      check(S, rec && rec.n >= 1 && lit > 0, 'click a band = its claims (' + (rec ? rec.n : 0) + '), hover lights up one language\'s bands (' + lit + ' faded)', 'records ' + (rec && rec.n) + ', faded ' + lit);
      T.hover(null);
      T.view('table');
      check(S, T.tableTotalText() === '4' && T.tableRows() === 3, 'Table view: 3 links, total 4 (= the chart)', 'Table: total ' + T.tableTotalText() + ', rows ' + T.tableRows());
      T.view('chart');
      // sound matches: the same numbers as Words -> Check
      if (MSU.words.model()) {
        t = await T.set({ what: 'matches' });
        const rows = MSU.chance.pairRows('japanese', 'hebrew');
        const want = rows.filter(function (x) { return x.wa.key2 && x.wa.key2 === x.wb.key2; }).length;
        const jh = t && t.links ? t.links.find(function (l) { const a = t.nodes[l.s].key, b = t.nodes[l.t].key; return (a === 'japanese' && b === 'hebrew') || (a === 'hebrew' && b === 'japanese'); }) : null;
        dr = T.drawn();
        check(S, jh && jh.w === want && dr && dr.check && dr.check.arcErr < 1e-6 && dr.total === t.total,
          'Chord of sound matches: Japanese ⇄ Hebrew ' + nf(want) + ' (= Words → Check), ' + (t ? t.links.length : 0) + ' language pairs, arcs = row sums',
          'matches: Japanese ⇄ Hebrew ' + (jh ? jh.w : 'none') + ', want ' + want + (t && t.missing ? ' - ' + t.missing : ''));
      }
      // regions linked by shared haplogroups
      if (MSU.data.get('aadr')) {
        const R = await X.buildLinks({ what: 'regions', tree: 'y', level: 1, scope: sc });
        const okRecs = R.links.every(function (l) { return l.w === l.recs.length && l.recs.every(function (x) { return x.a > 0 && x.b > 0; }); });
        check(S, !R.missing && R.links.length > 0 && okRecs, 'Regions by shared Y haplogroups: ' + R.nodes.length + ' regions, ' + R.links.length + ' links, each = the haplogroups found in both',
          'regions: ' + (R.missing || R.links.length + ' links, records match ' + okRecs));
        await T.choose('arc');
        t = await T.set({ what: 'regions', tree: 'y', level: 1 });
        dr = T.drawn();
        check(S, t && !t.missing && dr && !dr.empty && dr.total === t.total, 'Arc diagram: regions by shared haplogroups, chart = table (' + nf(t ? t.total : 0) + ')', 'Arc regions: ' + (t && (t.missing || t.total)) + ' vs ' + (dr && (dr.error || dr.total)));
      }
      // Network: words, languages, regions + haplogroups; drag = pin, Release all
      await T.choose('network');
      t = await T.set({ what: 'mixed', tree: 'y' });
      dr = T.drawn();
      const types = t && t.nodes ? Array.from(new Set(t.nodes.map(function (n) { return n.type; }))).sort().join(', ') : '';
      check(S, t && !t.missing && dr && dr.check && dr.check.nodes === t.nodes.length && /lang/.test(types) && /word/.test(types) && /region/.test(types),
        'Network (mixed): ' + (t ? t.nodes.length : 0) + ' nodes (' + types + '), ' + (t ? t.links.length : 0) + ' links', 'Network: ' + (t && (t.missing || types)) + (dr && dr.error ? ' - ' + dr.error : ''));
      if (dr && dr.check && dr.check.pinFirst) {
        X.unpinAll();
        dr.check.pinFirst();
        await frames(1);
        T.toggle('highlight', true);
        const pinnedNow = T.drawn().check.pinned;
        X.unpinAll();
        await T.toggle('highlight', true);
        check(S, pinnedNow === 1 && T.drawn().check.pinned === 0, 'Network pins: a pinned node stays pinned after a redraw, "Release all" lets go (1 -> 0)', 'pins: ' + pinnedNow + ' then ' + T.drawn().check.pinned);
      }
    } finally {
      MSU.words.claims.useSpace('main');
      try { await sp.destroy(); } catch (e) { fail(S, 'could not delete the test claims: ' + (e && e.message || e)); }
      X.restorePins(pinsBefore);
      MSU.scope.set(scopeBefore);
      T.restore(before);
    }

    // ---------------- genes vs languages
    S = 'GeneLang';
    if (!MSU.data.get('aadr') || !MSU.data.get('glottolog')) info(S, 'AADR or Glottolog not loaded - no genes vs languages checks');
    else {
      const before2 = T.state();
      const scope2 = MSU.scope.get();
      try {
        MSU.scope.reset();
        const G = await X.buildGeneLang({ tree: 'y', level: 1, when: 'r2000', scope: MSU.scope.get() });
        let worst = 0, symOk = true, inRange = true;
        (G.regs || []).forEach(function (R) {
          [R.gs, R.ls].forEach(function (m) { let s = 0; m.forEach(function (v) { s += v; }); worst = Math.max(worst, Math.abs(s - 1)); });
          if (R.score !== null && (R.score < 0 || R.score > 1)) inRange = false;
          Object.keys(R.sim).forEach(function (q) { const o = G.regs.find(function (x) { return x.id === q; }); if (!o || Math.abs(o.sim[R.id].g - R.sim[q].g) > 1e-12 || Math.abs(o.sim[R.id].l - R.sim[q].l) > 1e-12) symOk = false; });
        });
        check(S, !G.missing && G.regs.length >= 2 && worst < 1e-9 && symOk && inRange,
          nf(G.regs ? G.regs.length : 0) + ' regions with samples + languages: shares add up to 100%, region pairs the same both ways, scores 0-100% (' +
          (G.regs || []).map(function (R) { return R.name + ' ' + (R.score === null ? '-' : Math.round(R.score * 100) + '%'); }).join(', ') + ')',
          'genes vs languages: ' + (G.missing || 'shares off by ' + worst + ', symmetric ' + symOk + ', in range ' + inRange));
        MSU.shell.open('charts');
        await frames(2);
        await T.choose('genelang');
        let t = await T.set({ tree: 'y', level: 1, when: 'r2000', layout: 'side', labels: true });
        let dr = T.drawn();
        const nR = t && t.regs ? t.regs.length : 0;
        check(S, t && !t.missing && dr && !dr.empty && dr.check && dr.check.regions === nR && dr.check.pies === 2 * nR && dr.total === t.total,
          'side by side: ' + nR + ' regions on two maps (' + (dr && dr.check ? dr.check.pies : 0) + ' pies), ' + nf(t ? t.total : 0) + ' samples, chart = table',
          'side by side: ' + (t && (t.missing || nR)) + ', pies ' + (dr && dr.check && dr.check.pies) + (dr && dr.error ? ' - ' + dr.error : ''));
        t = await T.set({ layout: 'overlay' });
        dr = T.drawn();
        check(S, dr && !dr.empty && dr.check && dr.check.pies === 2 * nR, 'overlaid: one map, genes inside + languages as a ring (' + (dr && dr.check ? dr.check.pies : 0) + ' rings and pies)', 'overlaid: ' + (dr && (dr.error || (dr.check && dr.check.pies))));
        T.view('table');
        check(S, T.tableRows() === nR && T.tableTotalText() === nf(t.total), 'Table view: one row per region, total ' + nf(t.total) + ' samples (= the chart)', 'Table: rows ' + T.tableRows() + ', total ' + T.tableTotalText());
        T.view('chart');
        const rr = T.records(0);
        // v17: + one row per line of your languages in that region (the scope's languages)
        check(S, rr && rr.n === t.regs[0].hap.length + t.regs[0].fam.length + (t.regs[0].mine || []).length, 'click a region = its haplogroup and family shares (' + t.regs[0].name + ', ' + (rr ? rr.n : 0) + ' rows)', 'region records: ' + (rr && rr.n));
        if (G.r !== null && G.r !== undefined) info(S, 'genes vs languages over all region pairs (Y, last 2,000 years): r = ' + G.r.toFixed(2) + ', average match score ' + (t.mean === null ? '-' : Math.round(t.mean * 100) + '%'));
      } finally { MSU.scope.set(scope2); T.restore(before2); }
    }
    MSU.shell.open('map');
    await frames(2);
    await testFlows();
    await testHex();
  }

  async function testFlows() {
    const S = 'Flows';
    const FL = MSU.journey && MSU.journey.flows;
    if (!check(S, !!FL, 'migration flows module loaded (journey.js)', 'MSU.journey.flows missing')) return;
    if (!MSU.data.ready('aadr') || !MSU.trees.ready('mt')) { info(S, 'AADR or the mtDNA tree not loaded - no flow checks'); return; }
    const r = FL.compute('mt', { rel: 2, minN: 3, minShare: 0 });
    const B = MSU.journey.BINS.length;
    const okDir = r.flows.every(function (f) { return f.b < f.b2 && f.a !== f.r && f.b2 < B && f.n >= 3; });
    const okSum = r.flows.every(function (f) { return f.n === f.branches.reduce(function (s, x) { return s + x.n; }, 0); });
    const sumN = r.flows.reduce(function (s, f) { return s + f.n; }, 0);
    check(S, !r.error && r.flows.length > 0 && okDir && okSum && sumN <= r.arrivals && r.arrivals <= r.considered,
      'mt, Relatedness 2, Min samples 3: ' + r.flows.length + ' arrows (' + nf(sumN) + ' of ' + nf(r.arrivals) + ' arrivals; ' + nf(r.considered) + ' dated + placed samples), all older -> newer between two regions, widths = their branches',
      'flows: ' + (r.error || r.flows.length + ' arrows, older first ' + okDir + ', widths add up ' + okSum + ', ' + sumN + ' / ' + r.arrivals + ' / ' + r.considered));
    const r0 = FL.compute('mt', { rel: 0, minN: 1, minShare: 0 }), r4 = FL.compute('mt', { rel: 4, minN: 1, minShare: 0 });
    check(S, r0.arrivals >= r4.arrivals, 'Relatedness up = looser branches = fewer first arrivals (' + nf(r0.arrivals) + ' at 0, ' + nf(r4.arrivals) + ' at 4)', 'arrivals ' + r0.arrivals + ' at 0 < ' + r4.arrivals + ' at 4');
    const mapBefore = MSU.settings.get('map'), flBefore = MSU.settings.get('flows');
    try {
      MSU.shell.open('map');
      await frames(2);
      MSU.map.test.ready();
      MSU.map.setOption('hex', false);
      FL.set({ kind: 'mt', rel: 2, minN: 3, minShare: 0 });
      FL.setOn(true);
      // the time window 20,000 BP - today: both ends of every arrow inside it
      MSU.map.test.setLocalWindow(20000, null);
      const win = MSU.map.timeWindow();
      const shown = FL.shown();
      const want = FL.result().flows.filter(function (f) { return f.b >= 2 && f.b2 >= 2; }).length;
      check(S, win.from === 20000 && shown.length === want && shown.every(function (f) { return FL.binInWindow(f.b, win) && FL.binInWindow(f.b2, win); }),
        'flows only between regions in the time window: 20,000 BP - today shows ' + shown.length + ' of ' + FL.result().flows.length + ' arrows (none starting before 20,000 BP)',
        'time window: ' + shown.length + ' shown, want ' + want + ' (window ' + JSON.stringify(win) + ')');
      MSU.map.test.setView(1, 0, 0);
      MSU.map.test.drawNow();
      const ms = MSU.map.state();
      const d = FL.drawnAt(0);
      const hit = d ? MSU.map.test.pickAt(d.x, d.y) : null;
      check(S, ms.drawn.flows > 0 && hit && hit.kind === 'flow', 'Map: ' + ms.drawn.flows + ' arrows drawn, hover one -> its tooltip (' + (hit && hit.flow ? hit.flow.n + ' samples' : '') + ')',
        'Map flows: drawn ' + ms.drawn.flows + ', picked ' + (hit ? hit.kind : 'nothing'));
      const played = FL.play();
      const st = FL.state();
      FL.stop();
      const firstIn = FL.result().steps.findIndex(function (b) { return FL.binInWindow(b, win); });
      check(S, played && st.playing && st.step === firstIn && !FL.state().playing, 'Play starts at the oldest step in the time window, Stop stops', 'Play: ' + JSON.stringify(st) + ', first step ' + firstIn);
      FL.open();
      await frames(1);
      const kn = FL.knob('minN');
      const n0 = FL.options().minN;
      const n1 = kn ? kn.key('ArrowUp') : -1;
      await frames(1);
      check(S, kn && n1 === n0 + 1 && FL.options().minN === n1 && FL.state().flows <= r.flows.length, 'Min samples knob: arrow up = ' + n1 + ' (' + FL.state().flows + ' arrows)', 'flows knob: ' + n0 + ' -> ' + n1);
    } finally {
      FL.stop();
      MSU.settings.set('flows', flBefore);
      MSU.settings.set('map', mapBefore);
      MSU.map.test.setLocalWindow();
      MSU.map.test.reset();
      const box = MSU.$('#map-flows'); if (box) box.hidden = true;
    }
  }

  async function testHex() {
    const S = 'Hex';
    const M = MSU.map;
    const mapBefore = MSU.settings.get('map'), scopeBefore = MSU.scope.get();
    try {
      MSU.scope.reset();
      MSU.shell.open('map');
      await frames(2);
      if (!M.test.ready()) { fail(S, 'map not laid out'); return; }
      M.setOption('samples', true); M.setOption('pies', false); M.highlight(null);
      const real = M.state().samplesSource === 'aadr';
      if (!real) M.test.useTestSamples(5000);
      M.setOption('hex', true);
      M.test.setView(1, 0, 0);
      M.test.drawNow();
      let st = M.state();
      const sum = M.test.hexes().reduce(function (s, h) { return s + h.n; }, 0);
      check(S, st.hex && st.hexes > 0 && st.hexTotal === st.visibleSamples && sum === st.visibleSamples && st.drawn.hexes > 0 && st.drawn.samples === 0,
        'density layer: ' + nf(st.visibleSamples) + ' samples in ' + nf(st.hexes) + ' hexagons (they add up), no dots drawn' + (real ? '' : ' (made-up samples)'),
        'hexagons: ' + st.hexes + ', counted ' + st.hexTotal + ' / ' + sum + ', visible ' + st.visibleSamples + ', dots ' + st.drawn.samples);
      const big = M.test.hexes().sort(function (a, b) { return b.n - a.n; })[0];
      const hit = big ? M.test.pickAt(big.x, big.y) : null;
      const shown = big ? M.test.showHex(big.x, big.y) : 0;
      check(S, hit && hit.kind === 'hex' && hit.hex.n === big.n && shown === big.n && M.state().recordOpen, 'hover the fullest hexagon = ' + nf(big ? big.n : 0) + ' samples; click = their list',
        'hexagon pick: ' + (hit ? hit.kind + ' ' + (hit.hex && hit.hex.n) : 'nothing') + ', want ' + (big && big.n) + ', list ' + shown);
      M.test.closeRecord();
      M.test.setView(4, -M.state().w * 1.5, -M.state().h * 1.5);
      M.test.drawNow();
      const st4 = M.state();
      check(S, st4.hexes > st.hexes && st4.hexTotal === st4.visibleSamples, 'zoom in = smaller hexagons (' + nf(st.hexes) + ' -> ' + nf(st4.hexes) + '), still every sample counted', 'zoom: ' + st.hexes + ' -> ' + st4.hexes + ', counted ' + st4.hexTotal);
      if (real && MSU.trees.ready('mt')) {
        M.highlight('mt', 'L3');
        M.test.setView(1, 0, 0);
        M.test.drawNow();
        st = M.state();
        check(S, st.lit > 0 && st.hexTotal === st.lit, 'a lit branch: the hexagons count only its samples (mt L3: ' + nf(st.lit) + ')', 'lit L3: ' + st.lit + ', hexagons count ' + st.hexTotal);
        M.highlight(null);
      }
    } finally {
      M.test.useTestSamples(0);
      MSU.settings.set('map', mapBefore);
      MSU.scope.set(scopeBefore);
      M.test.reset();
    }
  }

  // benchmark: a network of 500 nodes (a frame over 33 ms = SLOW), migration flows, the density layer, genes vs languages
  async function benchV10(S) {
    const T = MSU.charts && MSU.charts.test, X = MSU.connections;
    if (!T || !X) return;
    const g = X.demoGraph(500, 11);
    const r = T.drawWith('network', g, {}, { w: 1200, h: 760 });
    try {
      if (!r.check || !r.check.frame) { fail(S, 'network: could not draw 500 nodes' + (r.error ? ' - ' + r.error : '')); }
      else {
        const times = [];
        for (let i = 0; i < 40; i++) { await MSU.nextFrame(); times.push(r.check.frame()); }
        const worst = Math.max.apply(null, times), avg = times.reduce(function (a, b) { return a + b; }, 0) / times.length;
        add(worst <= BUDGET.networkFrameMs ? 'OK' : 'SLOW', S, 'network of 500 nodes (' + nf(g.links.length) + ' links): worst of 40 frames ' + Math.round(worst) + ' ms (budget ' + BUDGET.networkFrameMs + ' ms)', true);
        info(S, 'network: average frame ' + avg.toFixed(1) + ' ms (one layout step + moving every dot and line)', true);
      }
    } finally { if (r.check && r.check.stop) r.check.stop(); r.cleanup(); }
    if (MSU.journey && MSU.journey.flows && MSU.data.ready('aadr') && MSU.trees.ready('y')) {
      const t0 = performance.now();
      const f = MSU.journey.flows.compute('y', { rel: 2, minN: 3, minShare: 0 });
      timed(S, 'migration flows: Y-DNA, Relatedness 2 (' + nf(f.considered) + ' samples, ' + f.flows.length + ' arrows)', performance.now() - t0, BUDGET.flowsMs);
    }
    const M = MSU.map;
    const mapBefore = MSU.settings.get('map'), scopeBefore = MSU.scope.get();
    try {
      MSU.scope.reset();
      MSU.shell.open('map');
      await frames(2);
      if (M.test.ready()) {
        M.setOption('samples', true); M.setOption('pies', false); M.highlight(null); M.setOption('hex', true);
        const real = M.state().samplesSource === 'aadr';
        if (!real) M.test.useTestSamples(25000);
        const times = [];
        for (let i = 0; i < 5; i++) { M.test.setView(1 + i * 0.37, 0, 0); await MSU.nextFrame(); times.push(M.test.drawNow()); }
        const worst = Math.max.apply(null, times);
        add(worst <= BUDGET.hexFrameMs ? 'OK' : 'SLOW', S, 'density layer: ' + nf(M.state().hexTotal) + (real ? '' : ' made-up') + ' samples in hexagons, a new zoom each frame: worst of 5 frames ' + Math.round(worst) + ' ms (budget ' + BUDGET.hexFrameMs + ' ms)', true);
      }
    } finally { M.test.useTestSamples(0); MSU.settings.set('map', mapBefore); MSU.scope.set(scopeBefore); M.test.reset(); }
    if (MSU.data.get('aadr') && MSU.data.get('glottolog')) {
      const before = T.state();
      try {
        MSU.shell.open('charts');
        await frames(1);
        await T.choose('bar');
        const t0 = performance.now();
        await T.choose('genelang');
        await T.set({ tree: 'y', level: 1, when: 'scope', layout: 'side' });
        timed(S, 'genes vs languages: count + draw both maps (all samples, all Glottolog languages)', performance.now() - t0, BUDGET.geneLangMs);
      } finally { T.restore(before); MSU.shell.open('map'); }
    }
  }

  // ================================================================ v11: My DNA
  // Made-up kits from tools\testkits\ (vendor.js packs them into scripts\generated\testkits.js). The test uses its own
  // store space and puts the user's own My DNA state (a kit in memory, a saved result) back at the end.
  function kitFile(name) { const K = window.MSU_TESTKITS || {}; return typeof K[name] === 'string' ? K[name] : null; }
  function shortMsg(t) { t = String(t || ''); return t.length > 70 ? t.slice(0, 67) + '...' : t; }
  // a .zip with one deflated file (the way 23andMe / AncestryDNA / MyHeritage send them) - CRC left at 0 (the reader does not check it)
  async function zipOf(name, text) {
    const raw = new TextEncoder().encode(text);
    const comp = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    const nm = new TextEncoder().encode(name);
    const local = new Uint8Array(30 + nm.length), cent = new Uint8Array(46 + nm.length), end = new Uint8Array(22);
    const L = new DataView(local.buffer), C = new DataView(cent.buffer), E = new DataView(end.buffer);
    L.setUint32(0, 0x04034b50, true); L.setUint16(4, 20, true); L.setUint16(8, 8, true);
    L.setUint32(18, comp.length, true); L.setUint32(22, raw.length, true); L.setUint16(26, nm.length, true); local.set(nm, 30);
    C.setUint32(0, 0x02014b50, true); C.setUint16(4, 20, true); C.setUint16(6, 20, true); C.setUint16(10, 8, true);
    C.setUint32(20, comp.length, true); C.setUint32(24, raw.length, true); C.setUint16(28, nm.length, true); C.setUint32(42, 0, true); cent.set(nm, 46);
    E.setUint32(0, 0x06054b50, true); E.setUint16(8, 1, true); E.setUint16(10, 1, true); E.setUint32(12, cent.length, true); E.setUint32(16, local.length + comp.length, true);
    return new Blob([local, comp, cent, end]);
  }

  async function testMyDna() {
    const S = 'My DNA', X = MSU.mydna, V = MSU.mydnaview;
    if (!check(S, !!X && !!V, 'My DNA module loaded (mydna.js + mydnaview.js)', 'mydna.js / mydnaview.js not loaded')) return;
    let exp = null;
    try { exp = JSON.parse(kitFile('expected.json') || 'null'); } catch (e) { exp = null; }
    const markerText = kitFile('test_y_markers.tsv');
    if (!check(S, !!exp && !!markerText && !!kitFile('broken_not_a_kit.txt'), 'test kits load (' + Object.keys(exp || {}).length + ' made-up kits + a broken file, tools\\testkits)',
      'tools\\testkits\\ files missing from scripts\\generated\\testkits.js - run run.bat / build-EXE.bat (tools\\vendor.js makes it)')) return;
    const rows = X.test.markerRows(markerText);
    const yReady = MSU.trees.ready('y'), mtReady = MSU.trees.ready('mt');
    if (!yReady) info(S, 'the Y-DNA tree is not downloaded on this PC - the Y-DNA checks wait for it');
    const snap = X.test.snapshot();
    const treesBefore = MSU.settings.get('trees'), chartsBefore = MSU.charts && MSU.charts.test ? MSU.charts.test.state() : null;
    const mapBefore = MSU.map ? MSU.map.lit() : null;
    const SP = 'selftest_mydna';
    X.test.useSpace(SP);
    try {
      await MSU.store.space(SP).destroy();
      X.test.restore({ kit: null, result: null, saved: null, space: SP, ack: false });
      // 1. the privacy notice comes before any file is read
      V.start(null);
      const shown = V.test.noticeOpen();
      V.test.closeNotice();
      check(S, shown && !X.kit(), 'privacy notice shows before a file is read (Cancel = nothing read)', 'no privacy notice before reading (open: ' + shown + ')');
      // 2. the four made-up kits
      const res = {};
      for (const file of Object.keys(exp)) {
        const want = exp[file];
        let kit = null, err = null;
        try { kit = X.parseText(kitFile(file), file); } catch (e) { err = e; }
        if (!check(S, kit && kit.format === want.format && kit.y.size === want.yCalls && kit.mt.size === want.mtCalls,
          file + ': read as ' + (kit ? kit.formatName : '?') + ' (' + (kit ? nf(kit.rows) + ' markers, ' + kit.y.size + ' Y + ' + kit.mt.size + ' mtDNA calls' : '') + ')',
          file + ': ' + (err ? err.message : 'read as ' + (kit && kit.format) + ' with ' + (kit && kit.y.size) + ' Y / ' + (kit && kit.mt.size) + ' mt calls, want ' + want.format + ' ' + want.yCalls + ' / ' + want.mtCalls))) continue;
        const r = await X.analyze(kit, { yMarkers: rows });
        res[file] = { kit: kit, r: r };
        if (want.female) {
          check(S, !r.y.ok && r.y.reason === 'noy' && kit.looksFemale && /woman/.test(r.y.msg), file + ': no Y markers - says so plainly, mtDNA only ("' + shortMsg(r.y.msg) + '")',
            file + ': a woman\'s file gave ' + (r.y.ok ? 'a Y result ' + r.y.id : r.y.reason + ' / looks female ' + kit.looksFemale));
        } else if (yReady) {
          check(S, r.y.ok && r.y.id === want.y, file + ': Y-DNA ' + (r.y.ok ? r.y.id + ' (level ' + r.y.depth + ', ' + r.y.yesCount + ' yes / ' + r.y.noCount + ' no on the line)' : ''),
            file + ': Y-DNA ' + (r.y.ok ? r.y.id : r.y.msg) + ', want ' + want.y);
        }
        if (mtReady) check(S, r.mt.ok && r.mt.id === want.mt, file + ': mtDNA ' + (r.mt.ok ? r.mt.id + ' (level ' + r.mt.depth + ', ' + r.mt.yesCount + ' yes / ' + r.mt.noCount + ' no on the line)' : ''),
          file + ': mtDNA ' + (r.mt.ok ? r.mt.id : r.mt.msg) + ', want ' + want.mt);
      }
      // 3. Prolog walks the trees and gives the JS walk's answer
      const k1 = res['kit1_23andme_male.txt'];
      if (k1) {
        const parts = [];
        let same = true;
        ['y', 'mt'].forEach(function (kind) {
          const r = k1.r[kind];
          if (!r.ok) return;
          const p = r.prolog || {};
          if (p.state !== 'same') same = false;
          parts.push(kind + ' ' + (p.state === 'same' ? p.end + ' (' + p.facts + ' facts, ' + p.steps.length + ' steps, ' + Math.round(p.ms) + ' ms)' : p.state + ': ' + (p.msg || p.end)));
        });
        check(S, same && parts.length > 0, 'Prolog walk/2 = the JS walk: ' + parts.join('; '), 'Prolog and JS differ: ' + parts.join('; '));
        // 4. how deep: a result whose kit has no markers below says so plainly
        if (yReady && k1.r.y.ok) {
          const r = k1.r.y;
          check(S, r.sub > 0 && r.testedBelow > 0 && !r.broad && /do not fit/.test(r.why), 'how deep: ' + r.id + ' has ' + nf(r.sub) + ' branches under it; the kit\'s markers there say no -> it stops there and says why',
            'how deep: ' + JSON.stringify({ sub: r.sub, testedBelow: r.testedBelow, why: r.why }));
          const onlyYes = rows.filter(function (row) { return k1.kit.y.get(row[0]) === row[4]; });
          const r2 = (await X.analyze(k1.kit, { yMarkers: onlyYes, prolog: false })).y;
          check(S, r2.ok && r2.id === r.id && r2.broad && /no markers for the/.test(r2.why), 'a kit with no markers below its branch: "' + shortMsg(r2.why) + '"', 'broad result: ' + JSON.stringify({ id: r2.id, broad: r2.broad, why: r2.why }));
          const names = r.yes.slice(-3).map(function (x) { return x.name; });
          check(S, names.length === 3 && r.yes.every(function (x) { return r.line.indexOf(x.branch) >= 0; }), 'the markers that decided it are on its line (deepest: ' + names.reverse().join(', ') + ')', 'decided-by markers are not on the line');
        }
      }
      // 5. a broken file and an empty one: clear messages
      let bErr = null;
      try { X.parseText(kitFile('broken_not_a_kit.txt'), 'broken_not_a_kit.txt'); } catch (e) { bErr = e; }
      check(S, bErr && bErr.kit && /does not look like a raw DNA file/.test(bErr.message), 'a broken file is refused with a clear message ("' + shortMsg(bErr && bErr.message) + '")', 'broken file: ' + (bErr ? bErr.message : 'was read as a kit'));
      let hErr = null;
      try { X.parseText('# rsid\tchromosome\tposition\tgenotype\n', 'header_only.txt'); } catch (e) { hErr = e; }
      check(S, hErr && /no markers under it/.test(hErr.message), 'a file with only the header line is refused ("' + shortMsg(hErr && hErr.message) + '")', 'header-only file: ' + (hErr ? hErr.message : 'was read'));
      // 6. the .zip / .gz the companies send
      if (k1 && typeof CompressionStream !== 'undefined') {
        const zk = await X.readFile(new File([await zipOf('genome_Test_Person_v5_Full.txt', kitFile('kit1_23andme_male.txt'))], 'genome_Test_Person.zip'));
        const gz = new Blob([await new Response(new Blob([kitFile('kit4_ftdna_male.csv')]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()]);
        const gk = await X.readFile(new File([gz], 'ftdna_test.csv.gz'));
        check(S, zk.rows === k1.kit.rows && zk.y.size === k1.kit.y.size && gk.format === 'ftdna' && gk.y.size === exp['kit4_ftdna_male.csv'].yCalls,
          'a .zip (23andMe) and a .csv.gz (FamilyTreeDNA) read the same as the plain files', 'zip / gz: ' + JSON.stringify({ zip: zk.rows, want: k1.kit.rows, gz: gk.y.size }));
      } else if (!k1) info(S, 'zip / gz check skipped (kit 1 did not read)');
      else info(S, 'zip / gz check skipped (this window has no CompressionStream)');
      // 7. the 'You' pins: tree, map, sunburst
      if (k1 && yReady && k1.r.y.ok) {
        await X.use(k1.kit, { yMarkers: rows, prolog: false });
        const u = X.you('y');
        const TV = MSU.treeview.test;
        MSU.shell.open('trees');
        TV.setKind('y'); TV.setView('outline');
        await frames(2);
        TV.showRow(u.v);
        TV.renderOutline();
        const row = TV.rowOf(u.v);
        const box = MSU.$('#tr-outline');
        if (box && row >= 0) { box.scrollTop = Math.max(0, row * 24 - 120); TV.renderOutline(); } // 24 px = one outline row
        const rowHas = !!MSU.$('.tr-row[data-v="' + u.v + '"] .tr-badge.you');
        TV.setView('radial');
        TV.resetRadial();
        await frames(1);
        TV.drawRadial();
        const rad = MSU.treeview.state().radial;
        TV.setView('outline');
        check(S, rowHas && rad && rad.you, '\'You\' on the tree: the ' + u.id + ' row has the You badge, the radial tree a pin (' + (rad && rad.you) + ')', '\'You\' on the tree: row ' + rowHas + ', radial ' + (rad && rad.you));
        const M = MSU.map;
        if (MSU.data.ready('aadr')) {
          MSU.shell.open('map');
          await frames(2);
          M.test.ready();
          M.test.setView(1, 0, 0);
          M.test.drawNow();
          const pins = M.test.youPins();
          const p0 = pins.find(function (p) { return p.kind === 'y'; });
          const hit = p0 ? M.test.pickAt(p0.x, p0.y) : null;
          check(S, M.state().drawn.you >= 1 && p0 && hit && hit.kind === 'you', '\'You\' pin on the map: ' + pins.map(function (p) { return p.kind + ' ' + p.id + ' in ' + p.region; }).join(', ') + ' (hover = its note)',
            '\'You\' pin on the map: ' + M.state().drawn.you + ' drawn, hit ' + (hit && hit.kind));
        } else info(S, '\'You\' pin on the map waits for the AADR samples (not downloaded)');
        const T = MSU.charts.test;
        MSU.shell.open('charts');
        await frames(1);
        await T.choose('sunburst');
        await T.set({ what: 'y', size: 'branches', depth: 4, topN: 0, minPct: 0, detail: false, zoom: true });
        const dr = T.drawn();
        check(S, dr && dr.check && /^You/.test(dr.check.you || ''), '\'You\' pin on the sunburst: "' + (dr && dr.check ? dr.check.you : '') + '"', '\'You\' pin on the sunburst: ' + JSON.stringify(dr && dr.check ? dr.check.you : null));
        // 8. Save keeps only the result; it reads back and the pins follow it; Forget clears everything
        const rec = await X.save();
        const back = await MSU.store.space(SP).get('mydna', 'me');
        const txt = JSON.stringify(back || {});
        check(S, back && back.y && back.y.id === u.id && txt.length < 4000 && !/program|kit_step|"line"|"yes"/.test(txt),
          'Save my result keeps only the haplogroups + counts (' + txt.length + ' characters, no markers file)', 'saved record: ' + shortMsg(txt));
        X.test.restore({ kit: null, result: null, saved: null, space: SP, ack: false });
        await X.loadSaved();
        const u2 = X.you('y');
        check(S, u2 && u2.id === u.id && !u2.live, 'the saved result reads back (no file needed) and the pins follow it (' + (u2 && u2.id) + ')', 'saved result read back: ' + JSON.stringify(u2));
        await X.use(k1.kit, { yMarkers: rows, prolog: false });
        const removed = await X.forget();
        const left = await MSU.store.space(SP).get('mydna', 'me');
        let mapPins = 0;
        if (MSU.data.ready('aadr')) { MSU.shell.open('map'); await frames(1); M.test.drawNow(); mapPins = M.state().drawn.you; }
        MSU.shell.open('trees');
        await frames(1);
        TV.renderOutline();
        const rowLeft = !!MSU.$('#tr-outline .tr-badge.you');
        check(S, removed && !left && !X.kit() && !X.result() && !X.saved() && !X.you('y') && !X.you('mt') && !mapPins && !rowLeft && !X.acknowledged(),
          'Forget my DNA clears the kit, the result, the saved result and every pin (and asks the privacy question again)',
          'Forget left: ' + JSON.stringify({ removed: removed, saved: !!left, kit: !!X.kit(), you: !!X.you('y'), mapPins: mapPins, row: rowLeft }));
        void rec;
      } else info(S, '\'You\' pins, Save and Forget checks wait for the Y-DNA tree');
      // 9. the real Y marker list (Yleaf), when it is on this PC: kit 1 lands on the same branch
      if (k1 && yReady && (MSU.data.ready('y_snps') || MSU.data.status.y_snps === 'ondisk')) {
        const set = await MSU.data.ensure('y_snps');
        const r = set ? (await X.analyze(k1.kit, { prolog: false })).y : null;
        check(S, r && r.ok && r.id === exp['kit1_23andme_male.txt'].y, 'with the downloaded Y marker list (' + nf(set ? set.rows.length : 0) + ' markers): kit 1 = ' + (r && r.id),
          'with the downloaded Y marker list: ' + (r ? (r.ok ? r.id : r.msg) : 'did not load'));
      } else info(S, 'the Y marker list (Yleaf) is not downloaded on this PC - My DNA page: Download (the made-up kits use their own small list)');
    } finally {
      V.test.closeNotice();
      try { await MSU.store.space(SP).destroy(); } catch (e) { fail(S, 'could not delete the test file: ' + (e && e.message || e)); }
      X.test.restore(snap);
      MSU.settings.set('trees', treesBefore);
      if (MSU.treeview.test) MSU.treeview.test.setKind(treesBefore && treesBefore.kind === 'mt' ? 'mt' : 'y');
      if (chartsBefore) MSU.charts.test.restore(chartsBefore);
      if (MSU.map) MSU.map.highlight(mapBefore ? mapBefore.tree : null, mapBefore ? mapBefore.id : null);
      MSU.shell.open('map');
    }
    const leftFiles = (await MSU.host.listFiles('research')).filter(function (f) { return /^selftest_mydna/.test(f); });
    check(S, !leftFiles.length, 'test files cleaned up (your own saved result was not touched)', 'test files left behind: ' + leftFiles.join(', '));
  }

  // benchmark: a 25 MB made-up raw file (23andMe layout) read + parsed (budget 4 s)
  async function benchV11(S) {
    const X = MSU.mydna;
    if (!X) return;
    const rnd = MSU.rng(25);
    const G = ['AA', 'AG', 'GG', 'CC', 'CT', 'TT', 'AC', 'GT', '--'];
    const parts = ['# This data file generated by 23andMe at: Sun Dec 06 12:00:00 2026\n# MADE-UP benchmark file - not anyone\'s DNA.\n# We are using reference human assembly build 37.\n# rsid\tchromosome\tposition\tgenotype\n'];
    let bytes = parts[0].length, i = 0;
    const target = 25 * 1048576;
    while (bytes < target) {
      const line = 'rs' + (1000000 + i * 3) + '\t' + (1 + (i % 22)) + '\t' + (10000 + Math.floor(rnd() * 240000000)) + '\t' + G[Math.floor(rnd() * G.length)] + '\n';
      parts.push(line); bytes += line.length; i++;
    }
    const k1 = kitFile('kit1_23andme_male.txt');
    if (k1) parts.push(k1.split('\n').filter(function (l) { return /\t(Y|MT)\t/.test(l); }).join('\n') + '\n');
    let file = new File([parts.join('')], 'bench_25mb.txt');
    parts.length = 0;
    const t0 = performance.now();
    const kit = await X.readFile(file);
    const ms = performance.now() - t0;
    file = null;
    timed(S, 'read a 25 MB raw DNA file (' + nf(kit.rows) + ' markers, ' + kit.y.size + ' Y + ' + kit.mt.size + ' mtDNA calls kept)', ms, BUDGET.dnaReadMs);
    if (MSU.trees.ready('mt')) {
      const t1 = performance.now();
      const r = await X.analyze(kit, { yMarkers: k1 ? X.test.markerRows(kitFile('test_y_markers.tsv')) : [], prolog: true });
      info(S, 'My DNA: both trees walked in ' + Math.round(performance.now() - t1) + ' ms (Prolog mt ' + (r.mt.prolog && r.mt.prolog.ms ? Math.round(r.mt.prolog.ms) + ' ms' : r.mt.prolog && r.mt.prolog.state) + ')', true);
    }
  }

  // ================================================================ v07: Scan (E's idea: progress bar, faster, Stop)
  async function testScan() {
    const S = 'Scan';
    const WV = MSU.wordsview, C = MSU.chance;
    if (!MSU.data.ready('words') || !MSU.words.model()) { info(S, 'word lists not loaded - no scan checks'); return; }
    const before = WV.test.options();
    try {
      MSU.shell.open('words');
      WV.test.clearScanCache();
      WV.test.setFilters({ tab: 'scan', a: 'japanese', b: 'hebrew', scanSame: true, scanAny: false, scanPct: 25, scanOn: 'sounds' });
      await frames(1);
      let sawBar = false, maxP = 0;
      const p = WV.test.runScan();
      for (let i = 0; i < 400 && WV.state().scanning; i++) {
        const b = WV.test.scanBar();
        if (b.shown) { sawBar = true; maxP = Math.max(maxP, b.value); }
        await MSU.sleep(5);
      }
      const r1 = await p;
      const after = WV.test.scanBar();
      check(S, r1 && !r1.cancelled && r1.progress === 1 && !after.shown && (sawBar || r1.ms < 60), 'progress bar shows while scanning and goes away at the end (' + Math.round(r1 ? r1.ms : 0) + ' ms, ' + (sawBar && maxP > 0 ? 'seen up to ' + Math.round(maxP * 100) + '%' : 'too quick to see') + ')',
        'progress bar: seen ' + sawBar + ', still shown ' + after.shown + ', progress ' + (r1 && r1.progress));
      // the faster scan gives the same answer as comparing every pair the old way
      const m = MSU.words.model();
      const A = m.words.filter(function (w) { return w.lang === 'japanese'; }), B = m.words.filter(function (w) { return w.lang === 'hausa'; });
      let old = 0;
      A.forEach(function (wa) {
        const ca = C.codesOf(wa, 'sounds'); if (!ca.length) return;
        B.forEach(function (wb) { const cb = C.codesOf(wb, 'sounds'); if (!cb.length) return; const mx = C.maxEdits(ca.length, cb.length, 25); if (Math.abs(ca.length - cb.length) <= mx && C.lev(ca, cb, mx) <= mx) old++; });
      });
      const t0 = performance.now();
      const fast = await C.scan({ a: 'japanese', b: 'hausa', same: false, any: true, pct: 25, on: 'sounds' });
      const ms = performance.now() - t0;
      check(S, fast.found === old, 'faster scan = the same pairs as checking every pair (Japanese ⇄ Hausa any meaning 25%: ' + nf(fast.found) + ' pairs, ' + nf(fast.levCalls) + ' edit-distance runs for ' + nf(fast.compared) + ' pairs, ' + Math.round(ms) + ' ms)',
        'faster scan found ' + fast.found + ', every pair gives ' + old);
      // turning the knob back = instant (kept scans)
      const t1 = performance.now();
      const again = await WV.test.runScan();
      const msAgain = performance.now() - t1;
      check(S, again && again.found === r1.found && msAgain < 100, 'the same settings again come back at once (' + Math.round(msAgain) + ' ms, kept scan)', 'second scan ' + Math.round(msAgain) + ' ms, found ' + (again && again.found) + ' vs ' + r1.found);
      // Stop
      WV.test.clearScanCache();
      WV.test.setFilters({ scanSame: false, scanAny: true, scanPct: 60, a: 'hausa', b: 'japanese' });
      const p2 = WV.test.runScan();
      await frames(2);
      const wasScanning = WV.state().scanning;
      WV.test.stopScan();
      const r2 = await p2;
      check(S, !WV.state().scanning && !WV.test.scanBar().shown && (r2 && (r2.cancelled || !wasScanning)), 'Stop ends a scan straight away' + (wasScanning ? '' : ' (it had already finished)'),
        'Stop: scanning ' + WV.state().scanning + ', cancelled ' + (r2 && r2.cancelled));
    } finally {
      WV.test.clearScanCache();
      WV.test.restore(before);
      MSU.shell.open('map');
    }
  }

  // v07 benchmarks: every chart counted + drawn with real data, and the same-meaning scan with its 100 shuffles
  async function benchV07(S) {
    const T = MSU.charts && MSU.charts.test;
    if (T) {
      const before = T.state();
      const scopeBefore = MSU.scope.get();
      try {
        MSU.scope.reset();
        MSU.shell.open('charts');
        await frames(1);
        let worst = 0, worstId = '', all = 0;
        const compare = MSU.charts.list().filter(function (d) { return d.group === 'Compare'; });
        for (const d of compare) {
          const t0 = performance.now();
          await T.choose(d.id);
          const ms = performance.now() - t0;
          all += ms;
          if (ms > worst) { worst = ms; worstId = d.name; }
        }
        timed(S, 'charts: count + draw all ' + compare.length + ' charts with real data', all, BUDGET.chartsAllMs);
        timed(S, 'charts: slowest one (' + worstId + ')', worst, BUDGET.chartOneMs);
      } finally { MSU.scope.set(scopeBefore); T.restore(before); MSU.shell.open('map'); }
    }
    if (MSU.chance && MSU.words.model()) {
      const t0 = performance.now();
      const r = await MSU.chance.scan({ a: 'japanese', b: 'hebrew', same: true, any: false, pct: 25, on: 'sounds', chanceRuns: 100 });
      timed(S, 'scan: same meaning, Japanese ⇄ Hebrew at 25% + 100 shuffles (' + nf(r.found) + ' close)', performance.now() - t0, BUDGET.scanSameMs);
    }
  }

  // ================================================================ v06: Rules (sound rules in Prolog, Knowledge Base)
  async function testRules() {
    const S = 'Rules';
    const P = MSU.prolog;
    if (!check(S, P && P.ready, 'Prolog ready', 'Prolog not ready: ' + (P && P.lastError))) return;
    let sb = null;
    try { sb = await P.sandbox(await P.defaultRules()); } catch (e) { fail(S, 'the built-in rules.pl does not load: ' + (e && e.message || e)); return; }
    const uq = MSU.trees.unquote;
    const a1 = await sb.ask('corresponds(hebrew, sh, japanese, s)');
    const a2 = await sb.ask('corresponds(japanese, s, hebrew, sh)');
    const a3 = await sb.ask('corresponds(hebrew, sh, japanese, k)');
    const a4 = await sb.query('sound_class(sh, C)');
    const a5 = await sb.ask('loose_match(hebrew, ch, japanese, k)');
    const got = [a1, a2, !a3, a4.length === 1 && uq(a4[0].C) === 'S', a5];
    check(S, got.every(Boolean), '5 rule questions: corresponds both ways, not k, sound_class(sh, S), loose_match(ch, k) by class',
      'rule questions (want true each): ' + got.join(', ') + (a4.length ? ' (sound_class(sh) = ' + a4[0].C + ')' : ''));
    let mineOk = true, why = '';
    try { await P.query('corresponds(A, X, B, Y)', 1); } catch (e) { mineOk = false; why = e && e.message || String(e); }
    check(S, mineOk, 'your rules.pl has the sound rules (corresponds/4)' + (P.migrated ? ' - ' + P.migrated : ''), 'your rules.pl: corresponds/4 does not work: ' + why);
    const text0 = P.rulesText;
    const bad = await P.saveRules('this is (( not prolog');
    check(S, !bad.ok && P.rulesText === text0 && P.ready, 'Knowledge Base: broken rules are refused and nothing is saved (' + String(bad.error || '').slice(0, 60) + ')', 'broken rules were saved or Prolog stopped');
    const n = (await P.query('sound_class(N, C)', 500)).length;
    info(S, 'sound_class/2: ' + n + ' sound names (auto-made)');
  }

  // ================================================================ v06: Journey (one line through time)
  async function testJourney() {
    const S = 'Journey';
    const JN = MSU.journey;
    if (!check(S, !!JN, 'journey module loaded', 'journey.js not loaded')) return;
    const b = [JN.binOf(60000), JN.binOf(45000), JN.binOf(25000), JN.binOf(3000), JN.binOf(0), JN.binOf(NaN)];
    const last = JN.BINS.length - 1;
    check(S, b.join() === [0, 0, 1, 10, last, -1].join(), 'time steps: 60,000 + 45,000 BP first step, 3,000 BP in 3,000-2,000, today last, no date = none', 'time steps gave ' + b.join(', '));
    if (!MSU.data.ready('aadr') || !MSU.trees.ready('mt')) { info(S, 'AADR or the mtDNA tree not loaded - no journey checks'); return; }
    const m = MSU.trees.model('mt'), v = m.byId.get('L3');
    const r0 = JN.compute('mt', 'L3', { rel: 0, minN: 1, minShare: 0 });
    const want = MSU.trees.branchCount(MSU.trees.realSamples('mt'), v);
    const sumN = r0.stops.reduce(function (s, x) { return s + x.n; }, 0);
    check(S, !r0.error && r0.inBranch === want && sumN === r0.placed && r0.placed <= r0.inBranch,
      'mt L3: ' + nf(r0.inBranch) + ' samples (the tree says ' + nf(want) + '), ' + nf(r0.placed) + ' dated + placed in ' + r0.stops.length + ' stops',
      'mt L3: ' + (r0.error || r0.inBranch + ' samples (tree ' + want + '), stops add up to ' + sumN + ' of ' + r0.placed));
    const r1 = JN.compute('mt', 'L3', { rel: 1, minN: 1, minShare: 0 });
    check(S, !r1.error && r1.anc === m.parent[v] && r1.inBranch >= r0.inBranch, 'Relatedness 1 = one level up (' + r1.ancId + ', ' + nf(r1.inBranch) + ' samples >= ' + nf(r0.inBranch) + ')',
      'Relatedness 1: ' + (r1.error || r1.ancId + ' ' + r1.inBranch));
    const r5 = JN.compute('mt', 'L3', { rel: 0, minN: 5, minShare: 20 });
    check(S, r5.stops.every(function (s) { return s.n >= 5 && s.share >= 0.2; }) && r5.stops.length <= r0.stops.length, 'Min samples 5 + Min share 20%: ' + r5.stops.length + ' stops, all at least 5 samples and 20%',
      'knob limits not kept: ' + r5.stops.filter(function (s) { return s.n < 5 || s.share < 0.2; }).length + ' stops break them');
    const linksOk = r0.links.every(function (l) { return l.from.b < l.to.b && l.to.first; });
    const regs = new Set(r0.stops.filter(function (s) { return s.first; }).map(function (s) { return s.r; }));
    check(S, linksOk && regs.size === new Set(r0.stops.map(function (s) { return s.r; })).size, 'arrows: ' + r0.links.length + ' (always from an older stop to a region\'s first stop)', 'arrows wrong (older first: ' + linksOk + ')');
    if (MSU.trees.ready('y')) {
      const ry = JN.compute('y', 'R-M269', JN.options());
      check(S, !ry.error && ry.inBranch > 0, 'Y-DNA R-M269: ' + nf(ry.inBranch) + ' samples, ' + ry.stops.length + ' stops (knobs as saved)', 'Y-DNA R-M269: ' + (ry.error || 'no samples'));
    }
    // on the Map
    const before = MSU.settings.get('journey'), mapBefore = MSU.settings.get('map');
    try {
      MSU.shell.open('map');
      await frames(2);
      MSU.map.test.ready();
      JN.set({ rel: 0, minN: 2, minShare: 0 });
      JN.open('mt', 'L3');
      MSU.map.test.setView(1, 0, 0);
      MSU.map.test.drawNow();
      const st = JN.state(), ms = MSU.map.state();
      check(S, st.open && st.stops > 0 && ms.drawn.journey > 0 && ms.litBranch === 'mt:L3', 'Map: journey of mt L3 drawn (' + ms.drawn.journey + ' stops on screen, its samples lit)',
        'Map journey: open ' + st.open + ', stops ' + st.stops + ', drawn ' + (ms.drawn.journey || 0) + ', lit ' + ms.litBranch + ' ' + st.error);
      const d = JN.drawnAt(0);
      const hit = d ? MSU.map.test.pickAt(d.x, d.y) : null;
      check(S, hit && hit.kind === 'journey', 'hover / click a stop -> its tooltip (' + (hit && hit.stop ? hit.stop.n + ' samples' : '') + ')', 'a stop could not be picked (' + (hit ? hit.kind : 'nothing') + ')');
      const kn = JN.knob('minN');
      const nBefore = JN.options().minN;
      const after = kn ? kn.key('ArrowUp') : -1;
      await frames(2);
      check(S, kn && after === nBefore + 1 && JN.options().minN === after && JN.state().stops <= st.stops, 'Min samples knob: arrow up = ' + after + ' (' + JN.state().stops + ' stops)', 'Min samples knob: ' + nBefore + ' -> ' + after);
      const played = JN.play();
      const pst = JN.state();
      JN.stop();
      check(S, played && pst.playing && pst.step === 0 && !JN.state().playing, 'Play starts at the oldest step, Stop stops', 'Play: ' + JSON.stringify(pst));
      // the Trees page has the same knobs
      if (MSU.treeview && MSU.treeview.show('mt', 'L3')) {
        await frames(2);
        const t = MSU.treeview.test.panelText();
        check(S, /Journey through time/.test(t) && /Relatedness/.test(t), 'Trees page: branch panel shows "Journey through time" with the knobs', 'Trees page: no journey part in the branch panel');
      }
    } finally {
      JN.close();
      MSU.settings.set('journey', before);
      MSU.settings.set('map', mapBefore);
      MSU.map.highlight(null);
      MSU.map.test.reset();
      MSU.shell.open('map');
    }
  }

  // benchmark: the chance check, the any-meaning scan, a journey
  async function benchV06(S) {
    const C = MSU.chance;
    if (!C || !MSU.data.ready('words') || !MSU.words.model()) { info(S, 'chance: word lists not loaded - no chance benchmark', true); return; }
    const rows = C.pairRows('japanese', 'hebrew').slice(0, 200);
    let t0 = performance.now();
    C.checkKeys(rows.map(function (x) { return x.wa.key2; }), rows.map(function (x) { return x.wb.key2; }), { runs: 1000, seed: 3 });
    timed(S, 'chance check: 1,000 shuffles on ' + rows.length + ' concepts', performance.now() - t0, BUDGET.chanceMs);
    t0 = performance.now();
    const sc = await C.scan({ a: 'japanese', b: 'hausa', same: false, any: true, pct: 25, on: 'sounds' });
    timed(S, 'scan: any meaning, Japanese ⇄ Hausa at 25% (' + nf(sc.compared) + ' pairs, ' + nf(sc.found) + ' close)', performance.now() - t0, BUDGET.scanMs);
    if (MSU.journey && MSU.data.ready('aadr') && MSU.trees.ready('mt')) {
      t0 = performance.now();
      const r = MSU.journey.compute('mt', 'L3', { rel: 2, minN: 2, minShare: 0 });
      timed(S, 'journey: mt L3 + 2 levels up (' + nf(r.inBranch) + ' samples)', performance.now() - t0, BUDGET.journeyMs);
    }
  }

  // ================================================================ v12: Notebook, saved views, activity, reports
  async function testNotebook() {
    const S = 'Notebook';
    const NB = MSU.notebook, V = MSU.views, RP = MSU.report, NV = MSU.notebookview;
    if (!check(S, !!NB && !!V && !!RP && !!NV, 'notebook, saved views + report modules loaded (notebook.js, views.js, report.js, notebookview.js)', 'a v12 module did not load')) return;
    const SP = 'selftest_nb';
    const keyList = ['map', 'trees', 'words', 'charts', 'journey', 'flows', 'notebook'];
    const keep = { scope: MSU.scope.get(), palette: MSU.palettes.current().id, hue: MSU.settings.get('hueVariations'), page: MSU.shell.current, settings: {} };
    keyList.forEach(function (k) { const x = MSU.settings.get(k); keep.settings[k] = x === undefined || x === null ? null : JSON.parse(JSON.stringify(x)); });
    const claimSpaceBefore = MSU.words.claims.space().name;
    const sp = MSU.store.space(SP);
    const T = MSU.charts.test;
    const aadr = MSU.data.ready('aadr');
    try {
      await sp.destroy();
      NB.useSpace(SP);
      await MSU.wordsview.test.useSpace(SP);
      MSU.scope.reset();

      // ---- links of every kind, a note with them, saved + read back
      const m = MSU.words.model();
      const eye = m ? m.concepts.find(function (c) { return c.name === 'eye'; }) : null;
      const claim = await MSU.words.claims.save({
        a: { lang: 'japanese', script: '目', translit: 'me', meaning: 'eye', concept: 'eye' }, b: { lang: 'hebrew', script: 'עין', translit: 'ayin', meaning: 'eye', concept: 'eye' },
        source: { book: 'Selftest book of word matches', page: '12', link: '' }, label: 'chance', confidence: 2, note: 'made-up claim (self test)' });
      const links = [];
      if (eye) links.push({ type: 'word', key: eye.key, lang: 'japanese' });
      links.push({ type: 'claim', id: claim.id });
      let sampleId = '';
      if (MSU.map.findSample('Loschbour.DG') >= 0) sampleId = 'Loschbour.DG';
      else { const set = MSU.map.samplesSet(); if (set && set.rows.length) sampleId = String(set.rows[0][set.columns.indexOf('id')]); }
      if (sampleId) links.push({ type: 'sample', id: sampleId });
      const mtReady = MSU.trees.ready('mt');
      if (mtReady) links.push({ type: 'branch', tree: 'mt', id: 'L3' });
      // a chart view (Charts page) to link
      MSU.shell.open('charts');
      await frames(2);
      await T.choose('bar');
      if (aadr) await T.set({ measure: 'samples', dim: 'region', series: '', showAs: 'count', topN: 0, minPct: 0, log: false });
      else await T.set({ measure: 'words', dim: 'language', series: '', showAs: 'count', topN: 0, minPct: 0, log: false });
      await waitCharts();
      const v1 = await V.save('Selftest chart view', 'charts');
      links.push({ type: 'view', id: v1.id, label: v1.name });
      const note = await NB.notes.save({ title: 'Selftest note', text: 'Yoruba ìtàn · Hebrew עין · Japanese 目\nsecond line', links: links });
      await NB.idle();
      sp.doc = null; // read back from the file / IndexedDB
      const back = await NB.notes.get(note.id);
      const ids = function (l) { return (l || []).map(function (x) { return x.type + ':' + NB.linkId(x); }).join(', '); };
      check(S, back && back.text === note.text && ids(back.links) === ids(links.map(NB.cleanLink)),
        'link round trip: a note with ' + links.length + ' links (' + links.map(function (l) { return l.type; }).join(', ') + ') saved + read back',
        'note read back: ' + (back ? ids(back.links) : 'missing') + ' (want ' + ids(links.map(NB.cleanLink)) + ')');
      if (!eye) info(S, 'no word link: the concept "eye" is not in the word lists');
      if (!sampleId) info(S, 'no sample link: no samples on this PC (AADR not downloaded)');
      if (!mtReady) info(S, 'no branch link: the mtDNA tree is not loaded');

      // ---- every link opens its page with the right thing
      const bad = [];
      for (const l of back.links) {
        let ok = false;
        try { ok = await NB.open(l); } catch (e) { bad.push(l.type + ': ' + (e && e.message || e)); continue; }
        await frames(2);
        if (l.type === 'word') { const s = MSU.wordsview.state(); ok = ok && MSU.shell.current === 'words' && !!s.sel && s.sel.key === l.key; }
        else if (l.type === 'claim') { ok = ok && MSU.shell.current === 'words' && MSU.wordsview.state().editId === l.id; }
        else if (l.type === 'sample') { ok = ok && MSU.shell.current === 'map' && MSU.map.state().recordOpen && MSU.map.test.recordText().indexOf(l.id) >= 0; }
        else if (l.type === 'branch') { ok = ok && MSU.shell.current === 'trees' && MSU.treeview.state().selectedId === l.id; }
        else if (l.type === 'view') { await waitCharts(); ok = ok && MSU.shell.current === 'charts' && T.state().chart === 'bar'; }
        if (!ok) bad.push(l.type + ' ' + l.label + ' (page ' + MSU.shell.current + ')');
      }
      check(S, !bad.length, 'link round trip: each link opens its page with the right thing selected (' + back.links.map(function (l) { return l.type + ' → ' + ({ word: 'Words', claim: 'claim editor', sample: 'Map record', branch: 'Trees', view: 'Charts' })[l.type]; }).join(', ') + ')',
        'links that did not open: ' + bad.join('; '));

      // ---- the Notebook page: the note, its link buttons, a click
      await NV.openNote(note.id);
      await frames(2);
      let st = NV.state();
      check(S, MSU.shell.current === 'notebook' && st.editing === note.id && st.linkRows === back.links.length && st.listed >= 1,
        'Notebook page shows the note and its ' + st.linkRows + ' links', 'Notebook page: ' + JSON.stringify(st));
      const btns = NV.test.linkButtons();
      const bBtn = btns.find(function (b) { return b.getAttribute('data-type') === 'claim'; });
      if (bBtn) {
        bBtn.click();
        for (let i = 0; i < 80 && !(MSU.shell.current === 'words' && MSU.wordsview.state().editId === claim.id); i++) await MSU.sleep(25);
        await frames(1);
        check(S, MSU.shell.current === 'words' && MSU.wordsview.state().editId === claim.id, 'click a link on the Notebook page = go there (the claim opens in its editor)', 'clicking the claim link: page ' + MSU.shell.current + ', editing ' + MSU.wordsview.state().editId);
      }
      // typing in the note saves it (after a short pause)
      await NV.openNote(note.id);
      NV.test.setText('Changed by the self test');
      await NV.test.flush();
      await NB.idle();
      sp.doc = null;
      const typed = await NB.notes.get(note.id);
      check(S, typed && typed.text === 'Changed by the self test' && typed.links.length === back.links.length, 'typing in a note saves it (links kept)', 'after typing: ' + JSON.stringify(typed && typed.text));
      // the link picker finds things
      const found = await NB.search('word', 'eye', 5), foundB = mtReady ? await NB.search('branch', 'L3', 5) : [1];
      check(S, (!eye || found.some(function (l) { return l.key === eye.key; })) && foundB.length > 0, 'link picker: "eye" finds the word' + (mtReady ? ', "L3" finds the branch' : ''), 'link picker found ' + found.length + ' words, ' + foundB.length + ' branches');

      // ---- a saved view restores everything
      const pal2 = MSU.palettes.list.find(function (p) { return p.id !== keep.palette; }).id;
      MSU.palettes.set(pal2);
      MSU.scope.set({ region: 'europe', languages: ['japanese', 'hebrew'] });
      MSU.settings.set('map', Object.assign({}, MSU.settings.get('map') || {}, { projection: 'mercator' }));
      MSU.settings.set('trees', Object.assign({}, MSU.settings.get('trees') || {}, { kind: 'mt' }));
      MSU.settings.set('words', Object.assign({}, MSU.settings.get('words') || {}, { tab: 'claims' }));
      MSU.map.reload(); MSU.treeview.reload(); MSU.wordsview.reload();
      MSU.shell.open('charts');
      await frames(1);
      await T.choose('stacked');
      if (aadr) await T.set({ measure: 'samples', dim: 'region', series: 'hapY', showAs: 'count', topN: 5, other: true });
      else await T.set({ measure: 'words', dim: 'language', series: 'wsource', showAs: 'count', topN: 5, other: true });
      await waitCharts();
      const A = await V.save('Selftest restore', 'charts');
      // change everything
      MSU.palettes.set(keep.palette === pal2 ? MSU.palettes.list[0].id : keep.palette);
      MSU.scope.reset();
      MSU.settings.set('map', Object.assign({}, MSU.settings.get('map') || {}, { projection: 'equal-earth' }));
      MSU.settings.set('trees', Object.assign({}, MSU.settings.get('trees') || {}, { kind: 'y' }));
      MSU.settings.set('words', Object.assign({}, MSU.settings.get('words') || {}, { tab: 'table' }));
      await T.choose('bar');
      await waitCharts();
      MSU.shell.open('map');
      await frames(2);
      const t0 = performance.now();
      const applied = await V.apply(await V.get(A.id));
      await waitCharts();
      const ms = performance.now() - t0;
      const B = V.capture('', 'charts');
      const diffs = V.differences(A, B);
      check(S, applied && !diffs.length && MSU.shell.current === 'charts' && MSU.palettes.current().id === pal2,
        'a saved view restores everything in one click: page, scope, palette, chart + its options, map / trees / words settings (' + Math.round(ms) + ' ms)',
        'saved view put back: ' + (diffs.join(', ') || 'page ' + MSU.shell.current + ', palette ' + MSU.palettes.current().id));
      check(S, MSU.$('#scope-text') && MSU.$('#scope-text').textContent === MSU.scope.text() && MSU.scope.get().region === 'europe' && T.state().chart === 'stacked',
        'after the view: the scope chip and the chart follow (Europe · Japanese + Hebrew, Stacked bar)', 'scope chip "' + (MSU.$('#scope-text') || {}).textContent + '", chart ' + T.state().chart);
      const vm = V.menu(MSU.$('#views-btn'));
      for (let i = 0; i < 40 && !MSU.$('#views-menu [data-view="' + A.id + '"]'); i++) await MSU.sleep(20);
      const inMenu = !!MSU.$('#views-menu [data-view="' + A.id + '"]');
      if (vm && vm.parentNode) vm.remove();
      check(S, inMenu, 'the top bar\'s ☆ Views menu lists the saved views', 'the Views menu does not list the view');
      check(S, (V.sourcesOf(A).indexOf(aadr ? 'aadr' : 'words') >= 0) && /^Source: /.test(V.sourceLine(A)), 'a chart view knows its sources (' + V.sourceLine(A).slice(0, 70) + '…)', 'sources of the view: ' + V.sourcesOf(A).join(', '));

      // ---- a word-match chart (Japanese vs Hebrew) for the report: its chance check
      await T.choose('bar');
      MSU.scope.set({ region: 'all', languages: ['japanese', 'hebrew'] });
      await T.set({ measure: 'matches', dim: 'language', series: '', with: 'hebrew', showAs: 'count', topN: 0 });
      await waitCharts();
      const vM = await V.save('Selftest Japanese-Hebrew matches', 'charts');
      const cl = await V.chanceLines(vM);
      const pair = MSU.chance.cachedPair('japanese', 'hebrew');
      check(S, cl.length === 1 && pair && cl[0].indexOf('Japanese - Hebrew: ' + pair.observed + ' of ' + nf(pair.n)) >= 0,
        'word-match chart carries its chance check (' + (cl[0] || '').slice(14, 100) + '…)', 'chance lines: ' + JSON.stringify(cl));

      // ---- activity
      await NB.idle();
      const dayMap = await NB.days();
      const today = NB.day();
      check(S, dayMap[today] && dayMap[today].n >= 4 && dayMap[today].kinds.notes >= 1 && dayMap[today].kinds.views >= 3,
        'activity: today counted (' + (dayMap[today] ? dayMap[today].n + ' saves: ' + JSON.stringify(dayMap[today].kinds) : 'none') + ')', 'activity today: ' + JSON.stringify(dayMap[today]));
      const fake = {};
      fake['2026-01-05'] = { n: 3, kinds: {} }; fake['2026-01-06'] = { n: 1, kinds: {} }; fake['2026-06-30'] = { n: 7, kinds: {} }; fake['2020-01-01'] = { n: 99, kinds: {} };
      const cal = NB.calendar(fake, 53, '2026-12-06');
      const svgCal = NB.calendarSvg(cal);
      const nCells = (svgCal.match(/class="cal-day"/g) || []).length;
      check(S, cal.total === 11 && cal.active === 3 && cal.max === 7 && nCells === cal.cells.length && cal.cells.length === 52 * 7 + 7,
        'calendar heatmap: ' + cal.cells.length + ' days in 53 weeks, made-up days add up (11 saves on 3 days, max 7, older days left out)', 'calendar: ' + JSON.stringify({ total: cal.total, active: cal.active, max: cal.max, cells: cal.cells.length, drawn: nCells }));
      const mk = function (d) { return { created: d + 'T10:00:00' }; };
      const ot = NB.claimsOverTime([mk('2026-11-02'), mk('2026-11-03'), mk('2026-11-20'), mk('2026-12-01')]);
      const sumB = ot.buckets.reduce(function (s, b) { return s + b.n; }, 0);
      const svgOt = NB.claimsSvg(ot);
      const bars = (svgOt.match(/class="cl-bar" data-n="(\d+)"/g) || []).reduce(function (s, x) { return s + Number(/(\d+)"$/.exec(x)[1]); }, 0);
      check(S, sumB === 4 && ot.total === 4 && ot.buckets[ot.buckets.length - 1].total === 4 && bars === 4, 'claims added over time: weekly bars add up (4 made-up claims in ' + ot.buckets.length + ' weeks), the line ends at the total', 'claims over time: ' + JSON.stringify({ sum: sumB, total: ot.total, bars: bars }));
      await NV.openTab('activity');
      await frames(2);
      check(S, !!MSU.$('#nb-cal svg') && !!MSU.$('#nb-claims svg'), 'Activity tab draws the calendar + claims over time', 'Activity tab: no pictures');

      // ---- the report: the chosen charts, the notes, the sources
      const chosen = [v1.id, A.id, vM.id];
      MSU.palettes.set(keep.palette);
      const t1 = performance.now();
      const r = await RP.build({ title: 'Selftest report', intro: 'Made by the self test.', views: chosen, notes: [note.id], activity: true, redraw: true });
      timed(S, 'report: ' + chosen.length + ' charts drawn again + 1 note + activity + sources', performance.now() - t1, BUDGET.reportMs);
      const h = r.html;
      const missingCharts = chosen.filter(function (id) { const i = h.indexOf('data-view="' + id + '"'); return i < 0 || h.indexOf('<svg', i) < 0; });
      const svgs = (h.match(/<svg/g) || []).length;
      check(S, !missingCharts.length && r.charts.every(function (c) { return c.ok && c.from === 'redrawn'; }) && svgs >= chosen.length + 2,
        'report HTML has every chosen chart (' + chosen.length + ' drawn again in light colours, ' + svgs + ' pictures with the activity)', 'report charts: ' + JSON.stringify(r.charts) + ', missing ' + missingCharts.join(', '));
      const srcLines = (h.match(/class="src">Source: /g) || []).length;
      const jhFig = h.slice(h.indexOf('data-view="' + vM.id + '"'));
      check(S, srcLines === chosen.length && jhFig.indexOf('Chance check: Japanese - Hebrew') >= 0 && jhFig.indexOf('Chance check:') < jhFig.indexOf('</figure>'),
        'every chart in the report carries its source line; the word-match chart its chance check', 'source lines ' + srcLines + ' of ' + chosen.length + ', chance check ' + (jhFig.indexOf('Chance check') >= 0));
      const noCite = r.sources.filter(function (s) { return h.indexOf(esc(s.citation).slice(0, 40)) < 0; });
      const wantSrc = (aadr ? ['Mallick'] : []).concat(['NorthEuraLex', 'Selftest book of word matches']);
      const lack = wantSrc.filter(function (x) { return h.indexOf(x) < 0; });
      check(S, r.sources.length >= 2 && !noCite.length && !lack.length,
        'report HTML has the sources (' + r.sources.length + ': ' + r.sources.map(function (s) { return s.key; }).join(', ') + ')', 'sources missing from the report: ' + noCite.map(function (s) { return s.key; }).concat(lack).join(', '));
      check(S, h.indexOf('Selftest note') >= 0 && h.indexOf('Changed by the self test') >= 0 && h.indexOf('<h2>Research activity</h2>') >= 0 && /^<!DOCTYPE html>/.test(h),
        'report HTML has the note (text + its links) and the research activity', 'report: note or activity missing');
      // bibliography
      const bo = { views: chosen, notes: [note.id] };
      const bc = await RP.bibliography(bo, 'csv'), bb = await RP.bibliography(bo, 'bibtex');
      const csvRows = bc.text.replace(/^﻿/, '').trim().split(/\r\n/).length;
      const bibN = (bb.text.match(/^@\w+\{/gm) || []).length;
      check(S, csvRows === bc.list.length + 1 && bibN === bb.list.length && bc.text.indexOf('Selftest book of word matches') >= 0 && (!aadr || bb.text.indexOf('@article{mallick2024aadr') >= 0),
        'bibliography export: CSV (' + bc.list.length + ' rows + header) and BibTeX (' + bibN + ' entries)', 'bibliography: CSV ' + csvRows + ' lines, BibTeX ' + bibN + ' entries for ' + bb.list.length + ' sources');
      await NV.openTab('report');
      await frames(2);
      const nPick = MSU.$$('#rp-views input[type=checkbox]').length;
      check(S, nPick === (await V.list()).length && !!MSU.$('#rp-print-btn') && !!MSU.$('#rp-bibtex'), 'Report tab lists the saved views to choose (' + nPick + ') with Save HTML, Print / PDF, CSV + BibTeX', 'Report tab: ' + nPick + ' views listed');

      // ---- a link to something deleted is shown as gone, not an error
      await MSU.words.claims.remove(claim.id);
      const gone = await NB.resolve({ type: 'claim', id: claim.id });
      const r2 = await RP.build({ views: [], notes: [note.id], redraw: false });
      check(S, !gone.ok && /deleted/.test(gone.detail) && r2.html.indexOf('class="gone"') >= 0, 'a link to a deleted claim is shown as gone (report too)', 'deleted claim link: ' + JSON.stringify(gone));
    } finally {
      NB.useSpace('main');
      try { await MSU.wordsview.test.useSpace(claimSpaceBefore); } catch (e) { MSU.words.claims.useSpace(claimSpaceBefore); }
      // put E's own settings back
      if (MSU.palettes.current().id !== keep.palette) MSU.palettes.set(keep.palette);
      MSU.settings.set('hueVariations', keep.hue); MSU.palettes.apply();
      keyList.forEach(function (k) { MSU.settings.set(k, keep.settings[k]); });
      MSU.scope.set(keep.scope);
      try { MSU.map.reload(); MSU.treeview.reload(); MSU.wordsview.reload(); } catch (e) { /* the pages redraw when opened */ }
      try { await MSU.charts.applyView(keep.settings.charts, []); } catch (e) { /* drawn when opened */ }
      try { await NB.idle(); await sp.destroy(); } catch (e) { fail(S, 'could not delete the test notebook: ' + (e && e.message || e)); }
      MSU.shell.open('map');
    }
    const left = (await MSU.host.listFiles('research')).filter(function (f) { return f.indexOf(SP) === 0; });
    check(S, !left.length, 'test notebook cleaned up (your own notes, views and claims were not touched)', 'test files left behind: ' + left.join(', '));
  }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }

  // ================================================================ v13: Website + Polish (tour, Help, keyboard, colour-blind check, labels, speed)
  function hexOf(c) {
    if (!c) return null;
    c = String(c).trim();
    let m = /^#([0-9a-f]{6})$/i.exec(c);
    if (m) return '#' + m[1].toUpperCase();
    m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c);
    if (m) return ('#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase();
    m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(c);
    if (m) return MSU.palettes.rgbToHex([+m[1], +m[2], +m[3]]);
    return null;
  }
  function contrast(a, b) {
    const la = MSU.palettes.luminance(a), lb = MSU.palettes.luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  function key(target, k, extra) {
    const ev = new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, extra || {}));
    (target || document).dispatchEvent(ev);
    return ev;
  }

  // ---------------- Time controls + What happened (MeeStory U v14) ----------------
  async function testTime() {
    const S = 'Time';
    const M = MSU.map, EV = MSU.events, JN = MSU.journey, FL = JN && JN.flows, D = MSU.data;
    if (!check(S, !!M && !!EV && !!JN, 'time controls + events modules loaded (map.js, journey.js, events.js)', 'map.js / journey.js / events.js missing')) return;
    const keep = { map: MSU.settings.get('map'), journey: MSU.settings.get('journey'), flows: MSU.settings.get('flows'), scope: MSU.scope.get(), page: MSU.shell.current };
    const near = function (a, b, d) { return Math.abs(a - b) <= (d || 1e-6); };
    const winIs = function (w, from, to) { return w.from === from && w.to === to; };
    const SP = 'selftest_events';
    try {
      MSU.shell.open('map');
      await frames(3);
      M.test.ready();
      M.test.reset();
      MSU.scope.reset();

      // ---- speeds: one setting for map, Journey and Flows Play
      const want = [0.09, 0.1, 0.3, 0.5, 1, 2, 4];
      const opts = MSU.$$('#tl-speed option').map(function (o) { return Number(o.value); });
      const bad = [];
      want.forEach(function (sp) {
        M.setOption('speed', sp);
        if (!near(M.sweepMs(M.options().speed), 24000 / sp, 0.5)) bad.push('map ' + sp);
        if (!near(JN.stepMs(), JN.STEP_MS / sp, 0.5)) bad.push('journey ' + sp);
      });
      check(S, JSON.stringify(M.SPEEDS) === JSON.stringify(want) && JSON.stringify(opts) === JSON.stringify(want) && !bad.length,
        'every speed sets the step time (7 speeds 0.09× - 4×: map sweep ' + (M.sweepMs(0.09) / 1000).toFixed(0) + ' s at 0.09×, 24 s at 1×, 6 s at 4×; Journey / Flows step ' +
        (JN.stepMs(0.09) / 1000).toFixed(1) + ' s at 0.09×, ' + (JN.stepMs(4) / 1000).toFixed(1) + ' s at 4×)',
        'speeds: list ' + JSON.stringify(M.SPEEDS) + ', menu ' + JSON.stringify(opts) + ', wrong step time: ' + bad.join(', '));
      M.setOption('speed', 1);

      // ---- Reverse: today -> oldest
      MSU.scope.set({ fromBP: null, toBP: null });
      M.play(-1);
      // v15b: read the window as Play starts - one frame later it may already have slid off "today" (a slow first frame > 36 ms at 1x)
      const w1 = M.timeWindow();
      await frames(1);
      const p1 = M.playState();
      await frames(8);
      const p2 = M.playState();
      const revBtn = MSU.$('#tl-reverse');
      check(S, p1.playing && p1.dir === -1 && w1.to === null && p2.a < p1.a && revBtn && /Pause/.test(revBtn.textContent),
        'Reverse starts at today and walks to the oldest (window ' + M.fmtYear(w1.from) + ' – today, then back to ' + M.fmtYear(M.timeWindow().from) + ')',
        'Reverse: ' + JSON.stringify(p1) + ' -> ' + JSON.stringify(p2) + ', window ' + JSON.stringify(w1));
      M.stopPlay(false);
      // Shift+Space = Reverse, Space = Play
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', shiftKey: true, bubbles: true }));
      const kRev = M.playState().dir;
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', shiftKey: true, bubbles: true }));
      const kStop = M.playState().playing;
      check(S, kRev === -1 && !kStop, 'Shift+Space plays in reverse, again = pause', 'Shift+Space: dir ' + kRev + ', still playing ' + kStop);
      M.stopPlay(false);

      // ---- steps: exactly one time step (Shift = 5), paused and playing
      MSU.scope.set({ fromBP: 3000, toBP: 2000 });
      M.stepBy(1); const a1 = M.timeWindow();
      M.stepBy(-1); const a2 = M.timeWindow();
      M.stepBy(-5); const a3 = M.timeWindow();
      MSU.scope.set({ fromBP: null, toBP: null });
      M.stepBy(1); const a4 = M.timeWindow();
      MSU.scope.set({ fromBP: null, toBP: null });
      M.stepBy(-1); const a5 = M.timeWindow();
      check(S, winIs(a1, 2000, 1000) && winIs(a2, 3000, 2000) && winIs(a3, 10000, 8000) && winIs(a4, null, 30000) && winIs(a5, 500, null),
        'step back / forward move exactly one step (3,000-2,000 BP: forward 2,000-1,000, back 3,000-2,000, Shift back 5 = 10,000-8,000; from All time: first / last step)',
        'steps: ' + [a1, a2, a3, a4, a5].map(function (w) { return w.from + '-' + w.to; }).join(', '));
      MSU.scope.set({ fromBP: 3000, toBP: 2000 });
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '.', code: 'Period', bubbles: true }));
      const k1 = M.timeWindow();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ',', code: 'Comma', bubbles: true }));
      const k2 = M.timeWindow();
      MSU.$('#tl-fwd').click();
      const k3 = M.timeWindow();
      check(S, winIs(k1, 2000, 1000) && winIs(k2, 3000, 2000) && winIs(k3, 2000, 1000), '. and , keys + the ⏭ button step the time window', 'keys: ' + [k1, k2, k3].map(function (w) { return w.from + '-' + w.to; }).join(', '));
      // playing: jump there and keep playing
      MSU.scope.set({ fromBP: null, toBP: null });
      M.play(1);
      await frames(1);
      M.test.setPlayPos(M.test.bp2pos(3500));
      M.stepBy(1);
      const j1 = M.timeWindow(), jp = M.playState();
      await frames(3);
      const jp2 = M.playState();
      M.stopPlay(false);
      check(S, jp.playing && jp2.playing && Math.abs(j1.from - 3000) <= 2 && jp2.a >= jp.a, 'while playing a step jumps there and Play goes on (from about 3,500 BP to ' + M.fmtYear(j1.from) + ')',
        'step while playing: window ' + JSON.stringify(j1) + ', ' + JSON.stringify(jp) + ' -> ' + JSON.stringify(jp2));
      M.stopPlay(false);

      // ---- Journey + Flows Play reverse too
      if (D.ready('aadr') && MSU.trees.ready('mt')) {
        JN.open('mt', 'L3');
        const n = JN.state().steps;
        JN.play(-1);
        const r1 = JN.state();
        JN.stepBy(-1);
        const r2 = JN.state();
        JN.stop();
        check(S, n > 1 && r1.playing && r1.dir === -1 && r1.step === n - 1 && r2.playing && r2.step === n - 2 && !JN.state().playing,
          'Journey: Reverse starts at the newest step (' + n + ' steps), a step back keeps playing', 'Journey reverse: ' + n + ' steps, ' + JSON.stringify(r1) + ' / ' + JSON.stringify(r2));
        JN.close();
        MSU.scope.set({ fromBP: null, toBP: null });
        FL.open('mt');
        const fr = FL.result();
        const win = M.timeWindow();
        const inWin = fr.steps.map(function (b, i) { return FL.binInWindow(b, win) ? i : -1; }).filter(function (i) { return i >= 0; });
        const played = FL.play(-1);
        const f1 = FL.state();
        FL.stop();
        check(S, played && f1.playing && f1.dir === -1 && f1.step === inWin[inWin.length - 1] && !FL.state().playing,
          'Flows: Reverse starts at the newest step in the time window (' + inWin.length + ' steps)', 'Flows reverse: ' + JSON.stringify(f1) + ', want step ' + inWin[inWin.length - 1]);
        FL.setOn(false);
      } else info(S, 'AADR or the mtDNA tree not loaded - Journey / Flows reverse not checked');

      // ---- the events list (shipped) and the box
      const set = D.get('events');
      if (check(S, !!set, 'events list loads (web\\data\\events.json)', 'events list not loaded: ' + (D.errors.events || D.status.events) + ' - run build-EXE.bat / run.bat')) {
        const c = function (k) { return set.columns.indexOf(k); };
        const iF = c('bp_from'), iT = c('bp_to'), iId = c('id');
        const okRows = set.rows.filter(function (r) {
          return r[iF] >= r[iT] && r[c('source')] && /^https?:\/\//.test(r[c('url')]) && ['well', 'estimate', 'debated'].indexOf(r[c('sure')]) >= 0 && isFinite(r[c('lat')]) && isFinite(r[c('lon')]);
        }).length;
        const debated = set.rows.filter(function (r) { return r[c('sure')] === 'debated'; }).length;
        const old = set.rows.filter(function (r) { return r[iF] >= 50000; }).length, recent = set.rows.filter(function (r) { return r[iT] <= 100; }).length;
        check(S, okRows === set.rows.length && set.rows.length >= 150 && old > 0 && recent > 0,
          'every event has a date, a place, a source + link and how sure (' + nf(set.rows.length) + ' events, ' + debated + ' debated, ' + old + ' at 50,000 BP or older, ' + recent + ' in the last century)',
          'events: ' + okRows + ' of ' + set.rows.length + ' complete (want all, 150+)');
        // the box shows the events whose dates cover the window = a plain filter of events.json
        M.setOption('events', true);
        const plain = function (w) {
          return set.rows.filter(function (r) { return (w.to === null || r[iF] >= w.to) && (w.from === null || r[iT] <= w.from); }).map(function (r) { return r[iId]; }).sort();
        };
        const wins = [[3000, 2000], [60000, 40000], [12000, 10000], [1000, 500], [100, null]];
        const res = [];
        let allSame = true;
        for (const w of wins) {
          MSU.scope.set({ fromBP: w[0], toBP: w[1] });
          await frames(1);
          const st = EV.state();
          const got = EV.matches({ from: w[0], to: w[1] }).filter(function (e) { return !e.yours; }).map(function (e) { return e.id; }).sort();
          const want2 = plain({ from: w[0], to: w[1] });
          const same = JSON.stringify(got) === JSON.stringify(want2) && st.total === want2.length + EV.matches({ from: w[0], to: w[1] }).filter(function (e) { return e.yours; }).length &&
            st.shown.length === Math.min(EV.SHOW, st.total) && st.shown.every(function (id) { return got.indexOf(id) >= 0 || EV.mine().some(function (m) { return m.id === id; }); });
          if (!same) allSame = false;
          res.push(w[0] + '-' + (w[1] === null ? 'today' : w[1]) + ': ' + want2.length + (same ? '' : ' (box ' + st.total + ')'));
        }
        check(S, allSame, 'events box = a plain filter of events.json (' + res.join(', ') + ')', 'events box differs: ' + res.join(', '));
        // full text paused, titles while playing fast, full text at 0.3x or slower
        MSU.scope.set({ fromBP: 3000, toBP: 2000 });
        await frames(1);
        const mPaused = EV.state().mode, txt = EV.state().text;
        M.play(1); await frames(2);
        const mFast = EV.state().mode;
        M.setOption('speed', 0.3); await frames(2);
        const mSlow = EV.state().mode;
        M.stopPlay(false);
        M.setOption('speed', 1);
        check(S, mPaused === 'full' && mFast === 'titles' && mSlow === 'full' && /Source:/.test(txt),
          'box text: paused = full text with the source, Play at 1× = titles only, 0.3× = full text', 'box modes: paused ' + mPaused + ', 1× ' + mFast + ', 0.3× ' + mSlow);
        // click = more + the source; markers on the map; ✕ hides it
        MSU.scope.set({ fromBP: 3000, toBP: 2000 });
        await frames(1);
        const first = EV.state().shown[0];
        const ev0 = EV.all().find(function (e) { return e.id === first; });
        M.test.setView(1, 0, 0); // the whole world, so the event's place is on screen
        const pick = MSU.$('#ev-body .ev-pick');
        if (pick) pick.click();
        const dt = EV.state();
        M.test.drawNow();
        const marks = M.state().drawn.events;
        if (dt.open) EV.test.open(null);
        M.test.drawNow();
        const marks3 = M.state().drawn.events;
        check(S, dt.open === first && ev0 && dt.text.indexOf(ev0.source) >= 0 && /How sure/.test(dt.text) && marks >= 1 && marks3 >= 1,
          'click an event = more + its source (' + (ev0 ? ev0.title : '?') + '); its place is marked on the map (' + marks3 + ' markers)', 'event click: open ' + dt.open + ', markers ' + marks + '/' + marks3);
        MSU.$('#ev-close').click();
        await frames(1);
        const hid = !EV.state().visible && M.options().events === false && !MSU.$('#map-layer-events').checked;
        M.setOption('events', true);
        await frames(1);
        check(S, hid && EV.state().visible, '✕ hides the box (Layers: What happened off), the layer brings it back', 'hide: ' + hid + ', back ' + EV.state().visible);
      }

      // ---- your own events: saved, read back, in the box with "yours", carried by Export, removed
      const pw = [EV.parseWhen('1500 BC'), EV.parseWhen('AD 1200-1300'), EV.parseWhen('45000-40000 BP'), EV.parseWhen('500-300 BC'), EV.parseWhen('y -1000--930')];
      const pwOk = pw.every(Boolean) && pw[0].from === 3449 && pw[1].from === 750 && pw[1].to === 650 && pw[2].from === 45000 && pw[2].to === 40000 && pw[3].from === 2449 && pw[3].to === 2249 && pw[4].from === 2949 && pw[4].to === 2879;
      check(S, pwOk, 'your dates are read right (1500 BC = 3,449 BP; AD 1200-1300; 45000-40000 BP; 500-300 BC)', 'dates: ' + JSON.stringify(pw));
      const sp = MSU.store.space(SP);
      await sp.destroy();
      await EV.useSpace(SP);
      let refused = '';
      try { await EV.add({ when: '1500 BC', text: 'no source' }); } catch (e) { refused = String(e && e.message || e); }
      const rec = await EV.add({ when: '1500 BC', place: 'Self test place', lat: 9.5, lon: 8, text: 'Made-up event (self test)', source: 'MeeStory U self test', kind: 'history', sure: 'estimate' });
      sp.doc = null; // read back from the file / IndexedDB
      await EV.reload();
      const back = EV.mine().find(function (e) { return e.id === rec.id; });
      MSU.scope.set({ fromBP: 4000, toBP: 3000 });
      await frames(1);
      const inBox = EV.state().shown.indexOf(rec.id) >= 0 && /yours/.test(EV.state().text);
      const exp = JSON.parse(await sp.exportText());
      const carried = (exp.collections.events || []).some(function (r) { return r.id === rec.id; });
      await EV.remove(rec.id);
      const gone = !EV.mine().length && !(await sp.get('events', rec.id));
      check(S, /source/.test(refused) && back && back.from === 3449 && back.yours && inBox && carried && gone,
        'your own event saved + read back + in the box (yours) + in Export project + removed (an event without a source is refused)',
        'your event: refused "' + refused + '", read back ' + !!back + (back ? ' (' + back.from + ')' : '') + ', in the box ' + inBox + ', exported ' + carried + ', removed ' + gone);
      // speed of the box: 1,000 time windows matched
      const t0 = performance.now();
      let tot = 0;
      for (let i = 0; i < 1000; i++) { const a = M.test.pos2bp(i / 1000); tot += EV.matches({ from: a, to: M.test.pos2bp(Math.min(1, i / 1000 + 0.1)) }).length; }
      timed(S, 'events box: match 1,000 time windows (' + nf(tot) + ' events found)', performance.now() - t0, BUDGET.eventsMs);
    } finally {
      try { M.stopPlay(false); JN.stop(); JN.close(); if (FL) FL.stop(); } catch (e) { /* reported above */ }
      try { await MSU.store.space(SP).destroy(); await EV.useSpace('main'); } catch (e) { /* reported above */ }
      MSU.settings.set('map', keep.map);
      MSU.settings.set('journey', keep.journey);
      if (keep.flows !== undefined) MSU.settings.set('flows', keep.flows);
      MSU.scope.set(keep.scope);
      M.test.reset();
      EV.refresh();
      if (FL) FL.setOn(!!(keep.flows && keep.flows.on));
      if (keep.page) MSU.shell.open(keep.page);
    }
  }

  // ---------------- v15: track one DNA line (track.js) ----------------
  async function testTrack() {
    const S = 'Track';
    const TK = MSU.track, M = MSU.map, JN = MSU.journey, TR = MSU.trees;
    if (!check(S, !!TK && !!TK.bar && !!M && !!M.setWindow, 'track module loaded (track.js) + the Map\'s time window hook', 'track.js not loaded (or map.js has no setWindow)')) return;
    if (!MSU.data.ready('aadr') || !TR.ready('mt')) { info(S, 'AADR or the mtDNA tree not loaded - no tracking checks'); return; }
    const keep = { track: MSU.settings.get('track'), journey: MSU.settings.get('journey'), map: MSU.settings.get('map'), scope: MSU.scope.get(), page: MSU.shell.current, lit: M.lit() };
    const SP = 'selftest_track';
    const dnaSnap = MSU.mydna ? MSU.mydna.test.snapshot() : null;
    const winIs = function (w, b) { return !!b && w.from === b.from && w.to === b.to; };
    const wtext = function (w) { return w.from === null && w.to === null ? 'all time' : (w.from === null ? 'any time' : M.fmtYear(w.from)) + ' – ' + (w.to === null ? 'today' : M.fmtYear(w.to)); };
    try {
      MSU.settings.set('track', null);
      MSU.shell.open('map');
      await frames(3);
      M.test.ready();
      M.test.reset();
      MSU.scope.reset();
      M.highlight(null);
      M.setOption('samples', true);
      JN.set({ rel: 0, minN: 2, minShare: 0 });
      const jo = JN.options();
      // the samples on the map inside a branch (the tree's range) - what "lit" must be
      const litWant = function (kind, id) {
        const nodes = TR.sampleNodes(M.test.samplesSet(), kind), rg = TR.range(kind, id);
        let n = 0;
        if (nodes && rg) M.test.visibleSamples().forEach(function (i) { const u = nodes[i]; if (u >= rg.lo && u < rg.hi) n++; });
        return n;
      };
      const sameStops = function (a, b) { return a.length === b.length && a.every(function (x, j) { return x.b === b[j].b && x.r === b[j].r && x.n === b[j].n; }); };

      // ---- 1. track a haplogroup: R-M269 (Y) and L3 (mt)
      const cases = [['mt', 'L3']];
      if (TR.ready('y')) cases.unshift(['y', 'R-M269']); else info(S, 'the Y-DNA tree is not downloaded on this PC - only mt L3 is tracked');
      for (const c of cases) {
        const name = (c[0] === 'y' ? 'Y ' : 'mt ') + c[1];
        const r = TK.branch(c[0], c[1], { open: false });
        await frames(1);
        const st = TK.state();
        const want = litWant(c[0], c[1]);
        check(S, st.tracking && st.litBranch === c[0] + ':' + c[1] && st.lit === want && st.lit === M.state().lit && want > 0,
          'Track ' + name + ': samples lit = the tree\'s count (' + nf(want) + ' on the map), the bar says "Tracking: ' + (MSU.$('#tk-title') ? MSU.$('#tk-title').textContent.replace(/^Tracking:\s*/, '') : '?') + '"',
          'Track ' + name + ': ' + (r && r.error ? r.error : 'lit ' + st.lit + ' (map ' + M.state().lit + '), the tree says ' + want + ', lit branch ' + st.litBranch));
        if (!r || r.error) continue;
        const jr = JN.compute(c[0], c[1], { rel: 0, minN: jo.minN, minShare: jo.minShare });
        check(S, sameStops(r.journey.stops, jr.stops) && r.journey.links.length === jr.links.length && r.steps.length === jr.steps.length && r.trail.length === jr.steps.length,
          name + ' trail: ' + r.journey.stops.length + ' stops + ' + r.journey.links.length + ' arrows in ' + r.steps.length + ' time steps = the Journey\'s, one trail point per step',
          name + ' trail: ' + r.journey.stops.length + ' stops / ' + r.steps.length + ' steps, Journey ' + jr.stops.length + ' / ' + jr.steps.length + ', trail points ' + r.trail.length);
        const m = TR.model(c[0]);
        const chain = TR.walkUp(m, m.byId.get(c[1])).reverse().map(function (v) { return m.ids[v]; });
        const ids = r.line.map(function (x) { return x.id; });
        const rows = MSU.$$('#map-track .tk-step-row').length;
        const last = r.line[r.line.length - 1];
        const age = c[0] === 'y' ? (last.formed !== null ? 'formed about ' + nf(last.formed) + ' years ago' : 'no YFull age') : (last.first ? 'seen from ' + M.fmtYear(last.first.bp) : 'not seen yet');
        check(S, JSON.stringify(ids) === JSON.stringify(chain) && ids[0] === m.ids[0] && rows === ids.length,
          name + ' line card: ' + ids.length + ' steps = the parent chain ' + ids[0] + ' → ' + ids[ids.length - 1] + ' (' + age + '; first seen ' + (last.first ? M.fmtYear(last.first.bp) + ', ' + last.first.region : '-') + ')',
          name + ' line card: ' + ids.length + ' steps, ' + rows + ' rows, the tree\'s chain has ' + chain.length + ' (' + chain.slice(0, 3).join(' › ') + ' …)');
      }
      // first seen gets older (or stays) going up the line
      const rl = TK.result();
      if (rl && !rl.error) {
        let up = true;
        for (let k = 1; k < rl.line.length; k++) { const a = rl.line[k - 1].first, b = rl.line[k].first; if (b && (!a || a.bp < b.bp)) up = false; }
        check(S, up, 'first seen: every branch is seen at the same time as its sub-branch or earlier (oldest at the root)', 'first seen gets younger going up the line of ' + rl.id);
      }

      // ---- 2. on the Map: drawn + picked, Play / step / Reverse move the time window
      M.test.setView(1, 0, 0);
      M.test.drawNow();
      const d = TK.drawnAt(0);
      const hit = d ? M.test.pickAt(d.x, d.y) : null;
      check(S, M.state().drawn.track > 0 && hit && hit.kind === 'track', 'Map: the trail of mt L3 drawn (' + M.state().drawn.track + ' stops on screen), hover a stop = its tooltip',
        'Map: drawn ' + (M.state().drawn.track || 0) + ', pick ' + (hit ? hit.kind : 'nothing'));
      const B = M.bins(), rr = TK.result();
      TK.play(1);
      const p1 = TK.state(), w1 = M.timeWindow();
      TK.stepBy(1);
      const p2 = TK.state(), w2 = M.timeWindow();
      TK.pause();
      const p3 = TK.state();
      TK.play(-1);
      const p4 = TK.state(), w4 = M.timeWindow();
      TK.pause();
      TK.setStep(-1);
      const w5 = M.timeWindow();
      check(S, p1.playing && p1.step === 0 && winIs(w1, B[rr.steps[0]]) && p2.step === 1 && winIs(w2, B[rr.steps[1]]) && !p3.playing &&
        p4.step === p4.steps - 1 && p4.dir === -1 && winIs(w4, B[rr.steps[rr.steps.length - 1]]) && w5.from === null && w5.to === null,
        'Play / step / Reverse walk the time steps, the Map\'s time window follows (' + wtext(w1) + ', then ' + wtext(w2) + '; Reverse from ' + wtext(w4) + '); All = no window again',
        'play: ' + JSON.stringify([p1.step, p2.step, p3.playing, p4.step, p4.steps]) + ', windows ' + [w1, w2, w4, w5].map(wtext).join(' | '));

      // ---- 3. one person: I10719.AG - its Y / mt lines back to the roots, played back in time
      const sid = 'I10719.AG';
      if (TK.findSample(sid)) {
        const t0 = performance.now();
        const r = TK.sample(sid, { open: false });
        const ms = performance.now() - t0;
        const kinds = Object.keys(r.lines || {});
        const row = r.person ? r.person.i : -1;
        const endsAtRoot = kinds.length > 0 && kinds.every(function (k) { const L = r.lines[k]; return L[0].v === 0 && L[L.length - 1].v === TR.realSamples(k).node[row]; });
        const rev = TK.reverseOrder();
        let older = true;
        for (let j = 1; j < rev.length; j++) if (rev[j].bp < rev[j - 1].bp) older = false;
        const lastOf = {};
        rev.forEach(function (it) { if (it.kind !== 'person') lastOf[it.kind] = it; });
        const rootsLast = kinds.every(function (k) { return lastOf[k] && lastOf[k].v === 0; });
        const personFirst = !(r.person && r.person.placed && r.person.dated) || (rev[0] && rev[0].kind === 'person');
        const what = kinds.map(function (k) { const L = r.lines[k]; return (k === 'y' ? 'Y ' : 'mt ') + L[L.length - 1].id + ' ' + (L.length - 1) + ' steps to ' + L[0].id; }).join(', ');
        check(S, !r.error && endsAtRoot && older && rootsLast && personFirst,
          'track a sample (' + sid + '): ' + what + '; ◀ Back in time order = the person first, older and older, the roots last (' + rev.length + ' steps)',
          'track ' + sid + ': ' + (r.error || 'roots ' + endsAtRoot + ', older each step ' + older + ', roots last ' + rootsLast + ', person first ' + personFirst));
        TK.play(-1);
        const ps = TK.state(), w = M.timeWindow();
        const it = r.timeline[ps.step];
        TK.pause();
        const inW = !!it && (w.from === null || it.bp <= w.from) && (w.to === null || it.bp > w.to);
        M.test.drawNow();
        check(S, ps.step === ps.steps - 1 && ps.dir === -1 && inW && M.state().drawn.track > 0,
          '◀ Back in time starts at the newest step (' + (it ? (it.kind === 'person' ? it.id + ' itself' : it.id) + ', ' + M.fmtYear(it.bp) : '?') + ') with the time window on its date (' + wtext(w) + '), drawn on the map',
          'back in time: step ' + ps.step + ' of ' + ps.steps + ', window ' + wtext(w) + ', drawn ' + M.state().drawn.track);
        timed(S, 'track one person: both lines + first seen of every branch + the line card (' + rev.length + ' steps)', ms, BUDGET.trackMs);
      } else info(S, 'sample ' + sid + ' is not in this AADR file - no person checks');

      // ---- 4. my line, with a made-up kit (only the branch names are used)
      const kitText = kitFile('kit1_23andme_male.txt'), markerText = kitFile('test_y_markers.tsv');
      if (MSU.mydna && kitText && markerText) {
        const X = MSU.mydna;
        const kit = X.parseText(kitText, 'kit1_23andme_male.txt');
        const res = await X.analyze(kit, { yMarkers: X.test.markerRows(markerText) });
        X.test.useSpace(SP);
        X.test.restore({ kit: kit, result: res, saved: null, space: SP, ack: true });
        const kinds = ['mt', 'y'].filter(function (k) { return res[k] && res[k].ok && TR.ready(k); });
        let good = kinds.length > 0;
        const out = [];
        kinds.forEach(function (k) {
          const r = TK.mine(k, { open: false });
          const L = r.lines && r.lines[k];
          const okL = !r.error && !!L && L[0].v === 0 && L[L.length - 1].id === res[k].id && r.timeline.every(function (it) { return it.kind === k; });
          if (!okL) good = false;
          out.push((k === 'y' ? 'Y ' : 'mt ') + res[k].id + ' (' + (L ? L.length - 1 : 0) + ' steps)' + (okL ? '' : ' WRONG: ' + (r.error || (L ? L[L.length - 1].id : 'no line'))));
        });
        check(S, good, 'Track my line with a made-up kit (kit1): ' + out.join(', ') + ' back to the root - only the branch names are used', 'Track my line: ' + (out.join(', ') || 'no result from the kit'));
      } else info(S, 'the made-up kits are not in this build - no "Track my line" check');

      // ---- 5. a saved view brings the tracking back; a Notebook link type 'track'
      MSU.notebook.useSpace(SP);
      TK.branch('mt', 'L3', { open: false });
      const A = MSU.views.capture('', 'map');
      const saved = await MSU.views.save('', 'map');
      TK.stopTracking();
      const off = TK.state().tracking;
      await MSU.views.apply(saved);
      await frames(2);
      const back = TK.state();
      const diffs = MSU.views.differences(A, MSU.views.capture('', 'map'));
      check(S, !off && back.tracking && back.what === 'branch' && back.tree === 'mt' && back.id === 'L3' && !diffs.length,
        'tracking in a saved view: round trip ("' + saved.name + '": stopped, the view tracks mt L3 again, nothing else differs)',
        'saved view: tracking ' + back.tracking + ' ' + back.tree + ':' + back.id + ', differs: ' + diffs.join(', '));
      const NB = MSU.notebook;
      const l = NB.cleanLink(TK.linkFor());
      const note = await NB.notes.save({ title: 'Tracking test', text: '', links: [l] });
      const note2 = await NB.notes.get(note.id);
      TK.stopTracking();
      const rs = await NB.resolve(note2.links[0]);
      const opened = await NB.open(note2.links[0]);
      const st6 = TK.state();
      check(S, l.type === 'track' && note2.links[0].what === 'branch' && rs.ok && opened && st6.tracking && st6.id === 'L3',
        'Notebook link type track: saved in a note + read back, resolves ("' + rs.label + '"), opening it tracks mt L3 again',
        'track link: ' + JSON.stringify(note2.links[0]) + ', resolves ' + rs.ok + ' (' + rs.detail + '), opened ' + opened);

      // ---- 6. "What is a haplogroup?" + ✕ Stop tracking
      const tx = TK.haplogroupCard().textContent;
      const hb = MSU.$('#tk-help');
      if (hb) hb.click();
      const inBar = !!MSU.$('#map-track .tk-what');
      const hb2 = MSU.$('#tk-help');
      if (hb2) hb2.click();
      check(S, /father/.test(tx) && /mother/.test(tx) && /TMRCA/.test(tx) && /First seen/.test(tx) && inBar,
        '"What is a haplogroup?" card: Y = father\'s line, mt = mother\'s line, what the ages + "first seen" mean (Help + the ? on the Tracking bar)',
        'haplogroup card: text ' + tx.length + ' letters, shown on the bar ' + inBar);
      const sb = MSU.$('#tk-stop');
      if (sb) sb.click();
      const s7 = TK.state();
      check(S, !s7.on && !s7.tracking && !s7.open && M.state().litBranch === '' && M.timeWindow().from === null,
        '✕ Stop tracking: the bar closes, the samples and the time window go back to normal', '✕: on ' + s7.on + ', bar open ' + s7.open + ', lit ' + M.state().litBranch);
    } finally {
      try { TK.stopTracking(); } catch (e) { /* reported above */ }
      try { await MSU.notebook.idle(); MSU.notebook.useSpace('main'); await MSU.store.space(SP).destroy(); } catch (e) { /* reported above */ }
      if (dnaSnap) MSU.mydna.test.restore(dnaSnap);
      MSU.settings.set('journey', keep.journey);
      MSU.settings.set('map', keep.map);
      MSU.scope.set(keep.scope);
      M.test.reset();
      MSU.settings.set('track', keep.track === undefined ? null : keep.track);
      TK.restore();
      if (keep.lit) M.highlight(keep.lit.tree, keep.lit.id); else M.highlight(null);
      if (keep.page) MSU.shell.open(keep.page);
    }
  }

  async function testV13() {
    const A = MSU.a11y;
    // ---------- Website
    let S = 'Website';
    if (MSU.host.isDesktop) info(S, 'desktop app: the website checks run on the site itself (index.html?selftest=1)');
    else {
      const http = /^https?:$/.test(location.protocol);
      if (http) {
        let site = null;
        try { const r = await fetch('site.json', { cache: 'no-cache' }); if (r.ok) site = await r.json(); } catch (e) { site = null; }
        if (site && site.format === 'meestory-site') {
          check(S, site.tag === MSU.version.VERSION_TAG, 'the built site ' + site.tag + ' (' + nf(site.files) + ' files, ' + (site.bytes / 1048576).toFixed(1) + ' MB, from build-EXE.bat web)',
            'site.json says ' + site.tag + ' but the app is ' + MSU.version.VERSION_TAG + ' - an old copy is still on the site');
        } else info(S, 'not the built site (no site.json) - fine for a test from the source folder');
        let ready = null;
        if ('serviceWorker' in navigator && MSU.host.offline.on) {
          ready = await Promise.race([navigator.serviceWorker.ready.then(function (r) { return r; }), MSU.sleep(8000).then(function () { return null; })]);
        }
        check(S, !!(ready && ready.active), 'offline copy ready (service worker active - the site works without internet after this visit)',
          'offline copy did not start: ' + MSU.host.offline.why + (MSU.host.offline.on ? ' (not active after 8 s)' : ''));
      } else info(S, 'opened from a file: no offline copy needed (it is already on this PC)');
      // every request went to this site only (no CDN, no map tiles); count what came after start-up
      const res = performance.getEntriesByType ? performance.getEntriesByType('resource') : [];
      const other = res.filter(function (e) {
        if (/^(data|blob):/.test(e.name)) return false;
        try { return new URL(e.name, location.href).origin !== location.origin; } catch (x) { return true; }
      });
      check(S, !other.length, 'no requests to other sites (' + nf(res.length) + ' files, all from this site)',
        'requests to other sites: ' + other.slice(0, 5).map(function (e) { return e.name; }).join(', '));
      const after = res.filter(function (e) { return e.startTime > (MSU.timing.readyAt || 0); });
      const afterOther = after.filter(function (e) { return other.indexOf(e) >= 0; });
      check(S, !afterOther.length, 'no network requests to other sites after load (' + after.length + ' from this site after start-up: ' +
        (after.slice(0, 4).map(function (e) { return e.name.split('/').pop(); }).join(', ') || 'none') + ')', afterOther.length + ' requests to other sites after load');
      const okPages = MSU.shell.PAGES.filter(function (p) { MSU.shell.open(p.id); const sec = MSU.$('.page[data-page="' + p.id + '"]'); return sec && sec.classList.contains('active'); }).length;
      check(S, okPages === MSU.shell.PAGES.length, 'all ' + okPages + ' pages open from the static site', okPages + ' of ' + MSU.shell.PAGES.length + ' pages open');
      MSU.shell.open('map');
    }

    // ---------- Tour
    S = 'Tour';
    const T = MSU.tour;
    if (check(S, !!T && T.STEPS.length === 5, 'tour module loaded (5 steps)', 'tour.js not loaded or not 5 steps')) {
      const doneBefore = MSU.settings.get('tourDone'), pageBefore = MSU.shell.current;
      const p1 = T.start();
      await frames(3);
      const card = MSU.$('#tour .tour-card');
      check(S, card && card.offsetParent !== null && card.getAttribute('role') === 'dialog' && document.activeElement === MSU.$('#tour-next'),
        'tour opens as a dialog, the Next button has the keyboard focus', 'tour card missing / focus elsewhere (' + (document.activeElement && document.activeElement.id) + ')');
      const bad = [];
      for (let i = 0; i < 5; i++) {
        await frames(2);
        const st = T.STEPS[i];
        const target = MSU.$(st.target), hole = MSU.$('#tour .tour-hole');
        let ok2 = T.step() === i && !!target && MSU.shell.current === st.page && MSU.$('#tour-title').textContent === st.title;
        if (ok2 && hole.style.display !== 'none') {
          // (the hole glides from step to step, so its place is read from where it is going, not where it is now)
          const r = target.getBoundingClientRect();
          const hl = parseFloat(hole.style.left), ht = parseFloat(hole.style.top), hw = parseFloat(hole.style.width), hh = parseFloat(hole.style.height);
          ok2 = hl <= r.left + 1 && ht <= r.top + 1 && hl + hw >= r.right - 1 && ht + hh >= r.bottom - 1;
        } else if (ok2) ok2 = false;
        if (!ok2) bad.push('step ' + (i + 1) + ' (' + st.target + ')');
        if (i === 0) key(document.activeElement, 'ArrowRight'); else T.next();
      }
      const fin = await Promise.race([p1, MSU.sleep(2000).then(function () { return 'timeout'; })]);
      check(S, !bad.length && fin === true && !MSU.$('#tour') && MSU.settings.get('tourDone') === true,
        '5 steps, each lights up its part of the window on the right page; → and Next go on, Done closes it and it is not shown again',
        'tour steps: ' + (bad.join(', ') || 'ok') + '; end = ' + fin + ', still open = ' + !!MSU.$('#tour'));
      const p2 = T.start();
      await frames(2);
      key(document.activeElement, 'ArrowRight'); await frames(1);
      key(document.activeElement, 'ArrowLeft'); await frames(1);
      const backOk = T.step() === 0;
      key(document.activeElement, 'Escape');
      const esc = await Promise.race([p2, MSU.sleep(2000).then(function () { return 'timeout'; })]);
      check(S, backOk && esc === false && !MSU.$('#tour'), '← goes back, Escape closes the tour', 'back = ' + backOk + ', Escape = ' + esc);
      MSU.settings.set('tourDone', doneBefore);
      MSU.shell.open(pageBefore || 'map');
    }

    // ---------- Help
    S = 'Help';
    const HP = MSU.help;
    if (check(S, !!HP && !!MSU.$('.page[data-page="help"]'), 'Help page loaded (help.js)', 'help.js not loaded')) {
      const helpBefore = MSU.settings.get('help');
      MSU.shell.open('help');
      HP.tab('help');
      await frames(1);
      const names = MSU.$$('.help-page h3').map(function (h) { return h.textContent; });
      const want = MSU.shell.PAGES.filter(function (p) { return p.id !== 'help'; }).map(function (p) { return p.label; });
      const missingP = want.filter(function (n) { return names.indexOf(n) < 0; });
      check(S, MSU.$$('#help-body .help-sec').length >= 5 && !missingP.length && !!MSU.$('#help-tour'),
        'Help tab: start here, every page (' + names.length + '), how-to, files, troubleshooting + the tour button', 'Help tab is missing: ' + (missingP.join(', ') || 'sections'));
      const find = MSU.$('#help-find');
      find.value = 'chance'; find.dispatchEvent(new Event('input'));
      const shown = MSU.$$('#help-body .help-sec').filter(function (s) { return !s.hidden; }).length, all = MSU.$$('#help-body .help-sec').length;
      find.value = ''; find.dispatchEvent(new Event('input'));
      check(S, shown > 0 && shown < all, 'Find in help: "chance" keeps ' + shown + ' of ' + all + ' sections', 'Find in help: ' + shown + ' of ' + all + ' sections shown');
      HP.tab('keys');
      const keysText = MSU.$('#help-body').textContent;
      check(S, keysText.indexOf('Alt+1') >= 0 && keysText.indexOf('F1') >= 0 && MSU.$$('#help-body kbd').length >= 15,
        'Keys tab: ' + MSU.$$('#help-body kbd').length + ' keys in ' + MSU.$$('#help-body .help-sec').length + ' groups', 'Keys tab is incomplete');
      HP.tab('about');
      const ver = MSU.$('#about-version'), dsRows = MSU.$$('#about-datasets tbody tr').length, credits = window.MSU_CREDITS || [];
      const crRows = MSU.$$('#about-credits tbody tr').length;
      const noFile = credits.filter(function (c) { return !c.file; }).map(function (c) { return c.what; });
      check(S, ver && ver.textContent.indexOf(MSU.version.VERSION_TAG) >= 0 && dsRows === MSU.sources.DATASETS.length && crRows === credits.length && credits.length >= 10 && !noFile.length,
        'About: ' + MSU.fullName + ', ' + dsRows + ' datasets with licence + citation, ' + crRows + ' libraries and fonts each with its licence file',
        'About: version ' + (ver && ver.textContent) + ', datasets ' + dsRows + ', credits ' + crRows + (noFile.length ? ', no licence file: ' + noFile.join(', ') : ''));
      const noCite = MSU.sources.DATASETS.filter(function (d) { return !d.citation || !d.licence; }).map(function (d) { return d.name; });
      check(S, !noCite.length, 'every dataset has a licence and a citation', 'no licence / citation: ' + noCite.join(', '));
      MSU.settings.set('help', helpBefore);
      HP.render();
      MSU.shell.open('map');
    }

    // ---------- Keyboard + labels (A11y)
    S = 'A11y';
    if (!check(S, !!A, 'accessibility module loaded (a11y.js)', 'a11y.js not loaded')) return;
    // keys between pages
    key(document, '3', { code: 'Digit3', altKey: true });
    const alt3 = MSU.shell.current;
    key(document, 'F1');
    const f1 = MSU.shell.current;
    key(document, '1', { code: 'Digit1', altKey: true });
    check(S, alt3 === 'words' && f1 === 'help' && MSU.shell.current === 'map', 'Alt+3 = Words, F1 = Help, Alt+1 = Map', 'page keys: Alt+3 -> ' + alt3 + ', F1 -> ' + f1 + ', Alt+1 -> ' + MSU.shell.current);
    const skip = MSU.$('#skip-link');
    if (skip) skip.click();
    check(S, skip && document.body.firstElementChild === skip && document.activeElement === MSU.$('.page.active'), '"Skip to the page" is the first Tab stop and jumps to the page',
      'skip link ' + (skip ? 'did not move the focus' : 'missing'));
    // every page: whatever can be clicked can be reached with Tab; buttons and boxes have a name
    let worst = 0, worstPage = '', fixedKeys = 0, fixedNames = 0, buttons = 0, inputs = 0;
    const problems = [];
    for (const p of MSU.shell.PAGES) {
      MSU.shell.open(p.id);
      await frames(2);
      const sec = MSU.$('.page[data-page="' + p.id + '"]');
      const t0 = performance.now();
      const f = A.fix(sec);
      const a = A.audit(sec);
      const ms = performance.now() - t0;
      if (ms > worst) { worst = ms; worstPage = p.label; }
      fixedKeys += f.keys; fixedNames += f.names; buttons += a.buttons; inputs += a.inputs;
      a.unreachable.forEach(function (x) { problems.push(p.label + ': ' + x + ' (no keyboard)'); });
      a.noName.forEach(function (x) { problems.push(p.label + ': ' + x + ' (no name)'); });
    }
    ['#topbar', '#leftbar', '#statusbar'].forEach(function (s) {
      const n = MSU.$(s); if (!n) return;
      A.fix(n);
      const a = A.audit(n);
      buttons += a.buttons; inputs += a.inputs;
      a.unreachable.forEach(function (x) { problems.push(s + ': ' + x + ' (no keyboard)'); });
      a.noName.forEach(function (x) { problems.push(s + ': ' + x + ' (no name)'); });
    });
    MSU.shell.open('map');
    check(S, !problems.length, 'keyboard on every page: ' + nf(buttons) + ' buttons + ' + nf(inputs) + ' boxes reachable with Tab and named (' + fixedKeys + ' click areas given a Tab stop, ' + fixedNames + ' boxes a name)',
      problems.length + ' keyboard / name problems: ' + problems.slice(0, 10).join('; ') + (problems.length > 10 ? ' …' : ''));
    timed(S, 'keyboard check of the slowest page (' + worstPage + ', fix + check)', worst, BUDGET.a11yPageMs);
    // a click area made reachable answers Enter like a click
    const probe = MSU.el('div', { style: 'cursor:pointer;position:absolute;left:-9999px', onclick: function () { probe.dataset.clicked = '1'; } }, 'probe');
    MSU.$('.page.active').appendChild(probe);
    A.fix(probe.parentNode);
    key(probe, 'Enter');
    check(S, probe.getAttribute('tabindex') === '0' && probe.getAttribute('role') === 'button' && probe.dataset.clicked === '1', 'a click area gets a Tab stop and Enter clicks it', 'Enter on a click area did nothing');
    probe.remove();
    // focus ring: its own colour, clear on both themes
    const themeBefore = MSU.settings.get('theme');
    const ring = [];
    ['dark', 'light'].forEach(function (th) {
      MSU.settings.set('theme', th);
      const cs = getComputedStyle(document.documentElement);
      const fc = hexOf(cs.getPropertyValue('--focus')), bg = hexOf(cs.getPropertyValue('--bg')), panel = hexOf(cs.getPropertyValue('--panel'));
      ring.push({ th: th, c: fc && bg ? Math.min(contrast(fc, bg), contrast(fc, panel || bg)) : 0 });
    });
    MSU.settings.set('theme', themeBefore);
    let rule = null;
    try {
      for (const sh of Array.from(document.styleSheets)) {
        for (const r of Array.from(sh.cssRules || [])) if (r.selectorText === ':focus-visible' && /--focus/.test(r.cssText)) rule = r;
      }
    } catch (e) { rule = 'unreadable'; }
    check(S, ring.every(function (x) { return x.c >= 3; }) && !!rule, 'focus ring: its own colour on every palette, contrast ' + ring.map(function (x) { return x.th + ' ' + x.c.toFixed(1) + ':1'; }).join(', ') + ' (3:1 or more)' + (rule === 'unreadable' ? ' (style rule not readable here)' : ''),
      'focus ring: ' + ring.map(function (x) { return x.th + ' ' + x.c.toFixed(1) + ':1'; }).join(', ') + (rule ? '' : ', no :focus-visible rule with --focus'));

    // colour blindness: Clear Sight keeps every pair of its colours apart; every chart drawn with it uses only colours that stay apart
    const cs0 = MSU.palettes.get('clear-sight');
    const sc = A.cvdScore(cs0.colors);
    check(S, sc.ok, 'Clear Sight palette: every pair of its 10 colours told apart for normal, protan, deutan and tritan sight (smallest difference ' + sc.min.toFixed(1) + ', want 10+)',
      'Clear Sight: ' + sc.a + ' and ' + sc.b + ' look alike for ' + sc.type + ' sight (difference ' + sc.min.toFixed(1) + ', want 10+)');
    const others = MSU.palettes.list.filter(function (p) { return p.id !== 'clear-sight'; }).map(function (p) { return p.name + ' ' + A.cvdScore(p.colors).min.toFixed(0); });
    info(S, 'other palettes (smallest colour difference, 10+ = colour-blind safe): ' + others.join(', '));
    const C = MSU.charts, CT = C && C.test;
    if (CT) {
      const palBefore = MSU.palettes.current().id, stBefore = CT.state();
      const scopeBefore = MSU.scope.get();
      MSU.palettes.set('clear-sight');
      MSU.scope.reset();
      MSU.shell.open('charts');
      await frames(2);
      const base = cs0.colors.map(function (c) { return c.toUpperCase(); });
      const badCvd = [], badLabel = [], oneScale = [];
      let n = 0, minDe = Infinity;
      for (const d of C.list()) {
        try { await CT.choose(d.id); await CT.idle(); } catch (e) { badLabel.push(d.name + ': ' + (e && e.message || e)); continue; }
        const drawn = CT.drawn();
        const svg = drawn && drawn.svg;
        if (!svg) { badLabel.push(d.name + ': no picture'); continue; }
        n++;
        const title = svg.querySelector(':scope > title'), desc = svg.querySelector(':scope > desc');
        if (!title || !title.textContent.trim() || !desc || desc.textContent.trim().length < 15 || svg.getAttribute('role') !== 'img' || svg.getAttribute('tabindex') !== '0') {
          badLabel.push(d.name);
        }
        const used = new Set();
        svg.querySelectorAll('[fill],[stroke],[stop-color],[style]').forEach(function (node) {
          ['fill', 'stroke', 'stop-color'].forEach(function (a) { const h = hexOf(node.getAttribute(a) || (node.style && node.style[a === 'stop-color' ? 'stopColor' : a])); if (h && base.indexOf(h) >= 0) used.add(h); });
        });
        if (used.size < 2) { oneScale.push(d.name); continue; }
        const r = A.cvdScore(Array.from(used));
        minDe = Math.min(minDe, r.min);
        if (!r.ok) badCvd.push(d.name + ' (' + r.a + ' / ' + r.b + ', ' + r.type + ')');
      }
      check(S, !badLabel.length && n === C.list().length, 'every chart (' + n + ') has a title + summary for screen readers and a Tab stop', 'charts without a full label: ' + badLabel.join(', '));
      check(S, !badCvd.length, 'colour-blind check on every chart with Clear Sight: ' + (n - oneScale.length) + ' charts, their colours stay apart for protan, deutan and tritan sight (smallest ' + (isFinite(minDe) ? minDe.toFixed(1) : '-') + ')',
        'colours that look alike: ' + badCvd.join('; '));
      if (oneScale.length) info(S, oneScale.length + ' charts use one colour or a light-to-dark scale (nothing to tell apart): ' + oneScale.join(', '));
      // keyboard on the chart: Enter = Table view, Escape = back
      try {
        await CT.choose('bar'); await CT.idle();
        CT.view('chart');
        const svg = CT.drawn().svg;
        svg.focus();
        key(svg, 'Enter');
        const toTable = CT.state().view === 'table' && MSU.$('#ch-tablebox') && !MSU.$('#ch-tablebox').hidden;
        key(MSU.$('#ch-tablebox'), 'Escape');
        const back = CT.state().view === 'chart';
        check(S, toTable && back, 'chart keys: Enter = the Table view (every number), Escape = back to the chart', 'chart keys: Enter -> table ' + toTable + ', Escape -> chart ' + back);
      } catch (e) { fail(S, 'chart keys: ' + (e && e.message || e)); }
      CT.restore(stBefore);
      MSU.scope.set(scopeBefore);
      MSU.palettes.set(palBefore);
      await CT.refresh();
      MSU.shell.open('map');
    }
    const pc = MSU.$('.pal-card[data-pal="clear-sight"] .pal-cvd');
    check(S, pc && /safe/.test(pc.textContent), 'Settings marks Clear Sight as colour-blind safe', 'Settings has no colour-blind mark on Clear Sight');

    // ---------- Speed
    S = 'Speed';
    info(S, 'datasets read at the same time in ' + Math.round(MSU.data.readMs || 0) + ' ms, then parsed (load all ' + Math.round(MSU.data.loadMs || 0) + ' ms); loaded when needed: ' +
      MSU.sources.DATASETS.filter(function (d) { return d.lazy; }).map(function (d) { return d.name; }).join(', '));
  }

  async function testStorage() {
    const S = 'Storage';
    const sp = MSU.store.space('selftest');
    const sp2 = MSU.store.space('selftest_import');
    try {
      await sp.destroy(); await sp2.destroy();
      const rec = await sp.put('notes', { text: 'Selftest note: Yoruba ìtàn / Hebrew סיפור / Japanese 物語', n: 42 });
      sp.doc = null; // force a read back from the file / IndexedDB
      const back = await sp.get('notes', rec.id);
      check(S, back && back.text === rec.text && back.n === 42, 'write + read back a test entry (' + (MSU.host.isDesktop ? 'research folder' : 'IndexedDB') + ')',
        'read back gave ' + JSON.stringify(back));
      await sp.put('claims', { a: 'yoruba', b: 'japanese', label: 'unknown' });
      const text = await sp.exportText();
      const res = await sp2.importText(text);
      const n1 = await sp.counts(), n2 = await sp2.counts();
      const same = JSON.stringify(await sp.list('notes')) === JSON.stringify(await sp2.list('notes')) && n1.claims === n2.claims;
      check(S, res.added === 2 && same, 'export -> import round trip (' + res.added + ' items, ' + Math.round(text.length / 1024 * 10) / 10 + ' KB)',
        'round trip lost data (' + JSON.stringify(res) + ')');
      const again = await sp2.importText(text);
      check(S, again.replaced === 2 && again.added === 0, 'import again replaces instead of doubling', 'second import: ' + JSON.stringify(again));
      const removed = await sp.remove('notes', rec.id);
      check(S, removed && !(await sp.get('notes', rec.id)), 'delete a test entry', 'delete did not work');
      let refused = false;
      try { await sp.importText('{"format":"something-else"}'); } catch (e) { refused = true; }
      check(S, refused, 'a wrong file is refused on import', 'a wrong file was imported');
    } finally {
      try { await sp.destroy(); await sp2.destroy(); } catch (e) { fail(S, 'could not delete the test files: ' + (e && e.message || e)); }
    }
    const left = (await MSU.host.listFiles('research')).filter(function (f) { return /^selftest/.test(f); });
    check(S, !left.length, 'test files cleaned up', 'test files left behind: ' + left.join(', '));
  }

  async function testSplash() {
    const S = 'Splash';
    const r = MSU.state.splash;
    if (!check(S, !!r, 'splash ran', 'splash did not run')) return;
    if (r.error) fail(S, 'splash error: ' + r.error.split('\n')[0]);
    const names = ['bloom', 'helix', 'unzip', 'map', 'title'];
    const missing = names.filter(function (n, i) { return !(r.scenes[i] > 0); });
    check(S, !missing.length, 'all 5 scenes drawn (frames: ' + names.map(function (n, i) { return n + ' ' + r.scenes[i]; }).join(', ') + ')',
      'scenes not drawn: ' + missing.join(', ') + ' (frames: ' + r.scenes.join(' / ') + ')');
    check(S, r.ended && r.durationMs <= BUDGET.splashEndMs, 'ends by 8.5 s (' + (r.durationMs / 1000).toFixed(2) + ' s)',
      'did not end by 8.5 s (' + (r.durationMs / 1000).toFixed(2) + ' s, ended=' + r.ended + ', skipped=' + r.skipped + ')');
    // reduced motion: the 2-second still picture
    const c = document.createElement('canvas');
    const st = MSU.splash.renderStill(c, 640, 400);
    let lit = 0;
    try {
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      for (let i = 3; i < data.length; i += 4 * 97) if (data[i] > 0) lit++;
    } catch (e) { lit = -1; }
    const wantWords = MSU.langs ? MSU.langs.builtIn().length * 3 : 21; // v21: 3 words per built-in language (v22: 7 x 3)
    check(S, lit > 50 && st.hasMap && st.words === wantWords, 'reduced-motion still picture draws (map, ' + st.parts + ' people + words, ' + Math.round(st.ms) + ' ms)',
      'reduced-motion still picture is empty or incomplete (lit=' + lit + ', map=' + st.hasMap + ', words=' + st.words + ')');
    check(S, MSU.splash.STILL_MS === 2000, 'reduced-motion still shows for 2.0 s', 'still shows for ' + MSU.splash.STILL_MS + ' ms');
    info(S, 'Windows reduce motion is ' + (MSU.splash.prefersReducedMotion() ? 'ON' : 'off') + ' on this PC; splash setting is ' + (MSU.settings.get('splash') ? 'on' : 'off'));
  }

  async function bench() {
    const S = 'Bench';
    timed(S, 'start to first window', MSU.timing.shellReadyMs, BUDGET.firstWindowMs);
    // load all data again (fresh: read + parse every dataset)
    const t0 = performance.now();
    await MSU.data.loadAll();
    const ms = performance.now() - t0;
    const ready = MSU.sources.DATASETS.filter(function (d) { return MSU.data.ready(d.id); }).length;
    timed(S, 'load all data (' + ready + ' datasets)', ms, BUDGET.dataLoadMs);
    info(S, 'data at start-up: ' + Math.round(MSU.timing.dataMs || 0) + ' ms', true);
    const r = MSU.state.splash;
    if (r && r.frames > 1) {
      const msg = 'splash frame rate: ' + r.fps.toFixed(1) + ' fps (budget ' + BUDGET.splashFps + ' fps)';
      add(r.fps >= BUDGET.splashFps ? 'OK' : 'SLOW', S, msg, true);
      info(S, 'splash: ' + r.frames + ' frames, average ' + r.avgFrameMs.toFixed(1) + ' ms, worst ' + Math.round(r.worstFrameMs) + ' ms', true);
    } else fail(S, 'no splash frames to measure');
    await benchMap(S);
    await benchTrees(S);
    await benchWords(S);
    await benchV06(S);
    await benchV07(S);
    await benchV08(S);
    await benchV09(S);
    await benchV10(S);
    await benchV11(S);
    info(S, 'screen ' + screen.width + 'x' + screen.height + ' @' + (window.devicePixelRatio || 1) + ', window ' + window.innerWidth + 'x' + window.innerHeight, true);
  }

  // map: draw all samples (a frame over 33 ms = SLOW), then pan for 2 s
  async function benchMap(S) {
    const M = MSU.map;
    if (!M) return;
    MSU.shell.open('map');
    await frames(3);
    if (!M.test.ready()) { fail(S, 'map: not laid out - no map benchmark'); return; }
    const mapBefore = MSU.settings.get('map');
    const scopeBefore = MSU.scope.get();
    try {
      MSU.scope.reset();
      M.setOption('samples', true); M.setOption('languages', true); M.setOption('pies', false); M.highlight(null);
      M.test.setView(1, 0, 0);
      let st = M.state();
      const real = st.samplesSource === 'aadr';
      if (!real) M.test.useTestSamples(25000);
      M.test.drawNow(); // warm up
      const times = [];
      for (let i = 0; i < 5; i++) { await MSU.nextFrame(); times.push(M.test.drawNow()); }
      st = M.state();
      const worst = Math.max.apply(null, times);
      add(worst <= BUDGET.mapFrameMs ? 'OK' : 'SLOW', S, 'map: draw all samples (' + st.drawn.samples.toLocaleString('en-US') + (real ? ' AADR' : ' made-up') + ' samples + ' +
        st.drawn.langs.toLocaleString('en-US') + ' languages): worst of 5 frames ' + Math.round(worst) + ' ms (budget ' + BUDGET.mapFrameMs + ' ms)', true);
      if (!real) info(S, 'map: AADR not downloaded on this PC, so the benchmark used 25,000 made-up samples', true);
      info(S, 'map: preparing the data ' + Math.round(st.prepMs) + ' ms (once, after the splash)', true);
      // pan 2 s at zoom 2.5
      const w = st.w, h = st.h;
      const gaps = [];
      let worstDraw = 0;
      await new Promise(function (resolve) {
        let start = 0, last = 0;
        const stepFn = function (now) {
          if (!start) { start = now; last = now; }
          else { gaps.push(now - last); last = now; }
          const t = Math.min(1, (now - start) / 2000);
          M.test.setView(2.5, -1.5 * w * t, -0.6 * h);
          worstDraw = Math.max(worstDraw, M.test.drawNow());
          if (t >= 1) resolve(); else requestAnimationFrame(stepFn);
        };
        requestAnimationFrame(stepFn);
      });
      const avg = gaps.length ? gaps.reduce(function (a, b) { return a + b; }, 0) / gaps.length : 999;
      add(avg <= BUDGET.mapPanFrameMs ? 'OK' : 'SLOW', S, 'map: pan 2 s: ' + gaps.length + ' frames, average ' + avg.toFixed(1) + ' ms (' + (1000 / avg).toFixed(1) + ' fps, budget ' + BUDGET.mapPanFrameMs + ' ms)', true);
      info(S, 'map: pan worst frame ' + Math.round(Math.max.apply(null, gaps.concat([0]))) + ' ms, worst draw ' + Math.round(worstDraw) + ' ms', true);
    } finally {
      M.test.useTestSamples(0);
      MSU.settings.set('map', mapBefore);
      MSU.scope.set(scopeBefore);
      M.test.reset();
    }
  }

  // ---------------- v21: Tagalog built in (the 6th built-in language) ----------------
  async function testTagalogBuiltIn(S, LG, WD, cat) {
    const tg = LG.get('tagalog');
    const inCat = cat.languages.some(function (c) { return c.id === 'tagalog'; });
    const m = WD.model();
    const tw = m ? m.words.filter(function (w) { return w.lang === 'tagalog'; }) : [];
    const abvd = tw.filter(function (w) { return /^abvd/.test(w.source); }).length, asjp = tw.filter(function (w) { return /^asjp/.test(w.source); }).length;
    check(S, !!tg && LG.isBuiltIn('tagalog') && !LG.isInstalled('tagalog') && !inCat && abvd >= 150 && asjp >= 20 && MSU.scope.defaults().languages.indexOf('tagalog') >= 0,
      'Tagalog is built in (the 6th of ' + LG.builtIn().length + ' built-in languages): ' + nf(tw.length) + ' words in words.json (ABVD ' + abvd + ' + ASJP ' + asjp + '), not in the download list, in a new scope',
      'Tagalog: description ' + !!tg + ', built in ' + LG.isBuiltIn('tagalog') + ', a pack ' + LG.isInstalled('tagalog') + ', in the download list ' + inCat + ', words ABVD ' + abvd + ' / ASJP ' + asjp +
        (abvd ? '' : ' - words.json is older than v21: run build-EXE.bat (SOURCES_VERSION 4 fetches the word lists again)'));
    const TYPED = [['tubig', 'tubig'], ['ngipin', 'ŋipin'], ["bata'", 'bataʔ'], ['batà', 'batà'], ['bahay', 'bahaj'], ['aqaw', 'aʔaw']];
    const bad = TYPED.filter(function (x) { return WD.soundsOf('tagalog', x[0]) !== x[1]; }).map(function (x) { return x[0] + ' -> ' + WD.soundsOf('tagalog', x[0]) + ' (want ' + x[1] + ')'; });
    const cl = WD.classify('tagalog', 'ngipin');
    check(S, !bad.length && cl.classes === 'NVPVN', 'Tagalog typing rules (built in): ng = ŋ, q and \' = ʔ, y = j; ngipin = NVPVN', 'Tagalog typing: ' + bad.join('; ') + ' - ngipin ' + cl.classes);
    // a PC that had the v18 Tagalog pack: the pack is taken over quietly (file + record go; Tagalog stays, built in)
    const n0 = MSU.sources.LANGUAGES.length;
    let taken = [], gone = 'x', rec = 'x';
    try {
      await MSU.host.writeText('languages/tagalog.json', '{"selftest":"a pretend old Tagalog pack"}');
      LG.test.putRecord('tagalog', { name: 'Tagalog', sha256: '', bytes: 1, words: 1, concepts: 1, how: 'test', from: 'self test', version: '', installed: '2026-12-08' });
      taken = await LG.takeOverBuiltIns();
      gone = await MSU.host.readText('languages/tagalog.json');
      rec = LG.record('tagalog');
    } catch (e) { taken = ['error: ' + (e && e.message || e)]; }
    check(S, taken.join() === 'tagalog' && (gone === null || gone === undefined) && !rec && LG.isBuiltIn('tagalog') && !LG.isInstalled('tagalog') && MSU.sources.LANGUAGES.length === n0 && !LG.errors().tagalog,
      'an old Tagalog pack on this PC is taken over quietly: its file and record are gone, no error, Tagalog stays (built in, once)',
      'take-over: ' + taken.join(', ') + ', file left ' + (gone !== null && gone !== undefined) + ', record left ' + !!rec + ', languages ' + MSU.sources.LANGUAGES.length + ' (want ' + n0 + ')');
    // and it joins a saved scope from v20 once (that scope had only the five Phase 1 languages)
    const scopeBefore = MSU.scope.get(), langsBefore = MSU.settings.get('languages');
    try {
      const o = Object.assign({}, langsBefore || {});
      delete o.builtInSeen;
      MSU.settings.set('languages', o);
      MSU.scope.set({ languages: ['japanese', 'hebrew'] });
      const fresh = LG.joinNewBuiltIns();
      const sc1 = MSU.scope.get().languages.slice();
      const seen = (MSU.settings.get('languages') || {}).builtInSeen || [];
      MSU.scope.set({ languages: ['japanese'] });
      const again = LG.joinNewBuiltIns();
      const sc2 = MSU.scope.get().languages.slice();
      // v22: a scope from before v21 gets every language built in since then: Tagalog and Classical Nahuatl
      const later = LG.builtIn().map(function (d) { return d.id; }).filter(function (id) { return ['japanese', 'hebrew', 'yoruba', 'igbo', 'hausa'].indexOf(id) < 0; });
      check(S, fresh.join() === later.join() && later[0] === 'tagalog' && sc1.join() === ['japanese', 'hebrew'].concat(later).join() && seen.indexOf('tagalog') >= 0 && !again.length && sc2.join() === 'japanese',
        'a scope saved before v21 gets Tagalog (and the later built-in ones) once (japanese,hebrew -> ' + sc1.join(',') + '); taking it out again is kept',
        'scope join: new ' + fresh.join(',') + ', scope ' + sc1.join(',') + ', seen ' + seen.join(',') + ', second time ' + again.join(',') + ' / ' + sc2.join(','));
    } finally {
      MSU.settings.set('languages', langsBefore === undefined ? null : langsBefore);
      MSU.scope.set(scopeBefore);
    }
  }

  // ---------------- v22: Classical Nahuatl built in (the 7th built-in language) ----------------
  async function testNahuatlBuiltIn(S, LG, WD, cat) {
    const d = LG.get('nahuatl');
    const inCat = cat.languages.some(function (c) { return c.id === 'nahuatl'; });
    const m = WD.model();
    const nw = m ? m.words.filter(function (w) { return w.lang === 'nahuatl'; }) : [];
    const ut = nw.filter(function (w) { return /^utoaztecan/.test(w.source); }).length, asjp = nw.filter(function (w) { return /^asjp/.test(w.source); }).length;
    const B = LG.builtIn().map(function (x) { return x.id; });
    check(S, !!d && LG.isBuiltIn('nahuatl') && !LG.isInstalled('nahuatl') && !inCat && B[B.length - 1] === 'nahuatl' && ut >= 100 && asjp >= 20 && MSU.scope.defaults().languages.indexOf('nahuatl') >= 0 &&
        d.family === 'Uto-Aztecan' && d.glottocode === 'clas1250' && !!d.splash && /oldest written/.test(d.oldest || ''),
      'Classical Nahuatl is built in (the ' + B.length + 'th language, Uto-Aztecan): ' + nf(nw.length) + ' words in words.json (Uto-Aztecan list ' + ut + ' + ASJP ' + asjp + '), not in the download list, in a new scope',
      'Classical Nahuatl: description ' + !!d + ', built in ' + LG.isBuiltIn('nahuatl') + ', a pack ' + LG.isInstalled('nahuatl') + ', in the download list ' + inCat + ', words Uto-Aztecan ' + ut + ' / ASJP ' + asjp +
        (ut ? '' : ' - words.json is older than v22: run build-EXE.bat (SOURCES_VERSION 5 fetches the word lists again)'));
    // the list writes linguists' letters (c = ts, š = ʃ, aa = ā): the sounds come from its IPA (Segments), not from its spelling
    const water = nw.find(function (w) { return w.concepticon === '948' && /^utoaztecan/.test(w.source); });
    const short = nw.find(function (w) { return /^utoaztecan/.test(w.source) && w.form === 'cicikicin'; });
    check(S, !!water && water.form === 'aa-tl' && /^aː ?tl$/.test(water.sounds) && !!short && short.sounds === 'tsitsikitsin' && short.classes === 'SVSVKVSVN',
      'its sounds come from the list\'s IPA, not its spelling: water aa-tl = ' + (water ? water.sounds : '?') + ', short cicikicin = ' + (short ? short.sounds + ' (' + short.classes + ')' : '?'),
      'Nahuatl sounds: water ' + (water ? water.form + ' = ' + water.sounds : 'missing') + ', cicikicin ' + (short ? short.sounds + ' ' + short.classes : 'missing') + ' (want tsitsikitsin SVSVKVSVN)');
    // typing in the usual spelling of the 1500s
    const TYPED = [['tlācatl', 'tɬaːkatɬ'], ['cuauhtli', 'kʷawtɬi'], ['tēuctli', 'teːkʷtɬi'], ['xōchitl', 'ʃoːtʃitɬ'], ['huēhuētl', 'weːweːtɬ'], ['quetzalli', 'ketsalli'],
      ['mahtlactli', 'maʔtɬaktɬi'], ['cē', 'seː'], ['zāzanilli', 'saːsanilli'], ['yōllōtl', 'joːlloːtɬ'], ['āhuiac', 'aːwiak']];
    const bad = TYPED.filter(function (x) { return WD.soundsOf('nahuatl', x[0]) !== x[1]; }).map(function (x) { return x[0] + ' -> ' + WD.soundsOf('nahuatl', x[0]) + ' (want ' + x[1] + ')'; });
    const cl = WD.classify('nahuatl', 'tlācatl');
    check(S, !bad.length && cl.classes === 'TRVKVTR', 'Classical Nahuatl typing rules: tl = tɬ, tz = ts, ch = tʃ, x = ʃ, hu / uh = w, cu / uc = kʷ, qu = k, c before e i = s, h = ʔ, ā = aː (' + TYPED.length + ' words); tlācatl = TRVKVTR',
      'Nahuatl typing: ' + bad.slice(0, 4).join('; ') + ' - tlācatl ' + cl.classes);
    // a scope saved by v21 (six built-in languages seen) gets Classical Nahuatl once
    const scopeBefore = MSU.scope.get(), langsBefore = MSU.settings.get('languages');
    try {
      const o = Object.assign({}, langsBefore || {});
      o.builtInSeen = ['japanese', 'hebrew', 'yoruba', 'igbo', 'hausa', 'tagalog'];
      MSU.settings.set('languages', o);
      MSU.scope.set({ languages: ['japanese', 'tagalog'] });
      const fresh = LG.joinNewBuiltIns();
      const sc1 = MSU.scope.get().languages.slice();
      const again = LG.joinNewBuiltIns();
      check(S, fresh.join() === 'nahuatl' && sc1.join() === 'japanese,tagalog,nahuatl' && !again.length,
        'a scope saved by v21 gets Classical Nahuatl once (japanese,tagalog -> ' + sc1.join(',') + ')',
        'v21 scope join: new ' + fresh.join(',') + ', scope ' + sc1.join(',') + ', second time ' + again.join(','));
    } finally {
      MSU.settings.set('languages', langsBefore === undefined ? null : langsBefore);
      MSU.scope.set(scopeBefore);
    }
  }

  // ---------------- v16: languages as data + language packs ----------------
  async function testLanguages() {
    const S = 'Languages';
    const LG = MSU.langs, WD = MSU.words, LV = MSU.langsview;
    if (!check(S, !!LG && !!LV && !!window.MSU_LANGUAGE_FILES, 'languages module loaded (langs.js + langsview.js + the descriptions)', 'langs.js / langsview.js / scripts\\generated\\languages.js missing')) return;
    // v16: the v15 typing rules, copied word for word as the reference - the descriptions must give the same sounds
    const V15_HEB = { 'א': 'ʔ', 'ב': 'v', 'ג': 'g', 'ד': 'd', 'ה': 'h', 'ו': 'w', 'ז': 'z', 'ח': 'χ', 'ט': 't', 'י': 'j', 'כ': 'k', 'ך': 'k',
      'ל': 'l', 'מ': 'm', 'ם': 'm', 'נ': 'n', 'ן': 'n', 'ס': 's', 'ע': 'ʕ', 'פ': 'p', 'ף': 'p', 'צ': 'ts', 'ץ': 'ts', 'ק': 'k', 'ר': 'r', 'ש': 'ʃ', 'ת': 't' };
    const V15_SOUNDS = {
      japanese: function (s) {
        if (WD.hasKana(s)) s = WD.kanaToRomaji(s);
        return s.replace(/ā/g, 'aa').replace(/ī/g, 'ii').replace(/ū/g, 'uu').replace(/ē/g, 'ee').replace(/ō/g, 'oo')
          .replace(/n'/g, 'n').replace(/ch/g, 'tɕ').replace(/sh/g, 'ɕ').replace(/j/g, 'dʑ').replace(/y/g, 'j').replace(/f/g, 'ɸ').replace(/r/g, 'ɾ');
      },
      hebrew: function (s) {
        if (WD.hasHebrew(s)) return s.replace(/[֑-ׇ׳״]/g, '').replace(/[א-ת]/g, function (c) { return V15_HEB[c] || ''; });
        return s.replace(/sh/g, 'ʃ').replace(/kh|ch/g, 'χ').replace(/tz/g, 'ts').replace(/['’]/g, 'ʔ').replace(/`/g, 'ʕ').replace(/y/g, 'j');
      },
      yoruba: function (s) {
        return s.replace(/ṣ/g, 'ʃ').replace(/p/g, 'kp').replace(/j/g, 'dʒ').replace(/y/g, 'j');
      },
      igbo: function (s) {
        return s.replace(/ch/g, 'tʃ').replace(/sh/g, 'ʃ').replace(/gh/g, 'ɣ').replace(/gw/g, 'gʷ').replace(/kw/g, 'kʷ')
          .replace(/nw/g, 'ŋʷ').replace(/ny/g, 'ɲ').replace(/ṅ/g, 'ŋ').replace(/j/g, 'dʒ').replace(/y/g, 'j');
      },
      hausa: function (s) {
        return s.replace(/sh/g, 'ʃ').replace(/c/g, 'tʃ').replace(/j/g, 'dʒ').replace(/['’]y|ƴ/g, 'ʔj').replace(/y/g, 'j').replace(/r̃/g, 'r');
      },
    };
    // 1. the built-in descriptions (v21: the five Phase 1 languages + Tagalog; v22: + Classical Nahuatl)
    const want = ['japanese', 'hebrew', 'yoruba', 'igbo', 'hausa', 'tagalog', 'nahuatl'];
    const V15 = ['japanese', 'hebrew', 'yoruba', 'igbo', 'hausa']; // the languages v15's typing rules knew
    const B = LG.builtIn();
    const NB = B.length;
    const badDesc = B.filter(function (d) { return !(d.name && d.glottocode && d.family && d.familyAtom && d.typing && Array.isArray(d.letters) && d.place && d.splash); }).map(function (d) { return d.id; });
    check(S, B.map(function (d) { return d.id; }).join() === want.join() && !badDesc.length,
      'the ' + NB + ' built-in descriptions load (' + B.map(function (d) { return d.name + ' ' + d.family; }).join(', ') + ')',
      'built-in descriptions: ' + B.map(function (d) { return d.id; }).join(', ') + (badDesc.length ? ' - incomplete: ' + badDesc.join(', ') : ''));
    const cat = LG.catalog();
    const noFrom = cat.languages.filter(function (c) { return !(c.from && c.from.length && c.from.every(function (f) { return cat.parts[f.part]; })); }).map(function (c) { return c.id; });
    check(S, cat.languages.length >= 1 && !noFrom.length, 'catalog: ' + cat.languages.length + ' languages to download (' + cat.languages.map(function (c) { return c.name; }).join(', ') + ') from ' + Object.keys(cat.parts).length + ' Lexibank lists',
      'catalog: ' + cat.languages.length + ' languages' + (noFrom.length ? ', no word list: ' + noFrom.join(', ') : ''));

    // 1b. v21: Tagalog is built in - not a pack any more, its words ship in words.json (ABVD + ASJP), an old pack is taken over
    await testTagalogBuiltIn(S, LG, WD, cat);
    // 1c. v22: Classical Nahuatl is built in (the 7th) - its Uto-Aztecan + ASJP words ship in words.json
    await testNahuatlBuiltIn(S, LG, WD, cat);

    // 2. typing rules = v15's, for typed words and for every word of the lists
    const TYPED = [['japanese', 'kuchi'], ['japanese', 'shinjū'], ['japanese', 'くち'], ['japanese', 'きょう'], ['japanese', "kin'en"], ['japanese', 'fuyu'],
      ['hebrew', 'עין'], ['hebrew', 'שָׁלוֹם'], ['hebrew', 'shalom'], ['hebrew', 'khatul'], ['hebrew', "ra'av"], ['hebrew', 'tzipor'], ['hebrew', '`ayin'],
      ['yoruba', 'ọ̀rọ̀'], ['yoruba', 'ṣé'], ['yoruba', 'ìyàwó'], ['yoruba', 'ojú'], ['igbo', 'nkịta'], ['igbo', 'chukwu'], ['igbo', 'ụgbọ'], ['igbo', 'nwanyị'], ['igbo', 'ṅụ'],
      ['hausa', 'ƙásáa'], ['hausa', 'shìnkaafaa'], ['hausa', 'cikii'], ['hausa', "'yaa"], ['hausa', 'ƴaa'], ['hausa', 'r̃uwa']];
    const tw = [];
    TYPED.forEach(function (x) {
      const s = String(x[1]).normalize('NFC').trim().toLowerCase();
      const a = WD.soundsOf(x[0], x[1]), b = V15_SOUNDS[x[0]](s);
      if (a !== b) tw.push(x[1] + ' -> ' + a + ' (v15: ' + b + ')');
    });
    check(S, !tw.length, 'typing rules from the descriptions = v15 for ' + TYPED.length + ' typed words (romaji / kana, Hebrew letters + Latin, Yoruba, Igbo, Hausa)',
      'typing rules differ from v15: ' + tw.slice(0, 5).join('; '));
    const m = WD.model();
    if (m) {
      const diff = [];
      let n = 0;
      m.words.forEach(function (w) {
        if (V15.indexOf(w.lang) < 0) return;
        n++;
        const ref = w.lang === 'hausa' && /^wold/.test(w.source) ? V15_SOUNDS.hausa(String(w.form).normalize('NFC').trim().toLowerCase())
          : w.ipa || V15_SOUNDS[w.lang](String(w.form).normalize('NFC').trim().toLowerCase());
        const c = WD.classes(ref);
        if (w.sounds !== ref || w.classes !== c.classes || w.key2 !== c.key2) diff.push(w.lang + ' ' + w.form + ': ' + w.sounds + ' (v15: ' + ref + ')');
      });
      const roOk = WD.isRomaji('japanese') && !['hebrew', 'yoruba', 'igbo', 'hausa'].some(WD.isRomaji);
      check(S, !diff.length && roOk, 'the word lists: ' + nf(n) + ' words have the same sounds + sound classes as v15 (romaji + kana only for Japanese)',
        'word sounds differ from v15 for ' + diff.length + ' words: ' + diff.slice(0, 4).join('; ') + (roOk ? '' : ' - romaji setting wrong'));
      // chance numbers: the check on the app's keys = the check on v15's keys
      const rows = MSU.chance.pairRows('japanese', 'hebrew');
      const keyOf = function (w) { return WD.classes(w.lang === 'hausa' && /^wold/.test(w.source) ? V15_SOUNDS.hausa(String(w.form).normalize('NFC').trim().toLowerCase()) : w.ipa || V15_SOUNDS[w.lang](String(w.form).normalize('NFC').trim().toLowerCase())).key2; };
      const r1 = MSU.chance.checkKeys(rows.map(function (x) { return x.wa.key2; }), rows.map(function (x) { return x.wb.key2; }), { runs: 1000, seed: 1 });
      const r2 = MSU.chance.checkKeys(rows.map(function (x) { return keyOf(x.wa); }), rows.map(function (x) { return keyOf(x.wb); }), { runs: 1000, seed: 1 });
      check(S, r1.observed === r2.observed && r1.n === r2.n && Math.abs(r1.mean - r2.mean) < 1e-9,
        'chance numbers = v15 (Japanese - Hebrew: ' + r1.observed + ' of ' + nf(r1.n) + ', chance about ' + r1.mean.toFixed(1) + ')',
        'chance numbers differ: ' + r1.observed + ' / ' + r1.n + ' / ' + r1.mean.toFixed(2) + ' (v15 keys: ' + r2.observed + ' / ' + r2.n + ' / ' + r2.mean.toFixed(2) + ')');
    } else fail(S, 'word model not made - the word lists are not loaded');
    const fx = MSU.facts.toProlog();
    check(S, /family\(yoruba, niger_congo\)/.test(fx) && /family\(japanese, japonic\)/.test(fx) && /script\(hausa, ajami\)/.test(fx) && /spoken_in\(yoruba, benin\)/.test(fx),
      'Prolog facts from the descriptions (family, spoken_in, script - the same names rules.pl uses)', 'Prolog facts from the descriptions are wrong');

    // 3. a made-up test pack: download (from a pretend site) / load / show / remove - no internet needed
    const text = (window.MSU_TESTPACKS || {})['msu_testlang.json'];
    if (!check(S, !!text, 'test pack ready (tools\\testpacks\\msu_testlang.json, made up, 3 words)', 'test pack missing (scripts\\generated\\testpacks.js)')) return;
    const ID = 'msu_testlang';
    const sha = await MSU.convert.sha256Hex(text);
    const scopeBefore = MSU.scope.get(), srcBefore = MSU.settings.get('languages'), tabBefore = MSU.settings.get('sourcesTab'), wordsBefore = MSU.wordsview.test.options();
    const fetchBefore = MSU.host.fetchText;
    const asked = [];
    try {
      if (LG.isInstalled(ID)) await LG.remove(ID);
      // wrong SHA-256 = refused, nothing saved
      let refused = '';
      try { await LG.install(text, { how: 'test', sha256: '0'.repeat(64) }); } catch (e) { refused = String(e && e.message || e); }
      const leftover = await MSU.host.readText('languages/' + ID + '.json');
      check(S, /SHA-256/.test(refused) && !LG.isInstalled(ID) && (leftover === null || leftover === undefined),
        'a wrong SHA-256 is refused and nothing is saved', 'wrong SHA-256: refused "' + refused + '", installed ' + LG.isInstalled(ID) + ', file left ' + (leftover !== null && leftover !== undefined));
      let broken = '';
      try { await LG.install('{"format":"meestory-pack","formatVersion":1,"id":"x1"}', { how: 'test' }); } catch (e) { broken = String(e && e.message || e); }
      let built = '';
      try { await LG.install(text.replace(/msu_testlang/g, 'hebrew'), { how: 'test' }); } catch (e) { built = String(e && e.message || e); }
      check(S, !!broken && /built in/.test(built), 'a broken pack and a pack that would replace a built-in language are refused (' + broken + ')', 'refusals: broken "' + broken + '", built-in "' + built + '"');

      // "download" from a pretend site: the real download code, with the network answered from the test files
      MSU.host.fetchText = async function (id, url, onProgress) {
        asked.push(url);
        if (/packs\.json$/.test(url)) return JSON.stringify({ format: 'meestory-packs', formatVersion: 1, packs: [{ id: ID, name: 'Testish (made-up)', family: 'Made-up (self test)', file: ID + '.json', bytes: text.length, sha256: sha, words: 3, concepts: 3, short: true, sources: ['test'], licence: 'test' }] });
        if (url.indexOf(ID + '.json') >= 0) { if (onProgress) onProgress(text.length, text.length); return text; }
        throw new Error('the self test has no file for ' + url);
      };
      LG.setSource({ from: 'site', site: 'https://selftest.invalid/packs/' });
      const t0 = performance.now();
      const rec = await LG.download(ID, { phase: function () {}, progress: function () {} });
      const ms = performance.now() - t0;
      MSU.host.fetchText = fetchBefore;
      const onDisk = await MSU.host.readText('languages/' + ID + '.json');
      check(S, rec && rec.sha256 === sha && LG.isInstalled(ID) && onDisk === text && asked.length === 2 && /selftest\.invalid\/packs\/packs\.json$/.test(asked[0]),
        'a pack downloads from the site (packs.json + the pack, SHA-256 checked) and is kept ' + (MSU.host.isDesktop ? 'in the data folder\\languages\\' : 'in this browser') + ' (' + Math.round(ms) + ' ms)',
        'site download: record ' + JSON.stringify(rec) + ', installed ' + LG.isInstalled(ID) + ', file ok ' + (onDisk === text) + ', asked ' + asked.join(' | '));
      // in the app now: the list, the scope (6 languages), the words, typing rules, short list, families, Prolog
      const d = LG.get(ID);
      const sc = MSU.scope.get();
      const fams = LG.families().map(function (g) { return g.family; });
      check(S, !!d && MSU.sources.language(ID) === d && MSU.sources.LANGUAGES.length === NB + 1 && sc.languages.indexOf(ID) >= 0 && sc.languages.length === scopeBefore.languages.length + 1 && fams.indexOf('Made-up (self test)') >= 0,
        'the scope with ' + (NB + 1) + ' languages: the new one is in the list + the scope by itself, the picker groups ' + fams.length + ' families (' + fams.join(', ') + ')',
        'after install: description ' + !!d + ', languages ' + MSU.sources.LANGUAGES.length + ', scope ' + sc.languages.join(',') + ', families ' + fams.join(', '));
      const m2 = WD.model();
      const tw2 = m2 ? m2.words.filter(function (w) { return w.lang === ID; }) : [];
      const water = tw2.find(function (w) { return w.concepticon === '948'; });
      check(S, tw2.length === 3 && water && water.sounds === 'ŋulo' && WD.soundsOf(ID, 'ngulo') === 'ŋulo' && WD.soundsOf(ID, 'yana') === 'jana' && m2.byKey.get('c1248').byLang[ID],
        'its 3 words join the word model (eye = mika, water ngulo = ŋulo) and its typing rules work', 'pack words: ' + tw2.length + ', water ' + (water && water.sounds));
      check(S, LG.isShort(ID) && /Testish/.test(LG.shortNote([ID, 'japanese'])) && !LG.shortNote(['japanese', 'hebrew']),
        'short-list warning: "' + LG.shortNote([ID]).slice(0, 60) + '…" (not for Japanese - Hebrew)', 'short list: ' + LG.isShort(ID) + ' / "' + LG.shortNote([ID]) + '"');
      // Words page: a column in the table, the pair picker, the warning on Check
      MSU.shell.open('words');
      MSU.wordsview.test.setFilters({ tab: 'table', a: '', b: '', concept: '', search: '' });
      await frames(3);
      const heads = MSU.$$('.wt-head .wt-hc b').map(function (b) { return b.textContent; });
      const opts = MSU.$$('#wt-a option').map(function (o) { return o.value; });
      MSU.wordsview.test.setFilters({ tab: 'check', a: ID, b: 'japanese' });
      await frames(3);
      const warn = MSU.$('.wt-check .short-warn');
      check(S, heads.indexOf('Testish (made-up)') >= 0 && opts.indexOf(ID) >= 0 && !!warn && !!MSU.$('#wt-getlangs'),
        'Words page: its column in the table, in the pair picker, "short list" on Check, + Get languages button', 'Words page: heads ' + heads.join(', ') + ', picker has it ' + (opts.indexOf(ID) >= 0) + ', warning ' + !!warn);
      // Prolog knows it (a fresh session with the new facts)
      await Promise.race([LG.prologSettled(), MSU.sleep(5000)]);
      let pq = false;
      try { pq = await MSU.prolog.ask('language(' + ID + '), family(' + ID + ', made_up)'); } catch (e) { pq = false; }
      check(S, pq, 'Prolog facts follow: language(msu_testlang), family(msu_testlang, made_up)', 'Prolog does not know the new language');
      // the Get languages screen (Sources page tab)
      LV.open();
      await frames(3);
      const glRow = LV.test.rowEl(ID);
      const builtRows = LG.builtIn().filter(function (b) { return LV.test.rowEl(b.id); }).length;
      const catRows = cat.languages.filter(function (c) { return LV.test.rowEl(c.id); }).length;
      check(S, MSU.shell.current === 'sources' && !!glRow && !!MSU.$('[data-act="remove"]', glRow) && builtRows === NB && catRows === cat.languages.length && !!MSU.$('[data-from="lexibank"]'),
        'Get languages (Sources page tab): ' + builtRows + ' built in + ' + catRows + ' to download + the pack with Remove; Download from: website or Lexibank',
        'Get languages screen: page ' + MSU.shell.current + ', pack row ' + !!glRow + ', built-in rows ' + builtRows + ', catalog rows ' + catRows);
      // remove
      await LG.remove(ID);
      const gone = await MSU.host.readText('languages/' + ID + '.json');
      check(S, !LG.isInstalled(ID) && !LG.get(ID) && (gone === null || gone === undefined) && MSU.scope.get().languages.indexOf(ID) < 0 && MSU.sources.LANGUAGES.length === NB &&
        !(WD.model() && WD.model().words.some(function (w) { return w.lang === ID; })),
        'Remove: the pack, its file, its words and its place in the scope are gone (' + NB + ' languages again)', 'after Remove: installed ' + LG.isInstalled(ID) + ', file left ' + (gone !== null && gone !== undefined) + ', languages ' + MSU.sources.LANGUAGES.length);
      // "Load a pack file" = the same install from a file
      const r3 = await LG.install(text, { how: 'file', from: 'file: msu_testlang.json' });
      const fileOk = r3 && r3.how === 'file' && LG.isInstalled(ID);
      await LG.remove(ID);
      check(S, fileOk && !LG.isInstalled(ID), 'Load a pack file: installs the same way (then removed again)', 'Load a pack file did not install it');
      // Lexibank on this PC: made-up CLDF files -> a pack (the converter the app uses for "Lexibank on GitHub")
      const lx = MSU.convert.pack({ id: 'msu_lx', name: 'Lexi test', glottocode: 'test0001', family: 'Made-up', typing: { replace: [] } }, [{
        id: 'northeuralex', name: 'made-up CLDF', repo: '', primary: true, licence: 'test',
        languagesCsv: 'ID,Name,Glottocode\nt1,Lexi test,test0001\nt2,Other,othr1234\n',
        parametersCsv: 'ID,Name,Concepticon_ID,Concepticon_Gloss\np1,eye,1248,EYE\np2,water,948,WATER\n',
        formsCsv: 'ID,Language_ID,Parameter_ID,Value,Form,Segments\nf1,t1,p1,mika,mika,m i k a\nf2,t1,p2,ngulo,ŋulo,ŋ u l o\nf3,t2,p1,zzz,zzz,z z z\n' }], { by: 'self test' });
      check(S, !MSU.convert.checkPack(lx, 'msu_lx') && lx.rows.length === 2 && lx.concepts === 2 && lx.short,
        'Lexibank converted on this PC: made-up CLDF files -> a pack (2 words of the right language, the other left out)', 'Lexibank conversion: ' + (MSU.convert.checkPack(lx) || lx.rows.length + ' words'));
    } finally {
      MSU.host.fetchText = fetchBefore;
      if (LG.isInstalled(ID)) { try { await LG.remove(ID); } catch (e) { /* reported above */ } }
      MSU.settings.set('languages', srcBefore === undefined ? null : srcBefore);
      MSU.settings.set('sourcesTab', tabBefore || 'datasets');
      MSU.wordsview.test.restore(wordsBefore);
      MSU.scope.set(scopeBefore);
      MSU.shell.open('map');
      // a pack coming / going starts a fresh Prolog session: let the last one finish before the next steps ask Prolog
      await Promise.race([LG.prologSettled(), MSU.sleep(5000)]);
    }
  }

  // ================================================================ v17: Romance (Latin -> Romance)
  // A sample of the six real packs (tools\testpacks\romance_sample.json: 220 NorthEuraLex meanings + WOLD Romanian) is put
  // in memory only - nothing is written to disk and your own packs stay set aside (they come back at the end).
  async function testRomance() {
    const S = 'Romance';
    const LG = MSU.langs, WD = MSU.words, C = MSU.chance;
    const IDS = ['latin', 'spanish', 'portuguese', 'french', 'italian', 'romanian'];
    const text = (window.MSU_TESTPACKS || {})['romance_sample.json'];
    if (!check(S, !!text && !!LG.useTemp && !!C.controlRomance, 'Romance sample + modules ready (tools\\testpacks\\romance_sample.json, real NorthEuraLex + WOLD words)',
      'romance_sample.json missing (scripts\\generated\\testpacks.js) or langs.js / chance.js too old')) return;
    // 1. the catalog: six descriptions with their line, mother, letters and typing rules
    const cat = LG.catalog();
    const entry = function (id) { return cat.languages.find(function (c) { return c.id === id; }); };
    const bad = IDS.filter(function (id) {
      const c = entry(id);
      return !c || c.family !== 'Indo-European' || !Array.isArray(c.branch) || c.branch[1] !== 'Latin → Romance' || (id !== 'latin' && c.parent !== 'latin') ||
        !c.typing || !c.typing.replace.length || !(c.from || []).some(function (f) { return f.part === 'northeuralex' && f.primary; });
    });
    const ro = entry('romanian');
    const woldOk = !!ro && (ro.from || []).some(function (f) { return f.part === 'wold' && f.borrowings && !f.primary; }) && ro.words.spellingFrom.indexOf('wold') >= 0;
    check(S, !bad.length && woldOk, 'catalog: Latin + 5 Romance languages (NorthEuraLex), each with its line (Italic › Latin → Romance …) and mother (Latin); Romanian + WOLD with its loanword labels',
      'catalog entries wrong: ' + (bad.join(', ') || '') + (woldOk ? '' : ' - Romanian has no WOLD part with borrowings'));
    const allLetters = IDS.map(function (id) { return (entry(id) || {}).letters || []; }).join('');
    const wantLetters = 'áéíóúñçãõâêôàèìòùëïüœăâîșțāēīōū'.split('').filter(function (ch) { return allLetters.indexOf(ch) < 0; });
    check(S, !wantLetters.length, 'letter buttons: á é í ó ú ñ ç ã õ â ê ô à è ì ò ù ë ï ü œ ă â î ș ț and Latin ā ē ī ō ū', 'letter buttons missing: ' + wantLetters.join(' '));

    // 2. Get languages: one button for the whole line (before the sample goes in)
    const tabBefore = MSU.settings.get('sourcesTab');
    try {
      MSU.langsview.open();
      await frames(2);
      const btn = document.querySelector('.gl-lineall [data-act="line"][data-line="Latin → Romance"]');
      const nAvail = IDS.filter(function (id) { return !LG.isInstalled(id); }).length;
      check(S, !!btn && new RegExp('\\(' + nAvail + '\\)').test(btn.textContent), 'Get languages: "' + (btn ? btn.textContent : 'Download all of Latin → Romance') + '" + each with its line',
        'Get languages: no "Download all of Latin → Romance" button');
    } finally { MSU.settings.set('sourcesTab', tabBefore || 'datasets'); MSU.shell.open('map'); }

    // 3. the six packs, in memory
    let packs;
    try { packs = JSON.parse(text).packs; } catch (e) { packs = null; }
    if (!check(S, Array.isArray(packs) && packs.length === 6, 'sample read: ' + (packs ? packs.map(function (p) { return p.language.name; }).join(', ') : '?'), 'romance_sample.json is broken')) return;
    packs.forEach(function (p) { const c = entry(p.id); if (c) p.language = MSU.convert.packDescription(c); }); // today's descriptions (typing rules, letters)
    const problems = packs.map(function (p) { const e = MSU.convert.checkPack(p, p.id); return e ? p.id + ': ' + e : ''; }).filter(Boolean);
    const scopeBefore = MSU.scope.get(), wordsBefore = MSU.wordsview.test.options(), mapBefore = MSU.settings.get('map');
    const CT = MSU.charts && MSU.charts.test, chartsBefore = CT ? CT.state() : null;
    try {
      LG.useTemp(packs);
      MSU.scope.reset();
      const m = WD.model();
      const inList = IDS.filter(function (id) { return !!LG.get(id); });
      check(S, !problems.length && inList.length === 6 && m && IDS.every(function (id) { return m.words.some(function (w) { return w.lang === id; }); }) &&
        MSU.scope.get().languages.filter(function (l) { return IDS.indexOf(l) >= 0; }).length === 6,
        '6 packs load (' + IDS.map(function (id) { return LG.name(id) + ' ' + nf(LG.stats(id).words); }).join(', ') + ' words) and join the word model + the scope',
        '6 packs: ' + (problems.join('; ') || inList.length + ' in the list'));
      // a known word in each: eye
      const eye = m.concepts.find(function (c) { return c.id === '1248'; });
      const EYE = { latin: 'oculus', spanish: 'ojo', portuguese: 'olho', french: 'œil', italian: 'occhio', romanian: 'ochi' };
      const got = IDS.map(function (id) { const w = eye && eye.byLang[id] && eye.byLang[id][0]; return w ? w.form : '-'; });
      check(S, IDS.every(function (id, i) { return got[i] === EYE[id]; }), 'a known word in each: eye = ' + got.join(', '), 'eye: ' + got.join(', ') + ' (want ' + IDS.map(function (id) { return EYE[id]; }).join(', ') + ')');
      // sound classes from NorthEuraLex's IPA (+ a language's own: French and Portuguese ʁ = R, their r-sound)
      const keys = IDS.map(function (id) { const w = eye.byLang[id][0]; return w.key2; });
      const fr = WD.classes('ʁuʒ', 'french').classes, plain = WD.classes('ʁuʒ').classes;
      check(S, keys.join() === 'HK,HK,HR,HJ,HK,HK' && fr === 'RVS' && plain === 'KVS',
        'sound classes from the IPA: eye keys ' + IDS.map(function (id, i) { return eye.byLang[id][0].ipa + ' ' + keys[i]; }).join(', ') + '; French ʁuʒ = RVS (its own ʁ = R)',
        'sound classes: eye keys ' + keys.join(', ') + ' (want HK,HK,HR,HJ,HK,HK), French ʁuʒ ' + fr + ' (want RVS, plain ' + plain + ')');
      // spelling -> sounds for what you type
      const TYPED = [['latin', 'oculus', 'okulus'], ['latin', 'aqua', 'akwa'], ['latin', 'vīta', 'wiːta'], ['spanish', 'ojo', 'oxo'], ['spanish', 'llamar', 'ʝamar'], ['spanish', 'cielo', 'θielo'],
        ['portuguese', 'olho', 'oʎo'], ['portuguese', 'casa', 'kaza'], ['french', 'œil', 'œj'], ['french', 'chat', 'ʃa'], ['italian', 'occhio', 'okkjo'], ['italian', 'figlio', 'fiʎo'],
        ['italian', 'pesce', 'peʃe'], ['romanian', 'ochi', 'okʲ'], ['romanian', 'ţară', 'tsarə'], ['romanian', 'țară', 'tsarə'], ['romanian', 'câine', 'kɨine']];
      const tw = TYPED.filter(function (x) { return WD.soundsOf(x[0], x[1]) !== x[2]; }).map(function (x) { return x[1] + ' -> ' + WD.soundsOf(x[0], x[1]) + ' (want ' + x[2] + ')'; });
      const vent = WD.classify('french', 'vent').classes;
      check(S, !tw.length && vent === 'PV', 'spelling -> sounds for ' + (TYPED.length + 1) + ' typed words (Latin c = k, Spanish j = x, Portuguese lh = ʎ, French silent ends, Italian gli = ʎ, Romanian ț = ts, ochi = okʲ)',
        'typing: ' + tw.slice(0, 4).join('; ') + (vent === 'PV' ? '' : ' - French vent = ' + vent + ' (want PV)'));

      // 4. the method check: Latin -> Romance far above chance
      const ls = C.checkPair('latin', 'spanish', { runs: 1000, seed: 1 });
      const far = function (r) { return r.n > 50 && r.p < 0.001 && r.observed >= 3 * r.mean && r.z > 5; };
      check(S, far(ls), 'Latin - Spanish far above chance: ' + ls.observed + ' of ' + nf(ls.n) + ' meanings match, chance about ' + ls.mean.toFixed(1) + ' (none of 1,000 shuffles as good)',
        'Latin - Spanish: ' + ls.observed + ' of ' + ls.n + ', chance ' + ls.mean.toFixed(1) + ', p ' + ls.p + ' (want far above chance)');
      const R = C.controlRomance({ runs: 1000, seed: 1 });
      check(S, R.list.length === 5 && !R.missing.length && R.list.every(far), 'method check Latin → Romance: all 5 far above chance (' + R.list.map(function (r) { return LG.name(r.b) + ' ' + r.observed + ' vs ' + r.mean.toFixed(1); }).join(', ') + ')',
        'Latin → Romance: ' + R.list.map(function (r) { return r.b + ' ' + r.observed + '/' + r.mean.toFixed(1) + ' p ' + r.p; }).join(', ') + (R.missing.length ? ' missing ' + R.missing.join(', ') : ''));
      const self = C.controlSelf('latin', { runs: 1000, seed: 1 });
      check(S, Math.abs(self.z) < 3, 'and Latin against itself shuffled = about chance (' + self.observed + ' vs ' + self.mean.toFixed(1) + ')', 'Latin against itself: ' + self.observed + ' vs ' + self.mean.toFixed(1) + ' (z ' + self.z.toFixed(1) + ')');
      // on Words -> Check
      MSU.shell.open('words');
      await frames(2);
      MSU.wordsview.test.setPair('latin', 'spanish');
      await frames(2);
      const ctl = document.getElementById('ck-controls');
      if (ctl) ctl.click();
      await frames(2);
      const rows = document.querySelectorAll('.ck-romance [data-romance]');
      const head = document.querySelector('.ck-card h3');
      check(S, rows.length === 5 && head && /Latin ⇄ Spanish/.test(head.textContent), 'Words → Check: Latin ⇄ Spanish + the method checks show Latin → Romance (' + rows.length + ' rows)',
        'Words → Check: ' + rows.length + ' Romance rows, heading ' + (head ? head.textContent : 'none'));
      // as a chance histogram
      if (CT) {
        MSU.shell.open('charts');
        await frames(2);
        await CT.choose('chancehist');
        const h = await CT.set({ test: 'romance', rb: 'romanian', runs: 1000, labels: true });
        const dh = CT.drawn();
        const ref = C.checkPair('latin', 'romanian', { runs: 1000, seed: 1 });
        check(S, h && h.r && h.total === 1000 && dh && dh.total === 1000 && h.r.observed === ref.observed && h.r.p < 0.001,
          'chance histogram "Latin → a Romance language": Romanian far right of the shuffles (' + (h && h.r ? h.r.observed + ' vs chance ' + h.r.mean.toFixed(1) : '?') + ') = Words → Check',
          'Romance histogram: ' + (h && (h.missing || (h.r && h.r.observed + ' p ' + h.r.p))) + ' (Words → Check ' + ref.observed + ')');
      }

      // 5. charts with the family: the language tree, the map, genes vs languages
      const B = await MSU.hier.build({ what: 'langtree', size: 'samples', scope: MSU.scope.get(), zoom: [] });
      const kidByLabel = function (nd, label) { let f = null; if (nd) nd.kids.forEach(function (c) { if (c.label === label) f = c; }); return f; };
      let ie = null;
      if (B && B.P) B.P.root.kids.forEach(function (c) { if (kidByLabel(c, 'Italic')) ie = c; });
      const lr = kidByLabel(kidByLabel(ie, 'Italic'), 'Latin → Romance');
      const rom = kidByLabel(lr, 'Romance');
      const lrKids = lr ? Array.from(lr.kids.values()).map(function (c) { return c.label; }).sort() : [];
      const romLines = rom ? Array.from(rom.kids.values()).map(function (c) { return c.label; }).sort() : [];
      const romWords = m.words.filter(function (w) { return IDS.indexOf(w.lang) > 0; }).length;
      check(S, lr && rom && lrKids.join() === 'Latin,Romance' && romLines.join() === 'Eastern Romance,Gallo-Romance,Ibero-Romance,Italo-Romance' && rom.value === romWords,
        'Language tree: Indo-European › Italic › Latin → Romance = Latin + Romance (' + romLines.join(', ') + '; ' + nf(romWords) + ' words)',
        'Language tree: ' + (B && B.missing ? B.missing : 'Latin → Romance ' + lrKids.join('/') + ', Romance ' + romLines.join('/') + ', words ' + (rom ? rom.value : 0) + ' (want ' + romWords + ')'));
      if (CT) {
        await CT.choose('sunburst');
        const t = await CT.set({ what: 'langtree', size: 'samples', depth: 6, topN: 0, minPct: 0 });
        const dr = CT.drawn();
        check(S, t && !t.missing && t.total === m.words.length && dr && !dr.empty, 'the sunburst draws the language tree (' + nf(t ? t.total : 0) + ' words, ' + (t ? t.nodes.length - 1 : 0) + ' pieces)',
          'language tree sunburst: ' + (t && (t.missing || t.total)) + ' (want ' + m.words.length + ')');
        await CT.choose('treemap');
        const tt = await CT.set({ what: 'langtree' });
        check(S, tt && !tt.missing && tt.total === m.words.length, 'the treemap draws it too (' + nf(tt ? tt.total : 0) + ' words)', 'language tree treemap: ' + (tt && (tt.missing || tt.total)));
      }
      // the map: Romance as ringed dots in the family colour + dashed lines from Latin
      MSU.settings.set('map', Object.assign({}, mapBefore || {}, { languages: true, hex: false }));
      MSU.shell.open('map');
      await frames(3);
      MSU.map.test.reset();
      MSU.map.test.ready();
      MSU.map.test.drawNow();
      const ms = MSU.map.state();
      const ieId = MSU.data.glottolog('stan1288') ? MSU.data.glottolog('stan1288').family : '';
      const dots = IDS.filter(function (id) { return !!MSU.map.test.languageXY(id); });
      const lines = (ms.daughterLines || []).slice().sort();
      check(S, dots.length === 6 && lines.length === 5 && lines.every(function (l) { return /^latin>/.test(l); }) && ieId && ms.familyIds.indexOf(ieId) >= 0,
        'map: 6 ringed Glottolog dots in the Indo-European colour + 5 dashed lines from Latin (' + lines.map(function (l) { return l.split('>')[1]; }).join(', ') + ')',
        'map: ' + dots.length + ' dots (' + dots.join(', ') + '), lines ' + lines.join(', ') + ', Indo-European coloured ' + (ms.familyIds.indexOf(ieId) >= 0));
      // genes vs languages: Romance in Europe
      if (CT && MSU.data.get('aadr')) {
        MSU.shell.open('charts');
        await frames(2);
        await CT.choose('genelang');
        const g = await CT.set({ tree: 'y', level: 1, when: 'r2000', layout: 'side', labels: true });
        const gd = CT.drawn();
        const eu = g && g.regs ? g.regs.find(function (r) { return r.id === 'europe'; }) : null;
        const line = eu ? (eu.mine || []).find(function (e) { return e.line === 'Latin → Romance'; }) : null;
        check(S, line && line.langs.length === 6 && gd && gd.check && gd.check.mineDots >= 6,
          'Genes vs languages: Latin → Romance in Europe (' + (line ? line.langs.map(function (l) { return l.name; }).join(', ') : '-') + '), ' + (gd && gd.check ? gd.check.mineDots : 0) + ' dots on the language map',
          'Genes vs languages: Europe ' + (eu ? (eu.mine || []).map(function (e) { return e.line + ':' + e.langs.length; }).join(', ') : 'missing') + ', dots ' + (gd && gd.check && gd.check.mineDots));
      } else info(S, 'Genes vs languages skipped - the ancient DNA samples are not downloaded');

      // 6. Prolog knows the tree
      await Promise.race([LG.prologSettled(), MSU.sleep(5000)]);
      if (MSU.prolog && MSU.prolog.ready) {
        const a1 = await MSU.prolog.query('comes_from(romanian, X)', 3000);
        const a2 = await MSU.prolog.query("language_line(french, 'Romance')", 3000);
        const a3 = await MSU.prolog.query('findall(L, daughter_of(L, latin), Ls), length(Ls, N)', 3000);
        const n3 = a3 && a3[0] ? Number(a3[0].N) : 0;
        check(S, a1.length === 1 && MSU.trees.unquote(a1[0].X) === 'latin' && a2.length === 1 && n3 === 5,
          'Prolog: daughter_of/2 (' + n3 + ' daughters of Latin), comes_from(romanian, latin), language_line(french, \'Romance\')',
          'Prolog tree facts: comes_from ' + JSON.stringify(a1) + ', language_line ' + a2.length + ', daughters ' + n3);
      } else info(S, 'Prolog not ready - tree facts not checked');

      // 7. claim labels: what the word lists say (WOLD's borrowed-from, the tree)
      const sg = function (a, wa, b, wb) { return C.suggest({ a: { lang: a, script: wa }, b: { lang: b, script: wb } }, { rules: new Set() }); };
      const s1 = sg('romanian', 'ochi', 'latin', 'oculus'), s2 = sg('romanian', 'animal', 'french', 'animal'), s3 = sg('romanian', 'craniu', 'latin', 'cranium');
      const sol = m.words.find(function (w) { return w.lang === 'romanian' && w.form === 'sol' && w.borrowedFrom; });
      check(S, s1.label === 'inherited' && s2.label === 'borrowed' && /French itself/.test(s2.why) && s3.label === 'borrowed' && /learned/.test(s3.why) && sol && /^French/.test(sol.borrowedFrom),
        'claim labels: ochi ⇄ oculus = inherited (the tree), animal ⇄ French animal = borrowed (WOLD: from French), craniu ⇄ cranium = borrowed (a learned loan from Latin); WOLD words show "from French: sol"',
        'claim labels: ' + [s1.label, s2.label, s3.label].join(', ') + ' (want inherited, borrowed, borrowed) - ' + s3.why.slice(0, 80) + (sol ? '' : ' - no borrowed-from on Romanian sol'));
    } finally {
      LG.dropTemp();
      MSU.scope.set(scopeBefore);
      MSU.wordsview.test.restore(wordsBefore);
      MSU.settings.set('map', mapBefore);
      if (MSU.map && MSU.map.test) { try { MSU.map.test.reset(); } catch (e) { /* not important */ } }
      if (CT && chartsBefore) CT.restore(chartsBefore);
      MSU.shell.open('map');
      await Promise.race([LG.prologSettled(), MSU.sleep(5000)]);
    }
  }

  // ================================================================ v18: Asian languages
  async function testAsia() {
    const S = 'Asia';
    const LG = MSU.langs, WD = MSU.words, C = MSU.chance;
    const IDS = ['mandarin', 'korean', 'ainu', 'okinawan', 'amami', 'miyako', 'yaeyama', 'yonaguni', 'tagalog', 'indonesian', 'malagasy', 'hawaiian', 'maori', 'amis'];
    const RYU = ['okinawan', 'amami', 'miyako', 'yaeyama', 'yonaguni'];
    const AN = ['tagalog', 'indonesian', 'malagasy', 'hawaiian', 'maori', 'amis'];
    // v21: Tagalog is built in now - not in the catalog's download list, and its sample pack is left out (no second copy)
    const AN_PACKS = AN.filter(function (id) { return !LG.isBuiltIn(id); });
    const PACK_IDS = IDS.filter(function (id) { return !LG.isBuiltIn(id); });
    const text = (window.MSU_TESTPACKS || {})['asia_sample.json'];
    if (!check(S, !!text && !!LG.useTemp && !!C.controlJaponic && !!WD.hangulRoman && !!MSU.convert.pinyinMarks,
      'Asia sample + modules ready (tools\\testpacks\\asia_sample.json, real NorthEuraLex + WOLD + Lee & Hasegawa + ABVD words)',
      'asia_sample.json missing (scripts\\generated\\testpacks.js) or langs.js / words.js / chance.js / convert.js too old')) return;
    // 1. the catalog
    const cat = LG.catalog();
    const entry = function (id) { return cat.languages.find(function (c) { return c.id === id; }); };
    const fam = { mandarin: 'Sino-Tibetan', korean: 'Koreanic', ainu: 'Ainu' };
    RYU.forEach(function (id) { fam[id] = 'Japonic'; });
    AN.forEach(function (id) { fam[id] = 'Austronesian'; });
    const bad = PACK_IDS.filter(function (id) {
      const c = entry(id);
      if (!c || c.family !== fam[id] || !c.typing || !(c.from || []).length) return true;
      if (RYU.indexOf(id) >= 0) return c.branch[0] !== 'Ryukyuan' || c.from[0].part !== 'leejaponic' || !(c.from[0].doculects || []).length;
      if (AN.indexOf(id) >= 0) return c.from[0].part !== 'abvd' || !(c.from[0].doculects || []).length || c.words.spellingFrom.indexOf('abvd') < 0;
      return false;
    });
    const md = entry('mandarin'), ko = entry('korean');
    const extras = md && md.romanize === 'pinyin' && md.fontFile && md.fontFile.subsets && md.from.some(function (f) { return f.part === 'wold' && f.borrowings; }) &&
      ko && ko.romanize === 'rr' && ko.fontFile && ko.fontFile.subsets && !!cat.parts.leejaponic && !!cat.parts.abvd;
    check(S, !bad.length && extras && LG.isBuiltIn('tagalog') && !entry('tagalog'), 'catalog: ' + PACK_IDS.length + ' Asian packs - Mandarin (NorthEuraLex + WOLD, pinyin, Noto Sans SC), Korean (Hangul + RR, Noto Sans KR), Ainu, 5 Ryukyuan (Lee & Hasegawa), ' + AN_PACKS.length + ' Austronesian (ABVD; Tagalog built in since v21)',
      'catalog entries wrong: ' + bad.join(', ') + (extras ? '' : ' - Mandarin / Korean romanize, fonts or the new word lists missing'));
    // 2. pinyin + Hangul
    const pm = MSU.convert.pinyinMarks('shi4jie4') + ' ' + MSU.convert.pinyinMarks('lü4 nv3') + ' ' + MSU.convert.pinyinMarks('yan3jing');
    const rr = WD.hangulRoman('눈') + ' ' + WD.hangulRoman('사람이') + ' ' + WD.hangulRoman('한국말');
    const hs = WD.hangulSounds('물');
    check(S, pm === 'shìjiè lǜ nǚ yǎnjing' && rr === 'nun sarami hangukmal' && hs === 'mul',
      'pinyin + Hangul: shi4jie4 = shìjiè, yan3jing = yǎnjing; 눈 = nun, 사람이 = sarami, 한국말 = hangukmal; 물 sounds mul',
      'pinyin "' + pm + '" (want shìjiè lǜ nǚ yǎnjing), RR "' + rr + '" (want nun sarami hangukmal), 물 = ' + hs);
    // 3. Get languages: folding families + one button for Japonic / Austronesian
    const tabBefore = MSU.settings.get('sourcesTab'), foldBefore = MSU.settings.get('langFold');
    try {
      MSU.langsview.open();
      await frames(2);
      const btnJ = document.querySelector('.gl-lineall [data-act="line"][data-line="Japonic"]');
      const btnA = document.querySelector('.gl-lineall [data-act="line"][data-line="Austronesian"]');
      const heads = document.querySelectorAll('.gl-fam .lp-foldbtn');
      const nA = AN_PACKS.filter(function (id) { return !LG.isInstalled(id); }).length;
      check(S, heads.length >= 8 && (nA < 3 || (!!btnA && new RegExp('\\(' + nA + '\\)').test(btnA.textContent))) && (!!btnJ || RYU.every(function (id) { return LG.isInstalled(id); })),
        'Get languages: ' + heads.length + ' families fold open / closed; "' + (btnA ? btnA.textContent : 'Download all of Austronesian') + '", "' + (btnJ ? btnJ.textContent : 'Download all of Japonic') + '"',
        'Get languages: ' + heads.length + ' fold buttons, Austronesian button ' + !!btnA + ', Japonic button ' + !!btnJ);
    } finally { MSU.settings.set('sourcesTab', tabBefore || 'datasets'); MSU.settings.set('langFold', foldBefore || null); MSU.shell.open('map'); }

    // 4. the 14 packs, in memory
    let packs;
    try { packs = JSON.parse(text).packs; } catch (e) { packs = null; }
    if (!check(S, Array.isArray(packs) && packs.length === 14, 'sample read: ' + (packs ? packs.length : 0) + ' packs', 'asia_sample.json is broken')) return;
    packs = packs.filter(function (p) { return !LG.isBuiltIn(p.id); }); // v21: Tagalog's words come from words.json now
    packs.forEach(function (p) { const c = entry(p.id); if (c) p.language = MSU.convert.packDescription(c); });
    const problems = packs.map(function (p) { const e = MSU.convert.checkPack(p, p.id); return e ? p.id + ': ' + e : ''; }).filter(Boolean);
    const scopeBefore = MSU.scope.get(), wordsBefore = MSU.wordsview.test.options(), mapBefore = MSU.settings.get('map');
    const CT = MSU.charts && MSU.charts.test, chartsBefore = CT ? CT.state() : null;
    try {
      LG.useTemp(packs);
      MSU.scope.reset();
      const m = WD.model();
      check(S, !problems.length && m && packs.length === PACK_IDS.length && IDS.every(function (id) { return !!LG.get(id) && m.words.some(function (w) { return w.lang === id; }); }),
        packs.length + ' packs load and join the word model, + Tagalog built in (' + IDS.map(function (id) { return LG.name(id) + ' ' + nf(LG.stats(id).words); }).join(', ') + ')',
        packs.length + ' packs: ' + (problems.join('; ') || IDS.filter(function (id) { return !LG.get(id); }).join(', ') + ' missing'));
      // a known word: eye
      const eye = m.concepts.find(function (c) { return c.id === '1248'; });
      const first = function (id) { const l = eye && eye.byLang[id]; return l ? l.find(function (w) { return /^northeuralex|^leejaponic|^abvd/.test(w.source); }) || l[0] : null; };
      const zh = first('mandarin'), kr = first('korean');
      const EYE = { ainu: 'shik', okinawan: 'miː', yonaguni: 'mi', tagalog: 'matá', indonesian: 'mata', malagasy: 'máso', hawaiian: 'maka', maori: 'mata', amis: 'mata' };
      const wrong = Object.keys(EYE).filter(function (id) { const w = first(id); return !w || w.form !== EYE[id]; });
      check(S, zh && zh.main === '眼睛' && zh.roman === 'yǎnjīng' && kr && kr.main === '눈' && kr.roman === 'nun' && !wrong.length,
        'eye: 眼睛 (' + (zh ? zh.roman : '?') + '), 눈 (' + (kr ? kr.roman : '?') + '), Ainu shik, Okinawan miː, Yonaguni mi, Tagalog matá, Malagasy máso, Hawaiian maka, Māori mata',
        'eye: Mandarin ' + (zh ? zh.main + ' / ' + zh.roman : '-') + ', Korean ' + (kr ? kr.main + ' / ' + kr.roman : '-') + ', wrong: ' + wrong.map(function (id) { const w = first(id); return id + ' ' + (w ? w.form : '-'); }).join(', '));
      const wold = m.words.filter(function (w) { return w.lang === 'mandarin' && /^wold/.test(w.source); });
      const shui = wold.find(function (w) { return w.form === 'shui3'; });
      check(S, wold.length > 0 && wold.every(function (w) { return !!w.roman; }) && shui && shui.roman === 'shuǐ' && shui.script === '水',
        'WOLD Mandarin: ' + nf(wold.length) + ' words, each with pinyin (shui3 = 水 shuǐ) and its loanword label',
        'WOLD Mandarin: ' + wold.length + ' words, ' + wold.filter(function (w) { return !w.roman; }).length + ' without pinyin, shui3 = ' + (shui ? shui.script + ' ' + shui.roman : 'missing'));
      // typing -> sounds
      const TYPED = [['korean', '눈', 'nun'], ['korean', 'nun', 'nun'], ['korean', 'mul', 'mul'], ['mandarin', 'yan3jing', 'jantɕiŋ'], ['mandarin', 'shuǐ', 'ʂui'], ['mandarin', '水', 'ʂui'],
        ['ainu', 'shik', 'ʃik'], ['okinawan', 'midzi', 'midzi'], ['tagalog', 'tubig', 'tubig'], ['indonesian', 'tangan', 'taŋan'], ['malagasy', 'rano', 'ranu'], ['hawaiian', "'ili", 'ʔili'], ['maori', 'whare', 'faɾe']];
      const tw = TYPED.filter(function (x) { return WD.soundsOf(x[0], x[1]) !== x[2]; }).map(function (x) { return x[1] + ' -> ' + WD.soundsOf(x[0], x[1]) + ' (want ' + x[2] + ')'; });
      check(S, !tw.length, 'typing -> sounds for ' + TYPED.length + ' words (Hangul by letters, pinyin with tones or numbers, 水 from the pack, Malagasy o = u, Māori wh = f)', 'typing: ' + tw.slice(0, 5).join('; '));
      // the pack fonts (pieces with a unicode-range)
      const t0 = performance.now();
      while (performance.now() - t0 < 4000 && (LG.fontState('Noto Sans SC') === 'loading' || LG.fontState('Noto Sans KR') === 'loading')) await MSU.sleep(50);
      check(S, LG.fontState('Noto Sans SC') === 'ready' && LG.fontState('Noto Sans KR') === 'ready',
        'fonts load from the packs (Noto Sans SC + KR, the pieces for 眼睛 and 눈)', 'fonts: Noto Sans SC ' + LG.fontState('Noto Sans SC') + ', Noto Sans KR ' + LG.fontState('Noto Sans KR'));

      // 5. the method check: Japanese - Ryukyuan (sisters) far above chance
      const far = function (r) { return r.n > 50 && r.p < 0.001 && r.observed >= 2 * r.mean && r.z > 4; };
      const J = C.controlJaponic({ runs: 1000, seed: 1 });
      check(S, J.list.length === 5 && !J.missing.length && J.list.every(far), 'method check Japanese ⇄ Ryukyuan: all 5 far above chance (' + J.list.map(function (r) { return LG.name(r.b) + ' ' + r.observed + ' vs ' + r.mean.toFixed(1); }).join(', ') + ')',
        'Japanese ⇄ Ryukyuan: ' + J.list.map(function (r) { return r.b + ' ' + r.observed + '/' + r.mean.toFixed(1) + ' of ' + r.n + ' p ' + r.p; }).join(', ') + (J.missing.length ? ' missing ' + J.missing.join(', ') : ''));
      ['korean', 'ainu'].forEach(function (id) {
        const r = C.checkPair('japanese', id, { runs: 1000, seed: 1 });
        info(S, 'Japanese ⇄ ' + LG.name(id) + ' (sample, ' + nf(r.n) + ' meanings): ' + r.observed + ' match, chance about ' + r.mean.toFixed(1) + ' (' + Math.round(r.p * 1000) / 10 + '% of shuffles as good)');
      });
      MSU.shell.open('words');
      await frames(2);
      MSU.wordsview.test.setPair('japanese', 'okinawan');
      await frames(2);
      const ctl = document.getElementById('ck-controls');
      if (ctl) ctl.click();
      await frames(2);
      const rows = document.querySelectorAll('.ck-japonic [data-japonic]');
      check(S, rows.length === 5, 'Words → Check: the method checks show Japanese ⇄ Ryukyuan (' + rows.length + ' rows) + the Korean / Ainu note', 'Words → Check: ' + rows.length + ' Japanese ⇄ Ryukyuan rows (want 5)');

      // 6. Austronesian on the map and in the charts
      MSU.settings.set('map', Object.assign({}, mapBefore || {}, { languages: true, hex: false }));
      MSU.shell.open('map');
      await frames(3);
      MSU.map.test.reset();
      MSU.map.test.ready();
      MSU.map.test.drawNow();
      const ms = MSU.map.state();
      const anFam = MSU.data.glottolog('taga1270') ? MSU.data.glottolog('taga1270').family : '';
      const dots = IDS.filter(function (id) { return !!MSU.map.test.languageXY(id); });
      check(S, dots.length === 14 && anFam && ms.familyIds.indexOf(anFam) >= 0, 'map: all 14 as ringed Glottolog dots; Austronesian has its own colour (' + dots.length + ' dots)',
        'map: ' + dots.length + ' dots (missing ' + IDS.filter(function (id) { return dots.indexOf(id) < 0; }).join(', ') + '), Austronesian coloured ' + (ms.familyIds.indexOf(anFam) >= 0));
      if (CT) {
        MSU.shell.open('charts');
        await frames(2);
        await CT.choose('sunburst');
        const t = await CT.set({ what: 'langtree', size: 'samples', depth: 6, topN: 0, minPct: 0 });
        const an = t && t.nodes ? t.nodes.find(function (n) { return n.d === 1 && n.label === 'Austronesian'; }) : null;
        const anWords = m.words.filter(function (w) { return AN.indexOf(w.lang) >= 0; }).length;
        check(S, an && an.value === anWords, 'the language tree sunburst has Austronesian (' + nf(anWords) + ' words in ' + (an ? an.kids.length : 0) + ' lines)',
          'language tree: Austronesian ' + (an ? an.value : 'missing') + ' (want ' + anWords + ')');
      }
    } finally {
      LG.dropTemp();
      MSU.scope.set(scopeBefore);
      MSU.wordsview.test.restore(wordsBefore);
      MSU.settings.set('map', mapBefore);
      if (MSU.map && MSU.map.test) { try { MSU.map.test.reset(); } catch (e) { /* not important */ } }
      if (CT && chartsBefore) CT.restore(chartsBefore);
      MSU.shell.open('map');
      await Promise.race([LG.prologSettled(), MSU.sleep(5000)]);
    }
  }

  // ================================================================ v21: the Central African forest peoples (ASJP short lists)
  async function testForest() {
    const S = 'Forest peoples';
    const LG = MSU.langs, WD = MSU.words, C = MSU.chance;
    const G = 'Central African forest peoples';
    const IDS = ['baka', 'efe', 'bila', 'gyele', 'lese'];
    const text = (window.MSU_TESTPACKS || {})['forest_sample.json'];
    if (!check(S, !!text && !!LG.useTemp && !!C.cantTell && !!(MSU.map && MSU.map.AREAS && MSU.map.AREAS.forest) && !!(MSU.langsview && MSU.langsview.test.groupsOf),
      'forest sample + modules ready (tools\\testpacks\\forest_sample.json, real ASJP words)',
      'forest_sample.json missing (scripts\\generated\\testpacks.js) or map.js / langsview.js too old')) return;
    // 1. the catalog: five descriptions in the group, each people by its own name; no BaAka list (none with CC BY)
    const cat = LG.catalog();
    const entry = function (id) { return cat.languages.find(function (c) { return c.id === id; }); };
    const FAM = { baka: 'Atlantic-Congo', efe: 'Central Sudanic', bila: 'Atlantic-Congo', gyele: 'Atlantic-Congo', lese: 'Central Sudanic' };
    const bad = IDS.filter(function (id) {
      const c = entry(id);
      return !c || c.family !== FAM[id] || (c.groups || []).indexOf(G) < 0 || !c.people || !c.from || !c.from[0] || c.from[0].part !== 'asjp' || !(c.typing && (c.typing.replace || []).length) ||
        (c.letters || []).indexOf('ɛ') < 0 || (c.letters || []).indexOf('ŋ') < 0;
    });
    const note = (cat.groupNotes || {})[G] || '';
    const aka = cat.languages.some(function (c) { return c.id === 'aka' || c.id === 'baaka' || c.glottocode === 'akaa1240'; });
    check(S, !bad.length && /Pygmies/.test(note) && /BaAka/.test(note) && !aka && entry('lese') && entry('lese').compare === true && !/pygm/i.test(IDS.map(function (id) { return entry(id).name; }).join(' ')),
      'catalog: Baka, Efe, Bila (Mbuti), Gyele (Bagyeli) + Lese to compare - ASJP, the group "' + G + '", each people by its own name; the note says "often called Pygmies" once and why BaAka is missing',
      'catalog: wrong ' + bad.join(', ') + (note ? '' : ' - no groupNotes') + (aka ? ' - an Aka entry is there' : ''));

    // 2. Get languages: "Download all of Central African forest peoples" + the note under it
    const tabBefore = MSU.settings.get('sourcesTab'), foldBefore = MSU.settings.get('langFold');
    try {
      MSU.langsview.open();
      await frames(2);
      const grp = document.querySelector('.gl-group[data-group="' + G + '"]');
      const btn = grp ? grp.querySelector('[data-act="line"]') : null;
      const gn = grp ? grp.querySelector('.gl-groupnote') : null;
      const nAvail = IDS.filter(function (id) { return !LG.isInstalled(id); }).length;
      const rowB = MSU.langsview.test.rowEl('baka');
      check(S, !!grp && (nAvail < 2 || (!!btn && new RegExp('\\(' + nAvail + '\\)').test(btn.textContent))) && !!gn && /Pygmies/.test(gn.textContent) && !!rowB && /Spoken by: The Baka people/.test(rowB.textContent),
        'Get languages: "' + (btn ? btn.textContent : 'Download all of ' + G) + '", the note under it, and "Spoken by" on each row',
        'Get languages: group box ' + !!grp + ', button ' + (btn ? btn.textContent : 'none') + ' (want ' + nAvail + '), note ' + !!gn + ', Baka row ' + (rowB ? rowB.textContent.slice(0, 80) : 'none'));
    } finally { MSU.settings.set('sourcesTab', tabBefore || 'datasets'); MSU.settings.set('langFold', foldBefore || null); MSU.shell.open('map'); }

    // 3. the five packs, in memory
    let packs;
    try { packs = JSON.parse(text).packs; } catch (e) { packs = null; }
    if (!check(S, Array.isArray(packs) && packs.length === 5, 'sample read: ' + (packs ? packs.length : 0) + ' packs', 'forest_sample.json is broken')) return;
    packs.forEach(function (p) { const c = entry(p.id); if (c) p.language = MSU.convert.packDescription(c); }); // today's descriptions
    const problems = packs.map(function (p) { const e = MSU.convert.checkPack(p, p.id); return e ? p.id + ': ' + e : ''; }).filter(Boolean);
    const scopeBefore = MSU.scope.get(), wordsBefore = MSU.wordsview.test.options(), mapBefore = MSU.settings.get('map');
    try {
      LG.useTemp(packs);
      MSU.scope.reset();
      const m = WD.model();
      check(S, !problems.length && m && IDS.every(function (id) { return !!LG.get(id) && m.words.some(function (w) { return w.lang === id; }); }) &&
        MSU.scope.get().languages.filter(function (l) { return IDS.indexOf(l) >= 0; }).length === 5,
        '5 packs load and join the word model + the scope (' + IDS.map(function (id) { return LG.name(id) + ' ' + nf(LG.stats(id).words); }).join(', ') + ')',
        '5 packs: ' + (problems.join('; ') || IDS.filter(function (id) { return !LG.get(id); }).join(', ') + ' missing'));
      // a known word in each: eye (ASJP's own spelling: E = ɛ / a, ~ = the two letters before are one sound)
      const eye = m.concepts.find(function (c) { return c.id === '1248'; });
      const EYE = { baka: 'la', efe: 'wykkiki', bila: 'sx~o', gyele: 'ise', lese: 'uwE' };
      const got = IDS.map(function (id) { const w = eye && eye.byLang[id] && eye.byLang[id][0]; return w ? String(w.form) : '-'; });
      check(S, IDS.every(function (id, i) { return got[i] === EYE[id]; }), 'a known word in each: eye = ' + got.join(', '),
        'eye: ' + got.join(', ') + ' (want ' + IDS.map(function (id) { return EYE[id]; }).join(', ') + ')');
      // typing -> sounds + sound classes
      const TYPED = [['baka', 'nyama', 'ɲama'], ['baka', 'ngo', 'ŋgo'], ['baka', 'ŋgɔ', 'ŋgɔ'], ['efe', "a'a", 'aʔa'], ['bila', "ng'ombe", 'ŋombe'], ['bila', 'chui', 'tʃui'],
        ['gyele', 'nyɔ', 'ɲɔ'], ['lese', 'chu', 'tʃu'], ['lese', 'yɨ', 'jɨ']];
      const tw = TYPED.filter(function (x) { return WD.soundsOf(x[0], x[1]) !== x[2]; }).map(function (x) { return x[1] + ' -> ' + WD.soundsOf(x[0], x[1]) + ' (want ' + x[2] + ')'; });
      const CL = [['bila', "ng'ombe", 'NVMPV'], ['baka', 'kpɔ', 'KV'], ['lese', 'chu', 'KV'], ['gyele', 'nyɔ', 'NV']];
      const cw = CL.filter(function (x) { return WD.classify(x[0], x[1]).classes !== x[2]; }).map(function (x) { return x[1] + ' = ' + WD.classify(x[0], x[1]).classes + ' (want ' + x[2] + ')'; });
      check(S, !tw.length && !cw.length, 'typing -> sounds for ' + TYPED.length + ' words (ny = ɲ, Baka ng = ŋg, \' = ʔ, Bila ng\' = ŋ, ch = tʃ) + sound classes (ng\'ombe NVMPV, kpɔ KV)',
        'typing: ' + tw.concat(cw).slice(0, 5).join('; '));

      // 4. all five are short lists: Baka ⇄ Efe says "can't tell" (the "older forest words" idea cannot be tested with 40 words)
      const shortOk = IDS.every(function (id) { return LG.isShort(id); }) && /Baka/.test(LG.shortNote(['baka', 'efe']));
      const be = C.checkPair('baka', 'efe', { runs: 1000, seed: 1 });
      const plain = !!be.short && (be.verdict.level === 'high' || (!!be.verdict.cantTell && /^Can't tell/.test(be.verdict.text)));
      check(S, shortOk && plain, 'short lists on all 5; Baka ⇄ Efe: ' + be.observed + ' of ' + be.n + ' meanings, chance about ' + be.mean.toFixed(1) + ' - "' + be.verdict.text.slice(0, 40) + '…"',
        'short lists: ' + IDS.map(function (id) { return id + ' ' + LG.isShort(id); }).join(', ') + '; Baka - Efe verdict "' + be.verdict.text.slice(0, 60) + '" (short ' + !!be.short + ')');
      [['baka', 'efe'], ['efe', 'lese'], ['bila', 'gyele'], ['baka', 'gyele']].forEach(function (p) {
        const r = C.checkPair(p[0], p[1], { runs: 1000, seed: 1 });
        info(S, LG.name(p[0]) + ' ⇄ ' + LG.name(p[1]) + ': ' + r.observed + ' of ' + nf(r.n) + ' meanings match, chance about ' + r.mean.toFixed(1) + ' (' + Math.round(r.p * 1000) / 10 + '% of shuffles as good)' + (r.verdict.cantTell ? ' - can\'t tell (short list)' : ''));
      });
      MSU.shell.open('words');
      await frames(2);
      MSU.wordsview.test.setPair('baka', 'efe');
      await frames(3);
      const vEl = document.querySelector('.ck-verdict');
      const swEl = document.querySelector('.ck-card .short-warn');
      check(S, !!vEl && /^(Can't tell|Well above chance)/.test(vEl.textContent) && !!swEl,
        'Words → Check: Baka ⇄ Efe shows the short-list warning and "' + (vEl ? vEl.textContent.slice(0, 30) : '') + '…"', 'Words → Check: verdict "' + (vEl ? vEl.textContent.slice(0, 60) : 'none') + '", warning ' + !!swEl);

      // 5. the map: the forest area, all five as ringed dots on screen, the list, and what the DNA list really has
      MSU.settings.set('map', Object.assign({}, mapBefore || {}, { languages: true, hex: false }));
      MSU.shell.open('map');
      await frames(3);
      MSU.map.test.reset();
      MSU.map.test.ready();
      const zoomed = MSU.map.showArea('forest', false);
      MSU.map.test.drawNow();
      await frames(2);
      const ms = MSU.map.state();
      const onScreen = IDS.filter(function (id) { const p = MSU.map.test.languageXY(id); return p && p[0] >= 0 && p[0] <= ms.w && p[1] >= 0 && p[1] <= ms.h; });
      const lis = MSU.$$('#map-area-list li');
      const dnaEl = MSU.$('#map-area-dna');
      check(S, zoomed && ms.area === 'forest' && ms.k > 2 && onScreen.length === 5 && lis.length === 5 && lis.every(function (li) { return li.dataset.state === 'pack'; }) && !!dnaEl && !MSU.$('#map-area-genelang'),
        'the forest peoples\' map: zoomed in (×' + ms.k.toFixed(1) + '), all 5 languages as ringed dots on screen, the list (5 packs) + the DNA line',
        'forest map: zoomed ' + zoomed + ' (×' + ms.k.toFixed(1) + '), on screen ' + onScreen.join(', ') + ', list ' + lis.length + ', DNA line ' + !!dnaEl);
      const fs = MSU.map.forestSamples();
      info(S, fs === null ? 'DNA side: the ancient DNA samples are not downloaded on this PC' : 'DNA side: samples named for forest peoples in the ancient DNA list - ' + (Object.keys(fs).map(function (k) { return k + ' ' + fs[k]; }).join(', ') || 'none'));
      MSU.map.closeArea();

      // 6. Prolog knows them
      await Promise.race([LG.prologSettled(), MSU.sleep(5000)]);
      if (MSU.prolog && MSU.prolog.ready) {
        const a1 = await MSU.prolog.query('family(efe, F)', 3000);
        const a2 = await MSU.prolog.query('spoken_in(baka, cameroon)', 3000);
        const a3 = await MSU.prolog.query('same_family(efe, lese)', 3000);
        check(S, a1.length === 1 && MSU.trees.unquote(a1[0].F) === 'central_sudanic' && a2.length >= 1 && a3.length >= 1,
          'Prolog: family(efe, central_sudanic), spoken_in(baka, cameroon), same_family(efe, lese)',
          'Prolog: family(efe) ' + JSON.stringify(a1) + ', spoken_in(baka, cameroon) ' + a2.length + ', same_family(efe, lese) ' + a3.length);
      } else info(S, 'Prolog not ready - the forest facts not checked');

      // 7. Help says it plainly
      MSU.shell.open('help');
      MSU.help.tab('help');
      await frames(1);
      const helpText = MSU.$('#help-body').textContent;
      check(S, /forest peoples/.test(helpText) && /Pygmies/.test(helpText) && /cannot be tested/.test(helpText) && /BaAka/.test(helpText),
        'Help: the forest peoples, "often called Pygmies" once, their neighbours\' languages, why "older forest words" cannot be tested with 40 words, why BaAka is missing',
        'Help text is missing the forest peoples part');
    } finally {
      LG.dropTemp();
      MSU.scope.set(scopeBefore);
      MSU.wordsview.test.restore(wordsBefore);
      MSU.settings.set('map', mapBefore);
      if (MSU.map && MSU.map.test) { try { MSU.map.test.reset(); } catch (e) { /* not important */ } }
      MSU.shell.open('map');
      await Promise.race([LG.prologSettled(), MSU.sleep(5000)]);
    }
  }

  // ================================================================ v22: Native American languages (+ Ket to compare)
  // A sample of the 27 real packs (tools\testpacks\americas_sample.json: ASJP, Uto-Aztecan, TuLeD whole; WOLD cut) is put
  // in memory only - nothing is written to disk and your own packs stay set aside.
  async function testAmericas() {
    const S = 'Americas';
    const LG = MSU.langs, WD = MSU.words, C = MSU.chance, LV = MSU.langsview;
    const NA = 'Native North America', ME = 'Mesoamerica', SA = 'South America';
    const SUBS = {};
    SUBS[NA] = { 'Southeast + Woodlands': ['cherokee', 'seneca', 'choctaw', 'ojibwe'], 'Plains': ['lakota', 'plainscree', 'comanche'], 'Southwest': ['navajo', 'hopi', 'yaqui'],
      'Arctic + Northwest Coast': ['inuktitut', 'tlingit'], 'Dene-Yeniseian (to compare)': ['ket'] };
    SUBS[ME] = { 'Maya': ['yucatec', 'kiche', 'chorti', 'qeqchi', 'tzotzil'], 'Otomanguean': ['otomi'] };
    SUBS[SA] = { 'Andes': ['quechua', 'imbabura', 'aymara', 'mapudungun'], 'Amazon + Chaco': ['guarani', 'kalina', 'hup', 'wichi'] };
    const REG = [NA, ME, SA];
    const idsOf = function (r) { return Object.keys(SUBS[r]).reduce(function (a, k) { return a.concat(SUBS[r][k]); }, []); };
    const IDS = REG.reduce(function (a, r) { return a.concat(idsOf(r)); }, []);
    const WOLD = ['yaqui', 'qeqchi', 'tzotzil', 'otomi', 'imbabura', 'mapudungun', 'kalina', 'hup', 'wichi'];
    const text = (window.MSU_TESTPACKS || {})['americas_sample.json'];
    const AR = MSU.map && MSU.map.AREAS;
    if (!check(S, !!text && !!LG.useTemp && !!C.cantTell && !!(AR && AR.north_america && AR.mesoamerica && AR.south_america && MSU.map.areaSamples) && !!(LV && LV.test.groupsOf && LV.test.splitGroup),
      'Americas sample + modules ready (tools\\testpacks\\americas_sample.json, real ASJP, Uto-Aztecan, TuLeD + WOLD words)',
      'americas_sample.json missing (scripts\\generated\\testpacks.js) or map.js / langsview.js too old')) return;

    // 1. the catalog: 27 packs in three regions with sub-groups, each by its own language name; Ket to compare
    const cat = LG.catalog();
    const entry = function (id) { return cat.languages.find(function (c) { return c.id === id; }); };
    const bad = [];
    REG.forEach(function (r) {
      Object.keys(SUBS[r]).forEach(function (sg) {
        SUBS[r][sg].forEach(function (id) {
          const c = entry(id);
          if (!c || (c.groups || []).indexOf(r + ' › ' + sg) < 0 || !c.people || !c.from || !c.from.length || !(c.typing && (c.typing.replace || []).length) || !c.place) bad.push(id);
          else if (WOLD.indexOf(id) >= 0 && !c.from.some(function (f) { return f.part === 'wold' && f.primary && f.borrowings && f.ipa === 'segments'; })) bad.push(id + ' (WOLD)');
        });
      });
    });
    const ket = entry('ket') || {};
    const notes = cat.groupNotes || {};
    const parts = cat.parts || {};
    const partsOk = ['utoaztecan', 'tuled'].every(function (k) { return parts[k] && parts[k].licence === 'CC BY 4.0' && parts[k].citation; });
    const ute = ['hopi', 'comanche'].every(function (id) { const c = entry(id); return c && c.from[0].part === 'utoaztecan' && c.family === 'Uto-Aztecan'; });
    const names = IDS.map(function (id) { return (entry(id) || {}).name || ''; }).join(' ');
    check(S, !bad.length && IDS.length === 27 && ket.compare === true && ket.family === 'Yeniseian' && REG.every(function (r) { return !!notes[r]; }) &&
        /proposal/.test(notes[NA + ' › Dene-Yeniseian (to compare)'] || '') && partsOk && ute && (entry('guarani') || {}).from[0].part === 'tuled' && !/Indian/.test(names),
      'catalog: 27 packs in 3 regions (Native North America 13, Mesoamerica 6, South America 8) with their sub-groups, each by its own language name; Ket (Yeniseian) to compare; new lists Uto-Aztecan + TuLeD (CC BY 4.0)',
      'catalog: wrong ' + bad.join(', ') + (ket.compare ? '' : ' - Ket not compare') + (partsOk ? '' : ' - parts utoaztecan / tuled') + (ute ? '' : ' - Hopi / Comanche lists'));

    // 2. Get languages: one box per region, "Download all of <region>" + a button per sub-group; Classical Nahuatl "here already"
    const tabBefore = MSU.settings.get('sourcesTab'), foldBefore = MSU.settings.get('langFold');
    try {
      LV.open();
      await frames(2);
      const groups = LV.test.groupsOf(LV.test.entries());
      const sp = LV.test.splitGroup(NA + ' › Plains');
      const probs = [];
      const btnTexts = [];
      REG.forEach(function (r) {
        const G = groups.find(function (g) { return g.name === r; });
        const box = document.querySelector('.gl-group[data-group="' + r + '"]');
        const want = idsOf(r);
        const nAvail = want.filter(function (id) { return !LG.isInstalled(id); }).length;
        const btn = box ? box.querySelector('[data-act="line"]') : null;
        const subEls = box ? box.querySelectorAll('.gl-sub') : [];
        if (!G || G.subs.map(function (x) { return x.name; }).join('|') !== Object.keys(SUBS[r]).join('|')) probs.push(r + ': sub-groups ' + (G ? G.subs.map(function (x) { return x.name; }).join(', ') : 'none'));
        if (G && want.some(function (id) { return !G.list.some(function (e) { return e.id === id; }); })) probs.push(r + ': languages missing');
        if (!box || subEls.length !== Object.keys(SUBS[r]).length) probs.push(r + ': box ' + !!box + ', sub rows ' + subEls.length);
        if (nAvail >= 2 && !(btn && new RegExp('\\(' + nAvail + '\\)').test(btn.textContent))) probs.push(r + ': button ' + (btn ? btn.textContent : 'none') + ' (want ' + nAvail + ')');
        if (btn) btnTexts.push(btn.textContent);
      });
      const meBox = document.querySelector('.gl-group[data-group="' + ME + '"]');
      const ketBtn = document.querySelector('.gl-sub[data-sub="' + NA + ' › Dene-Yeniseian (to compare)"]');
      check(S, !probs.length && sp[0] === NA && sp[1] === 'Plains' && !!meBox && /here already: Classical Nahuatl/.test(meBox.textContent) && !!ketBtn && /proposal/.test(ketBtn.textContent),
        'Get languages: ' + btnTexts.join(', ') + ' + a button per sub-group (5, 2, 2); Mesoamerica says "here already: Classical Nahuatl"; Ket\'s sub-group says it is a proposal',
        'Get languages: ' + (probs.join('; ') || 'Classical Nahuatl / Ket note missing'));
    } finally { MSU.settings.set('sourcesTab', tabBefore || 'datasets'); MSU.settings.set('langFold', foldBefore || null); MSU.shell.open('map'); }

    // 3. the 27 packs, in memory
    let packs;
    try { packs = JSON.parse(text).packs; } catch (e) { packs = null; }
    if (!check(S, Array.isArray(packs) && packs.length === 27, 'sample read: ' + (packs ? packs.length : 0) + ' packs', 'americas_sample.json is broken')) return;
    packs.forEach(function (p) { const c = entry(p.id); if (c) p.language = MSU.convert.packDescription(c); }); // today's descriptions
    const problems = packs.map(function (p) { const e = MSU.convert.checkPack(p, p.id); return e ? p.id + ': ' + e : ''; }).filter(Boolean);
    const scopeBefore = MSU.scope.get(), wordsBefore = MSU.wordsview.test.options(), mapBefore = MSU.settings.get('map'), helpBefore = MSU.settings.get('help');
    try {
      LG.useTemp(packs);
      MSU.scope.reset();
      const m = WD.model();
      check(S, !problems.length && m && IDS.every(function (id) { return !!LG.get(id) && m.words.some(function (w) { return w.lang === id; }); }) &&
        MSU.scope.get().languages.filter(function (l) { return IDS.indexOf(l) >= 0; }).length === 27,
        '27 packs load and join the word model + the scope (' + IDS.map(function (id) { return LG.name(id) + ' ' + nf(LG.stats(id).words); }).join(', ') + ')',
        '27 packs: ' + (problems.join('; ') || IDS.filter(function (id) { return !LG.get(id); }).join(', ') + ' missing'));
      // a known word in each: WATER (every one of the 27 lists has it; ASJP's own spelling where it is ASJP)
      const WATER = { cherokee: 'ama', seneca: 'hnekano', choctaw: 'oka', ojibwe: 'nebe', lakota: 'mni', plainscree: 'nipiy', comanche: 'paa', navajo: 'to', hopi: 'páahɨ', yaqui: 'ba’am',
        inuktitut: 'imaq', tlingit: 'hen', ket: 'uL', yucatec: 'ha7', kiche: 'xa7', chorti: 'ha7', qeqchi: 'ha’', tzotzil: "vo'", otomi: 'dehe', quechua: 'unu', imbabura: 'yaku', aymara: 'uma',
        mapudungun: 'ko', guarani: 'ɨ', kalina: 'tuna', hup: 'děh', wichi: 'inot' };
      const wc = m.byKey.get('c948');
      const got = IDS.map(function (id) { const w = wc && wc.byLang[id] && wc.byLang[id][0]; return w ? String(w.form).normalize('NFC') : '-'; });
      const wrongW = IDS.filter(function (id, i) { return got[i] !== WATER[id].normalize('NFC'); });
      const nah = wc && wc.byLang.nahuatl && wc.byLang.nahuatl[0];
      check(S, !wrongW.length && !!nah, 'a known word in each: water = ' + got.join(', ') + ' (+ Classical Nahuatl ' + (nah ? nah.form : '?') + ', built in)',
        'water: ' + wrongW.map(function (id) { return id + ' ' + got[IDS.indexOf(id)] + ' (want ' + WATER[id] + ')'; }).join(', ') + (nah ? '' : ' - no Nahuatl water'));
      // typing -> sounds + sound classes (Lakota, Navajo, Tlingit, the Maya languages, Quechua / Aymara, Guaraní, Mapudungun, Ojibwe, Cree, Hopi)
      const TYPED = [['lakota', 'čhaŋ', 'tʃʰaŋ'], ['lakota', "k'ó", 'kʼó'], ['lakota', "wa'a", 'waʔa'], ['navajo', 'łid', 'ɬid'], ['navajo', 'jí', 'dʒí'], ['tlingit', 'x̱áat', 'χáat'],
        ['yucatec', "ja'", 'haʔ'], ['yucatec', "b'aalam", 'ɓaalam'], ['kiche', 'jun', 'χun'], ['qeqchi', "tz'i'", 'tsʼiʔ'], ['quechua', 'chhaka', 'tʃʰaka'], ['quechua', "q'ara", 'qʼara'],
        ['quechua', 'llaqta', 'ʎaqta'], ['aymara', 'jäqi', 'haːqi'], ['guarani', 'ỹ', 'ɨ̃'], ['guarani', "ka'a", 'kaʔa'], ['guarani', 'mbokaja', 'mbokadʒa'], ['mapudungun', 'trülke', 'ʈʂɨlke'],
        ['ojibwe', 'zhaawan', 'ʒaawan'], ['plainscree', 'nîpiy', 'niːpij'], ['hopi', 'kööng', 'køøŋ'], ['seneca', "o'gä", 'oʔgæ']];
      const tw = TYPED.filter(function (x) { return WD.soundsOf(x[0], x[1]) !== x[2].normalize('NFC'); }).map(function (x) { return x[0] + ' ' + x[1] + ' -> ' + WD.soundsOf(x[0], x[1]) + ' (want ' + x[2] + ')'; });
      const CL = [['yucatec', "k'iin", 'KVN'], ['quechua', 'unu', 'VNV'], ['navajo', 'łid', 'RVT'], ['guarani', "ka'a", 'KVHV']];
      const cw = CL.filter(function (x) { return WD.classify(x[0], x[1]).classes !== x[2]; }).map(function (x) { return x[1] + ' = ' + WD.classify(x[0], x[1]).classes + ' (want ' + x[2] + ')'; });
      check(S, !tw.length && !cw.length, 'typing -> sounds for ' + TYPED.length + ' words (Lakota č ȟ + ejectives, Navajo ł j, Tlingit x̱, Maya j b\' tz\', Quechua q\' chh ll, Aymara ä, Guaraní ỹ + the puso, Mapudungun tr ü) + sound classes (k\'iin KVN, ka\'a KVHV)',
        'typing: ' + tw.concat(cw).slice(0, 5).join('; '));

      // 4. short lists + the honest verdicts: Navajo ⇄ Ket can't tell; Classical Nahuatl ⇄ Hopi on the same 121-meaning list
      const ASJPONLY = ['cherokee', 'seneca', 'choctaw', 'ojibwe', 'lakota', 'plainscree', 'navajo', 'inuktitut', 'tlingit', 'ket', 'yucatec', 'quechua', 'aymara'];
      const shortOk = ASJPONLY.every(function (id) { return LG.isShort(id); }) && WOLD.every(function (id) { return !LG.isShort(id); }) && !LG.isShort('hopi') && !LG.isShort('guarani');
      const nk = C.checkPair('navajo', 'ket', { runs: 1000, seed: 1 });
      const plain = !!nk.short && (nk.verdict.level === 'high' || (!!nk.verdict.cantTell && /^Can't tell/.test(nk.verdict.text)));
      const nh = C.checkPair('nahuatl', 'hopi', { runs: 1000, seed: 1 });
      check(S, shortOk && plain && !nh.short && nh.n >= 100,
        'short lists: the 13 ASJP-only packs (not the WOLD, Uto-Aztecan or TuLeD ones); Navajo ⇄ Ket: ' + nk.observed + ' of ' + nk.n + ' meanings, chance about ' + nk.mean.toFixed(1) + ' - "' + nk.verdict.text.slice(0, 40) + '…"; Classical Nahuatl ⇄ Hopi compares ' + nh.n + ' meanings (no short-list warning)',
        'short lists: ' + ASJPONLY.concat(WOLD).filter(function (id) { return LG.isShort(id) !== (ASJPONLY.indexOf(id) >= 0); }).join(', ') + '; Navajo - Ket "' + nk.verdict.text.slice(0, 60) + '" (short ' + !!nk.short + '); Nahuatl - Hopi ' + nh.n + ' meanings, short ' + !!nh.short);
      [['nahuatl', 'hopi'], ['nahuatl', 'comanche'], ['hopi', 'comanche'], ['navajo', 'ket'], ['tlingit', 'ket'], ['navajo', 'tlingit'], ['quechua', 'aymara'], ['yucatec', 'kiche']].forEach(function (p) {
        const r = C.checkPair(p[0], p[1], { runs: 1000, seed: 1 });
        info(S, LG.name(p[0]) + ' ⇄ ' + LG.name(p[1]) + ': ' + r.observed + ' of ' + nf(r.n) + ' meanings match, chance about ' + r.mean.toFixed(1) + ' (' + Math.round(r.p * 1000) / 10 + '% of shuffles as good)' + (r.verdict.cantTell ? ' - can\'t tell (short list)' : ''));
      });
      MSU.shell.open('words');
      await frames(2);
      MSU.wordsview.test.setPair('navajo', 'ket');
      await frames(3);
      const vEl = document.querySelector('.ck-verdict');
      const swEl = document.querySelector('.ck-card .short-warn');
      check(S, !!vEl && /^(Can't tell|Well above chance)/.test(vEl.textContent) && !!swEl,
        'Words → Check: Navajo ⇄ Ket shows the short-list warning and "' + (vEl ? vEl.textContent.slice(0, 30) : '') + '…"', 'Words → Check: verdict "' + (vEl ? vEl.textContent.slice(0, 60) : 'none') + '", warning ' + !!swEl);

      // 5. WOLD's loanword labels: the Spanish loans (Q'eqchi' b'aak "cow" from vaca) and the others
      const qw = m.words.filter(function (w) { return w.lang === 'qeqchi'; });
      const qSp = qw.filter(function (w) { return WD.isBorrowed(w) && /^Spanish\b/.test(String(w.borrowedFrom || '')); });
      const cow = qw.find(function (w) { return (w.concepticon === '1007' || /^cow$/i.test(String(w.concept || ''))) && /vaca/.test(String(w.borrowedFrom || '')); });
      const spBy = WOLD.map(function (id) { return id + ' ' + m.words.filter(function (w) { return w.lang === id && /^Spanish\b/.test(String(w.borrowedFrom || '')); }).length; });
      check(S, qSp.length >= 20 && !!cow && /^Spanish: vaca/.test(cow.borrowedFrom) && WD.isBorrowed(cow),
        'WOLD loanword labels: Q\'eqchi\' has ' + qSp.length + ' words borrowed from Spanish in the sample, e.g. ' + (cow ? cow.form + ' (cow) from "' + cow.borrowedFrom + '"' : '-') + ' (Spanish loans per WOLD list: ' + spBy.join(', ') + ')',
        'Q\'eqchi\' Spanish loans: ' + qSp.length + ', cow ' + (cow ? cow.form + ' / ' + cow.borrowedFrom + ' / borrowed ' + WD.isBorrowed(cow) : 'missing'));

      // 6. the map: each region zoomed, its languages as ringed dots on screen (Ket is in Siberia: listed, not on screen), the DNA line
      MSU.settings.set('map', Object.assign({}, mapBefore || {}, { languages: true, hex: false }));
      MSU.shell.open('map');
      await frames(3);
      const areaOut = [], areaBad = [];
      for (const A of [['north_america', NA, 13], ['mesoamerica', ME, 7], ['south_america', SA, 8]]) {
        MSU.map.test.reset();
        MSU.map.test.ready();
        const zoomed = MSU.map.showArea(A[0], false);
        MSU.map.test.drawNow();
        await frames(2);
        const ms = MSU.map.state();
        const lis = MSU.$$('#map-area-list li');
        const listIds = lis.map(function (li) { return li.dataset.lang; });
        const onMapIds = listIds.filter(function (id) { const d = LG.get(id) || entry(id) || {}; return !d.compare; });
        const onScreen = onMapIds.filter(function (id) { const p = MSU.map.test.languageXY(id); return p && p[0] >= 0 && p[0] <= ms.w && p[1] >= 0 && p[1] <= ms.h; });
        const dnaEl = MSU.$('#map-area-dna');
        const ok = zoomed && ms.area === A[0] && ms.k > 1.5 && lis.length === A[2] && onScreen.length === onMapIds.length && !!dnaEl && (A[0] !== 'mesoamerica' || listIds.indexOf('nahuatl') >= 0) &&
          (A[0] !== 'north_america' || (listIds.indexOf('ket') >= 0 && onMapIds.indexOf('ket') < 0));
        areaOut.push(A[1] + ' ×' + ms.k.toFixed(1) + ' ' + lis.length + ' languages');
        if (!ok) areaBad.push(A[1] + ': zoomed ' + zoomed + ' ×' + ms.k.toFixed(1) + ', list ' + lis.length + ' (want ' + A[2] + '), on screen ' + onScreen.length + ' of ' + onMapIds.length + ', DNA line ' + !!dnaEl);
        // the DNA line = a plain count of the ancient DNA list inside the box (checked again here, another way)
        const x = MSU.map.areaSamples(A[0]);
        const set = MSU.data.get('aadr');
        if (x && set) {
          const box = MSU.map.AREAS[A[0]].box, ci = function (c) { return set.columns.indexOf(c); };
          let inside = 0;
          set.rows.forEach(function (r) { const la = r[ci('lat')], lo = r[ci('lon')]; if (la !== null && lo !== null && la !== '' && lo !== '' && +lo >= box[0] && +lo <= box[2] && +la >= box[1] && +la <= box[3]) inside++; });
          const sum = function (h) { return Object.keys(h).reduce(function (t, k) { return t + h[k]; }, 0); };
          const fine = x.ancient.n + x.modern.n + x.noDate === inside && sum(x.ancient.y) === x.ancient.ny && x.ancient.ny <= x.ancient.n && sum(x.modern.mt) === x.modern.nmt &&
            dnaEl && dnaEl.textContent.indexOf(nf(x.ancient.n) + ' ancient samples') >= 0;
          if (!fine) areaBad.push(A[1] + ' DNA: ' + (x.ancient.n + x.modern.n + x.noDate) + ' counted vs ' + inside + ' in the box; line "' + (dnaEl ? dnaEl.textContent.slice(0, 80) : '') + '"');
          info(S, A[1] + ' - ' + MSU.map.areaDnaText(A[0]).replace(/^DNA in this box \([^)]*\): /, '').replace(/\. Genes and languages.*$/, ''));
        } else info(S, A[1] + ': the ancient DNA samples are not downloaded on this PC - DNA line not checked');
        MSU.map.closeArea();
      }
      check(S, !areaBad.length, 'the three region maps: ' + areaOut.join('; ') + ' - every language a ringed dot on screen (Ket listed, in Siberia), the DNA line = a count of the ancient DNA list in the box',
        'region maps: ' + areaBad.join('; '));

      // 7. Prolog knows them
      await Promise.race([LG.prologSettled(), MSU.sleep(5000)]);
      if (MSU.prolog && MSU.prolog.ready) {
        const a1 = await MSU.prolog.query('family(navajo, F)', 3000);
        const a2 = await MSU.prolog.query('same_family(nahuatl, hopi)', 3000);
        const a3 = await MSU.prolog.query('spoken_in(ket, russia)', 3000);
        const a4 = await MSU.prolog.query('same_family(navajo, ket)', 3000);
        check(S, a1.length === 1 && MSU.trees.unquote(a1[0].F) === 'athabaskan_eyak_tlingit' && a2.length >= 1 && a3.length >= 1 && a4.length === 0,
          'Prolog: family(navajo, athabaskan_eyak_tlingit), same_family(nahuatl, hopi), spoken_in(ket, russia); same_family(navajo, ket) = no (a proposal is not a family)',
          'Prolog: family(navajo) ' + JSON.stringify(a1) + ', same_family(nahuatl, hopi) ' + a2.length + ', spoken_in(ket, russia) ' + a3.length + ', same_family(navajo, ket) ' + a4.length);
      } else info(S, 'Prolog not ready - the Native American facts not checked');

      // 8. Help says it plainly: "oldest written with a word list" (never "the oldest language"), the three regions, Dene-Yeniseian, the loanwords
      MSU.shell.open('help');
      MSU.help.tab('help');
      await frames(1);
      const helpText = MSU.$('#help-body').textContent;
      check(S, /oldest written Native American language with a real word list/.test(helpText) && /no living language is older than another/.test(helpText) && !/Nahuatl is the oldest language/.test(helpText) &&
          REG.every(function (r) { return helpText.indexOf(r) >= 0; }) && /Dene-Yeniseian/.test(helpText) && /proposal/.test(helpText) && /from Spanish/.test(helpText) && /Can't tell/.test(helpText),
        'Help: the three regions, "the oldest written Native American language with a real word list" (not "the oldest language"), short lists say "Can\'t tell", WOLD\'s Spanish loans, Dene-Yeniseian is a proposal',
        'Help text is missing part of the Native American languages');
    } finally {
      LG.dropTemp();
      MSU.scope.set(scopeBefore);
      MSU.wordsview.test.restore(wordsBefore);
      MSU.settings.set('map', mapBefore);
      MSU.settings.set('help', helpBefore || null);
      if (MSU.map && MSU.map.test) { try { MSU.map.closeArea(); MSU.map.test.reset(); } catch (e) { /* not important */ } }
      MSU.shell.open('map');
      await Promise.race([LG.prologSettled(), MSU.sleep(5000)]);
    }
  }

  // ================================================================ v20: the website address (Cook'N-IT team on GitHub) + "movedTo"
  async function testSiteAddress() {
    const S = 'Website address';
    const LG = MSU.langs;
    if (!check(S, !!LG.movedTarget && !!LG.baseSiteUrl, 'langs.js has the v20 address code (movedTarget, baseSiteUrl)', 'langs.js too old (no movedTarget)')) return;
    check(S, LG.DEFAULT_SITE === 'https://cookn-it.github.io/meestoryu/packs/',
      'default packs address = ' + LG.DEFAULT_SITE + ' (the Cook\'N-IT team account)', 'default packs address is ' + LG.DEFAULT_SITE + ' (want https://cookn-it.github.io/meestoryu/packs/)');
    // movedTo rules: https only, a real address, not the same site
    const refuse = function (to, from) { try { LG.movedTarget(to, from); return ''; } catch (e) { return String(e && e.message || e); } };
    const A = 'https://a.selftest.invalid/packs/', B = 'https://b.selftest.invalid/packs/', C = 'https://c.selftest.invalid/packs/';
    check(S, LG.movedTarget('https://b.selftest.invalid/packs', A) === B && LG.movedTarget(B + 'packs.json', A) === B && /https/.test(refuse('http://b.selftest.invalid/packs/', A)) && /same/.test(refuse(A, A)) && !!refuse('', A),
      'movedTo: https:// only, packs.json / missing / cut off, never the same site', 'movedTo rules: http "' + refuse('http://b.selftest.invalid/packs/', A) + '", same "' + refuse(A, A) + '"');
    const srcBefore = MSU.settings.get('languages'), fetchBefore = MSU.host.fetchText;
    const asked = [];
    const index = function (extra) { return JSON.stringify(Object.assign({ format: 'meestory-packs', formatVersion: 1, packs: [] }, extra)); };
    try {
      // 1. A says moved to B -> B's list is used, and A -> B is remembered
      MSU.host.fetchText = async function (id, url) {
        asked.push(url);
        if (url === A + 'packs.json') return index({ movedTo: B });
        if (url === B + 'packs.json') return index({ packs: [{ id: 'msu_testlang', file: 'msu_testlang.json' }] });
        if (url === C + 'packs.json') return index({ movedTo: A });
        throw new Error('the self test has no file for ' + url);
      };
      LG.setSource({ from: 'site', site: A });
      const idx = await LG.siteIndex(true);
      const mv = (MSU.settings.get('languages') || {}).moved || {};
      check(S, idx.url === B && idx.movedFrom === A && idx.packs.length === 1 && mv.from === A && mv.to === B && LG.siteUrl() === B && asked.join(' ') === A + 'packs.json ' + B + 'packs.json',
        'a site that moved: its packs.json "movedTo" is followed once, the new list is used and the new address remembered',
        'moved: url ' + idx.url + ', from ' + idx.movedFrom + ', remembered ' + JSON.stringify(mv) + ', siteUrl ' + LG.siteUrl() + ', asked ' + asked.join(' | '));
      // 2. next time it asks B straight away
      asked.length = 0;
      await LG.siteIndex(true);
      check(S, asked.length === 1 && asked[0] === B + 'packs.json', 'next time the new address is asked straight away', 'asked ' + asked.join(' | '));
      // 3. a second move = an error, not a loop (C -> A -> B)
      asked.length = 0;
      LG.setSource({ site: C });
      let twice = '';
      try { await LG.siteIndex(true); } catch (e) { twice = String(e && e.message || e); }
      check(S, /moved again/.test(twice) && asked.length === 2, 'a second move stops with a message (no loop): "' + twice.slice(0, 70) + '…"', 'second move: "' + twice + '", asked ' + asked.join(' | '));
      // 4. a typed-in address that is not the moved one is used as typed
      asked.length = 0;
      LG.setSource({ site: B });
      await LG.siteIndex(true);
      check(S, asked.length === 1 && asked[0] === B + 'packs.json', 'a typed-in packs address still wins', 'asked ' + asked.join(' | '));
    } finally {
      MSU.host.fetchText = fetchBefore;
      MSU.settings.set('languages', srcBefore === undefined ? null : srcBefore);
      LG.setSource({});
    }
  }

  // ================================================================ v19: more Nigerian languages (Phase 2 done)
  async function testNigeria() {
    const S = 'Nigeria';
    const LG = MSU.langs, WD = MSU.words, C = MSU.chance;
    const IDS = ['kanuri', 'efik', 'tiv', 'izon', 'fulfulde', 'edo'];
    const ASJP = ['efik', 'tiv', 'izon', 'fulfulde', 'edo'];
    const NG = ['yoruba', 'igbo', 'hausa'].concat(IDS);
    const text = (window.MSU_TESTPACKS || {})['nigeria_sample.json'];
    if (!check(S, !!text && !!LG.useTemp && !!C.cantTell && !!(MSU.map && MSU.map.showArea) && !!(MSU.connections && MSU.connections.WEST_AFRICA) && !!(MSU.langsview && MSU.langsview.test.groupsOf),
      'Nigeria sample + modules ready (tools\\testpacks\\nigeria_sample.json, real WOLD + ASJP words)',
      'nigeria_sample.json missing (scripts\\generated\\testpacks.js) or chance.js / map.js / connections.js / langsview.js too old')) return;
    // 1. the catalog: six descriptions, all in the group "Nigeria"
    const cat = LG.catalog();
    const entry = function (id) { return cat.languages.find(function (c) { return c.id === id; }); };
    const FAM = { kanuri: 'Saharan', izon: 'Ijoid' };
    const bad = IDS.filter(function (id) {
      const c = entry(id);
      if (!c || c.family !== (FAM[id] || 'Atlantic-Congo') || (c.countries || []).indexOf('nigeria') < 0 || (c.groups || []).indexOf('Nigeria') < 0 || !c.typing || !(c.typing.replace || []).length) return true;
      if (id === 'kanuri') return !(c.from || []).some(function (f) { return f.part === 'wold' && f.primary && f.borrowings; }) || c.words.spellingFrom.indexOf('wold') < 0;
      return !c.from || !c.from[0] || c.from[0].part !== 'asjp';
    });
    check(S, !bad.length, 'catalog: Kanuri (WOLD + its loanword labels, Saharan), Efik, Tiv, Fulfulde, Edo (ASJP, Atlantic-Congo), Izon (ASJP, Ijoid) - all in the group "Nigeria"',
      'catalog entries wrong: ' + bad.join(', '));
    const WANT = { efik: 'ñọịụ́̀', tiv: '́̀', izon: 'ẹọịụ́̀', fulfulde: 'ɓɗŋƴ', edo: 'ẹọ', kanuri: 'ǝ' };
    const missL = [];
    Object.keys(WANT).forEach(function (id) { const have = ((entry(id) || {}).letters || []).join(''); Array.from(WANT[id]).forEach(function (ch) { if (have.indexOf(ch) < 0) missL.push(id + ' ' + ch); }); });
    check(S, !missL.length, 'letter buttons: Efik ñ ọ ị ụ + tone marks, Tiv tone marks, Izon ẹ ọ ị ụ + tone marks, Fulfulde ɓ ɗ ŋ ƴ, Edo ẹ ọ, Kanuri ǝ', 'letter buttons missing: ' + missL.join(', '));

    // 2. Get languages: "Download all of Nigeria" (+ the built-in Nigerian languages named with it)
    const tabBefore = MSU.settings.get('sourcesTab'), foldBefore = MSU.settings.get('langFold');
    try {
      MSU.langsview.open();
      await frames(2);
      const G = MSU.langsview.test.groupsOf(MSU.langsview.test.entries()).find(function (g) { return g.name === 'Nigeria'; });
      const gIds = G ? G.list.map(function (e) { return e.id; }) : [];
      const grp = document.querySelector('.gl-group[data-group="Nigeria"]');
      const btn = grp ? grp.querySelector('[data-act="line"]') : null;
      const nAvail = IDS.filter(function (id) { return !LG.isInstalled(id); }).length;
      check(S, NG.every(function (id) { return gIds.indexOf(id) >= 0; }) && !!grp && (nAvail < 2 || (!!btn && new RegExp('\\(' + nAvail + '\\)').test(btn.textContent))) && /Yoruba/.test(grp.textContent),
        'Get languages: "' + (btn ? btn.textContent : 'Download all of Nigeria') + '" (' + gIds.length + ' Nigerian languages, Yoruba, Igbo, Hausa built in)',
        'Get languages: group Nigeria ' + gIds.join(', ') + ', box ' + !!grp + ', button ' + (btn ? btn.textContent : 'none') + ' (want ' + nAvail + ')');
    } finally { MSU.settings.set('sourcesTab', tabBefore || 'datasets'); MSU.settings.set('langFold', foldBefore || null); MSU.shell.open('map'); }

    // 3. the six packs, in memory
    let packs;
    try { packs = JSON.parse(text).packs; } catch (e) { packs = null; }
    if (!check(S, Array.isArray(packs) && packs.length === 6, 'sample read: ' + (packs ? packs.length : 0) + ' packs', 'nigeria_sample.json is broken')) return;
    packs.forEach(function (p) { const c = entry(p.id); if (c) p.language = MSU.convert.packDescription(c); }); // today's descriptions (typing rules, letters)
    const problems = packs.map(function (p) { const e = MSU.convert.checkPack(p, p.id); return e ? p.id + ': ' + e : ''; }).filter(Boolean);
    const scopeBefore = MSU.scope.get(), wordsBefore = MSU.wordsview.test.options(), mapBefore = MSU.settings.get('map'), helpBefore = MSU.settings.get('help');
    const CT = MSU.charts && MSU.charts.test, chartsBefore = CT ? CT.state() : null;
    try {
      LG.useTemp(packs);
      MSU.scope.reset();
      const m = WD.model();
      check(S, !problems.length && m && IDS.every(function (id) { return !!LG.get(id) && m.words.some(function (w) { return w.lang === id; }); }) &&
        MSU.scope.get().languages.filter(function (l) { return IDS.indexOf(l) >= 0; }).length === 6,
        '6 packs load and join the word model + the scope (' + IDS.map(function (id) { return LG.name(id) + ' ' + nf(LG.stats(id).words); }).join(', ') + ')',
        '6 packs: ' + (problems.join('; ') || IDS.filter(function (id) { return !LG.get(id); }).join(', ') + ' missing'));
      // a known word in each: eye (ASJP's own spelling for the ASJP lists: 5 = ɲ, S = ʃ)
      const eye = m.concepts.find(function (c) { return c.id === '1248'; });
      const EYE = { kanuri: 'shîm', efik: '5in', tiv: 'Sie', izon: 'toru', fulfulde: 'holde', edo: 'aro' };
      const got = IDS.map(function (id) { const w = eye && eye.byLang[id] && eye.byLang[id][0]; return w ? String(w.form).normalize('NFC') : '-'; });
      check(S, IDS.every(function (id, i) { return got[i] === EYE[id].normalize('NFC'); }), 'a known word in each: eye = ' + got.join(', '),
        'eye: ' + got.join(', ') + ' (want ' + IDS.map(function (id) { return EYE[id]; }).join(', ') + ')');
      // typing -> sounds + sound classes
      const TYPED = [['kanuri', 'shim', 'ʃim'], ['kanuri', 'cidi', 'tʃidi'], ['kanuri', 'yâ', 'jâ'], ['efik', 'ñkpọ', 'ŋkpɔ'], ['efik', 'enyịn', 'eɲɪn'], ['tiv', 'ishe', 'iʃe'], ['tiv', 'ichegh', 'itʃeɣ'],
        ['izon', 'bẹrẹ', 'bɛrɛ'], ['izon', 'tọbọu', 'tɔbɔu'], ['fulfulde', 'ƴiiƴam', 'ʔjiiʔjam'], ['fulfulde', 'cuuɗi', 'tʃuuɗi'], ['fulfulde', 'ñiiɓre', 'ɲiiɓre'], ['edo', 'ẹvbọ', 'ɛʋɔ'], ['edo', 'okhuo', 'oxuo']];
      const tw = TYPED.filter(function (x) { return WD.soundsOf(x[0], x[1]) !== x[2]; }).map(function (x) { return x[1] + ' -> ' + WD.soundsOf(x[0], x[1]) + ' (want ' + x[2] + ')'; });
      const CL = [['fulfulde', 'ɓiɗɗo', 'PVTV'], ['efik', 'ñkpọ', 'NKV'], ['edo', 'ẹvbọ', 'VWV'], ['kanuri', 'cidi', 'KVTV']];
      const cw = CL.filter(function (x) { return WD.classify(x[0], x[1]).classes !== x[2]; }).map(function (x) { return x[1] + ' = ' + WD.classify(x[0], x[1]).classes + ' (want ' + x[2] + ')'; });
      check(S, !tw.length && !cw.length, 'typing -> sounds for ' + TYPED.length + ' words (Kanuri c = tʃ, Efik ñ = ŋ, ọ = ɔ, Tiv gh = ɣ, Izon ẹ = ɛ, Fulfulde ƴ = ʔj, Edo vb = ʋ) + sound classes (ɓiɗɗo PVTV, ñkpọ NKV, ẹvbọ VWV)',
        'typing: ' + tw.concat(cw).slice(0, 5).join('; '));

      // 4. short lists: the ASJP five are short, Kanuri is not; a short pair says "can't tell" unless it is far above chance
      const shortOk = ASJP.every(function (id) { return LG.isShort(id); }) && !LG.isShort('kanuri') && /Edo \(Bini\)/.test(LG.shortNote(['yoruba', 'edo']));
      const ye = C.checkPair('yoruba', 'edo', { runs: 1000, seed: 1 });
      const plain = !!ye.short && (ye.verdict.level === 'high' || (!!ye.verdict.cantTell && /^Can't tell/.test(ye.verdict.text)));
      check(S, shortOk && plain, 'short-list warning on the 5 ASJP packs (not Kanuri); Yoruba - Edo: ' + ye.observed + ' of ' + ye.n + ' meanings, chance about ' + ye.mean.toFixed(1) + ' - "' + ye.verdict.text.slice(0, 40) + '…"',
        'short lists: ' + ASJP.map(function (id) { return id + ' ' + LG.isShort(id); }).join(', ') + ', kanuri ' + LG.isShort('kanuri') + '; Yoruba - Edo verdict "' + ye.verdict.text.slice(0, 60) + '" (short ' + !!ye.short + ')');
      [['hausa', 'kanuri'], ['yoruba', 'edo'], ['yoruba', 'efik'], ['igbo', 'edo']].forEach(function (p) {
        const r = C.checkPair(p[0], p[1], { runs: 1000, seed: 1 });
        info(S, LG.name(p[0]) + ' ⇄ ' + LG.name(p[1]) + ': ' + r.observed + ' of ' + nf(r.n) + ' meanings match, chance about ' + r.mean.toFixed(1) + ' (' + Math.round(r.p * 1000) / 10 + '% of shuffles as good)' + (r.verdict.cantTell ? ' - can\'t tell (short list)' : ''));
      });
      MSU.shell.open('words');
      await frames(2);
      MSU.wordsview.test.setPair('yoruba', 'edo');
      await frames(3);
      const vEl = document.querySelector('.ck-verdict');
      const swEl = document.querySelector('.ck-card .short-warn');
      check(S, !!vEl && /^(Can't tell|Well above chance)/.test(vEl.textContent) && !!swEl,
        'Words → Check: Yoruba ⇄ Edo shows the short-list warning and "' + (vEl ? vEl.textContent.slice(0, 30) : '') + '…"', 'Words → Check: verdict "' + (vEl ? vEl.textContent.slice(0, 60) : 'none') + '", warning ' + !!swEl);

      // 5. Kanuri's loanword labels (WOLD) - many words from Arabic and Hausa
      const kw = m.words.filter(function (w) { return w.lang === 'kanuri'; });
      const kb = kw.filter(function (w) { return WD.isBorrowed(w); });
      const fromH = kb.filter(function (w) { return /^Hausa\b/.test(String(w.borrowedFrom || '')); }).length, fromA = kb.filter(function (w) { return /^Arabic\b/.test(String(w.borrowedFrom || '')); }).length;
      const sg = C.suggest({ a: { lang: 'kanuri', script: 'tìmbí' }, b: { lang: 'hausa', script: 'tùmbíi' } }, { rules: new Set() });
      check(S, kb.length > 100 && fromH > 20 && fromA > 20 && sg.label === 'borrowed' && /Hausa itself/.test(sg.why),
        'Kanuri\'s loanword labels: ' + nf(kb.length) + ' of ' + nf(kw.length) + ' words borrowed (' + fromA + ' from Arabic, ' + fromH + ' from Hausa); claim tìmbí ⇄ Hausa tùmbíi (stomach) = borrowed, "taken from Hausa itself"',
        'Kanuri borrowed: ' + kb.length + ' (Arabic ' + fromA + ', Hausa ' + fromH + '); tìmbí ⇄ tùmbíi = ' + sg.label + ' - ' + String(sg.why).slice(0, 80));

      // 6. Nigeria's language map: zoom to Nigeria, all 9 as ringed dots on screen, the list in the Layers panel
      MSU.settings.set('map', Object.assign({}, mapBefore || {}, { languages: true, hex: false }));
      MSU.shell.open('map');
      await frames(3);
      MSU.map.test.reset();
      MSU.map.test.ready();
      const zoomed = MSU.map.showArea('nigeria', false);
      MSU.map.test.drawNow();
      await frames(2);
      const ms = MSU.map.state();
      const onScreen = NG.filter(function (id) { const p = MSU.map.test.languageXY(id); return p && p[0] >= 0 && p[0] <= ms.w && p[1] >= 0 && p[1] <= ms.h; });
      const lis = MSU.$$('#map-area-list li');
      const st = function (s) { return lis.filter(function (li) { return li.dataset.state === s; }).length; };
      check(S, zoomed && ms.area === 'nigeria' && ms.k > 3 && onScreen.length === 9 && lis.length === 9 && st('built') === 3 && st('pack') === 6,
        'Nigeria\'s language map: zoomed in (×' + ms.k.toFixed(1) + '), all 9 Nigerian languages as ringed dots on screen; the list: 3 built in, 6 packs',
        'Nigeria map: zoomed ' + zoomed + ' (×' + ms.k.toFixed(1) + '), on screen ' + onScreen.join(', ') + ', list ' + lis.length + ' (built ' + st('built') + ', packs ' + st('pack') + ')');
      MSU.map.closeArea();

      // 7. Genes vs languages for West Africa
      if (CT && MSU.data.get('aadr')) {
        MSU.shell.open('charts');
        await frames(2);
        await CT.choose('genelang');
        const g = await CT.set({ area: 'west_africa', tree: 'y', level: 1, when: 'r2000', layout: 'side', labels: true });
        const gd = CT.drawn();
        const WA = MSU.connections.WEST_AFRICA;
        if (g && g.missing) info(S, 'Genes vs languages, West Africa: ' + g.missing);
        else {
          const aadr = MSU.data.get('aadr'), iLa = aadr.columns.indexOf('lat'), iLo = aadr.columns.indexOf('lon');
          const wrongArea = (g.regs || []).filter(function (R) { return !/^wa_/.test(R.id) || (R.recs || []).some(function (i) { return WA.areaOf(aadr.rows[i][iLa], aadr.rows[i][iLo]) !== R.id; }); }).map(function (R) { return R.id; });
          const sums = (g.regs || []).every(function (R) { return R.hap.reduce(function (s, p) { return s + p.n; }, 0) === R.ng && R.fam.reduce(function (s, p) { return s + p.n; }, 0) === R.nl; });
          // your languages in the box, worked out here from Glottolog (else the description's place)
          const mine = MSU.scope.get().languages.filter(function (id) {
            const d = MSU.sources.language(id); if (!d) return false;
            const gl = MSU.data.glottolog(d.glottocode);
            const la = gl && gl.lat !== null && gl.lat !== undefined ? Number(gl.lat) : d.place ? d.place[1] : NaN;
            const lo = gl && gl.lon !== null && gl.lon !== undefined ? Number(gl.lon) : d.place ? d.place[0] : NaN;
            return !!WA.areaOf(la, lo);
          });
          check(S, g.area === 'west_africa' && !wrongArea.length && sums && NG.every(function (id) { return mine.indexOf(id) >= 0; }) && gd && gd.check && gd.check.area === 'west_africa' && gd.check.mineDots === mine.length,
            'Genes vs languages, Area West Africa: ' + g.regs.length + ' areas with samples (' + g.regs.map(function (R) { return R.name + ' ' + nf(R.ng); }).join(', ') + '), every sample in its area, pies add up; ' +
              (gd && gd.check ? gd.check.mineDots : 0) + ' of your languages as named dots (all 9 Nigerian)',
            'West Africa: area ' + (g && g.area) + ', wrong areas ' + wrongArea.join(', ') + ', pies add up ' + sums + ', dots ' + (gd && gd.check && gd.check.mineDots) + ' (want ' + mine.length + ': ' + mine.join(', ') + ')');
        }
      } else info(S, 'Genes vs languages (West Africa) skipped - the ancient DNA samples are not downloaded');

      // 8. Prolog: the new languages are facts too
      await Promise.race([LG.prologSettled(), MSU.sleep(5000)]);
      if (MSU.prolog && MSU.prolog.ready) {
        const a1 = await MSU.prolog.query('findall(L, spoken_in(L, nigeria), Ls), length(Ls, N)', 3000);
        const a2 = await MSU.prolog.query('same_country(kanuri, hausa)', 3000);
        const a3 = await MSU.prolog.query('family(izon, F)', 3000);
        const n1 = a1 && a1[0] ? Number(a1[0].N) : 0;
        check(S, n1 >= 9 && a2.length >= 1 && a3.length === 1 && MSU.trees.unquote(a3[0].F) === 'ijoid',
          'Prolog: ' + n1 + ' languages spoken_in(L, nigeria), same_country(kanuri, hausa), family(izon, ijoid)',
          'Prolog: spoken in Nigeria ' + n1 + ', same_country ' + a2.length + ', family(izon) ' + JSON.stringify(a3));
      } else info(S, 'Prolog not ready - the Nigerian facts not checked');

      // 9. Phase 2 wrap-up: Help + tour mention Get languages and Track; About lists every language's word list
      const tourText = MSU.tour.STEPS.map(function (x) { return x.text; }).join(' ');
      MSU.shell.open('help');
      MSU.help.tab('help');
      await frames(1);
      const helpText = MSU.$('#help-body').textContent;
      MSU.help.tab('about');
      await frames(1);
      const pr = MSU.$$('#about-packs tbody tr');
      const noCite = pr.filter(function (tr) { const c = tr.querySelector('.cite-cell'); return !c || c.textContent.trim() === '-' || !c.textContent.trim(); }).map(function (tr) { return tr.dataset.lang; });
      const wantRows = LG.builtIn().length + cat.languages.length;
      check(S, /Get languages/.test(tourText) && /Track/.test(tourText) && /Get languages/.test(helpText) && /Track/.test(helpText) && /Nigeria/.test(helpText) && pr.length === wantRows && !noCite.length,
        'Phase 2 wrap-up: the tour + Help mention Get languages and Track; About lists all ' + pr.length + ' languages with their word list, licence and citation',
        'wrap-up: tour Get languages ' + /Get languages/.test(tourText) + ' / Track ' + /Track/.test(tourText) + ', Help ' + /Get languages/.test(helpText) + ' / ' + /Track/.test(helpText) +
          ', About rows ' + pr.length + ' (want ' + wantRows + ')' + (noCite.length ? ', no citation: ' + noCite.join(', ') : ''));
    } finally {
      LG.dropTemp();
      MSU.scope.set(scopeBefore);
      MSU.wordsview.test.restore(wordsBefore);
      MSU.settings.set('map', mapBefore);
      MSU.settings.set('help', helpBefore || null);
      if (MSU.map) { try { MSU.map.closeArea(); MSU.map.test.reset(); } catch (e) { /* not important */ } }
      if (CT && chartsBefore) CT.restore(chartsBefore);
      MSU.shell.open('map');
      await Promise.race([LG.prologSettled(), MSU.sleep(5000)]);
    }
  }

  // ================================================================ v18: language lists that fold by family
  async function testLangPick() {
    const S = 'Language lists';
    const LP = MSU.langpick;
    if (!check(S, !!LP && !!LP.wrap && !!LP.foldHead, 'langpick.js loaded (folding language lists)', 'langpick.js not loaded')) return;
    const foldBefore = MSU.settings.get('langFold');
    const box = MSU.el('div', { style: 'position:absolute;left:-10000px;top:0' });
    document.body.appendChild(box);
    try {
      MSU.settings.set('langFold', null);
      // a made-up list: 3 families, 12 languages (more than 10 = folded except the picked one's family)
      const sel = MSU.el('select', { 'aria-label': 'Test list' });
      sel.appendChild(MSU.el('option', { value: '' }, 'any'));
      [['Fam A', 5], ['Fam B', 4], ['Fam C', 3]].forEach(function (f, j) {
        const og = MSU.el('optgroup', { label: f[0] });
        for (let i = 0; i < f[1]; i++) og.appendChild(MSU.el('option', { value: 'l' + j + i }, f[0].slice(-1) + ' language ' + (i + 1)));
        sel.appendChild(og);
      });
      sel.value = 'l10';
      let changes = 0;
      sel.addEventListener('change', function () { changes++; });
      box.appendChild(LP.wrap(sel));
      const btn = box.querySelector('.lp-btn');
      const pop = LP.test.open(sel);
      const famBtns = pop ? Array.from(pop.querySelectorAll('.lp-fam')) : [];
      const optsShown = function () { return pop.querySelectorAll('.lp-opt').length; };
      const shown0 = pop ? optsShown() : 0; // 'any' + Fam B's 4
      const open = famBtns.map(function (b) { return b.getAttribute('aria-expanded'); }).join(',');
      check(S, btn && btn.textContent.indexOf('B language 1') >= 0 && famBtns.length === 3 && open === 'false,true,false' && shown0 === 5 && !!pop.querySelector('.lp-find'),
        'a long list (12): only the picked one\'s family is open (Fam A ▸, Fam B ▾, Fam C ▸), a Find box, the button shows the pick',
        'folding list: button "' + (btn ? btn.textContent : '-') + '", ' + famBtns.length + ' families, open ' + open + ', ' + shown0 + ' rows shown');
      famBtns[0].click();
      const shown1 = optsShown();
      const kept = LP.folded('pick', 'Fam A', true) === false;
      const find = pop.querySelector('.lp-find');
      find.value = 'C language 2';
      find.dispatchEvent(new Event('input'));
      const found = Array.from(pop.querySelectorAll('.lp-opt')).map(function (b) { return b.textContent; });
      check(S, shown1 === 10 && kept && found.length === 1 && found[0] === 'C language 2', 'open a family (▸ -> ▾, +5 rows, kept in settings); Find "C language 2" = 1 row (folded families searched too)',
        'open + find: ' + shown1 + ' rows after opening Fam A (want 10), kept ' + kept + ', found ' + found.join(' / '));
      pop.querySelector('.lp-opt').click();
      check(S, sel.value === 'l21' && changes === 1 && btn.textContent.indexOf('C language 2') >= 0 && !LP.isOpen(), 'pick = the hidden list\'s value + one change event; the list closes',
        'pick: value ' + sel.value + ', ' + changes + ' change events, button "' + btn.textContent + '", open ' + LP.isOpen());
      // the pages
      MSU.shell.open('words');
      await frames(2);
      const pa = document.getElementById('wt-a-pick'), pb = document.getElementById('wt-b-pick');
      MSU.shell.open('map');
      const chip = document.getElementById('scope-chip');
      MSU.scope.openPopover(chip);
      await frames(1);
      const sp = document.getElementById('scope-pop');
      const nf2 = MSU.langs.families().length;
      const folds = sp ? sp.querySelectorAll('.lp-foldbtn').length : 0;
      if (sp) sp.remove();
      check(S, !!pa && !!pb && (nf2 < 2 || folds === nf2), 'Words → Pair: both lists fold by family; the scope\'s languages fold too (' + folds + ' families)',
        'pages: Pair buttons ' + !!pa + '/' + !!pb + ', scope fold buttons ' + folds + ' of ' + nf2);
    } finally {
      LP.close();
      box.remove();
      MSU.settings.set('langFold', foldBefore || null);
    }
  }

  // ================================================================ v18: Y-DNA vs mtDNA
  async function testYvsMt() {
    const S = 'Y-DNA vs mtDNA';
    const C = MSU.charts, T = C && C.test, Y = MSU.yvsmt;
    if (!check(S, !!T && !!Y && !!C.kinds.yvsmt && !!C.list().find(function (d) { return d.id === 'yvsmt'; }), 'Y-DNA vs mtDNA chart registered (kind yvsmt, group Connections)', 'yvsmt.js not loaded')) return;
    if (!MSU.data.get('aadr')) { info(S, 'skipped - the ancient DNA samples (AADR) are not downloaded'); return; }
    const before = T.state(), scope0 = MSU.scope.get(), mapBefore = MSU.settings.get('map');
    try {
      MSU.scope.reset();
      const B = await Y.build({ level: 1, scope: MSU.scope.get() });
      const all = Y.shape(B, { step: -1, layout: 'side' });
      let sumSteps = 0, regOk = true;
      B.steps.forEach(function (b) { const s = Y.shape(B, { step: b, layout: 'side' }); sumSteps += s.total; s.regs.forEach(function (R) { if (R.ns < Math.max(R.ny, R.nm) || R.ns > R.ny + R.nm) regOk = false; }); });
      const last = Y.shape(B, { step: B.steps[B.steps.length - 1], cumulative: true, layout: 'side' });
      const parts = all.regs.every(function (R) { return R.hapY.reduce(function (s, p) { return s + p.n; }, 0) === R.ny && R.hapMt.reduce(function (s, p) { return s + p.n; }, 0) === R.nm; });
      check(S, !B.missing && B.steps.length >= 5 && sumSteps === all.total && last.total === all.total && parts && regOk,
        nf(all.total) + ' samples in ' + B.steps.length + ' time steps: the steps add up to all times, "up to the last step" = all times, every pie adds up (' + nf(all.ny) + ' Y calls, ' + nf(all.nm) + ' mt calls)',
        'counting: ' + (B.missing || 'steps ' + sumSteps + ' vs all ' + all.total + ', up to last ' + last.total + ', pies ' + parts + ', regions ' + regOk));
      MSU.shell.open('charts');
      await frames(2);
      await T.choose('yvsmt');
      let t = await T.set({ level: 1, layout: 'side', step: B.steps[Math.floor(B.steps.length / 2)], cumulative: false, labels: true });
      let dr = T.drawn();
      T.view('table');
      const tRows = T.tableRows();
      T.view('chart');
      check(S, t && !t.missing && dr && !dr.empty && dr.check && dr.check.pies >= t.regs.length && dr.total === t.total && tRows === t.regs.length,
        'side by side at ' + (t ? t.stepText : '?') + ': ' + (t ? t.regs.length : 0) + ' regions, ' + (dr && dr.check ? dr.check.pies : 0) + ' pies on two maps, chart = table (' + nf(t ? t.total : 0) + ' samples)',
        'side by side: ' + (t && (t.missing || t.regs.length)) + ', pies ' + (dr && dr.check && dr.check.pies) + ', chart ' + (dr && dr.total) + ' vs table rows ' + tRows + (dr && dr.error ? ' - ' + dr.error : ''));
      t = await T.set({ layout: 'overlay' });
      dr = T.drawn();
      check(S, dr && !dr.empty && dr.check && dr.check.pies >= t.regs.length, 'overlaid: one map, Y inside + mt as a ring (' + (dr && dr.check ? dr.check.pies : 0) + ' pies)', 'overlaid: ' + (dr && (dr.error || (dr.check && dr.check.pies))));
      // the time bar: Play starts at the oldest step, a step moves one, Reverse starts at the newest
      const rangeEl = document.getElementById('ch-ym-step');
      Y.play(1);
      const s1 = Y.state();
      Y.stop();
      const k0 = Y.stepBy(1);
      const s2 = Y.state();
      Y.play(-1);
      const s3 = Y.state();
      Y.stop();
      check(S, !!rangeEl && s1.playing && s1.dir === 1 && s1.step === B.steps[0] && k0 === B.steps[1] && s2.step === B.steps[1] && s3.dir === -1 && s3.step === B.steps[B.steps.length - 1] && /BP|BC|AD|before|after/.test(s2.label),
        'time bar: ▶ Play starts at the oldest step, ⏭ = the next (' + s2.label + '), ◀ Reverse starts at the newest; both maps move together',
        'time bar: slider ' + !!rangeEl + ', play ' + JSON.stringify(s1) + ', step ' + k0 + ' ' + JSON.stringify(s2) + ', reverse ' + JSON.stringify(s3));
      // the speed is the Map's setting
      MSU.settings.set('map', Object.assign({}, mapBefore || {}, { speed: 4 }));
      const fast = MSU.journey.stepMs();
      MSU.settings.set('map', Object.assign({}, mapBefore || {}, { speed: 0.3 }));
      const slow = MSU.journey.stepMs();
      check(S, Math.abs(fast - MSU.journey.STEP_MS / 4) < 1 && Math.abs(slow - MSU.journey.STEP_MS / 0.3) < 1, 'speed = the Map\'s (4× = ' + Math.round(fast) + ' ms a step, 0.3× = ' + Math.round(slow) + ' ms)', 'speed: ' + fast + ' / ' + slow);
      // v18b: Play / Reverse moved the chart to another time step - compare with the regions the chart shows NOW
      const tNow = T.shaped();
      const R0 = tNow && tNow.regs && tNow.regs[0];
      const rr = R0 ? T.records(0) : null;
      check(S, !!R0 && rr && rr.n === R0.hapY.length + R0.hapMt.length, 'click a region = its Y and mt shares (' + (R0 ? R0.name : '?') + ', ' + (rr ? rr.n : 0) + ' rows, ' + (tNow ? tNow.stepText : '?') + ')',
        'region records: ' + (rr && rr.n) + ' vs ' + (R0 ? R0.hapY.length + ' Y + ' + R0.hapMt.length + ' mt shares (' + R0.name + ', ' + tNow.stepText + ')' : 'no region'));
    } finally { if (Y) Y.stop(); MSU.settings.set('map', mapBefore); MSU.scope.set(scope0); T.restore(before); MSU.shell.open('map'); }
  }

  // ================================================================ v18: Glow this
  async function testGlow() {
    const S = 'Glow';
    const G = MSU.glow;
    if (!check(S, !!G && !!G.decorate && !!MSU.$('#glow-btn'), 'glow.js loaded + the ✦ Glow button in the top bar', 'glow.js not loaded or no ✦ Glow button')) return;
    const CT = MSU.charts && MSU.charts.test, chartsBefore = CT ? CT.state() : null, scope0 = MSU.scope.get();
    const mapBefore = MSU.settings.get('map'), pulseBefore = MSU.settings.get('glowPulse'), wordsBefore = MSU.wordsview.test.options();
    try {
      G.clear();
      // 1. the list: up to 5, each its own colour; the oldest makes room
      ['region:africa', 'region:europe', 'lang:japanese', 'region:oceania', 'region:americas'].forEach(function (k) { G.add({ key: k }); });
      const cols = G.list().map(function (g) { return g.color; });
      G.add({ key: 'region:west_asia' });
      const l2 = G.list();
      check(S, cols.length === 5 && new Set(cols).size === 5 && l2.length === 5 && !G.has('region:africa') && G.has('region:west_asia') && G.colorOf('region:west_asia') === cols[0],
        '5 glows at once, 5 colours; a 6th makes room by stopping the oldest (and takes its colour)', 'glow list: ' + JSON.stringify(l2.map(function (g) { return g.key + ' ' + g.color; })));
      G.clear();
      // 2. a branch glows with its sub-branches and the branches above it
      const yReady = MSU.trees.ready('y'), mtReady = MSU.trees.ready('mt');
      if (yReady) {
        G.add({ key: 'hap:y:R-M269' });
        const a = !!G.match('hap:y:R'), b = !!G.match('hap:y:R-M269'), c = !!G.match('hap:y:E'), d = !!G.match('hap:mt:R');
        const kid = MSU.trees.children(MSU.trees.model('y'), MSU.trees.node('y', 'R-M269'), false)[0];
        const e = kid === undefined ? true : !!G.match('hap:y:' + MSU.trees.id('y', kid));
        check(S, a && b && !c && !d && e, 'a branch glows with the branches above it and below it: R-M269 lights R and its sub-branches, not E (or mt R)',
          'branch match: R ' + a + ', R-M269 ' + b + ', E ' + c + ' (want false), mt R ' + d + ' (want false), a sub-branch ' + e);
        G.clear();
      } else info(S, 'the Y-DNA tree is not downloaded - branch matching not checked');
      // 3. SVG + HTML get the glow and lose it again
      const NS = 'http://www.w3.org/2000/svg';
      const box = MSU.el('div', { style: 'position:absolute;left:-10000px;top:0' });
      const svg = document.createElementNS(NS, 'svg');
      const r1 = document.createElementNS(NS, 'rect'); r1.setAttribute('data-glow', 'region:europe'); r1.setAttribute('width', '10'); r1.setAttribute('height', '10');
      const r2 = document.createElementNS(NS, 'rect'); r2.setAttribute('data-glow', 'region:africa');
      svg.appendChild(r1); svg.appendChild(r2); box.appendChild(svg);
      const hd = MSU.el('div', { 'data-glow': 'lang:hebrew|concept:c1248' }, 'x');
      box.appendChild(hd);
      document.body.appendChild(box);
      G.add({ key: 'region:europe' }); G.add({ key: 'concept:c1248' });
      const n1 = G.decorate(box);
      const f1 = r1.getAttribute('filter') || '', f2 = r2.getAttribute('filter');
      const html1 = hd.classList.contains('glow-html');
      G.clear();
      G.decorate(box);
      const off = !r1.getAttribute('filter') && !hd.classList.contains('glow-html');
      box.remove();
      check(S, n1 === 2 && /^url\(#msu-glow-/.test(f1) && !f2 && !!svg.querySelector('filter feGaussianBlur') && html1 && off,
        'decorate: a chart piece gets a glow filter in its colour, a Words cell a glow ring (either of its keys); stopping takes both off',
        'decorate: ' + n1 + ' glowing (want 2), filter "' + f1 + '", other "' + f2 + '", html ' + html1 + ', off again ' + off);
      // 4. the map: a branch's visible samples glow (= what the Trees page lights)
      if (mtReady && MSU.map && MSU.data.get('aadr')) {
        MSU.settings.set('map', Object.assign({}, mapBefore || {}, { samples: true, hex: false }));
        MSU.scope.reset();
        MSU.shell.open('map');
        await frames(2);
        MSU.map.test.reset();
        const lit = MSU.map.highlight('mt', 'L3');
        MSU.map.highlight(null);
        G.add({ key: 'hap:mt:L3' });
        await frames(1);
        MSU.map.test.drawNow();
        const gs = MSU.map.glowState();
        const drawn = MSU.map.state().drawn || {};
        // right-click items for a sample: the sample, its Y / mt branches, its region
        const vis = MSU.map.test.visibleSamples();
        const items = vis.length ? MSU.map.glowItems('sample', vis[0]).map(function (x) { return x.key.split(':')[0]; }) : [];
        check(S, gs.length === 1 && gs[0].samples === lit && lit > 0 && drawn.glow > 0 && items[0] === 'sample' && items.indexOf('region') >= 0,
          'map: mt L3 glows on its ' + nf(lit) + ' visible samples (= the Trees page\'s lit count), drawn; right-click a sample = ' + items.join(' / '),
          'map glow: ' + JSON.stringify(gs) + ' vs lit ' + lit + ', drawn ' + drawn.glow + ', items ' + items.join('/'));
        // 5. the charts: the Y-DNA vs mtDNA pies of L (above L3) glow; Trees: the L3 row glows
        if (CT) {
          MSU.shell.open('charts');
          await frames(2);
          await CT.choose('yvsmt');
          await CT.set({ level: 1, layout: 'side', step: -1 });
          const svgC = CT.drawn().svg;
          // v18b: M and N (so H, U, R ... too) come from L3, so their pieces glow with it - work out from the tree which mt pieces must glow
          const TR = MSU.trees, mtM = TR.model('mt'), v3 = TR.node('mt', 'L3'), top3 = MSU.map.topMt ? MSU.map.topMt('L3') : 'L';
          const mtKey = function (n) { return String(n.getAttribute('data-glow') || '').split('|').find(function (k) { return /^hap:mt:/.test(k); }) || ''; };
          const want = function (key) {
            let id = key.slice(7); if (id.indexOf(' ') > 0) id = id.split(' ').pop();
            let v = TR.node('mt', id);
            if (v < 0 && TR.resolve) { const r = TR.resolve('mt', id); v = r ? r.v : -1; }
            if (v < 0 || v3 < 0) return id === top3; // a main letter that is not a branch (L = L0 ... L6)
            return TR.inBranch(mtM, v, v3) || TR.inBranch(mtM, v3, v);
          };
          const mtPieces = svgC ? Array.from(svgC.querySelectorAll('[data-glow]')).filter(function (n) { return !!mtKey(n); }) : [];
          const gl = mtPieces.filter(function (n) { return n.classList.contains('msu-glowing'); }).length;
          const glL = mtPieces.filter(function (n) { return n.classList.contains('msu-glowing') && mtKey(n) === 'hap:mt:' + top3; }).length;
          const wrongMt = mtPieces.filter(function (n) { return n.classList.contains('msu-glowing') !== want(mtKey(n)); });
          const wrongOther = svgC ? Array.from(svgC.querySelectorAll('.msu-glowing')).filter(function (n) { return !mtKey(n); }) : [];
          const keys = function (list) { return list.slice(0, 6).map(function (n) { return (n.getAttribute('data-glow') || '?') + (n.classList.contains('msu-glowing') ? ' glows' : ' dark'); }).join(', '); };
          check(S, gl > 0 && glL > 0 && !wrongMt.length && !wrongOther.length,
            'charts: Y-DNA vs mtDNA - ' + gl + ' of ' + mtPieces.length + ' mt pieces glow (L above L3, M + N and the lines under them below it), no Y piece or region',
            'chart glow: ' + gl + ' glowing of ' + mtPieces.length + ' mt pieces (' + glL + ' ' + top3 + '), ' + wrongMt.length + ' mt pieces wrong (' + keys(wrongMt) + '), ' + wrongOther.length + ' others glow (' + keys(wrongOther) + ')');
        }
        MSU.treeview.show('mt', 'L3');
        await frames(2);
        const row = document.querySelector('.tr-row.glow-html[data-glow="hap:mt:L3"]');
        check(S, !!row, 'Trees: the L3 row glows (right-click a row = Glow; ✦ in the branch panel)', 'Trees: no glowing L3 row');
        G.clear();
      } else info(S, 'map / charts / trees glow not checked - the mtDNA tree or the samples are not downloaded');
      // 6. Words: a language column glows; right-click = the Glow menu
      MSU.shell.open('words');
      await frames(2);
      MSU.wordsview.test.setFilters({ a: 'japanese', b: 'hebrew', tab: 'table', concept: '', search: '' });
      await frames(2);
      G.add({ key: 'lang:hebrew' });
      await frames(2);
      const hh = document.querySelector('.wt-hc.glow-html[data-glow="lang:hebrew"]');
      const cells = document.querySelectorAll('.wt-c.glow-html[data-lang="hebrew"]').length;
      const hj = document.querySelector('.wt-hc[data-glow="lang:japanese"]');
      if (hj) hj.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 }));
      const menu = document.querySelector('.glow-menu');
      const item = menu ? menu.querySelector('.glow-item[data-key="lang:japanese"]') : null;
      if (item) item.click();
      const both = G.has('lang:japanese') && G.has('lang:hebrew') && G.colorOf('lang:japanese') !== G.colorOf('lang:hebrew');
      G.closeMenu();
      check(S, !!hh && cells > 0 && !!item && both, 'Words: the Hebrew column glows (header + ' + cells + ' cells); right-click Japanese → ✦ Glow = a second glow in another colour',
        'Words glow: header ' + !!hh + ', cells ' + cells + ', menu item ' + !!item + ', both glowing ' + both);
      G.clear();
    } finally {
      G.clear(); G.closeMenu();
      MSU.wordsview.test.restore(wordsBefore);
      MSU.settings.set('glowPulse', pulseBefore === undefined ? null : pulseBefore);
      MSU.settings.set('map', mapBefore);
      MSU.scope.set(scope0);
      if (CT && chartsBefore) CT.restore(chartsBefore);
      MSU.shell.open('map');
    }
  }

  // ---------------- report ----------------
  function header(title) {
    return [
      MSU.fullName + ' ' + title,
      'Version: ' + MSU.version.VERSION + ' (' + MSU.version.VERSION_TAG + ')',
      'Run:     ' + MSU.stamp(),
      'Where:   ' + MSU.host.describe(),
      'Engine:  ' + navigator.userAgent,
      '------------------------------------------------------------',
    ];
  }
  function verdict() {
    if (R.stopped) return R.stopped;
    if (!R.fail && !R.slow) return 'ALL GOOD (' + R.ok + ' OK, 0 FAIL, 0 SLOW, ' + R.info + ' INFO)';
    return 'NOT GOOD (' + R.ok + ' OK, ' + R.fail + ' FAIL, ' + R.slow + ' SLOW, ' + R.info + ' INFO)';
  }
  function texts() {
    const self = header('self test').concat(R.lines, ['------------------------------------------------------------', verdict()]).join('\r\n') + '\r\n';
    const slows = R.bench.filter(function (l) { return l.indexOf('SLOW') === 0; }).length;
    const benchText = header('benchmark').concat(R.bench, ['------------------------------------------------------------',
      R.stopped ? R.stopped : slows ? 'SLOW (' + slows + ' over budget)' : 'ALL GOOD']).join('\r\n') + '\r\n';
    return { self: self, bench: benchText };
  }

  async function finish() {
    const t = texts();
    const selfName = MSU.host.isDesktop && !MSU.host.cli.debug ? 'selftest_exe.txt' : 'selftest.txt';
    const code = R.stopped ? 2 : (R.fail || R.slow) ? 1 : 0;
    try {
      await MSU.host.writeReport(selfName, t.self);
      if (MSU.host.cli.bench) await MSU.host.writeReport('benchmark.txt', t.bench);
    } catch (e) { console.error('[MSU] could not write the report', e); }
    if (MSU.host.isDesktop) { await MSU.sleep(150); await MSU.host.quit(code); }
    else showPanel(selfName, t);
  }

  function showPanel(selfName, t) {
    const p = MSU.$('#selftest-panel');
    p.innerHTML = '';
    const ta = MSU.el('textarea', { readonly: true, spellcheck: 'false' });
    ta.value = t.self;
    let showing = 'self';
    const tabSelf = MSU.el('button', { class: 'btn primary', onclick: function () { ta.value = t.self; showing = 'self'; tabSelf.className = 'btn primary'; tabBench.className = 'btn'; } }, selfName);
    const tabBench = MSU.el('button', { class: 'btn', onclick: function () { ta.value = t.bench; showing = 'bench'; tabBench.className = 'btn primary'; tabSelf.className = 'btn'; } }, 'benchmark.txt');
    p.appendChild(MSU.el('div', { class: 'row' }, MSU.el('strong', null, MSU.fullName + ' self test (website)'), MSU.el('span', { class: 'muted' }, verdict())));
    p.appendChild(MSU.el('div', { class: 'tabs' }, tabSelf, tabBench));
    p.appendChild(ta);
    p.appendChild(MSU.el('div', { class: 'row' },
      MSU.el('button', { class: 'btn primary', onclick: function () { MSU.host.download(selfName, t.self); } }, 'Save ' + selfName),
      MSU.el('button', { class: 'btn', onclick: function () { MSU.host.download('benchmark.txt', t.bench); } }, 'Save benchmark.txt'),
      MSU.el('button', { class: 'btn', onclick: function () { p.hidden = true; } }, 'Close')));
    p.hidden = false;
    void showing;
  }

  MSU.selftest = {
    BUDGET: BUDGET,
    run: async function () {
      R = newRun();
      // v10: E may have left the density layer or the flows on - the older map checks count dots (put back at the end)
      const mapKeep = MSU.settings.get('map'), flowsKeep = MSU.settings.get('flows');
      // v15: what you were tracking is set aside too (a lit branch would change the older map checks); put back at the end
      // v16: your language packs are set aside (the older checks count the built-in languages only - 6 since v21); put back at the end
      if (MSU.langs) MSU.langs.setAside();
      if (MSU.glow) MSU.glow.setAside(); // v18: your glows are set aside (the older checks count colours and dots); put back at the end
      const trackKeep = MSU.settings.get('track');
      if (trackKeep && trackKeep.on && MSU.track) { MSU.settings.set('track', Object.assign({}, trackKeep, { on: false })); MSU.track.restore(); }
      // v11: your own My DNA result (pins on the map / tree / sunburst) is set aside so the older checks see the same
      // picture as before; the My DNA step uses made-up kits in its own space. Put back at the end.
      const dnaKeep = MSU.mydna ? MSU.mydna.test.snapshot() : null;
      if (dnaKeep) MSU.mydna.test.restore({ kit: null, result: null, saved: null, space: 'main', ack: dnaKeep.ack });
      if (mapKeep && mapKeep.hex) MSU.settings.set('map', Object.assign({}, mapKeep, { hex: false }));
      if (flowsKeep && flowsKeep.on) MSU.settings.set('flows', Object.assign({}, flowsKeep, { on: false }));
      try {
        await step('Shell', testShell);
        await step('Palettes', testPalettes);
        await step('Files', testFiles);
        await step('Data', testData);
        await step('Map', testMap);
        await step('Trees', testTrees);
        await step('Journey', testJourney);
        await step('Words', testWords);
        await step('Chance', testChance);
        await step('Scan', testScan);
        await step('Rules', testRules);
        await step('Charts', testCharts);
        await step('Composition', testComposition);
        await step('Time + Matrix + Ancestry', testV09);
        await step('Connections + Flows + Density', testV10);
        await step('My DNA', testMyDna);
        await step('Notebook', testNotebook);
        await step('Time + Events', testTime); // v14
        await step('Track', testTrack); // v15
        await step('Languages', testLanguages); // v16
        await step('Romance', testRomance); // v17
        await step('Asia', testAsia); // v18
        await step('Nigeria', testNigeria); // v19
        await step('Forest peoples', testForest); // v21
        await step('Americas', testAmericas); // v22
        await step('Website address', testSiteAddress); // v20
        await step('Language lists', testLangPick); // v18
        await step('Y-DNA vs mtDNA', testYvsMt); // v18
        await step('Glow', testGlow); // v18
        await step('Website + Polish', testV13);
        await step('Storage', testStorage);
        await step('Prolog', testProlog);
        await step('Splash', testSplash);
        await step('Bench', bench);
        try { await MSU.host.writeText('selftest_probe.txt', ''); } catch (e) { /* not important */ }
      } catch (e) {
        if (!R.stopped) R.stopped = 'STOPPED during step ' + R.step + ': ' + (e && e.message || e);
      }
      MSU.settings.set('map', mapKeep);
      MSU.settings.set('flows', flowsKeep);
      if (dnaKeep) MSU.mydna.test.restore(dnaKeep);
      MSU.settings.set('track', trackKeep === undefined ? null : trackKeep);
      if (MSU.track) { try { MSU.track.restore(); } catch (e) { /* not important at the end */ } }
      if (MSU.langs) { try { MSU.langs.putBack(); } catch (e) { /* not important at the end */ } }
      if (MSU.glow) { try { MSU.glow.putBack(); } catch (e) { /* not important at the end */ } }
      await finish();
      return R;
    },
    // Start-up failed before the test could run.
    stopped: async function (where, err) {
      R = newRun();
      R.stopped = 'STOPPED during step start-up (' + where + '): ' + (err && err.message || err);
      await finish();
    },
  };
})();
