// Impersonate dialogs (portals, forms, ...): a "Recents" list under the Record
// lookup with the records last impersonated on this Slate instance, most
// recent first, scrolling past a few rows. Clicking one fills the lookup the
// way picking it from Slate's dropdown does, so with Impersonate on pick it
// impersonates right away. Clear empties the list.
//
// Only each record's id and name are stored (src/shared/recents-store.js),
// per host and per dialog scope (the dialog's hidden "type" input: person,
// application, ...), so a person-scoped portal never offers an application
// record. Lists are capped, and a host's records are deleted after 30 days
// without an Impersonate. A record is added when Impersonate is pressed.
//
// Detail lines (Ref, Major...) are never stored: once a row is visible, the
// dialog's own lookup service is searched for the stored name, and the result
// with the stored id fills them in. They come from the dropdown item instead
// when that was seen on this page (Slate appends the dropdown to <body>).
(() => {
  const SH = globalThis.SlateHelper;
  const RS = SH.recentsStore;

  const MAX_REQUESTS = 4; // at a time, per page
  const TIMEOUT_MS = 10000;

  const impersonateButton = (dialog) =>
    [...dialog.querySelectorAll('.action button')].find((b) => b.textContent.trim() === 'Impersonate');

  // The parts of an Impersonate dialog, or null for any other dialog.
  const parts = (dialog) => {
    const record = dialog?.querySelector('input[name="record"]');
    const button = dialog && impersonateButton(dialog);
    if (!record || !button) return null;
    const lookup = (record.id && dialog.querySelector(`input[id="${record.id}_suggest"]`)) || dialog.querySelector('input[type="text"]');
    if (!lookup) return null;
    return { dialog, record, lookup, button, scope: dialog.querySelector('input[name="type"]')?.value || '' };
  };

  // The lookup service of the dialog's Suggest, from its inline script:
  // new Suggest({ input: $('#record_suggest'), service: '/manage/service/lookup?type=ap&q=', ... }).
  // Only on this page's origin, since the request carries the Slate session.
  const serviceUrl = ({ dialog, lookup }) => {
    const scripts = [...dialog.querySelectorAll('script')].map((s) => s.textContent);
    const text = scripts.find((t) => lookup.id && t.includes(`#${lookup.id}'`)) || scripts.find((t) => /new Suggest\(/.test(t));
    const match = text?.match(/service:\s*(['"])(.+?)\1/);
    if (!match) return null;
    try {
      const url = new URL(match[2], location.href);
      return url.origin === location.origin ? url : null;
    } catch {
      return null;
    }
  };

  const clean = (s) => s.replace(/\s+/g, ' ').trim();

  // Text of a detail block, one entry per <br>-separated line.
  const lines = (el) => {
    const out = [''];
    for (const node of el?.childNodes || []) {
      if (node.nodeName === 'BR') out.push('');
      else out[out.length - 1] += node.textContent;
    }
    return out.map(clean).filter(Boolean);
  };

  // The lookup service's HTML as an inert document (no scripts, no loads),
  // so it is only ever read as text.
  const parseHtml = (html) => new DOMParser().parseFromString(typeof html === 'string' ? html : '', 'text/html').body;

  // Runs at most MAX_REQUESTS tasks at a time; a failed task gives null.
  let running = 0;
  const queue = [];
  const next = () => {
    while (running < MAX_REQUESTS && queue.length) {
      const { task, resolve } = queue.shift();
      running++;
      task().then(resolve, () => resolve(null)).finally(() => {
        running--;
        next();
      });
    }
  };
  const limited = (task) => new Promise((resolve) => {
    queue.push({ task, resolve });
    next();
  });

  // { name, lines } for the entry from the lookup service, or null.
  const lookUp = async (service, entry) => {
    const url = new URL(service);
    url.searchParams.set('q', entry.name);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { credentials: 'same-origin', signal: abort.signal });
      if (!res.ok) return null;
      const items = (await res.json())?.item;
      const item = Array.isArray(items) && items.find((i) => i?.id === entry.id);
      if (!item) return null;
      return { name: clean(parseHtml(item.name).textContent), lines: lines(parseHtml(item.data)) };
    } finally {
      clearTimeout(timer);
    }
  };

  SH.registerFeature({
    id: 'impersonate-recents',
    group: 'Dialogs',
    subgroup: 'Impersonate',
    name: 'Recent impersonations',
    description: 'In an **Impersonate** dialog, lists the last 30 records you impersonated on this Slate instance. Forgotten after 30 days without use.',
    defaultEnabled: true,
    areas: ['admin'],
    async init(ctx) {
      const host = ctx.host;
      let store = await RS.sweep();
      const recents = (scope) => store[host]?.lists[scope] || [];

      // Writes straight from memory (onChanged keeps it current with other
      // tabs): impersonating often navigates away right after the click, and a
      // read first would give the page time to unload before the write.
      const save = (update, { render = true } = {}) => {
        store = update(store);
        chrome.storage.local.set({ [RS.KEY]: store });
        if (render) renderAll();
      };

      // Record id -> Promise of { name, lines } or null, for this page load only.
      const details = new Map();
      const note = (item) => {
        const name = clean(item.querySelector('.suggest_name')?.textContent || '');
        if (item.dataset.id && name) details.set(item.dataset.id, Promise.resolve({ name, lines: lines(item.querySelector('.suggest_data')) }));
      };
      const request = (p, entry) => {
        if (!details.has(entry.id)) {
          const service = serviceUrl(p);
          details.set(entry.id, service ? limited(() => lookUp(service, entry)) : Promise.resolve(null));
        }
        return details.get(entry.id);
      };

      const remember = ({ record, lookup, scope }) => {
        const id = record.value;
        const name = recents(scope).find((r) => r.id === id)?.name || clean(lookup.value) || id;
        SH.log('impersonate-recents: remembering', id);
        save((s) => RS.add(s, host, scope, { id, name }, Date.now()));
      };

      const pick = ({ record, lookup, scope }, entry) => {
        // What Slate's Suggest callback does with a picked result.
        record.value = entry.id;
        lookup.value = entry.name;
        lookup.style.color = 'black';
        // Counts as use for expiry; the list itself doesn't change.
        save((s) => RS.touch(s, host, Date.now()), { render: false });
      };

      const button = (className, text) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = className;
        if (text) b.textContent = text;
        return b;
      };

      // Shows fetched details in a row, and keeps a name Slate now gives differently.
      const fill = (p, entry, row, info) => {
        if (!info) return;
        const name = info.name || entry.name;
        row.querySelector('.slate-helper-recents-name').textContent = name;
        row.querySelector('.slate-helper-recents-detail').textContent = info.lines.join(' · ');
        row.querySelector('.slate-helper-recents-pick').title = [name, ...info.lines].join('\n');
        if (name !== entry.name) save((s) => RS.rename(s, host, p.scope, entry.id, name));
      };

      // Rows load their details once visible, so a long list doesn't send a
      // request per record each time the dialog opens.
      const observers = new WeakMap();
      const watch = (box, listEl, jobs) => {
        observers.get(box)?.disconnect();
        if (!globalThis.IntersectionObserver) return jobs.forEach(([, load]) => load());
        const loads = new Map(jobs);
        const observer = new IntersectionObserver((seen) => {
          for (const e of seen) {
            if (!e.isIntersecting) continue;
            observer.unobserve(e.target);
            loads.get(e.target)?.();
          }
        }, { root: listEl });
        observers.set(box, observer);
        loads.forEach((_, row) => observer.observe(row));
      };

      const render = (box, p) => {
        const list = recents(p.scope);
        box.hidden = !list.length;
        const jobs = [];
        const rows = list.map((entry) => {
          const row = document.createElement('div');
          row.className = 'slate-helper-recents-row';
          const choose = button('slate-helper-recents-pick');
          choose.title = entry.name;
          const name = document.createElement('span');
          name.className = 'slate-helper-recents-name';
          name.textContent = entry.name;
          const detail = document.createElement('span');
          detail.className = 'slate-helper-recents-detail';
          choose.append(name, detail);
          choose.addEventListener('click', () => pick(p, entry));
          const remove = button('slate-helper-recents-remove', '×');
          remove.title = 'Remove from recents';
          remove.addEventListener('click', () => save((s) => RS.remove(s, host, p.scope, entry.id)));
          row.append(choose, remove);
          const load = () => request(p, entry).then((info) => fill(p, entry, row, info));
          if (details.has(entry.id)) load();
          else jobs.push([row, load]);
          return row;
        });
        const title = document.createElement('div');
        title.className = 'slate-helper-recents-title';
        const label = document.createElement('span');
        label.textContent = 'Recents';
        const clear = button('slate-helper-recents-clear', 'Clear');
        clear.title = 'Clear recents';
        clear.addEventListener('click', () => save((s) => RS.clear(s, host, p.scope)));
        title.append(label, clear);
        const listEl = document.createElement('div');
        listEl.className = 'slate-helper-recents-list';
        listEl.append(...rows);
        box.replaceChildren(title, listEl);
        watch(box, listEl, jobs);
      };

      const renderAll = () => {
        for (const box of document.querySelectorAll('.slate-helper-recents')) {
          const p = parts(box.closest('.dialog'));
          if (p) render(box, p);
        }
      };

      SH.injectStyle('impersonate-recents', `
        tr:has(> td > .slate-helper-recents:not([hidden])) > th { vertical-align: top; padding-top: 6px; }
        .slate-helper-recents { margin-top: 8px; }
        .slate-helper-recents[hidden] { display: none; }
        .slate-helper-recents-title { display: flex; align-items: baseline; justify-content: space-between; margin: 0 0 2px 4px; color: #2a6ebb; }
        .slate-helper-recents-list { max-height: 140px; overflow: hidden auto; }
        .slate-helper-recents-row { display: flex; align-items: center; border-radius: 3px; }
        .slate-helper-recents-row:hover { background: #e8f0fb; }
        /* all: unset keeps Slate's button styles out; the rules after it need
           the same specificity to win. */
        .slate-helper-recents button { all: unset; box-sizing: border-box; cursor: pointer; }
        .slate-helper-recents button:focus-visible { outline: 1px solid #2a6ebb; outline-offset: -1px; }
        .slate-helper-recents button.slate-helper-recents-clear { padding: 0 6px; color: #2a6ebb; font-size: 0.92em; }
        .slate-helper-recents button.slate-helper-recents-clear:hover { text-decoration: underline; }
        .slate-helper-recents button.slate-helper-recents-pick { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; padding: 3px 4px; }
        .slate-helper-recents-name { flex: none; color: #000; white-space: nowrap; }
        .slate-helper-recents-detail { min-width: 0; overflow: hidden; color: #777; font-size: 0.92em; white-space: nowrap; text-overflow: ellipsis; }
        .slate-helper-recents button.slate-helper-recents-remove { padding: 2px 6px; color: #999; font-size: 14px; line-height: 1; visibility: hidden; }
        .slate-helper-recents-row:hover button.slate-helper-recents-remove,
        .slate-helper-recents button.slate-helper-recents-remove:focus-visible { visibility: visible; }
        .slate-helper-recents button.slate-helper-recents-remove:hover { color: #c00; }
      `);

      // Add the list to each new Impersonate dialog and note dropdown items.
      // Idempotent: our own changes to the page land here too.
      const scan = () => {
        document.querySelectorAll('.suggest_item[data-id]').forEach(note);
        for (const dialog of document.querySelectorAll('.dialog')) {
          if (dialog.querySelector('.slate-helper-recents')) continue;
          const p = parts(dialog);
          if (!p) continue;
          const box = document.createElement('div');
          box.className = 'slate-helper-recents';
          p.lookup.parentElement.appendChild(box);
          render(box, p);
        }
      };
      scan();
      SH.onDomChange(scan);

      // A pick can follow a dropdown change within the watcher's delay.
      document.addEventListener('mousedown', (e) => {
        const item = e.target.closest?.('.suggest_item[data-id]');
        if (item) note(item);
      }, true);

      // Remember the record when Impersonate is pressed (also by Impersonate on pick).
      document.addEventListener('click', (e) => {
        const p = parts(e.target.closest?.('.dialog'));
        if (p && p.button.contains(e.target) && p.record.value) remember(p);
      }, true);

      chrome.storage.onChanged?.addListener((changes, area) => {
        if (area !== 'local' || !changes[RS.KEY]) return;
        const next = RS.normalize(changes[RS.KEY].newValue);
        if (JSON.stringify(next) === JSON.stringify(store)) return; // our own write
        store = next;
        renderAll();
      });
    },
  });
})();
