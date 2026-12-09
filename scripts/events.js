// MeeStory U v14 - events.js: the "What happened" box on the Map (bottom-right corner) + your own events.
//   The events list (dataset 'events', web\data\events.json, made from tools\data_src\events.json) and your own events
//   (store kind 'events', carried by Export / Import project) - shown for the Map's time window (Play and dragging included).
//   Context, not proof: every event shows its source and how sure it is; debated ones say "debated".
//   Paused, or playing at 0.3x or slower: the full text. Faster: only the titles. Click an event = more + its source.
//
//   MSU.events.box()                 the box element (map.js puts it on the map)
//   MSU.events.onTime(win, dir, sp)  map.js: the time window changed ({ from, to } BP, null = open end), Play direction, speed
//   MSU.events.matches(win)          every event (shipped + yours) whose dates touch the window, main ones first
//   MSU.events.add(rec) / remove(id) / mine()   your own events
//   MSU.events.parseWhen(text)       "1500 BC", "AD 1200-1300", "45000-40000 BP", "y -1000", "bp 3000" -> { from, to } BP
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const TAU = Math.PI * 2;
  const KIND = 'events';           // store kind (your own events)
  const SHOW = 3;                  // events shown at once (the main ones)
  const FADE_MS = 160;
  const KINDS = [['migration', 'Migration'], ['people', 'People + cultures'], ['languages', 'Languages + writing'], ['climate', 'Climate'], ['history', 'History']];
  const SURE = [['well', 'well dated'], ['estimate', 'estimate'], ['debated', 'debated']];
  const kindName = function (k) { const x = KINDS.find(function (p) { return p[0] === k; }); return x ? x[1] : k; };
  // the same kind has the same colour everywhere: register the fixed order once (like the map's top branches)
  if (MSU.palettes && MSU.palettes.indexFor) KINDS.forEach(function (k) { MSU.palettes.indexFor('event_kind', k[0]); });
  const sureName = function (k) { const x = SURE.find(function (p) { return p[0] === k; }); return x ? x[1] : k; };

  const E = {
    box: null, body: null, space: 'main',
    win: { from: null, to: null }, dir: 0, speed: 1,
    mine: [], mineLoaded: false, cache: null,
    shown: [], total: 0, mode: 'full', prompt: false, open: null, adding: false, all: false,
    key: '', fadeTimer: 0, markers: [], lastError: '',
  };

  // ---------------------------------------------------------------- years
  function fmtYear(bp) { return MSU.map && MSU.map.fmtYear ? MSU.map.fmtYear(bp) : Math.round(bp).toLocaleString('en-US') + ' BP'; }
  function whenText(ev) {
    if (ev.from === ev.to) return (ev.from < 0 ? 'AD ' + (1950 - ev.from) : fmtYear(ev.from));
    const y = function (bp) { return bp < 0 ? 'AD ' + (1950 - bp) : fmtYear(bp); };
    return y(ev.from) + ' – ' + y(ev.to);
  }
  // your own dates: "1500 BC", "AD 1200", "1200" (= AD), "45000 BP", "3,000 years ago", ranges with - or "to",
  // and the list's own forms ("bp 7000-5000", "y -1000--930"). -> { from, to } BP (from = the older end) or null
  function parseOne(t, unit) {
    t = t.trim().replace(/,/g, '');
    let m = /^(\d+)\s*(bp|ya|years ago|yrs ago|ka)?$/i.exec(t);
    if (m && (m[2] || unit === 'bp')) {
      const n = Number(m[1]) * (/^ka$/i.test(m[2] || '') ? 1000 : 1);
      return { bp: n, unit: 'bp' };
    }
    m = /^(ad|ce)?\s*(\d+)\s*(ad|ce|bc|bce)?$/i.exec(t);
    if (!m) return null;
    const n = Number(m[2]);
    let u = (m[1] || m[3] || '').toLowerCase();
    if (!u) u = unit || (n > 2100 ? 'bp' : 'ad');
    if (u === 'bp') return { bp: n, unit: 'bp' };
    if (u === 'bc' || u === 'bce') return { bp: MSU.convert.yearToBp(-n), unit: 'bc' };
    return { bp: MSU.convert.yearToBp(n), unit: 'ad' };
  }
  function parseWhen(text) {
    const s = String(text || '').trim().replace(/[–—]/g, '-').replace(/\s+to\s+/i, ' - ');
    if (!s) return null;
    const own = MSU.convert.parseWhen(s);
    if (own) return own;
    const m = /^(.+?\d\s*(?:bp|ya|ka|bc|bce|ad|ce|years ago)?)\s*-\s*((?:ad|ce)?\s*\d.*)$/i.exec(s);
    if (m) {
      let b = parseOne(m[2]);
      let a = parseOne(m[1], b && b.unit !== 'ad' ? b.unit : undefined);
      if (!a || !b) return null;
      if (a.unit === 'bc' && !/bc|ad|ce/i.test(m[2])) b = parseOne(m[2], 'bc'); // "500-300 BC" style: the unit sits on the end
      if (!b) return null;
      return { from: Math.max(a.bp, b.bp), to: Math.min(a.bp, b.bp) };
    }
    const one = parseOne(s);
    return one ? { from: one.bp, to: one.bp } : null;
  }

  // ---------------------------------------------------------------- the events (shipped + yours)
  function shipped() {
    const set = MSU.data && MSU.data.get('events');
    if (!set) return [];
    if (E.cache && E.cache.set === set) return E.cache.list;
    const c = function (n) { return set.columns.indexOf(n); };
    const I = { id: c('id'), from: c('bp_from'), to: c('bp_to'), lat: c('lat'), lon: c('lon'), place: c('place'), region: c('region'), kind: c('kind'),
      sure: c('sure'), rank: c('rank'), title: c('title'), text: c('text'), source: c('source'), url: c('url') };
    const list = set.rows.map(function (r) {
      const o = {};
      Object.keys(I).forEach(function (k) { o[k] = r[I[k]]; });
      return o;
    });
    E.cache = { set: set, list: list };
    return list;
  }
  function fromRecord(r) {
    const w = parseWhen(r.when) || { from: Number(r.from), to: Number(r.to) };
    const lat = r.lat === '' || r.lat === null || r.lat === undefined ? NaN : Number(r.lat);
    const lon = r.lon === '' || r.lon === null || r.lon === undefined ? NaN : Number(r.lon);
    return {
      id: r.id, from: w.from, to: w.to, lat: lat, lon: lon, place: r.place || '', region: MSU.scope && isFinite(lat) && isFinite(lon) ? (MSU.scope.regionOf(lat, lon) || 'all') : 'all',
      kind: r.kind || 'history', sure: r.sure || 'estimate', rank: 1, title: r.title || String(r.text || '').slice(0, 60), text: r.text || '',
      source: r.source || '', url: r.url || '', when: r.when || '', yours: true,
    };
  }
  function all() { return shipped().concat(E.mine); }
  // the dates touch the window: the event's older end is not younger than the window's young end, and the other way round
  function overlaps(ev, win) {
    return (win.to === null || win.to === undefined || ev.from >= win.to) && (win.from === null || win.from === undefined || ev.to <= win.from);
  }
  // main ones first: rank (1 = main), then your own, then the narrower date (more about this window), then the older
  function order(a, b) {
    return (a.rank - b.rank) || ((b.yours ? 1 : 0) - (a.yours ? 1 : 0)) || ((a.from - a.to) - (b.from - b.to)) || (b.from - a.from) || String(a.id).localeCompare(String(b.id));
  }
  function matches(win) { return all().filter(function (ev) { return isFinite(ev.from) && isFinite(ev.to) && overlaps(ev, win || E.win); }).sort(order); }

  // ---------------------------------------------------------------- your own events (store kind 'events')
  function store() { return MSU.store.space(E.space); }
  async function loadMine() {
    try {
      const list = await store().list(KIND);
      E.mine = list.map(fromRecord).filter(function (ev) { return isFinite(ev.from) && isFinite(ev.to); });
      E.lastError = '';
    } catch (e) { E.mine = []; E.lastError = String(e && e.message || e); }
    E.mineLoaded = true;
    refresh();
    return E.mine;
  }
  // rec = { when, place, lat, lon, text, source, url, kind, sure, title } -> the saved record (throws with a plain reason)
  async function add(rec) {
    const w = parseWhen(rec.when);
    if (!w) throw new Error('the date was not understood - try "1500 BC", "AD 1200-1300" or "45000-40000 BP"');
    const text = String(rec.text || '').trim();
    if (!text) throw new Error('write what happened');
    const source = String(rec.source || '').trim();
    if (!source) throw new Error('every event needs a source (a book, a paper, a web page) - honest research');
    const lat = rec.lat === '' || rec.lat === null || rec.lat === undefined ? '' : Number(rec.lat);
    const lon = rec.lon === '' || rec.lon === null || rec.lon === undefined ? '' : Number(rec.lon);
    if ((lat === '') !== (lon === '')) throw new Error('give both lat and lon, or neither');
    if (lat !== '' && (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)) throw new Error('lat must be -90 to 90 and lon -180 to 180');
    const url = String(rec.url || '').trim();
    if (url && !/^https?:\/\//i.test(url)) throw new Error('the link must start with http:// or https://');
    const saved = await store().put(KIND, {
      id: rec.id, when: String(rec.when).trim(), from: w.from, to: w.to, place: String(rec.place || '').trim(), lat: lat, lon: lon,
      kind: KINDS.some(function (k) { return k[0] === rec.kind; }) ? rec.kind : 'history',
      sure: SURE.some(function (k) { return k[0] === rec.sure; }) ? rec.sure : 'estimate',
      title: String(rec.title || '').trim() || text.slice(0, 60), text: text, source: source, url: url,
    });
    await loadMine();
    return saved;
  }
  async function remove(id) {
    const ok = await store().remove(KIND, id);
    if (E.open === id) E.open = null;
    await loadMine();
    return ok;
  }

  // ---------------------------------------------------------------- the box
  function on() { return !MSU.map || MSU.map.options().events !== false; }
  function isAllTime(win) { return (win.from === null || win.from === undefined) && (win.to === null || win.to === undefined); }
  function color(kind) { return MSU.palettes ? MSU.palettes.colorFor('event_kind', kind) : '#888'; }
  function sureBadge(ev) { return el('span', { class: 'ev-sure ev-sure-' + ev.sure, title: 'How sure: ' + sureName(ev.sure) }, sureName(ev.sure)); }
  // links: website = a new tab; desktop = copy (the desktop window has no browser tabs) - like the Sources page
  function sourceLink(ev) {
    if (!ev.url) return el('span', null, ev.source);
    return el('a', { href: ev.url, target: '_blank', rel: 'noopener', title: MSU.host && MSU.host.isDesktop ? 'Click to copy the link' : ev.url,
      onclick: function (e) {
        if (!(MSU.host && MSU.host.isDesktop)) return;
        e.preventDefault();
        const done = function () { if (MSU.shell) MSU.shell.status('Link copied: ' + ev.url); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ev.url).then(done, done); else done();
      } }, ev.source);
  }

  function box() {
    if (E.box) return E.box;
    const b = el('div', { class: 'map-ui map-events', id: 'map-events', role: 'region', 'aria-label': 'What happened', 'aria-live': 'polite' });
    E.box = b;
    b.appendChild(el('div', { class: 'ev-head' },
      el('strong', null, 'What happened'),
      el('span', { class: 'muted ev-when', id: 'ev-when' }, ''),
      el('div', { class: 'grow' }),
      el('button', { class: 'tbtn ev-add', id: 'ev-add', title: 'Add your own event (kept with your research)', 'aria-label': 'Add event', onclick: function () { E.adding = !E.adding; E.open = null; refresh(); } }, '＋'),
      el('button', { class: 'tbtn mr-close', id: 'ev-close', title: 'Hide the box (Layers: What happened)', 'aria-label': 'Hide What happened', onclick: function () { if (MSU.map) MSU.map.setOption('events', false); refresh(); } }, '✕')));
    E.body = el('div', { class: 'ev-body', id: 'ev-body' });
    b.appendChild(E.body);
    MSU.on('store', function (e) { if (e && e.space === E.space && (e.kind === KIND || e.action === 'import')) loadMine(); });
    MSU.on('data', function () { E.cache = null; refresh(); });
    MSU.on('setting', function (e) { if (e && e.key === 'map') refresh(); }); // BP / BC-AD labels, the layer switch
    MSU.on('palette', refresh);
    if (!E.mineLoaded) loadMine();
    refresh();
    return b;
  }

  // map.js calls this whenever the time window moves (Play every frame) - cheap: only draws again when something changed
  function onTime(win, dir, speed) {
    E.win = { from: win.from === undefined ? null : win.from, to: win.to === undefined ? null : win.to };
    E.dir = dir || 0;
    E.speed = Number(speed) || 1;
    render(false);
  }
  function refresh() { E.key = ''; render(true); }

  function render(force) {
    if (!E.box) return;
    const visible = on();
    E.box.hidden = !visible;
    const ml = MSU.$('#map-layer-events'); if (ml) ml.checked = visible;
    const playing = E.dir !== 0;
    const full = !playing || E.speed <= (MSU.map ? MSU.map.FULL_TEXT_SPEED : 0.3);
    E.mode = full ? 'full' : 'titles';
    E.prompt = !playing && isAllTime(E.win);
    const list = E.prompt ? [] : matches(E.win);
    E.total = list.length;
    E.shown = list.slice(0, SHOW);
    const key = [visible, E.mode, E.prompt, E.open, E.adding, E.all, E.mine.length, E.total, E.shown.map(function (x) { return x.id; }).join(','),
      E.all ? list.map(function (x) { return x.id; }).join(',') : '', MSU.map ? MSU.map.options().units : ''].join('|');
    const whenEl = MSU.$('#ev-when', E.box);
    if (whenEl) whenEl.textContent = E.prompt ? '' : (MSU.map && MSU.map.fmtYear ? rangeText(E.win) : '');
    if (!force && key === E.key) return;
    const changed = E.key !== '' && E.key.split('|')[8] !== key.split('|')[8];
    E.key = key;
    if (!visible) { E.markers = []; if (MSU.map) MSU.map.redraw(); return; }
    // fade out + in while Play runs and the events change (not for the user's own clicks)
    if (playing && changed && !E.open && !E.adding && !reducedMotion()) {
      E.body.classList.add('ev-fade');
      clearTimeout(E.fadeTimer);
      E.fadeTimer = setTimeout(function () { fill(list); E.body.classList.remove('ev-fade'); }, FADE_MS);
    } else {
      clearTimeout(E.fadeTimer);
      E.body.classList.remove('ev-fade');
      fill(list);
    }
    if (MSU.map) MSU.map.redraw();
  }
  function reducedMotion() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function rangeText(w) {
    const a = w.from === null ? 'any time' : fmtYear(w.from), b = w.to === null ? 'today' : fmtYear(w.to);
    return a + ' – ' + b;
  }

  function fill(list) {
    const B = E.body;
    B.innerHTML = '';
    if (E.adding) { B.appendChild(addForm()); return; }
    if (E.open) {
      const ev = all().find(function (x) { return x.id === E.open; });
      if (ev) { B.appendChild(detail(ev)); return; }
      E.open = null;
    }
    if (!MSU.data || !MSU.data.get('events')) {
      B.appendChild(el('p', { class: 'muted ev-note' }, 'The events list is not loaded' + (MSU.data && MSU.data.errors.events ? ' (' + MSU.data.errors.events + ')' : '') +
        ' - run build-EXE.bat / run.bat (they make web\\data\\events.json). Your own events still show here.'));
    }
    if (E.prompt) {
      B.appendChild(el('p', { class: 'muted ev-note' }, 'Pick a time window on the slider, step through time with ⏮ ⏭ (, and . keys) or press ▶ Play - the main events of that time show here. ' +
        all().length.toLocaleString('en-US') + ' events in the list' + (E.mine.length ? ', ' + E.mine.length + ' of them yours' : '') + '.'));
      return;
    }
    if (!list.length) { B.appendChild(el('p', { class: 'muted ev-note' }, 'No events in the list for this time.')); return; }
    const shown = E.all ? list : list.slice(0, SHOW);
    const ul = el('ol', { class: 'ev-list' + (E.mode === 'titles' ? ' titles' : '') + (E.all ? ' all' : '') });
    shown.forEach(function (ev, i) {
      const li = el('li', { class: 'ev-item', 'data-ev': ev.id },
        el('button', { class: 'ev-pick', title: 'More + the source', onclick: function () { E.open = ev.id; refresh(); } },
          el('span', { class: 'ev-num', style: 'background:' + color(ev.kind) }, i < SHOW ? String(i + 1) : '·'),
          el('span', { class: 'ev-title' }, ev.title),
          ev.yours ? el('span', { class: 'ev-yours' }, 'yours') : null,
          ev.sure === 'debated' ? el('span', { class: 'ev-sure ev-sure-debated' }, 'debated') : null));
      if (E.mode === 'full') {
        li.appendChild(el('div', { class: 'ev-meta muted' }, whenText(ev) + (ev.place ? ' · ' + ev.place : '') + ' · ' + kindName(ev.kind)));
        if (!E.all) li.appendChild(el('div', { class: 'ev-text' }, ev.text));
        li.appendChild(el('div', { class: 'ev-src muted' }, sureBadge(ev), ' Source: ', sourceLink(ev)));
      }
      ul.appendChild(li);
    });
    B.appendChild(ul);
    const foot = el('div', { class: 'ev-foot' });
    if (list.length > SHOW) foot.appendChild(el('button', { class: 'linkish', id: 'ev-more', onclick: function () { E.all = !E.all; refresh(); } }, E.all ? 'Show the main ' + SHOW : '+ ' + (list.length - SHOW) + ' more in this time'));
    foot.appendChild(el('span', { class: 'muted ev-disclaim' }, 'Context, not proof.'));
    B.appendChild(foot);
  }

  function detail(ev) {
    const d = el('div', { class: 'ev-detail' });
    d.appendChild(el('button', { class: 'linkish ev-back', onclick: function () { E.open = null; refresh(); } }, '← Back'));
    d.appendChild(el('h3', null, el('span', { class: 'ev-dot', style: 'background:' + color(ev.kind) }), ev.title, ev.yours ? el('span', { class: 'ev-yours' }, 'yours') : null));
    const kv = el('div', { class: 'kv' });
    const row = function (k, v) { kv.appendChild(el('div', { class: 'k' }, k)); kv.appendChild(el('div', { class: 'v' }, v)); };
    row('When', whenText(ev) + (ev.yours && ev.when ? ' (you wrote "' + ev.when + '")' : ''));
    row('Where', (ev.place || '-') + (isFinite(ev.lat) && isFinite(ev.lon) ? ' (' + ev.lat.toFixed(1) + ', ' + ev.lon.toFixed(1) + ')' : ''));
    row('Kind', kindName(ev.kind));
    row('How sure', sureBadge(ev));
    row('Source', sourceLink(ev));
    d.appendChild(el('p', { class: 'ev-text' }, ev.text));
    d.appendChild(kv);
    d.appendChild(el('p', { class: 'muted ev-note' }, ev.sure === 'debated' ? 'Debated: scholars disagree about this. Read the source before you build on it.'
      : 'Context, not proof: the box shows what happened about this time - it does not link it to the samples or words on the map.'));
    if (ev.yours) {
      d.appendChild(el('div', { class: 'row' }, el('button', { class: 'btn small', id: 'ev-remove', onclick: function () {
        remove(ev.id).then(function () { if (MSU.shell) MSU.shell.status('Your event was removed'); });
      } }, 'Remove my event')));
    }
    return d;
  }

  function addForm() {
    const f = el('form', { class: 'ev-form', id: 'ev-form', onsubmit: function (e) { e.preventDefault(); save(); } });
    const field = function (label, input, hint) { return el('label', { class: 'ev-field' }, el('span', null, label), input, hint ? el('span', { class: 'muted ev-hint' }, hint) : null); };
    const w = E.win;
    const iWhen = el('input', { type: 'text', id: 'ev-f-when', required: true, placeholder: '1500 BC, AD 1200-1300, 45000-40000 BP',
      value: isAllTime(w) ? '' : (w.from === null ? fmtYear(w.to) : fmtYear(w.from)).replace(/,/g, '') });
    const iPlace = el('input', { type: 'text', id: 'ev-f-place', placeholder: 'Ile-Ife, Nigeria' });
    const iLat = el('input', { type: 'number', id: 'ev-f-lat', step: 'any', min: '-90', max: '90', placeholder: 'lat' });
    const iLon = el('input', { type: 'number', id: 'ev-f-lon', step: 'any', min: '-180', max: '180', placeholder: 'lon' });
    const iTitle = el('input', { type: 'text', id: 'ev-f-title', placeholder: 'short title (optional)' });
    const iText = el('textarea', { id: 'ev-f-text', rows: '3', required: true, placeholder: 'What happened, in your own words' });
    const iSource = el('input', { type: 'text', id: 'ev-f-source', required: true, placeholder: 'book, paper or page' });
    const iUrl = el('input', { type: 'url', id: 'ev-f-url', placeholder: 'https://… (optional)' });
    const iKind = el('select', { id: 'ev-f-kind' }); KINDS.forEach(function (k) { iKind.appendChild(el('option', { value: k[0] }, k[1])); }); iKind.value = 'history';
    const iSure = el('select', { id: 'ev-f-sure' }); SURE.forEach(function (k) { iSure.appendChild(el('option', { value: k[0] }, k[1])); }); iSure.value = 'estimate';
    const err = el('p', { class: 'ce-err', id: 'ev-f-err', hidden: true });
    f.appendChild(el('h3', null, 'Add your own event'));
    f.appendChild(field('When', iWhen));
    f.appendChild(field('Place', iPlace));
    f.appendChild(el('div', { class: 'ev-latlon' }, field('Lat', iLat), field('Lon', iLon),
      el('button', { type: 'button', class: 'btn small', title: 'Use the middle of the map view', onclick: function () {
        const c = MSU.map && MSU.map.centre ? MSU.map.centre() : null;
        if (c) { iLat.value = c[0].toFixed(2); iLon.value = c[1].toFixed(2); }
      } }, 'Map middle')));
    f.appendChild(field('Title', iTitle));
    f.appendChild(field('What happened', iText));
    f.appendChild(field('Source', iSource, 'needed - every event names where it comes from'));
    f.appendChild(field('Link', iUrl));
    f.appendChild(el('div', { class: 'ev-latlon' }, field('Kind', iKind), field('How sure', iSure)));
    f.appendChild(err);
    f.appendChild(el('div', { class: 'row' },
      el('button', { type: 'submit', class: 'btn primary small', id: 'ev-f-save' }, 'Save'),
      el('button', { type: 'button', class: 'btn small', onclick: function () { E.adding = false; refresh(); } }, 'Cancel')));
    function save() {
      err.hidden = true;
      add({ when: iWhen.value, place: iPlace.value, lat: iLat.value, lon: iLon.value, title: iTitle.value, text: iText.value, source: iSource.value, url: iUrl.value, kind: iKind.value, sure: iSure.value })
        .then(function (r) { E.adding = false; E.open = r.id; refresh(); if (MSU.shell) MSU.shell.status('Your event was saved with your research'); },
          function (e) { err.textContent = String(e && e.message || e); err.hidden = false; });
    }
    setTimeout(function () { try { iWhen.focus(); } catch (e) { /* ignore */ } }, 0);
    return f;
  }

  // ---------------------------------------------------------------- on the map: the shown events' places, numbered like the box
  function drawOnMap(ctx, v) {
    E.markers = [];
    if (!E.box || E.box.hidden || !v.proj || E.prompt || E.adding) return 0;
    const list = E.open ? all().filter(function (x) { return x.id === E.open; }) : E.shown;
    const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
    ctx.font = '700 10.5px ' + font;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    list.forEach(function (ev, i) {
      if (!isFinite(ev.lat) || !isFinite(ev.lon)) return;
      let p = null;
      try { p = v.proj([ev.lon, ev.lat]); } catch (e) { p = null; }
      if (!p) return;
      const x = p[0] * v.k + v.x, y = p[1] * v.k + v.y;
      if (x < -20 || x > v.w + 20 || y < -20 || y > v.h + 20) return;
      const r = 8.5;
      ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
      ctx.fillStyle = color(ev.kind); ctx.fill();
      ctx.lineWidth = 1.8; ctx.strokeStyle = v.C.halo; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillText(E.open ? '•' : String(i + 1), x, y + 0.5);
      E.markers.push({ id: ev.id, x: x, y: y });
    });
    // a little ring so the markers are not mistaken for samples
    ctx.globalAlpha = 1;
    return E.markers.length;
  }

  MSU.events = {
    KINDS: KINDS, SURE: SURE, SHOW: SHOW,
    box: box, onTime: onTime, refresh: refresh,
    matches: matches, overlaps: overlaps, all: all,
    parseWhen: parseWhen,
    add: add, remove: remove, mine: function () { return E.mine.slice(); }, reload: loadMine,
    // the self test keeps its own events in its own project space (then deletes it)
    useSpace: async function (name) { E.space = name || 'main'; await loadMine(); return E.space; },
    drawOnMap: drawOnMap,
    state: function () {
      return { visible: !!(E.box && !E.box.hidden), mode: E.mode, prompt: E.prompt, total: E.total, shown: E.shown.map(function (x) { return x.id; }),
        open: E.open, adding: E.adding, all: E.all, mine: E.mine.length, space: E.space, markers: E.markers.length,
        text: E.body ? E.body.textContent : '', win: Object.assign({}, E.win), dir: E.dir, speed: E.speed, error: E.lastError };
    },
    test: {
      open: function (id) { E.open = id || null; E.adding = false; refresh(); },
      showAll: function (on) { E.all = !!on; refresh(); },
      markers: function () { return E.markers.slice(); },
      fadeMs: FADE_MS,
    },
  };
})();
