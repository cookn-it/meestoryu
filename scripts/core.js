// MeeStory U - core.js: the MSU namespace, a tiny event bus and DOM helpers.
(function () {
  'use strict';
  const MSU = (window.MSU = window.MSU || {});
  MSU.version = window.MSU_VERSION || { NAME: 'MeeStory U', VERSION: '0.0.0', VERSION_TAG: 'v??' };
  MSU.fullName = MSU.version.NAME + ' ' + MSU.version.VERSION_TAG;
  MSU.timing = { scriptStart: performance.now() };
  MSU.state = {};

  // ---- events ----
  const handlers = {};
  MSU.on = function (ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); };
  MSU.emit = function (ev, data) {
    (handlers[ev] || []).forEach(function (fn) {
      try { fn(data); } catch (e) { console.error('[MSU] handler for ' + ev + ' failed', e); }
    });
  };

  // ---- DOM helpers ----
  MSU.$ = function (sel, root) { return (root || document).querySelector(sel); };
  MSU.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  // MSU.el('div', {class: 'x', onclick: fn}, child, 'text', [child, child], ...)
  MSU.el = function (tag, attrs) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        const v = attrs[k];
        if (v === undefined || v === null || v === false) continue;
        if (k.slice(0, 2) === 'on' && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'text') node.textContent = v;
        else node.setAttribute(k, v === true ? '' : String(v));
      }
    }
    // children: nodes, text, numbers, or lists of them (v06b: a list crashed the Scan results)
    const add = function (c) {
      if (c === undefined || c === null || c === false) return;
      if (Array.isArray(c)) { c.forEach(add); return; }
      if (typeof c === 'string' || typeof c === 'number') { node.appendChild(document.createTextNode(String(c))); return; }
      if (c instanceof Node) { node.appendChild(c); return; }
      node.appendChild(document.createTextNode(String(c)));
    };
    for (let i = 2; i < arguments.length; i++) add(arguments[i]);
    return node;
  };

  MSU.sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  MSU.nextFrame = function () { return new Promise(function (r) { requestAnimationFrame(function () { r(); }); }); };
  MSU.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  // Small seeded random generator, so drawings look the same every time.
  MSU.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  MSU.pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  MSU.stamp = function (d) {
    d = d || new Date();
    return d.getFullYear() + '-' + MSU.pad2(d.getMonth() + 1) + '-' + MSU.pad2(d.getDate()) + ' ' +
      MSU.pad2(d.getHours()) + ':' + MSU.pad2(d.getMinutes()) + ':' + MSU.pad2(d.getSeconds());
  };
})();
