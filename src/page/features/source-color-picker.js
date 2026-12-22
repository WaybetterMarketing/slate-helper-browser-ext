// Source view: a small swatch before each color in the code. Clicking it opens
// a picker (saturation/brightness square, hue and opacity sliders, a text box)
// that edits the color in place, in the format it was written in.
//
// Colors are found in <style> declaration values, style="" attributes, color
// attributes (bgcolor=, color=, fill=, ...), JavaScript strings and Liquid
// strings. Liquid is masked first, so "#{{ x }}" or "rgb({{ r }}, 0, 0)" isn't
// a color.
(() => {
  const SHP = window.SlateHelperPage;
  const P = 'slate-helper-color';

  // --- Colors as text --------------------------------------------------------------

  // CSS named colors, as name:rrggbb.
  const NAMED = Object.fromEntries((
    'aliceblue:f0f8ff,antiquewhite:faebd7,aqua:00ffff,aquamarine:7fffd4,azure:f0ffff,beige:f5f5dc,bisque:ffe4c4,'
    + 'black:000000,blanchedalmond:ffebcd,blue:0000ff,blueviolet:8a2be2,brown:a52a2a,burlywood:deb887,cadetblue:5f9ea0,'
    + 'chartreuse:7fff00,chocolate:d2691e,coral:ff7f50,cornflowerblue:6495ed,cornsilk:fff8dc,crimson:dc143c,cyan:00ffff,'
    + 'darkblue:00008b,darkcyan:008b8b,darkgoldenrod:b8860b,darkgray:a9a9a9,darkgreen:006400,darkgrey:a9a9a9,'
    + 'darkkhaki:bdb76b,darkmagenta:8b008b,darkolivegreen:556b2f,darkorange:ff8c00,darkorchid:9932cc,darkred:8b0000,'
    + 'darksalmon:e9967a,darkseagreen:8fbc8f,darkslateblue:483d8b,darkslategray:2f4f4f,darkslategrey:2f4f4f,'
    + 'darkturquoise:00ced1,darkviolet:9400d3,deeppink:ff1493,deepskyblue:00bfff,dimgray:696969,dimgrey:696969,'
    + 'dodgerblue:1e90ff,firebrick:b22222,floralwhite:fffaf0,forestgreen:228b22,fuchsia:ff00ff,gainsboro:dcdcdc,'
    + 'ghostwhite:f8f8ff,gold:ffd700,goldenrod:daa520,gray:808080,green:008000,greenyellow:adff2f,grey:808080,'
    + 'honeydew:f0fff0,hotpink:ff69b4,indianred:cd5c5c,indigo:4b0082,ivory:fffff0,khaki:f0e68c,lavender:e6e6fa,'
    + 'lavenderblush:fff0f5,lawngreen:7cfc00,lemonchiffon:fffacd,lightblue:add8e6,lightcoral:f08080,lightcyan:e0ffff,'
    + 'lightgoldenrodyellow:fafad2,lightgray:d3d3d3,lightgreen:90ee90,lightgrey:d3d3d3,lightpink:ffb6c1,'
    + 'lightsalmon:ffa07a,lightseagreen:20b2aa,lightskyblue:87cefa,lightslategray:778899,lightslategrey:778899,'
    + 'lightsteelblue:b0c4de,lightyellow:ffffe0,lime:00ff00,limegreen:32cd32,linen:faf0e6,magenta:ff00ff,maroon:800000,'
    + 'mediumaquamarine:66cdaa,mediumblue:0000cd,mediumorchid:ba55d3,mediumpurple:9370db,mediumseagreen:3cb371,'
    + 'mediumslateblue:7b68ee,mediumspringgreen:00fa9a,mediumturquoise:48d1cc,mediumvioletred:c71585,'
    + 'midnightblue:191970,mintcream:f5fffa,mistyrose:ffe4e1,moccasin:ffe4b5,navajowhite:ffdead,navy:000080,'
    + 'oldlace:fdf5e6,olive:808000,olivedrab:6b8e23,orange:ffa500,orangered:ff4500,orchid:da70d6,palegoldenrod:eee8aa,'
    + 'palegreen:98fb98,paleturquoise:afeeee,palevioletred:db7093,papayawhip:ffefd5,peachpuff:ffdab9,peru:cd853f,'
    + 'pink:ffc0cb,plum:dda0dd,powderblue:b0e0e6,purple:800080,rebeccapurple:663399,red:ff0000,rosybrown:bc8f8f,'
    + 'royalblue:4169e1,saddlebrown:8b4513,salmon:fa8072,sandybrown:f4a460,seagreen:2e8b57,seashell:fff5ee,'
    + 'sienna:a0522d,silver:c0c0c0,skyblue:87ceeb,slateblue:6a5acd,slategray:708090,slategrey:708090,snow:fffafa,'
    + 'springgreen:00ff7f,steelblue:4682b4,tan:d2b48c,teal:008080,thistle:d8bfd8,tomato:ff6347,turquoise:40e0d0,'
    + 'violet:ee82ee,wheat:f5deb3,white:ffffff,whitesmoke:f5f5f5,yellow:ffff00,yellowgreen:9acd32'
  ).split(',').map((pair) => pair.split(':')));

  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
  const FUNC = /^(rgba?|hsla?)\(\s*([^()]*?)\s*\)$/i;

  // A number, a percentage of max, or (alpha) a fraction. null if it isn't one.
  const num = (s, max) => {
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+))(%?)$/.exec(s);
    if (!m) return null;
    return m[2] ? (parseFloat(m[1]) / 100) * max : parseFloat(m[1]);
  };
  const hue = (s) => {
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+))(deg|turn|rad|grad)?$/i.exec(s);
    if (!m) return null;
    const n = parseFloat(m[1]);
    const unit = (m[2] || 'deg').toLowerCase();
    const deg = { deg: n, turn: n * 360, rad: (n * 180) / Math.PI, grad: n * 0.9 }[unit];
    return ((deg % 360) + 360) % 360;
  };

  const hslToRgb = (h, s, l) => {
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return { r: f(0) * 255, g: f(8) * 255, b: f(4) * 255 };
  };
  const rgbToHsl = ({ r, g, b }) => {
    [r, g, b] = [r / 255, g / 255, b / 255];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (!d) return { h: 0, s: 0, l };
    const s = d / (1 - Math.abs(2 * l - 1));
    let h;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return { h: ((h * 60) + 360) % 360, s, l };
  };
  const hsvToRgb = (h, s, v) => {
    const f = (n) => {
      const k = (n + h / 60) % 6;
      return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255;
    };
    return { r: f(5), g: f(3), b: f(1) };
  };
  const rgbToHsv = ({ r, g, b }) => {
    [r, g, b] = [r / 255, g / 255, b / 255];
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    let h = 0;
    if (d) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
    }
    return { h: ((h * 60) + 360) % 360, s: max ? d / max : 0, v: max };
  };

  /**
   * A CSS color as { r, g, b, a } (0-255, alpha 0-1) plus how it was written
   * (format), or null. format: { kind: 'hex' | 'rgb' | 'hsl' | 'named', ... }.
   */
  const parse = (text) => {
    const s = text.trim();
    let m;
    if ((m = HEX.exec(s))) {
      let h = m[1];
      const short = h.length <= 4;
      if (short) h = [...h].map((c) => c + c).join('');
      const v = (i) => parseInt(h.slice(i, i + 2), 16);
      return {
        r: v(0), g: v(2), b: v(4), a: h.length === 8 ? v(6) / 255 : 1,
        format: { kind: 'hex', short, upper: /[A-F]/.test(m[1]) },
      };
    }
    if ((m = FUNC.exec(s))) {
      const fn = m[1].toLowerCase();
      const comma = m[2].includes(',');
      let parts;
      let alpha = null;
      if (comma) {
        parts = m[2].split(/\s*,\s*/);
        if (parts.length === 4) alpha = parts.pop();
      } else {
        const [main, a, extra] = m[2].split(/\s*\/\s*/);
        if (extra !== undefined) return null;
        parts = main.split(/\s+/);
        alpha = a ?? null;
      }
      if (parts.length !== 3) return null;
      const a = alpha === null ? 1 : num(alpha, 1);
      if (a === null) return null;
      let rgb;
      if (fn.startsWith('rgb')) {
        const [r, g, b] = parts.map((p) => num(p, 255));
        if ([r, g, b].includes(null)) return null;
        rgb = { r, g, b };
      } else {
        const h = hue(parts[0]);
        const [sat, light] = parts.slice(1).map((p) => num(p.endsWith('%') ? p : `${p}%`, 1));
        if ([h, sat, light].includes(null)) return null;
        rgb = hslToRgb(h, clamp(sat, 0, 1), clamp(light, 0, 1));
      }
      return {
        r: clamp(rgb.r, 0, 255), g: clamp(rgb.g, 0, 255), b: clamp(rgb.b, 0, 255), a: clamp(a, 0, 1),
        format: { kind: fn.slice(0, 3), fn, comma, space: comma ? /,\s/.test(m[2]) : true },
      };
    }
    const lower = s.toLowerCase();
    if (lower === 'transparent') return { r: 0, g: 0, b: 0, a: 0, format: { kind: 'named', name: lower } };
    if (NAMED[lower]) {
      const hex = parse(`#${NAMED[lower]}`);
      return { ...hex, format: { kind: 'named', name: s } };
    }
    return null;
  };

  const round = (n, places = 0) => Number(n.toFixed(places));
  const alphaText = (a) => String(round(a, 2));

  /**
   * color ({ r, g, b, a }) written like format (from parse). A named color
   * stays named only while it's still exactly that color, else becomes hex.
   */
  const format = (color, fmt = { kind: 'hex' }) => {
    const r = Math.round(color.r);
    const g = Math.round(color.g);
    const b = Math.round(color.b);
    const a = round(color.a, 2);
    if (fmt.kind === 'named') {
      if (fmt.name.toLowerCase() === 'transparent' && a === 0) return fmt.name;
      const hex = format(color, { kind: 'hex' });
      if (a === 1 && NAMED[fmt.name.toLowerCase()] === hex.slice(1)) return fmt.name;
      return hex;
    }
    if (fmt.kind === 'hex') {
      const pairs = [r, g, b, ...(a < 1 ? [Math.round(a * 255)] : [])].map((n) => n.toString(16).padStart(2, '0'));
      let out = fmt.short && pairs.every((p) => p[0] === p[1]) ? pairs.map((p) => p[0]).join('') : pairs.join('');
      if (fmt.upper) out = out.toUpperCase();
      return `#${out}`;
    }
    let values;
    if (fmt.kind === 'rgb') values = [r, g, b];
    else {
      const hsl = rgbToHsl({ r, g, b });
      values = [Math.round(hsl.h), `${Math.round(hsl.s * 100)}%`, `${Math.round(hsl.l * 100)}%`];
    }
    const comma = fmt.comma ?? true;
    const name = fmt.fn ?? fmt.kind;
    if (comma) {
      const sep = fmt.space === false ? ',' : ', ';
      const hasAlpha = a < 1 || name.endsWith('a');
      const fn = hasAlpha && !name.endsWith('a') ? `${name}a` : name;
      return `${fn}(${[...values, ...(hasAlpha ? [alphaText(a)] : [])].join(sep)})`;
    }
    return `${name}(${values.join(' ')}${a < 1 ? ` / ${alphaText(a)}` : ''})`;
  };

  const cssColor = (c) => `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${round(c.a, 3)})`;

  // --- Finding colors ----------------------------------------------------------------

  // Hex colors and color functions anywhere in a value; named colors as whole words.
  const VALUE_COLOR = /(?<![\w&-])(#[0-9a-f]+)(?![\w-])|(?<![\w-])((?:rgb|hsl)a?\([^()]*\))|(?<![\w#.$-])([a-z]+)(?![\w(-])/gi;

  /** Colors in a CSS value text[from..to): [{ from, to }]. */
  const valueColors = (text, from, to, named = true) => {
    const out = [];
    VALUE_COLOR.lastIndex = from;
    const value = text.slice(0, to);
    let m;
    while ((m = VALUE_COLOR.exec(value))) {
      if (m[3] && !named) continue;
      if (parse(m[0])) out.push({ from: m.index, to: m.index + m[0].length });
    }
    return out;
  };

  // A declaration: its value is followed by ; or } (or the end), not by { as
  // a selector like a:not(#abc) would be.
  const DECLARATION = /([\w-]+)\s*:([^;{}]*)(?=[;}]|$)/g;
  const declarationColors = (text, from, to) => {
    const out = [];
    const body = text.slice(0, to);
    DECLARATION.lastIndex = from;
    let m;
    while ((m = DECLARATION.exec(body))) {
      const start = m.index + m[0].length - m[2].length;
      out.push(...valueColors(text, start, start + m[2].length));
      if (m[0].length === 0) DECLARATION.lastIndex += 1;
    }
    return out;
  };

  const COLOR_ATTRS = /^(?:bgcolor|color|text|link|vlink|alink|fill|stroke|stop-color|flood-color|lighting-color|bordercolor)$/i;
  const TAG = /<[a-z][\w:-]*\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
  const ATTR = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  const STRING = /(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g;

  /**
   * Every color in a template, as [{ from, to, text }] sorted by offset.
   * js: also in JavaScript strings.
   */
  const find = (text, { js = true } = {}) => {
    const masked = SHP.cm.maskLiquid(text);
    const regions = SHP.cm.regions(text);
    const out = [];
    const blank = (s) => s.replace(/[^\n]/g, ' ');

    for (const region of regions) {
      if (region.lang === 'css') {
        const css = masked.slice(0, region.from) + masked.slice(region.from, region.to)
          .replace(/\/\*[\s\S]*?\*\//g, blank);
        out.push(...declarationColors(css, region.from, region.to));
      } else if (js) {
        const body = masked.slice(0, region.to);
        STRING.lastIndex = region.from;
        let m;
        while ((m = STRING.exec(body))) {
          const start = m.index + 1;
          const end = start + m[2].length;
          const whole = parse(m[2]) && m[2] === m[2].trim();
          if (whole) out.push({ from: start, to: end });
          else {
            out.push(...valueColors(masked, start, end, false));
            out.push(...declarationColors(masked, start, end).filter((c) => /^[a-z]+$/i.test(masked.slice(c.from, c.to))));
          }
        }
      }
    }

    // HTML: attributes of tags outside <style> / <script>.
    let outside = masked;
    for (const r of regions) outside = outside.slice(0, r.from) + blank(outside.slice(r.from, r.to)) + outside.slice(r.to);
    let tag;
    TAG.lastIndex = 0;
    while ((tag = TAG.exec(outside))) {
      const attrsFrom = tag.index + tag[0].length - 1 - tag[1].length;
      ATTR.lastIndex = 0;
      let a;
      while ((a = ATTR.exec(tag[1]))) {
        const value = a[2] ?? a[3] ?? a[4];
        const start = attrsFrom + a.index + a[0].length - value.length - (a[4] === undefined ? 1 : 0);
        const end = start + value.length;
        const name = a[1].toLowerCase();
        if (name === 'style') out.push(...declarationColors(outside, start, end));
        else if (COLOR_ATTRS.test(name) && parse(value) && value === value.trim()) out.push({ from: start, to: end });
      }
    }

    // Liquid strings that are a hex color or color function: {% assign c = "#fff" %}.
    for (const span of SHP.cm.liquidSpans(text)) {
      const body = text.slice(0, span.to);
      const QUOTED = /(["'])([^"'\n]*)\1/g;
      QUOTED.lastIndex = span.from;
      let m;
      while ((m = QUOTED.exec(body))) {
        const color = parse(m[2]);
        if (color && color.format.kind !== 'named' && m[2] === m[2].trim()) {
          out.push({ from: m.index + 1, to: m.index + 1 + m[2].length });
        }
      }
    }

    const seen = new Set();
    return out
      .filter((c) => !seen.has(c.from) && seen.add(c.from))
      .sort((x, y) => x.from - y.from)
      .map((c) => ({ ...c, text: text.slice(c.from, c.to) }));
  };

  SHP.colors = { parse, format, find }; // for tests and the console

  // --- Picker ------------------------------------------------------------------------

  let picker = null; // the open picker's state, or null

  const CHECKERS = 'repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0 / 8px 8px';

  const style = () => SHP.injectStyle('source-color-picker', `
    .CodeMirror .${P}-swatch {
      all: unset; display: inline-block; box-sizing: border-box; width: 0.8em; height: 0.8em; margin: 0 3px 0 1px;
      vertical-align: -0.05em; border: 1px solid rgba(0, 0, 0, 0.45); border-radius: 2px; cursor: pointer;
      background: ${CHECKERS}; position: relative; overflow: hidden;
    }
    .CodeMirror .${P}-swatch > span { all: unset; position: absolute; inset: 0; }
    .CodeMirror .${P}-swatch:hover { outline: 1px solid #1a73e8; }
    .${P}-picker, .${P}-picker * { all: unset; box-sizing: border-box; }
    .${P}-picker {
      position: fixed; z-index: 2147483000; display: flex; flex-direction: column; gap: 8px; width: 232px; padding: 8px;
      background: #fff; color: #222; border: 1px solid #ccc; border-radius: 6px;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2); font: 12px/1.4 system-ui, sans-serif;
    }
    .${P}-header { display: flex; height: 26px; border-radius: 4px; overflow: hidden; border: 1px solid #ccc; }
    .${P}-header button { position: relative; display: flex; align-items: center; justify-content: center; cursor: pointer; background: ${CHECKERS}; }
    .${P}-header button > span { position: absolute; inset: 0; }
    .${P}-header button > b { position: relative; font: 12px monospace; white-space: nowrap; }
    .${P}-value { flex: 1; }
    .${P}-original { width: 54px; border-left: 1px solid #ccc; }
    .${P}-sv { position: relative; display: block; height: 130px; border-radius: 4px; cursor: crosshair; touch-action: none;
      background-image: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent); }
    .${P}-slider { position: relative; display: block; height: 12px; border-radius: 6px; cursor: pointer; touch-action: none; }
    .${P}-hue { background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
    .${P}-alpha { background: ${CHECKERS}; }
    .${P}-alpha > span { position: absolute; inset: 0; border-radius: 6px; }
    .${P}-thumb {
      position: absolute; display: block; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%;
      border: 2px solid #fff; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.5), inset 0 0 0 1px rgba(0, 0, 0, 0.3); pointer-events: none;
    }
    .${P}-slider > .${P}-thumb { top: 50%; }
    .${P}-row { display: flex; gap: 6px; align-items: center; }
    .${P}-input {
      flex: 1; display: block; height: 24px; padding: 0 6px; border: 1px solid #ccc; border-radius: 4px;
      font: 12px monospace; color: #222; background: #fff; cursor: text; user-select: text;
    }
    .${P}-input:focus { border-color: #1a73e8; }
    .${P}-input.${P}-invalid { border-color: #d93025; }
  `);

  const contrast = (c) => {
    const l = (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
    return c.a < 0.4 || l > 0.6 ? '#111' : '#fff';
  };

  const close = () => {
    if (!picker) return;
    const { el, cleanup } = picker;
    picker = null;
    cleanup();
    el.remove();
  };

  let session = 0;

  /**
   * Open the picker for the color at text offsets [from, to) in cm, below
   * anchor ({ left, top, bottom } in window coordinates) or above if there's
   * no room.
   */
  const open = (cm, from, to, anchor) => {
    close();
    const original = cm.getRange(cm.posFromIndex(from), cm.posFromIndex(to));
    const parsed = parse(original);
    if (!parsed) return;
    style();
    const origin = `*${P}-${++session}`;
    let fmt = parsed.format;
    let length = original.length;
    let hsv = rgbToHsv(parsed);
    let alpha = parsed.a;
    let applying = false;

    const el = document.createElement('div');
    el.className = `${P}-picker`;
    el.innerHTML = `
      <div class="${P}-header">
        <button type="button" class="${P}-value" title="Switch between hex, rgb() and hsl()"><span></span><b></b></button>
        <button type="button" class="${P}-original" title="Back to the original color"><span></span></button>
      </div>
      <div class="${P}-sv"><span class="${P}-thumb"></span></div>
      <div class="${P}-slider ${P}-hue"><span class="${P}-thumb"></span></div>
      <div class="${P}-slider ${P}-alpha"><span></span><span class="${P}-thumb"></span></div>
      <div class="${P}-row"><input class="${P}-input" spellcheck="false" aria-label="Color"></div>`;
    const $ = (sel) => el.querySelector(sel);
    const sv = $(`.${P}-sv`);
    const hueBar = $(`.${P}-hue`);
    const alphaBar = $(`.${P}-alpha`);
    const input = $(`.${P}-input`);
    $(`.${P}-original > span`).style.background = cssColor(parsed);

    const color = () => ({ ...hsvToRgb(hsv.h, hsv.s, hsv.v), a: alpha });

    const render = ({ typed = false } = {}) => {
      const c = color();
      const text = format(c, fmt);
      $(`.${P}-value > span`).style.background = cssColor(c);
      $(`.${P}-value > b`).textContent = text;
      $(`.${P}-value > b`).style.color = contrast(c);
      sv.style.backgroundColor = `hsl(${hsv.h}, 100%, 50%)`;
      sv.firstElementChild.style.left = `${hsv.s * 100}%`;
      sv.firstElementChild.style.top = `${(1 - hsv.v) * 100}%`;
      hueBar.lastElementChild.style.left = `${(hsv.h / 360) * 100}%`;
      const opaque = cssColor({ ...c, a: 1 });
      alphaBar.firstElementChild.style.background = `linear-gradient(to right, ${cssColor({ ...c, a: 0 })}, ${opaque})`;
      alphaBar.lastElementChild.style.left = `${alpha * 100}%`;
      if (!typed) {
        input.value = text;
        input.classList.remove(`${P}-invalid`);
      }
    };

    // Write text over the color in the editor.
    const write = (text) => {
      if (cm.getRange(cm.posFromIndex(from), cm.posFromIndex(from + length)) === text) return;
      applying = true;
      try {
        cm.replaceRange(text, cm.posFromIndex(from), cm.posFromIndex(from + length), origin);
      } finally {
        applying = false;
      }
      length = text.length;
    };
    const apply = (opts) => {
      render(opts);
      write(format(color(), fmt));
    };

    const drag = (target, onMove) => {
      target.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        target.setPointerCapture?.(e.pointerId);
        const move = (ev) => {
          const box = target.getBoundingClientRect();
          onMove(clamp((ev.clientX - box.left) / (box.width || 1), 0, 1), clamp((ev.clientY - box.top) / (box.height || 1), 0, 1));
          apply();
        };
        move(e);
        const up = () => {
          target.removeEventListener('pointermove', move);
          target.removeEventListener('pointerup', up);
          target.removeEventListener('pointercancel', up);
        };
        target.addEventListener('pointermove', move);
        target.addEventListener('pointerup', up);
        target.addEventListener('pointercancel', up);
      });
    };
    drag(sv, (x, y) => { hsv = { ...hsv, s: x, v: 1 - y }; });
    drag(hueBar, (x) => { hsv = { ...hsv, h: Math.min(x * 360, 359.9) }; });
    drag(alphaBar, (x) => { alpha = round(x, 2); });

    $(`.${P}-value`).addEventListener('click', () => {
      const kinds = ['hex', 'rgb', 'hsl'];
      const next = kinds[(kinds.indexOf(fmt.kind === 'named' ? 'hex' : fmt.kind) + 1) % kinds.length];
      fmt = { kind: next };
      apply();
    });
    $(`.${P}-original`).addEventListener('click', () => {
      fmt = parsed.format;
      hsv = rgbToHsv(parsed);
      alpha = parsed.a;
      render();
      write(original);
    });
    input.addEventListener('input', () => {
      const typed = parse(input.value);
      input.classList.toggle(`${P}-invalid`, !typed);
      if (!typed) return;
      hsv = rgbToHsv(typed);
      alpha = typed.a;
      fmt = typed.format;
      render({ typed: true });
      write(input.value.trim());
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
        cm.focus();
      }
    });

    // Close on edits that aren't ours, clicks elsewhere, Esc and scrolling.
    const onChange = () => { if (!applying) close(); };
    // A swatch's own click decides (toggling this one closes it).
    const onDown = (e) => { if (!el.contains(e.target) && !e.target.closest?.(`.${P}-swatch`)) close(); };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation(); // don't let Slate close the dialog too
      close();
    };
    cm.on('change', onChange);
    cm.on('scroll', close);
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    picker = {
      el,
      cm,
      from,
      cleanup: () => {
        cm.off('change', onChange);
        cm.off('scroll', close);
        document.removeEventListener('mousedown', onDown, true);
        document.removeEventListener('keydown', onKey, true);
      },
    };

    render();
    document.body.appendChild(el);
    const { width, height } = el.getBoundingClientRect();
    const below = anchor.bottom + 4 + height <= window.innerHeight - 4 || anchor.top - height - 4 < 4;
    el.style.left = `${clamp(anchor.left, 4, Math.max(4, window.innerWidth - width - 4))}px`;
    el.style.top = `${below ? anchor.bottom + 4 : anchor.top - height - 4}px`;
  };

  SHP.colors.open = open;
  SHP.colors.close = close;
  SHP.colors.picker = () => picker?.el ?? null;

  // --- Swatches ----------------------------------------------------------------------

  const swatch = (cm, color) => {
    const el = document.createElement('span');
    el.className = `${P}-swatch`;
    el.title = 'Pick a color';
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', `Pick a color for ${color.text}`);
    const fill = document.createElement('span');
    fill.style.background = cssColor(parse(color.text));
    el.appendChild(fill);
    // Don't move the cursor.
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const bm = el.slateHelperBookmark;
      const at = bm?.find();
      if (!at) return;
      const from = cm.indexFromPos(at);
      if (picker?.cm === cm && picker.from === from) return close();
      open(cm, from, from + bm.slateHelperText.length, el.getBoundingClientRect());
    });
    return el;
  };

  const update = (cm) => {
    if (cm.getOption('readOnly')) return;
    const colors = find(cm.getValue(), { js: SHP.option('source-color-picker', 'js') });
    const wanted = new Map(colors.map((c) => [`${c.from}:${c.text}`, c]));
    const kept = [];
    cm.operation(() => {
      for (const bm of cm.state.slateHelperSwatches || []) {
        const at = bm.find();
        const key = at && `${cm.indexFromPos(at)}:${bm.slateHelperText}`;
        if (key && wanted.has(key)) {
          wanted.delete(key);
          kept.push(bm);
        } else bm.clear();
      }
      for (const c of wanted.values()) {
        const el = swatch(cm, c);
        const bm = cm.setBookmark(cm.posFromIndex(c.from), { widget: el, insertLeft: true, handleMouseEvents: true });
        bm.slateHelperText = c.text;
        el.slateHelperBookmark = bm;
        kept.push(bm);
      }
    });
    cm.state.slateHelperSwatches = kept;
  };

  SHP.registerFeature('source-color-picker', () => {
    style();
    SHP.onCodeMirror((cm) => {
      if (cm.state.slateHelperColorPicker) return;
      cm.state.slateHelperColorPicker = true;
      let timer = null;
      cm.on('changes', () => {
        clearTimeout(timer);
        timer = setTimeout(() => update(cm), 30);
      });
      update(cm);
    });
  });
})();
