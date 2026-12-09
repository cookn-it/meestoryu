// MeeStory U - tour.js (v13): the first-run tour - 5 short steps, each pointing at one part of the window.
// Shown once after the splash (settings.tourDone), again from Help or Settings ("Take the tour again").
// Keys: Enter / → = next, ← = back, Escape = close. The card is a dialog; Tab stays inside it.
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };

  const STEPS = [
    { target: '#leftbar', page: 'map', title: 'Welcome to MeeStory U',
      text: 'A research tool for peoples and words. The left bar has the pages: Map, Trees, Words, Charts, My DNA, Notebook, Sources, Settings and Help (Alt+1 … Alt+9 from the keyboard).' },
    { target: '#scope-chip', page: 'map', title: 'One scope for every page',
      text: 'The scope chip says what every page is looking at: a region, a time range, a haplogroup, the languages. Change it here, or Shift+click a region on the map.' },
    { target: '.navbtn[data-page="trees"]', page: 'trees', title: 'Map and haplogroup trees',
      text: 'The Map shows ancient DNA samples and languages with a time slider: ▶ Play, ◀ Reverse, speed down to 0.09×, and , . to step (Shift+Space plays back). The "What happened" box shows the events of that time. On Trees, click a branch: its samples light up on the map, with its journey through time. ⌖ Track (Layers → Track…) follows one haplogroup, one ancient person or your own line back to the roots.' },
    { target: '.navbtn[data-page="words"]', page: 'words', title: 'Words, claims and the chance check',
      text: 'Words lists the same meanings in Japanese, Hebrew, Yoruba, Igbo, Hausa, Tagalog and Classical Nahuatl - ＋ Get languages adds more as packs (Romance, Asian, Nigerian, the Central African forest peoples, Native American languages …). A claim keeps its source, label and confidence, and Check compares any look-alikes with what chance alone gives. Nothing is shown as proof.' },
    { target: '.navbtn[data-page="charts"]', page: 'charts', title: 'Charts, Notebook and Help',
      text: 'Charts draws everything (☆ Save view keeps one), Notebook keeps notes and makes reports, My DNA reads your own file on this PC only. Help (F1) has the keys and this tour again.' },
  ];

  let state = null; // { i, box, card, hole, resolve, prevFocus, prevPage }

  function place() {
    if (!state) return;
    const s = STEPS[state.i];
    const t = MSU.$(s.target);
    const hole = state.hole, card = state.card;
    let r = t && t.offsetParent !== null ? t.getBoundingClientRect() : null;
    if (r && (r.width === 0 || r.height === 0)) r = null;
    if (r) {
      const pad = 6;
      Object.assign(hole.style, { display: 'block', left: (r.left - pad) + 'px', top: (r.top - pad) + 'px', width: (r.width + pad * 2) + 'px', height: (r.height + pad * 2) + 'px' });
    } else hole.style.display = 'none';
    // the card next to the highlighted part (right of it, else below, else in the middle)
    const cw = Math.min(380, window.innerWidth - 24), ch = card.offsetHeight || 220;
    let x, y;
    if (r && r.right + 16 + cw < window.innerWidth) { x = r.right + 16; y = Math.min(Math.max(12, r.top), window.innerHeight - ch - 12); }
    else if (r && r.bottom + 16 + ch < window.innerHeight) { x = Math.min(Math.max(12, r.left), window.innerWidth - cw - 12); y = r.bottom + 16; }
    else { x = (window.innerWidth - cw) / 2; y = Math.max(12, (window.innerHeight - ch) / 2); }
    Object.assign(card.style, { left: Math.round(x) + 'px', top: Math.round(y) + 'px', width: cw + 'px' });
  }

  function render() {
    const s = STEPS[state.i];
    if (s.page && MSU.shell && MSU.shell.current !== s.page) MSU.shell.open(s.page);
    const card = state.card;
    card.innerHTML = '';
    const n = state.i + 1;
    card.appendChild(el('div', { class: 'tour-count', 'aria-hidden': 'true' }, STEPS.map(function (_, k) { return el('i', { class: k === state.i ? 'on' : '' }); })));
    card.appendChild(el('h2', { id: 'tour-title' }, s.title));
    card.appendChild(el('p', { id: 'tour-text' }, s.text));
    const back = el('button', { class: 'btn', id: 'tour-back', disabled: state.i === 0, onclick: function () { go(-1); } }, '← Back');
    const next = el('button', { class: 'btn primary', id: 'tour-next', onclick: function () { go(1); } }, n === STEPS.length ? 'Done' : 'Next →');
    const skip = el('button', { class: 'btn link', id: 'tour-skip', onclick: function () { close(false); } }, n === STEPS.length ? '' : 'Skip the tour');
    if (n === STEPS.length) skip.hidden = true;
    card.appendChild(el('div', { class: 'tour-row' }, el('span', { class: 'muted' }, 'Step ' + n + ' of ' + STEPS.length), el('span', { class: 'grow' }), skip, back, next));
    card.setAttribute('aria-label', 'Tour, step ' + n + ' of ' + STEPS.length + ': ' + s.title);
    requestAnimationFrame(function () { place(); next.focus(); });
  }

  function go(d) {
    if (!state) return;
    const i = state.i + d;
    if (i < 0) return;
    if (i >= STEPS.length) { close(true); return; }
    state.i = i;
    render();
  }

  function close(finished) {
    if (!state) return;
    const st = state;
    state = null;
    window.removeEventListener('resize', place);
    document.removeEventListener('keydown', onKey, true);
    st.box.remove();
    MSU.settings.set('tourDone', true);
    if (st.prevPage && MSU.shell && !st.first) MSU.shell.open(st.prevPage);
    else if (MSU.shell && st.first) MSU.shell.open('map');
    try { if (st.prevFocus && st.prevFocus.focus) st.prevFocus.focus(); } catch (e) { /* nothing more to do */ }
    MSU.emit('tour', { done: true, finished: !!finished });
    st.resolve(!!finished);
  }

  function onKey(ev) {
    if (!state) return;
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(false); return; }
    if (ev.key === 'ArrowRight') { ev.preventDefault(); ev.stopPropagation(); go(1); return; }
    if (ev.key === 'ArrowLeft') { ev.preventDefault(); ev.stopPropagation(); go(-1); return; }
    if (ev.key === 'Tab') {
      // keep Tab inside the card
      const f = MSU.$$('button:not([disabled]):not([hidden])', state.card);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) { last.focus(); ev.preventDefault(); }
      else if (!ev.shiftKey && document.activeElement === last) { first.focus(); ev.preventDefault(); }
      else if (!state.card.contains(document.activeElement)) { first.focus(); ev.preventDefault(); }
    }
  }

  const tour = {
    STEPS: STEPS,
    isOpen: function () { return !!state; },
    step: function () { return state ? state.i : -1; },
    next: function () { go(1); }, back: function () { go(-1); },
    close: function () { close(false); },
    // opts.first = the first run (the tour then ends on the Map). Resolves true = finished, false = skipped.
    start: function (opts) {
      opts = opts || {};
      if (state) close(false);
      return new Promise(function (resolve) {
        const box = el('div', { id: 'tour', class: 'tour' });
        const hole = el('div', { class: 'tour-hole', 'aria-hidden': 'true' });
        const card = el('div', { class: 'tour-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tour-title', 'aria-describedby': 'tour-text' });
        box.appendChild(el('div', { class: 'tour-shade', 'aria-hidden': 'true', onclick: function () { /* a click outside does nothing: Skip / Escape close it */ } }));
        box.appendChild(hole);
        box.appendChild(card);
        document.body.appendChild(box);
        state = { i: 0, box: box, card: card, hole: hole, resolve: resolve, prevFocus: document.activeElement, prevPage: MSU.shell && MSU.shell.current, first: !!opts.first };
        window.addEventListener('resize', place);
        document.addEventListener('keydown', onKey, true);
        render();
      });
    },
  };
  MSU.tour = tour;
})();
