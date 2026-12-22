import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, loadScripts, sleep } from './helpers/load.js';

const body = readFileSync(resolve(ROOT, 'src/options/options.html'), 'utf8').match(/<body>([\s\S]*)<\/body>/)[1]
  .replace(/<script[\s\S]*?<\/script>/g, '');

const SAVED = {
  features: { 'instance-badge': false, 'source-docs.view': 'verbose', 'source-color-picker.size': 14 },
  siteOverrides: { 'apply.school.edu': 'on' },
  debug: true,
};

let stored;
let exported; // the last file Export built

// Opens the Settings page against a stubbed chrome.storage.sync.
const open = () => {
  document.body.innerHTML = body;
  stored = structuredClone(SAVED);
  globalThis.chrome = {
    runtime: { getManifest: () => ({ version: '0.1.27' }) },
    storage: {
      sync: {
        get: vi.fn(async (defaults) => ({ ...defaults, ...structuredClone(stored) })),
        set: vi.fn(async (values) => Object.assign(stored, structuredClone(values))),
      },
    },
  };
  URL.createObjectURL = vi.fn((blob) => { exported = blob; return 'blob:settings'; });
  URL.revokeObjectURL = vi.fn();
  loadScripts('src/options/options.js');
};

const exportFile = async () => {
  document.getElementById('export').click();
  await sleep(0);
  return exported.text();
};

const pick = async (text, name = 'slate-helper-settings.json') => {
  const input = document.getElementById('import-file');
  Object.defineProperty(input, 'files', { configurable: true, value: [new File([text], name)] });
  input.dispatchEvent(new Event('change'));
  await sleep(0);
  await sleep(0);
};

const confirmImport = async () => {
  document.getElementById('import-confirm').click();
  await sleep(0);
};

const result = () => document.getElementById('import-result');

describe('settings page', () => {
  beforeEach(() => {
    HTMLAnchorElement.prototype.click = vi.fn(); // jsdom can't download
    open();
  });

  it('exports features and site choices, without debug', async () => {
    const file = JSON.parse(await exportFile());
    expect(file).toMatchObject({ app: 'slate-helper', version: '0.1.27' });
    expect(file.settings).toEqual({ features: SAVED.features, siteOverrides: SAVED.siteOverrides });
  });

  it('imports an exported file only once confirmed, keeping debug', async () => {
    const text = await exportFile();
    stored = { features: { 'instance-badge': true }, siteOverrides: {}, debug: true };

    await pick(text);
    expect(document.getElementById('import-review').hidden).toBe(false);
    expect(chrome.storage.sync.set).not.toHaveBeenCalled();

    await confirmImport();
    expect(stored).toEqual(SAVED);
    expect(result().classList.contains('error')).toBe(false);
  });

  it('writes nothing when the import is cancelled', async () => {
    const text = await exportFile();
    await pick(text);
    expect(document.getElementById('import').hidden).toBe(true); // one button per step
    document.getElementById('import-cancel').click();
    expect(document.getElementById('import-review').hidden).toBe(true);
    expect(document.getElementById('import').hidden).toBe(false);
    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
  });

  it.each([
    ['not JSON', 'not json'],
    ['another app', JSON.stringify({ app: 'other', settings: {} })],
    ['a bad feature value', JSON.stringify({ app: 'slate-helper', settings: { features: { a: { nested: true } } } })],
    ['a bad site choice', JSON.stringify({ app: 'slate-helper', settings: { siteOverrides: { 'x.edu': 'maybe' } } })],
  ])('refuses a file with %s and writes nothing', async (_, text) => {
    await pick(text);
    expect(document.getElementById('import-review').hidden).toBe(true);
    expect(result().classList.contains('error')).toBe(true);
    expect(result().textContent).not.toBe('');
    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
  });

  it('shows an error when storage refuses the import', async () => {
    const text = await exportFile();
    await pick(text);
    chrome.storage.sync.set.mockRejectedValueOnce(new Error('QUOTA_BYTES_PER_ITEM quota exceeded'));
    await confirmImport();
    expect(result().classList.contains('error')).toBe(true);
  });
});
