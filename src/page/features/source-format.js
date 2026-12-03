// Source view: a "Format" toolbar button (and Shift+Alt+F) that tidies the
// code without saving or closing.
//
// By default that's Slate's own tidying: CKEditor re-indents HTML when it
// loads content into the WYSIWYG view (why the source looks formatted after
// Save & Close and reopening, but not after a plain Save), so Format does that
// round trip in place.
//
// With the prettier option on (off by default), it's Prettier with Shopify's
// Liquid plugin (src/vendor/format-tools.js, loaded the first time you
// format), so the CSS in <style>, the JavaScript in <script> and {% if %} /
// {% for %} blocks are laid out too. That's for working in the source view:
// Slate re-formats its own way the next time the editor opens.
// Prettier only moves Liquid around: each {{ }} and {% %} is put back exactly
// as written, since Slate's Liquid isn't Shopify's (it would add {%- -%}
// trimming, respace {{x}} and rewrite {% if {{x}} %}). When Prettier can't
// format the code, Format falls back to Slate's tidying.
//
// With onOpen on as well (off by default), the source view is formatted with
// Prettier each time it opens (formatOnOpen). With onSave, Save in a dialog
// whose editor is in the source view formats with Prettier first, then saves
// (formatOnSave).
(() => {
  const SHP = window.SlateHelperPage;
  const BUTTON_CLASS = 'slate-helper-format';
  const NOTICE_CLASS = 'slate-helper-format-notice';

  // Prettier options. The person's config (the prettierConfig option, JSON the
  // popup has checked) goes over these; parser and plugins are always ours.
  const CONFIG = {
    printWidth: 120,
    tabWidth: SHP.INDENT.length,
    useTabs: false,
    // 'css' keeps whitespace that renders (inline tags in email copy) as it is;
    // 'ignore' would split "</a>." onto two lines, which shows as "link .".
    htmlWhitespaceSensitivity: 'css',
  };

  /** A problem with the person's config, not with the code. */
  class ConfigError extends Error {}
  // How Prettier words a bad option value.
  const PRETTIER_OPTION_ERROR = /^Invalid \w+ value\./;

  const prettierOptions = () => {
    const text = SHP.optionValue('source-format', 'prettierConfig');
    if (typeof text !== 'string' || !text.trim()) return { ...CONFIG };
    let custom;
    try {
      custom = JSON.parse(text);
    } catch (e) {
      throw new ConfigError(`it isn't valid JSON (${e.message})`);
    }
    if (!custom || typeof custom !== 'object' || Array.isArray(custom)) throw new ConfigError('it must be a JSON object');
    return { ...CONFIG, ...custom };
  };

  /** The Prettier parser for the editor's mode. */
  const parserFor = (cm) => {
    const mode = cm.getOption('mode');
    const name = String((mode && mode.name) || mode).toLowerCase();
    if (/css$/.test(name)) return 'css';
    if (/javascript|json/.test(name)) return 'babel';
    return 'liquid-html';
  };

  // Every {{ }} and {% %}. A {% %} swallows any {{ }} inside it ({% if {{x}} %}).
  const LIQUID = /\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g;
  const liquidKind = (tag) => (tag.startsWith('{{') ? '{{' : tag.match(/^\{%-?\s*(\w*)/)[1]);

  /**
   * Put the input's Liquid tags back into Prettier's output, in order. null
   * when the tags don't line up one to one, which would mean Prettier changed
   * more than layout.
   */
  const restoreLiquid = (input, output) => {
    const before = [...input.matchAll(LIQUID)];
    const after = [...output.matchAll(LIQUID)];
    if (before.length !== after.length) return null;
    if (before.some((m, i) => liquidKind(m[0]) !== liquidKind(after[i][0]))) return null;
    let text = '';
    let last = 0;
    after.forEach((m, i) => {
      text += output.slice(last, m.index) + before[i][0];
      last = m.index + m[0].length;
    });
    return text + output.slice(last);
  };

  // What formatting adds and removes: whitespace, and the semicolons and
  // commas Prettier puts in or takes out of CSS and JavaScript.
  const LAYOUT = /[\s;,]/;

  /**
   * Where cursor (an offset in input) lands in output: after as many
   * characters that aren't LAYOUT as came before it. That's the same spot, or
   * close to it where Prettier changed more (parentheses around an arrow
   * function's argument, say). Not Prettier's own cursorOffset: that diffs the
   * text of the node the cursor is in, character by character, which is
   * quadratic. With the cursor in an <html> around everything, a 50,000
   * character page took 30 seconds and froze the tab.
   */
  const mapCursor = (input, output, cursor) => {
    let wanted = 0;
    for (let i = 0; i < cursor; i += 1) if (!LAYOUT.test(input[i])) wanted += 1;
    if (!wanted) return 0;
    for (let i = 0; i < output.length; i += 1) {
      if (!LAYOUT.test(output[i])) {
        wanted -= 1;
        if (!wanted) return i + 1;
      }
    }
    return output.length;
  };

  /**
   * Format text with Prettier: { text, cursor }, or throws with a message for
   * the person (Prettier's, with its line number). A ConfigError means the
   * config is wrong, so nothing was formatted.
   */
  const prettierFormat = async (text, cursor, parser) => {
    const options = prettierOptions();
    const { prettier, plugins } = await SHP.load('format-tools');
    let formatted;
    try {
      formatted = await prettier.format(text, { ...options, parser, plugins });
    } catch (e) {
      const line = e.loc?.start?.line;
      const message = String(e.message || e).split('\n')[0].replace(/\s*\(\d+:\d+\)$/, '');
      if (PRETTIER_OPTION_ERROR.test(message)) throw new ConfigError(message);
      throw new Error(line ? `${message} (line ${line})` : message);
    }
    if (parser === 'liquid-html') {
      formatted = restoreLiquid(text, formatted);
      if (formatted == null) throw new Error('it would have changed the Liquid tags (is an {% if %} or {% for %} not closed?)');
    }
    return { text: formatted, cursor: mapCursor(text, formatted, cursor) };
  };

  /** A short message in the editor's corner that goes away by itself. */
  const notice = (cm, message) => {
    SHP.injectStyle('format-notice', `
      .${NOTICE_CLASS} {
        position: absolute; right: 8px; bottom: 8px; z-index: 10; max-width: 70%;
        padding: 4px 8px; border-radius: 4px; background: #333; color: #fff;
        font: 12px/1.4 system-ui, sans-serif; pointer-events: none;
      }
    `);
    const wrapper = cm.getWrapperElement();
    wrapper.querySelector(`.${NOTICE_CLASS}`)?.remove();
    const el = document.createElement('div');
    el.className = NOTICE_CLASS;
    el.textContent = message;
    wrapper.appendChild(el);
    setTimeout(() => el.remove(), 6000);
  };

  const modeSwitch = (editor, mode) => new Promise((resolve) => editor.setMode(mode, resolve));
  const codeMirrorOf = (editor) => editor.container.$.querySelector('.CodeMirror')?.CodeMirror;

  // Set on a CKEditor while Format's own round trip reopens its source view,
  // so that reopening isn't formatted as if you'd opened it.
  const ROUND_TRIP = 'slateHelperFormatRoundTrip';

  // Slate's own tidying: a round trip through CKEditor's WYSIWYG view.
  const ckeditorFormat = async (editor) => {
    const cm = codeMirrorOf(editor);
    const line = cm.getCursor().line;
    const { top } = cm.getScrollInfo();
    const data = cm.getValue();
    await modeSwitch(editor, 'wysiwyg');
    await new Promise((resolve) => editor.setData(data, { callback: resolve }));
    editor[ROUND_TRIP] = true;
    await modeSwitch(editor, 'source');
    // Line numbers shift when formatting, so this lands close to, not exactly
    // at, where you were.
    const formatted = codeMirrorOf(editor);
    if (formatted) {
      formatted.focus();
      formatted.setCursor({ line: Math.min(line, formatted.lineCount() - 1), ch: 0 });
      formatted.scrollTo(null, top);
    }
    return formatted;
  };

  let busy = false;
  /** Format cm; editor is its CKEditor, if it's in one (for the fallback). */
  const format = async (cm, editor) => {
    if (busy || (editor && editor.mode !== 'source')) return;
    const prettier = SHP.option('source-format', 'prettier');
    if (!prettier && !editor) return;
    busy = true;
    try {
      if (!prettier) {
        await ckeditorFormat(editor);
        return;
      }
      const text = cm.getValue();
      const cursor = cm.indexFromPos(cm.getCursor());
      let result;
      try {
        result = await prettierFormat(text, cursor, parserFor(cm));
      } catch (e) {
        SHP.log('format: Prettier failed', e);
        if (e instanceof ConfigError) {
          // Not Slate's tidying instead: the config is what needs fixing.
          notice(cm, `Didn't format: check the Prettier config in Slate Helper's popup. ${e.message}`);
        } else if (editor) {
          const formatted = await ckeditorFormat(editor);
          if (formatted) notice(formatted, `Couldn't format with Prettier: ${e.message}. Used Slate's basic formatting instead.`);
        } else {
          notice(cm, `Couldn't format: ${e.message}.`);
        }
        return;
      }
      if (result.text === text) {
        // Already formatted, or HTML the Liquid parser gave up on: it leaves
        // that as written rather than failing.
        notice(cm, 'No changes. (Prettier leaves HTML it can\'t parse, like unclosed tags, as written.)');
      } else {
        const { top } = cm.getScrollInfo();
        cm.operation(() => {
          cm.replaceRange(result.text, { line: 0, ch: 0 }, { line: cm.lastLine() }, '+format');
          cm.setCursor(cm.posFromIndex(result.cursor));
          cm.scrollTo(null, top);
        });
      }
      cm.focus();
    } finally {
      busy = false;
    }
  };

  /**
   * The onOpen option: format with Prettier when a CKEditor's source view
   * opens (Slate makes a new CodeMirror each time). Quiet unless it can't: no
   * fallback to Slate's tidying, which is what the code just came out of. If
   * you type, or leave the source view, before Prettier is done, it's skipped.
   */
  const formatOnOpen = async (cm, editor) => {
    if (editor[ROUND_TRIP]) {
      editor[ROUND_TRIP] = false;
      return;
    }
    if (busy || editor.mode !== 'source') return;
    busy = true;
    try {
      const text = cm.getValue();
      const generation = cm.changeGeneration();
      // Formatting isn't an edit: if CKEditor saw no changes before, it sees none after.
      const wasDirty = editor.checkDirty?.();
      let result;
      try {
        result = await prettierFormat(text, cm.indexFromPos(cm.getCursor()), parserFor(cm));
      } catch (e) {
        SHP.log('format on open: Prettier failed', e);
        if (!cm.getWrapperElement().isConnected) return;
        notice(cm, e instanceof ConfigError
          ? `Didn't format on open: check the Prettier config in Slate Helper's popup. ${e.message}`
          : `Didn't format with Prettier on open: ${e.message}.`);
        return;
      }
      const stillOpen = cm.getWrapperElement().isConnected && editor.mode === 'source' && codeMirrorOf(editor) === cm;
      if (!stillOpen || !cm.isClean(generation) || result.text === text) return;
      const { top } = cm.getScrollInfo();
      cm.operation(() => {
        cm.replaceRange(result.text, { line: 0, ch: 0 }, { line: cm.lastLine() }, '+format');
        cm.setCursor(cm.posFromIndex(result.cursor));
        cm.scrollTo(null, top);
      });
      if (wasDirty === false) editor.resetDirty?.();
    } finally {
      busy = false;
    }
  };

  // Slate's Save onclick (FW.Lazy.Commit with cmd 'save', not Save as Copy),
  // or editor-keep-open's Save & Close, which clicks Save itself.
  const isSaveButton = (button) => button.classList.contains('slate-helper-save-close')
    || /FW\.Lazy\.Commit\(this,\s*\{\s*cmd:\s*'save'\s*[,}]/.test(button.getAttribute('onclick') || '');

  // Prettier that hasn't loaded or answered by now isn't coming: save as is.
  const SAVE_FORMAT_TIMEOUT = 10000;

  /**
   * The onSave option: format each source view in the dialog with Prettier
   * before its Save runs. Quiet unless it can't; then that editor is saved as
   * it was and a notice says why. Never stops the save.
   */
  const formatForSave = (cms) => Promise.all(cms.map(async (cm) => {
    const text = cm.getValue();
    const generation = cm.changeGeneration();
    let result;
    try {
      const timeout = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Prettier took too long to load')), SAVE_FORMAT_TIMEOUT);
      });
      result = await Promise.race([prettierFormat(text, cm.indexFromPos(cm.getCursor()), parserFor(cm)), timeout]);
    } catch (e) {
      SHP.log('format on save: Prettier failed', e);
      if (cm.getWrapperElement().isConnected) {
        notice(cm, e instanceof ConfigError
          ? `Saved without formatting: check the Prettier config in Slate Helper's popup. ${e.message}`
          : `Saved without formatting: ${e.message}.`);
      }
      return;
    }
    if (!cm.getWrapperElement().isConnected || !cm.isClean(generation) || result.text === text) return;
    const { top } = cm.getScrollInfo();
    cm.operation(() => {
      cm.replaceRange(result.text, { line: 0, ch: 0 }, { line: cm.lastLine() }, '+format');
      cm.setCursor(cm.posFromIndex(result.cursor));
      cm.scrollTo(null, top);
    });
  }));

  // A Save waiting for Prettier (another click meanwhile is the same save).
  let saveFormatting = false;
  // Set on window while that Save is clicked again (and Save & Close's own
  // click on Save inside it), so it goes through to Slate. On window, not in
  // here, so that no other copy of this listener holds it again.
  const FORMATTED_SAVE = 'slateHelperFormattedSave';

  // Runs before any other click handler (window, capture phase), including
  // Slate's onclick and editor-keep-open's: holds a Save click in a dialog
  // with a source view open, formats, then clicks the same button again.
  const onSaveClick = (e) => {
    if (window[FORMATTED_SAVE]) return;
    const button = e.target.closest?.('.dialog_host .action button');
    if (!button || !isSaveButton(button)) return;
    const cms = [...button.closest('.dialog_host').querySelectorAll('.cke')]
      .map((cke) => SHP.ckeditorFor(cke))
      .filter((editor) => editor?.mode === 'source')
      .map(codeMirrorOf)
      .filter(Boolean);
    if (!cms.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (saveFormatting) return;
    saveFormatting = true;
    formatForSave(cms).finally(() => {
      saveFormatting = false;
      if (!button.isConnected) return; // the dialog closed meanwhile
      window[FORMATTED_SAVE] = true;
      try {
        button.click();
      } finally {
        window[FORMATTED_SAVE] = false;
      }
    });
  };

  // A toolbar button after Find/Replace, with the other code-editing tools,
  // named for what it does: Prettier, when that option's on.
  const addButton = (editor) => {
    const prettier = SHP.option('source-format', 'prettier');
    SHP.addToolbarButton(editor, {
      className: BUTTON_CLASS,
      label: prettier ? 'Prettier' : 'Format',
      ariaLabel: prettier ? 'Format with Prettier' : 'Format code',
      title: prettier ? 'Format with Prettier (Shift+Alt+F)' : 'Format code (Shift+Alt+F)',
      after: ['.cke_button__replace'],
      onClick: () => {
        const cm = codeMirrorOf(editor);
        if (cm) format(cm, editor);
      },
    });
  };

  SHP.registerFeature('source-format', () => {
    const prettier = SHP.option('source-format', 'prettier');
    const onOpen = prettier && SHP.option('source-format', 'onOpen');
    const onSave = prettier && SHP.option('source-format', 'onSave');
    if (onSave) window.addEventListener('click', onSaveClick, true);
    SHP.onCKEditor((editor) => {
      addButton(editor);
      // Load Prettier now, so it's there by the time it's needed.
      if (onOpen || onSave) SHP.load('format-tools');
    });
    SHP.onCodeMirror((cm) => {
      const cke = cm.getWrapperElement().closest('.cke');
      const editorOf = () => (cke && SHP.ckeditorFor(cke)) || null;
      cm.addKeyMap({
        name: 'slate-helper-format',
        'Shift-Alt-F': () => format(cm, editorOf()),
      });
      const editor = editorOf();
      if (onOpen && editor) formatOnOpen(cm, editor);
    });
  });
})();
