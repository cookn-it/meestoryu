// MeeStory U - help.js (v13): the Help & About page - Help | Keys | About + credits, a Find box, and the tour button.
(function () {
  'use strict';
  const MSU = window.MSU;
  const el = function () { return MSU.el.apply(null, arguments); };
  const H = { built: false, sec: null, body: null, find: null, tabs: null };

  // ---------------------------------------------------------------- the help text (plain words)
  const PAGES_HELP = [
    { id: 'map', how: ['Wheel or + / - to zoom, drag to move, 0 = the whole world.', 'Hover a dot = its name; click = its record (place, date, haplogroups, publication). Shift+click a region = the scope is that region.',
      'Layers: samples, languages, migration flows, sample density (hexagons). The time slider at the bottom shows one time window; ▶ plays through time, ◀ Reverse plays back from today.',
      'Play speed 0.09× - 4× (0.09× = about 4½ minutes for the whole 50,000 years - slow enough to read). ⏮ ⏭ or the , and . keys step one time step (Shift = 5).',
      'What happened (bottom-right): the main events of the time window, each with its source and how sure it is - context, not proof. Click one for more; ＋ adds your own event.',
      '⌖ Track one line (Layers → Track…, or ⌖ on a sample, a branch, a chart record or My DNA): a haplogroup\'s trail through time, or one person\'s Y and mtDNA lines back to the roots. The Tracking bar at the top has Play, ◀ Back in time, ⏮ ⏭, the line card and ✕ Stop tracking.',
      'Nigeria\'s languages (v19, Layers → Show): the map zooms to Nigeria with the Languages layer on. The list shows every Nigerian language MeeStory U knows - built in (Yoruba, Igbo, Hausa), packs on this PC, and the packs still to get (Kanuri, Efik, Tiv, Izon, Fulfulde, Edo) - with a button to Get languages and one to Genes vs languages for West Africa.',
      'Central African forest peoples (v21, Layers → Show): the map zooms to the Congo basin forest with the languages of the Baka, Efe, Mbuti (Bila) and Bagyeli (Gyele), and Lese to compare. Under the list: which present-day reference samples of these peoples (Mbuti, Biaka …) the ancient DNA list really has.',
      'Native North America, Mesoamerica, South America (v22, Layers → Show): the map zooms to the region with its Native American languages - built in (Classical Nahuatl), packs on this PC and packs still to get. Under the list: how many ancient and present-day samples the ancient DNA list on this PC has in that box and their main Y-DNA and mtDNA haplogroups (by first letter), counted when you press Show. Genes and languages stay separate layers.'] },
    { id: 'trees', how: ['Y-DNA and mtDNA trees: type a name (R-M269, L3, D1a2a …) in the search box.', 'Click a branch: its samples light up on the map, its line opens, and the branch panel shows its journey through time.',
      'Arrow keys move in the tree; → opens a branch, ← closes it. Radial view = the whole tree at once.'] },
    { id: 'words', how: ['The word table: one row per meaning (concept), one column per language. Japanese shows kanji + romaji + kana; Hebrew reads right to left.',
      'Claims: your own word links, each with a source, a label (inherited / borrowed / chance / unknown) and a confidence.',
      'Check: how many look-alikes chance alone would give (1,000 shuffles). Scan finds every similar-sounding pair.',
      '＋ Get languages (v16): download more languages as packs. A language with only ASJP\'s 40 words says "short list" - with so few words the chance check is weak.',
      'Latin → Romance (v17): get Latin, Spanish, Portuguese, French, Italian and Romanian (Get languages → "Download all of Latin → Romance"). Check → Run the method checks: Latin against each Romance language - a known family, so they land far above chance. Romanian also has WOLD\'s loanwords, each with the language it was borrowed from.',
      'Tagalog is built in (v21) - the 6th built-in language, with its ABVD list (about 250 words; ABVD writes the glottal stop as q) and ASJP\'s list. Pair it with Malagasy, Hawaiian or Indonesian (packs) to see a known family: Austronesian.',
      'Asia (v18): Mandarin Chinese (characters + pinyin with tone marks), Korean (Hangul + Revised Romanization), Ainu, five Ryukyuan languages (Okinawan, Amami, Miyako, Yaeyama, Yonaguni) and five more Austronesian languages (Indonesian, Malagasy, Hawaiian, Māori, Amis; Tagalog is built in). The Chinese and Korean letters come with their own font inside the pack. Check → Run the method checks: Japanese against each Ryukyuan language (sisters - far above chance).',
      'Japanese ⇄ Korean and Japanese ⇄ Ainu are popular "related?" questions. The chance check is the honest answer: pick the pair → Check. If it lands at chance, the word lists alone do not show a link (they do not rule one out either).',
      'The language lists fold by family (v18): click ▸ / ▾ next to a family (the Pair lists, the scope, Get languages); the Pair list has a Find box when it is long.',
      'Nigeria (v19): Kanuri (WOLD - about 1,600 words, each marked when it was borrowed and from which language: many from Arabic and Hausa), and Efik, Tiv, Izon (Ijaw), Nigerian Fulfulde and Edo (Bini) from ASJP (short lists of 40-100 words). Get languages → "Download all of Nigeria". With a short list Check says "Can\'t tell" unless the matches are far above chance - that is the honest answer for so few words, not "unrelated".',
      'Central African forest peoples (v21): Baka, Efe, Bila (Mbuti) and Gyele (Bagyeli), + Lese to compare. Often called "Pygmies" - an outsiders\' word many of them dislike, so MeeStory U uses each people\'s own name. Each people speaks a language of its farming neighbours\' family (Baka: Ubangian; Efe: Central Sudanic, like the Lese; the Mbuti groups here: Bila, Bantu; Bagyeli: Gyele, Bantu). The idea that some of them kept older "forest words" of their own (Baka and Aka share a few) cannot be tested with ASJP\'s 40 words: Check says "Can\'t tell", and that is the honest answer. BaAka (Aka) is not here - there is no CC BY word list for it in Lexibank (Grollemund et al.\'s Bantu list has one, but it is CC BY-NC).',
      'Native American languages (v22) - the Indigenous languages of the Americas, each by its own language name, in three regions with sub-groups: Native North America (Southeast + Woodlands: Cherokee, Seneca, Choctaw, Ojibwe; Plains: Lakota, Plains Cree, Comanche; Southwest: Navajo, Hopi, Yaqui; Arctic + Northwest Coast: Inuktitut, Tlingit), Mesoamerica (Maya: Yucatec, K\'iche\', Ch\'orti\', Q\'eqchi\', Zinacantán Tzotzil; Otomanguean: Otomi) and South America (Andes: Cusco Quechua, Imbabura Quichua, Aymara, Mapudungun; Amazon + Chaco: Guaraní, Kali\'na, Hup, Wichí). Get languages → "Download all of <region>" or one sub-group.',
      'Classical Nahuatl is built in (v22, the 7th built-in language): the language of the Aztecs, written in Latin letters from the 1520s - the oldest written Native American language with a real word list. That is what "oldest" means here: oldest written with a word list, not "the oldest language" - no living language is older than another. Its words come from Greenhill et al.\'s Uto-Aztecan list (about 140 words, written c = ts, š = ʃ, aa = ā) and ASJP. Type it in the usual spelling: tl, tz, ch, x, hu, qu, ā. Hopi and Comanche (packs) have the same Uto-Aztecan list: Nahuatl ⇄ Hopi → Check is a known family.',
      'Most Native American packs are ASJP short lists (about 40 words, some 100): Check says "Can\'t tell" unless the matches are far above chance. The WOLD lists (Yaqui, Q\'eqchi\', Zinacantán Tzotzil, Otomi, Imbabura Quichua, Mapudungun, Kali\'na, Hup, Wichí) have 1,200-2,600 words each, and every word that was borrowed says from which language - many from Spanish (Q\'eqchi\' kawaay "horse", from Spanish caballo). A claim on such a word gets the label borrowed. Guaraní comes from TuLeD (about 480 words) + ASJP.',
      'Navajo ⇄ Ket: the Dene-Yeniseian idea links Ket of central Siberia with the Na-Dene languages of North America (Navajo, Tlingit). It is a proposal (Vajda 2008), still debated - and a 40-word list cannot test it: Check says "Can\'t tell". That is the honest answer, not a "no".',
      'Hausa ⇄ Kanuri: neighbours for centuries. Kanuri took many words from Hausa - a claim on one of those words gets the label borrowed ("taken from Hausa itself") from WOLD, not inherited.'] },
    { id: 'charts', how: ['Pick a chart on the left, its options on the right. Hover = the numbers, click = those records, Shift+click = one level down.',
      'Table view = every number behind the chart (keyboard: Tab to the chart, Enter). Export = PNG, SVG, CSV or print.',
      'Lock keeps a chart\'s scope when the scope chip changes. ☆ Save view keeps the chart with its options.',
      'Sunburst / Treemap → What: Language tree (v17) = family → its lines → language (Indo-European › Italic › Latin → Romance). Genes vs languages shows your languages as dots (Latin → Romance in Europe).',
      'Genes vs languages → Area: West Africa (v19): six areas instead of the world regions, Nigeria in two (the south and the north), with your Nigerian languages as named dots.',
      'Y-DNA vs mtDNA (v18, Connections): the father\'s line and the mother\'s line per region, on two maps side by side or one map (Y inside, mt as a ring). ▶ Play / ◀ Reverse / ⏮ ⏭ (or , and .) move both through the 14 time steps at once; the speed is the Map\'s. "Up to this step" piles the samples up.'] },
    { id: 'mydna', how: ['Drop your raw DNA file (23andMe, AncestryDNA, FamilyTreeDNA, MyHeritage) or press Open…. It is read here and never uploaded or kept.',
      'You get your Y-DNA (men) and mtDNA haplogroups, the markers that decided them, and a \'You\' pin on the tree, the map and the sunburst.',
      'Save my result keeps only the two haplogroups; Forget my DNA clears everything.'] },
    { id: 'notebook', how: ['Notes with links to words, claims, samples, branches and saved views - click a link to go there. ＋ Note buttons on the other pages add what you are looking at.',
      'Saved views bring back a page, its scope, chart, options and palette in one click (also the top bar\'s ☆ Views).',
      'Report: pick saved views and notes → Preview, Save HTML, Print / PDF; bibliography as CSV or BibTeX.'] },
    { id: 'sources', how: ['Every dataset with its licence, citation, version, row count and SHA-256. Copy citation copies the reference.',
      'Datasets that may not be shared are downloaded once on your own PC (Download / load a file).',
      'Languages tab = Get languages (v16): pick where packs come from - the MeeStory U website (small ready-made packs) or Lexibank on GitHub (the original files, converted on your PC). Download / Remove / Update; Load a pack file on a PC without internet. A new language goes into the scope by itself.',
      'The MeeStory U website (v20) is https://cookn-it.github.io/meestoryu/ - the Cook\'N-IT team on GitHub. If it ever moves, the app finds the new address by itself (the old site points to it).'] },
    { id: 'settings', how: ['Theme (light / dark), the 12 chart palettes (Clear Sight is checked for colour blindness), the splash, where your files are.',
      'Export project makes one .meestory.json file with your notes, claims and saved views; Import adds it back on another PC or browser.'] },
  ];
  const TASKS = [
    ['Compare two languages', 'Words → pick the pair (e.g. Japanese ⇄ Hebrew) → Check. The result says how many matches the real lists have and how many chance gives.'],
    ['Test the method on a known family', 'Get languages → Download all of Latin → Romance. Words → pair Latin ⇄ Spanish → Check → Run the method checks: every Romance language should be far above chance.'],
    ['Get more languages', 'Sources → Languages (Get languages), or ＋ Get languages on the Words page. Pick a family (or "Download all of Nigeria", "Download all of Latin → Romance", "Download all of Native North America" and its sub-groups) → Download. Each pack names its word list, licence and citation; it works offline after.'],
    ['See Nigeria\'s languages', 'Map → Layers → Nigeria\'s languages → Show. Then "Genes vs languages: West Africa" for the genes side.'],
    ['Look at the forest peoples\' languages', 'Get languages → "Download all of Central African forest peoples" (Baka, Efe, Bila, Gyele, Lese). Map → Layers → Central African forest peoples → Show. Words → pair Baka ⇄ Efe → Check: with 40-word lists it says "Can\'t tell" - the word lists cannot decide it. Each people speaks its neighbours\' language, so compare Efe ⇄ Lese too.'],
    ['Look at the Native American languages', 'Get languages → "Download all of Native North America" (or Mesoamerica, South America, or one sub-group such as Plains or Maya). Words → Classical Nahuatl (built in) ⇄ Hopi or Comanche → Check: a known family (Uto-Aztecan). Navajo ⇄ Ket → Check: "Can\'t tell" - the Dene-Yeniseian idea needs more than 40 words. Map → Layers → Native North America / Mesoamerica / South America → Show for the languages and the DNA samples counted there.'],
    ['Record a word link', 'Words → Claims → ＋ New claim: the two words, a label, a confidence and where you read it. The chance check is kept with it.'],
    ['See where a haplogroup was', 'Trees → search (e.g. R-M269) → click it. The map lights its samples; the branch panel plays its journey through time.'],
    ['Find your own haplogroups', 'My DNA → read the privacy note → drop your raw DNA file. Nothing leaves this PC.'],
    ['Track one line back in time', 'Map → Layers → ⌖ Track… → a branch (R-M269, L3) or a sample (I10719 …). For a person, ◀ Back in time walks from them to the roots; the line card lists every step with its age and where it was first seen. My DNA → ⌖ Track my Y / mt line does the same for you.'],
    ['Follow something everywhere (Glow)', 'Right-click it → ✦ Glow: a dot or a region on the map, a branch on the Trees page, a piece of a chart, a language column or a meaning on the Words page (Shift+G = the same with the keyboard). It glows on every page and keeps glowing while Play runs - a branch also lights its sub-branches and the branches above it. Up to 5 at once, each its own colour; the ✦ Glow button in the top bar lists them (✕ = stop one).'],
    ['Watch Y-DNA and mtDNA together', 'Charts → Connections → Y-DNA vs mtDNA → ▶ Play. Right-click a haplogroup → Glow to follow it while it plays.'],
    ['Make a report', 'Charts → ☆ Save view for each chart you want, write a note in Notebook, then Notebook → Report → Print / PDF.'],
    ['Back up your research', 'Settings → Your research → Export project. Keep the file somewhere safe (on the website your research lives in this browser only).'],
  ];
  const KEYS = [
    ['Any page', [['Alt+1 … Alt+9', 'go to a page (in left-bar order: Map, Trees, Words, Charts, My DNA, Notebook, Sources, Settings, Help)'], ['F1', 'Help'],
      ['Tab / Shift+Tab', 'the next / previous button, box or list'], ['Enter or Space', 'press the button (anything you can click can be reached with Tab)'],
      ['Escape', 'close a menu, a pop-up or the tour'], ['First Tab on a page', '"Skip to the page" (jumps over the left and top bars)']]],
    ['Map', [['+ / -', 'zoom in / out'], ['0', 'the whole world'], ['Space', 'play / stop the time steps'], ['Shift+Space', 'play in reverse (today to the oldest) / stop'],
      [', and .', 'one time step back / forward (Shift = 5 steps) - paused or playing; while tracking plays, its steps'], ['Arrow keys on the time slider', 'move a handle (Page Up / Down = bigger steps)'], ['Escape', 'close the record']]],
    ['Trees', [['↑ / ↓', 'the branch above / below'], ['→ / ←', 'open / close a branch (← on a closed one = its parent)'], ['Enter', 'select the branch (its samples light up)'], ['Search box ↑ / ↓ / Enter', 'pick a match']]],
    ['Charts', [['Tab to the chart', 'a screen reader reads its title and a summary'], ['Enter on the chart', 'the Table view (every number)'], ['Escape in the Table view', 'back to the chart'],
      [', and .', 'Y-DNA vs mtDNA: one time step back / forward']]],
    ['Glow + language lists (v18)', [['Shift+G', 'the Glow menu for what has the keyboard focus (a branch, a Words column header)'], ['↓ / Enter on a language list', 'open it; ↑ ↓ move, → ← open / fold a family, Enter picks, Escape closes']]],
    ['Knobs (Relatedness, Min samples …)', [['↑ / → and ↓ / ←', 'one step up / down'], ['Home', 'back to the start value']]],
    ['Tour', [['Enter or →', 'next step'], ['←', 'back'], ['Escape', 'close the tour']]],
  ];

  function pageName(id) { const p = MSU.shell.PAGES.find(function (x) { return x.id === id; }); return p ? p.label : id; }
  function section(id, title, kids) {
    return el('section', { class: 'card help-sec', 'data-help': id, 'aria-labelledby': 'help-h-' + id }, el('h2', { id: 'help-h-' + id }, title), kids);
  }

  function renderHelp(body) {
    body.appendChild(section('start', 'Start here', [
      el('p', null, 'MeeStory U traces groups of people with ancient DNA and haplogroup trees, and compares words across languages - ' + builtInNames() + ' built in, and ' + ((MSU.langs && MSU.langs.catalog() && MSU.langs.catalog().languages.length) || 'many') + ' more as packs you download (Get languages): Romance, Asian and Nigerian languages, the Central African forest peoples and others. Everything runs on your own PC or in your own browser, without internet once the data is there.'),
      el('p', null, el('strong', null, 'Honest research: '), 'genes, languages and identity are separate layers. A shared word or a shared haplogroup is never shown as proof of a link - every word claim keeps its source, label, confidence and its chance check.'),
      el('div', { class: 'row' }, el('button', { class: 'btn primary', id: 'help-tour', onclick: function () { MSU.tour.start(); } }, 'Take the 5-step tour'),
        el('button', { class: 'btn', onclick: function () { help.tab('keys'); } }, 'Keyboard keys'),
        el('button', { class: 'btn', onclick: function () { help.tab('about'); } }, 'About + credits')),
    ]));
    // v15: plain words for people new to DNA (the Tracking bar's ? shows the same card)
    body.appendChild(section('haplogroup', 'What is a haplogroup?', MSU.track ? MSU.track.haplogroupCard() : el('p', null, 'A haplogroup is one branch of the family tree of all people.')));
    body.appendChild(section('pages', 'The pages', PAGES_HELP.map(function (p) {
      const page = MSU.shell.PAGES.find(function (x) { return x.id === p.id; });
      return el('div', { class: 'help-page' },
        el('div', { class: 'help-page-head' }, el('h3', null, pageName(p.id)), el('button', { class: 'btn small', onclick: function () { MSU.shell.open(p.id); MSU.a11y && MSU.a11y.focusPage(); } }, 'Open ' + pageName(p.id))),
        page && page.what ? el('p', { class: 'muted' }, page.what) : null,
        el('ul', null, p.how.map(function (h) { return el('li', null, h); })));
    })));
    body.appendChild(section('tasks', 'How do I …', el('dl', { class: 'help-dl' }, TASKS.map(function (t) { return [el('dt', null, t[0]), el('dd', null, t[1])]; }))));
    body.appendChild(section('where', MSU.host.isDesktop ? 'Your files' : 'On the website', MSU.host.isDesktop ? [
      el('p', null, 'Settings → Files shows where MeeStory U keeps its settings, rules.pl, your research and the downloaded datasets. The portable copy keeps them in the "data" folder next to MeeStoryU.exe.'),
      el('p', null, 'Chart pictures, reports and bibliographies go to Downloads\\MeeStory U charts\\.'),
    ] : [
      el('p', null, 'Your settings, notes, claims, saved views and the datasets downloaded once are kept in this browser on this device. Another browser or phone starts empty - use Settings → Export project / Import project to move your research.'),
      el('p', null, 'After the first visit the site also works offline (the browser keeps a copy). Clearing the browser\'s site data removes your research too - export it first.'),
      el('p', null, 'If a first-run download is blocked by the other site, use "Load a file" on the download screen with the file saved from that site.'),
    ]));
    body.appendChild(section('trouble', 'If something looks wrong', el('ul', null,
      el('li', null, 'The status bar says what is happening; the Sources page says which dataset is missing or damaged.'),
      el('li', null, 'A chart says "nothing to show": the scope or the options leave nothing - widen the scope chip.'),
      el('li', null, 'Self test: desktop - build-EXE.bat test; website - add ?selftest=1 to the address.'),
      el('li', null, 'A colour is hard to tell apart: pick the Clear Sight palette (top bar → palette).'))));
  }

  function renderKeys(body) {
    KEYS.forEach(function (g, gi) {
      const tb = el('tbody', null, g[1].map(function (k) { return el('tr', null, el('th', { scope: 'row' }, el('kbd', null, k[0])), el('td', null, k[1])); }));
      body.appendChild(section('keys' + gi, g[0], el('table', { class: 'tbl help-keys' }, el('thead', null, el('tr', null, el('th', { scope: 'col' }, 'Key'), el('th', { scope: 'col' }, 'What it does'))), tb)));
    });
  }

  function renderAbout(body) {
    const V = MSU.version;
    body.appendChild(section('about', 'About MeeStory U', [
      el('div', { class: 'about-head' }, el('img', { src: 'favicon.png', alt: '', width: 56, height: 56 }),
        el('div', null, el('div', { class: 'about-name' }, 'MeeStory U'), el('div', { class: 'muted' }, 'Trace peoples · Compare words · Keep the evidence'))),
      el('div', { class: 'kv about-kv' },
        el('div', { class: 'k' }, 'Version'), el('div', { class: 'v', id: 'about-version' }, V.VERSION_TAG + ' (' + V.VERSION + '), ' + V.DATE),
        el('div', { class: 'k' }, 'By'), el('div', { class: 'v' }, 'Cook’N-IT'),
        el('div', { class: 'k' }, 'Terms'), el('div', { class: 'v', id: 'about-terms' }, 'Free to use · © 2026 Cook’N-IT, all rights reserved. Do not sell or re-brand it; the datasets, libraries and fonts keep their own licences (below). Full text: LICENSES\\meestoryu.txt'),
        el('div', { class: 'k' }, 'Running as'), el('div', { class: 'v' }, MSU.host.describe()),
        el('div', { class: 'k' }, 'Phase 1'), el('div', { class: 'v' }, 'Japanese, Hebrew, Yoruba, Igbo, Hausa · Y-DNA + mtDNA trees · ancient DNA samples · your own DNA · charts, notebook, reports'),
        el('div', { class: 'k' }, 'Phase 2'), el('div', { class: 'v' }, 'Time controls + "What happened" · Track one DNA line · Get languages (packs): Latin → Romance, Asian and Nigerian languages · folding language lists, Y-DNA vs mtDNA, Glow · Nigeria\'s language map'),
        el('div', { class: 'k' }, 'Built in'), el('div', { class: 'v', id: 'about-builtin' }, builtInNames() + ' (Tagalog since v21, Classical Nahuatl since v22) · Central African forest peoples (v21) and Native American languages (v22) as packs'),
        el('div', { class: 'k' }, 'Privacy'), el('div', { class: 'v' }, 'Nothing you load or write is sent anywhere. Your DNA file is read on this PC and not kept (only the two haplogroups, if you save them).'),
        el('div', { class: 'k' }, 'Offline'), el('div', { class: 'v' }, MSU.host.isDesktop ? 'Always (data and libraries are inside the app).' : (MSU.host.offline && MSU.host.offline.on ? 'Yes, after the first visit' : 'Not on this copy') + ' - ' + (MSU.host.offline ? MSU.host.offline.why : ''))),
      el('p', { class: 'muted', style: 'margin:10px 0 0' }, 'Honest research: genes, languages and identity are separate layers; the app never states a link as fact.'),
    ]));

    // datasets (from sources.js + the manifest / download records: version and date)
    const dsRows = MSU.sources.DATASETS.map(function (d0) {
      const d = MSU.data ? MSU.data.entry(d0.id) : d0;
      return el('tr', { 'data-ds': d.id }, el('td', null, d.name), el('td', null, d.version || '-'), el('td', null, d.licence || '-'),
        el('td', null, d.shipped ? 'inside the app' : 'downloaded on your PC'), el('td', { class: 'cite-cell' }, d.citation || '-'));
    });
    body.appendChild(section('datasets', 'Datasets', [
      el('p', { class: 'muted' }, 'Every dataset keeps its licence and how to cite it. Shipped = inside the app; the others have no licence that clearly allows sharing copies, so each user downloads them once.'),
      el('div', { class: 'help-scroll' }, el('table', { class: 'tbl', id: 'about-datasets' },
        el('thead', null, el('tr', null, ['Dataset', 'Version', 'Licence', 'Kept', 'How to cite'].map(function (h) { return el('th', { scope: 'col' }, h); }))),
        el('tbody', null, dsRows))),
      el('p', { class: 'muted', style: 'font-size:12.5px' }, 'Word lists come from NorthEuraLex (Dellert et al. 2020), WOLD (Haspelmath & Tadmor 2009), ABVD (Greenhill, Blust & Gray 2008; Tagalog), Uto-Aztecan (Greenhill et al. 2022; Classical Nahuatl, Hopi, Comanche), TuLeD (Gerardi et al. 2021; Guaraní) and ASJP (Wichmann et al.), via the Lexibank CLDF releases (CC BY 4.0).'),
    ]));

    // v19: every language (built in + every pack in the catalog) with its word list(s), licence and how to cite
    body.appendChild(section('packs', 'Languages and their word lists', [
      el('p', { class: 'muted' }, 'The ' + ((MSU.langs && MSU.langs.builtIn().length) || 7) + ' built-in languages ship with the app; the others are packs from Get languages. Every word list is a Lexibank CLDF release (CC BY 4.0: sharing allowed with credit).'),
      el('div', { class: 'help-scroll' }, el('table', { class: 'tbl', id: 'about-packs' },
        el('thead', null, el('tr', null, ['Language', 'Family', 'Kept', 'Word list', 'Licence', 'How to cite'].map(function (h) { return el('th', { scope: 'col' }, h); }))),
        el('tbody', null, packRows()))),
    ]));

    const credits = window.MSU_CREDITS || [];
    body.appendChild(section('libraries', 'Libraries and fonts', credits.length ? el('div', { class: 'help-scroll' }, el('table', { class: 'tbl', id: 'about-credits' },
      el('thead', null, el('tr', null, ['What', 'Version', 'Licence', 'Used for', 'Licence file'].map(function (h) { return el('th', { scope: 'col' }, h); }))),
      el('tbody', null, credits.map(function (c) { return el('tr', null, el('td', null, c.what), el('td', null, c.version), el('td', null, c.licence), el('td', null, c.usedFor), el('td', { class: 'mono' }, c.file || '-')); }))))
      : el('p', { class: 'muted' }, 'See CREDITS.md and the LICENSES folder.')));

    body.appendChild(section('methods', 'Methods', el('ul', null,
      el('li', null, 'Sound classes: Dolgopolsky 1986; the two-consonant key: Turchin, Peiros & Gell-Mann 2010. The chance check shuffles the meanings 1,000 times (seed 1) - our own code.'),
      el('li', null, 'Romance (v17): NorthEuraLex 0.9 (Dellert et al. 2020) for Latin and the five Romance languages; WOLD (Haspelmath & Tadmor 2009) for Romanian\'s loanwords and where they came from. The language tree (Latin → Romance) follows Glottolog\'s grouping, simplified.'),
      el('li', null, 'Asia (v18): NorthEuraLex 0.9 for Mandarin, Korean and Ainu; WOLD for Mandarin\'s pinyin and loanwords; Lee & Hasegawa (2011) for the Ryukyuan languages; ABVD (Greenhill, Blust & Gray 2008) for the Austronesian languages - all CC BY 4.0. Pinyin is written into the Mandarin pack with pinyin-pro (MIT); the Chinese / Korean letters use Noto Sans SC / KR (OFL), only the pieces the pack needs.'),
      el('li', null, 'Nigeria (v19): WOLD (Haspelmath & Tadmor 2009; the Kanuri chapter, with every loanword\'s source language) for Kanuri; ASJP (Wichmann et al.) for Efik, Tiv, Izon, Nigerian Fulfulde and Edo - short lists, so the chance check says "can\'t tell" unless the matches are far above chance. The West Africa areas in Genes vs languages are rough boxes (our own).'),
      el('li', null, 'Central African forest peoples (v21): ASJP (Wichmann et al.) for Baka, Efe, Bila, Gyele and Lese - the doculect with the most words (Baka: BAKA_5). Short lists: the chance check says "can\'t tell" unless the matches are far above chance. Group names: each people\'s own name (Glottolog for the languages).'),
      el('li', null, 'Native American languages (v22): Classical Nahuatl (built in), Hopi and Comanche from Greenhill et al. (2022), "A recent northern origin for the Uto-Aztecan family" (its IPA from the list\'s Segments); Guaraní from TuLeD (Gerardi et al. 2021); Yaqui, Q\'eqchi\', Zinacantán Tzotzil, Otomi, Imbabura Quichua, Mapudungun, Kali\'na, Hup and Wichí from WOLD with every loanword\'s source language; the rest from ASJP (the doculect with the most words). Ket is there to compare (the Dene-Yeniseian proposal, Vajda 2008). The three region boxes on the map are rough (our own); the DNA line counts the ancient DNA list\'s samples inside each box by the first letter of their Y and mt haplogroups.'),
      el('li', null, 'My DNA walks the YFull Y tree and the PhyloTree mtDNA tree with your file\'s markers (in Prolog, checked by the same walk in JavaScript). mtDNA spots PhyloTree advises to ignore are left out.'),
      el('li', null, 'Colour blindness check: Machado, Oliveira & Fernandes 2009 (full-strength protan, deutan, tritan), CIE76 colour difference.'),
      el('li', null, 'Chart look inspired by FolderSizes\' sunburst and Folder Map; MeeStory U\'s 12 palettes have their own names and colours.'))));

    body.appendChild(section('licences', 'Licence texts', [
      el('p', null, 'The full licence texts are in the LICENSES folder ' + (MSU.host.isDesktop ? 'next to MeeStoryU.exe (portable) or in the install folder' : 'of the website') + ', and the same lists are in CREDITS.md. Build tools (not shipped): Node.js, Rust, Inno Setup 6.'),
    ]));
  }

  // v19: one row per language - built in (their lists from the shipped word dataset) or a pack (the catalog's parts)
  const BUILT_IN_LISTS = { WOLD: 'wold', ASJP: 'asjp', NorthEuraLex: 'northeuralex', ABVD: 'abvd', 'Uto-Aztecan': 'utoaztecan' }; // v21: + ABVD (Tagalog); v22: + Uto-Aztecan (Classical Nahuatl)
  function builtInNames() {
    const n = MSU.langs ? MSU.langs.builtIn().map(function (d) { return d.name; }) : ['Japanese', 'Hebrew', 'Yoruba', 'Igbo', 'Hausa', 'Tagalog', 'Classical Nahuatl'];
    return n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n.join('');
  }
  function packRows() {
    const LG = MSU.langs;
    if (!LG) return [];
    const cat = LG.catalog() || { parts: {}, languages: [] };
    const parts = cat.parts || {};
    const rows = [];
    const row = function (d, kept, partIds) {
      const P = partIds.map(function (id) { return parts[id] || { name: id, licence: '-', citation: '-' }; });
      rows.push(el('tr', { 'data-lang': d.id },
        el('td', null, d.name), el('td', null, d.family || '-'), el('td', null, kept),
        el('td', null, P.map(function (x) { return x.name; }).join(' + ') || '-'),
        el('td', null, Array.from(new Set(P.map(function (x) { return x.licence; }))).join(', ') || '-'),
        el('td', { class: 'cite-cell' }, P.map(function (x) { return x.citation; }).join(' · ') || '-')));
    };
    LG.builtIn().forEach(function (d) {
      const lists = (d.words && d.words.lists) || [];
      row(d, 'built in', lists.map(function (n) { return BUILT_IN_LISTS[n] || ''; }).filter(Boolean));
    });
    (cat.languages || []).forEach(function (c) {
      row(c, LG.isInstalled(c.id) ? 'pack on this ' + (MSU.host.isDesktop ? 'PC' : 'browser') : 'pack to get', (c.from || []).map(function (f) { return f.part; }));
    });
    return rows;
  }

  function applyFind() {
    const q = (H.find.value || '').trim().toLowerCase();
    let shown = 0;
    MSU.$$('.help-sec', H.body).forEach(function (s) {
      const on = !q || s.textContent.toLowerCase().indexOf(q) >= 0;
      s.hidden = !on;
      if (on) shown++;
    });
    const none = MSU.$('#help-none');
    if (none) none.hidden = shown > 0;
  }

  function render() {
    if (!H.built) return;
    const tab = help.current();
    MSU.$$('button', H.tabs).forEach(function (b) { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    H.body.innerHTML = '';
    H.body.setAttribute('aria-labelledby', 'help-tab-' + tab);
    if (tab === 'keys') renderKeys(H.body);
    else if (tab === 'about') renderAbout(H.body);
    else renderHelp(H.body);
    H.body.appendChild(el('p', { class: 'muted', id: 'help-none', hidden: true }, 'Nothing on this tab matches - try another word or another tab.'));
    applyFind();
  }

  const help = {
    TABS: [['help', 'Help'], ['keys', 'Keys'], ['about', 'About + credits']],
    current: function () { const s = MSU.settings.get('help') || {}; return help.TABS.some(function (t) { return t[0] === s.tab; }) ? s.tab : 'help'; },
    tab: function (id) { MSU.settings.set('help', Object.assign({}, MSU.settings.get('help') || {}, { tab: id })); render(); },
    render: render,
    build: function (sec) {
      H.sec = sec;
      sec.classList.add('help-page-root');
      sec.appendChild(el('h1', null, 'Help & About'));
      sec.appendChild(el('p', { class: 'lead' }, 'How MeeStory U works, the keyboard keys, and who made what. Press F1 on any page to come here.'));
      H.tabs = el('div', { class: 'seg', role: 'tablist', 'aria-label': 'Help' });
      help.TABS.forEach(function (t) {
        H.tabs.appendChild(el('button', { role: 'tab', id: 'help-tab-' + t[0], 'data-tab': t[0], 'aria-controls': 'help-body', onclick: function () { help.tab(t[0]); } }, t[1]));
      });
      // arrow keys between the tabs (the usual tab-list keys)
      H.tabs.addEventListener('keydown', function (ev) {
        if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
        const ids = help.TABS.map(function (t) { return t[0]; });
        const i = (ids.indexOf(help.current()) + (ev.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length;
        help.tab(ids[i]);
        const b = MSU.$('#help-tab-' + ids[i]); if (b) b.focus();
        ev.preventDefault();
      });
      H.find = el('input', { type: 'search', id: 'help-find', placeholder: 'Find in help…', 'aria-label': 'Find in help', oninput: applyFind });
      sec.appendChild(el('div', { class: 'help-bar' }, H.tabs, el('span', { class: 'grow' }), H.find));
      H.body = el('div', { class: 'help-body', id: 'help-body', role: 'tabpanel' });
      sec.appendChild(H.body);
      H.built = true;
      render();
      MSU.on('data', function () { if (H.built && help.current() === 'about') render(); });
      MSU.on('page', function (id) { if (id === 'help') render(); }); // (the website's offline state is known a moment after start)
    },
  };
  MSU.help = help;
})();
