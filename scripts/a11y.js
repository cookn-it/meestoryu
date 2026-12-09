// MeeStory U - a11y.js (v13): keyboard for every page, screen-reader labels, and the colour-blind check.
//   Keys (any page, not while typing): Alt+1 .. Alt+9 = the pages in the left bar, F1 = Help, Alt+0 = Help.
//   "Skip to the page" link (first Tab) jumps over the left and top bars.
//   Anything you can click (a hand cursor) but not reach with Tab gets tabindex 0 + role button; Enter / Space click it.
//   Inputs without a name get one from their placeholder / title / the label next to them (screen readers read it).
//   Charts: MSU.a11y.labelSvg puts a <title> + <desc> (the summary) into each chart (charts.js).
//   Colour blindness: simulate(hex, 'protan' | 'deutan' | 'tritan') (Machado 2009, full strength) and cvdScore(colours)
//   = the smallest colour difference (CIE76 ΔE) between any two colours for normal, protan, deutan and tritan sight.
(function () {
  'use strict';
  const MSU = window.MSU;

  // ---------------------------------------------------------------- colour blindness
  const CVD = {
    protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
    tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
  };
  const SAFE_DE = 10; // two colours closer than this (for any kind of sight) are hard to tell apart
  function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function rgbOf(hex) { const h = String(hex).replace('#', ''); return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
  // linear RGB as seen with this kind of colour blindness (type null = normal sight)
  function simulateLin(hex, type) {
    const c = rgbOf(hex).map(lin);
    if (!type) return c;
    const m = CVD[type];
    return m.map(function (r) { return Math.min(1, Math.max(0, r[0] * c[0] + r[1] * c[1] + r[2] * c[2])); });
  }
  function labOf(c) {
    let X = 0.4124 * c[0] + 0.3576 * c[1] + 0.1805 * c[2];
    const Y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    let Z = 0.0193 * c[0] + 0.1192 * c[1] + 0.9505 * c[2];
    X /= 0.95047; Z /= 1.08883;
    const f = function (t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; };
    return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
  }
  function toHex(c) {
    return '#' + c.map(function (v) {
      v = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
      const s = Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16);
      return s.length < 2 ? '0' + s : s;
    }).join('').toUpperCase();
  }
  function simulate(hex, type) { return toHex(simulateLin(hex, type)); }
  function deltaE(hexA, hexB, type) {
    const a = labOf(simulateLin(hexA, type)), b = labOf(simulateLin(hexB, type));
    return Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]));
  }
  // { min, a, b, type, ok } - the closest pair over the four kinds of sight
  function cvdScore(colors) {
    const list = Array.from(new Set((colors || []).map(function (c) { return String(c).toUpperCase(); })));
    const out = { min: Infinity, a: null, b: null, type: null, ok: true, n: list.length };
    [null, 'protan', 'deutan', 'tritan'].forEach(function (type) {
      const L = list.map(function (c) { return labOf(simulateLin(c, type)); });
      for (let i = 0; i < L.length; i++) {
        for (let j = i + 1; j < L.length; j++) {
          const d = Math.sqrt(Math.pow(L[i][0] - L[j][0], 2) + Math.pow(L[i][1] - L[j][1], 2) + Math.pow(L[i][2] - L[j][2], 2));
          if (d < out.min) { out.min = d; out.a = list[i]; out.b = list[j]; out.type = type || 'normal'; }
        }
      }
    });
    if (out.min === Infinity) out.min = 100;
    out.ok = out.min >= SAFE_DE;
    return out;
  }

  // ---------------------------------------------------------------- keyboard for clickable things
  // (tabindex -1 = reachable by a script only, e.g. a page when "Skip to the page" jumps to it - its insides still need stops)
  const FOCUSABLE = 'a[href],button,input,select,textarea,summary,option,label,[tabindex]:not([tabindex="-1"]),[contenteditable="true"],[contenteditable=""]';
  // the first element of a hand-cursor area (its children inherit the cursor)
  function needsKey(node) {
    if (!(node instanceof HTMLElement)) return false; // SVG pieces: the chart itself is the stop (labelSvg)
    if (node.closest(FOCUSABLE)) return false;
    if (node.hidden) return false;
    const cs = getComputedStyle(node);
    if (cs.cursor !== 'pointer') return false;
    const p = node.parentElement;
    if (p && getComputedStyle(p).cursor === 'pointer') return false;
    if (node.querySelector(FOCUSABLE)) return false; // a box with its own buttons inside: those are the stops
    return true;
  }
  function nameOf(node) {
    const t = (node.getAttribute('aria-label') || node.getAttribute('title') || node.textContent || '').replace(/\s+/g, ' ').trim();
    return t;
  }
  function inputName(inp) {
    if (inp.type === 'hidden' || inp.hidden) return 'hidden';
    if (inp.getAttribute('aria-label') || inp.getAttribute('aria-labelledby')) return 'ok';
    if (inp.labels && inp.labels.length && Array.prototype.some.call(inp.labels, function (l) { return l.textContent.trim(); })) return 'ok';
    return '';
  }
  // fills in what is missing below root. Returns { keys, names } = how many got keyboard access / a name.
  function fix(root) {
    root = root || document;
    let keys = 0, names = 0;
    const all = root.querySelectorAll('*');
    for (let i = 0; i < all.length; i++) {
      const node = all[i];
      if (needsKey(node)) {
        node.setAttribute('tabindex', '0');
        // (a table cell / row / list item keeps what it is for screen readers - it only gets the Tab stop)
        if (!node.getAttribute('role') && !/^(TD|TH|TR|LI)$/.test(node.tagName)) node.setAttribute('role', 'button');
        node.setAttribute('data-kb', '1');
        if (!nameOf(node)) node.setAttribute('aria-label', node.dataset.tip || 'item');
        keys++;
      }
      if ((node.tagName === 'INPUT' || node.tagName === 'SELECT' || node.tagName === 'TEXTAREA') && !inputName(node)) {
        let n = node.getAttribute('placeholder') || node.getAttribute('title') || '';
        if (!n) {
          const prev = node.previousElementSibling;
          if (prev && prev.textContent.trim() && prev.textContent.trim().length < 60) n = prev.textContent.trim();
        }
        if (!n) {
          const cell = node.closest('.v, td');
          const k = cell && cell.previousElementSibling;
          if (k && k.textContent.trim() && k.textContent.trim().length < 60) n = k.textContent.trim();
        }
        if (!n && node.type === 'file') n = 'Choose a file';
        if (!n && node.id) n = node.id.replace(/[-_]/g, ' ');
        if (n) { node.setAttribute('aria-label', n); names++; }
      }
    }
    return { keys: keys, names: names };
  }
  // what is still wrong below root (the self test): clickable but not reachable, buttons / inputs without a name
  function audit(root) {
    root = root || document;
    const out = { unreachable: [], noName: [], buttons: 0, inputs: 0 };
    const all = root.querySelectorAll('*');
    for (let i = 0; i < all.length; i++) {
      const node = all[i];
      if (!(node instanceof HTMLElement)) continue;
      if (needsKey(node)) out.unreachable.push(describe(node));
      if (node.tagName === 'BUTTON' || node.getAttribute('role') === 'button') {
        out.buttons++;
        if (!nameOf(node) && node.offsetParent !== null) out.noName.push(describe(node));
      }
      if (node.tagName === 'INPUT' || node.tagName === 'SELECT' || node.tagName === 'TEXTAREA') {
        out.inputs++;
        if (!inputName(node)) out.noName.push(describe(node));
      }
    }
    return out;
  }
  function describe(node) {
    return node.tagName.toLowerCase() + (node.id ? '#' + node.id : '') + (node.className && typeof node.className === 'string' ? '.' + node.className.trim().split(/\s+/)[0] : '');
  }

  // Enter / Space on something fix() made reachable = a click
  document.addEventListener('keydown', function (ev) {
    const t = ev.target;
    if (!t || !t.getAttribute || t.getAttribute('data-kb') !== '1') return;
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); t.click(); }
  });

  // ---------------------------------------------------------------- page keys + skip link
  function typing(ev) {
    const t = ev.target;
    return !!(t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable));
  }
  function overlayOpen() { return !!(MSU.$('#tour') || MSU.$('#downloads') || (MSU.$('#splash') && !MSU.$('#splash').hidden)); }
  document.addEventListener('keydown', function (ev) {
    if (!MSU.shell || !MSU.shell.PAGES || overlayOpen()) return;
    if (ev.key === 'F1') { ev.preventDefault(); MSU.shell.open('help'); focusPage(); return; }
    if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !typing(ev) && /^Digit[0-9]$/.test(ev.code || '')) {
      const n = Number(ev.code.slice(5));
      const nav = MSU.shell.PAGES;
      const p = n === 0 ? nav.find(function (x) { return x.id === 'help'; }) : nav[n - 1];
      if (p) { ev.preventDefault(); MSU.shell.open(p.id); focusPage(); }
    }
  });
  function focusPage() {
    const sec = MSU.$('.page.active');
    if (!sec) return;
    if (!sec.hasAttribute('tabindex')) sec.setAttribute('tabindex', '-1');
    sec.focus({ preventScroll: true });
  }

  let timer = null;
  function scheduleFix() {
    if (timer) return;
    timer = setTimeout(function () {
      timer = null;
      const sec = MSU.$('.page.active');
      if (sec) fix(sec);
      ['#topbar', '#leftbar', '#palette-menu', '#views-menu', '#scope-pop'].forEach(function (s) { const n = MSU.$(s); if (n) fix(n); });
    }, 250);
  }

  const a11y = {
    SAFE_DE: SAFE_DE, CVD_TYPES: ['protan', 'deutan', 'tritan'],
    simulate: simulate, deltaE: deltaE, cvdScore: cvdScore,
    fix: fix, audit: audit, focusPage: focusPage, scheduleFix: scheduleFix, lastFix: null,
    // a <title> + <desc> for a chart, read out by screen readers. svg = a DOM node.
    labelSvg: function (svg, title, summary) {
      if (!svg) return;
      const NS = 'http://www.w3.org/2000/svg';
      const id = 'svg' + Math.random().toString(36).slice(2, 9);
      Array.prototype.slice.call(svg.childNodes).forEach(function (c) { if (c.nodeName === 'title' || c.nodeName === 'desc') c.remove(); });
      const t = document.createElementNS(NS, 'title'); t.setAttribute('id', id + '-t'); t.textContent = title || '';
      const d = document.createElementNS(NS, 'desc'); d.setAttribute('id', id + '-d'); d.textContent = summary || '';
      svg.insertBefore(d, svg.firstChild);
      svg.insertBefore(t, svg.firstChild);
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-labelledby', id + '-t');
      svg.setAttribute('aria-describedby', id + '-d');
    },
    // the skip link + watching the pages (main.js calls it once the window is built)
    init: function () {
      if (a11y.ready) return;
      a11y.ready = true;
      const skip = MSU.el('a', { href: '#pages', class: 'skip-link', id: 'skip-link', onclick: function (ev) { ev.preventDefault(); focusPage(); } }, 'Skip to the page');
      document.body.insertBefore(skip, document.body.firstChild);
      const pages = MSU.$('#pages');
      if (pages) pages.setAttribute('aria-live', 'off');
      MSU.on('page', function () { scheduleFix(); });
      // (changes inside a drawing - map labels while panning, a chart being redrawn - are not looked at: nothing to fix there)
      if (window.MutationObserver && pages) new MutationObserver(function (recs) {
        for (let i = 0; i < recs.length; i++) {
          const t = recs[i].target;
          if (t instanceof HTMLElement && !t.closest('svg')) { scheduleFix(); return; }
        }
      }).observe(pages, { childList: true, subtree: true });
      a11y.lastFix = fix(document.getElementById('app') || document);
    },
  };
  MSU.a11y = a11y;
})();
