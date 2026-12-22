import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadScripts } from './helpers/load.js';

// Loads the feature against a stubbed chrome.* and returns it. whatsNew is
// what background.js stored after an update.
const load = ({ installed = '0.2.0', whatsNew } = {}) => {
  globalThis.chrome = {
    runtime: { getManifest: () => ({ version: installed }) },
    storage: {
      local: {
        get: vi.fn(async () => ({ whatsNew })),
        remove: vi.fn(async () => {}),
      },
    },
  };
  delete globalThis.SlateHelper;
  loadScripts('src/content/core.js', 'src/content/features/update-toast.js');
  return globalThis.SlateHelper.features.find((f) => f.id === 'update-toast');
};

const toast = () => document.getElementById('slate-helper-update-toast');

describe("what's new note", () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('links to the release notes of the version just installed', async () => {
    await load({ whatsNew: '0.2.0' }).init();
    expect(toast().querySelector('a').href).toBe(`${globalThis.SlateHelper.RELEASE_NOTES_URL}0.2.0`);
  });

  it('shows nothing without an update, or for an older one', async () => {
    await load().init();
    expect(toast()).toBeNull();
    await load({ whatsNew: '0.1.0' }).init();
    expect(toast()).toBeNull();
  });

  it.each([
    ['closed', () => toast().querySelector('button').click()],
    ['followed', () => toast().querySelector('a').click()],
  ])('is shown once: forgotten when %s', async (_, act) => {
    await load({ whatsNew: '0.2.0' }).init();
    act();
    expect(toast()).toBeNull();
    expect(chrome.storage.local.remove).toHaveBeenCalledWith('whatsNew');
  });
});
