// MeeStory U - downloads.js: the first-run download screen for the datasets that are not shipped
// (their licence does not clearly allow re-sharing): YFull Y tree, AADR samples.
// Downloaded once, converted on this PC, kept in the data folder -> works offline after.
// If the download is not possible (offline, a site blocks it), "Load file..." takes a file E downloaded himself.
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const today = function () { return new Date().toISOString().slice(0, 10); };

  // How each first-run dataset is fetched and converted. ui.phase(text), ui.progress(received, total)
  const PIPES = {
    y_tree: {
      download: async function (d, ui) {
        ui.phase('Downloading the YFull tree');
        const text = await MSU.host.fetchText('y_tree', d.url, ui.progress);
        return PIPES.y_tree.convert(text, d.url, 'download');
      },
      convert: function (text, from, how) {
        return { set: MSU.convert.yfullJson(text, 'YFull current_tree.json'), version: 'YFull YTree (current_tree.json, ' + today() + ')', date: today(), sourceUrl: from, how: how };
      },
      accept: '.json',
    },
    aadr: {
      download: async function (d, ui) {
        ui.phase('Asking Harvard Dataverse for the newest file list');
        const listUrl = d.dataverse.server + '/api/datasets/:persistentId/?persistentId=' + d.dataverse.doi;
        const listing = await MSU.host.fetchText('aadr_list', listUrl, null);
        const pick = MSU.convert.dataverseAnno(listing, d.dataverse.server);
        ui.phase('Downloading ' + pick.name + (pick.size ? ' (' + (pick.size / 1048576).toFixed(0) + ' MB)' : ''));
        const text = await MSU.host.fetchText('aadr', pick.url, ui.progress);
        const res = PIPES.aadr.convert(text, pick.url, 'download');
        res.version = pick.version;
        res.date = pick.date || today();
        return res;
      },
      convert: function (text, from, how) {
        return { set: MSU.convert.aadrAnno(text, from), version: 'AADR .anno file (' + from + ')', date: today(), sourceUrl: from, how: how };
      },
      accept: '.anno,.txt,.tsv',
    },
    // v11: My DNA's Y marker list (Yleaf positions, hg19)
    y_snps: {
      download: async function (d, ui) {
        ui.phase('Downloading the Y marker list (Yleaf)');
        const text = await MSU.host.fetchText('y_snps', d.url, ui.progress);
        return PIPES.y_snps.convert(text, d.url, 'download');
      },
      convert: function (text, from, how) {
        return { set: MSU.convert.yleafPositions(text, 'Yleaf hg19 new_positions.txt'), version: 'Yleaf hg19 new_positions.txt (' + today() + ')', date: today(), sourceUrl: from, how: how };
      },
      accept: '.txt,.tsv',
    },
  };

  let box = null;
  const rows = {}; // id -> { bar, text, btns }
  let busy = 0;

  function fmtMB(n) { return (n / 1048576).toFixed(1) + ' MB'; }

  function rowFor(d) {
    const bar = el('div', { class: 'dl-bar' }, el('i'));
    const have = MSU.data.ready(d.id) || MSU.data.status[d.id] === 'ondisk';
    const text = el('div', { class: 'dl-status muted' }, have ? 'Ready on this PC' : 'Not downloaded yet');
    const file = el('input', { type: 'file', accept: PIPES[d.id].accept, hidden: true,
      onchange: function () { if (file.files && file.files[0]) loadFile(d.id, file.files[0]); file.value = ''; } });
    const dlBtn = el('button', { class: 'btn primary', onclick: function () { run(d.id); } }, have ? 'Download again' : 'Download');
    const fileBtn = el('button', { class: 'btn', title: 'Use a file you downloaded yourself: ' + (d.fileHint || ''), onclick: function () { file.click(); } }, 'Load file…');
    rows[d.id] = { bar: bar, text: text, btns: [dlBtn, fileBtn] };
    return el('div', { class: 'dl-row', 'data-ds': d.id },
      el('div', { class: 'dl-head' }, el('strong', null, d.name), el('span', { class: 'muted' }, ' · about ' + d.approxMB + ' MB' + (d.lazy ? ' · only for My DNA' : ''))),
      el('div', { class: 'muted dl-what' }, d.what),
      el('div', { class: 'dl-lic' }, 'Licence: ' + d.licence),
      bar, text, el('div', { class: 'row', style: 'margin-top:6px' }, dlBtn, fileBtn, file));
  }

  function setRow(id, pct, msg, cls) {
    const r = rows[id];
    if (!r) return;
    if (pct !== null) r.bar.firstChild.style.width = Math.max(0, Math.min(100, pct)) + '%';
    r.bar.classList.toggle('bad', cls === 'bad');
    r.bar.classList.toggle('good', cls === 'good');
    r.text.textContent = msg;
    r.text.className = 'dl-status ' + (cls === 'bad' ? 'bad' : cls === 'good' ? 'good' : 'muted');
  }
  function lock(id, on) { const r = rows[id]; if (r) r.btns.forEach(function (b) { b.disabled = on; }); }

  async function finishOne(id, res) {
    setRow(id, 99, 'Checking and saving…');
    await MSU.nextFrame();
    const rec = await MSU.data.saveDownloaded(id, res);
    setRow(id, 100, 'Ready: ' + rec.rows.toLocaleString('en-US') + ' rows' + (rec.skipped ? ', ' + rec.skipped + ' skipped (listed on the Sources page)' : '') + '. Works offline from now on.', 'good');
    if (rows[id]) rows[id].btns[0].textContent = 'Download again';
    refreshFooter();
    MSU.emit('status', MSU.sources.get(id).name + ' is ready (' + rec.rows.toLocaleString('en-US') + ' rows).');
  }

  async function run(id) {
    const d = MSU.sources.get(id);
    busy++; lock(id, true); refreshFooter();
    const t0 = performance.now();
    const ui = {
      phase: function (t) { setRow(id, null, t + '…'); },
      progress: function (got, total) {
        const pct = total ? got / total * 95 : null;
        setRow(id, pct, (total ? Math.round(got / total * 100) + '% · ' : '') + fmtMB(got) + (total ? ' of ' + fmtMB(total) : '') +
          ' · ' + Math.round((performance.now() - t0) / 1000) + ' s');
      },
    };
    try {
      setRow(id, 2, 'Starting…');
      const res = await PIPES[id].download(d, Object.assign(ui, {
        phase: function (t) { setRow(id, null, t + '…'); },
      }));
      setRow(id, 97, 'Converting on this PC…');
      await finishOne(id, res);
    } catch (e) {
      console.error('[MSU] download ' + id + ' failed', e);
      setRow(id, 0, 'Could not download: ' + (e && e.message || e) + '. Try again, or use "Load file…" with ' + (d.fileHint || 'the file') + '.', 'bad');
    } finally { busy--; lock(id, false); refreshFooter(); }
  }

  async function loadFile(id, file) {
    busy++; lock(id, true); refreshFooter();
    try {
      setRow(id, 20, 'Reading ' + file.name + ' (' + fmtMB(file.size) + ')…');
      const text = await file.text();
      setRow(id, 60, 'Converting on this PC…');
      await MSU.nextFrame();
      const res = PIPES[id].convert(text, 'file: ' + file.name, 'file');
      await finishOne(id, res);
    } catch (e) {
      setRow(id, 0, 'That file did not work: ' + (e && e.message || e), 'bad');
    } finally { busy--; lock(id, false); refreshFooter(); }
  }

  let footer = null;
  function refreshFooter() {
    if (!footer) return;
    footer.innerHTML = '';
    const missing = MSU.data.missingFirstRun();
    if (!missing.length) {
      footer.appendChild(el('span', { class: 'good grow' }, 'All datasets are on this PC. MeeStory U works offline now.'));
      footer.appendChild(el('button', { class: 'btn primary', onclick: downloads.close }, 'Continue'));
      return;
    }
    footer.appendChild(el('span', { class: 'muted grow' }, busy ? 'Working - you can keep this open or close it; it carries on.' : missing.length + ' still to get.'));
    footer.appendChild(el('button', { class: 'btn primary', disabled: busy > 0, onclick: function () { missing.forEach(function (d) { run(d.id); }); } }, 'Download all'));
    footer.appendChild(el('button', { class: 'btn', onclick: function () { MSU.settings.set('downloadsSkipped', true); downloads.close(); MSU.emit('status', 'You can download the datasets later on the Sources page.'); } }, busy ? 'Hide' : 'Skip for now'));
  }

  const downloads = {
    PIPES: PIPES,
    isOpen: function () { return !!box; },
    // After start-up: show the screen when a first-run dataset is missing (unless E chose "Skip for now").
    maybeShow: function () {
      if (MSU.data.missingFirstRun().length && !MSU.settings.get('downloadsSkipped')) downloads.show();
    },
    show: function (focusId) {
      if (box) { box.hidden = false; return; }
      const list = MSU.sources.DATASETS.filter(function (d) { return !d.shipped; });
      box = el('div', { id: 'downloads', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Datasets to download once' });
      const card = el('div', { class: 'dl-card' });
      card.appendChild(el('h2', null, 'Datasets to download once'));
      card.appendChild(el('p', { class: 'muted' },
        'These datasets are not shipped inside MeeStory U because their licence does not clearly allow sharing copies. ' +
        'MeeStory U downloads them once from the source, converts them on this PC and keeps them in its data folder - after that it works offline.'));
      // v11: a lazy dataset (only one page needs it) is listed when that page asks for it, or once it is on this PC
      list.forEach(function (d) { if (!d.lazy || focusId === d.id || MSU.data.ready(d.id) || MSU.data.status[d.id] === 'ondisk') card.appendChild(rowFor(d)); });
      footer = el('div', { class: 'row dl-foot' });
      card.appendChild(footer);
      box.appendChild(card);
      document.body.appendChild(box);
      refreshFooter();
      const f = focusId && rows[focusId] ? rows[focusId].btns[0] : card.querySelector('button.primary');
      if (f) f.focus();
    },
    close: function () { if (box) { box.remove(); box = null; footer = null; Object.keys(rows).forEach(function (k) { delete rows[k]; }); } },
    run: run,
  };
  MSU.downloads = downloads;
})();
