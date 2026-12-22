// The Settings page: export your settings to a file and import them again, so
// they can move to another copy of the extension (a new install has a new
// extension ID, and chrome.storage.sync belongs to the ID). Only the synced
// settings travel: features and siteOverrides. debug is a developer flag, and
// recent impersonations (chrome.storage.local) hold student names and IDs.
(() => {
  const $ = (id) => document.getElementById(id);
  const APP = 'slate-helper';
  const FILE_NAME = 'slate-helper-settings.json';
  const DEFAULTS = { siteOverrides: {}, features: {} };
  // '<feature>' or '<feature>.<option>' (SH.optionKey in core.js).
  const FEATURE_KEY = /^[\w-]+(\.[\w-]+)?$/;

  const version = chrome.runtime.getManifest().version;

  const isObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  /** The file's contents for the given stored settings. */
  const buildExport = ({ features, siteOverrides }, now = new Date()) => ({
    app: APP,
    version,
    exportedAt: now.toISOString(),
    settings: { features, siteOverrides },
  });

  /**
   * The settings in an exported file's text, checked: { settings, version,
   * exportedAt }. Throws an Error whose message says what's wrong.
   */
  const parseImport = (text) => {
    let file;
    try {
      file = JSON.parse(text);
    } catch {
      throw new Error("This file isn't a Waybetter Slate Helper settings file (it isn't valid JSON).");
    }
    if (!isObject(file) || file.app !== APP || !isObject(file.settings)) {
      throw new Error("This file isn't a Waybetter Slate Helper settings file.");
    }
    const { features = {}, siteOverrides = {} } = file.settings;
    if (!isObject(features) || !isObject(siteOverrides)) {
      throw new Error("This settings file is damaged, so nothing was imported.");
    }
    for (const [key, value] of Object.entries(features)) {
      const okValue = typeof value === 'boolean' || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
      if (!FEATURE_KEY.test(key) || !okValue) {
        throw new Error(`This settings file has a setting Waybetter Slate Helper can't read ("${key}"), so nothing was imported.`);
      }
    }
    for (const [host, value] of Object.entries(siteOverrides)) {
      if (!host || (value !== 'on' && value !== 'off')) {
        throw new Error(`This settings file has a site choice Waybetter Slate Helper can't read ("${host}"), so nothing was imported.`);
      }
    }
    return {
      settings: { features, siteOverrides },
      version: typeof file.version === 'string' ? file.version : null,
      exportedAt: typeof file.exportedAt === 'string' ? new Date(file.exportedAt) : null,
    };
  };

  /** Same settings, ignoring key order. */
  const sameSettings = (a, b) => {
    const sorted = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
    return sorted(a.features) === sorted(b.features) && sorted(a.siteOverrides) === sorted(b.siteOverrides);
  };

  globalThis.SlateHelperSettings = { buildExport, parseImport };

  $('version').textContent = `v${version}`;

  // --- Export ------------------------------------------------------------------

  $('export').addEventListener('click', async () => {
    const stored = await chrome.storage.sync.get(DEFAULTS);
    const blob = new Blob([JSON.stringify(buildExport(stored), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = FILE_NAME;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  // --- Import ------------------------------------------------------------------
  // Pick a file, see what's in it, then confirm. Importing replaces features
  // and siteOverrides; debug is left as it is.

  let pending = null; // checked settings waiting for Import

  const showResult = (text, error = false) => {
    $('import-result').textContent = text;
    $('import-result').classList.toggle('error', error);
  };
  const closeReview = () => {
    pending = null;
    $('import-review').hidden = true;
    $('import').hidden = false; // one step at a time: choose, then confirm
    $('import-file').value = '';
  };

  $('import').addEventListener('click', () => $('import-file').click());

  $('import-file').addEventListener('change', async () => {
    const [file] = $('import-file').files;
    closeReview();
    showResult('');
    if (!file) return;
    let parsed;
    try {
      parsed = parseImport(await file.text());
    } catch (err) {
      showResult(err.message, true);
      return;
    }
    const { settings } = parsed;
    const current = await chrome.storage.sync.get(DEFAULTS);
    const from = [
      parsed.version && `v${parsed.version}`,
      parsed.exportedAt && !Number.isNaN(parsed.exportedAt.getTime()) && parsed.exportedAt.toLocaleDateString(undefined, { dateStyle: 'medium' }),
    ].filter(Boolean).join(' on ');
    const contents = `${plural(Object.keys(settings.features).length, 'feature setting', 'feature settings')} and ${plural(Object.keys(settings.siteOverrides).length, 'site choice', 'site choices')}`;
    $('import-file-name').textContent = file.name;
    $('import-summary').textContent = `${from ? `Exported from ${from}. ` : ''}It has ${contents}. ${sameSettings(settings, current)
      ? 'They match your current settings.'
      : 'They will replace your current settings.'}`;
    pending = settings;
    $('import').hidden = true;
    $('import-review').hidden = false;
    $('import-confirm').focus();
  });

  $('import-cancel').addEventListener('click', closeReview);

  $('import-confirm').addEventListener('click', async () => {
    if (!pending) return;
    const settings = pending;
    closeReview();
    try {
      await chrome.storage.sync.set(settings);
    } catch (err) {
      showResult(`Couldn't import: ${err.message}`, true);
      return;
    }
    showResult('Settings imported. Reload open Slate pages to apply them.');
  });
})();
