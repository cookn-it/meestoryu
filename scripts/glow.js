// MeeStory U - glow.js (v18): "Glow this" (E: "put a glow around anything to better follow it").
//   Right-click anything - a haplogroup (a branch on the Trees page, a piece of a chart), a region, an ancient sample or a
//   language dot on the map, a language column on the Words page - and pick ✦ Glow. It glows on every page (map, trees,
//   charts, words) and keeps glowing while Play runs, until you stop it. Up to 5 glows at once, each its own colour
//   (bright colours that are not in any chart palette). The ✦ Glow button in the top bar lists them (✕ = stop one).
//
//   A glow is a key: 'hap:y:R-M269' / 'hap:mt:L3' (a branch - its sub-branches and the branches above it glow too),
//   'region:europe', 'sample:I10719.AG', 'lang:japanese', 'family:<glottocode>', 'concept:<concept key>'.
//   MSU.glow.list() / add({ key, label }) / remove(key) / toggle(item) / clear() / has(key) / colorOf(key)
//   MSU.glow.match(attr)        -> the glow colour for a data-glow attribute ('key' or 'key|key'), or null
//   MSU.glow.decorate(root)     every [data-glow] under root that matches gets the glow (SVG: a filter, HTML: a class)
//   MSU.glow.menu(ev, items)    the right-click menu (items = [{ key, label }])
//   Pages put data-glow on what can glow; they redraw on MSU.on('glow').
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const COLORS = [
    { hex: '#FFD84D', name: 'gold' }, { hex: '#3FE6FF', name: 'cyan' }, { hex: '#FF5FE0', name: 'pink' },
    { hex: '#8DFF4F', name: 'lime' }, { hex: '#FFFFFF', name: 'white' },
  ];
  const MAX = COLORS.length;
  const TYPES = { hap: 'Haplogroup', region: 'Region', sample: 'Sample', lang: 'Language', family: 'Language family', concept: 'Meaning' };
  let cache = { stamp: -1, map: new Map() };
  let stamp = 0;
  let aside = null; // the self test sets your glows aside

  function read() {
    const a = MSU.settings.get('glow');
    return Array.isArray(a) ? a.filter(function (g) { return g && typeof g.key === 'string' && g.key.indexOf(':') > 0; }).slice(0, MAX) : [];
  }
  function write(list) {
    MSU.settings.set('glow', list.map(function (g) { return { key: g.key, label: g.label || '', color: g.color }; }));
    stamp++;
    cache = { stamp: -1, map: new Map() };
    MSU.emit('glow', { list: list.slice() });
  }
  function freeColor(list) {
    const used = list.map(function (g) { return g.color; });
    const c = COLORS.find(function (x) { return used.indexOf(x.hex) < 0; });
    return c ? c.hex : COLORS[0].hex;
  }
  function parse(key) {
    const s = String(key || '');
    const i = s.indexOf(':');
    if (i < 0) return null;
    const type = s.slice(0, i), rest = s.slice(i + 1);
    if (type === 'hap') { const j = rest.indexOf(':'); return j < 0 ? null : { type: 'hap', tree: rest.slice(0, j) === 'mt' ? 'mt' : 'y', id: rest.slice(j + 1) }; }
    return { type: type, id: rest };
  }
  function labelOf(key) {
    const p = parse(key);
    if (!p) return key;
    if (p.type === 'hap') return (p.tree === 'y' ? 'Y-DNA ' : 'mtDNA ') + p.id;
    if (p.type === 'region') { const r = MSU.scope.REGIONS.find(function (x) { return x.id === p.id; }); return r ? r.name : p.id; }
    if (p.type === 'lang') return MSU.langs ? MSU.langs.name(p.id) : p.id;
    if (p.type === 'family') { const g = MSU.data && MSU.data.glottolog(p.id); return g ? g.name : p.id; }
    if (p.type === 'sample') return 'sample ' + p.id;
    if (p.type === 'concept') { const m = MSU.words && MSU.words.model(); const c = m && m.byKey.get(p.id); return c ? '"' + c.name + '"' : p.id; }
    return p.id;
  }

  function add(item) {
    if (!item || !item.key || !parse(item.key)) return null;
    const list = read();
    const had = list.find(function (g) { return g.key === item.key; });
    if (had) return had;
    if (list.length >= MAX) list.shift(); // the oldest glow makes room
    const g = { key: item.key, label: item.label || labelOf(item.key), color: freeColor(list) };
    list.push(g);
    write(list);
    if (MSU.shell && MSU.shell.status) MSU.shell.status('✦ Glowing: ' + g.label + ' (right-click it again or use ✦ Glow in the top bar to stop)');
    return g;
  }
  function remove(key) {
    const list = read();
    const n = list.length;
    const out = list.filter(function (g) { return g.key !== key; });
    if (out.length !== n) write(out);
    return out.length !== n;
  }
  function toggle(item) { if (has(item.key)) { remove(item.key); return false; } add(item); return true; }
  function has(key) { return read().some(function (g) { return g.key === key; }); }
  function clear() { if (read().length) write([]); }

  // ---------------------------------------------------------------- does a key glow?
  // a branch glows for its sub-branches and for the branches above it (so the main letter R glows while R-M269 does)
  function hapNode(tree, id) {
    if (!MSU.trees || !MSU.trees.ready(tree)) return -1;
    let v = MSU.trees.node(tree, id);
    if (v < 0 && MSU.trees.resolve) { const r = MSU.trees.resolve(tree, id); v = r ? r.v : -1; }
    return v;
  }
  // the main letter of a branch name, as the map and the charts' level 1 use it (mt L3 -> L, Y R-M269 -> R)
  function topOf(tree, id) { return MSU.map && (tree === 'y' ? MSU.map.topY : MSU.map.topMt) ? (tree === 'y' ? MSU.map.topY(id) : MSU.map.topMt(id)) : ''; }
  function hapRelated(tree, a, b) {
    if (a === b) return true;
    const va = hapNode(tree, a), vb = hapNode(tree, b);
    // a main letter that is not a branch of its own (mt L = L0 … L6): the same main letter counts
    if (va < 0 || vb < 0) { const ta = topOf(tree, a), tb = topOf(tree, b); return !!ta && ta === tb && (ta === a || tb === b); }
    const m = MSU.trees.model(tree);
    return MSU.trees.inBranch(m, va, vb) || MSU.trees.inBranch(m, vb, va);
  }
  function matchOne(key) {
    const list = read();
    for (const g of list) if (g.key === key) return g.color;
    const p = parse(key);
    if (!p || p.type !== 'hap') return null;
    // a chart's level-2 key may read "R R1b" (main letter + name)
    const id = p.id.indexOf(' ') > 0 ? p.id.split(' ').pop() : p.id;
    for (const g of list) {
      const q = parse(g.key);
      if (q && q.type === 'hap' && q.tree === p.tree && hapRelated(p.tree, q.id, id)) return g.color;
    }
    return null;
  }
  function match(attr) {
    if (!attr || !read().length) return null;
    if (cache.stamp !== stamp) cache = { stamp: stamp, map: new Map() };
    if (cache.map.has(attr)) return cache.map.get(attr);
    let c = null;
    for (const k of String(attr).split('|')) { c = matchOne(k); if (c) break; }
    if (cache.map.size > 5000) cache.map.clear();
    cache.map.set(attr, c);
    return c;
  }

  // ---------------------------------------------------------------- drawing the glow
  function reduced() {
    const s = MSU.settings.get('glowPulse');
    if (s === false) return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  const SVGNS = 'http://www.w3.org/2000/svg';
  function svgFilter(svg, color) {
    const id = 'msu-glow-' + color.replace('#', '').toLowerCase() + (reduced() ? 's' : 'p');
    if (svg.querySelector('#' + id)) return id;
    let defs = svg.querySelector(':scope > defs');
    if (!defs) { defs = document.createElementNS(SVGNS, 'defs'); svg.insertBefore(defs, svg.firstChild); }
    const f = document.createElementNS(SVGNS, 'filter');
    f.setAttribute('id', id); f.setAttribute('x', '-60%'); f.setAttribute('y', '-60%'); f.setAttribute('width', '220%'); f.setAttribute('height', '220%');
    f.setAttribute('color-interpolation-filters', 'sRGB');
    const blur = document.createElementNS(SVGNS, 'feGaussianBlur');
    blur.setAttribute('in', 'SourceAlpha'); blur.setAttribute('stdDeviation', '3.2'); blur.setAttribute('result', 'b');
    if (!reduced()) {
      const an = document.createElementNS(SVGNS, 'animate');
      an.setAttribute('attributeName', 'stdDeviation'); an.setAttribute('values', '2.2;4.8;2.2'); an.setAttribute('dur', '1.8s'); an.setAttribute('repeatCount', 'indefinite');
      blur.appendChild(an);
    }
    const flood = document.createElementNS(SVGNS, 'feFlood'); flood.setAttribute('flood-color', color); flood.setAttribute('flood-opacity', '1');
    const comp = document.createElementNS(SVGNS, 'feComposite'); comp.setAttribute('in2', 'b'); comp.setAttribute('operator', 'in'); comp.setAttribute('result', 'g');
    const merge = document.createElementNS(SVGNS, 'feMerge');
    ['g', 'g', 'SourceGraphic'].forEach(function (x) { const n = document.createElementNS(SVGNS, 'feMergeNode'); n.setAttribute('in', x); merge.appendChild(n); });
    [blur, flood, comp, merge].forEach(function (n) { f.appendChild(n); });
    defs.appendChild(f);
    return id;
  }
  // every [data-glow] under root: on or off. Returns how many glow.
  function decorate(root) {
    if (!root || !root.querySelectorAll) return 0;
    let n = 0;
    const any = read().length > 0;
    root.querySelectorAll('[data-glow]').forEach(function (node) {
      const c = any ? match(node.getAttribute('data-glow')) : null;
      const isSvg = node instanceof SVGElement;
      if (c) {
        n++;
        if (isSvg) {
          const svg = node.ownerSVGElement || node;
          if (!node.hasAttribute('data-glow-old')) node.setAttribute('data-glow-old', node.getAttribute('filter') || '');
          node.setAttribute('filter', 'url(#' + svgFilter(svg, c) + ')');
          node.classList.add('msu-glowing');
          // data-glow-top="1": brought on top of its neighbours (dots in a crowd), so the glow is not covered
          if (node.parentNode && node.getAttribute('data-glow-top') === '1') node.parentNode.appendChild(node);
        } else {
          node.classList.add('glow-html');
          node.style.setProperty('--glow', c);
        }
      } else if (node.classList.contains('msu-glowing') || node.classList.contains('glow-html')) {
        if (isSvg) {
          const old = node.getAttribute('data-glow-old');
          if (old) node.setAttribute('filter', old); else node.removeAttribute('filter');
          node.removeAttribute('data-glow-old');
          node.classList.remove('msu-glowing');
        } else { node.classList.remove('glow-html'); node.style.removeProperty('--glow'); }
      }
    });
    return n;
  }

  // ---------------------------------------------------------------- the right-click menu + the top bar button
  let menuEl = null;
  function closeMenu() {
    if (!menuEl) return;
    menuEl.remove(); menuEl = null;
    document.removeEventListener('mousedown', outside, true);
    document.removeEventListener('keydown', onKey, true);
  }
  function outside(ev) { if (menuEl && !menuEl.contains(ev.target)) closeMenu(); }
  function onKey(ev) { if (ev.key === 'Escape') { ev.preventDefault(); closeMenu(); } }
  function place(m, x, y) {
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(6, Math.min(window.innerWidth - r.width - 6, x)) + 'px';
    m.style.top = Math.max(6, Math.min(window.innerHeight - r.height - 6, y)) + 'px';
  }
  // items = [{ key, label }] - the things under the mouse (a sample + its branches + its region ...)
  function menu(ev, items) {
    closeMenu();
    items = (items || []).filter(function (x) { return x && x.key && parse(x.key); });
    if (!items.length) return false;
    if (ev && ev.preventDefault) ev.preventDefault();
    const m = el('div', { class: 'menu glow-menu', role: 'menu', 'aria-label': 'Glow' });
    m.appendChild(el('div', { class: 'menu-head' }, '✦ Glow - follow it on every page'));
    items.forEach(function (x) {
      const on = has(x.key);
      const g = on ? read().find(function (y) { return y.key === x.key; }) : null;
      m.appendChild(el('button', { type: 'button', role: 'menuitem', class: 'glow-item', 'data-key': x.key,
        onclick: function () { toggle({ key: x.key, label: x.label }); closeMenu(); } },
        el('i', { class: 'glow-dot', style: 'background:' + (g ? g.color : 'transparent') }),
        (on ? 'Stop glowing ' : 'Glow ') + (x.label || labelOf(x.key)),
        el('span', { class: 'muted glow-type' }, ' ' + (TYPES[parse(x.key).type] || ''))));
    });
    if (read().length) m.appendChild(el('button', { type: 'button', role: 'menuitem', class: 'glow-item muted', onclick: function () { clear(); closeMenu(); } }, '✕ Stop every glow'));
    place(m, ev && ev.clientX !== undefined ? ev.clientX + 2 : 200, ev && ev.clientY !== undefined ? ev.clientY + 2 : 200);
    menuEl = m;
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', onKey, true);
    const first = m.querySelector('button');
    if (first) first.focus();
    return true;
  }
  // the top bar's ✦ Glow button: what glows now (✕ = stop one), Stop every glow, Pulse on / off
  function listMenu(anchor) {
    closeMenu();
    const list = read();
    const m = el('div', { class: 'menu glow-menu', role: 'menu', 'aria-label': 'Glowing now' });
    m.appendChild(el('div', { class: 'menu-head' }, '✦ Glowing now'));
    if (!list.length) m.appendChild(el('div', { class: 'muted glow-none' }, 'Nothing yet. Right-click a dot on the map, a branch on the Trees page, a piece of a chart or a language on the Words page → Glow. Up to ' + MAX + ' at once.'));
    list.forEach(function (g) {
      m.appendChild(el('div', { class: 'glow-row' }, el('i', { class: 'glow-dot', style: 'background:' + g.color }), el('span', { class: 'grow' }, g.label || labelOf(g.key)),
        el('button', { type: 'button', class: 'btn small', 'data-key': g.key, title: 'Stop glowing ' + (g.label || labelOf(g.key)), 'aria-label': 'Stop glowing ' + (g.label || labelOf(g.key)),
          onclick: function () { remove(g.key); listMenu(anchor); } }, '✕')));
    });
    if (list.length) m.appendChild(el('button', { type: 'button', role: 'menuitem', class: 'glow-item', onclick: function () { clear(); closeMenu(); } }, '✕ Stop every glow'));
    const pulse = el('input', { type: 'checkbox', id: 'glow-pulse' });
    pulse.checked = MSU.settings.get('glowPulse') !== false;
    pulse.addEventListener('change', function () { MSU.settings.set('glowPulse', pulse.checked); stamp++; MSU.emit('glow', { pulse: pulse.checked }); });
    m.appendChild(el('label', { class: 'check glow-pulse' }, pulse, 'Pulse (charts and trees; off when Windows asks for less motion)'));
    const r = anchor.getBoundingClientRect();
    place(m, r.left - 120, r.bottom + 4);
    menuEl = m;
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', onKey, true);
  }
  function refreshButton() {
    const b = MSU.$('#glow-btn');
    if (!b) return;
    const list = read();
    const n = b.querySelector('.glow-count');
    if (n) n.textContent = list.length ? String(list.length) : '';
    b.classList.toggle('on', list.length > 0);
    const dots = b.querySelector('.glow-dots');
    if (dots) { dots.innerHTML = ''; list.forEach(function (g) { dots.appendChild(el('i', { class: 'glow-dot', style: 'background:' + g.color })); }); }
  }
  function button() {
    const b = el('button', { id: 'glow-btn', class: 'tbtn', 'aria-haspopup': 'menu', title: 'Glow: what glows now - right-click anything to make it glow on every page',
      onclick: function () { listMenu(b); } }, el('span', { 'aria-hidden': 'true', class: 'glow-star' }, '✦'), el('span', null, 'Glow'), el('span', { class: 'glow-dots' }), el('span', { class: 'glow-count' }));
    setTimeout(refreshButton, 0);
    return b;
  }

  // right-click on anything with data-glow (charts, trees, words): the menu. The map has its own (canvas dots).
  document.addEventListener('contextmenu', function (ev) {
    const t = ev.target && ev.target.closest ? ev.target.closest('[data-glow]') : null;
    if (!t) return;
    const keys = String(t.getAttribute('data-glow')).split('|').filter(Boolean);
    const labels = String(t.getAttribute('data-glow-label') || '').split('|');
    menu(ev, keys.map(function (k, i) { return { key: k, label: labels[i] || '' }; }));
  });
  // Shift+G = the glow menu for what has the keyboard focus (a branch row, a chart, a Words header)
  document.addEventListener('keydown', function (ev) {
    if (!(ev.shiftKey && (ev.key === 'G' || ev.key === 'g')) || ev.ctrlKey || ev.altKey) return;
    const a = document.activeElement;
    if (!a || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    const t = a.closest && a.closest('[data-glow]');
    if (!t) return;
    const r = t.getBoundingClientRect();
    menu({ clientX: r.left + 10, clientY: r.bottom, preventDefault: function () { ev.preventDefault(); } },
      String(t.getAttribute('data-glow')).split('|').map(function (k) { return { key: k }; }));
  });
  MSU.on('glow', refreshButton);
  // Pulse off = still glows (the HTML ones read this class; the SVG ones are made without the animation)
  function stillClass() { document.documentElement.classList.toggle('glow-still', MSU.settings.get('glowPulse') === false); }
  MSU.on('glow', stillClass);
  setTimeout(stillClass, 0);

  MSU.glow = {
    COLORS: COLORS, MAX: MAX, TYPES: TYPES,
    list: read, add: add, remove: remove, toggle: toggle, has: has, clear: clear, colorOf: function (key) { const g = read().find(function (x) { return x.key === key; }); return g ? g.color : null; },
    parse: parse, labelOf: labelOf, match: match, decorate: decorate, menu: menu, closeMenu: closeMenu, listMenu: listMenu, button: button, refreshButton: refreshButton,
    stamp: function () { return stamp; },
    pulse: function () { return !reduced(); },
    hapKey: function (tree, id) { return 'hap:' + (tree === 'mt' ? 'mt' : 'y') + ':' + id; },
    // the self test sets your glows aside and puts them back at the end
    setAside: function () { if (aside) return; aside = read(); MSU.settings.set('glow', []); stamp++; cache = { stamp: -1, map: new Map() }; MSU.emit('glow', { aside: true }); },
    putBack: function () { if (!aside) return; const a = aside; aside = null; write(a); },
  };
})();
