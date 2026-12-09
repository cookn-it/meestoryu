// MeeStory U - store.js: E's own research (notes, word claims, saved views, tags ...).
// Same API on desktop and website:
//   desktop - JSON files in the data folder:  research\<space>.json
//   website - IndexedDB (through MSU.host, which keeps "research/..." files there)
// One "space" = one project file. The app uses "main"; the self test uses its own spaces and deletes them.
//
//   const s = MSU.store.main;
//   await s.put('notes', { text: 'Yoruba ìtàn' })   -> the saved record (gets id, created, updated)
//   await s.get('notes', id) / s.list('notes') / s.remove('notes', id) / s.counts()
//   const text = await s.exportText();  await s.importText(text)  -> { added, replaced, skipped }
(function () {
  'use strict';
  const MSU = window.MSU;
  const FORMAT = 'meestory-project';
  const FORMAT_VERSION = 1;
  // What the later versions keep here (v05 claims, v12 notebook + views + activity days, v14 your own events). Unknown kinds are kept too.
  const KINDS = ['notes', 'claims', 'views', 'activity', 'events'];

  function fileOf(space) { return 'research/' + space + '.json'; }
  function newId(kind) {
    const r = Math.random().toString(36).slice(2, 8);
    return kind.slice(0, 1) + Date.now().toString(36) + r;
  }

  function Space(name) {
    if (!/^[a-z0-9_-]{1,40}$/.test(name)) throw new Error('bad project space name: ' + name);
    this.name = name;
    this.doc = null;       // { format, formatVersion, space, kinds: { kind: { id: record } } }
    this.queue = Promise.resolve(); // writes happen one after another
  }

  Space.prototype.load = async function () {
    if (this.doc) return this.doc;
    let doc = null;
    const text = await MSU.host.readText(fileOf(this.name));
    if (text) {
      try { doc = JSON.parse(text); } catch (e) { throw new Error(fileOf(this.name) + ' is damaged: ' + e.message); }
    }
    if (!doc || doc.format !== FORMAT) doc = { format: FORMAT, formatVersion: FORMAT_VERSION, space: this.name, kinds: {} };
    if (!doc.kinds) doc.kinds = {};
    this.doc = doc;
    return doc;
  };
  Space.prototype.save = function () {
    const self = this;
    const run = async function () {
      self.doc.saved = new Date().toISOString();
      await MSU.host.writeText(fileOf(self.name), JSON.stringify(self.doc, null, 1));
    };
    this.queue = this.queue.then(run, run);
    return this.queue;
  };
  Space.prototype.kind = async function (kind) {
    if (!/^[a-z][a-z0-9_]{0,30}$/.test(kind)) throw new Error('bad kind: ' + kind);
    const doc = await this.load();
    return doc.kinds[kind] || (doc.kinds[kind] = {});
  };

  Space.prototype.put = async function (kind, rec) {
    const k = await this.kind(kind);
    const r = Object.assign({}, rec);
    const now = new Date().toISOString();
    if (!r.id) r.id = newId(kind);
    r.id = String(r.id);
    if (!r.created) r.created = (k[r.id] && k[r.id].created) || now;
    r.updated = now;
    k[r.id] = r;
    await this.save();
    MSU.emit('store', { space: this.name, kind: kind, id: r.id, action: 'put' });
    return r;
  };
  Space.prototype.get = async function (kind, id) { const k = await this.kind(kind); return k[id] ? Object.assign({}, k[id]) : null; };
  Space.prototype.list = async function (kind) {
    const k = await this.kind(kind);
    return Object.keys(k).map(function (id) { return Object.assign({}, k[id]); })
      .sort(function (a, b) { return String(a.created).localeCompare(String(b.created)); });
  };
  Space.prototype.remove = async function (kind, id) {
    const k = await this.kind(kind);
    if (!k[id]) return false;
    delete k[id];
    await this.save();
    MSU.emit('store', { space: this.name, kind: kind, id: id, action: 'remove' });
    return true;
  };
  Space.prototype.counts = async function () {
    const doc = await this.load();
    const out = {};
    KINDS.concat(Object.keys(doc.kinds)).forEach(function (k) { out[k] = Object.keys(doc.kinds[k] || {}).length; });
    return out;
  };
  // Delete the whole project file (the self test cleans up with this).
  Space.prototype.destroy = async function () {
    await this.queue.catch(function () { /* ignore */ });
    this.doc = null;
    return await MSU.host.deleteText(fileOf(this.name));
  };

  // ---- Export / Import (.meestory.json) ----
  Space.prototype.exportText = async function () {
    const doc = await this.load();
    const collections = {};
    Object.keys(doc.kinds).forEach(function (k) {
      collections[k] = Object.keys(doc.kinds[k]).map(function (id) { return doc.kinds[k][id]; });
    });
    return JSON.stringify({
      format: FORMAT, formatVersion: FORMAT_VERSION, app: MSU.fullName, exported: new Date().toISOString(),
      space: this.name, scope: MSU.scope ? MSU.scope.get() : null, collections: collections,
    }, null, 1);
  };
  // Merge: a record with the same id is replaced by the imported one (newer "updated" wins only if mode = 'newer').
  Space.prototype.importText = async function (text, mode) {
    let j;
    try { j = JSON.parse(text); } catch (e) { throw new Error('this is not a MeeStory U project file (not JSON)'); }
    if (!j || j.format !== FORMAT || typeof j.collections !== 'object') throw new Error('this is not a MeeStory U project file (.meestory.json)');
    if (j.formatVersion > FORMAT_VERSION) throw new Error('this project file is from a newer MeeStory U - update the app first');
    const doc = await this.load();
    const res = { added: 0, replaced: 0, skipped: 0 };
    Object.keys(j.collections).forEach(function (kind) {
      const list = j.collections[kind];
      if (!/^[a-z][a-z0-9_]{0,30}$/.test(kind) || !Array.isArray(list)) { res.skipped += Array.isArray(list) ? list.length : 1; return; }
      const k = doc.kinds[kind] || (doc.kinds[kind] = {});
      list.forEach(function (rec) {
        if (!rec || typeof rec !== 'object' || !rec.id) { res.skipped++; return; }
        const id = String(rec.id);
        if (k[id]) {
          if (mode === 'newer' && String(k[id].updated || '') > String(rec.updated || '')) { res.skipped++; return; }
          res.replaced++;
        } else res.added++;
        k[id] = Object.assign({}, rec, { id: id });
      });
    });
    await this.save();
    MSU.emit('store', { space: this.name, action: 'import' });
    return res;
  };

  const spaces = {};
  MSU.store = {
    FORMAT: FORMAT,
    KINDS: KINDS,
    space: function (name) { return spaces[name] || (spaces[name] = new Space(name)); },
    get main() { return MSU.store.space('main'); },
    exportName: function () {
      const d = new Date();
      return 'meestoryu_project_' + d.getFullYear() + '-' + MSU.pad2(d.getMonth() + 1) + '-' + MSU.pad2(d.getDate()) + '.meestory.json';
    },
  };
})();
