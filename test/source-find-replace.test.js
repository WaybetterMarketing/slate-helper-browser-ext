import { beforeEach, describe, expect, it } from 'vitest';
import { press, setupEditor, show } from './helpers/codemirror.js';
import { sleep } from './helpers/load.js';

/** A source view: an editor inside a CKEditor's .cke, with the feature on. */
const open = async (value) => {
  // Page runtimes from earlier tests still watch the old <body>: let their
  // timers run out, then move to a body they don't watch.
  await sleep(40);
  document.body.replaceWith(document.createElement('body'));
  const cm = setupEditor(['source-find-replace'], value);
  const cke = document.createElement('div');
  cke.className = 'cke';
  document.body.append(cke);
  cke.append(cm.getWrapperElement());
  await sleep(40); // the DOM watcher's debounce
  return cm;
};

const panel = () => document.querySelector('.slate-helper-find');
const findInput = () => panel().querySelector('.slate-helper-find-find-input');
const replaceInput = () => panel().querySelector('.slate-helper-find-replace-input');
const button = (name) => panel().querySelector(`.slate-helper-find-${name}`);
const highlighted = (cm) => cm.getAllMarks().filter((m) => m.className === 'slate-helper-find-match').length;

const fill = (input, text) => {
  input.value = text;
  input.dispatchEvent(new Event('input'));
};
const key = (el, key, init = {}) => {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(e);
  return e;
};

beforeEach(() => localStorage.clear());

describe('source-find-replace', () => {
  it('stays open, highlighting every match, while Enter and Shift+Enter step through them', async () => {
    const cm = await open('a‸ cat, a cat, a dog, a cat');
    press(cm, 'Ctrl-F');
    fill(findInput(), 'cat');
    // Typing goes to the first match after the cursor.
    expect(show(cm)).toBe('a ‸cat‸, a cat, a dog, a cat');
    expect(highlighted(cm)).toBe(3);

    key(findInput(), 'Enter');
    key(findInput(), 'Enter');
    expect(show(cm)).toBe('a cat, a cat, a dog, a ‸cat‸');
    key(findInput(), 'Enter'); // wraps around
    expect(show(cm)).toBe('a ‸cat‸, a cat, a dog, a cat');
    key(findInput(), 'Enter', { shiftKey: true });
    expect(show(cm)).toBe('a cat, a cat, a dog, a ‸cat‸');
    expect(panel()).not.toBeNull();
    expect(highlighted(cm)).toBe(3);

    // Edits are searched again; the panel keeps up.
    cm.replaceRange('cat ', { line: 0, ch: 0 });
    await sleep(40);
    expect(highlighted(cm)).toBe(4);
  });

  it('closes on Esc, from the panel or the editor, without letting Slate see the key', async () => {
    const cm = await open('one two one');
    let reachedSlate = 0;
    document.body.addEventListener('keydown', () => { reachedSlate += 1; });

    press(cm, 'Ctrl-F');
    fill(findInput(), 'one');
    key(findInput(), 'Escape');
    expect(panel()).toBeNull();
    expect(highlighted(cm)).toBe(0);

    press(cm, 'Ctrl-F');
    key(cm.getInputField(), 'Escape');
    expect(panel()).toBeNull();
    expect(reachedSlate).toBe(0);

    // With the panel closed, Esc is Slate's again.
    key(cm.getInputField(), 'Escape');
    expect(reachedSlate).toBe(1);
  });

  it('replaces one match at a time, or all of them as one undo step', async () => {
    const cm = await open('‸red, red, red');
    press(cm, 'Ctrl-H');
    fill(findInput(), 'red');
    fill(replaceInput(), 'blue');

    key(replaceInput(), 'Enter');
    expect(show(cm)).toBe('blue, ‸red‸, red');
    button('replaceAll').click();
    expect(cm.getValue()).toBe('blue, blue, blue');
    cm.undo();
    expect(cm.getValue()).toBe('blue, red, red');
  });

  it('fills regex groups into the replacement, and can keep the case of each match', async () => {
    const cm = await open('Item 1, ITEM 2, item 3');
    press(cm, 'Ctrl-H');
    button('regex').click();
    fill(findInput(), 'item (\\d)');
    fill(replaceInput(), 'row $1');
    button('preserveCase').click();
    button('replaceAll').click();
    expect(cm.getValue()).toBe('Row 1, ROW 2, row 3');

    button('preserveCase').click();
    fill(findInput(), '(\\w+) (\\d)');
    fill(replaceInput(), '$2-\\U$1');
    button('replaceAll').click();
    expect(cm.getValue()).toBe('1-ROW, 2-ROW, 3-ROW');
  });

  it('matches case and whole words when asked, and flags a bad regex', async () => {
    const cm = await open('Name name rename');
    press(cm, 'Ctrl-F');
    fill(findInput(), 'name');
    expect(highlighted(cm)).toBe(3);
    button('caseSensitive').click();
    expect(highlighted(cm)).toBe(2);
    button('wholeWord').click();
    expect(highlighted(cm)).toBe(1);

    button('regex').click();
    fill(findInput(), '(');
    expect(highlighted(cm)).toBe(0);
    expect(panel().querySelector('.slate-helper-find-box').classList).toContain('slate-helper-find-none');
  });

  it('finds and replaces only inside the selection when Find in selection is on', async () => {
    const cm = await open('x x\n‸x x\nx x‸');
    press(cm, 'Ctrl-F');
    fill(findInput(), 'x'); // selects a match, but the scope is still the lines picked before
    button('inSelection').click();
    expect(highlighted(cm)).toBe(4);

    press(cm, 'Ctrl-H');
    fill(replaceInput(), 'y');
    button('replaceAll').click();
    expect(cm.getValue()).toBe('x x\ny y\ny y');

    button('inSelection').click();
    expect(highlighted(cm)).toBe(2);
  });

  it('fills the find box from the selection, and remembers the search and toggles for the next editor', async () => {
    let cm = await open('say ‸hello‸ there');
    press(cm, 'Ctrl-F');
    expect(findInput().value).toBe('hello');
    button('caseSensitive').click();
    fill(findInput(), 'there');
    key(findInput(), 'Escape');

    cm = await open('‸over there');
    press(cm, 'Ctrl-F');
    expect(findInput().value).toBe('there');
    expect(button('caseSensitive').getAttribute('aria-pressed')).toBe('true');
    expect(button('inSelection').getAttribute('aria-pressed')).toBe('false');
    // F3 from the editor goes to the next match.
    cm.focus();
    press(cm, 'F3');
    expect(show(cm)).toBe('over ‸there‸');
  });

  it('leaves editors outside a CKEditor alone', async () => {
    await sleep(40);
    document.body.replaceWith(document.createElement('body'));
    const cm = setupEditor(['source-find-replace'], 'text');
    await sleep(40);
    expect(cm.state.keyMaps.some((m) => m.name === 'slate-helper-find')).toBe(false);
  });
});
