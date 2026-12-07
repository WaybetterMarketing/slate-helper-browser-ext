// Source view: a "Wrap" toolbar button that turns line wrapping on and off.
// Its "Wrap long lines" option (source-wrap-button.wrap, on like Slate) sets
// wrapping when the page loads. The button changes every source view on the
// page, and saves the choice as that option for the next page you open: the
// page asks the isolated world to save it (slate-helper:set-setting, which
// main.js only accepts for the settings in SH.PAGE_SETTINGS).
(() => {
  const SHP = window.SlateHelperPage;
  const BUTTON_CLASS = 'slate-helper-wrap';

  const toggle = () => {
    const wrap = !SHP.lineWrap.wraps();
    SHP.lineWrap.set(!wrap);
    document.dispatchEvent(new CustomEvent('slate-helper:set-setting', {
      detail: JSON.stringify({ key: 'source-wrap-button.wrap', value: wrap }),
    }));
  };

  const showState = (button) => {
    const on = SHP.lineWrap.wraps();
    // CKEditor's own pressed look, as on its Source button in source view.
    button.classList.toggle('cke_button_on', on);
    button.classList.toggle('cke_button_off', !on);
    button.setAttribute('aria-pressed', String(on));
    button.title = on ? 'Long lines wrap. Click to keep them on one line.' : 'Long lines stay on one line. Click to wrap them.';
  };

  SHP.registerFeature('source-wrap-button', () => {
    // Wrapping is Slate's default, so only turning it off needs doing.
    if (!SHP.option('source-wrap-button', 'wrap')) SHP.lineWrap.set(true);
    SHP.onCKEditor((editor) => {
      const button = SHP.addToolbarButton(editor, {
        className: BUTTON_CLASS,
        label: 'Wrap',
        ariaLabel: 'Wrap long lines',
        title: '',
        after: ['.slate-helper-format', '.cke_button__replace'],
        onClick: () => {
          toggle();
          SHP.sourceEditorOf(editor)?.focus();
        },
      });
      if (button) showState(button);
    });
    // Every Wrap button on the page shows the same setting.
    SHP.lineWrap.onChange(() => document.querySelectorAll(`.${BUTTON_CLASS}`).forEach(showState));
  });
})();
