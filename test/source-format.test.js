import { describe, expect, it, vi } from 'vitest';
import { sleep } from './helpers/load.js';
import { CodeMirror, press, provideFormatTools, setupEditor, setValue, show } from './helpers/codemirror.js';

// No CKEditor here, so this is the plain-CodeMirror path (Shift+Alt+F); Slate's
// own tidying (a round trip through CKEditor) needs a real Slate editor.
const PRETTIER = { 'source-format.prettier': true };

const formatted = async (value, options = {}) => {
  const cm = setupEditor(['source-format'], value, { ...PRETTIER, ...options });
  provideFormatTools();
  press(cm, 'Shift-Alt-F');
  await vi.waitFor(() => expect(cm.getValue()).not.toBe(value.replace('‸', '')));
  return cm;
};

const ON_OPEN = { ...PRETTIER, 'source-format.onOpen': true };

/** A page runtime with source-format and these options, on a new <body>. */
const boot = async (options) => {
  // Page runtimes from earlier tests still watch the old <body>, with their
  // own options, and a pending watcher timer would scan the whole document:
  // let those run out, then move to a body they don't watch.
  await sleep(40);
  document.body.replaceWith(document.createElement('body'));
  setupEditor(['source-format'], '', options);
};

/**
 * Open a CKEditor's source view the way Slate does, after the page runtime
 * has booted: a .cke element (with a stand-in CKEditor) gets a new CodeMirror.
 */
const openSource = (value) => {
  const editor = {
    mode: 'source', status: 'ready', on() {}, once() {},
    checkDirty: () => false, resetDirty: vi.fn(),
  };
  const cke = document.createElement('div');
  cke.className = 'cke';
  editor.container = { $: cke };
  window.CKEDITOR = { instances: { editor1: editor } };
  document.body.append(cke);
  const cm = CodeMirror(cke, { mode: 'liquid', value, indentUnit: 2 });
  return { cm, editor };
};

const FORMATTED = '<div>\n  <p>x</p>\n  <p>y</p>\n</div>\n';
const ON_SAVE = { ...PRETTIER, 'source-format.onSave': true };

/**
 * A Slate dialog around a CKEditor's source view, with Slate's Save button
 * (Slate's onclick attribute, which is how the feature knows it, with a
 * handler that records the code it saves instead) and editor-keep-open's Save
 * & Close, which clicks Save.
 */
const openDialog = (value, mode = 'source') => {
  const { cm, editor } = openSource(value);
  editor.mode = mode;
  const host = document.createElement('div');
  host.className = 'dialog_host';
  host.innerHTML = '<form></form><div class="action">'
    + '<button type="button" class="slate-helper-save-close">Save &amp; Close</button> '
    + '<button type="button" onclick="FW.Lazy.Commit(this, { cmd: \'save\' });">Save</button></div>';
  document.body.append(host);
  host.querySelector('form').append(editor.container.$);
  const [saveClose, save] = host.querySelectorAll('button');
  saveClose.addEventListener('click', () => save.click());
  const saved = [];
  save.onclick = () => saved.push(cm.getValue());
  return { cm, save, saveClose, saved };
};

describe('source-format', () => {
  it("doesn't use Prettier unless its option is on", async () => {
    const loads = [];
    const listener = (e) => loads.push(e.detail);
    document.addEventListener('slate-helper:load', listener);
    const cm = setupEditor(['source-format'], '<div><p>x</p></div>');
    press(cm, 'Shift-Alt-F');
    await sleep(10);
    document.removeEventListener('slate-helper:load', listener);
    expect(loads).toEqual([]);
    expect(cm.getValue()).toBe('<div><p>x</p></div>');
  });

  it('with Prettier, formats HTML, CSS and JavaScript and keeps every Liquid tag exactly as written', async () => {
    const cm = await formatted(
      '<style>.a{color:red}</style><div><p>Hi {{first-name}}</p>'
      + "{% if {{status}} == \"Admit\" %}<a href=\"/x?id={{id}}\">‸Go</a>{% else %}<span>No</span>{% endif %}</div>"
      + '<script>var a=1;if(a){go()}</script>',
    );
    expect(cm.getValue()).toBe([
      '<style>',
      '  .a {',
      '    color: red;',
      '  }',
      '</style>',
      '<div>',
      '  <p>Hi {{first-name}}</p>',
      '  {% if {{status}} == "Admit" %}',
      '    <a href="/x?id={{id}}">Go</a>',
      '  {% else %}',
      '    <span>No</span>',
      '  {% endif %}',
      '</div>',
      '<script>',
      '  var a = 1;',
      '  if (a) {',
      '    go();',
      '  }',
      '</script>',
      '',
    ].join('\n'));
    const cursor = cm.getCursor();
    expect(cm.getLine(cursor.line).slice(cursor.ch)).toBe('Go</a>');
  });

  it('with Prettier, formats a long page with the cursor at the top quickly', async () => {
    // Prettier's own cursor tracking diffs the node the cursor is in character
    // by character: with the cursor in an <html> around everything, a page
    // like this took seconds, and a real 50,000 character one 30.
    const rows = Array.from({ length: 300 }, (_, i) => `<tr><td class="c${i}">Row {{row-${i}}}</td><td><a href="/x?i=${i}">Go</a></td></tr>`);
    const value = `‸<html><body><table>${rows.join('')}</table></body></html>`;
    const start = Date.now();
    const cm = await formatted(value);
    expect(Date.now() - start).toBeLessThan(2000);
    expect(cm.getCursor()).toEqual(expect.objectContaining({ line: 0, ch: 0 }));
  });

  it('with Prettier, is one undo step', async () => {
    const value = '<div><p>x</p></div>';
    const cm = await formatted(value);
    cm.undo();
    expect(cm.getValue()).toBe(value);
  });

  it('with Prettier, leaves the code as it was, and says why, when it would change the Liquid', async () => {
    // Prettier's Liquid parser closes the {% if %} itself.
    const value = '<p>{% if x %}</p>';
    const cm = setupEditor(['source-format'], value, PRETTIER);
    provideFormatTools();
    press(cm, 'Shift-Alt-F');
    await vi.waitFor(() => expect(cm.getWrapperElement().querySelector('.slate-helper-notice')).not.toBeNull());
    expect(cm.getValue()).toBe(value);
  });

  it('with onOpen, formats the source view when it opens without marking it changed', async () => {
    await boot(ON_OPEN);
    provideFormatTools();
    const { cm, editor } = openSource('<div><p>x</p><p>y</p></div>');
    await vi.waitFor(() => expect(cm.getValue()).toBe('<div>\n  <p>x</p>\n  <p>y</p>\n</div>\n'));
    expect(editor.resetDirty).toHaveBeenCalled();
    cm.undo();
    expect(cm.getValue()).toBe('<div><p>x</p><p>y</p></div>');
  });

  it("with onOpen, doesn't overwrite what you typed while Prettier was loading", async () => {
    await boot(ON_OPEN);
    const { cm } = openSource('<div><p>x</p></div>');
    await sleep(50); // the watcher has seen the editor; Prettier hasn't loaded
    cm.replaceRange('!', { line: 0, ch: 0 }, null, '+input');
    provideFormatTools();
    await sleep(50);
    expect(cm.getValue()).toBe('!<div><p>x</p></div>');
  });

  it('labels the toolbar button Prettier when Prettier is on', async () => {
    const labels = [];
    for (const options of [{}, PRETTIER]) {
      await boot(options);
      const { cm } = openSource('');
      const source = document.createElement('a');
      source.className = 'cke_button cke_button__source';
      source.innerHTML = '<span class="cke_button_icon"></span><span class="cke_button_label">Source</span>';
      cm.getWrapperElement().before(source);
      await vi.waitFor(() => expect(document.querySelector('.slate-helper-format')).not.toBeNull());
      labels.push(document.querySelector('.slate-helper-format .cke_button_label').textContent);
    }
    expect(labels).toEqual(['Format', 'Prettier']);
  });

  it('only formats on open when Prettier is on too', async () => {
    await boot({ 'source-format.onOpen': true });
    provideFormatTools();
    const { cm } = openSource('<div><p>x</p></div>');
    await sleep(50);
    expect(cm.getValue()).toBe('<div><p>x</p></div>');
  });

  it('with Prettier, uses the config from the popup over the defaults', async () => {
    const config = JSON.stringify({ tabWidth: 4, singleAttributePerLine: true, printWidth: 40 });
    const cm = await formatted('<div><a href="/x" class="btn" target="_blank">Go</a></div>', { 'source-format.prettierConfig': config });
    expect(cm.getValue()).toBe([
      '<div>',
      '    <a',
      '        href="/x"',
      '        class="btn"',
      '        target="_blank"',
      '        >Go</a',
      '    >',
      '</div>',
      '',
    ].join('\n'));
  });

  it('with Prettier, leaves the code alone and says so when the config has a bad value', async () => {
    const value = '<div><p>x</p></div>';
    const cm = setupEditor(['source-format'], value, { ...PRETTIER, 'source-format.prettierConfig': '{ "trailingComma": "sometimes" }' });
    provideFormatTools();
    press(cm, 'Shift-Alt-F');
    await vi.waitFor(() => expect(cm.getWrapperElement().querySelector('.slate-helper-notice')).not.toBeNull());
    expect(cm.getWrapperElement().querySelector('.slate-helper-notice').textContent).toContain('trailingComma');
    expect(cm.getValue()).toBe(value);
  });

  it("puts the cursor back at the same text after Slate's tidying", async () => {
    // A stand-in for CKEditor's round trip: a new CodeMirror with tidy(data).
    const tidyFormat = async (value, tidy) => {
      await boot({});
      const { cm, editor } = openSource('');
      setValue(cm, value);
      let data;
      editor.setData = (d, { callback }) => { data = d; callback(); };
      editor.setMode = (mode, callback) => {
        editor.mode = mode;
        const cke = editor.container.$;
        cke.querySelector('.CodeMirror')?.remove();
        if (mode === 'source') CodeMirror(cke, { mode: 'liquid', value: tidy(data), indentUnit: 2 });
        callback();
      };
      await sleep(50); // the watcher has added Shift+Alt+F
      press(cm, 'Shift-Alt-F');
      await vi.waitFor(() => expect(editor.container.$.querySelector('.CodeMirror').CodeMirror).not.toBe(cm));
      return show(editor.container.$.querySelector('.CodeMirror').CodeMirror);
    };
    // It drops the empty <p>, lowercases tags and adds the / in <br />, so
    // counting characters alone would land early.
    expect(await tidyFormat('<DIV><p>one</p><p></p><p>two<BR>x‸y</p></DIV>', () => (
      '<div>\n<p>one</p>\n\n<p>two<br />\nxy</p>\n</div>\n'
    ))).toBe('<div>\n<p>one</p>\n\n<p>two<br />\nx‸y</p>\n</div>\n');
    // A cursor in a line's indentation goes to the start of that line's text.
    expect(await tidyFormat('<div>\n<p>a</p>\n‸    <p>b</p>\n</div>', () => (
      '<div>\n  <p>a</p>\n  <p>b</p>\n</div>\n'
    ))).toBe('<div>\n  <p>a</p>\n  ‸<p>b</p>\n</div>\n');
  });

  it('with onSave, formats the source view and then saves it', async () => {
    await boot(ON_SAVE);
    provideFormatTools();
    const { cm, save, saved } = openDialog('<div><p>x</p><p>y</p></div>');
    save.click();
    save.click(); // a second click while Prettier runs is the same save
    await vi.waitFor(() => expect(saved).toEqual([FORMATTED]));
    await sleep(20);
    expect(saved).toHaveLength(1);
    cm.undo();
    expect(cm.getValue()).toBe('<div><p>x</p><p>y</p></div>');
  });

  it('with onSave, formats before Save & Close too, and saves once', async () => {
    await boot(ON_SAVE);
    provideFormatTools();
    const { saveClose, saved } = openDialog('<div><p>x</p><p>y</p></div>');
    saveClose.click();
    await vi.waitFor(() => expect(saved).toEqual([FORMATTED]));
  });

  it("with onSave, saves the code as it was, and says why, when Prettier can't format it", async () => {
    await boot(ON_SAVE);
    provideFormatTools();
    const { cm, save, saved } = openDialog('<p>{% if x %}</p>');
    save.click();
    await vi.waitFor(() => expect(saved).toEqual(['<p>{% if x %}</p>']));
    expect(cm.getWrapperElement().querySelector('.slate-helper-notice').textContent).toContain('Saved without formatting');
  });

  it("with onSave, saves right away when the editor isn't in the source view", async () => {
    await boot(ON_SAVE);
    provideFormatTools();
    const { save, saved } = openDialog('<div><p>x</p><p>y</p></div>', 'wysiwyg');
    save.click();
    expect(saved).toEqual(['<div><p>x</p><p>y</p></div>']);
  });
});
