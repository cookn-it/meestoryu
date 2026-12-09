// MeeStory U - main.js: start-up. The splash plays while the real loading steps run behind it.
(function () {
  'use strict';
  const MSU = window.MSU;
  let stage = 'start';

  MSU.fatal = async function (where, err) {
    console.error('[MSU] start-up failed at ' + where, err);
    const box = MSU.$('#fatal');
    if (box) {
      box.innerHTML = '';
      box.appendChild(MSU.el('div', { class: 'box' },
        MSU.el('h2', null, MSU.fullName + ' could not start'),
        MSU.el('p', null, 'It stopped at: ' + where),
        MSU.el('pre', null, String(err && (err.stack || err.message) || err)),
        MSU.el('p', null, 'Common fix: run run.bat or build-EXE.bat again (they copy the libraries into web\\vendor\\).')));
      box.hidden = false;
    }
    const sp = MSU.$('#splash'); if (sp) sp.hidden = true;
    // the self test still writes its report (STOPPED during step start-up ...) so build-EXE.bat test never hangs
    try { if (MSU.host && !MSU.host.ready) await MSU.host.init(); } catch (e) { /* nothing more to do */ }
    if (MSU.host && MSU.host.cli && MSU.host.cli.selftest && MSU.selftest) await MSU.selftest.stopped(where, err);
  };

  async function boot() {
    stage = 'libraries';
    const missing = [];
    if (!window.d3) missing.push('D3');
    if (!window.topojson) missing.push('topojson-client');
    if (!window.pl) missing.push('Tau Prolog');
    if (!window.MSU_WORLD_LAND_110M) missing.push('world map data');
    if (!window.MSU_LANGUAGE_FILES) missing.push('language descriptions (scripts\\generated\\languages.js)'); // v16
    if (missing.length) throw new Error('missing in web\\vendor\\: ' + missing.join(', '));

    stage = 'desktop / website check';
    await MSU.host.init();

    stage = 'settings';
    await MSU.settings.load();
    MSU.settings.applyTheme();
    MSU.palettes.apply();

    const self = !!MSU.host.cli.selftest;
    const reduced = MSU.splash.prefersReducedMotion();
    let splashP = null;
    // The self test always plays the full splash (it checks the reduce-motion picture separately).
    if (self || MSU.settings.get('splash')) splashP = MSU.splash.run({ selftest: self, reduced: reduced && !self });
    await MSU.nextFrame();

    stage = 'window';
    MSU.splash.step('Building the window');
    MSU.shell.build();
    MSU.timing.shellReadyMs = await MSU.host.msSinceStart();
    if (MSU.a11y) MSU.a11y.init(); // v13: skip link, keyboard for clickable things, names for inputs
    MSU.splash.step('12 chart palettes');

    stage = 'datasets';
    MSU.splash.step('Datasets');
    // a missing or damaged dataset never stops the start: the Sources page and the self test say what is wrong
    try { await MSU.data.loadAll(); }
    catch (e) { console.error('[MSU] datasets', e); MSU.data.manifestError = MSU.data.manifestError || String(e && e.message || e); }
    MSU.timing.dataMs = MSU.data.loadMs;
    // v16: the language packs kept on this PC (Get languages) - a broken one is listed there, never stops the start
    stage = 'language packs';
    try { await MSU.langs.loadInstalled(); } catch (e) { console.error('[MSU] language packs', e); }
    MSU.facts.fromData();

    stage = 'Prolog';
    MSU.splash.step('Prolog engine + rules.pl');
    const t0 = performance.now();
    try { await MSU.prolog.init(); }
    catch (e) {
      MSU.prolog.lastError = MSU.prolog.lastError || String(e && e.message || e);
      MSU.emit('prolog', { ready: false });
      MSU.shell.status('Prolog could not start: ' + MSU.prolog.lastError);
    }
    MSU.timing.prologMs = performance.now() - t0;

    // v11: a saved My DNA result (only the two haplogroups) puts the 'You' pins on the tree, the map and the sunburst
    if (MSU.mydna) { try { await MSU.mydna.loadSaved(); } catch (e) { console.warn('[MSU] My DNA saved result', e); } }

    MSU.timing.readyAt = performance.now(); // v13: the website self test counts requests made after this
    MSU.splash.step('Ready');
    MSU.splash.stepsDone();

    stage = 'splash';
    // (self test: never wait forever - e.g. if Windows stops drawing a hidden window)
    MSU.state.splash = splashP ? await (self ? Promise.race([splashP, MSU.sleep(20000).then(function () { return MSU.splash.lastResult; })]) : splashP) : null;
    if (!MSU.prolog.lastError) {
      const missing = MSU.sources.DATASETS.filter(function (d) { return d.shipped && !MSU.data.ready(d.id); });
      MSU.shell.status(missing.length ? 'Ready - but ' + missing.length + ' shipped dataset(s) are missing (see Sources)' : 'Ready');
    }

    // v13: the website's offline copy (never waited for)
    MSU.host.registerOffline().catch(function () { /* nothing more to do */ });

    // v13: the first-run tour (5 short steps), then the first-run downloads (not during the self test - it never waits
    // for the internet or a click)
    if (!self) {
      if (MSU.tour && !MSU.settings.get('tourDone')) { try { await MSU.tour.start({ first: true }); } catch (e) { console.warn('[MSU] tour', e); } }
      MSU.downloads.maybeShow();
    }

    if (self) {
      stage = 'self test';
      await MSU.selftest.run();
    }
  }

  boot().catch(function (e) { MSU.fatal(stage, e); });
})();
