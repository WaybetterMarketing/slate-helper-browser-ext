import { describe, expect, it } from 'vitest';
import { press, setupEditor, show } from './helpers/codemirror.js';

const editor = (value, options) => setupEditor(['source-indent'], value, options);

describe('source-indent', () => {
  it('Tab inserts spaces up to the next 2-space stop', () => {
    const cm = editor('‸x');
    press(cm, 'Tab');
    expect(show(cm)).toBe('  ‸x');
    const cm2 = editor(' ‸x');
    press(cm2, 'Tab');
    expect(show(cm2)).toBe('  ‸x');
  });

  it('Tab on a blank line indented too little goes straight to the right indent', () => {
    const cm = editor('<div>\n  <ul>\n    <li>\n‸\n    </li>\n  </ul>\n</div>');
    press(cm, 'Tab');
    expect(show(cm)).toBe('<div>\n  <ul>\n    <li>\n      ‸\n    </li>\n  </ul>\n</div>');
    // There already: one more level, as usual.
    press(cm, 'Tab');
    expect(show(cm)).toBe('<div>\n  <ul>\n    <li>\n        ‸\n    </li>\n  </ul>\n</div>');

    const partway = editor('{% if a %}\n  <div>\n  ‸\n  </div>\n{% endif %}');
    press(partway, 'Tab');
    expect(show(partway)).toBe('{% if a %}\n  <div>\n    ‸\n  </div>\n{% endif %}');

    const tabs = editor('<div>\n\t<div>\n‸\n\t</div>\n</div>');
    press(tabs, 'Tab');
    expect(show(tabs)).toBe('<div>\n\t<div>\n\t\t‸\n\t</div>\n</div>');

    // A line with text still gets one level.
    const text = editor('<div>\n‸<p>a</p>\n</div>');
    press(text, 'Tab');
    expect(show(text)).toBe('<div>\n  ‸<p>a</p>\n</div>');
  });

  it('Tab with a selection indents the lines', () => {
    const cm = editor('‸a\nb‸');
    press(cm, 'Tab');
    expect(cm.getValue()).toBe('  a\n  b');
  });

  it('Backspace in leading spaces removes a whole level', () => {
    const cm = editor('    ‸x');
    press(cm, 'Backspace');
    expect(show(cm)).toBe('  ‸x');
    const cm2 = editor('   ‸x');
    press(cm2, 'Backspace');
    expect(show(cm2)).toBe('  ‸x');
  });

  it('Backspace after text deletes one character', () => {
    const cm = editor('ab  ‸');
    press(cm, 'Backspace');
    expect(show(cm)).toBe('ab ‸');
  });

  it('Enter between a tag pair splits and indents', () => {
    const cm = editor('  <div class="a">‸</div>');
    press(cm, 'Enter');
    expect(show(cm)).toBe('  <div class="a">\n    ‸\n  </div>');
  });

  it('Enter between a Liquid block and its end tag splits and indents', () => {
    const cm = editor('{% if x %}‸{% endif %}');
    press(cm, 'Enter');
    expect(show(cm)).toBe('{% if x %}\n  ‸\n{% endif %}');
  });

  it('Enter inside a Liquid block keeps the block\'s indent', () => {
    const cm = editor('<ul>\n  {% for i in list %}\n    <li>{{ i }}</li>‸\n  {% endfor %}\n</ul>');
    press(cm, 'Enter');
    expect(show(cm)).toBe('<ul>\n  {% for i in list %}\n    <li>{{ i }}</li>\n    ‸\n  {% endfor %}\n</ul>');

    const afterElse = editor('{% if x %}\n  a\n{% else %}‸');
    press(afterElse, 'Enter');
    expect(show(afterElse)).toBe('{% if x %}\n  a\n{% else %}\n  ‸');
  });

  it('Enter inside a Liquid block doesn\'t indent code that isn\'t indented', () => {
    const cm = editor('{% if x %}\n<p>a</p>‸');
    press(cm, 'Enter');
    expect(show(cm)).toBe('{% if x %}\n<p>a</p>\n‸');
  });

  it('Enter inside an HTML comment keeps the line\'s indent', () => {
    // CodeMirror starts a line in a comment at column 0, and the open {% if %}
    // used to put it one level in from that block instead.
    const cm = editor('{% if a %}\n  <div>\n    <div>\n      <!--\n      {% if b %}\n        x\n      {% endif %}‸\n    </div>\n  </div>\n{% endif %}');
    press(cm, 'Enter');
    expect(show(cm)).toBe('{% if a %}\n  <div>\n    <div>\n      <!--\n      {% if b %}\n        x\n      {% endif %}\n      ‸\n    </div>\n  </div>\n{% endif %}');

    const noBlock = editor('<div>\n  <!--\n    note‸');
    press(noBlock, 'Enter');
    expect(show(noBlock)).toBe('<div>\n  <!--\n    note\n    ‸');

    const closed = editor('{% if a %}\n  <div>\n    <!-- note -->‸');
    press(closed, 'Enter');
    expect(show(closed)).toBe('{% if a %}\n  <div>\n    <!-- note -->\n    ‸');
  });

  it('Enter in tab-indented code indents with tabs, a whole tab per level', () => {
    // Slate's own formatting indents with tabs; CodeMirror added 2 spaces to
    // the parent's tab, landing between levels.
    const after = (value) => {
      const cm = editor(value);
      press(cm, 'Enter');
      return show(cm).split('\n').find((l) => l.includes('‸'));
    };
    expect(after('<div>\n\t<div>‸\n\t</div>\n</div>')).toBe('\t\t‸');
    expect(after('<div>\n\t<div>\n\t\t<p>a</p>‸\n\t</div>\n</div>')).toBe('\t\t‸');
    expect(after('<div>\n\t<div>\n\t</div>‸\n</div>')).toBe('\t‸');
    expect(after('<div>\n\t<div>‸</div>\n</div>')).toBe('\t\t‸'); // between the pair
  });

  it('Enter in a tag with one attribute per line indents them one level, and > back at the tag', () => {
    const cm = editor('<div>\n  <a‸\n</div>');
    press(cm, 'Enter');
    expect(show(cm)).toBe('<div>\n  <a\n    ‸\n</div>');

    const attr = editor('<a\n  class="x"‸\n>');
    press(attr, 'Enter');
    expect(show(attr)).toBe('<a\n  class="x"\n  ‸\n>');

    const close = editor('<a\n  class="x"‸>Go</a>');
    press(close, 'Enter');
    expect(show(close)).toBe('<a\n  class="x"\n‸>Go</a>');

    const content = editor('<a\n  class="x"\n>‸');
    press(content, 'Enter');
    expect(show(content)).toBe('<a\n  class="x"\n>\n  ‸');
  });

  it('Enter in a script after Liquid in a string keeps the script\'s indent', () => {
    const cm = editor("<script>\n  function go() {\n    console.log('{{x}}');‸\n  }\n</script>");
    press(cm, 'Enter');
    expect(show(cm)).toBe("<script>\n  function go() {\n    console.log('{{x}}');\n    ‸\n  }\n</script>");

    const callback = editor("<script>\n  $('.x').on('click', function () {‸\n</script>");
    press(callback, 'Enter');
    expect(show(callback)).toBe("<script>\n  $('.x').on('click', function () {\n    ‸\n</script>");
  });

  it('Enter before {% when %} keeps it inside its {% case %}', () => {
    const first = editor('{% case x %}‸{% when 1 %}\n{% endcase %}');
    press(first, 'Enter');
    expect(show(first)).toBe('{% case x %}\n  ‸{% when 1 %}\n{% endcase %}');

    const next = editor('{% case x %}\n  {% when 1 %}\n    a‸{% when 2 %}\n{% endcase %}');
    press(next, 'Enter');
    expect(show(next)).toBe('{% case x %}\n  {% when 1 %}\n    a\n  ‸{% when 2 %}\n{% endcase %}');
  });

  it('Enter after an opening tag picked by Liquid indents one level', () => {
    const cm = editor('<div>\n  {% if a %}<div class="x">{% else %}<div class="y">{% endif %}‸\n  </div>\n</div>');
    press(cm, 'Enter');
    expect(show(cm)).toBe('<div>\n  {% if a %}<div class="x">{% else %}<div class="y">{% endif %}\n    ‸\n  </div>\n</div>');
  });

  it('Enter before a Liquid end tag lines it up with its block', () => {
    const cm = editor('<div>\n  {% if x %}\n    a‸{% endif %}\n</div>');
    press(cm, 'Enter');
    expect(show(cm)).toBe('<div>\n  {% if x %}\n    a\n  ‸{% endif %}\n</div>');
  });

  it('a closing tag\'s re-indent doesn\'t pull its line out of a Liquid block', () => {
    // What CodeMirror does when you type the ">" of </p>.
    const cm = editor('<ul>\n  {% for i in list %}\n    <p>x</p>‸\n  {% endfor %}\n</ul>');
    cm.indentLine(2, 'smart');
    expect(cm.getLine(2)).toBe('    <p>x</p>');

    const outside = editor('<ul>\n    <p>x</p>‸\n</ul>');
    outside.indentLine(1, 'smart');
    expect(outside.getLine(1)).toBe('  <p>x</p>');
  });

  it('Shift-Tab still outdents inside a Liquid block', () => {
    const cm = editor('{% if x %}\n  ‸a\n{% endif %}');
    press(cm, 'Shift-Tab');
    expect(cm.getLine(1)).toBe('a');
  });

  it('Enter between CSS braces splits and indents', () => {
    const cm = editor('<style>.a {‸}</style>');
    press(cm, 'Enter');
    expect(show(cm)).toBe('<style>.a {\n  ‸\n}</style>');
  });

  it('Enter between mismatched tags is left to CodeMirror', () => {
    const cm = editor('<div>‸</span>');
    press(cm, 'Enter');
    expect(cm.getValue().split('\n')).toHaveLength(2);
  });

  it('re-indents pasted lines to the cursor', () => {
    const cm = editor('    ‸');
    cm.replaceSelection('<ul>\n      <li>a</li>\n    </ul>', null, 'paste');
    expect(cm.getValue()).toBe('    <ul>\n      <li>a</li>\n    </ul>');
  });

  it('options switch keys off', () => {
    const cm = editor('‸x', { 'source-indent.tab': false });
    expect(cm.state.keyMaps.some((m) => m.Tab)).toBe(false);
  });

  it('stops Slate splitting block tags as you type, unless asked to', () => {
    const slate = { autoCloseTags: { whenClosing: true, indentTags: ['div', 'p'] } };
    const cm = setupEditor(['source-indent'], '', {}, slate);
    expect(cm.getOption('autoCloseTags')).toEqual({ whenClosing: true, indentTags: [] });

    const kept = setupEditor(['source-indent'], '', { 'source-indent.splitOnType': true }, slate);
    expect(kept.getOption('autoCloseTags').indentTags).toEqual(['div', 'p']);
  });
});
