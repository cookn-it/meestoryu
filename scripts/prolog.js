// MeeStory U - prolog.js: the Tau Prolog engine (like Cay Thieng's).
// Loads the auto-made facts + rules.pl and offers one query helper:  MSU.prolog.query('same_family(hausa, X).')
//
// Where rules.pl comes from:
//   desktop - rules.pl in the data folder (copied there from the built-in one on first run; E can edit it)
//   website - web/data/rules.pl (or the built-in copy when the page is opened from a file)
(function () {
  'use strict';
  const MSU = window.MSU;
  const RULES_FILE = 'rules.pl';
  const CONSULT_OPTS = { url: false, script: false, file: false, html: false, text: true };

  async function defaultRules() {
    if (location.protocol !== 'file:') {
      try {
        const r = await fetch('data/rules.pl', { cache: 'no-store' });
        if (r.ok) return { text: await r.text(), source: 'built-in rules.pl' };
      } catch (e) { /* use the embedded copy */ }
    }
    if (typeof window.MSU_RULES_DEFAULT === 'string') return { text: window.MSU_RULES_DEFAULT, source: 'built-in rules.pl (embedded copy)' };
    throw new Error('rules.pl not found (web\\data\\rules.pl and web\\scripts\\generated\\rules_default.js are both missing - run run.bat)');
  }

  function termText(t) {
    try { return t.toString({ quoted: true }); } catch (e) { return String(t); }
  }
  function errorText(err) {
    try { return window.pl.format_answer(err); } catch (e) { return termText(err); }
  }

  const prolog = {
    ready: false,
    session: null,
    rulesSource: '',
    rulesText: '',
    factsText: '',
    treeText: '',
    clauseCount: 0,
    lastError: null,
    migrated: '',

    init: async function () {
      if (!window.pl || !window.pl.create) throw new Error('Tau Prolog is not loaded (web\\vendor\\tau-prolog\\core.js missing - run run.bat)');
      prolog.ready = false;
      // 1. rules.pl - E's own copy (desktop: data folder; website from v06: browser storage, once saved in the Knowledge Base)
      let rules = null;
      const mine = await MSU.host.readText(RULES_FILE);
      if (mine !== null && mine !== undefined && String(mine).trim()) rules = { text: mine, source: MSU.host.isDesktop ? 'rules.pl in the data folder' : 'rules.pl saved in this browser' };
      if (!rules) {
        rules = await defaultRules();
        if (MSU.host.isDesktop) {
          try { await MSU.host.writeText(RULES_FILE, rules.text); rules.source += ' (copied to the data folder)'; }
          catch (e) { console.warn('[MSU] could not copy rules.pl to the data folder', e); }
        }
      } else {
        // v06: an older copy has no sound rules yet - add the built-in v06 part at the end (E's own lines stay as they are)
        rules.text = await addMissingParts(rules.text);
      }
      prolog.rulesText = rules.text;
      prolog.rulesSource = rules.source + (prolog.migrated ? ' + ' + prolog.migrated : '');
      await prolog.start(prolog.rulesText);
      return prolog;
    },

    // a fresh session: auto-made facts + tree rules + sound classes + the rules text
    start: async function (rulesText) {
      prolog.ready = false;
      prolog.factsText = MSU.facts.toProlog();
      prolog.session = await newSession(rulesText, function (t) { prolog.treeText = t; });
      prolog.rulesText = rulesText;
      prolog.clauseCount = countClauses(rulesText);
      prolog.ready = true;
      MSU.emit('prolog', { ready: true });
      return prolog;
    },

    // v06 Knowledge Base: try the text in a scratch session first; only a text that loads is saved + used.
    // Returns { ok: true } or { ok: false, error }.
    saveRules: async function (text) {
      text = String(text || '');
      try { await newSession(text); }
      catch (e) { return { ok: false, error: String(e && e.message || e) }; }
      try { await MSU.host.writeText(RULES_FILE, text); }
      catch (e) { return { ok: false, error: 'could not save rules.pl: ' + (e && e.message || e) }; }
      prolog.migrated = '';
      prolog.rulesSource = MSU.host.isDesktop ? 'rules.pl in the data folder' : 'rules.pl saved in this browser';
      try { await prolog.start(text); }
      catch (e) { prolog.lastError = String(e && e.message || e); MSU.emit('prolog', { ready: false }); return { ok: false, error: prolog.lastError }; }
      return { ok: true };
    },
    defaultRules: async function () { return (await defaultRules()).text; },
    resetRules: async function () { return prolog.saveRules(await prolog.defaultRules()); },
    // the self test asks questions of a program without touching E's rules: { query(goal) }
    sandbox: async function (text) {
      const s = await newSession(text);
      return { query: function (goal, max) { return runQuery(s, goal, max); }, ask: async function (goal) { return (await runQuery(s, goal, 1)).length > 0; } };
    },

    // v11: a session with ONLY this program (no facts, no rules.pl) and its own step limit - My DNA's walk runs here,
    // so a kit never touches E's rules and is gone when the session is dropped. { query(goal, max), ask(goal) }
    scratch: async function (text, limit) {
      const s = window.pl.create(limit || 200000);
      await consultInto(s, text, 'My DNA walk');
      return { query: function (goal, max) { return runQuery(s, goal, max); }, ask: async function (goal) { return (await runQuery(s, goal, 1)).length > 0; } };
    },

    consult: function (text, label) { return consultInto(prolog.session, text, label); },

    // Ask a question. Returns a list of answers, each { VarName: 'value', ... } ({} = "yes" with no variables).
    query: function (goal, max) {
      if (!prolog.session) return Promise.reject(new Error('the Prolog engine is not started'));
      return runQuery(prolog.session, goal, max);
    },

    // true / false for a yes-no question
    ask: async function (goal) { return (await prolog.query(goal, 1)).length > 0; },
  };


  function consultInto(session, text, label) {
    return new Promise(function (resolve, reject) {
      const opts = Object.assign({}, CONSULT_OPTS, {
        success: function () { resolve(true); },
        error: function (err) { const msg = (label || 'program') + ': ' + errorText(err); if (session === prolog.session) prolog.lastError = msg; reject(new Error(msg)); },
      });
      session.consult(text, opts);
    });
  }
  async function newSession(rulesText, onTreeText) {
    const s = window.pl.create(200000);
    await consultInto(s, MSU.facts.toProlog(), 'auto-made facts');
    // v04: the haplogroup trees - library(msu_trees) looks branches up in trees.js, + parent/2, descends_from/2, depth/2
    if (MSU.trees && MSU.trees.registerProlog()) {
      const t = MSU.trees.prologText();
      if (onTreeText) onTreeText(t);
      await consultInto(s, t, 'tree rules (auto-made)');
    }
    // v06: sound_class(Name, Class) for every sound name
    if (MSU.chance) await consultInto(s, MSU.chance.prologText(), 'sound classes (auto-made)');
    await consultInto(s, rulesText, 'rules.pl');
    return s;
  }
  function runQuery(s, goal, max) {
    max = max || 100;
    goal = String(goal).trim();
    if (goal.slice(-1) !== '.') goal += '.';
    return new Promise(function (resolve, reject) {
      const answers = [];
      s.query(goal, {
        success: function () {
          (function next() {
            s.answer({
              success: function (ans) {
                const row = {};
                const links = ans.links || {};
                Object.keys(links).forEach(function (k) { if (k.charAt(0) !== '_') row[k] = termText(links[k]); });
                answers.push(row);
                if (answers.length >= max) resolve(answers); else next();
              },
              fail: function () { resolve(answers); },
              error: function (err) { reject(new Error(errorText(err))); },
              limit: function () { reject(new Error('the query took too many steps: ' + goal)); },
            });
          })();
        },
        error: function (err) { reject(new Error('bad query ' + goal + ' - ' + errorText(err))); },
      });
    });
  }
  // v06: parts of the built-in rules.pl that an older copy of E's rules.pl does not have yet
  const PARTS = [{ marker: '% ==== MeeStory U v06: sound rules ====', has: /sound_rule\s*\(/, name: 'v06 sound rules added' }];
  async function addMissingParts(text) {
    prolog.migrated = '';
    let def = null;
    const added = [];
    for (const part of PARTS) {
      if (text.indexOf(part.marker) >= 0 || part.has.test(text)) continue;
      if (def === null) { try { def = (await defaultRules()).text; } catch (e) { def = ''; } }
      const at = def.indexOf(part.marker);
      if (at < 0) continue;
      const nextAt = def.indexOf('% ==== ', at + part.marker.length);
      const chunk = def.slice(at, nextAt < 0 ? def.length : nextAt).trim();
      text = text.replace(/\s*$/, '') + '\n\n' + chunk + '\n';
      added.push(part.name);
    }
    if (added.length) {
      prolog.migrated = added.join(', ');
      try { await MSU.host.writeText(RULES_FILE, text); }
      catch (e) { console.warn('[MSU] could not write the updated rules.pl', e); prolog.migrated += ' (not saved: ' + (e && e.message || e) + ')'; }
    }
    return text;
  }

  // Rough count of clauses (lines ending a clause with '.') ignoring comments and directives.
  function countClauses(text) {
    let n = 0;
    text.split(/\r?\n/).forEach(function (line) {
      const l = line.replace(/%.*$/, '').trim();
      if (l && !l.startsWith(':-') && /\.\s*$/.test(l)) n++;
    });
    return n;
  }

  MSU.prolog = prolog;
})();
