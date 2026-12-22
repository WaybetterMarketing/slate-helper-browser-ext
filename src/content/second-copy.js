// In the Chrome Web Store build, a note when another copy of Slate Helper runs
// on the same page (main.js finds it and calls SH.warnSecondCopy). Always on,
// not a feature with a popup toggle. Usually it's the old unpacked copy
// people loaded before the store. Both copies run every feature, so things
// happen twice. The store build can't see or switch off other extensions
// without the management permission, so the note asks the person to remove it
// and opens the extensions page. Unpacked copies never show it, so a developer
// can run both. Not now hides it for a day.
(() => {
  const SH = globalThis.SlateHelper;
  const SNOOZE_KEY = 'otherCopySnoozedUntil';
  const SNOOZE_MS = 24 * 60 * 60 * 1000;

  const show = () => {
    if (document.getElementById('slate-helper-second-copy')) return;
    SH.injectStyle('second-copy', `
      #slate-helper-second-copy {
        position: fixed;
        right: 12px;
        bottom: 12px;
        z-index: 900; /* below Slate dialogs (1000), like the instance badge */
        max-width: 360px;
        padding: 10px 12px;
        border-radius: 6px;
        background: rgba(33, 33, 33, 0.95);
        color: #fff;
        font: 13px/1.4 system-ui, sans-serif;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
      }
      #slate-helper-second-copy p { margin: 0 0 8px; }
      #slate-helper-second-copy div { display: flex; gap: 12px; }
      #slate-helper-second-copy button {
        all: unset; /* Slate's button styles would reach these */
        color: #8ab4f8;
        font: 600 13px/1.4 system-ui, sans-serif;
        cursor: pointer;
      }
      #slate-helper-second-copy button:hover { text-decoration: underline; }
      #slate-helper-second-copy button.slate-helper-later { color: #bbb; font-weight: 400; }
    `);

    const note = document.createElement('div');
    note.id = 'slate-helper-second-copy';
    note.setAttribute('role', 'status');
    const text = document.createElement('p');
    text.textContent = 'An old copy of Slate Helper is also running, so every feature runs twice. '
      + 'On the Extensions page, remove the one called Slate Helper, marked Unpacked extension.';
    const buttons = document.createElement('div');
    const open = document.createElement('button');
    open.type = 'button';
    open.textContent = 'Open Extensions';
    open.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'slate-helper:open-extensions' }).catch(() => {}));
    const later = document.createElement('button');
    later.type = 'button';
    later.className = 'slate-helper-later';
    later.textContent = 'Not now';
    later.addEventListener('click', () => {
      note.remove();
      chrome.storage.local.set({ [SNOOZE_KEY]: Date.now() + SNOOZE_MS });
    });
    buttons.append(open, later);
    note.append(text, buttons);
    document.body.appendChild(note);
  };

  /** Shows the note, unless this is an unpacked copy or Not now is in effect. */
  SH.warnSecondCopy = async () => {
    // Chrome adds update_url to the manifest of store installs only.
    if (!('update_url' in chrome.runtime.getManifest())) return;
    const { [SNOOZE_KEY]: until } = await chrome.storage.local.get(SNOOZE_KEY);
    if (until && Date.now() < until) return;
    show();
  };
})();
