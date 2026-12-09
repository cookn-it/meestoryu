// MeeStory U - report.js (v12): a report = a chosen set of charts (saved views) + notes + the sources -> one HTML file
// (Save HTML) or the printer (Print / PDF). Every chart carries its source line and, for word matches, its chance check.
// The bibliography (the datasets used + the sources of your claims) also goes out as CSV or BibTeX.
//
//   const r = await MSU.report.build({ title, intro, views: [id], notes: [id], activity, redraw, allSources })
//   -> { html, charts: [{ id, name, ok, from }], notes: n, sources: [entry], missing: [text] }
//   MSU.report.save(o) / print(o) / bibliography(o, 'csv' | 'bibtex') / saveBibliography(o, format)
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };

  // BibTeX fields for the datasets (the citations on the Sources page, split into fields)
  const BIB = {
    glottolog: { type: 'misc', key: 'glottolog', author: 'Hammarström, Harald and Forkel, Robert and Haspelmath, Martin and Bank, Sebastian', title: 'Glottolog', publisher: 'Max Planck Institute for Evolutionary Anthropology', address: 'Leipzig', url: 'https://glottolog.org' },
    northeuralex: { type: 'article', key: 'dellert2020northeuralex', author: 'Dellert, Johannes and Daneyko, Thora and Münch, Alla and others', title: 'NorthEuraLex: a wide-coverage lexical database of Northern Eurasia', journal: 'Language Resources and Evaluation', year: '2020', doi: '10.1007/s10579-019-09480-6', url: 'https://doi.org/10.1007/s10579-019-09480-6' },
    wold: { type: 'book', key: 'haspelmath2009wold', editor: 'Haspelmath, Martin and Tadmor, Uri', title: 'World Loanword Database', publisher: 'Max Planck Institute for Evolutionary Anthropology', address: 'Leipzig', year: '2009', url: 'https://wold.clld.org' },
    asjp: { type: 'misc', key: 'wichmann_asjp', editor: 'Wichmann, Søren and Holman, Eric W. and Brown, Cecil H. and Dryer, Matthew S. and Ran, Qibin', title: 'The ASJP Database', url: 'https://asjp.clld.org' },
    mt_tree: { type: 'article', key: 'vanoven2009phylotree', author: 'van Oven, Mannis and Kayser, Manfred', title: 'Updated comprehensive phylogenetic tree of global human mitochondrial DNA variation', journal: 'Human Mutation', volume: '30', number: '2', pages: 'E386--E394', year: '2009', url: 'https://www.phylotree.org', note: 'PhyloTree Build 17 (18 Feb 2016)' },
    world: { type: 'misc', key: 'naturalearth', author: '{Natural Earth}', title: 'Natural Earth 1:110m Cultural Vectors (countries)', url: 'https://www.naturalearthdata.com', note: 'Public domain. TopoJSON: world-atlas by Mike Bostock' },
    y_tree: { type: 'misc', key: 'yfull_ytree', author: '{YFull}', title: 'YFull YTree', url: 'https://www.yfull.com/tree/', note: 'Age estimates: Adamov D, et al. 2015, Russian Journal of Genetic Genealogy 7(1):68-89' },
    aadr: { type: 'article', key: 'mallick2024aadr', author: 'Mallick, Swapan and Micco, Adam and Mah, Matthew and others', title: 'The Allen Ancient DNA Resource (AADR) a curated compendium of ancient human genomes', journal: 'Scientific Data', volume: '11', pages: '182', year: '2024', doi: '10.1038/s41597-024-03031-7', url: 'https://doi.org/10.1038/s41597-024-03031-7' },
    y_snps: { type: 'article', key: 'ralf2018yleaf', author: 'Ralf, Arwin and Montiel González, Diego and Zhong, Kaiyin and Kayser, Manfred', title: 'Yleaf: Software for Human Y-Chromosomal Haplogroup Inference from Next-Generation Sequencing Data', journal: 'Molecular Biology and Evolution', volume: '35', number: '5', pages: '1291--1294', year: '2018', doi: '10.1093/molbev/msy032', url: 'https://doi.org/10.1093/molbev/msy032' },
    // v14: MeeStory U's own events list (each event names its own source - cite those for the facts)
    events: { type: 'misc', key: 'meestoryu_events', author: '{Cook\'N-IT}', title: 'MeeStory U events list ("What happened")', year: '2026', note: 'Each event cites its own source' },
  };
  const ORDER = ['aadr', 'y_tree', 'mt_tree', 'words', 'glottolog', 'world', 'events', 'y_snps'];

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }
  function nf(n) { return Math.round(n).toLocaleString('en-US'); }
  function langName(id) { const l = MSU.sources.language(id); return l ? l.name : id; }
  function today() { return MSU.stamp().slice(0, 10); }

  // ---------------------------------------------------------------- the sources a report uses
  // -> [{ kind: 'dataset' | 'part' | 'claim' | 'file', key, title, citation, licence, url, year, usedFor, bib }]
  async function collectSources(views, notes, all) {
    const ids = [];
    let claimsAll = false;
    const files = [];
    views.forEach(function (v) {
      MSU.views.sourcesOf(v).forEach(function (id) {
        if (id === 'claims') claimsAll = true;
        else if (id === 'file') files.push({ name: v.name, source: v.chart && v.chart.tableSource || '' });
        else if (ids.indexOf(id) < 0) ids.push(id);
      });
    });
    const claimIds = [];
    notes.forEach(function (n) {
      (n.links || []).forEach(function (l) {
        if (l.type === 'claim' && claimIds.indexOf(l.id) < 0) claimIds.push(l.id);
        if (l.type === 'word' && ids.indexOf('words') < 0) ids.push('words');
        if (l.type === 'sample' && ids.indexOf('aadr') < 0) ids.push('aadr');
        if (l.type === 'branch') { const t = l.tree === 'y' ? 'y_tree' : 'mt_tree'; if (ids.indexOf(t) < 0) ids.push(t); }
        if (l.type === 'track') { // v15
          const ts = l.what === 'sample' ? ['aadr', 'y_tree', 'mt_tree'] : ['aadr', l.tree === 'y' ? 'y_tree' : 'mt_tree'];
          ts.forEach(function (t) { if (ids.indexOf(t) < 0) ids.push(t); });
        }
      });
    });
    if (all) MSU.sources.DATASETS.forEach(function (d) { if (ids.indexOf(d.id) < 0) ids.push(d.id); });
    const out = [];
    ORDER.concat(ids.filter(function (id) { return ORDER.indexOf(id) < 0; })).filter(function (id) { return ids.indexOf(id) >= 0; }).forEach(function (id) {
      const d = MSU.sources.get(id);
      if (!d) return;
      const e = MSU.data && MSU.data.entry ? MSU.data.entry(id) || d : d;
      const year = String(e.date || '').slice(0, 4);
      if (id === 'words' && d.parts) {
        d.parts.forEach(function (p) {
          out.push({ kind: 'part', key: p.id, title: p.name + ' (word list: ' + p.langs.map(langName).join(', ') + ')', citation: p.citation, licence: d.licence, url: 'https://github.com/' + p.repo, year: (BIB[p.id] || {}).year || '',
            usedFor: 'word lists', bib: BIB[p.id] });
        });
        // v16: the language packs on this PC name their own word lists (NorthEuraLex, WOLD, ASJP ...)
        if (MSU.langs) MSU.langs.packs().forEach(function (pk) {
          (pk.sources || []).forEach(function (src) {
            const have = out.find(function (x) { return x.kind === 'part' && x.key === src.id; });
            if (have) { have.title = have.title.replace(/\)$/, ', ' + pk.language.name + ')'); return; }
            out.push({ kind: 'part', key: src.id, title: src.name + ' (word list: ' + pk.language.name + ')', citation: src.citation, licence: src.licence, url: src.url, year: (BIB[src.id] || {}).year || '',
              usedFor: 'word lists (language pack)', bib: BIB[src.id] });
          });
        });
        return;
      }
      out.push({ kind: 'dataset', key: id, title: d.name + (e.version ? ' (' + e.version + ')' : ''), citation: d.citation, licence: d.licence, url: d.homepage || d.url || '', year: (BIB[id] && BIB[id].year) || year,
        usedFor: d.what, bib: BIB[id], version: e.version || '', date: e.date || '' });
    });
    files.forEach(function (f, i) {
      out.push({ kind: 'file', key: 'csvfile' + (i + 1), title: 'CSV loaded for "' + f.name + '"', citation: f.source || '(the file has no "# source:" line)', licence: '', url: '', year: '', usedFor: 'ancestry / PCA chart' });
    });
    // the sources of your claims: every claim when a chart counts claims, else the ones linked from the chosen notes
    let claims = [];
    if (claimsAll || claimIds.length) {
      const list = await MSU.words.claims.list();
      claims = claimsAll ? list : list.filter(function (c) { return claimIds.indexOf(c.id) >= 0; });
    }
    const seen = {};
    claims.forEach(function (c) {
      const s = c.source || {};
      if (!s.book && !s.link) { seen['(none)'] = (seen['(none)'] || 0) + 1; return; }
      const bk = [s.book, s.link].join('|');
      if (seen[bk]) { seen[bk].n++; if (s.page && seen[bk].pages.indexOf(s.page) < 0) seen[bk].pages.push(s.page); return; }
      const entry = { kind: 'claim', key: 'claimsrc' + (Object.keys(seen).length + 1), title: s.book || s.link, citation: [s.book, s.link].filter(Boolean).join('. '), licence: '', url: s.link || '', year: '', usedFor: '', n: 1, pages: s.page ? [s.page] : [] };
      seen[bk] = entry;
      out.push(entry);
    });
    out.forEach(function (e) { if (e.kind === 'claim') e.usedFor = e.n + ' word claim' + (e.n === 1 ? '' : 's') + (e.pages.length ? ' (p. ' + e.pages.join(', ') + ')' : ''); });
    if (seen['(none)']) out.push({ kind: 'claim', key: 'claimsrc-none', title: 'Claims with no source', citation: seen['(none)'] + ' claim' + (seen['(none)'] === 1 ? ' has' : 's have') + ' no book or link yet', licence: '', url: '', year: '', usedFor: '' });
    return out;
  }

  // ---------------------------------------------------------------- the report HTML
  const CSS = [
    '@page { margin: 14mm; }',
    'body { font: 11pt/1.5 "Noto Sans", "Segoe UI", system-ui, sans-serif; color: #1f2229; background: #fff; margin: 0; }',
    'main { max-width: 900px; margin: 0 auto; padding: 28px 28px 40px; }',
    'h1 { font: 700 24pt/1.2 Cinzel, Georgia, serif; margin: 0 0 4px; }',
    'h2 { font-size: 15pt; margin: 30px 0 10px; border-bottom: 1px solid #dcd7cc; padding-bottom: 4px; }',
    'h3 { font-size: 12.5pt; margin: 22px 0 6px; }',
    '.meta, .small { color: #6a6f78; font-size: 9.5pt; }',
    '.intro { margin: 14px 0; white-space: pre-wrap; }',
    'figure { margin: 10px 0 22px; page-break-inside: avoid; break-inside: avoid; }',
    'figure svg { max-width: 100%; height: auto; border: 1px solid #e3ded3; border-radius: 6px; }',
    'figcaption { font-size: 9.5pt; color: #3d424b; margin-top: 6px; }',
    'figcaption div { margin-top: 2px; }',
    '.chance { color: #6b4a00; }',
    '.note { page-break-inside: avoid; break-inside: avoid; border-left: 3px solid #d4a017; padding: 2px 0 2px 12px; margin: 14px 0; }',
    '.note .text { white-space: pre-wrap; }',
    '.links { margin: 6px 0 0; padding-left: 18px; font-size: 10pt; }',
    '.links .gone { color: #a33; }',
    'ol.bib li { margin: 6px 0; font-size: 10pt; }',
    '.honest { margin-top: 30px; padding: 10px 12px; background: #f6f3ec; border-radius: 6px; font-size: 9.5pt; color: #3d424b; }',
    'footer { margin-top: 24px; font-size: 9pt; color: #6a6f78; }',
    '@media print { main { padding: 0; } a { color: inherit; text-decoration: none; } }',
  ].join('\n');

  function stripXml(svg) { return String(svg || '').replace(/^<\?xml[^>]*>\s*/, ''); }
  function noteHtml(n, resolved) {
    const p = ['<section class="note" data-note="' + esc(n.id) + '">', '<h3>' + esc(n.title) + '</h3>',
      '<div class="small">Written ' + esc(String(n.created || '').slice(0, 10)) + (String(n.updated || '').slice(0, 10) !== String(n.created || '').slice(0, 10) ? ', changed ' + esc(String(n.updated || '').slice(0, 10)) : '') + '</div>'];
    if (n.text && n.text.trim()) p.push('<div class="text">' + esc(n.text.trim()) + '</div>');
    if ((n.links || []).length) {
      p.push('<ul class="links">');
      (n.links || []).forEach(function (l, i) {
        const r = resolved[i] || { ok: false, label: l.label, detail: '' };
        p.push('<li' + (r.ok ? '' : ' class="gone"') + '><b>' + esc(MSU.notebook.TYPES[l.type].name) + ':</b> ' + esc(r.label || l.label) + (r.detail ? ' <span class="small">- ' + esc(r.detail) + '</span>' : '') + '</li>');
      });
      p.push('</ul>');
    }
    p.push('</section>');
    return p.join('');
  }

  async function build(o) {
    o = Object.assign({ title: '', intro: '', views: [], notes: [], activity: false, redraw: true, allSources: false }, o || {});
    const t0 = performance.now();
    const missing = [];
    const views = [];
    for (const id of o.views || []) { const v = await MSU.views.get(id); if (v) views.push(v); else missing.push('saved view ' + id + ' (deleted)'); }
    const notes = [];
    for (const id of o.notes || []) { const n = await MSU.notebook.notes.get(id); if (n) notes.push(n); else missing.push('note ' + id + ' (deleted)'); }
    const title = String(o.title || '').trim() || 'MeeStory U research report';
    const H = [];
    H.push('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">');
    H.push('<title>' + esc(title) + '</title><meta name="generator" content="' + esc(MSU.fullName) + '"><style>' + CSS + '</style></head><body><main>');
    H.push('<h1>' + esc(title) + '</h1>');
    H.push('<div class="meta">' + esc(today()) + ' · made with ' + esc(MSU.fullName) + ' (' + esc(MSU.version.VERSION) + ') · ' + views.filter(function (v) { return v.chart; }).length + ' charts, ' + notes.length + ' notes</div>');
    if (String(o.intro || '').trim()) H.push('<div class="intro">' + esc(String(o.intro).trim()) + '</div>');

    // charts (and other saved views: their page as text)
    const charts = [];
    if (views.length) H.push('<h2>Charts</h2>');
    for (const v of views) {
      const fig = ['<figure data-view="' + esc(v.id) + '">', '<h3>' + esc(v.name) + '</h3>'];
      let svg = '', from = 'saved';
      if (v.chart) {
        if (o.redraw) {
          try {
            const r = await MSU.views.drawChart(v, true);
            if (r.svg && !r.error) { svg = r.svg; from = 'redrawn'; if (r.tableSource && v.chart) v.chart.tableSource = r.tableSource; }
          } catch (e) { console.warn('[MSU] report: redraw', e); }
        }
        if (!svg && v.chart.svg) { svg = v.chart.svg; from = 'saved'; }
        if (!svg) { from = 'none'; missing.push('chart "' + v.name + '" could not be drawn'); }
        fig.push(svg ? stripXml(svg) : '<p class="small">(This chart could not be drawn - its data is not on this PC.)</p>');
      } else {
        from = 'page';
        fig.push('<p class="small">Saved view of the ' + esc(MSU.views.PAGE_NAMES[v.page] || v.page) + ' page (no chart picture): ' + esc(MSU.views.describe(v)) + '</p>');
      }
      const lines = ['<div class="src">' + esc(MSU.views.sourceLine(v)) + '</div>', '<div>Scope: ' + esc(MSU.views.scopeText(v.scope)) + '</div>'];
      (await MSU.views.chanceLines(v)).forEach(function (c) { lines.push('<div class="chance">' + esc(c) + '</div>'); });
      if (from === 'saved' && v.chart) lines.push('<div class="small">Picture as saved on ' + esc(String(v.updated || v.created || '').slice(0, 10)) + '.</div>');
      fig.push('<figcaption>' + lines.join('') + '</figcaption></figure>');
      H.push(fig.join(''));
      charts.push({ id: v.id, name: v.name, ok: !!svg || !v.chart, from: from });
    }

    if (o.activity) {
      H.push('<h2>Research activity</h2>');
      const cal = MSU.notebook.calendar(await MSU.notebook.days());
      const claims = await MSU.words.claims.list();
      H.push('<figure class="activity">' + MSU.notebook.calendarSvg(cal, true) + '</figure>');
      H.push('<figure class="activity">' + MSU.notebook.claimsSvg(MSU.notebook.claimsOverTime(claims), true) + '</figure>');
    }

    if (notes.length) {
      H.push('<h2>Notes</h2>');
      for (const n of notes) {
        const res = [];
        for (const l of n.links || []) res.push(await MSU.notebook.resolve(l));
        H.push(noteHtml(n, res));
      }
    }

    const sources = await collectSources(views, notes, o.allSources);
    H.push('<h2>Sources</h2>');
    if (!sources.length) H.push('<p class="small">No datasets used.</p>');
    else {
      H.push('<ol class="bib">');
      sources.forEach(function (s) {
        H.push('<li data-src="' + esc(s.key) + '"><b>' + esc(s.title) + '.</b> ' + esc(s.citation) + (s.licence ? ' <span class="small">Licence: ' + esc(s.licence) + '.</span>' : '') +
          (s.usedFor ? ' <span class="small">Used for: ' + esc(s.usedFor) + '</span>' : '') + '</li>');
      });
      H.push('</ol>');
    }
    H.push('<div class="honest">Honest research: genes, languages and identity are separate layers. A shared haplogroup or a word that looks alike is never proof of a link. ' +
      'Every word match carries the chance check: how often two unrelated word lists of the same size and sound make-up match as well (1,000 shuffles, seed 1). Claims keep their own label (inherited / borrowed / chance / unknown), confidence and source.</div>');
    H.push('<footer>' + esc(MSU.fullName) + ' by Cook’N-IT · ' + esc(MSU.stamp()) + '</footer>');
    H.push('</main></body></html>');
    return { html: H.join('\n'), title: title, charts: charts, notes: notes.length, sources: sources, missing: missing, ms: performance.now() - t0 };
  }

  function fileName(title, ext) {
    const base = String(title || 'report').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'report';
    return 'meestoryu-' + base + '-' + today() + '.' + ext;
  }
  async function save(o) {
    const r = await build(o);
    const where = await MSU.host.saveFile(fileName(r.title, 'html'), r.html, 'text/html');
    r.where = where;
    return r;
  }
  // print in a hidden frame (Windows: choose "Microsoft Print to PDF" for a PDF)
  async function print(o, built) {
    const r = built || await build(o);
    const old = MSU.$('#rp-print'); if (old) old.remove();
    const fr = el('iframe', { id: 'rp-print', title: 'print', style: 'position:fixed;right:0;bottom:0;width:0;height:0;border:0' });
    document.body.appendChild(fr);
    const doc = fr.contentWindow.document;
    doc.open(); doc.write(r.html); doc.close();
    await MSU.sleep(300);
    try { fr.contentWindow.focus(); fr.contentWindow.print(); }
    catch (e) { MSU.shell.status('Print failed: ' + (e && e.message || e)); }
    return r;
  }

  // ---------------------------------------------------------------- bibliography: CSV + BibTeX
  function csvCell(v) { const s = String(v === undefined || v === null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function bibEsc(s) { return String(s || '').replace(/([&%$#_])/g, '\\$1'); }
  function toCSV(list) {
    const head = ['kind', 'key', 'title', 'authors', 'year', 'published in', 'url', 'licence', 'used for', 'full citation'];
    const rows = [head.join(',')];
    list.forEach(function (s) {
      const b = s.bib || {};
      rows.push([s.kind, (b.key || s.key), s.title, b.author || b.editor || '', s.year || b.year || '', b.journal || b.publisher || '', s.url || b.url || '', s.licence, s.usedFor, s.citation].map(csvCell).join(','));
    });
    return '\uFEFF' + rows.join('\r\n') + '\r\n';
  }
  function toBibTeX(list) {
    const out = ['% Bibliography made by ' + MSU.fullName + ' on ' + today()];
    const used = {};
    list.forEach(function (s) {
      const b = s.bib || {};
      let key = (b.key || s.key || 'src').replace(/[^A-Za-z0-9_:-]/g, '');
      while (used[key]) key += 'x';
      used[key] = 1;
      const type = b.type || (s.kind === 'claim' ? 'book' : 'misc');
      const f = [];
      const add = function (k, v) { if (v) f.push('  ' + k + ' = {' + (k === 'url' || k === 'doi' ? String(v) : bibEsc(v)) + '}'); };
      if (b.author) add('author', b.author);
      if (b.editor) add('editor', b.editor);
      add('title', b.title || s.title);
      add('journal', b.journal); add('volume', b.volume); add('number', b.number); add('pages', b.pages);
      add('publisher', b.publisher); add('address', b.address);
      add('year', b.year || s.year);
      add('doi', b.doi);
      add('url', b.url || s.url);
      const note = [b.note, s.version ? 'Version ' + s.version : '', s.licence ? 'Licence: ' + s.licence : '', s.usedFor ? 'Used for: ' + s.usedFor : '', s.kind === 'claim' && s.pages && s.pages.length ? 'Pages: ' + s.pages.join(', ') : ''].filter(Boolean).join('. ');
      add('note', note);
      if (!b.title && !b.author && s.citation && s.kind !== 'claim') add('howpublished', s.citation);
      out.push('@' + type + '{' + key + ',\n' + f.join(',\n') + '\n}');
    });
    return out.join('\n\n') + '\n';
  }
  async function bibliography(o, format) {
    o = o || {};
    const views = [], notes = [];
    for (const id of o.views || []) { const v = await MSU.views.get(id); if (v) views.push(v); }
    for (const id of o.notes || []) { const n = await MSU.notebook.notes.get(id); if (n) notes.push(n); }
    const list = await collectSources(views, notes, o.allSources || (!views.length && !notes.length));
    return { list: list, text: format === 'bibtex' ? toBibTeX(list) : toCSV(list) };
  }
  async function saveBibliography(o, format) {
    const b = await bibliography(o, format);
    const where = await MSU.host.saveFile(fileName((o && o.title) || 'bibliography', format === 'bibtex' ? 'bib' : 'csv'), b.text, format === 'bibtex' ? 'application/x-bibtex' : 'text/csv');
    b.where = where;
    return b;
  }

  MSU.report = {
    BIB: BIB,
    build: build, save: save, print: print, fileName: fileName,
    collectSources: collectSources, bibliography: bibliography, saveBibliography: saveBibliography, toCSV: toCSV, toBibTeX: toBibTeX,
  };
})();
