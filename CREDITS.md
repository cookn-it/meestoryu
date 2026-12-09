# MeeStory U - credits

MeeStory U by Cook'N-IT - free to use, © 2026 Cook'N-IT, all rights reserved (terms: `LICENSES\meestoryu.txt`).
Every bundled library, font and dataset is listed here; licence texts are in `LICENSES\`.
The app's Sources page shows the same lists (the libraries table below is read by tools\vendor.js - keep its columns).

## Libraries and fonts

| What | Version | Licence | Used for | Licence file |
|------|---------|---------|----------|--------------|
| Tauri | 2.x | MIT / Apache-2.0 | the desktop window | LICENSES\tauri.txt |
| ureq | 2.x | MIT / Apache-2.0 | first-run dataset downloads (desktop) | LICENSES\ureq.txt |
| D3 | 7.9.2 | ISC | maps and charts | LICENSES\d3.txt |
| d3-sankey | 0.12.3 | BSD-3-Clause | the Sankey chart (from MeeStory U v08), flow charts (v10) | LICENSES\d3-sankey.txt |
| topojson-client | 3.1.0 | ISC | reading the world map | LICENSES\topojson-client.txt |
| world-atlas | 2.0.2 | ISC | world map shapes (Natural Earth 1:110m) | LICENSES\world-atlas.txt |
| Tau Prolog | 0.3.4 | BSD-3-Clause | the Prolog engine and rules.pl | LICENSES\tau-prolog.txt |
| Noto Sans (Fontsource) | 5.3.0 | SIL OFL 1.1 | the main font (Latin with tone marks) | LICENSES\font-noto-sans.txt |
| Noto Sans Hebrew (Fontsource) | 5.3.0 | SIL OFL 1.1 | Hebrew | LICENSES\font-noto-sans-hebrew.txt |
| Noto Sans JP (Fontsource) | 5.3.1 | SIL OFL 1.1 | Japanese kana and kanji | LICENSES\font-noto-sans-jp.txt |
| Cinzel (Fontsource) | 5.3.0 | SIL OFL 1.1 | the MeeStory U title | LICENSES\font-cinzel.txt |

## Datasets

Shipped inside the app (fetched by tools\fetch_sources.js; exact versions and SHA-256 in web\data\manifest.json):

| Dataset | Licence | How to cite | Licence file |
|---------|---------|-------------|--------------|
| Glottolog (CLDF) | CC BY 4.0 | Hammarström, Forkel, Haspelmath & Bank. Glottolog. Max Planck Institute for Evolutionary Anthropology. https://glottolog.org | LICENSES\cc-by-4.0.txt |
| NorthEuraLex (Lexibank CLDF) | CC BY 4.0 | Dellert, J., Daneyko, T., Münch, A. et al (2020). NorthEuraLex (Version 0.9). Language Resources and Evaluation. https://doi.org/10.1007/s10579-019-09480-6 | LICENSES\cc-by-4.0.txt |
| World Loanword Database - WOLD (Lexibank CLDF) | CC BY 4.0 | Haspelmath, Martin & Tadmor, Uri (eds.) 2009. World Loanword Database. https://wold.clld.org | LICENSES\cc-by-4.0.txt |
| ASJP Database (Lexibank CLDF) | CC BY 4.0 | Wichmann, Holman, Brown, Dryer & Ran (eds.). The ASJP Database. https://asjp.clld.org | LICENSES\cc-by-4.0.txt |
| Austronesian Basic Vocabulary Database - ABVD (Lexibank CLDF; Tagalog, built in since v21) | CC BY 4.0 | Greenhill, S.J., Blust, R. & Gray, R.D. (2008). The Austronesian Basic Vocabulary Database: From Bioinformatics to Lexomics. Evolutionary Bioinformatics 4: 271-283. | LICENSES\cc-by-4.0.txt |
| Uto-Aztecan (Greenhill et al. 2022; Lexibank CLDF; Classical Nahuatl, built in since v22) | CC BY 4.0 | Greenhill, Simon J., Hannah J. Haynie, Robert M. Ross, Angela M. Chira, Johann-Mattis List, Lyle Campbell, Carlos A. Botero, and Russell D. Gray (2022): A recent northern origin for the Uto-Aztecan family. Leipzig: Max Planck Institute for Evolutionary Anthropology. | LICENSES\cc-by-4.0.txt |
| PhyloTree Build 17 (mtDNA tree) | free with citation; file from Haplogrep (MIT) | van Oven M, Kayser M. 2009. Hum Mutat 30(2):E386-E394. http://www.phylotree.org | LICENSES\phylotree.txt |
| Natural Earth (via world-atlas) | Public domain | Made with Natural Earth. https://www.naturalearthdata.com | LICENSES\natural-earth.txt |
| What happened - events list (MeeStory U v14, tools\data_src\events.json) | MeeStory U's own text, same terms as the app; each event cites its own source | MeeStory U events list (Cook'N-IT, 2026) - cite each event's own source for the facts | LICENSES\meestoryu.txt |

Downloaded once on the user's PC (NOT shipped - no licence that clearly allows sharing copies):

| Dataset | Terms | How to cite |
|---------|-------|-------------|
| YFull YTree (Y-DNA tree) | no open licence stated | YFull YTree, https://www.yfull.com/tree/ ; ages: Adamov et al. 2015 |
| Allen Ancient DNA Resource - AADR (samples) | Harvard Dataverse terms | Mallick S, et al. 2024. Sci Data 11:182. https://doi.org/10.1038/s41597-024-03031-7 ; data https://doi.org/10.7910/DVN/FFIDCW |
| Yleaf Y-DNA marker positions, hg19 (My DNA, v11 - only when the user asks for it) | Yleaf repository: GPL-3.0 licence file, MIT in its setup file - unclear, so not shipped | Ralf A, et al. 2018. Mol Biol Evol 35(5):1291-1294. https://doi.org/10.1093/molbev/msy032 ; file github.com/genid/Yleaf yleaf/data/hg19/new_positions.txt |

Build tools (not shipped inside the app): Node.js, Rust, Inno Setup 6 (Jordan Russell / Martijn Laan).

Chart look inspired by FolderSizes' sunburst and Folder Map (screenshots in docs\reference\ are for design reference only).
MeeStory U's 12 palettes have their own names and colour lists.

Methods: My DNA (v11) walks the YFull Y tree and the PhyloTree mtDNA tree with the markers of a raw DNA file (our own code -
no library used). mtDNA spots left out (309, 310, 315, 523, 524, 3107, 16182, 16183, 16193, 16519) follow PhyloTree's own
advice to ignore length changes and fast-changing spots for haplogroups.

Methods: sound classes (Words page, MeeStory U v05) follow Dolgopolsky, A. B. 1986. A probabilistic hypothesis concerning
the oldest relationships among the language families of northern Eurasia. In V. V. Shevoroshkin & T. L. Markey (eds.),
Typology, Relationship and Time, 27-50. Ann Arbor: Karoma. The two-consonant key follows Turchin, Peiros & Gell-Mann 2010
(Journal of Language Relationship 3: 117-126). Our own code - no library used.

Methods: the colour-blind check (Settings palettes, self test, MeeStory U v13) simulates full-strength protan, deutan and
tritan sight with Machado, G. M., Oliveira, M. M. & Fernandes, L. A. F. 2009. A Physiologically-based Model for
Simulation of Color Vision Deficiency. IEEE Transactions on Visualization and Computer Graphics 15(6): 1291-1298, and
compares colours with the CIE76 colour difference. The Clear Sight palette starts from the Okabe & Ito (2008) colour-blind
safe colours (Color Universal Design, https://jfly.uni-koeln.de/color/). Our own code - no library used.

## Language packs (MeeStory U v16 - downloaded with "Get languages", not inside the app)

| Pack | Word list | Licence | How to cite |
|------|-----------|---------|-------------|
| English, Arabic (Standard), Turkish | NorthEuraLex (Lexibank CLDF) | CC BY 4.0 | Dellert, J., Daneyko, T., Münch, A. et al (2020). NorthEuraLex (Version 0.9). Language Resources and Evaluation. https://doi.org/10.1007/s10579-019-09480-6 |
| Latin, Spanish, Portuguese, French, Italian, Romanian (v17) | NorthEuraLex (Lexibank CLDF) | CC BY 4.0 | Dellert, J., Daneyko, T., Münch, A. et al (2020). NorthEuraLex (Version 0.9). Language Resources and Evaluation. https://doi.org/10.1007/s10579-019-09480-6 |
| Romanian's loanwords (v17) + Swahili | World Loanword Database - WOLD (Lexibank CLDF, forms + borrowings) | CC BY 4.0 | Haspelmath, Martin & Tadmor, Uri (eds.) 2009. World Loanword Database. https://wold.clld.org |
| Ewe (short list) | ASJP Database (Lexibank CLDF) | CC BY 4.0 | Wichmann, Holman, Brown, Dryer & Ran (eds.). The ASJP Database. https://asjp.clld.org |
| Arabic pack's font | Noto Sans Arabic (Fontsource), inside the pack | SIL OFL 1.1 | LICENSES\font-noto-sans-arabic.txt |
| Mandarin Chinese, Korean, Ainu (v18) | NorthEuraLex (Lexibank CLDF) | CC BY 4.0 | Dellert, J., Daneyko, T., Münch, A. et al (2020). NorthEuraLex (Version 0.9). Language Resources and Evaluation. https://doi.org/10.1007/s10579-019-09480-6 |
| Mandarin's loanwords + pinyin (v18) | World Loanword Database - WOLD (Lexibank CLDF, forms + borrowings) | CC BY 4.0 | Haspelmath, Martin & Tadmor, Uri (eds.) 2009. World Loanword Database. https://wold.clld.org |
| Okinawan, Amami, Miyako, Yaeyama, Yonaguni (v18) | Lee & Hasegawa Japonic (Lexibank CLDF) | CC BY 4.0 | Lee, Sean and Hasegawa, Toshikazu (2011). Bayesian phylogenetic analysis supports an agricultural origin of Japonic languages. Proceedings of the Royal Society B 278(1725): 3662-3669. https://doi.org/10.1098/rspb.2011.0518 |
| Indonesian (Malay), Malagasy, Hawaiian, Māori, Amis (v18; Tagalog is built in since v21) | Austronesian Basic Vocabulary Database - ABVD (Lexibank CLDF) | CC BY 4.0 | Greenhill, S.J., Blust, R. & Gray, R.D. (2008). The Austronesian Basic Vocabulary Database: From Bioinformatics to Lexomics. Evolutionary Bioinformatics 4: 271-283. |
| Mandarin / Korean packs' fonts (v18) | Noto Sans SC, Noto Sans KR (Fontsource), only the pieces the pack's characters need, inside the pack | SIL OFL 1.1 | LICENSES\font-noto-sans-sc.txt, LICENSES\font-noto-sans-kr.txt |
| Mandarin pinyin (v18, tools only) | pinyin-pro (npm) - tools\make_packs.js writes pinyin with tone marks into the Mandarin pack; not inside the app | MIT | LICENSES\pinyin-pro.txt |
| Kanuri (v19) + its loanwords | World Loanword Database - WOLD (Lexibank CLDF, forms + borrowings; the Kanuri chapter) | CC BY 4.0 | Haspelmath, Martin & Tadmor, Uri (eds.) 2009. World Loanword Database. https://wold.clld.org |
| Efik, Tiv, Izon (Ijaw), Nigerian Fulfulde, Edo (Bini) (v19, short lists) | ASJP Database (Lexibank CLDF) | CC BY 4.0 | Wichmann, Holman, Brown, Dryer & Ran (eds.). The ASJP Database. https://asjp.clld.org |
| Baka, Efe, Bila (Mbuti), Gyele (Bagyeli), Lese (v21, Central African forest peoples, short lists) | ASJP Database (Lexibank CLDF) | CC BY 4.0 | Wichmann, Holman, Brown, Dryer & Ran (eds.). The ASJP Database. https://asjp.clld.org |
| Native American languages (v22): Cherokee, Seneca, Choctaw, Ojibwe, Lakota, Plains Cree, Navajo, Inuktitut, Tlingit, Ket (to compare), Yucatec Maya, K'iche', Ch'orti', Cusco Quechua, Aymara (most short lists) + the ASJP part of Comanche, Hopi, Guaraní | ASJP Database (Lexibank CLDF) | CC BY 4.0 | Wichmann, Holman, Brown, Dryer & Ran (eds.). The ASJP Database. https://asjp.clld.org |
| Hopi, Comanche (v22) | Uto-Aztecan (Greenhill et al. 2022; Lexibank CLDF) | CC BY 4.0 | Greenhill, Simon J., Hannah J. Haynie, Robert M. Ross, Angela M. Chira, Johann-Mattis List, Lyle Campbell, Carlos A. Botero, and Russell D. Gray (2022): A recent northern origin for the Uto-Aztecan family. Leipzig: Max Planck Institute for Evolutionary Anthropology. |
| Yaqui, Q'eqchi', Zinacantán Tzotzil, Otomi, Imbabura Quichua, Mapudungun, Kali'na, Hup, Wichí (v22) + their loanwords | World Loanword Database - WOLD (Lexibank CLDF, forms + borrowings) | CC BY 4.0 | Haspelmath, Martin & Tadmor, Uri (eds.) 2009. World Loanword Database. https://wold.clld.org |
| Paraguayan Guaraní (v22) | TuLeD - Tupían Lexical Database (Lexibank CLDF) | CC BY 4.0 | Gerardi, Fabrício Ferraz, Stanislav Reichert, Carolina Aragon, Johann-Mattis List, and Tim Wientzek (2021): TuLeD. Tupían Lexical Database. Leipzig: Max Planck Institute for Evolutionary Anthropology. https://tular.clld.org/contributions/tuled |

Each pack carries its own sources and citations (Sources → Languages, and reports cite them).
The self test's Romance sample (tools\testpacks\romance_sample.json, v17) is a cut of the same NorthEuraLex + WOLD rows (CC BY 4.0, same citations); it is only put in memory during the self test.
The self test's forest sample (tools\testpacks\forest_sample.json, v21) is the five ASJP lists above, whole (CC BY 4.0, same citation); only put in memory during the self test.
The self test's Americas sample (tools\testpacks\americas_sample.json, v22) is the 27 Native American packs above - the ASJP, Uto-Aztecan and TuLeD lists whole, the WOLD lists cut to the meanings ASJP and the Uto-Aztecan list have + up to 40 Spanish loans each (CC BY 4.0, same citations); only put in memory during the self test.
The self test's Asia sample (tools\testpacks\asia_sample.json, v18) is a cut of the NorthEuraLex, WOLD, Lee & Hasegawa and ABVD rows above (CC BY 4.0, same citations) + two small pieces of Noto Sans SC / KR (OFL); also only in memory during the self test.

