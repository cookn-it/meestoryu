// MeeStory U - treeview.js: the Trees page (MeeStory U v04).
//   Y-DNA (YFull) or mtDNA (PhyloTree 17); two views: Collapsible (an outline you open and close) and Radial (the whole
//   tree in a circle, zoom + pan). Search box (D1a2a, L3, M174 ...). Branch panel: names, SNPs / mutations, age, the line
//   to the root (asked from Prolog), samples + a small map.
//   Linked: click a branch -> its samples light up on the Map (MSU.map.highlight); the map's record panel opens a
//   sample's branch here (MSU.treeview.show). Scope + Lock: a branch can be the scope - every page follows.
//   Settings "trees": kind, view, link (light up on map), lock, sel (selected branch per tree), stars.
//   v06: the branch panel has "Journey through time" (journey.js) with the same three knobs as the Map.
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const TAU = Math.PI * 2;
  const RH = 24;          // outline row height (px)
  const INDENT = 13;      // px per level
  const MAX_LABELS = 140; // radial labels at once
  const OPT_DEFAULTS = { kind: null, view: 'outline', link: true, lock: true, sel: {}, stars: false };
  // branches whose line is open when a tree is first shown (the coloured top branches)
  const OPEN_TO = { y: ['R', 'I', 'J', 'E', 'G', 'N', 'O', 'C', 'D'], mt: ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'H', 'U', 'K', 'J', 'T', 'M', 'D', 'B'] };

  const T = {
    built: false, sec: null, kind: 'y', left: null, outline: null, sizer: null, pool: [], panel: null, foot: null,
    radialWrap: null, canvas: null, ctx: null, tip: null, missing: null,
    exp: { y: null, mt: null }, rows: null, rowPos: null, rowsStamp: '',
    radial: null, zoom: null, zt: null, raf: 0, panelToken: 0, lastOpenMs: 0, lastRadialMs: 0,
  };

  function opts() { const o = Object.assign({}, OPT_DEFAULTS, MSU.settings.get('trees') || {}); o.sel = Object.assign({}, o.sel || {}); return o; }
  function setOpt(k, v) { const o = opts(); o[k] = v; MSU.settings.set('trees', o); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  function isActive() { return T.built && MSU.shell && MSU.shell.current === 'trees'; }
  function M() { return MSU.trees.model(T.kind); }
  function samplesRec() { return MSU.trees.realSamples(T.kind); }
  function dark() { return MSU.settings.resolvedTheme() === 'dark'; }

  function selected() {
    const m = M();
    if (!m) return -1;
    const id = opts().sel[T.kind];
    if (!id) return -1;
    const v = m.byId.get(id);
    return v === undefined ? -1 : v;
  }
  function scopeBranch() { const s = MSU.scope.get(); return s.branch || null; }
  function scopeV(m) { const b = scopeBranch(); if (!b || b.tree !== T.kind || !m) return -1; const v = m.byId.get(b.id); return v === undefined ? -1 : v; }

  // ---------------------------------------------------------------- open / closed branches (collapsible view)
  function expFlags(m) {
    let e = T.exp[m.kind];
    if (e && e.stamp === m.stamp) return e.flags;
    const flags = new Uint8Array(m.n);
    flags[0] = 1;
    OPEN_TO[m.kind].forEach(function (id) {
      const v = m.byId.get(id);
      if (v === undefined) return;
      for (let x = m.parent[v]; x >= 0; x = m.parent[x]) flags[x] = 1;
    });
    const sid = opts().sel[m.kind];
    const sv = sid ? m.byId.get(sid) : undefined;
    if (sv !== undefined) for (let x = m.parent[sv]; x >= 0; x = m.parent[x]) flags[x] = 1;
    e = T.exp[m.kind] = { stamp: m.stamp, flags: flags };
    T.rowsStamp = '';
    return flags;
  }
  function openLine(m, v) {
    const f = expFlags(m);
    for (let x = m.parent[v]; x >= 0; x = m.parent[x]) f[x] = 1;
    T.rowsStamp = '';
  }
  function hasKids(m, v) { return opts().stars ? m.size[v] > 1 : m.kidsNS[v] > 0; }

  function computeRows(m) {
    const f = expFlags(m);
    const stars = opts().stars;
    const out = [];
    const stack = [0];
    while (stack.length) {
      const v = stack.pop();
      out.push(v);
      if (!f[v]) continue;
      const kids = MSU.trees.children(m, v, stars);
      for (let j = kids.length - 1; j >= 0; j--) stack.push(kids[j]);
    }
    T.rows = Int32Array.from(out);
    if (!T.rowPos || T.rowPos.length !== m.n) T.rowPos = new Int32Array(m.n);
    T.rowPos.fill(-1);
    for (let i = 0; i < T.rows.length; i++) T.rowPos[T.rows[i]] = i;
    T.rowsStamp = m.stamp + '|' + stars;
  }
  function ensureRows(m) { if (T.rowsStamp !== m.stamp + '|' + opts().stars) computeRows(m); }

  // ---------------------------------------------------------------- the collapsible view (virtual rows)
  function renderOutline() {
    const m = M();
    if (!m || !T.outline) return;
    ensureRows(m);
    const box = T.outline;
    T.sizer.style.height = (T.rows.length * RH + 8) + 'px';
    const h = box.clientHeight || 600;
    const first = Math.max(0, Math.floor(box.scrollTop / RH) - 2);
    const count = Math.min(T.rows.length - first, Math.ceil(h / RH) + 5);
    while (T.pool.length < count) { const d = el('div', { class: 'tr-row' }); T.sizer.appendChild(d); T.pool.push(d); }
    const sel = selected(), sv = scopeV(m);
    const rec = samplesRec();
    const rootTotal = rec ? MSU.trees.branchCount(rec, 0) : 0;
    const showStars = opts().stars;
    const you = MSU.mydna ? MSU.mydna.you(m.kind) : null; // v11: 'You' (My DNA)
    for (let j = 0; j < T.pool.length; j++) {
      const d = T.pool[j];
      if (j >= count) { d.hidden = true; continue; }
      const i = first + j, v = T.rows[i];
      d.hidden = false;
      d.style.top = (i * RH) + 'px';
      d.dataset.v = String(v);
      const kids = hasKids(m, v);
      const open = kids && expFlags(m)[v];
      const total = rec ? MSU.trees.branchCount(rec, v) : 0;
      const own = rec ? rec.direct[v] : 0;
      const alias = m.kind === 'y' ? MSU.trees.aliases('y', v) : [];
      const inScope = sv >= 0 && MSU.trees.inBranch(m, sv, v);
      const onYou = !!you && MSU.trees.inBranch(m, v, you.v); // v is on your line (or is your branch)
      d.className = 'tr-row' + (v === sel ? ' sel' : '') + (inScope ? ' inscope' : '') + (m.star[v] ? ' star' : '') + (onYou ? ' youline' : '');
      d.style.removeProperty('--glow');
      d.setAttribute('data-glow', 'hap:' + m.kind + ':' + m.ids[v]); // v18: right-click = Glow (the branch, its line and sub-branches glow)
      d.setAttribute('role', 'treeitem');
      d.setAttribute('aria-level', String(m.depth[v] + 1));
      d.setAttribute('aria-selected', String(v === sel));
      if (kids) d.setAttribute('aria-expanded', String(!!open)); else d.removeAttribute('aria-expanded');
      const barW = total && rootTotal ? Math.max(4, Math.round(100 * Math.log(1 + total) / Math.log(1 + rootTotal))) : 0;
      const sub = (m.kind === 'y' ? m.value(v, 'snp_count') : null);
      d.innerHTML =
        '<span class="tr-ind" style="width:' + (m.depth[v] * INDENT) + 'px"></span>' +
        (kids ? '<span class="tr-tog" data-tog="1">' + (open ? '▾' : '▸') + '</span>' : '<span class="tr-tog leaf">·</span>') +
        '<i class="tr-sw" style="background:' + MSU.trees.color(m.kind, v) + '"></i>' +
        '<span class="tr-name' + (total ? ' has' : '') + '">' + esc(m.ids[v]) + '</span>' +
        (alias.length ? '<span class="tr-alias">' + esc(alias.slice(0, 3).join(', ')) + (alias.length > 3 ? ' …' : '') + '</span>' : '') +
        (v === sv ? '<span class="tr-badge">scope</span>' : '') +
        (you && v === you.v ? '<span class="tr-badge you" title="Your branch (My DNA' + (you.live ? '' : ', saved result') + ')">You</span>' : '') +
        '<span class="tr-grow"></span>' +
        (sub ? '<span class="tr-sub" title="SNPs on this branch">' + sub + ' SNP' + (sub > 1 ? 's' : '') + '</span>' : '') +
        (kids && !showStars && m.kidsNS[v] ? '<span class="tr-sub" title="sub-branches (the whole branch)">' + fmt(m.size[v] - 1) + '</span>' : '') +
        '<span class="tr-cnt" title="' + (total ? fmt(total) + ' samples in this branch' + (own ? ' (' + fmt(own) + ' at this branch itself)' : '') : 'no samples') + '">' +
        (total ? '<b style="width:' + barW + '%"></b><span>' + fmt(total) + '</span>' : '') + '</span>';
    }
    if (MSU.glow) MSU.glow.decorate(T.sizer); // v18
  }

  function toggle(v) {
    const m = M();
    if (!m || !hasKids(m, v)) return;
    const f = expFlags(m);
    f[v] = f[v] ? 0 : 1;
    computeRows(m);
    renderOutline();
  }
  function scrollToRow(v, center) {
    const m = M();
    if (!m || !T.outline) return;
    ensureRows(m);
    const i = T.rowPos[v];
    if (i < 0) return;
    const box = T.outline, h = box.clientHeight || 400;
    const y = i * RH;
    if (center) box.scrollTop = Math.max(0, y - h / 2 + RH);
    else if (y < box.scrollTop) box.scrollTop = y;
    else if (y + RH > box.scrollTop + h) box.scrollTop = y + RH - h;
    renderOutline();
  }
  // Open every branch of the tree (the benchmark: "open the full tree")
  function openAll(m) {
    const f = expFlags(m);
    f.fill(1);
    computeRows(m);
  }

  // ---------------------------------------------------------------- selecting
  // v = node (or -1 = none). how: { scroll, center, from: 'tree' | 'search' | 'map' | 'radial' | 'test', noMap }
  function select(v, how) {
    how = how || {};
    const m = M();
    if (!m) return;
    const o = opts();
    o.sel[T.kind] = v >= 0 ? m.ids[v] : '';
    MSU.settings.set('trees', o);
    if (v >= 0) openLine(m, v);
    if (v >= 0 && !o.lock && how.from !== 'scope') MSU.scope.set({ branch: { tree: T.kind, id: m.ids[v] } });
    if (o.link && !how.noMap && MSU.map) MSU.map.highlight(v >= 0 ? T.kind : null, v >= 0 ? m.ids[v] : null);
    renderOutline();
    if (v >= 0 && how.scroll !== false) scrollToRow(v, how.center !== false);
    T.radialSelPath = null;
    scheduleRadial();
    renderPanel();
    refreshScopeBox();
    MSU.emit('tree-select', { tree: T.kind, node: v, id: v >= 0 ? m.ids[v] : '' });
  }

  // ---------------------------------------------------------------- the radial view
  function radialLayout(m, focus) {
    const R = T.radial;
    const w = T.radialWrap.clientWidth, h = T.radialWrap.clientHeight;
    if (R && R.stamp === m.stamp && R.focus === focus && R.w === w && R.h === h && R.stars === opts().stars) return R;
    const t0 = performance.now();
    const stars = opts().stars;
    const end = focus + m.size[focus];
    const n = m.n;
    const ang = new Float32Array(n), x = new Float32Array(n), y = new Float32Array(n), rad = new Float32Array(n);
    const firstA = new Float32Array(n).fill(NaN), lastA = new Float32Array(n).fill(NaN);
    const leafSpan = new Int32Array(n);
    const keep = new Uint8Array(n);
    // which nodes are drawn: the branch, without the "*" rest-of-branch nodes (unless asked for)
    let leaves = 0, maxRel = 1;
    for (let v = focus; v < end; v++) {
      if (!stars && m.star[v]) { v += m.size[v] - 1; continue; }
      keep[v] = 1;
      const rel = m.depth[v] - m.depth[focus];
      if (rel > maxRel) maxRel = rel;
      const leaf = stars ? m.size[v] === 1 : m.kidsNS[v] === 0;
      if (leaf) { ang[v] = leaves++; leafSpan[v] = 1; }
    }
    const L = Math.max(1, leaves);
    const scale = TAU / L;
    for (let v = end - 1; v >= focus; v--) {
      if (!keep[v]) continue;
      if (leafSpan[v] === 1 && isNaN(firstA[v])) ang[v] = ang[v] * scale;
      else if (!isNaN(firstA[v])) ang[v] = (firstA[v] + lastA[v]) / 2;
      if (v > focus) {
        const p = m.parent[v];
        if (isNaN(lastA[p])) lastA[p] = ang[v];
        firstA[p] = ang[v];
        leafSpan[p] += leafSpan[v];
      }
    }
    const Rmax = Math.max(40, Math.min(w, h) / 2 - 34);
    const cx = w / 2, cy = h / 2;
    for (let v = focus; v < end; v++) {
      if (!keep[v]) continue;
      const r = Rmax * (m.depth[v] - m.depth[focus]) / maxRel;
      rad[v] = r;
      x[v] = cx + r * Math.cos(ang[v]);
      y[v] = cy + r * Math.sin(ang[v]);
    }
    // label candidates: the biggest branches first
    const cand = [];
    for (let v = focus; v < end; v++) if (keep[v] && leafSpan[v] > 1) cand.push(v);
    cand.sort(function (a, b) { return leafSpan[b] - leafSpan[a] || a - b; });
    T.radial = { stamp: m.stamp, kind: m.kind, focus: focus, end: end, w: w, h: h, cx: cx, cy: cy, Rmax: Rmax, maxRel: maxRel, stars: stars,
      ang: ang, rad: rad, x: x, y: y, firstA: firstA, lastA: lastA, leafSpan: leafSpan, keep: keep, leaves: leaves,
      cand: cand.slice(0, 2500), paths: null, colorKey: '', quad: null, layoutMs: performance.now() - t0 };
    return T.radial;
  }
  function radialPaths(m, R) {
    const ck = MSU.palettes.current().id + '|' + MSU.settings.resolvedTheme() + '|' + (MSU.settings.get('hueVariations') !== false);
    if (R.paths && R.colorKey === ck) return R.paths;
    const byColor = new Map();
    const pathFor = function (c) { let p = byColor.get(c); if (!p) { p = new Path2D(); byColor.set(c, p); } return p; };
    let segs = 0;
    for (let v = R.focus; v < R.end; v++) {
      if (!R.keep[v]) continue;
      const col = MSU.trees.color(m.kind, v);
      const p = pathFor(col);
      if (v > R.focus) {
        const pr = m.parent[v], rp = R.rad[pr], a = R.ang[v];
        p.moveTo(R.cx + rp * Math.cos(a), R.cy + rp * Math.sin(a));
        p.lineTo(R.x[v], R.y[v]);
        segs++;
      }
      if (!isNaN(R.firstA[v]) && R.lastA[v] > R.firstA[v] && R.rad[v] > 0) {
        p.moveTo(R.cx + R.rad[v] * Math.cos(R.firstA[v]), R.cy + R.rad[v] * Math.sin(R.firstA[v]));
        p.arc(R.cx, R.cy, R.rad[v], R.firstA[v], R.lastA[v]);
        segs++;
      }
    }
    // samples: a dot on each branch that has samples of its own
    const rec = samplesRec();
    const dots = new Path2D();
    let nd = 0;
    if (rec) {
      for (let v = R.focus; v < R.end; v++) {
        if (!R.keep[v] || !rec.direct[v]) continue;
        const r = 1.2 + Math.log2(1 + rec.direct[v]) * 0.55;
        dots.moveTo(R.x[v] + r, R.y[v]); dots.arc(R.x[v], R.y[v], r, 0, TAU);
        nd++;
      }
    }
    R.paths = { byColor: byColor, dots: dots, dotCount: nd, segs: segs };
    R.colorKey = ck;
    return R.paths;
  }
  function scheduleRadial() { if (!T.raf && T.built && opts().view === 'radial') T.raf = requestAnimationFrame(drawRadial); }

  function drawRadial() {
    T.raf = 0;
    const m = M();
    if (!m || !T.ctx || !isActive() || opts().view !== 'radial') return;
    const t0 = performance.now();
    const w = T.radialWrap.clientWidth, h = T.radialWrap.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    if (T.canvas.width !== Math.round(w * dpr) || T.canvas.height !== Math.round(h * dpr)) {
      T.canvas.width = Math.round(w * dpr); T.canvas.height = Math.round(h * dpr);
      T.canvas.style.width = w + 'px'; T.canvas.style.height = h + 'px';
    }
    const sel = selected();
    let focus = T.focusId ? m.byId.get(T.focusId) : 0;
    if (focus === undefined) focus = 0;
    const R = radialLayout(m, focus);
    const P = radialPaths(m, R);
    const ctx = T.ctx, t = T.zt || window.d3.zoomIdentity, k = t.k;
    const C = MSU.map ? MSU.map.colors() : { label: '#ddd', halo: '#111', ring: '#fff' };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, T.canvas.width, T.canvas.height);
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * t.x, dpr * t.y);
    ctx.lineCap = 'round';
    const sv = scopeV(m);
    const dim = (sel >= 0 && MSU.trees.inBranch(m, R.focus, sel)) || sv >= 0;
    ctx.globalAlpha = dim ? 0.38 : 0.95;
    ctx.lineWidth = 0.8 / k; // about 0.8 px on screen at every zoom
    P.byColor.forEach(function (path, col) { ctx.strokeStyle = col; ctx.stroke(path); });
    ctx.globalAlpha = 1;
    // the selected branch (and the scope branch) drawn again, strong
    const strong = function (v, width, color) {
      if (v < 0 || v < R.focus || v >= R.end) return;
      const p = new Path2D();
      const end = v + m.size[v];
      for (let c = v; c < end; c++) {
        if (!R.keep[c]) continue;
        if (c > v) { const a = R.ang[c], rp = R.rad[m.parent[c]]; p.moveTo(R.cx + rp * Math.cos(a), R.cy + rp * Math.sin(a)); p.lineTo(R.x[c], R.y[c]); }
        if (!isNaN(R.firstA[c]) && R.lastA[c] > R.firstA[c] && R.rad[c] > 0) { p.moveTo(R.cx + R.rad[c] * Math.cos(R.firstA[c]), R.cy + R.rad[c] * Math.sin(R.firstA[c])); p.arc(R.cx, R.cy, R.rad[c], R.firstA[c], R.lastA[c]); }
      }
      ctx.lineWidth = width / k;
      ctx.strokeStyle = color || MSU.trees.color(m.kind, v);
      ctx.stroke(p);
    };
    if (sv >= 0 && sv !== sel) strong(sv, 1.4);
    if (sel >= 0) strong(sel, 1.8);
    // v18: Glow this - a glowing branch of this tree: drawn again with a soft glow in its glow colour
    if (MSU.glow) {
      MSU.glow.list().forEach(function (g) {
        const q = MSU.glow.parse(g.key);
        if (!q || q.type !== 'hap' || q.tree !== m.kind) return;
        const gv = m.byId.get(q.id);
        if (gv === undefined) return;
        ctx.save(); ctx.shadowColor = g.color; ctx.shadowBlur = 10 * dpr; strong(gv, 2.4, g.color); ctx.restore();
      });
    }
    // line from the selected branch to the centre
    if (sel >= 0 && MSU.trees.inBranch(m, R.focus, sel) && R.keep[sel]) {
      const p = new Path2D();
      for (let c = sel; c > R.focus; c = m.parent[c]) {
        const pr = m.parent[c], a = R.ang[c], rp = R.rad[pr];
        p.moveTo(R.x[c], R.y[c]); p.lineTo(R.cx + rp * Math.cos(a), R.cy + rp * Math.sin(a));
        if (rp > 0) { const a2 = R.ang[pr]; p.arc(R.cx, R.cy, rp, a, a2, a2 < a); }
      }
      ctx.lineWidth = 2.6 / k; ctx.strokeStyle = C.ring; ctx.stroke(p);
    }
    // samples
    if (P.dotCount) {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#D4A017';
      ctx.save(); ctx.translate(0, 0); ctx.fill(P.dots); ctx.restore();
      ctx.globalAlpha = 1;
    }
    // labels (screen space)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = '600 11px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif');
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const placed = [];
    let nLab = 0;
    const labelAt = function (v, force) {
      const sx = R.x[v] * k + t.x, sy = R.y[v] * k + t.y;
      if (sx < -40 || sx > w + 40 || sy < -10 || sy > h + 10) return;
      const txt = m.ids[v];
      const tw = ctx.measureText(txt).width;
      const right = Math.cos(R.ang[v]) >= -0.2 || v === R.focus;
      const lx = right ? sx + 5 : sx - 5 - tw, ly = sy;
      const box = [lx - 2, ly - 7, lx + tw + 2, ly + 7];
      if (!force && placed.some(function (b) { return box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]; })) return;
      placed.push(box);
      ctx.strokeStyle = C.halo; ctx.lineWidth = 3; ctx.strokeText(txt, lx, ly);
      ctx.fillStyle = C.label; ctx.fillText(txt, lx, ly);
      nLab++;
    };
    // v11: 'You' (My DNA) - a pin on your branch (or the nearest branch above it that is drawn)
    let youDrawn = '';
    const you = MSU.mydna ? MSU.mydna.you(m.kind) : null;
    if (you && you.v >= R.focus && you.v < R.end) {
      let yv = you.v;
      while (yv > R.focus && !R.keep[yv]) yv = m.parent[yv];
      const px = R.x[yv] * k + t.x, py = R.y[yv] * k + t.y;
      if (px > -20 && px < w + 20 && py > -20 && py < h + 20) {
        const acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#D4A017';
        ctx.beginPath(); ctx.arc(px, py, 7, 0, TAU); ctx.lineWidth = 3; ctx.strokeStyle = C.halo; ctx.stroke();
        ctx.lineWidth = 2.2; ctx.strokeStyle = acc; ctx.stroke();
        ctx.beginPath(); ctx.arc(px, py, 2.6, 0, TAU); ctx.fillStyle = acc; ctx.fill();
        const txt = 'You' + (yv !== you.v ? ' (in ' + m.ids[yv] + ')' : '');
        ctx.strokeStyle = C.halo; ctx.lineWidth = 3; ctx.strokeText(txt, px + 10, py - 9);
        ctx.fillStyle = acc; ctx.fillText(txt, px + 10, py - 9);
        placed.push([px + 8, py - 16, px + 12 + ctx.measureText(txt).width, py - 2]);
        youDrawn = m.ids[yv];
      }
    }
    if (sel >= 0 && sel >= R.focus && sel < R.end && R.keep[sel]) labelAt(sel, true);
    if (sv >= 0 && sv >= R.focus && sv < R.end && R.keep[sv]) labelAt(sv, true);
    labelAt(R.focus, true);
    for (let j = 0; j < R.cand.length && nLab < MAX_LABELS; j++) {
      const v = R.cand[j];
      const spanPx = (R.leafSpan[v] / Math.max(1, R.leaves)) * TAU * Math.max(R.rad[v], R.Rmax * 0.25) * k;
      if (spanPx < 46) break;
      labelAt(v, false);
    }
    T.lastRadialMs = performance.now() - t0;
    T.radialDrawn = { segs: P.segs, dots: P.dotCount, labels: nLab, nodes: R.end - R.focus, you: youDrawn };
    const info = MSU.$('#tr-radial-info');
    if (info) info.textContent = fmt(R.end - R.focus) + ' branches' + (R.focus ? ' under ' + m.ids[R.focus] : '') + ' · ' + fmt(R.leaves) + ' tips' + (P.dotCount ? ' · dots = branches with samples' : '');
  }

  function radialPick(sx, sy) {
    const R = T.radial, m = M();
    if (!R || !m) return -1;
    if (!R.quad) {
      const list = [];
      for (let v = R.focus; v < R.end; v++) if (R.keep[v]) list.push(v);
      R.quad = window.d3.quadtree().x(function (v) { return R.x[v]; }).y(function (v) { return R.y[v]; }).addAll(list);
    }
    const t = T.zt || window.d3.zoomIdentity;
    const v = R.quad.find((sx - t.x) / t.k, (sy - t.y) / t.k, 9 / t.k);
    return v === undefined ? -1 : v;
  }
  function showTip(v, sx, sy) {
    const m = M();
    const rec = samplesRec();
    const n = rec ? MSU.trees.branchCount(rec, v) : 0;
    T.tip.innerHTML = '';
    T.tip.appendChild(el('strong', null, m.ids[v]));
    const al = m.kind === 'y' ? MSU.trees.aliases('y', v) : [];
    if (al.length) T.tip.appendChild(el('div', { class: 'muted' }, 'ISOGG ' + al.slice(0, 4).join(', ')));
    T.tip.appendChild(el('div', { class: 'muted' }, fmt(m.size[v] - 1) + ' sub-branches · ' + (n ? fmt(n) + ' samples' : 'no samples')));
    T.tip.hidden = false;
    const W = T.radialWrap.clientWidth, H = T.radialWrap.clientHeight;
    const tw = T.tip.offsetWidth, th = T.tip.offsetHeight;
    T.tip.style.left = Math.max(4, sx + 14 + tw > W ? sx - tw - 12 : sx + 14) + 'px';
    T.tip.style.top = Math.max(4, sy + 14 + th > H ? sy - th - 12 : sy + 14) + 'px';
  }
  function hideTip() { if (T.tip) T.tip.hidden = true; }

  function setFocus(id) {
    T.focusId = id || '';
    T.zt = window.d3.zoomIdentity;
    if (T.zoom) window.d3.select(T.canvas).call(T.zoom.transform, window.d3.zoomIdentity);
    scheduleRadial();
  }

  // ---------------------------------------------------------------- the branch panel
  function kv(tbl, k, v) { tbl.appendChild(el('div', { class: 'k' }, k)); tbl.appendChild(el('div', { class: 'v' }, v)); }
  function yearsAgo(v) { return v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : 'about ' + fmt(Number(v)) + ' years ago'; }

  function overview(box, m) {
    const ds = MSU.data.entry(MSU.trees.DATASET[m.kind]);
    box.appendChild(el('div', { class: 'mr-kind' }, m.name + ' tree'));
    box.appendChild(el('h2', null, ds.name || m.name));
    const tbl = el('div', { class: 'kv' });
    kv(tbl, 'Branches', fmt(m.n) + (m.kind === 'y' ? ' (' + fmt(m.n - countStars(m)) + ' without the * rest-of-branch rows)' : ''));
    kv(tbl, 'Root', m.ids[0]);
    kv(tbl, 'Deepest', fmt(m.maxDepth) + ' levels');
    kv(tbl, 'Version', ds.version || '-');
    if (m.orphans) kv(tbl, 'Not joined', fmt(m.orphans) + ' rows name a parent that is not in the file');
    box.appendChild(tbl);
    const st = MSU.trees.stats(m.kind);
    if (st) {
      const mapped = st.withValue - st.unknown;
      box.appendChild(el('h3', null, 'Ancient DNA samples in this tree'));
      const t2 = el('div', { class: 'kv' });
      kv(t2, 'With a name', fmt(st.withValue) + ' of ' + fmt(st.samples) + ' samples');
      kv(t2, 'Found', fmt(mapped) + (st.withValue ? ' (' + Math.round(100 * mapped / st.withValue) + '%)' : ''));
      kv(t2, 'How', [st.exact ? fmt(st.exact) + ' same name' : '', st.snp ? fmt(st.snp) + ' by SNP name' : '', st.isogg ? fmt(st.isogg) + ' by ISOGG name' : '',
        st.closest ? fmt(st.closest) + ' by the closest parent name' : ''].filter(Boolean).join(' · ') || '-');
      box.appendChild(t2);
      if (st.unknown) {
        const det = el('details', { class: 'tr-unknown', id: 'tr-unknown' },
          el('summary', null, fmt(st.unknownNames.size) + ' names not in the tree (' + fmt(st.unknown) + ' samples) - kept, listed here'));
        const pre = el('pre', { class: 'mono' });
        const list = Array.from(st.unknownNames.entries()).sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); });
        pre.textContent = list.slice(0, 400).map(function (e) { return e[0] + (e[1] > 1 ? '  (' + e[1] + ')' : ''); }).join('\n') + (list.length > 400 ? '\n… and ' + (list.length - 400) + ' more' : '');
        det.appendChild(pre);
        box.appendChild(det);
      }
    } else box.appendChild(el('p', { class: 'muted' }, 'Ancient DNA samples (AADR) are not downloaded yet, so no branch shows samples.'));
    box.appendChild(el('p', { class: 'muted mr-note' }, 'Click a branch, or type a name in the search box (for example ' + (m.kind === 'y' ? 'D1a2a, R-M269 or M174' : 'L3, H1 or D4') + ').'));
  }
  function countStars(m) { if (m._stars === undefined) { let n = 0; for (let v = 0; v < m.n; v++) n += m.star[v]; m._stars = n; } return m._stars; }

  function renderPanel() {
    const box = T.panel;
    if (!box) return;
    box.innerHTML = '';
    const m = M();
    if (!m) return;
    const v = selected();
    if (v < 0) { overview(box, m); return; }
    const token = ++T.panelToken;
    const head = el('div', { class: 'mr-head' },
      el('div', null, el('div', { class: 'mr-kind' }, m.name + ' branch'), el('h2', null, el('i', { class: 'tr-sw big', style: 'background:' + MSU.trees.color(m.kind, v) }), m.ids[v])),
      MSU.notebook ? MSU.notebook.noteButton({ type: 'branch', tree: m.kind, id: m.ids[v] }, 'tr-note-btn') : null, // v12
      MSU.glow ? el('button', { class: 'tbtn tr-glow' + (MSU.glow.has(MSU.glow.hapKey(m.kind, m.ids[v])) ? ' on' : ''), id: 'tr-glow', title: 'Glow this branch: follow it on every page (map, charts, trees) - again = stop',
        'aria-label': 'Glow this branch', onclick: function () { MSU.glow.toggle({ key: MSU.glow.hapKey(m.kind, m.ids[v]) }); } }, '✦') : null, // v18
      el('button', { class: 'tbtn mr-close', title: 'Back to the tree overview', 'aria-label': 'Close', onclick: function () { select(-1, { scroll: false }); } }, '✕'));
    box.appendChild(head);
    const tbl = el('div', { class: 'kv' });
    if (m.kind === 'y') {
      const al = MSU.trees.aliases('y', v);
      if (al.length) kv(tbl, 'ISOGG', al.join(', ') + ' (names used by the AADR samples)');
      const snps = m.value(v, 'snps'), nS = m.value(v, 'snp_count');
      kv(tbl, 'SNPs', nS ? (snps || '-') + (nS > 3 ? '  (' + fmt(nS) + ' in all)' : '') : 'none listed');
      const formed = yearsAgo(m.value(v, 'formed')), tm = yearsAgo(m.value(v, 'tmrca'));
      if (formed || tm) kv(tbl, 'Age (YFull)', [formed ? 'formed ' + formed : '', tm ? 'common ancestor ' + tm : ''].filter(Boolean).join('; '));
    } else {
      const mu = m.value(v, 'mutations');
      kv(tbl, 'Mutations', mu ? (mu.length > 160 ? mu.slice(0, 160) + ' …' : mu) : 'none listed');
    }
    kv(tbl, 'Parent', m.parent[v] >= 0 ? link(m.parent[v]) : 'none (the root)');
    const kids = MSU.trees.children(m, v, false);
    kv(tbl, 'Sub-branches', kids.length ? fmt(kids.length) + ' direct, ' + fmt(m.size[v] - 1) + ' in all' : 'none (a tip)');
    const depthCell = el('span', null, String(m.depth[v]));
    kv(tbl, 'Depth', depthCell);
    box.appendChild(tbl);

    // line to the root - asked from Prolog (descends_from/2); the JS walk if Prolog is not ready
    const line = el('div', { class: 'tr-line' });
    const lineHead = el('div', { class: 'k' }, 'Line to the root');
    box.appendChild(el('div', { class: 'tr-linebox' }, lineHead, line));
    const fillLine = function (ids, how) {
      line.innerHTML = '';
      ids.forEach(function (id, j) {
        const u = m.byId.get(id);
        if (j) line.appendChild(el('span', { class: 'muted' }, ' ‹ '));
        line.appendChild(u === undefined ? el('span', null, id) : link(u));
      });
      lineHead.textContent = 'Line to the root (' + how + ')';
    };
    fillLine(MSU.trees.walkUp(m, v).slice(1).map(function (u) { return m.ids[u]; }), 'working…');
    if (MSU.prolog && MSU.prolog.ready) {
      const goal = 'descends_from(' + MSU.trees.term(m.kind, v) + ', ' + m.kind + '(A))';
      MSU.prolog.query(goal, 400).then(function (ans) {
        if (token !== T.panelToken) return;
        fillLine(ans.map(function (a) { return MSU.trees.unquote(a.A); }), 'Prolog: descends_from/2');
        return MSU.prolog.query('depth(' + MSU.trees.term(m.kind, v) + ', D)', 1);
      }).then(function (ans) {
        if (token !== T.panelToken || !ans || !ans.length) return;
        depthCell.textContent = ans[0].D + ' (Prolog: depth/2)';
      }).catch(function (e) {
        if (token !== T.panelToken) return;
        fillLine(MSU.trees.walkUp(m, v).slice(1).map(function (u) { return m.ids[u]; }), 'Prolog said: ' + (e && e.message || e));
      });
    } else lineHead.textContent = 'Line to the root (Prolog not ready)';

    // samples
    const rec = samplesRec();
    const set = MSU.data.get('aadr');
    box.appendChild(el('h3', null, 'Samples'));
    if (!rec || !set) {
      box.appendChild(el('p', { class: 'muted' }, 'Ancient DNA samples (AADR) are not downloaded yet.'));
    } else {
      const total = MSU.trees.branchCount(rec, v), own = rec.direct[v];
      const c = function (n) { return set.columns.indexOf(n); };
      const iLat = c('lat'), iLon = c('lon'), iLo = c('bp_lo'), iHi = c('bp_hi'), iBp = c('bp'), iCountry = c('country'), iGroup = c('group'), iId = c('id');
      const list = [];
      const countries = new Map();
      let inScope = 0;
      const end = v + m.size[v];
      for (let i = 0; i < rec.node.length; i++) {
        const u = rec.node[i];
        if (u < v || u >= end) continue;
        const r = set.rows[i];
        list.push(i);
        const ct = r[iCountry] || '?';
        countries.set(ct, (countries.get(ct) || 0) + 1);
        const lo = r[iLo] !== null && r[iLo] !== undefined ? r[iLo] : r[iBp], hi = r[iHi] !== null && r[iHi] !== undefined ? r[iHi] : r[iBp];
        if (MSU.scope.hasDataset('aadr') && MSU.scope.inRegion(r[iLat], r[iLon]) && MSU.scope.inTime(lo, hi)) inScope++;
      }
      box.appendChild(el('p', { class: 'tr-count' }, total ? fmt(total) + ' sample' + (total > 1 ? 's' : '') + ' in this branch' +
        (own && own !== total ? ' (' + fmt(own) + ' at ' + m.ids[v] + ' itself)' : '') + ' · ' + fmt(inScope) + ' in the scope' : 'No sample is in this branch.'));
      if (total) {
        const mini = el('canvas', { class: 'tr-mini', title: 'Click: show on the Map', role: 'img', 'aria-label': 'Small map of the samples in this branch', onclick: function () { showOnMap(v); } });
        box.appendChild(mini);
        requestAnimationFrame(function () { drawMini(mini, set, list, MSU.trees.color(m.kind, v)); });
        const topC = Array.from(countries.entries()).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 6);
        box.appendChild(el('div', { class: 'tr-countries muted' }, topC.map(function (e) { return e[0] + ' ' + e[1]; }).join(' · ')));
        list.sort(function (a, b) { const x = set.rows[a][iBp], y = set.rows[b][iBp]; return (y === null ? -1 : y) - (x === null ? -1 : x); });
        const ul = el('div', { class: 'mr-near' }, el('div', { class: 'k' }, 'Oldest first' + (list.length > 12 ? ' (12 of ' + fmt(list.length) + ')' : '')));
        list.slice(0, 12).forEach(function (i) {
          const r = set.rows[i];
          ul.appendChild(el('button', { class: 'mr-link', onclick: function () { MSU.shell.open('map'); MSU.map.select('sample', i); } },
            r[iId] + ' · ' + (r[iGroup] || '-') + ' · ' + (MSU.map ? MSU.map.fmtYear(r[iBp]) : r[iBp] + ' BP')));
        });
        box.appendChild(ul);
      }
    }
    // v06: the journey of this line through time (knobs shared with the Map's Journey panel)
    if (MSU.journey && rec && set) box.appendChild(MSU.journey.section(m.kind, m.ids[v]));
    const o = opts();
    const sb = scopeBranch();
    const isScope = sb && sb.tree === m.kind && sb.id === m.ids[v];
    box.appendChild(el('div', { class: 'row tr-actions' },
      el('button', { class: 'btn primary', onclick: function () { showOnMap(v); } }, 'Show on the Map'),
      MSU.track ? MSU.track.button({ what: 'branch', tree: m.kind, id: m.ids[v] }, '⌖ Track', 'btn', 'tr-track') : null, // v15
      el('button', { class: 'btn', id: 'tr-use-scope', onclick: function () { useAsScope(isScope ? -1 : v); } }, isScope ? 'Clear the scope' : 'Use as scope'),
      o.view === 'radial' ? el('button', { class: 'btn', onclick: function () { setFocus(m.ids[v]); } }, 'Radial: only this branch') : null));
    box.appendChild(el('p', { class: 'muted mr-note' }, 'A haplogroup is one line of descent (father to son for Y-DNA, mother to child for mtDNA). Sharing one is not the same as sharing ancestry, and it says nothing about language.'));
  }
  function link(v) {
    const m = M();
    return el('button', { class: 'mr-link inline', onclick: function () { select(v, { from: 'tree' }); } }, m.ids[v]);
  }

  // a small Equal Earth map of the branch's samples
  function drawMini(c, set, list, color) {
    const w = c.clientWidth || 320, h = Math.round(w * 0.5);
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.height = h + 'px';
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const d3 = window.d3;
    const proj = d3.geoEqualEarth().fitExtent([[3, 3], [w - 3, h - 3]], { type: 'Sphere' });
    const path = d3.geoPath(proj, ctx);
    const C = MSU.map.colors();
    ctx.fillStyle = C.sea; ctx.beginPath(); path({ type: 'Sphere' }); ctx.fill();
    const land = window.MSU_WORLD_LAND_110M;
    if (land && window.topojson) { ctx.fillStyle = C.land; ctx.strokeStyle = C.border; ctx.lineWidth = 0.5; ctx.beginPath(); path(window.topojson.feature(land, land.objects.land)); ctx.fill(); ctx.stroke(); }
    const iLat = set.columns.indexOf('lat'), iLon = set.columns.indexOf('lon');
    ctx.fillStyle = color; ctx.strokeStyle = C.halo; ctx.lineWidth = 0.6;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    list.forEach(function (i) {
      const r = set.rows[i];
      if (r[iLat] === null || r[iLon] === null || r[iLat] === '' || r[iLon] === '') return;
      const p = proj([Number(r[iLon]), Number(r[iLat])]);
      if (!p) return;
      ctx.moveTo(p[0] + 2.6, p[1]); ctx.arc(p[0], p[1], 2.6, 0, TAU);
    });
    ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function showOnMap(v) {
    const m = M();
    if (!m || !MSU.map) return;
    MSU.map.highlight(T.kind, m.ids[v]);
    MSU.shell.open('map');
  }
  function useAsScope(v) {
    const m = M();
    MSU.scope.set({ branch: v >= 0 && m ? { tree: T.kind, id: m.ids[v] } : null });
  }

  // ---------------------------------------------------------------- toolbar: tree, view, search, map link, scope + lock
  function refreshToolbar() {
    const o = opts();
    MSU.$$('#tr-kind button').forEach(function (b) { const on = b.dataset.k === T.kind; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    MSU.$$('#tr-view button').forEach(function (b) { const on = b.dataset.view === o.view; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    const lk = MSU.$('#tr-link'); if (lk) lk.checked = o.link;
    const st = MSU.$('#tr-stars'); if (st) st.checked = o.stars;
    refreshScopeBox();
  }
  function refreshScopeBox() {
    const box = MSU.$('#tr-scope');
    if (!box) return;
    const o = opts();
    const b = scopeBranch();
    box.innerHTML = '';
    box.appendChild(el('span', { class: 'muted' }, 'Scope:'));
    if (b) {
      box.appendChild(el('button', { class: 'chip on small', title: 'Open the scope branch', onclick: function () { show(b.tree, b.id); } }, (b.tree === 'y' ? 'Y ' : 'mt ') + b.id));
      box.appendChild(el('button', { class: 'tbtn small', title: 'Clear the scope branch', 'aria-label': 'Clear the scope branch', onclick: function () { MSU.scope.set({ branch: null }); } }, '✕'));
    } else box.appendChild(el('span', null, 'no branch'));
    const sel = selected();
    box.appendChild(el('button', { class: 'btn small', id: 'tr-scope-btn', disabled: sel < 0 ? true : null, title: 'The selected branch becomes the scope: the Map (and later the other pages) show only it',
      onclick: function () { useAsScope(selected()); } }, 'Use selected'));
    box.appendChild(el('button', { class: 'btn small' + (o.lock ? ' on' : ''), id: 'tr-lock', 'aria-pressed': String(o.lock),
      title: o.lock ? 'Locked: the scope stays while you click around. Click to unlock (then every branch you click becomes the scope).' : 'Unlocked: every branch you click becomes the scope. Click to lock.',
      onclick: function () { setOpt('lock', !opts().lock); refreshScopeBox(); } }, o.lock ? '🔒 Locked' : '🔓 Follows clicks'));
  }

  function buildToolbar() {
    const bar = el('div', { class: 'tr-toolbar' });
    const kind = el('div', { class: 'seg small', id: 'tr-kind', role: 'radiogroup', 'aria-label': 'Which tree' });
    [['y', 'Y-DNA'], ['mt', 'mtDNA']].forEach(function (k) { kind.appendChild(el('button', { 'data-k': k[0], role: 'radio', onclick: function () { setKind(k[0]); } }, k[1])); });
    const view = el('div', { class: 'seg small', id: 'tr-view', role: 'radiogroup', 'aria-label': 'View' });
    [['outline', 'Collapsible'], ['radial', 'Radial']].forEach(function (k) { view.appendChild(el('button', { 'data-view': k[0], role: 'radio', onclick: function () { setView(k[0]); } }, k[1])); });
    const input = el('input', { id: 'tr-search', type: 'search', placeholder: 'Search: D1a2a, L3, M174 …', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Search a branch', 'aria-controls': 'tr-sugg' });
    const sugg = el('div', { class: 'menu tr-sugg', id: 'tr-sugg', role: 'listbox', hidden: true });
    let items = [], active = 0;
    const paint = function () {
      sugg.innerHTML = '';
      const m = M();
      if (!items.length || !m) { sugg.hidden = true; return; }
      items.forEach(function (it, j) {
        const label = it.kind === 'name' ? '' : it.kind === 'isogg' ? 'ISOGG ' + it.key : it.kind === 'snp' ? 'SNP ' + it.key.toUpperCase() : it.kind === 'isogg-closest' ? 'common branch of the ISOGG ' + it.key + '… names' : 'closest to ' + it.key;
        sugg.appendChild(el('button', { class: 'menu-item' + (j === active ? ' on' : ''), role: 'option', 'aria-selected': String(j === active), onmousedown: function (ev) { ev.preventDefault(); pick(j); } },
          el('i', { class: 'tr-sw', style: 'background:' + MSU.trees.color(T.kind, it.v) }), el('span', null, m.ids[it.v]), el('span', { class: 'muted' }, label)));
      });
      sugg.hidden = false;
    };
    const pick = function (j) {
      const it = items[j];
      if (!it) return;
      sugg.hidden = true;
      input.value = MSU.trees.model(T.kind).ids[it.v];
      select(it.v, { from: 'search' });
    };
    input.addEventListener('input', function () { items = MSU.trees.search(T.kind, input.value, 12); active = 0; paint(); });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown') { active = Math.min(items.length - 1, active + 1); paint(); ev.preventDefault(); }
      else if (ev.key === 'ArrowUp') { active = Math.max(0, active - 1); paint(); ev.preventDefault(); }
      else if (ev.key === 'Enter') {
        if (!items.length) items = MSU.trees.search(T.kind, input.value, 12);
        if (items.length) pick(active); else MSU.shell.status('"' + input.value + '" is not in the ' + MSU.trees.NAME[T.kind] + ' tree');
        ev.preventDefault();
      } else if (ev.key === 'Escape') { sugg.hidden = true; }
    });
    input.addEventListener('blur', function () { setTimeout(function () { sugg.hidden = true; }, 120); });
    const link = el('input', { type: 'checkbox', id: 'tr-link', onchange: function () {
      setOpt('link', link.checked);
      if (MSU.map) { const v = selected(), m = M(); MSU.map.highlight(link.checked && v >= 0 ? T.kind : null, link.checked && v >= 0 ? m.ids[v] : null); }
    } });
    const stars = el('input', { type: 'checkbox', id: 'tr-stars', onchange: function () { setOpt('stars', stars.checked); T.rowsStamp = ''; T.radial = null; renderOutline(); scheduleRadial(); } });
    bar.appendChild(kind);
    bar.appendChild(view);
    // v15: ⌖ next to the search box = track the selected branch (or the typed one) on the Map
    const trackBtn = el('button', { class: 'tbtn', id: 'tr-search-track', title: 'Track this branch on the Map (the selected one, or what you typed)', 'aria-label': 'Track this branch on the Map',
      onclick: function () {
        if (!MSU.track) return;
        const m = M();
        let v = selected();
        const typed = input.value.trim();
        if (typed && m && (v < 0 || m.ids[v] !== typed)) { const r = MSU.trees.resolve(T.kind, typed); if (r) v = r.v; }
        if (v < 0 || !m) { MSU.shell.status('Pick a branch first (search or click one), then ⌖ tracks it'); return; }
        MSU.track.branch(T.kind, m.ids[v]);
      } }, '⌖');
    bar.appendChild(el('div', { class: 'tr-searchbox' }, input, sugg));
    bar.appendChild(trackBtn);
    bar.appendChild(el('label', { class: 'check', title: 'Click a branch and its samples light up on the Map' }, link, 'Light up on the Map'));
    bar.appendChild(el('label', { class: 'check muted', title: 'YFull lists "the rest of" a branch as R-M269* - shown or not' }, stars, '* rows'));
    bar.appendChild(el('div', { class: 'grow' }));
    bar.appendChild(el('div', { class: 'tr-scope', id: 'tr-scope' }));
    return bar;
  }

  function setKind(kind) {
    if (kind !== 'y' && kind !== 'mt') return;
    T.kind = kind;
    setOpt('kind', kind);
    T.rowsStamp = ''; T.radial = null; T.focusId = '';
    T.zt = window.d3.zoomIdentity;
    if (T.zoom && T.canvas) window.d3.select(T.canvas).call(T.zoom.transform, window.d3.zoomIdentity);
    const s = MSU.$('#tr-search'); if (s) s.value = '';
    T.outline.scrollTop = 0;
    refreshAll();
    const v = selected();
    if (v >= 0) scrollToRow(v, true);
    if (opts().link && MSU.map) { const m = M(); MSU.map.highlight(v >= 0 ? kind : null, v >= 0 ? m.ids[v] : null); }
  }
  function setView(view) {
    setOpt('view', view);
    refreshAll();
  }

  // ---------------------------------------------------------------- whole page
  function refreshAll() {
    if (!T.built) return;
    refreshToolbar();
    const m = M();
    const o = opts();
    T.missing.hidden = !!m;
    T.outline.hidden = !m || o.view !== 'outline';
    T.radialWrap.hidden = !m || o.view !== 'radial';
    if (!m) {
      const ds = MSU.sources.get(MSU.trees.DATASET[T.kind]);
      T.missing.innerHTML = '';
      T.missing.appendChild(el('div', { class: 'empty-card' }, el('div', null,
        el('div', { class: 'when' }, ds.name + (ds.shipped ? ' is missing' : ' is not downloaded yet')),
        el('div', { class: 'what' }, ds.shipped ? 'Run build-EXE.bat or run.bat (they fetch the datasets).' : 'It is downloaded once on this PC (its licence does not allow shipping it).'),
        el('div', { class: 'row', style: 'margin-top:12px' },
          ds.shipped ? null : el('button', { class: 'btn primary', onclick: function () { MSU.downloads.show(ds.id); } }, 'Download…'),
          el('button', { class: 'btn', onclick: function () { setKind(T.kind === 'y' ? 'mt' : 'y'); } }, 'Show the ' + (T.kind === 'y' ? 'mtDNA' : 'Y-DNA') + ' tree')))));
      T.panel.innerHTML = '';
      T.foot.textContent = '';
      return;
    }
    if (o.view === 'outline') renderOutline(); else scheduleRadial();
    renderPanel();
    refreshFoot(m);
  }
  function refreshFoot(m) {
    const st = MSU.trees.stats(m.kind);
    const ds = MSU.data.entry(MSU.trees.DATASET[m.kind]);
    let t = (ds.name || m.name) + ' · ' + fmt(m.n) + ' branches';
    if (st) t += ' · ' + fmt(st.withValue - st.unknown) + ' of ' + fmt(st.withValue) + ' sample names found' + (st.unknown ? ' · ' + fmt(st.unknownNames.size) + ' names not in the tree (overview panel)' : '');
    else t += ' · no samples yet (AADR not downloaded)';
    T.foot.textContent = t;
  }

  function build(sec) {
    sec.classList.add('tree-page');
    T.sec = sec;
    const o = opts();
    T.kind = o.kind === 'y' || o.kind === 'mt' ? o.kind : 'y';
    const outline = el('div', { class: 'tr-outline', id: 'tr-outline', tabindex: '0', role: 'tree', 'aria-label': 'Haplogroup tree' });
    const sizer = el('div', { class: 'tr-sizer' });
    outline.appendChild(sizer);
    const canvas = el('canvas', { class: 'tr-canvas', 'aria-label': 'Radial tree', role: 'img' });
    const tip = el('div', { class: 'map-tip', role: 'tooltip', hidden: true });
    const radialWrap = el('div', { class: 'tr-radial', id: 'tr-radial', hidden: true }, canvas, tip,
      el('div', { class: 'map-ui tr-rbar' },
        el('button', { class: 'tbtn', title: 'Zoom in', 'aria-label': 'Zoom in', onclick: function () { window.d3.select(canvas).transition().duration(200).call(T.zoom.scaleBy, 1.6); } }, '+'),
        el('button', { class: 'tbtn', title: 'Zoom out', 'aria-label': 'Zoom out', onclick: function () { window.d3.select(canvas).transition().duration(200).call(T.zoom.scaleBy, 1 / 1.6); } }, '−'),
        el('button', { class: 'tbtn', title: 'The whole tree', 'aria-label': 'The whole tree', onclick: function () { setFocus(''); } }, '0')),
      el('div', { class: 'tr-rinfo muted', id: 'tr-radial-info' }, ''));
    const missing = el('div', { class: 'tr-missing', hidden: true });
    const left = el('div', { class: 'tr-left' }, outline, radialWrap, missing);
    const panel = el('div', { class: 'tr-panel', id: 'tr-panel', role: 'region', 'aria-label': 'Branch' });
    const foot = el('div', { class: 'tr-foot muted', id: 'tr-foot' });
    sec.appendChild(buildToolbar());
    sec.appendChild(el('div', { class: 'tr-main' }, left, panel));
    sec.appendChild(foot);
    Object.assign(T, { outline: outline, sizer: sizer, canvas: canvas, ctx: canvas.getContext('2d'), tip: tip, radialWrap: radialWrap, missing: missing, left: left, panel: panel, foot: foot });
    T.built = true;

    // outline events
    let scrollRaf = 0;
    outline.addEventListener('scroll', function () { if (!scrollRaf) scrollRaf = requestAnimationFrame(function () { scrollRaf = 0; renderOutline(); }); });
    outline.addEventListener('click', function (ev) {
      const row = ev.target.closest && ev.target.closest('.tr-row');
      if (!row) return;
      const v = Number(row.dataset.v);
      if (ev.target.closest('[data-tog]')) { toggle(v); return; }
      select(v, { from: 'tree', scroll: false });
    });
    outline.addEventListener('dblclick', function (ev) {
      const row = ev.target.closest && ev.target.closest('.tr-row');
      if (row && !ev.target.closest('[data-tog]')) toggle(Number(row.dataset.v));
    });
    outline.addEventListener('keydown', function (ev) {
      const m = M();
      if (!m) return;
      ensureRows(m);
      let v = selected();
      let i = v >= 0 ? T.rowPos[v] : -1;
      const f = expFlags(m);
      if (ev.key === 'ArrowDown') i = Math.min(T.rows.length - 1, i + 1);
      else if (ev.key === 'ArrowUp') i = Math.max(0, i - 1);
      else if (ev.key === 'Home') i = 0;
      else if (ev.key === 'End') i = T.rows.length - 1;
      else if (ev.key === 'ArrowRight' && v >= 0) { if (hasKids(m, v) && !f[v]) { toggle(v); ev.preventDefault(); return; } i = Math.min(T.rows.length - 1, i + 1); }
      else if (ev.key === 'ArrowLeft' && v >= 0) { if (hasKids(m, v) && f[v]) { toggle(v); ev.preventDefault(); return; } if (m.parent[v] >= 0) i = T.rowPos[m.parent[v]]; }
      else if ((ev.key === 'Enter' || ev.key === ' ') && v >= 0) { toggle(v); ev.preventDefault(); return; }
      else return;
      ev.preventDefault();
      if (i >= 0 && T.rows[i] !== v) select(T.rows[i], { from: 'tree', center: false });
    });

    // radial events
    const d3 = window.d3;
    T.zt = d3.zoomIdentity;
    T.zoom = d3.zoom().scaleExtent([0.5, 80]).clickDistance(4)
      .filter(function (ev) { return (!ev.ctrlKey || ev.type === 'wheel') && !ev.button && ev.type !== 'dblclick'; })
      .on('zoom', function (ev) { T.zt = ev.transform; hideTip(); scheduleRadial(); });
    d3.select(canvas).call(T.zoom);
    let hov = 0, hx = 0, hy = 0;
    canvas.addEventListener('mousemove', function (ev) {
      if (ev.buttons) { hideTip(); return; }
      const r = canvas.getBoundingClientRect();
      hx = ev.clientX - r.left; hy = ev.clientY - r.top;
      if (hov) return;
      hov = requestAnimationFrame(function () {
        hov = 0;
        const v = radialPick(hx, hy);
        if (v >= 0) { showTip(v, hx, hy); canvas.style.cursor = 'pointer'; } else { hideTip(); canvas.style.cursor = ''; }
      });
    });
    canvas.addEventListener('mouseleave', hideTip);
    canvas.addEventListener('click', function (ev) {
      const r = canvas.getBoundingClientRect();
      const v = radialPick(ev.clientX - r.left, ev.clientY - r.top);
      if (v >= 0) select(v, { from: 'radial', scroll: false });
    });
    // v18: right-click a branch of the radial tree = Glow it
    canvas.addEventListener('contextmenu', function (ev) {
      if (!MSU.glow) return;
      const r = canvas.getBoundingClientRect();
      const v = radialPick(ev.clientX - r.left, ev.clientY - r.top), m = M();
      if (v >= 0 && m) MSU.glow.menu(ev, [{ key: MSU.glow.hapKey(m.kind, m.ids[v]) }]);
    });
    canvas.addEventListener('dblclick', function (ev) {
      const r = canvas.getBoundingClientRect();
      const v = radialPick(ev.clientX - r.left, ev.clientY - r.top);
      const m = M();
      if (v >= 0 && m) setFocus(v === 0 ? '' : m.ids[v]);
    });

    if (window.ResizeObserver) new ResizeObserver(function () { if (isActive()) { T.radial = null; if (opts().view === 'outline') renderOutline(); else scheduleRadial(); } }).observe(left);
    MSU.on('page', function (id) { if (id === 'trees') requestAnimationFrame(refreshAll); else hideTip(); });
    MSU.on('data', function () { T.rowsStamp = ''; T.radial = null; if (isActive()) refreshAll(); });
    MSU.on('scope', function () { if (!T.built) return; refreshScopeBox(); if (isActive()) { renderOutline(); scheduleRadial(); renderPanel(); } });
    MSU.on('palette', function () { if (T.radial) T.radial.paths = null; if (isActive()) { renderOutline(); scheduleRadial(); renderPanel(); } });
    MSU.on('theme', function () { if (T.radial) T.radial.paths = null; if (isActive()) { renderOutline(); scheduleRadial(); renderPanel(); } });
    MSU.on('setting', function (e) { if (e.key === 'hueVariations' && T.radial) T.radial.paths = null; });
    MSU.on('mydna', function () { if (isActive()) { renderOutline(); scheduleRadial(); } }); // v11: the 'You' badge / pin
    MSU.on('glow', function () { if (T.built && isActive()) { renderOutline(); scheduleRadial(); renderPanel(); } }); // v18: Glow this
    refreshToolbar();
  }

  // Another page opens a branch here (the map's record panel, the scope chip ...). id = name or node number.
  function show(kind, id, how) {
    if (!T.built) return false;
    if (kind !== T.kind) setKind(kind);
    MSU.shell.open('trees');
    const m = M();
    if (!m) return false;
    const v = typeof id === 'number' ? id : m.byId.get(id);
    if (v === undefined || v < 0 || v >= m.n) return false;
    select(v, Object.assign({ from: 'map' }, how || {}));
    return true;
  }

  // v12: a saved view put the 'trees' settings back -> show that tree, view and selected branch
  function reload() {
    if (!T.built) return;
    const o = opts();
    const kind = o.kind === 'y' || o.kind === 'mt' ? o.kind : T.kind;
    setKind(kind);
    const v = selected();
    const m = M();
    if (m && v >= 0) { openLine(m, v); T.rowsStamp = ''; refreshAll(); }
  }

  MSU.treeview = {
    build: build,
    show: show,
    reload: reload,
    state: function () {
      const m = M();
      return {
        built: T.built, kind: T.kind, view: opts().view, ready: !!m, nodes: m ? m.n : 0, rows: T.rows ? T.rows.length : 0,
        selected: selected(), selectedId: m && selected() >= 0 ? m.ids[selected()] : '',
        renderedRows: T.pool.filter(function (d) { return !d.hidden; }).length,
        radial: T.radialDrawn ? Object.assign({}, T.radialDrawn) : null, radialMs: T.lastRadialMs,
        panelText: T.panel ? T.panel.textContent : '', lock: opts().lock, link: opts().link,
      };
    },
    // hooks for the self test (selftest.js)
    test: {
      setKind: setKind, setView: setView, select: function (v) { select(v, { from: 'test' }); }, toggle: toggle,
      openAll: function () { const m = M(); if (m) openAll(m); },
      closeAll: function () { T.exp[T.kind] = null; T.rowsStamp = ''; },
      // v05: open the line down to a branch so its own row is on screen (the branch itself stays as it was)
      showRow: function (v) { const m = M(); if (!m) return; openLine(m, v); computeRows(m); renderOutline(); },
      isOpen: function (v) { const m = M(); return !!(m && hasKids(m, v) && expFlags(m)[v]); },
      renderOutline: renderOutline,
      drawRadial: function () { if (T.raf) { cancelAnimationFrame(T.raf); T.raf = 0; } drawRadial(); return T.lastRadialMs; },
      resetRadial: function () { T.radial = null; },
      setFocus: setFocus,
      rowOf: function (v) { const m = M(); if (!m) return -1; ensureRows(m); return T.rowPos[v]; },
      rowText: function () { return T.pool.filter(function (d) { return !d.hidden; }).map(function (d) { return d.textContent; }).join('\n'); },
      search: function (text) { return MSU.trees.search(T.kind, text, 12); },
      panelText: function () { return T.panel ? T.panel.textContent : ''; },
    },
  };
})();
