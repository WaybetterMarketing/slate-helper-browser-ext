import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadScripts, sleep } from './helpers/load.js';

// A subquery Edit Part dialog the way Slate builds it (trimmed to the fields
// this feature reads). Field 1/2 list the subquery's exports.
const dialog = ({ name = '', aggregate = 'exists', exports = ['e1'], type = '0', category = 'Records', base = '', uuid = 'u-new' } = {}) => {
  const opts = (values) => ['', ...values].map((v) => `<option value="${v}">${v}</option>`).join('');
  const operators = opts(['<', '=', '>', 'BETWEEN']);
  const host = document.createElement('div');
  host.className = 'dialog_host';
  host.innerHTML = `<div class="dialog"><form class="form_part_edit">
    <input type="hidden" name="type" value="filter">
    <input type="hidden" name="source_type" value="subquery">
    <input type="text" id="name" name="name" value="${name}">
    <select id="subquery_type"><option value="0">Dependent</option><option value="1">Independent</option></select>
    <select id="subquery_base_category"><option value="Records">Records</option><option value="Related">Related</option></select>
    <input type="hidden" name="config_subquery_independent_uuid" value="${uuid}">
    <select name="config_subquery_independent_base">${opts(['b1', 'b2'])}</select>
    <select id="config_subquery_aggregate" name="config_subquery_aggregate">${opts(['exists', 'count', 'comparison', 'formula'])}</select>
    <select name="config_subquery_operator">${operators}</select>
    <input type="text" name="config_subquery_value">
    <input type="text" name="config_subquery_value2">
    <select name="config_subquery_value1">${opts(exports)}</select>
    <select name="config_subquery_operator">${operators}</select>
    <select name="config_subquery_value2">${opts(exports)}</select>
    <textarea name="config_subquery_formula"></textarea>
    <div class="part_subquery" tabindex="-1"></div>
  </form></div>`;
  host.querySelector('[name=config_subquery_aggregate]').value = aggregate;
  host.querySelector('#subquery_type').value = type;
  host.querySelector('#subquery_base_category').value = category;
  host.querySelector('[name=config_subquery_independent_base]').value = base;
  document.body.append(host);
  return host.querySelector('form');
};

const field = (form, name, i = 0) => form.querySelectorAll(`[name="${name}"]`)[i];
const fill = (form, name, value, i = 0) => (field(form, name, i).value = value);

const written = [];
const slateCopy = { type: 'subquery', parts: [{ uuid: 'e1', type: 'export', name: 'Person Reference ID' }], base: 'q1' };

const paste = (form, text) => {
  const event = new Event('paste', { bubbles: true });
  event.clipboardData = { getData: () => text };
  form.querySelector('.part_subquery').dispatchEvent(event);
};

beforeAll(() => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text) => written.push(text) },
  });
  delete window.SlateHelperPage;
  loadScripts('src/page/runtime.js', 'src/page/features/subquery-copy-paste.js');
  window.SlateHelperPage.features['subquery-copy-paste']();
});

afterEach(() => {
  written.length = 0;
  document.body.innerHTML = '';
  localStorage.clear();
});

// Copies from a dialog the way Slate does: focus inside it, then writeText.
// Returns what reached the clipboard.
const copy = async (form, data = slateCopy) => {
  form.querySelector('.part_subquery').focus();
  await navigator.clipboard.writeText(JSON.stringify(data));
  return written.at(-1);
};

const stored = () => JSON.parse(localStorage.getItem('slateHelper.subqueryCopy'));

describe('subquery-copy-paste', () => {
  it("saves the Name and aggregate fields with Slate's copy, leaving the clipboard as Slate wrote it", async () => {
    const form = dialog({ name: 'Has a payment', aggregate: 'comparison' });
    fill(form, 'config_subquery_value1', 'e1');
    fill(form, 'config_subquery_operator', '>', 1);
    const copied = await copy(form);
    expect(copied).toBe(JSON.stringify(slateCopy));
    expect(stored().text).toBe(copied);
    expect(stored().settings.name).toBe('Has a payment');
    expect(stored().settings.fields).toMatchObject({
      config_subquery_aggregate: ['comparison'],
      config_subquery_operator: ['', '>'],
      config_subquery_value1: ['e1'],
    });
    expect(stored().settings.fields).not.toHaveProperty('config_subquery_independent_base');
    expect(stored().settings).toMatchObject({ type: '0' });
    expect(stored().settings).not.toHaveProperty('base');
  });

  it("copies an independent subquery's Type, Category, Base and the uuid of its join", async () => {
    const from = dialog({ type: '1', category: 'Related', base: 'b2', uuid: 'u-join' });
    const copied = await copy(from);
    expect(stored().settings).toMatchObject({ type: '1', category: 'Related', base: 'b2', uuid: 'u-join' });

    const to = dialog();
    const changed = vi.fn();
    to.addEventListener('change', (e) => changed(e.target.id || e.target.name));
    // Slate updates the join whose uuid is the hidden field when Base changes,
    // so the uuid has to be in place by then.
    let uuidAtBase;
    field(to, 'config_subquery_independent_base').addEventListener('change', () => {
      uuidAtBase = field(to, 'config_subquery_independent_uuid').value;
    });
    paste(to, copied);
    await sleep(10);
    expect(to.querySelector('#subquery_type').value).toBe('1');
    expect(to.querySelector('#subquery_base_category').value).toBe('Related');
    expect(field(to, 'config_subquery_independent_base').value).toBe('b2');
    expect(uuidAtBase).toBe('u-join');
    expect(changed.mock.calls.map(([id]) => id).slice(0, 3)).toEqual([
      'subquery_type',
      'subquery_base_category',
      'config_subquery_independent_base',
    ]);
  });

  it("removes the stale copy of the independent join that Slate's paste brings along", async () => {
    const copied = await copy(dialog({ type: '1', base: 'b2', uuid: 'u-join' }));
    const to = dialog();
    const join = (own) => {
      const part = document.createElement('div');
      part.className = 'query_part';
      part.dataset.type = 'join';
      part.dataset.uuid = 'u-join';
      part.innerHTML = own
        ? '<span class="query_filter_name">b2 (independent subquery)</span><input type="hidden" value="u-join">'
        : '<div class="query_filter_name">Join</div><div class="query_part_delete"></div>';
      to.append(part);
    };
    // Slate builds its own join when Base changes.
    field(to, 'config_subquery_independent_base').addEventListener('change', () => join(true));
    paste(to, copied);
    await sleep(10);
    join(false); // Slate's paste lands after our Base
    await sleep(150);
    const joins = [...to.querySelectorAll('.query_part[data-type=join]')];
    expect(joins).toHaveLength(1);
    expect(joins[0].textContent).toContain('independent subquery');
  });

  it('pastes a dependent subquery over an independent one', async () => {
    const copied = await copy(dialog());
    const to = dialog({ type: '1', base: 'b1' });
    paste(to, copied);
    await sleep(10);
    expect(to.querySelector('#subquery_type').value).toBe('0');
    expect(field(to, 'config_subquery_independent_base').value).toBe('b1');
  });

  it('saves nothing for other clipboard text', async () => {
    const form = dialog();
    form.querySelector('.part_subquery').focus();
    await navigator.clipboard.writeText('plain text');
    await navigator.clipboard.writeText('{"type":"export","parts":[]}');
    expect(written).toEqual(['plain text', '{"type":"export","parts":[]}']);
    expect(stored()).toBeNull();
  });

  it('saves nothing when no subquery dialog is open', async () => {
    await navigator.clipboard.writeText(JSON.stringify(slateCopy));
    expect(stored()).toBeNull();
  });

  it('fills the Name and aggregate fields on paste into an empty dialog', async () => {
    const from = dialog({ name: 'Count of payments', aggregate: 'count' });
    fill(from, 'config_subquery_operator', 'BETWEEN');
    fill(from, 'config_subquery_value', '2');
    fill(from, 'config_subquery_value2', '5');
    const copied = await copy(from);

    const to = dialog();
    const changed = vi.fn();
    to.addEventListener('change', (e) => changed(e.target.name));
    paste(to, copied);
    await sleep(10);
    expect(field(to, 'name').value).toBe('Count of payments');
    expect(field(to, 'config_subquery_aggregate').value).toBe('count');
    expect(field(to, 'config_subquery_operator').value).toBe('BETWEEN');
    expect(field(to, 'config_subquery_value').value).toBe('2');
    expect(field(to, 'config_subquery_value2').value).toBe('5');
    expect(changed).toHaveBeenCalledWith('config_subquery_aggregate');
  });

  it("keeps a Name that's already there", async () => {
    const copied = await copy(dialog({ name: 'From' }));
    const to = dialog({ name: 'Mine' });
    paste(to, copied);
    await sleep(10);
    expect(field(to, 'name').value).toBe('Mine');
  });

  it("waits for Field 1/2 to list the pasted exports", async () => {
    const from = dialog({ aggregate: 'comparison', exports: ['e1', 'e2'] });
    fill(from, 'config_subquery_value1', 'e1');
    fill(from, 'config_subquery_value2', 'e2', 1);
    const copied = await copy(from);

    const to = dialog({ exports: [] });
    paste(to, copied);
    await sleep(10);
    expect(field(to, 'config_subquery_value1').value).toBe('');
    // Slate's paste adds the exports to the Field selects.
    for (const select of [field(to, 'config_subquery_value1'), field(to, 'config_subquery_value2', 1)]) {
      select.append(new Option('e1', 'e1'), new Option('e2', 'e2'));
    }
    await sleep(150);
    expect(field(to, 'config_subquery_aggregate').value).toBe('comparison');
    expect(field(to, 'config_subquery_value1').value).toBe('e1');
    expect(field(to, 'config_subquery_value2', 1).value).toBe('e2');
  });

  it("ignores a paste of a different copy than the one saved", async () => {
    await copy(dialog({ name: 'From', aggregate: 'count' }));
    const to = dialog();
    paste(to, JSON.stringify({ ...slateCopy, base: 'q2' }));
    await sleep(10);
    expect(field(to, 'name').value).toBe('');
    expect(field(to, 'config_subquery_aggregate').value).toBe('exists');
  });
});
