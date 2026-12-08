import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadScripts, sleep } from './helpers/load.js';

const HOST = 'slate.example.edu';
const KEY = 'recentImpersonations';
const DAY_AGO = Date.now() - 24 * 60 * 60 * 1000;
const SERVICE = '/manage/service/lookup?type=ap&q=';

// In-memory chrome.storage.local, shared by every feature instance in a test.
let stored;
const stubChrome = () => {
  globalThis.chrome = {
    storage: {
      local: {
        get: vi.fn(async (keys) => Object.fromEntries([keys].flat().filter((k) => k in stored).map((k) => [k, structuredClone(stored[k])]))),
        set: vi.fn(async (items) => { Object.assign(stored, structuredClone(items)); }),
        remove: vi.fn(async (key) => { delete stored[key]; }),
      },
    },
  };
};

// Slate's lookup service: the items it returns for each searched name.
let lookupResults;
const stubFetch = () => {
  lookupResults = {};
  globalThis.fetch = vi.fn(async (url) => {
    const q = new URL(url).searchParams.get('q');
    if (q === 'Fails') throw new Error('network');
    return { ok: true, json: async () => ({ item: lookupResults[q] || [] }) };
  });
};
const searched = () => fetch.mock.calls.map(([url]) => new URL(url).searchParams.get('q'));

// A Slate-like Impersonate dialog with its lookup dropdown (appended to body).
// Picking an item writes its id into the hidden input on mousedown, the way
// Slate's Suggest does, without firing any events.
const setup = ({ scope = 'person', service = SERVICE } = {}) => {
  const script = service ? `<script>new Suggest({ input: $('#record_suggest'), service: '${service}', collections: ['Applicants'] });</script>` : '';
  document.body.innerHTML = `
    <div class="dialog" aria-label="Impersonate">
      <form>
        <div class="content"><table><tr><th>Record</th><td>
          <input type="hidden" id="record" name="record" value="">
          <input type="text" id="record_suggest">
          <input type="hidden" name="type" value="${scope}">
          ${script}
        </td></tr></table></div>
        <div class="action">
          <button type="button" class="default">Impersonate</button>
          <button type="button">Cancel</button>
        </div>
      </form>
    </div>
    <div class="suggest">
      <div class="suggest_item" data-id="id-zoe"><div class="suggest_name">Test, <b>Zoe</b></div><div class="suggest_data">Ref: 111<br>Major: Biology, Term: Fall 2026 (RD)</div></div>
      <div class="suggest_item" data-id="id-max"><div class="suggest_name">Test, Max</div><div class="suggest_data">Ref: 222</div></div>
    </div>`;
  const record = document.getElementById('record');
  const lookup = document.getElementById('record_suggest');
  for (const item of document.querySelectorAll('.suggest_item')) {
    item.addEventListener('mousedown', () => {
      record.value = item.dataset.id;
      lookup.value = item.querySelector('.suggest_name').textContent;
    });
  }
  return { record, lookup };
};

const start = async (...ids) => {
  delete globalThis.SlateHelper;
  loadScripts('src/content/core.js', 'src/shared/recents-store.js', 'src/content/features/impersonate-pick.js', 'src/content/features/impersonate-recents.js');
  for (const id of ids) await globalThis.SlateHelper.features.find((f) => f.id === id).init({ host: HOST });
  await sleep(50); // let the DOM watcher run and lookups answer
};

const mousedown = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
const item = (id) => document.querySelector(`.suggest_item[data-id="${id}"]`);
const impersonate = () => document.querySelector('.action .default').click();
const rows = () => [...document.querySelectorAll('.slate-helper-recents-row')];
const names = () => rows().map((r) => r.querySelector('.slate-helper-recents-name').textContent);
const detailTexts = () => rows().map((r) => r.querySelector('.slate-helper-recents-detail').textContent);
const list = (scope = 'person') => stored[KEY]?.[HOST]?.lists[scope];
const saved = (entries, usedAt = Date.now()) => ({ [HOST]: { usedAt, lists: { person: entries } } });

const impersonateRecord = async (id) => {
  mousedown(item(id));
  impersonate();
  await sleep(0);
};

describe('recent impersonations', () => {
  beforeEach(() => {
    stored = {};
    stubChrome();
    stubFetch();
  });

  it('remembers only the id and name of impersonated records, most recent first', async () => {
    setup();
    await start('impersonate-recents');
    expect(document.querySelector('.slate-helper-recents').hidden).toBe(true);

    await impersonateRecord('id-zoe');
    await impersonateRecord('id-max');
    await impersonateRecord('id-zoe');

    expect(list()).toEqual([{ id: 'id-zoe', name: 'Test, Zoe' }, { id: 'id-max', name: 'Test, Max' }]);
    expect(JSON.stringify(stored)).not.toContain('Ref');
    expect(document.querySelector('.slate-helper-recents').hidden).toBe(false);
    expect(names()).toEqual(['Test, Zoe', 'Test, Max']);
    // Seen in the dropdown on this page, so shown without asking Slate.
    expect(detailTexts()).toEqual(['Ref: 111 · Major: Biology, Term: Fall 2026 (RD)', 'Ref: 222']);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps the 30 most recent records', async () => {
    const older = Array.from({ length: 30 }, (_, i) => ({ id: `old-${i}`, name: `Old ${i}` }));
    stored[KEY] = saved(older);
    setup();
    await start('impersonate-recents');
    expect(rows()).toHaveLength(30);

    await impersonateRecord('id-max');

    expect(list().map((r) => r.id)).toEqual(['id-max', ...older.slice(0, 29).map((r) => r.id)]);
    expect(rows()).toHaveLength(30);
  });

  it('fills in details from the lookup result with the stored id', async () => {
    stored[KEY] = saved([{ id: 'id-ann', name: 'Test, Ann' }]);
    lookupResults['Test, Ann'] = [
      { id: 'someone-else', name: 'Test, Annine', data: 'Ref: 999' },
      { id: 'id-ann', name: '<b>Test</b>, Ann', data: 'Ref: 222<br />Major: Chemistry, Term: Fall 2026 (RD)' },
    ];
    setup();
    await start('impersonate-recents');

    expect(searched()).toEqual(['Test, Ann']);
    expect(new URL(fetch.mock.calls[0][0]).pathname).toBe('/manage/service/lookup');
    expect(fetch.mock.calls[0][1].credentials).toBe('same-origin');
    expect(detailTexts()).toEqual(['Ref: 222 · Major: Chemistry, Term: Fall 2026 (RD)']);
    expect(rows()[0].querySelector('.slate-helper-recents-pick').title).toBe('Test, Ann\nRef: 222\nMajor: Chemistry, Term: Fall 2026 (RD)');
    expect(JSON.stringify(stored)).not.toContain('Ref');
  });

  it('shows only the name when the lookup has no such record, fails or has no service', async () => {
    stored[KEY] = saved([{ id: 'gone', name: 'Not found' }, { id: 'err', name: 'Fails' }]);
    lookupResults['Not found'] = [{ id: 'other', name: 'Not found', data: 'Ref: 1' }];
    setup();
    await start('impersonate-recents');
    expect(names()).toEqual(['Not found', 'Fails']);
    expect(detailTexts()).toEqual(['', '']);

    stored[KEY] = saved([{ id: 'no-service', name: 'No service' }]);
    setup({ service: null });
    await start('impersonate-recents');
    expect(names()).toEqual(['No service']);
    expect(searched()).not.toContain('No service');
  });

  it('never asks another origin', async () => {
    stored[KEY] = saved([{ id: 'x', name: 'Elsewhere' }]);
    setup({ service: 'https://evil.example.com/lookup?q=' });
    await start('impersonate-recents');
    expect(searched()).not.toContain('Elsewhere');
  });

  it('shows the lookup result as text only', async () => {
    stored[KEY] = saved([{ id: 'x', name: 'Html' }]);
    lookupResults.Html = [{ id: 'x', name: 'Html', data: '<img src="x" onerror="window.__pwned = 1">Ref: 1<br><script>window.__pwned = 1</script>' }];
    setup();
    await start('impersonate-recents');
    expect(detailTexts()).toEqual(['Ref: 1 · window.__pwned = 1']);
    expect(document.querySelector('.slate-helper-recents img, .slate-helper-recents script')).toBeNull();
    expect(window.__pwned).toBeUndefined();
  });

  it('shows and keeps the name Slate now gives a record', async () => {
    stored[KEY] = saved([{ id: 'id-ann', name: 'Test, Ann' }]);
    lookupResults['Test, Ann'] = [{ id: 'id-ann', name: 'Test, <b>Ann</b> J', data: 'Ref: 222' }];
    setup();
    await start('impersonate-recents');
    expect(names()).toEqual(['Test, Ann J']);
    expect(list()).toEqual([{ id: 'id-ann', name: 'Test, Ann J' }]);
  });

  it('fills the dialog with a recent record when it is clicked, and counts that as use', async () => {
    stored[KEY] = saved([{ id: 'id-max', name: 'Test, Max' }], DAY_AGO);
    const { record, lookup } = setup();
    await start('impersonate-recents');

    rows()[0].querySelector('.slate-helper-recents-pick').click();

    expect(record.value).toBe('id-max');
    expect(lookup.value).toBe('Test, Max');
    expect(stored[KEY][HOST].usedAt).toBeGreaterThan(DAY_AGO);
  });

  it('counts Impersonate as use', async () => {
    stored[KEY] = saved([{ id: 'a', name: 'A' }], DAY_AGO);
    setup();
    await start('impersonate-recents');
    await impersonateRecord('id-max');
    expect(stored[KEY][HOST].usedAt).toBeGreaterThan(DAY_AGO);
  });

  it('only offers records from this instance and this dialog scope', async () => {
    const entry = (id) => [{ id, name: id }];
    const usedAt = Date.now();
    stored[KEY] = {
      [HOST]: { usedAt, lists: { person: entry('mine'), application: entry('other-scope') } },
      'other.example.edu': { usedAt, lists: { person: entry('other-host') } },
    };
    setup();
    await start('impersonate-recents');
    expect(names()).toEqual(['mine']);

    // A fresh start per dialog: earlier tests' instances still watch the DOM.
    setup({ scope: 'application' });
    await start('impersonate-recents');
    expect(names()).toEqual(['other-scope']);
  });

  it('removes a record from the list', async () => {
    stored[KEY] = saved([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    setup();
    await start('impersonate-recents');

    rows()[0].querySelector('.slate-helper-recents-remove').click();
    await sleep(0);

    expect(list().map((r) => r.id)).toEqual(['b']);
    expect(names()).toEqual(['B']);
  });

  it('clears the list of this dialog scope only', async () => {
    const usedAt = Date.now();
    stored[KEY] = { [HOST]: { usedAt, lists: { person: [{ id: 'a', name: 'A' }], application: [{ id: 'b', name: 'B' }] } } };
    setup();
    await start('impersonate-recents');

    document.querySelector('.slate-helper-recents-clear').click();
    await sleep(0);

    expect(stored[KEY][HOST].lists).toEqual({ application: [{ id: 'b', name: 'B' }] });
    expect(document.querySelector('.slate-helper-recents').hidden).toBe(true);
  });

  it('drops details saved by older versions and forgets instances unused for 30 days', async () => {
    stored.impersonateRecents = { [HOST]: { person: [{ id: 'a', name: 'A', lines: ['Ref: 1', 'Birthdate: 01/02/2003'] }] } };
    stored[KEY] = { 'stale.example.edu': { usedAt: Date.now() - 31 * 24 * 60 * 60 * 1000, lists: { person: [{ id: 'z', name: 'Z' }] } } };
    setup();
    await start('impersonate-recents');

    expect(stored).toEqual({ [KEY]: { [HOST]: { usedAt: expect.any(Number), lists: { person: [{ id: 'a', name: 'A' }] } } } });
    expect(names()).toEqual(['A']);
  });

  it('impersonates a clicked recent right away with Impersonate on pick', async () => {
    stored[KEY] = saved([{ id: 'id-max', name: 'Test, Max' }]);
    setup();
    const submit = vi.fn();
    document.querySelector('.action .default').addEventListener('click', submit);
    await start('impersonate-pick', 'impersonate-recents');

    rows()[0].querySelector('.slate-helper-recents-pick').click();
    await sleep(0);

    expect(submit).toHaveBeenCalledTimes(1);
  });
});
