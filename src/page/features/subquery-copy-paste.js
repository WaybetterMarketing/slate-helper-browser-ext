// Carry a subquery's Name, Type and Aggregate through Slate's Ctrl+C / Ctrl+V.
//
// In a subquery part's Edit Part dialog (form.form_part_edit whose hidden
// source_type is 'subquery'), Slate's Ctrl+C writes
// { type: 'subquery', parts: [...], base } to the clipboard with
// navigator.clipboard.writeText, and Ctrl+V in another subquery dialog reads it
// back (navigator.clipboard.readText, on a paste event) and adds those exports
// and filters (and joins). Only the parts travel: the Name, the Type with its
// Category and Base, the Aggregate and the fields under it (Value, Field 1,
// Operator, Field 2, Formula) stay behind.
//
// The clipboard keeps exactly what Slate wrote: Slate refuses to paste its
// JSON with any key added. Instead, copying saves the dialog's Name, Type
// (#subquery_type, which has no name), Category (#subquery_base_category,
// likewise), the config_subquery_independent_* fields and every other
// config_subquery_* field in localStorage along with the clipboard text,
// and a paste whose clipboard text is that same text fills them in. So it
// works across tabs of one Slate instance, and a copy stays pasteable by
// anyone without the extension. Fields are listed per name in document
// order, since Slate repeats some names (config_subquery_operator is in both
// the Value row and the comparison rows). Pasting fills them in once Slate
// has added the parts: the Name only if the dialog's is empty, then Type and,
// for an independent subquery, Category, the independent uuid and Base. Picking
// a Base makes Slate build a join part ("<Base> (independent subquery)") whose
// uuid is config_subquery_independent_uuid, so restoring the uuid first keeps
// the copy's uuid (filters joined through it keep pointing at it); the stale
// copy of that join Slate's paste brings along is then removed (see
// removeStaleJoin). Then the Aggregate (its change event shows the rows under
// it) and the rest, retrying for a while because Field 1/2 list the
// subquery's exports, which appear only after Slate's own paste.
(() => {
  const SHP = window.SlateHelperPage;
  const STORE = 'slateHelper.subqueryCopy';
  const AGGREGATE = 'config_subquery_aggregate';
  const RETRY_MS = 100;
  const RETRIES = 40;

  const subqueryForm = (el) => {
    const form = el?.closest?.('form.form_part_edit');
    return form && form.elements.source_type?.value === 'subquery' ? form : null;
  };

  // The subquery dialog el is in, else the topmost one showing: Slate handles
  // Ctrl+C / Ctrl+V for the open dialog wherever focus is (often <body>).
  const openForm = (el) =>
    subqueryForm(el) ||
    [...document.querySelectorAll('form.form_part_edit')].reverse().find((f) => subqueryForm(f) && f.getClientRects().length) ||
    null;

  const INDEPENDENT = '1';
  const UUID = 'config_subquery_independent_uuid';
  const BASE = 'config_subquery_independent_base';

  const fields = (form) =>
    [...form.elements].filter((el) => /^config_subquery_/.test(el.name) && !/^config_subquery_independent/.test(el.name));

  const read = (form) => {
    const values = {};
    for (const el of fields(form)) (values[el.name] ||= []).push(el.value);
    const settings = { name: form.elements.name?.value || '', fields: values };
    const type = form.querySelector('#subquery_type');
    if (type) settings.type = type.value;
    if (settings.type === INDEPENDENT) {
      settings.category = form.querySelector('#subquery_base_category')?.value;
      settings.uuid = form.elements[UUID]?.value;
      settings.base = form.elements[BASE]?.value;
    }
    return settings;
  };

  const isSubqueryCopy = (text) => {
    if (typeof text !== 'string' || !text.includes('"subquery"')) return false;
    try {
      const data = JSON.parse(text);
      return data?.type === 'subquery' && Array.isArray(data.parts);
    } catch {
      return false;
    }
  };

  const save = (text) => {
    if (!isSubqueryCopy(text)) return;
    const form = openForm(document.activeElement);
    if (!form) return;
    const settings = read(form);
    try {
      localStorage.setItem(STORE, JSON.stringify({ text, settings }));
      SHP.log('subquery-copy-paste: saved', settings);
    } catch (err) {
      SHP.log('subquery-copy-paste: could not save', err);
    }
  };

  const saved = (text) => {
    try {
      const entry = JSON.parse(localStorage.getItem(STORE) || 'null');
      return entry?.text === text ? entry.settings : null;
    } catch {
      return null;
    }
  };

  const change = (el) => el.dispatchEvent(new Event('change', { bubbles: true }));

  // Sets el to value if it can hold it; a select can't until it has that option.
  const set = (el, value) => {
    if (el.value === value) return true;
    if (el.tagName === 'SELECT' && ![...el.options].some((o) => o.value === value)) return false;
    el.value = value;
    change(el);
    return true;
  };

  const apply = (form, saved) => {
    const name = form.elements.name;
    if (name && !name.value && saved.name) {
      name.value = saved.name;
      change(name);
    }
    const pending = [];
    const type = form.querySelector('#subquery_type');
    if (type && saved.type !== undefined) set(type, saved.type);
    if (saved.type === INDEPENDENT) {
      const category = form.querySelector('#subquery_base_category');
      if (category && saved.category) set(category, saved.category);
      const uuid = form.elements[UUID];
      if (uuid && saved.uuid) uuid.value = saved.uuid;
      const base = form.elements[BASE];
      if (base && saved.base) pending.push([base, saved.base]);
    }

    const values = saved.fields || {};
    const aggregate = form.elements[AGGREGATE];
    if (aggregate && values[AGGREGATE]) set(aggregate, values[AGGREGATE][0]);

    const seen = {};
    for (const el of fields(form)) {
      if (el.name === AGGREGATE) continue;
      const i = (seen[el.name] = (seen[el.name] ?? -1) + 1);
      const value = values[el.name]?.[i];
      if (value !== undefined) pending.push([el, value]);
    }
    // Removing the stale join waits for both Slate's paste and our Base.
    let stale = saved.type === INDEPENDENT && !!saved.uuid;
    let tries = 0;
    const fill = () => {
      for (let i = pending.length - 1; i >= 0; i--) if (set(...pending[i])) pending.splice(i, 1);
      if (stale && !pending.length && removeStaleJoin(form, saved.uuid)) stale = false;
      if ((pending.length || stale) && ++tries < RETRIES && form.isConnected) setTimeout(fill, RETRY_MS);
      else if (pending.length) SHP.log('subquery-copy-paste: could not set', pending.map(([el]) => el.name));
    };
    fill();
  };

  // Slate's paste brings the copied independent join along as a plain part
  // ("Join: This filter no longer exists and will be removed upon saving"),
  // with the same uuid as the join Slate builds for the restored Base. That
  // copy has no hidden inputs, so it saves nothing; removing it (without its
  // delete button's confirm) only tidies the dialog. Slate's own join has no
  // delete button.
  const removeStaleJoin = (form, uuid) => {
    const joins = [...form.querySelectorAll('.query_part[data-type="join"]')].filter((p) => p.dataset.uuid === uuid);
    const own = joins.find((p) => !p.querySelector('.query_part_delete'));
    const copies = joins.filter((p) => p !== own && !p.querySelector('input'));
    if (!own || !copies.length) return false;
    copies.forEach((p) => p.remove());
    SHP.log('subquery-copy-paste: removed the pasted copy of the independent join');
    return true;
  };

  const onPaste = (event) => {
    const form = openForm(event.target);
    if (!form) return;
    const settings = saved(event.clipboardData?.getData('text/plain'));
    if (!settings) return;
    // After Slate's own handler, which reads the clipboard and adds the parts.
    setTimeout(() => apply(form, settings), 0);
  };

  SHP.registerFeature('subquery-copy-paste', () => {
    const clipboard = navigator.clipboard;
    if (clipboard?.writeText && !clipboard.writeText.slateHelper) {
      const write = clipboard.writeText.bind(clipboard);
      const wrapped = (text) => {
        save(text);
        return write(text);
      };
      wrapped.slateHelper = true;
      clipboard.writeText = wrapped;
    }
    document.addEventListener('paste', onPaste, true);
  });
})();
