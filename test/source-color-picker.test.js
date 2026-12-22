import { describe, expect, it } from 'vitest';
import { setupEditor } from './helpers/codemirror.js';
import { sleep } from './helpers/load.js';

const colors = () => window.SlateHelperPage.colors;
const found = (text, opts) => {
  setupEditor(['source-color-picker'], '');
  return colors().find(text, opts).map((c) => c.text);
};

describe('source-color-picker: finding colors', () => {
  it('finds colors in style declarations but not in selectors or comments', () => {
    const text = '<style>a:not(#abc) { color: #fab; /* red */ border: 1px solid rgb(0, 0, 0); background: white }</style>';
    expect(found(text)).toEqual(['#fab', 'rgb(0, 0, 0)', 'white']);
  });

  it('finds colors in style and color attributes, not other attributes or text', () => {
    const text = '<td bgcolor="#eee" style="color: navy;"><a href="#bad">red #fff</a><font color=red>x</font></td>';
    expect(found(text)).toEqual(['#eee', 'navy', 'red']);
  });

  it('skips colors built from Liquid and finds color strings in Liquid', () => {
    const text = '{% assign c = "#0b3a82" %}<p style="color: #{{ c }}; background: rgb({{ r }}, 0, 0)">';
    expect(found(text)).toEqual(['#0b3a82']);
  });

  it('finds colors in JavaScript strings unless that option is off', () => {
    const text = "<script>el.style.color = '#fff'; el.style.cssText = 'border: 1px solid hsl(0, 0%, 50%); color: red'; x = 'red';</script>";
    expect(found(text)).toEqual(['#fff', 'hsl(0, 0%, 50%)', 'red', 'red']);
    expect(found(text, { js: false })).toEqual([]);
  });
});

describe('source-color-picker: formats', () => {
  it('writes a color back in the format it was read in', () => {
    setupEditor(['source-color-picker'], '');
    const roundTrip = (text, change = {}) => {
      const c = colors().parse(text);
      return colors().format({ ...c, ...change }, c.format);
    };
    expect(roundTrip('#ABC')).toBe('#ABC');
    expect(roundTrip('#abc', { r: 0x12 })).toBe('#12bbcc');
    expect(roundTrip('#abc', { a: 0.5 })).toBe('#aabbcc80');
    expect(roundTrip('rgb(1,2,3)', { a: 0.5 })).toBe('rgba(1,2,3,0.5)');
    expect(roundTrip('rgb(1 2 3)', { a: 0.5 })).toBe('rgb(1 2 3 / 0.5)');
    expect(roundTrip('hsl(120, 50%, 40%)')).toBe('hsl(120, 50%, 40%)');
    expect(roundTrip('Red')).toBe('Red');
    expect(roundTrip('red', { g: 1 })).toBe('#ff0100');
  });
});

describe('source-color-picker: picker', () => {
  const openFirst = async (cm) => {
    await sleep(40);
    const swatch = cm.getWrapperElement().querySelector('.slate-helper-color-swatch');
    swatch.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return colors().picker();
  };

  it('adds a swatch per color and edits the color from the text box as one undo step', async () => {
    const cm = setupEditor(['source-color-picker'], '<p style="color: #fff; background: red">');
    await sleep(40);
    expect(cm.getWrapperElement().querySelectorAll('.slate-helper-color-swatch')).toHaveLength(2);

    const picker = await openFirst(cm);
    const input = picker.querySelector('input');
    for (const value of ['#00', '#000', 'rgb(1, 2, 3)']) {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    expect(cm.getValue()).toBe('<p style="color: rgb(1, 2, 3); background: red">');
    cm.undo();
    expect(cm.getValue()).toBe('<p style="color: #fff; background: red">');
  });

  it('switches format from the header and restores the original', async () => {
    const cm = setupEditor(['source-color-picker'], '<p style="color: #ff0000">');
    const picker = await openFirst(cm);
    picker.querySelector('.slate-helper-color-value').click();
    expect(cm.getValue()).toBe('<p style="color: rgb(255, 0, 0)">');
    picker.querySelector('.slate-helper-color-value').click();
    expect(cm.getValue()).toBe('<p style="color: hsl(0, 100%, 50%)">');
    picker.querySelector('.slate-helper-color-original').click();
    expect(cm.getValue()).toBe('<p style="color: #ff0000">');
  });

  it('closes on Esc and on edits it did not make', async () => {
    const cm = setupEditor(['source-color-picker'], '<p style="color: #fff">');
    await openFirst(cm);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(colors().picker()).toBe(null);
    await openFirst(cm);
    cm.replaceRange('x', { line: 0, ch: 0 });
    expect(colors().picker()).toBe(null);
  });
});
