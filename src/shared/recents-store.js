// Storage for Recent impersonations (impersonate-recents), shared by the
// content script and the background service worker (importScripts).
//
// chrome.storage.local.recentImpersonations holds, per Slate host, when an
// Impersonate dialog was last used there and, per dialog scope, the records
// impersonated: { "<host>": { usedAt, lists: { "<scope>": [{ id, name }] } } }.
// Only the record id and name are kept, at most MAX_ENTRIES per list, most
// recent first. Detail lines (Ref, Major...) are fetched from Slate when the
// list is shown and never stored. A host unused for EXPIRE_MS is deleted.
//
// Versions up to 0.1.25 kept { "<host>": { "<scope>": [{ id, name, lines }] } }
// under impersonateRecents, with no cap; sweep() moves that over without the
// lines and removes it.
//
// Every function but sweep() is pure: it returns a new store and leaves its
// argument alone.
(() => {
  const SH = (globalThis.SlateHelper = globalThis.SlateHelper || {});

  const KEY = 'recentImpersonations';
  const OLD_KEY = 'impersonateRecents';
  const MAX_ENTRIES = 30;
  const EXPIRE_MS = 30 * 24 * 60 * 60 * 1000;

  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

  // { id, name } entries only: no other fields, no repeated ids, at most MAX_ENTRIES.
  const cleanList = (list) => {
    const out = [];
    const ids = new Set();
    for (const e of Array.isArray(list) ? list : []) {
      if (out.length === MAX_ENTRIES) break;
      if (!isObject(e) || typeof e.id !== 'string' || !e.id || ids.has(e.id)) continue;
      ids.add(e.id);
      out.push({ id: e.id, name: typeof e.name === 'string' && e.name ? e.name : e.id });
    }
    return out;
  };

  // A valid store from anything: empty lists and hosts are dropped, and a
  // host without a usedAt gets 0, so expire() deletes it.
  const normalize = (store) => {
    const out = {};
    for (const [host, site] of Object.entries(isObject(store) ? store : {})) {
      if (!isObject(site) || !isObject(site.lists)) continue;
      const lists = {};
      for (const [scope, list] of Object.entries(site.lists)) {
        const clean = cleanList(list);
        if (clean.length) lists[scope] = clean;
      }
      if (Object.keys(lists).length) out[host] = { usedAt: Number.isFinite(site.usedAt) ? site.usedAt : 0, lists };
    }
    return out;
  };

  // A copy of the store with one host's lists changed by update(lists).
  const withLists = (store, host, update) => {
    const out = normalize(store);
    const site = out[host] || { usedAt: 0, lists: {} };
    out[host] = { ...site, lists: update({ ...site.lists }) };
    return normalize(out);
  };

  const add = (store, host, scope, entry, now) => {
    const out = withLists(store, host, (lists) => ({
      ...lists,
      [scope]: [{ id: entry.id, name: entry.name }, ...(lists[scope] || []).filter((r) => r.id !== entry.id)],
    }));
    if (out[host]) out[host].usedAt = now;
    return out;
  };

  const remove = (store, host, scope, id) =>
    withLists(store, host, (lists) => ({ ...lists, [scope]: (lists[scope] || []).filter((r) => r.id !== id) }));

  const clear = (store, host, scope) =>
    withLists(store, host, (lists) => {
      delete lists[scope];
      return lists;
    });

  const rename = (store, host, scope, id, name) =>
    withLists(store, host, (lists) => ({
      ...lists,
      [scope]: (lists[scope] || []).map((r) => (r.id === id ? { id, name } : r)),
    }));

  const touch = (store, host, now) => {
    const out = normalize(store);
    if (out[host]) out[host].usedAt = now;
    return out;
  };

  const expire = (store, now) =>
    Object.fromEntries(Object.entries(normalize(store)).filter(([, site]) => now - site.usedAt <= EXPIRE_MS));

  // Old-format data, without the lines, as if each host was last used now.
  const migrate = (old, now) => {
    const out = {};
    for (const [host, lists] of Object.entries(isObject(old) ? old : {})) {
      if (isObject(lists)) out[host] = { usedAt: now, lists };
    }
    return normalize(out);
  };

  // b's lists after a's (a wins on repeated ids), and the later usedAt.
  const merge = (a, b) => {
    const out = normalize(a);
    for (const [host, site] of Object.entries(normalize(b))) {
      const mine = out[host];
      if (!mine) {
        out[host] = site;
        continue;
      }
      for (const [scope, list] of Object.entries(site.lists)) {
        mine.lists[scope] = cleanList([...(mine.lists[scope] || []), ...list]);
      }
      mine.usedAt = Math.max(mine.usedAt, site.usedAt);
    }
    return out;
  };

  /**
   * Moves old-format data over, deletes expired hosts and writes the result
   * if anything changed. Returns the store.
   */
  const sweep = async (storage = chrome.storage.local, now = Date.now()) => {
    const got = await storage.get([KEY, OLD_KEY]);
    let store = normalize(got[KEY]);
    const hasOld = got[OLD_KEY] !== undefined;
    if (hasOld) store = merge(store, migrate(got[OLD_KEY], now));
    store = expire(store, now);
    if (JSON.stringify(store) !== JSON.stringify(got[KEY] ?? {})) {
      if (Object.keys(store).length) await storage.set({ [KEY]: store });
      else await storage.remove(KEY);
    }
    // Last, so data is never lost if the worker stops between the two writes.
    if (hasOld) await storage.remove(OLD_KEY);
    return store;
  };

  SH.recentsStore = { KEY, OLD_KEY, MAX_ENTRIES, EXPIRE_MS, normalize, add, remove, clear, rename, touch, expire, migrate, merge, sweep };
})();
