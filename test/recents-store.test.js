import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadScripts } from './helpers/load.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 8);
const HOST = 'slate.example.edu';

let RS;
beforeEach(() => {
  delete globalThis.SlateHelper;
  loadScripts('src/shared/recents-store.js');
  RS = globalThis.SlateHelper.recentsStore;
});

const entries = (n, prefix = 'r') => Array.from({ length: n }, (_, i) => ({ id: `${prefix}-${i}`, name: `Name ${i}` }));

// An in-memory chrome.storage.local area.
const storageWith = (data) => ({
  data: structuredClone(data),
  async get(keys) {
    return Object.fromEntries(keys.filter((k) => k in this.data).map((k) => [k, structuredClone(this.data[k])]));
  },
  set: vi.fn(async function (items) { Object.assign(this.data, structuredClone(items)); }),
  remove: vi.fn(async function (key) { delete this.data[key]; }),
});

describe('recents store', () => {
  it('keeps only id and name, at most 30 per list, and drops empty lists and hosts', () => {
    const store = {
      [HOST]: { usedAt: NOW, lists: { person: [...entries(35)].map((e) => ({ ...e, lines: ['Ref: 1', 'Birthdate: 01/02/2003'], extra: 1 })), application: [] } },
      'empty.example.edu': { usedAt: NOW, lists: {} },
    };
    const out = RS.normalize(store);
    expect(Object.keys(out)).toEqual([HOST]);
    expect(Object.keys(out[HOST].lists)).toEqual(['person']);
    expect(out[HOST].lists.person).toHaveLength(30);
    expect(out[HOST].lists.person[0]).toEqual({ id: 'r-0', name: 'Name 0' });
    expect(store[HOST].lists.person).toHaveLength(35); // left alone
  });

  it('adds a record first, moves a repeated one to the top, caps at 30 and sets usedAt', () => {
    let store = { [HOST]: { usedAt: 1, lists: { person: entries(30) } } };
    store = RS.add(store, HOST, 'person', { id: 'new', name: 'New' }, NOW);
    expect(store[HOST].usedAt).toBe(NOW);
    expect(store[HOST].lists.person).toHaveLength(30);
    expect(store[HOST].lists.person[0]).toEqual({ id: 'new', name: 'New' });
    expect(store[HOST].lists.person.at(-1).id).toBe('r-28');

    store = RS.add(store, HOST, 'person', { id: 'r-5', name: 'Name 5' }, NOW + 1);
    expect(store[HOST].lists.person.map((r) => r.id).slice(0, 3)).toEqual(['r-5', 'new', 'r-0']);
    expect(store[HOST].lists.person.filter((r) => r.id === 'r-5')).toHaveLength(1);
  });

  it('adds to a host and scope it has no list for yet', () => {
    const store = RS.add({}, HOST, 'person', { id: 'a', name: 'A' }, NOW);
    expect(store).toEqual({ [HOST]: { usedAt: NOW, lists: { person: [{ id: 'a', name: 'A' }] } } });
  });

  it('removes, clears and renames without touching usedAt or other lists', () => {
    const store = { [HOST]: { usedAt: 7, lists: { person: entries(2), application: entries(1, 'app') } } };
    expect(RS.remove(store, HOST, 'person', 'r-0')[HOST]).toEqual({ usedAt: 7, lists: { person: [{ id: 'r-1', name: 'Name 1' }], application: [{ id: 'app-0', name: 'Name 0' }] } });
    expect(RS.clear(store, HOST, 'person')[HOST]).toEqual({ usedAt: 7, lists: { application: [{ id: 'app-0', name: 'Name 0' }] } });
    expect(RS.clear(RS.clear(store, HOST, 'person'), HOST, 'application')).toEqual({});
    expect(RS.rename(store, HOST, 'person', 'r-1', 'New name')[HOST].lists.person).toEqual([{ id: 'r-0', name: 'Name 0' }, { id: 'r-1', name: 'New name' }]);
  });

  it('expires a host more than 30 days after its last use', () => {
    const site = (usedAt) => ({ usedAt, lists: { person: entries(1) } });
    const store = { a: site(NOW - 30 * DAY), b: site(NOW - 30 * DAY - 1), c: { lists: { person: entries(1) } } };
    expect(Object.keys(RS.expire(store, NOW))).toEqual(['a']);
  });

  it('moves the old format over without detail lines, as used now', () => {
    const old = { [HOST]: { person: entries(40).map((e) => ({ ...e, lines: ['Ref: 1'] })) } };
    const out = RS.migrate(old, NOW);
    expect(out[HOST].usedAt).toBe(NOW);
    expect(out[HOST].lists.person).toHaveLength(30);
    expect(JSON.stringify(out)).not.toContain('lines');
  });

  describe('sweep', () => {
    it('migrates old data, removes the old key and keeps newer records first', async () => {
      const storage = storageWith({
        impersonateRecents: { [HOST]: { person: [{ id: 'old', name: 'Old', lines: ['Birthdate: 01/02/2003'] }, { id: 'both', name: 'Both', lines: [] }] }, 'other.example.edu': { person: [{ id: 'x', name: 'X', lines: [] }] } },
        recentImpersonations: { [HOST]: { usedAt: NOW - DAY, lists: { person: [{ id: 'both', name: 'Both' }, { id: 'new', name: 'New' }] } } },
      });
      const store = await RS.sweep(storage, NOW);
      expect(storage.data.impersonateRecents).toBeUndefined();
      expect(storage.data.recentImpersonations).toEqual(store);
      expect(store[HOST]).toEqual({ usedAt: NOW, lists: { person: [{ id: 'both', name: 'Both' }, { id: 'new', name: 'New' }, { id: 'old', name: 'Old' }] } });
      expect(store['other.example.edu'].usedAt).toBe(NOW);
      expect(JSON.stringify(storage.data)).not.toContain('Birthdate');
    });

    it('deletes expired hosts and the key once nothing is left', async () => {
      const storage = storageWith({ recentImpersonations: { [HOST]: { usedAt: NOW - 31 * DAY, lists: { person: entries(1) } } } });
      expect(await RS.sweep(storage, NOW)).toEqual({});
      expect(storage.data).toEqual({});
    });

    it('writes nothing when nothing changed', async () => {
      const storage = storageWith({ recentImpersonations: { [HOST]: { usedAt: NOW, lists: { person: entries(1) } } } });
      await RS.sweep(storage, NOW);
      expect(storage.set).not.toHaveBeenCalled();
      expect(storage.remove).not.toHaveBeenCalled();
    });
  });
});
