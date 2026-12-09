// MeeStory U - knob.js: a small round knob control (MeeStory U v06). Takes less room than a slider.
//   const k = MSU.knob({ label: 'Min samples', min: 1, max: 20, step: 1, value: 2, def: 2,
//                        format: function (v) { return v + ' samples'; }, onInput: fn(v) (while turning), onChange: fn(v) (let go) });
//   k.el = the element to put on the page; k.value() / k.set(v, quiet).
//   Turn it: drag up / down (or left / right), mouse wheel, arrow keys, Page Up / Down, Home / End.
//   Double-click = back to the default value. role="slider" so screen readers say its value.
(function () {
  'use strict';
  const MSU = window.MSU;
  const NS = 'http://www.w3.org/2000/svg';
  const A0 = -135, A1 = 135; // the knob turns 270 degrees
  const SIZE = 40, R = 15, CX = 20, CY = 20;

  function svgEl(tag, attrs) {
    const n = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function pt(a, r) { const t = (a - 90) * Math.PI / 180; return [CX + r * Math.cos(t), CY + r * Math.sin(t)]; }
  function arc(a0, a1, r) {
    const p0 = pt(a0, r), p1 = pt(a1, r);
    const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
    return 'M' + p0[0].toFixed(2) + ' ' + p0[1].toFixed(2) + ' A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + p1[0].toFixed(2) + ' ' + p1[1].toFixed(2);
  }

  MSU.knob = function (o) {
    o = Object.assign({ label: '', min: 0, max: 10, step: 1, value: 0, format: null, onInput: null, onChange: null, title: '', id: '' }, o || {});
    if (o.def === undefined) o.def = o.value;
    const decimals = (String(o.step).split('.')[1] || '').length;
    const snap = function (v) {
      v = MSU.clamp(Number(v), o.min, o.max);
      if (isNaN(v)) v = o.def;
      v = o.min + Math.round((v - o.min) / o.step) * o.step;
      return Number(MSU.clamp(v, o.min, o.max).toFixed(decimals));
    };
    let val = snap(o.value);
    const fmt = function (v) { return o.format ? o.format(v) : String(v); };

    const svg = svgEl('svg', { viewBox: '0 0 ' + SIZE + ' ' + SIZE, width: SIZE, height: SIZE, 'aria-hidden': 'true', class: 'knob-svg' });
    const track = svgEl('path', { d: arc(A0, A1, R), class: 'knob-track' });
    const fill = svgEl('path', { d: '', class: 'knob-fill' });
    const cap = svgEl('circle', { cx: CX, cy: CY, r: R - 5, class: 'knob-cap' });
    const tick = svgEl('line', { x1: CX, y1: CY, x2: CX, y2: CY - (R - 7), class: 'knob-tick' });
    svg.appendChild(track); svg.appendChild(fill); svg.appendChild(cap); svg.appendChild(tick);
    const valText = MSU.el('span', { class: 'knob-val' });
    const box = MSU.el('div', { class: 'knob', role: 'slider', tabindex: '0', id: o.id || null, title: (o.title ? o.title + '\n' : '') + 'Drag up / down, wheel or arrow keys. Double-click: back to ' + fmt(o.def),
      'aria-label': o.label, 'aria-valuemin': String(o.min), 'aria-valuemax': String(o.max) },
    svg, MSU.el('span', { class: 'knob-label' }, o.label), valText);

    function paint() {
      const f = o.max > o.min ? (val - o.min) / (o.max - o.min) : 0;
      const a = A0 + f * (A1 - A0);
      fill.setAttribute('d', f > 0.001 ? arc(A0, a, R) : '');
      tick.setAttribute('transform', 'rotate(' + a.toFixed(1) + ' ' + CX + ' ' + CY + ')');
      valText.textContent = fmt(val);
      box.setAttribute('aria-valuenow', String(val));
      box.setAttribute('aria-valuetext', fmt(val));
    }
    function set(v, quiet, final) {
      const nv = snap(v);
      const changed = nv !== val;
      val = nv;
      paint();
      if (quiet) return changed;
      if (changed && o.onInput) o.onInput(val);
      if ((changed || final) && final && o.onChange) o.onChange(val);
      return changed;
    }

    // drag: 160 px = the whole range
    let drag = null;
    box.addEventListener('pointerdown', function (ev) {
      if (ev.button) return;
      drag = { x: ev.clientX, y: ev.clientY, v: val, moved: false };
      box.setPointerCapture(ev.pointerId);
      box.classList.add('turning');
      box.focus();
      ev.preventDefault();
    });
    box.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      const d = (drag.y - ev.clientY) + (ev.clientX - drag.x);
      if (Math.abs(d) > 2) drag.moved = true;
      set(drag.v + d / 160 * (o.max - o.min));
    });
    const endDrag = function () {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      box.classList.remove('turning');
      if (moved && o.onChange) o.onChange(val);
    };
    box.addEventListener('pointerup', endDrag);
    box.addEventListener('pointercancel', endDrag);
    box.addEventListener('dblclick', function () { set(o.def, false, true); });
    let wheelTimer = 0;
    box.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      set(val + (ev.deltaY < 0 ? o.step : -o.step));
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(function () { if (o.onChange) o.onChange(val); }, 250);
    }, { passive: false });
    box.addEventListener('keydown', function (ev) {
      const big = Math.max(o.step, (o.max - o.min) / 10);
      let nv = null;
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowRight') nv = val + o.step;
      else if (ev.key === 'ArrowDown' || ev.key === 'ArrowLeft') nv = val - o.step;
      else if (ev.key === 'PageUp') nv = val + big;
      else if (ev.key === 'PageDown') nv = val - big;
      else if (ev.key === 'Home') nv = o.min;
      else if (ev.key === 'End') nv = o.max;
      if (nv === null) return;
      ev.preventDefault();
      ev.stopPropagation();
      set(nv, false, true);
    });
    paint();
    return {
      el: box,
      value: function () { return val; },
      set: function (v, quiet) { return set(v, quiet !== false, quiet === false); },
      // the self test turns the knob like a user would (keys)
      key: function (k) { box.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); return val; },
    };
  };
})();
