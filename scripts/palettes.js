// MeeStory U - palettes.js: the 12 chart palettes, in ONE place.
// Every chart, the map and the splash read colours from here. The same value gets the same colour everywhere.
// Each palette = 10 base hues; "hue variations" make lighter / darker shades per level.
(function () {
  'use strict';
  const MSU = window.MSU;

  const PALETTES = [
    { id: 'ember-earth', name: 'Ember Earth', mood: 'Amber, gold, forest-to-mint greens, brown. The default.',
      colors: ['#B8731A', '#D4A017', '#2F5A1E', '#8DB43C', '#E88A14', '#5E7F2A', '#E8D02A', '#4A2E14', '#6FB58A', '#9ED3B0'] },
    { id: 'indigo-delta', name: 'Indigo Delta', mood: 'Navy and plum like adire indigo cloth, olive and rust like the Niger Delta.',
      colors: ['#1F4E79', '#5B6B12', '#8A3B12', '#7A1E4F', '#1E6B6B', '#B59A1A', '#3C3F8F', '#A65A2A', '#4F7A3A', '#6B2B2B'] },
    { id: 'ife-bronze', name: 'Ife Bronze', mood: 'Charcoal, tan bronze, gold, olive and slate.',
      colors: ['#2E2E33', '#B07A4F', '#C9A23A', '#4A5236', '#3A4A5E', '#A0662E', '#8C8C6E', '#6E4A2E', '#D2B48C', '#5A6B7A'] },
    { id: 'savanna', name: 'Savanna', mood: 'Deep green, ochre, dark brown, maroon and sage.',
      colors: ['#0F4D1A', '#A57A28', '#5A3214', '#7A1414', '#7FA05A', '#C8A050', '#2E6B2E', '#8B5A2B', '#B04040', '#4E6E3A'] },
    { id: 'silk-road', name: 'Silk Road', mood: 'Dark red, olive, orange, gold, navy and sky blue.',
      colors: ['#6E0A0A', '#4F6B0A', '#C8641A', '#E0A020', '#0F3D5A', '#7EC8E8', '#B01818', '#8AA020', '#E87830', '#D8C8A8'] },
    { id: 'ocean-trade', name: 'Ocean Trade', mood: 'Navy, gold, plum red, olive and maroon.',
      colors: ['#16305E', '#D29A1C', '#8E2A4A', '#8A9A2A', '#7A1A1A', '#2E6BA8', '#C8B040', '#5A2A6A', '#3E7A5A', '#B85A3A'] },
    { id: 'harbour-light', name: 'Harbour Light', mood: 'Clean orange, steel blue and grey for everyday work.',
      colors: ['#E8722A', '#2F6FA8', '#9AA0A6', '#F2C200', '#6AAA3A', '#4A90D9', '#2B4C7E', '#C0504D', '#5AB4AC', '#8064A2'] },
    { id: 'night-market', name: 'Night Market', mood: 'Bright colours that glow on dark.',
      colors: ['#D23C3C', '#2F78D8', '#2FA84F', '#8A3FC8', '#E87A1E', '#1EA8A8', '#D83A8A', '#7AC83A', '#E8C81E', '#5A6ACD'] },
    { id: 'neon-script', name: 'Neon Script', mood: 'Sharp, high-contrast colours.',
      colors: ['#00B3FF', '#FF3D7F', '#B6FF00', '#FF9F00', '#9B5CFF', '#00E5B0', '#FF5A36', '#FFE600', '#3D5AFE', '#FF00D4'] },
    // v13: the last three colours changed (grey / wine / teal were too close for red-green colour blindness); the self test
    // checks every pair for protan, deutan and tritan sight (MSU.a11y.cvdScore).
    { id: 'clear-sight', name: 'Clear Sight', mood: 'Colour-blind safe: every pair checked for red-green and blue-yellow colour blindness (Okabe-Ito based).', cvdSafe: true,
      colors: ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7', '#AACC77', '#666633', '#9988FF'] },
    { id: 'ink-paper', name: 'Ink & Paper', mood: 'Greys for printing.',
      colors: ['#1A1A1A', '#7A7A7A', '#4D4D4D', '#A6A6A6', '#2E2E2E', '#8F8F8F', '#636363', '#BDBDBD', '#3B3B3B', '#D4D4D4'] },
    { id: 'old-atlas', name: 'Old Atlas', mood: 'Muted colours that sit well on the dark map. The map gets ink-and-parchment colours.',
      colors: ['#6E7F3E', '#A5622E', '#D4A62A', '#4A3A5A', '#3E5A6E', '#8A8A4A', '#7A3E2E', '#C8B878', '#2E4A3A', '#9A6A8A'],
      // tuned map colours (map.js): dark = night-blue sea, warm brown land; light = parchment with sepia ink
      map: {
        dark: { bg: '#0F1317', sea: '#16222B', land: '#2E2B22', border: '#6B5E40', grat: 'rgba(200,184,120,0.10)', rim: '#5A5038',
          label: '#E0D2A8', halo: '#0F1317', other: '#8C8670', none: '#4A4A42', ring: '#F4E9C8' },
        light: { bg: '#EDE4CC', sea: '#D9CFB2', land: '#F4ECD6', border: '#A38E66', grat: 'rgba(110,90,50,0.16)', rim: '#8E7A55',
          label: '#3E3018', halo: '#F7F0DC', other: '#8E8670', none: '#C4BBA4', ring: '#2A2010' },
      } },
  ];

  // ---- colour maths ----
  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgbToHex(rgb) {
    return '#' + rgb.map(function (v) { const s = Math.round(MSU.clamp(v, 0, 255)).toString(16); return s.length < 2 ? '0' + s : s; }).join('').toUpperCase();
  }
  function mix(hexA, hexB, t) {
    const a = hexToRgb(hexA), b = hexToRgb(hexB);
    return rgbToHex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  // amount > 0 = lighter, < 0 = darker (-1 .. 1)
  function shade(hex, amount) {
    return amount >= 0 ? mix(hex, '#FFFFFF', amount) : mix(hex, '#000000', -amount);
  }
  function rgba(hex, alpha) {
    const c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + alpha + ')';
  }
  function luminance(hex) {
    const c = hexToRgb(hex).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  // Text colour that reads on top of a fill.
  function textOn(hex) { return luminance(hex) > 0.36 ? '#15171C' : '#FFFFFF'; }

  // ---- the same value has the same colour everywhere ----
  // colorFor('language', 'yoruba') always returns the same base colour while the palette is the same.
  const assigned = {}; // group -> { key -> index }
  function indexFor(group, key) {
    const g = (assigned[group] = assigned[group] || { _next: 0 });
    if (!(key in g)) { g[key] = g._next % 10; g._next++; }
    return g[key];
  }

  const palettes = {
    list: PALETTES,
    hexToRgb: hexToRgb, rgbToHex: rgbToHex, mix: mix, shade: shade, rgba: rgba, luminance: luminance, textOn: textOn,
    get: function (id) { return PALETTES.find(function (p) { return p.id === id; }) || PALETTES[0]; },
    current: function () { return palettes.get(MSU.settings ? MSU.settings.get('palette') : 'ember-earth'); },
    colors: function () { return palettes.current().colors.slice(); },
    color: function (i) { const c = palettes.current().colors; return c[((i % 10) + 10) % 10]; },
    colorFor: function (group, key) { return palettes.color(indexFor(group, String(key))); },
    indexFor: indexFor,
    // Hue variations: one base colour -> a shade for each level (depth 0 = base) and sibling.
    variation: function (hex, depth, sibling) {
      const on = !MSU.settings || MSU.settings.get('hueVariations') !== false;
      let amt = 0.1 * depth;
      if (on && sibling) amt += (sibling % 2 ? -0.07 : 0.05) * (1 + (sibling % 3) * 0.4);
      return shade(hex, MSU.clamp(amt, -0.45, 0.55));
    },
    set: function (id) {
      const p = palettes.get(id);
      MSU.settings.set('palette', p.id);
      palettes.apply();
      return p;
    },
    // Copy the current palette into CSS variables (--pal-0 .. --pal-9, --accent).
    apply: function () {
      const p = palettes.current();
      const root = document.documentElement.style;
      p.colors.forEach(function (c, i) { root.setProperty('--pal-' + i, c); });
      // accent: the brightest of the first four colours, so buttons stay readable
      let best = p.colors[0], bestL = -1;
      p.colors.slice(0, 4).forEach(function (c) { const l = luminance(c); if (l > bestL && l < 0.8) { best = c; bestL = l; } });
      if (bestL < 0.12) best = shade(best, 0.45);
      root.setProperty('--accent', best);
      MSU.emit('palette', p);
    },
    swatchStrip: function (p, n) {
      const strip = MSU.el('span', { class: 'swatch-strip', 'aria-hidden': 'true' });
      p.colors.slice(0, n || 10).forEach(function (c) { strip.appendChild(MSU.el('i', { style: 'background:' + c })); });
      return strip;
    },
  };
  MSU.palettes = palettes;
})();
