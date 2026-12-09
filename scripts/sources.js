// MeeStory U - sources.js: the list of datasets (one place for both tools\fetch_sources.js and the app).
// Works as a classic script in the app (MSU.sources) and with require() in Node.
//
// shipped: true  = tools\fetch_sources.js downloads it on E's PC and it ships inside the app (web\data\).
// shipped: false = the licence does not clearly allow re-sharing, so the app downloads it once on the
//                  user's PC (first-run download screen) and keeps it in the data folder (works offline after).
// lazy: true     = (v11) only one feature needs it (My DNA): not loaded at start-up, not on the first-run screen by itself;
//                  MSU.data.ensure(id) loads it when that feature asks.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.MSU = root.MSU || {}; root.MSU.sources = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Bump when this list or a converter changes: build-EXE.bat / run.bat then fetch the data again by themselves.
  // 2 = MeeStory U v14 (the events list)
  // 3 = MeeStory U v16 (languages as data: the word data is per language - words.json keeps the five built-in ones,
  //     more come as language packs, see web\data\languages\ + langs.js)
  // 4 = MeeStory U v21 (Tagalog built in: words.json gets its ABVD list + its ASJP list)
  // 5 = MeeStory U v22 (Classical Nahuatl built in: words.json gets its Uto-Aztecan list + its ASJP list)
  const SOURCES_VERSION = 5;
  const DATA_FORMAT = 'meestory-data';
  const DATA_FORMAT_VERSION = 1;

  // The built-in languages: the five Phase 1 languages + Tagalog (v21) + Classical Nahuatl (v22). id = MeeStory U's own short name (also the Prolog atom).
  // v16: in the app, langs.js turns LANGUAGES / language(id) into the live list (built-in + language packs) and the full
  // descriptions live in web\data\languages\<id>.json. This short list is what tools\fetch_sources.js uses for words.json.
  const LANGUAGES = [
    { id: 'japanese', name: 'Japanese', glottocode: 'nucl1643', iso: 'jpn' },
    { id: 'hebrew', name: 'Hebrew', glottocode: 'hebr1245', iso: 'heb' },
    { id: 'yoruba', name: 'Yoruba', glottocode: 'yoru1245', iso: 'yor' },
    { id: 'igbo', name: 'Igbo', glottocode: 'nucl1417', iso: 'ibo' },
    { id: 'hausa', name: 'Hausa', glottocode: 'haus1257', iso: 'hau' },
    { id: 'tagalog', name: 'Tagalog', glottocode: 'taga1270', iso: 'tgl' }, // v21: built in (was a v18 pack)
    { id: 'nahuatl', name: 'Classical Nahuatl', glottocode: 'clas1250', iso: 'nci' }, // v22: built in (the oldest written Native American language with a word list)
  ];

  const CC_BY = { licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/' };

  const DATASETS = [
    {
      id: 'glottolog', name: 'Glottolog', kind: 'table', file: 'glottolog.json', shipped: true,
      what: 'Every language, dialect and family: names, places, families (from the Glottolog CLDF release).',
      repo: 'glottolog/glottolog-cldf', files: ['cldf/languages.csv'], meta: 'cldf/cldf-metadata.json',
      homepage: 'https://glottolog.org', licence: CC_BY.licence, licenceUrl: CC_BY.licenceUrl,
      citation: 'Hammarström, Harald & Forkel, Robert & Haspelmath, Martin & Bank, Sebastian. Glottolog. Leipzig: Max Planck Institute for Evolutionary Anthropology. https://glottolog.org',
      expect: { min: 20000, max: 45000 },
    },
    {
      id: 'words', name: 'Word lists', kind: 'table', file: 'words.json', shipped: true,
      what: 'Words for Japanese, Hebrew, Yoruba, Igbo, Hausa, Tagalog and Classical Nahuatl, each with its concept (Concepticon), form, sounds and source.',
      // Best list per language first (primary = true); ASJP's 40-word list is kept for all seven as the common baseline.
      parts: [
        { id: 'northeuralex', name: 'NorthEuraLex', repo: 'lexibank/northeuralex', langs: ['japanese', 'hebrew'], primary: true,
          citation: 'Dellert, J., Daneyko, T., Münch, A. et al (2020). NorthEuraLex (Version 0.9). Language Resources and Evaluation. https://doi.org/10.1007/s10579-019-09480-6' },
        { id: 'wold', name: 'World Loanword Database (WOLD)', repo: 'lexibank/wold', langs: ['hausa'], primary: true,
          citation: 'Haspelmath, Martin & Tadmor, Uri (eds.) 2009. World Loanword Database. Leipzig: Max Planck Institute for Evolutionary Anthropology. https://wold.clld.org' },
        // v21: Tagalog from ABVD (its list 277 - the same list as the v18 Tagalog pack; spelling, not IPA: tagalog.json spellingFrom)
        { id: 'abvd', name: 'Austronesian Basic Vocabulary Database (ABVD)', repo: 'lexibank/abvd', langs: ['tagalog'], primary: true, doculects: ['277'],
          citation: 'Greenhill, S.J., Blust, R. & Gray, R.D. (2008). The Austronesian Basic Vocabulary Database: From Bioinformatics to Lexomics. Evolutionary Bioinformatics 4: 271-283.' },
        // v22: Classical Nahuatl from Greenhill et al.'s Uto-Aztecan list (doculect "ClassicalAztec", about 140 words, 121 meanings;
        // its Form is linguists' letters (c = ts, š = ʃ, aa = ā) - the IPA is in Segments: ipa 'segments')
        { id: 'utoaztecan', name: 'Uto-Aztecan (Greenhill et al. 2022)', repo: 'lexibank/utoaztecan', langs: ['nahuatl'], primary: true, ipa: 'segments',
          citation: 'Greenhill, Simon J., Hannah J. Haynie, Robert M. Ross, Angela M. Chira, Johann-Mattis List, Lyle Campbell, Carlos A. Botero, and Russell D. Gray (2022): A recent northern origin for the Uto-Aztecan family. Leipzig: Max Planck Institute for Evolutionary Anthropology.' },
        { id: 'asjp', name: 'ASJP Database', repo: 'lexibank/asjp', langs: ['japanese', 'hebrew', 'yoruba', 'igbo', 'hausa', 'tagalog', 'nahuatl'], primary: false, primaryFor: ['yoruba', 'igbo'],
          citation: 'Wichmann, Søren, Eric W. Holman, Cecil H. Brown, Matthew S. Dryer, and Qibin Ran (eds.). The ASJP Database. https://asjp.clld.org' },
      ],
      homepage: 'https://lexibank.clld.org', licence: CC_BY.licence + ' (each list)', licenceUrl: CC_BY.licenceUrl,
      citation: 'NorthEuraLex (Dellert et al. 2020), WOLD (Haspelmath & Tadmor 2009), ABVD (Greenhill, Blust & Gray 2008), Uto-Aztecan (Greenhill et al. 2022), ASJP (Wichmann et al.), via the Lexibank CLDF releases.',
      expect: { min: 1500, max: 20000 },
    },
    {
      id: 'mt_tree', name: 'mtDNA tree (PhyloTree Build 17)', kind: 'tree', file: 'mt_tree.json', shipped: true,
      what: 'The mtDNA haplogroup tree with the mutations of each branch, rooted at the mtDNA common ancestor (RSRS).',
      treesJson: 'https://raw.githubusercontent.com/genepi/haplogrep-trees/main/trees.json', treeId: 'phylotree-rsrs',
      homepage: 'https://www.phylotree.org',
      licence: 'Free to use with citation; machine-readable copy from Haplogrep (MIT)', licenceUrl: 'https://github.com/genepi/phylotree-rsrs-17',
      citation: 'van Oven M, Kayser M. 2009. Updated comprehensive phylogenetic tree of global human mitochondrial DNA variation. Hum Mutat 30(2):E386-E394. http://www.phylotree.org (Build 17, 18 Feb 2016). File: genepi/phylotree-rsrs-17 (Haplogrep).',
      expect: { min: 4000, max: 8000 },
    },
    {
      id: 'world', name: 'World map (Natural Earth)', kind: 'topojson', file: 'world_countries_110m.json', shipped: true,
      what: 'Country shapes for the map (Natural Earth 1:110m, via the world-atlas package).',
      npm: 'world-atlas/countries-110m.json',
      homepage: 'https://www.naturalearthdata.com', licence: 'Public domain (Natural Earth); world-atlas: ISC', licenceUrl: 'https://www.naturalearthdata.com/about/terms-of-use/',
      citation: 'Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com. TopoJSON: world-atlas by Mike Bostock.',
      expect: { min: 150, max: 260 },
    },
    {
      id: 'y_tree', name: 'Y-DNA tree (YFull YTree)', kind: 'tree', file: 'y_tree.json', shipped: false,
      what: 'The Y-DNA haplogroup tree with SNPs and age estimates (formed / TMRCA, years ago).',
      url: 'https://raw.githubusercontent.com/YFullTeam/YTree/master/current_tree.json', approxMB: 15,
      homepage: 'https://www.yfull.com/tree/',
      licence: 'No open licence stated - downloaded on your PC, not shipped', licenceUrl: 'https://github.com/YFullTeam/YTree',
      citation: 'YFull YTree (https://www.yfull.com/tree/). Age estimates: Adamov D, et al. 2015. Defining a New Rate Constant for Y-Chromosome SNPs based on Full Sequencing Data. Russian Journal of Genetic Genealogy 7(1):68-89.',
      expect: { min: 10000, max: 400000 },
      fileHint: 'current_tree.json from github.com/YFullTeam/YTree',
    },
    {
      id: 'aadr', name: 'Ancient DNA samples (AADR)', kind: 'table', file: 'aadr.json', shipped: false,
      what: 'Ancient (and some modern) people with genome-wide data: place, date, Y and mt haplogroups, publication.',
      dataverse: { server: 'https://dataverse.harvard.edu', doi: 'doi:10.7910/DVN/FFIDCW' }, approxMB: 30,
      homepage: 'https://reich.hms.harvard.edu/allen-ancient-dna-resource-aadr-downloadable-genotypes-present-day-and-ancient-dna-data',
      licence: 'Harvard Dataverse terms - downloaded on your PC, not shipped', licenceUrl: 'https://doi.org/10.7910/DVN/FFIDCW',
      citation: 'Mallick S, Micco A, Mah M, et al. 2024. The Allen Ancient DNA Resource (AADR) a curated compendium of ancient human genomes. Sci Data 11:182. https://doi.org/10.1038/s41597-024-03031-7. Data: Harvard Dataverse https://doi.org/10.7910/DVN/FFIDCW',
      expect: { min: 5000, max: 250000 },
      fileHint: 'the .anno file (for example v62.0_1240k_public.anno) from Harvard Dataverse',
    },
    {
      // v14: the "What happened" box on the Map - MeeStory U's own text, written from tools\data_src\events.json (no download)
      id: 'events', name: 'What happened (events list)', kind: 'table', file: 'events.json', shipped: true,
      what: 'Events from 60,000 years ago to today for the Map\'s "What happened" box: migrations, peoples, languages and writing, climate, history. Each has a date, a place, how sure it is and its own source. Context, not proof.',
      local: 'tools/data_src/events.json',
      homepage: '',
      licence: 'MeeStory U\'s own text (© Cook\'N-IT, same terms as the app - LICENSES\\meestoryu.txt); every event names its own source',
      licenceUrl: '',
      citation: 'MeeStory U events list (Cook\'N-IT, 2026). Each event cites its own source (paper DOI or reference page) - cite those for the facts.',
      expect: { min: 100, max: 2000 },
    },
    {
      // v11: My DNA - which Y-DNA branch each Y marker position belongs to (GRCh37 / hg19 positions, YFull branch names)
      id: 'y_snps', name: 'Y-DNA marker positions (Yleaf, hg19)', kind: 'table', file: 'y_snps.json', shipped: false, lazy: true,
      what: 'Where each Y-DNA SNP sits on the Y chromosome (build 37 / hg19), its two bases and its YFull branch. Only My DNA uses it (your Y-DNA result).',
      url: 'https://raw.githubusercontent.com/genid/Yleaf/master/yleaf/data/hg19/new_positions.txt', approxMB: 10,
      homepage: 'https://github.com/genid/Yleaf',
      licence: 'Yleaf repository (GPL-3.0 licence file; MIT in its setup file) - not clear for re-sharing, so downloaded on your PC, not shipped', licenceUrl: 'https://github.com/genid/Yleaf',
      citation: 'Ralf A, Montiel González D, Zhong K, Kayser M. 2018. Yleaf: Software for Human Y-Chromosomal Haplogroup Inference from Next-Generation Sequencing Data. Mol Biol Evol 35(5):1291-1294. https://doi.org/10.1093/molbev/msy032. Positions file: github.com/genid/Yleaf (yleaf/data/hg19/new_positions.txt, YFull branch names).',
      expect: { min: 100000, max: 1000000 },
      fileHint: 'new_positions.txt from github.com/genid/Yleaf (yleaf/data/hg19)',
    },
  ];

  return {
    SOURCES_VERSION: SOURCES_VERSION,
    DATA_FORMAT: DATA_FORMAT,
    DATA_FORMAT_VERSION: DATA_FORMAT_VERSION,
    LANGUAGES: LANGUAGES,
    DATASETS: DATASETS,
    get: function (id) { return DATASETS.find(function (d) { return d.id === id; }) || null; },
    language: function (id) { return LANGUAGES.find(function (l) { return l.id === id; }) || null; },
  };
});
