// Source view: a "Wrap" toolbar button that turns line wrapping on and off.
// Its "Wrap long lines" option (source-wrap-button.wrap, on like Slate) sets
// wrapping when the page loads. The button changes every source view on the
// page, and saves the choice as that option for the next page you open: the
// page asks the isolated world to save it (slate-helper:set-setting, which
// main.js only accepts for the settings in SH.PAGE_SETTINGS).
(() => {
  const SHP = window.SlateHelperPage;
  const BUTTON_CLASS = 'slate-helper-wrap';
  // text--wrap from IBM's Carbon icon set (Apache 2.0), its two bars written as
  // path commands; the original SVG and the license are in src/vendor/carbon-icons/.
  const ICON = 'M4,5h24v2H4ZM24.5232,14H4v2H24.5a3.5,3.5,0,0,1,0,7H18.8281l2.586-2.5859L20,19l-5,5,5,5,1.4141-1.4141L18.8281,25H24.533a5.5,5.5,0,0,0-.01-11ZM4,23h8v2H4Z';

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
    button.title = on ? 'Toggle line wrap off.' : 'Toggle line wrap on.';
  };

  SHP.registerFeature('source-wrap-button', () => {
    // Wrapping is Slate's default, so only turning it off needs doing.
    if (!SHP.option('source-wrap-button', 'wrap')) SHP.lineWrap.set(true);
    SHP.onCKEditor((editor) => {
      const button = SHP.addToolbarButton(editor, {
        className: BUTTON_CLASS,
        label: 'Wrap',
        icon: ICON,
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
