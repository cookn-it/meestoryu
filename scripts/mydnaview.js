// MeeStory U - mydnaview.js: the My DNA page (MeeStory U v11). The reading and the walk are in mydna.js.
// Privacy first: a notice before any file is read; the file is read in the app and never uploaded; nothing is kept
// unless the user presses "Save my result" (only the haplogroups); "Forget my DNA" clears everything.
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const V = { built: false, sec: null, input: null, status: null, out: null, notice: null, forgetArmed: 0, busy: false };
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }
  function isActive() { return V.built && MSU.shell && MSU.shell.current === 'mydna'; }
  const LINE = { y: 'Y-DNA - your father\'s father\'s line', mt: 'mtDNA - your mother\'s mother\'s line' };

  // ---------------------------------------------------------------- the privacy notice (before every first read)
  function noticeText() {
    return [
      el('p', null, el('strong', null, 'Your DNA stays on this PC. '), 'MeeStory U reads the file here, inside the app' +
        (MSU.host.isDesktop ? '' : ' (in this browser tab)') + '. It is never uploaded or sent anywhere - MeeStory U has no server.'),
      el('p', null, 'The raw file is not copied or kept. MeeStory U keeps only the Y-DNA and mtDNA markers it needs, in memory, until you close the app or press ',
        el('strong', null, 'Forget my DNA'), '.'),
      el('p', null, 'Only if you press ', el('strong', null, 'Save my result'), ' are your two haplogroups (the branch names and the counts behind them) saved, in your research file on this PC. ',
        'Forget my DNA deletes that too. An exported project file (Settings → Export) includes a saved result.'),
      el('p', { class: 'muted' }, 'A haplogroup is one line of your family tree - your father\'s father\'s line (Y) or your mother\'s mother\'s line (mt) - out of thousands of ancestors. It says nothing about language or identity on its own.'),
    ];
  }
  function showNotice(then) {
    closeNotice();
    const ok = el('button', { class: 'btn primary', id: 'md-notice-ok', onclick: function () { MSU.mydna.acknowledge(true); closeNotice(); refreshTop(); if (then) then(); } }, 'I understand - read my file');
    const box = el('div', { id: 'md-notice', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'md-notice-h' },
      el('div', { class: 'dl-card md-notice-card' }, el('h2', { id: 'md-notice-h' }, 'Before you load your DNA'), noticeText(),
        el('div', { class: 'row dl-foot' }, el('span', { class: 'grow' }), el('button', { class: 'btn', onclick: closeNotice }, 'Cancel'), ok)));
    box.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeNotice(); });
    document.body.appendChild(box);
    V.notice = box;
    ok.focus();
  }
  function closeNotice() { if (V.notice) { V.notice.remove(); V.notice = null; } }
  // open the file picker, or read a dropped file - always after the notice
  function start(file) {
    if (V.busy) return;
    const go = function () { if (file) read(file); else V.input.click(); };
    if (!MSU.mydna.acknowledged()) showNotice(go); else go();
  }

  // ---------------------------------------------------------------- reading
  function setStatus(text, cls) {
    V.status.textContent = text || '';
    V.status.className = 'md-status ' + (cls || 'muted');
    V.status.hidden = !text;
  }
  async function read(file) {
    V.busy = true;
    refreshTop();
    try {
      setStatus('Reading ' + file.name + ' (' + (file.size / 1048576).toFixed(1) + ' MB) here on this PC…');
      await MSU.nextFrame();
      const kit = await MSU.mydna.readFile(file);
      setStatus('Walking the Y-DNA and mtDNA trees with your markers (Prolog)…');
      await MSU.nextFrame();
      await MSU.mydna.use(kit);
      setStatus('Read in ' + (kit.ms / 1000).toFixed(1) + ' s. Nothing was uploaded; the raw file is not kept.', 'good');
    } catch (e) {
      console.warn('[MSU] My DNA', e);
      setStatus((e && e.kit ? '' : 'Could not read the file: ') + (e && e.message || e), 'bad');
    } finally { V.busy = false; render(); }
  }

  // ---------------------------------------------------------------- drawing the page
  function chipLine(kind, ids) {
    const box = el('div', { class: 'md-line' });
    const show = ids.length > 9 ? [ids[0], '…'].concat(ids.slice(-7)) : ids;
    show.forEach(function (id, j) {
      if (j) box.appendChild(el('span', { class: 'md-arrow' }, '›'));
      if (id === '…') { box.appendChild(el('span', { class: 'muted', title: (ids.length - 8) + ' more branches' }, '… ' + (ids.length - 8) + ' more')); return; }
      box.appendChild(el('button', { class: 'chip small' + (j === show.length - 1 ? ' on' : ''), title: 'Open ' + id + ' on the Trees page', onclick: function () { MSU.treeview.show(kind, id); } }, id));
    });
    return box;
  }
  function markerList(list, kind, yes) {
    const ul = el('ul', { class: 'md-marks' });
    list.forEach(function (mk) {
      ul.appendChild(el('li', null, el('b', null, mk.name), ' ',
        el('span', { class: 'muted' }, (kind === 'y' ? 'position ' + nf(mk.pos) + ': ' : '') + 'your kit ' + mk.call + (yes ? '' : ', the branch has ' + mk.want) + ' · on ' + mk.branch)));
    });
    return ul;
  }
  function prologLine(r) {
    const p = r.prolog || {};
    if (p.state === 'same') return el('div', { class: 'md-prolog good' }, '✓ Prolog walked the same line: walk/2 over ' + nf(p.facts) + ' kit_step facts, ' + p.steps.length + ' steps, ' + Math.round(p.ms) + ' ms.');
    if (p.state === 'differs') return el('div', { class: 'md-prolog bad' }, 'Prolog ended at ' + (p.end || '(nothing)') + ', the JS walk at ' + r.id + ' - the page shows the JS answer. Please send this line to Claude.');
    if (p.state === 'error') return el('div', { class: 'md-prolog warn' }, 'Prolog could not walk it (' + p.msg + ') - the JS walk is shown.');
    return el('div', { class: 'md-prolog muted' }, 'Prolog: working…');
  }
  function resultCard(kind, r) {
    const card = el('div', { class: 'card md-card', 'data-kind': kind });
    card.appendChild(el('div', { class: 'md-kicker muted' }, LINE[kind]));
    if (!r.ok) {
      card.appendChild(el('div', { class: 'md-none' }, r.msg));
      if (r.reason === 'nosnps') card.appendChild(el('div', { class: 'row', style: 'margin-top:10px' },
        el('button', { class: 'btn primary', id: 'md-get-ysnps', onclick: function () { MSU.downloads.show('y_snps'); } }, 'Download the Y marker list…'),
        el('span', { class: 'muted' }, 'Once on this PC; your result appears by itself when it is ready.')));
      if (r.reason === 'notree') card.appendChild(el('div', { class: 'row', style: 'margin-top:10px' },
        el('button', { class: 'btn', onclick: function () { MSU.downloads.show(MSU.trees.DATASET[kind]); } }, 'Download…')));
      return card;
    }
    const m = MSU.trees.model(kind);
    const maxD = m ? m.maxDepth : r.depth;
    card.appendChild(el('div', { class: 'md-big' }, el('i', { class: 'tr-sw', style: 'background:' + MSU.trees.color(kind, r.v) }), r.id,
      r.broad ? el('span', { class: 'tr-badge', title: 'Your kit has no markers further down' }, 'broad branch') : null));
    card.appendChild(el('div', { class: 'md-depth', title: 'How deep the result is on the tree' },
      el('div', { class: 'md-bar' }, el('b', { style: 'width:' + Math.round(100 * r.depth / Math.max(1, maxD)) + '%' })),
      el('span', { class: 'muted' }, 'level ' + r.depth + ' of ' + maxD + ' · ' + nf(r.calls) + ' ' + (kind === 'y' ? 'Y' : 'mtDNA') + ' calls in your file, ' + nf(r.used) + ' of them on this tree (' + nf(r.yesCount) + ' on your line say yes, ' + nf(r.noCount) + ' say no)')));
    card.appendChild(chipLine(kind, r.line));
    card.appendChild(el('p', { class: 'md-why' }, r.why));
    if (r.yes.length) {
      card.appendChild(el('div', { class: 'md-h' }, 'Decided by (the deepest markers that say yes)'));
      card.appendChild(markerList(r.yes.slice(-8).reverse(), kind, true));
    }
    if (r.no.length) {
      const det = el('details', { class: 'md-det' }, el('summary', null, nf(r.no.length) + ' marker' + (r.no.length > 1 ? 's' : '') + ' on your line say no (a misread, a back mutation, or a branch the tree places differently)'));
      det.appendChild(markerList(r.no.slice(0, 12), kind, false));
      card.appendChild(det);
    }
    if (kind === 'y' && r.unmapped) card.appendChild(el('div', { class: 'muted md-small' }, nf(r.unmapped) + ' of your Y calls are markers of branches that are not in your copy of the YFull tree (left out).'));
    card.appendChild(prologLine(r));
    const prog = el('details', { class: 'md-det' }, el('summary', null, 'The Prolog facts made from your kit (kept in memory only)'));
    const pre = el('pre', { class: 'mono md-pre' });
    const lines = r.program.split('\n');
    pre.textContent = lines.slice(0, 60).join('\n') + (lines.length > 60 ? '\n% … and ' + (lines.length - 60) + ' more lines' : '');
    prog.appendChild(pre);
    card.appendChild(prog);
    card.appendChild(el('div', { class: 'row', style: 'margin-top:10px' },
      el('button', { class: 'btn primary', onclick: function () { MSU.treeview.show(kind, r.id); } }, 'Show in the tree'),
      el('button', { class: 'btn', onclick: function () { MSU.shell.open('map'); MSU.map.highlight(kind, r.id); } }, 'Light up on the Map'),
      el('button', { class: 'btn', onclick: function () { openSunburst(kind); } }, 'Sunburst'),
      // v15: the line from your branch back to the root, played back in time on the Map (only the branch name is used)
      MSU.track ? MSU.track.button({ what: 'mine', tree: kind }, '⌖ Track my ' + (kind === 'y' ? 'Y' : 'mt') + ' line', 'btn', 'md-track-' + kind) : null));
    return card;
  }
  function savedCard(s) {
    const card = el('div', { class: 'card md-card md-saved' });
    card.appendChild(el('h2', null, 'Your saved result'));
    card.appendChild(el('p', { class: 'muted' }, 'Saved ' + String(s.savedAt || s.updated || '').slice(0, 10) + ' from a ' + ((s.file && s.file.formatName) || 'raw DNA') + ' file. The raw file was not kept. ' +
      'The \'You\' pins on the tree, the map and the sunburst come from this.'));
    ['y', 'mt'].forEach(function (kind) {
      const b = s[kind];
      const row = el('div', { class: 'md-saved-row' }, el('span', { class: 'md-kicker muted' }, kind === 'y' ? 'Y-DNA' : 'mtDNA'));
      if (!b) row.appendChild(el('span', { class: 'muted' }, 'no result'));
      else {
        row.appendChild(el('button', { class: 'chip on', onclick: function () { MSU.treeview.show(kind, b.id); } }, b.id));
        if (MSU.track) row.appendChild(MSU.track.button({ what: 'mine', tree: kind }, '⌖ Track my ' + (kind === 'y' ? 'Y' : 'mt') + ' line', 'btn small', 'md-saved-track-' + kind)); // v15
        row.appendChild(el('span', { class: 'muted' }, ' level ' + b.depth + ' · ' + b.yesCount + ' yes / ' + b.noCount + ' no' + (b.decidedBy && b.decidedBy.length ? ' · decided by ' + b.decidedBy.slice(-4).join(', ') : '')));
      }
      card.appendChild(row);
    });
    return card;
  }
  function fileCard(f) {
    const tbl = el('div', { class: 'kv' });
    const kv = function (k, v) { tbl.appendChild(el('div', { class: 'k' }, k)); tbl.appendChild(el('div', { class: 'v' }, v)); };
    kv('File', f.name);
    kv('Kit', f.formatName + ' · genome build ' + f.build + (f.buildSaid ? '' : ' (not stated in the file - assumed)'));
    kv('Markers', nf(f.rows) + ' read' + (f.bad ? ' · ' + nf(f.bad) + ' lines not understood (lines ' + f.badLines.join(', ') + (f.bad > f.badLines.length ? ' …' : '') + ')' : ''));
    kv('Y-DNA', f.yCalls ? nf(f.yCalls) + ' calls (of ' + nf(f.yRows) + ' Y lines)' : (f.yRows ? 'no calls in ' + nf(f.yRows) + ' Y lines' : 'no Y lines') + (f.looksFemale ? ' - a woman\'s file' : ''));
    kv('mtDNA', f.mtCalls ? nf(f.mtCalls) + ' calls (of ' + nf(f.mtRows) + ' mtDNA lines)' : 'no mtDNA calls');
    return el('div', { class: 'card md-file' }, el('h2', null, 'Your file'), tbl);
  }
  function openSunburst(kind) {
    MSU.shell.open('charts');
    if (!MSU.charts) return;
    MSU.charts.choose('sunburst');
    MSU.charts.setOption('what', kind);
    MSU.charts.refresh();
  }

  function refreshTop() {
    if (!V.built) return;
    const has = MSU.mydna.hasAnything();
    const live = !!MSU.mydna.result();
    V.openBtn.disabled = V.busy;
    V.saveBtn.hidden = !live;
    const sv = MSU.mydna.saved();
    const res = MSU.mydna.result();
    V.saveBtn.textContent = sv && res && sv.y && res.y && res.y.ok && sv.y.id === res.y.id && (sv.mt && res.mt && res.mt.ok ? sv.mt.id === res.mt.id : true) ? 'Saved ✓ (save again)' : 'Save my result';
    V.forgetBtn.hidden = !has;
    V.forgetBtn.textContent = V.forgetArmed ? 'Sure? Forget it all' : 'Forget my DNA';
    V.forgetBtn.classList.toggle('danger', !!V.forgetArmed);
    V.ackNote.textContent = MSU.mydna.acknowledged() ? 'Privacy notice accepted for this session.' : '';
  }
  function render() {
    if (!V.built) return;
    refreshTop();
    V.out.innerHTML = '';
    const res = MSU.mydna.result();
    if (res) {
      V.out.appendChild(fileCard(res.file));
      const grid = el('div', { class: 'md-grid' }, resultCard('y', res.y), resultCard('mt', res.mt));
      V.out.appendChild(grid);
      V.out.appendChild(el('p', { class: 'muted md-small' }, 'How the walk works: every marker your kit has a call for says yes (the newer base) or no (the older base) for its branch. ' +
        'From the root, the walk steps down to the next branch your kit has markers for - always the step with the best score (yes minus no, plus the best line below it) - and stops where no step scores above 0. ' +
        'mtDNA back mutations (marked !) never count as yes on their own, and PhyloTree\'s fast-changing spots (' + Array.from(MSU.mydna.MT_HOT).join(', ') + ') are left out. A guide, not a lab report.'));
    } else {
      const sv = MSU.mydna.saved();
      if (sv) V.out.appendChild(savedCard(sv));
      else V.out.appendChild(el('div', { class: 'empty-card' }, el('div', null,
        el('div', { class: 'when' }, 'No DNA loaded'),
        el('div', { class: 'what' }, 'Drop your raw DNA file above, or press Open. You get your Y-DNA haplogroup (men) and your mtDNA haplogroup (everyone), ' +
          'with the markers that decided each, and a \'You\' pin on the tree, the map and the sunburst.'))));
    }
  }

  function build(sec) {
    sec.classList.add('md-page');
    V.sec = sec;
    sec.appendChild(el('h1', null, 'My DNA'));
    sec.appendChild(el('p', { class: 'lead' }, 'Load your own raw DNA file to find your Y-DNA and mtDNA haplogroups on the trees. Your file stays on this PC.'));
    // privacy (always visible)
    const priv = el('div', { class: 'card md-privacy' }, el('h2', null, '🔒 Private by design'), noticeText());
    sec.appendChild(priv);
    // drop zone
    V.input = el('input', { type: 'file', id: 'md-file', accept: '.txt,.csv,.tsv,.zip,.gz', hidden: true, onchange: function () {
      const f = V.input.files && V.input.files[0];
      V.input.value = '';
      if (f) read(f); // the notice was shown before the picker opened
    } });
    V.openBtn = el('button', { class: 'btn primary', id: 'md-open', onclick: function () { start(null); } }, 'Open your raw DNA file…');
    V.saveBtn = el('button', { class: 'btn', id: 'md-save', hidden: true, onclick: async function () {
      try { await MSU.mydna.save(); setStatus('Saved: only your two haplogroups and the counts behind them (research file on this PC). The raw file is not kept.', 'good'); }
      catch (e) { setStatus('Could not save: ' + (e && e.message || e), 'bad'); }
      refreshTop();
    } }, 'Save my result');
    V.forgetBtn = el('button', { class: 'btn', id: 'md-forget', hidden: true, onclick: async function () {
      if (!V.forgetArmed) {
        V.forgetArmed = setTimeout(function () { V.forgetArmed = 0; refreshTop(); }, 5000);
        refreshTop();
        return;
      }
      clearTimeout(V.forgetArmed); V.forgetArmed = 0;
      const mine = ['y', 'mt'].map(function (k) { const u = MSU.mydna.you(k); return u ? k + ':' + u.id : ''; });
      await MSU.mydna.forget();
      // the map still lights up your branch? (from "Light up on the Map") - turn that off too
      const lit = MSU.map && MSU.map.lit();
      if (lit && mine.indexOf(lit.tree + ':' + lit.id) >= 0) MSU.map.highlight(null);
      setStatus('Forgotten: your DNA, your result and your saved result are gone from MeeStory U.', 'good');
      render();
    } }, 'Forget my DNA');
    V.ackNote = el('span', { class: 'muted md-small' }, '');
    const zone = el('div', { class: 'md-drop', id: 'md-drop', tabindex: '0', role: 'button', 'aria-label': 'Drop your raw DNA file here, or press Enter to open it',
      onclick: function (ev) { if (ev.target === zone || ev.target.closest('.md-drop-text')) start(null); },
      onkeydown: function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { start(null); ev.preventDefault(); } } },
    el('div', { class: 'md-drop-text' }, el('strong', null, 'Drop your raw DNA file here'),
      el('div', { class: 'muted' }, '23andMe · AncestryDNA · FamilyTreeDNA · MyHeritage - the .txt / .csv, or the .zip / .gz they send')),
    el('div', { class: 'row' }, V.openBtn, V.saveBtn, V.forgetBtn, V.input, V.ackNote));
    sec.appendChild(zone);
    V.status = el('div', { class: 'md-status muted', id: 'md-status', role: 'status', hidden: true });
    sec.appendChild(V.status);
    V.out = el('div', { class: 'md-out', id: 'md-out' });
    sec.appendChild(V.out);
    // drag and drop anywhere on the page
    const over = function (ev) { if (ev.dataTransfer && Array.prototype.indexOf.call(ev.dataTransfer.types || [], 'Files') >= 0) { ev.preventDefault(); zone.classList.add('over'); } };
    sec.addEventListener('dragenter', over);
    sec.addEventListener('dragover', over);
    sec.addEventListener('dragleave', function (ev) { if (!sec.contains(ev.relatedTarget)) zone.classList.remove('over'); });
    sec.addEventListener('drop', function (ev) {
      zone.classList.remove('over');
      const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (!f) return;
      ev.preventDefault();
      start(f);
    });
    // a file dropped anywhere else in the window must not be opened by the window itself
    window.addEventListener('dragover', function (ev) { ev.preventDefault(); });
    window.addEventListener('drop', function (ev) { if (!sec.contains(ev.target)) { ev.preventDefault(); if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) MSU.shell.status('To load a DNA file, open the My DNA page and drop it there.'); } });
    V.built = true;
    MSU.on('mydna', function () { if (V.built) render(); });
    MSU.on('page', function (id) { if (id === 'mydna') render(); });
    // the Y marker list arrived (downloaded) while a kit is in memory: walk the Y tree again
    MSU.on('data', function (e) {
      const res = MSU.mydna.result(), kit = MSU.mydna.kit();
      if (e && e.id === 'y_snps' && kit && res && res.y && !res.y.ok && res.y.reason === 'nosnps') MSU.mydna.use(kit);
    });
    render();
  }

  MSU.mydnaview = {
    build: build,
    render: render,
    start: start,
    // hooks for the self test
    test: {
      showNotice: showNotice, closeNotice: closeNotice,
      noticeOpen: function () { return !!V.notice; },
      read: read,
      outText: function () { return V.out ? V.out.textContent : ''; },
      statusText: function () { return V.status ? V.status.textContent : ''; },
    },
  };
})();
