// MeeStory U - langpick.js (v18): language lists that fold by family (E: "the languages could get long").
//   MSU.langpick.wrap(select)        a language <select> (with <optgroup> per family) gets a button that opens a list
//                                    where each family folds open / closed (▸ / ▾), a Find box when the list is long,
//                                    and the keyboard (↑ ↓ move, → ← open / close a family, Enter pick, Escape close).
//                                    The <select> stays (hidden) and keeps the value: the pages and the self test use it
//                                    as before; picking in the list sets it and sends 'change'.
//   MSU.langpick.sync(select)        the button follows the select (after the options were filled again)
//   MSU.langpick.folded(where, family, def) / setFolded(where, family, on)
//                                    which families are folded, per place ('pick' = the pickers, 'scope', 'get' = Get
//                                    languages) - kept in settings.json "langFold"
//   MSU.langpick.foldHead(where, family, def, body, extra) -> a family header with ▸ / ▾ that hides body (scope popover,
//                                    Get languages)
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const SHORT = 10; // 10 languages or fewer: every family open unless you folded it
  let openPop = null;

  function store() { const o = MSU.settings.get('langFold'); return o && typeof o === 'object' ? o : {}; }
  function folded(where, family, def) {
    const o = store()[where] || {};
    return Object.prototype.hasOwnProperty.call(o, family) ? !!o[family] : !!def;
  }
  function setFolded(where, family, on) {
    const all = JSON.parse(JSON.stringify(store()));
    all[where] = all[where] || {};
    all[where][family] = !!on;
    MSU.settings.set('langFold', all);
  }

  // the select's options as families: [{ family, opts: [{ value, text }] }] + the loose options (e.g. "any")
  function readSelect(sel) {
    const loose = [], fams = [];
    Array.from(sel.children).forEach(function (c) {
      if (c.tagName === 'OPTGROUP') fams.push({ family: c.label, opts: Array.from(c.children).map(function (o) { return { value: o.value, text: o.textContent }; }) });
      else if (c.tagName === 'OPTION') loose.push({ value: c.value, text: c.textContent });
    });
    return { loose: loose, fams: fams, count: fams.reduce(function (s, f) { return s + f.opts.length; }, 0) };
  }
  function labelOf(sel) {
    const o = sel.options[sel.selectedIndex];
    return o ? o.textContent : '–';
  }
  function sync(sel) {
    const b = sel && sel._lpBtn;
    if (!b) return;
    b.querySelector('.lp-txt').textContent = labelOf(sel);
    b.disabled = sel.disabled;
  }

  function close() {
    if (!openPop) return;
    const p = openPop;
    openPop = null;
    p.pop.remove();
    document.removeEventListener('mousedown', p.outside, true);
    if (p.focusBack && p.btn.isConnected) p.btn.focus();
  }

  function open(sel, btn) {
    if (openPop && openPop.sel === sel) { close(); return; }
    close();
    const R = readSelect(sel);
    const cur = sel.value;
    const pop = el('div', { class: 'menu lp-pop', role: 'listbox', 'aria-label': sel.getAttribute('aria-label') || 'Languages' });
    let q = '';
    const find = R.count > SHORT ? el('input', { type: 'search', class: 'lp-find', placeholder: 'Find a language…', 'aria-label': 'Find a language', spellcheck: 'false' }) : null;
    const list = el('div', { class: 'lp-list' });
    if (find) pop.appendChild(find);
    pop.appendChild(list);
    const pick = function (v) {
      close();
      if (sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); }
      sync(sel);
      btn.focus();
    };
    const optBtn = function (o, indent) {
      return el('button', { type: 'button', class: 'lp-opt' + (o.value === cur ? ' on' : '') + (indent ? ' in' : ''), role: 'option', 'aria-selected': String(o.value === cur), 'data-value': o.value,
        onclick: function () { pick(o.value); } }, o.text);
    };
    const render = function () {
      list.innerHTML = '';
      const lq = q.toLowerCase();
      const hit = function (o) { return !lq || o.text.toLowerCase().indexOf(lq) >= 0; };
      if (!lq) R.loose.forEach(function (o) { list.appendChild(optBtn(o, false)); });
      R.fams.forEach(function (f) {
        const shown = f.opts.filter(function (o) { return hit(o) || (lq && f.family.toLowerCase().indexOf(lq) >= 0); });
        if (!shown.length) return;
        const def = R.count > SHORT && !f.opts.some(function (o) { return o.value === cur; });
        const isFolded = !lq && folded('pick', f.family, def);
        list.appendChild(el('button', { type: 'button', class: 'lp-fam', 'aria-expanded': String(!isFolded), 'data-family': f.family,
          title: isFolded ? 'Open ' + f.family : 'Fold ' + f.family,
          onclick: function () { setFolded('pick', f.family, !isFolded); render(); focusFam(f.family); } },
          el('span', { class: 'lp-caret' }, isFolded ? '▸' : '▾'), f.family, el('span', { class: 'lp-n' }, String(f.opts.length))));
        if (!isFolded) shown.forEach(function (o) { list.appendChild(optBtn(o, true)); });
      });
      if (!list.children.length) list.appendChild(el('div', { class: 'muted lp-none' }, 'No language matches "' + q + '"'));
    };
    const focusFam = function (f) { const b = list.querySelector('.lp-fam[data-family="' + CSS.escape(f) + '"]'); if (b) b.focus(); };
    const items = function () { return Array.from(list.querySelectorAll('button')); };
    render();
    if (find) find.addEventListener('input', function () { q = find.value.trim(); render(); });
    pop.addEventListener('keydown', function (ev) {
      const its = items();
      const i = its.indexOf(document.activeElement);
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); openPop.focusBack = true; close(); return; }
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        const n = its.length;
        if (!n) return;
        const j = i < 0 ? (ev.key === 'ArrowDown' ? 0 : n - 1) : (i + (ev.key === 'ArrowDown' ? 1 : -1) + n) % n;
        its[j].focus();
        return;
      }
      const a = document.activeElement;
      if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && a && a.classList.contains('lp-fam')) {
        ev.preventDefault();
        const want = ev.key === 'ArrowLeft';
        const fam = a.getAttribute('data-family');
        if ((a.getAttribute('aria-expanded') === 'true') === want) { setFolded('pick', fam, want); render(); focusFam(fam); }
      }
    });
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect();
    pop.style.left = Math.max(6, Math.min(window.innerWidth - 260, r.left)) + 'px';
    const below = window.innerHeight - r.bottom - 10;
    if (below < 220 && r.top > below) { pop.style.bottom = (window.innerHeight - r.top + 4) + 'px'; pop.style.maxHeight = Math.max(160, r.top - 16) + 'px'; }
    else { pop.style.top = (r.bottom + 4) + 'px'; pop.style.maxHeight = Math.max(160, below) + 'px'; }
    const outside = function (ev) { if (!pop.contains(ev.target) && !btn.contains(ev.target)) close(); };
    document.addEventListener('mousedown', outside, true);
    openPop = { sel: sel, btn: btn, pop: pop, outside: outside, focusBack: false };
    const first = find || list.querySelector('.lp-opt.on') || list.querySelector('button');
    if (first) first.focus();
  }

  function wrap(sel) {
    if (sel._lpBtn) { sync(sel); return sel._lpWrap; }
    const btn = el('button', { type: 'button', class: 'lp-btn', 'aria-haspopup': 'listbox', 'aria-label': sel.getAttribute('aria-label') || 'Language',
      onclick: function () { open(sel, btn); },
      onkeydown: function (ev) { if (ev.key === 'ArrowDown' || ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(sel, btn); } } },
      el('span', { class: 'lp-txt' }, labelOf(sel)), el('span', { class: 'lp-arrow', 'aria-hidden': 'true' }, '▾'));
    sel.classList.add('lp-native');
    sel.tabIndex = -1;
    sel.setAttribute('aria-hidden', 'true');
    sel.addEventListener('change', function () { sync(sel); });
    const w = el('span', { class: 'lp' }, sel, btn);
    if (sel.id) btn.id = sel.id + '-pick';
    sel._lpBtn = btn;
    sel._lpWrap = w;
    return w;
  }

  // a family header that folds its body (Get languages, the scope popover). extra = more things in the header.
  function foldHead(where, family, def, body, extra, tag) {
    const isF = folded(where, family, def);
    body.hidden = isF;
    const caret = el('span', { class: 'lp-caret' }, isF ? '▸' : '▾');
    const b = el('button', { type: 'button', class: 'lp-foldbtn', 'aria-expanded': String(!isF), 'data-fold': family, title: (isF ? 'Open ' : 'Fold ') + family,
      onclick: function () {
        const now = !body.hidden;
        body.hidden = now;
        caret.textContent = now ? '▸' : '▾';
        b.setAttribute('aria-expanded', String(!now));
        b.title = (now ? 'Open ' : 'Fold ') + family;
        setFolded(where, family, now);
      } }, caret, tag ? null : family);
    return el('div', { class: 'lp-head' }, b, tag || null, extra || null);
  }

  MSU.langpick = {
    wrap: wrap, sync: sync, close: close,
    folded: folded, setFolded: setFolded, foldHead: foldHead,
    isOpen: function () { return !!openPop; },
    // the self test: open the list of a wrapped select, then read / click it
    test: { open: function (sel) { if (sel && sel._lpBtn) open(sel, sel._lpBtn); return openPop ? openPop.pop : null; } },
  };
})();
