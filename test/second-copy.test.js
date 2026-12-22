import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadScripts, sleep } from './helpers/load.js';

// Runs the isolated world on a Slate admin page. store: whether this copy is a
// Web Store install (its manifest has update_url).
const run = async ({ store = true, local = {} } = {}) => {
  globalThis.chrome = {
    storage: {
      sync: { get: vi.fn(async (defaults) => defaults), set: vi.fn(async () => {}) },
      local: { get: vi.fn(async () => local), set: vi.fn(async () => {}) },
    },
    runtime: {
      getManifest: () => (store ? { version: '1.0.0', update_url: 'https://clients2.google.com/service/update2/crx' } : { version: '1.0.0' }),
      onMessage: { addListener: vi.fn() },
      sendMessage: vi.fn(async () => {}),
    },
  };
  delete globalThis.SlateHelper;
  loadScripts('src/content/core.js', 'src/content/detect.js', 'src/content/features/second-copy.js',
    'src/content/page-features.js', 'src/content/main.js');
  await sleep(0);
  await sleep(0);
  await sleep(0);
};

// What an older copy does when it switches on (main.js's handoff).
const otherCopyActivates = async () => {
  document.documentElement.setAttribute('data-slate-helper-config', '{}');
  document.dispatchEvent(new CustomEvent('slate-helper:activate'));
  await sleep(0);
};

const note = () => document.getElementById('slate-helper-second-copy');

describe('second copy warning', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-slate-helper-config');
    document.documentElement.setAttribute('data-slate-helper-fw', '1');
    history.replaceState(null, '', '/manage/');
  });

  it('stays quiet when this is the only copy', async () => {
    await run();
    expect(note()).toBeNull();
  });

  it('notices a copy that switched on first', async () => {
    document.documentElement.setAttribute('data-slate-helper-config', '{}');
    await run();
    expect(note()).not.toBeNull();
  });

  it('notices a copy that switches on later', async () => {
    await run();
    await otherCopyActivates();
    expect(note()).not.toBeNull();
  });

  it('opens the extensions page through the background', async () => {
    await run();
    await otherCopyActivates();
    note().querySelector('button').click();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ type: 'slate-helper:open-extensions' });
  });

  it('is never shown by an unpacked copy, so developers can run both', async () => {
    await run({ store: false });
    await otherCopyActivates();
    expect(note()).toBeNull();
  });

  it('hides for a day after Not now', async () => {
    await run();
    await otherCopyActivates();
    note().querySelector('.slate-helper-later').click();
    expect(note()).toBeNull();
    const [[saved]] = chrome.storage.local.set.mock.calls;
    expect(saved.otherCopySnoozedUntil).toBeGreaterThan(Date.now());

    document.documentElement.removeAttribute('data-slate-helper-config');
    await run({ local: saved });
    await otherCopyActivates();
    expect(note()).toBeNull();
  });
});
