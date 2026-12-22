// After Chrome updates the extension, a note in the bottom-right corner says
// so once, with a link to the release notes. background.js sets
// chrome.storage.local.whatsNew to the new version on update; closing the note
// or opening the link removes it.
(() => {
  const SH = globalThis.SlateHelper;

  SH.RELEASE_NOTES_URL = 'https://github.com/WaybetterMarketing/slate-helper-browser-ext/releases/tag/v';

  const show = (version) => {
    SH.injectStyle('update-toast', `
      #slate-helper-update-toast {
        position: fixed;
        right: 12px;
        bottom: 12px;
        z-index: 900; /* below Slate dialogs (1000), like the instance badge */
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px 8px 12px;
        border-radius: 6px;
        background: rgba(33, 33, 33, 0.92);
        color: #fff;
        font: 13px/1.4 system-ui, sans-serif;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
      }
      #slate-helper-update-toast a { color: #8ab4f8; font-weight: 600; }
      #slate-helper-update-toast button {
        border: 0;
        padding: 0 2px;
        background: none;
        color: #bbb;
        font: 16px/1 system-ui, sans-serif;
        cursor: pointer;
      }
      #slate-helper-update-toast button:hover { color: #fff; }
    `);

    const toast = document.createElement('div');
    toast.id = 'slate-helper-update-toast';
    const forget = () => {
      toast.remove();
      chrome.storage.local.remove('whatsNew');
    };
    const text = document.createElement('span');
    text.textContent = `Waybetter Slate Helper was updated to ${version}. `;
    const link = document.createElement('a');
    link.href = SH.RELEASE_NOTES_URL + version;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = "What's new";
    link.addEventListener('click', forget);
    text.appendChild(link);
    const close = document.createElement('button');
    close.type = 'button';
    close.title = 'Close';
    close.textContent = '×';
    close.addEventListener('click', forget);
    toast.append(text, close);
    document.body.appendChild(toast);
  };

  SH.registerFeature({
    id: 'update-toast',
    group: 'Extension',
    name: "What's new note",
    description: 'After Waybetter Slate Helper updates, shows a note once with a link to what changed.',
    defaultEnabled: true,
    areas: '*',
    async init() {
      const { whatsNew } = await chrome.storage.local.get('whatsNew');
      // Only for the version that's running: a note from an older update is stale.
      if (whatsNew && whatsNew === chrome.runtime.getManifest().version) show(whatsNew);
    },
  });
})();
