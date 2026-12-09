// MeeStory U - facts.js: the "auto-made facts" the app gives Prolog.
// The languages (built in: the five Phase 1 languages + Tagalog, v21 + Classical Nahuatl, v22; + every pack). From MeeStory U v02 their Glottocode, place and word counts come from the datasets
// (Glottolog + the word lists) - fromData() fills them in before Prolog starts.
// family/2 keeps the short names (afroasiatic, niger_congo, japonic) that rules.pl uses; glottolog_family/2 is
// Glottolog's own top family (Yoruba + Igbo: Atlantic-Congo - "Niger-Congo" is a wider, not proven grouping).
(function () {
  'use strict';
  const MSU = window.MSU;

  // v16: the languages come from their descriptions (MSU.langs - built-in + language packs): family = the description's
  // familyAtom (the short names rules.pl uses), countries, scripts, place. fromData() then adds Glottolog + word counts.
  let LANGUAGES = [];
  function fromDescriptions() {
    LANGUAGES = MSU.sources.LANGUAGES.map(function (d) {
      return { id: d.id, name: d.name, family: d.familyAtom || String(d.family || 'unknown').toLowerCase().replace(/[^a-z0-9]+/g, '_'),
        countries: (d.countries || []).slice(), scripts: (d.scripts || []).slice(),
        branch: Array.isArray(d.branch) ? d.branch.slice() : [], parent: d.parent || '', // v17: Latin -> Romance
        lon: d.place ? d.place[0] : null, lat: d.place ? d.place[1] : null };
    });
    MSU.facts.languages = LANGUAGES;
    return LANGUAGES;
  }

  function atom(s) { return /^[a-z][a-zA-Z0-9_]*$/.test(s) ? s : "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"; }

  MSU.facts = {
    languages: LANGUAGES,
    fromDescriptions: fromDescriptions,
    // Fill in Glottocode, place, Glottolog family and word counts from the loaded datasets (if they are there).
    fromData: function () {
      fromDescriptions();
      LANGUAGES.forEach(function (l) {
        const src = MSU.sources && MSU.sources.language(l.id);
        if (!src) return;
        if (!src.glottocode) return;
        l.glottocode = src.glottocode;
        l.iso = src.iso;
        const g = MSU.data && MSU.data.glottolog(src.glottocode);
        if (g) {
          if (g.lat !== null) l.lat = g.lat;
          if (g.lon !== null) l.lon = g.lon;
          l.macroarea = g.macroarea;
          const fam = g.family ? MSU.data.glottolog(g.family) : null;
          l.glottologFamily = fam ? fam.name : (g.family || '');
        }
        l.words = MSU.data ? MSU.data.wordCount(l.id) : 0;
        const pk = MSU.langs && MSU.langs.pack(l.id); // v16: a language pack counts its own words
        if (!l.words && pk) l.words = pk.rows.length;
      });
    },
    language: function (id) { if (!LANGUAGES.length) fromDescriptions(); return LANGUAGES.find(function (l) { return l.id === id; }); },
    atom: atom,
    // Prolog text for all auto-made facts.
    toProlog: function () {
      if (!LANGUAGES.length) fromDescriptions();
      const lines = ['% auto-made facts (MeeStory U ' + MSU.version.VERSION_TAG + ')',
        // v17: the language tree. daughter_of(spanish, latin); language_line(spanish, 'Romance'); comes_from/2 = any number of steps back
        ':- dynamic(daughter_of/2).', ':- dynamic(language_line/2).',
        'comes_from(L, A) :- daughter_of(L, A).', 'comes_from(L, A) :- daughter_of(L, M), comes_from(M, A).'];
      LANGUAGES.forEach(function (l) {
        lines.push('language(' + atom(l.id) + ').');
        lines.push('language_name(' + atom(l.id) + ', ' + atom(l.name) + ').');
        lines.push('family(' + atom(l.id) + ', ' + atom(l.family) + ').');
        l.countries.forEach(function (c) { lines.push('spoken_in(' + atom(l.id) + ', ' + atom(c) + ').'); });
        l.scripts.forEach(function (s) { lines.push('script(' + atom(l.id) + ', ' + atom(s) + ').'); });
        if (l.glottocode) lines.push('glottocode(' + atom(l.id) + ', ' + atom(l.glottocode) + ').');
        if (l.glottologFamily) lines.push('glottolog_family(' + atom(l.id) + ', ' + atom(l.glottologFamily) + ').');
        if (l.words) lines.push('word_count(' + atom(l.id) + ', ' + l.words + ').');
        l.branch.forEach(function (b) { lines.push('language_line(' + atom(l.id) + ', ' + atom(b) + ').'); });
        if (l.parent && LANGUAGES.some(function (x) { return x.id === l.parent; })) lines.push('daughter_of(' + atom(l.id) + ', ' + atom(l.parent) + ').');
      });
      if (MSU.data) {
        MSU.sources.DATASETS.forEach(function (d) {
          if (!MSU.data.ready(d.id)) return;
          lines.push('dataset(' + atom(d.id) + ').');
          lines.push('dataset_rows(' + atom(d.id) + ', ' + MSU.data.rowCount(d.id) + ').');
        });
      }
      return lines.join('\n') + '\n';
    },
  };
})();
