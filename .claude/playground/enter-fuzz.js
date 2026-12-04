// Enter-indent fuzz test for the playground (editor.html). Load it in the
// page, then:
//   enterFuzz.start()     runs every job in the background (a timer per job)
//   enterFuzz.status()    { done, total, checks, fails, running }
//   enterFuzz.report()    failures grouped by job kind, line and position
//
// Each job is a document indented the way Prettier would (or with tabs, the
// way Slate's own formatting does). For every line it presses Enter at the
// line's end and right after its indent, through CodeMirror's real key
// handling, and checks the new line's column: one level in after a line that
// opens something, the same column otherwise, and the line's own column for
// text moved down by Enter after the indent. Inside an unclosed <!-- nothing
// opens. A level is 2 columns, or with tabs either 2 or 4 (a tab).
(() => {
  const L = (d, t, k = 'same', tag = '') => ({ d, t, k, tag });
  const leaf = (d) => [L(d, 'Hi {{preferred}}', 'same', 'text')];

  // Constructs: (depth, inner) => lines. inner(depth) is the nested content;
  // constructs that take none ignore it.
  const C = {
    div: (d, inn) => [L(d, '<div class="wrap">', 'open', 'open-tag'), ...inn(d + 1), L(d, '</div>', 'same', 'close-tag')],
    ul: (d, inn) => [L(d, '<ul>', 'open', 'open-tag'), L(d + 1, '<li>', 'open', 'open-tag'), ...inn(d + 2), L(d + 1, '</li>', 'same', 'close-tag'), L(d, '</ul>', 'same', 'close-tag')],
    p: (d, inn) => [L(d, '<p>', 'open', 'open-tag'), ...inn(d + 1), L(d, '</p>', 'same', 'close-tag')],
    table: (d, inn) => [L(d, '<table>', 'open', 'open-tag'), L(d + 1, '<tr>', 'open', 'open-tag'), L(d + 2, '<td>', 'open', 'open-tag'), ...inn(d + 3), L(d + 2, '</td>', 'same', 'close-tag'), L(d + 1, '</tr>', 'same', 'close-tag'), L(d, '</table>', 'same', 'close-tag')],
    multiattr: (d, inn) => [L(d, '<a', 'open', 'attr-open'), L(d + 1, 'class="button--red"', 'same', 'attr'), L(d + 1, 'href="#"', 'same', 'attr'), L(d, '>', 'open', 'attr-close'), ...inn(d + 1), L(d, '</a>', 'same', 'close-tag')],
    multiattrImg: (d) => [L(d, '<img', 'open', 'attr-open'), L(d + 1, 'src="/a.png"', 'same', 'attr'), L(d + 1, 'alt=""', 'same', 'attr'), L(d, '/>', 'same', 'attr-close-self')],
    if: (d, inn) => [L(d, '{% if {{status}} == "Admit" %}', 'open', 'liquid-if'), ...inn(d + 1), L(d, '{% endif %}', 'same', 'liquid-end')],
    ifelse: (d, inn) => [L(d, '{% if x %}', 'open', 'liquid-if'), ...inn(d + 1), L(d, '{% elsif y %}', 'open', 'liquid-elsif'), ...inn(d + 1), L(d, '{% else %}', 'open', 'liquid-else'), ...inn(d + 1), L(d, '{% endif %}', 'same', 'liquid-end')],
    for: (d, inn) => [L(d, '{% for item in items %}', 'open', 'liquid-for'), ...inn(d + 1), L(d, '{% endfor %}', 'same', 'liquid-end')],
    trimmed: (d, inn) => [L(d, '{%- if x -%}', 'open', 'liquid-if-trim'), ...inn(d + 1), L(d, '{%- endif -%}', 'same', 'liquid-end-trim')],
    caseWhen: (d, inn) => [L(d, '{% case x %}', 'open', 'liquid-case'), L(d + 1, "{% when 'a' %}", 'open', 'liquid-when'), ...inn(d + 2), L(d + 1, "{% when 'b' %}", 'open', 'liquid-when'), ...inn(d + 2), L(d + 1, '{% else %}', 'open', 'liquid-else'), ...inn(d + 2), L(d, '{% endcase %}', 'same', 'liquid-end')],
    lcomment: (d) => [L(d, '{% comment %}', 'open', 'liquid-comment'), L(d + 1, 'note', 'same', 'text'), L(d, '{% endcomment %}', 'same', 'liquid-end')],
    raw: (d) => [L(d, '{% raw %}', 'open', 'liquid-raw'), L(d + 1, '{{ not liquid }}', 'same', 'text'), L(d, '{% endraw %}', 'same', 'liquid-end')],
    attrLiquid: (d, inn) => [L(d, '<div class="{% if a %}on{% else %}off{% endif %}">', 'open', 'open-tag-liquid-attr'), ...inn(d + 1), L(d, '</div>', 'same', 'close-tag')],
    wrappedOpen: (d, inn) => [L(d, '{% if a %}<div class="x">{% else %}<div class="y">{% endif %}', 'open', 'liquid-wrapped-open'), ...inn(d + 1), L(d, '</div>', 'same', 'close-tag')],
    gtAttr: (d, inn) => [L(d, '<a title="a > b" href="#">', 'open', 'open-tag-gt-attr'), ...inn(d + 1), L(d, '</a>', 'same', 'close-tag')],
    liquidInAttrMulti: (d, inn) => [L(d, '<a', 'open', 'attr-open'), L(d + 1, 'href="{% if a %}/x{% else %}/y{% endif %}"', 'same', 'attr-liquid'), L(d, '>', 'open', 'attr-close'), ...inn(d + 1), L(d, '</a>', 'same', 'close-tag')],
    closeOpen: (d, inn) => [L(d, '<div>', 'open', 'open-tag'), ...inn(d + 1), L(d, '</div><div>', 'open', 'close-open'), ...inn(d + 1), L(d, '</div>', 'same', 'close-tag')],
    endifIf: (d, inn) => [L(d, '{% if a %}', 'open', 'liquid-if'), ...inn(d + 1), L(d, '{% endif %}{% if b %}', 'open', 'liquid-end-open'), ...inn(d + 1), L(d, '{% endif %}', 'same', 'liquid-end')],
    unquoted: (d, inn) => [L(d, '<div class=wrap id=main>', 'open', 'open-tag-unquoted'), ...inn(d + 1), L(d, '</div>', 'same', 'close-tag')],
    upper: (d, inn) => [L(d, '<DIV CLASS="x">', 'open', 'open-tag-upper'), ...inn(d + 1), L(d, '</DIV>', 'same', 'close-tag-upper')],
    svg: (d) => [L(d, '<svg viewBox="0 0 10 10">', 'open', 'open-tag'), L(d + 1, '<path d="M0 0L10 10" />', 'same', 'void'), L(d, '</svg>', 'same', 'close-tag')],
    inline: (d) => [L(d, '<p>Hi {{preferred}}</p>', 'same', 'inline')],
    inlineA: (d) => [L(d, '<a href="{{link}}">Go</a>', 'same', 'inline')],
    iframe: (d) => [L(d, '<iframe src="/x"></iframe>', 'same', 'inline')],
    br: (d) => [L(d, '<br>', 'same', 'void')],
    brSlash: (d) => [L(d, '<br />', 'same', 'void')],
    img: (d) => [L(d, '<img src="/a.png" alt="">', 'same', 'void')],
    input: (d) => [L(d, '<input type="text" name="q">', 'same', 'void')],
    selfCloseDiv: (d) => [L(d, '<div />', 'same', 'self-closed-div')],
    text: (d) => [L(d, "Nick's status: {{status_name}} (today)", 'same', 'text')],
    assign: (d) => [L(d, '{% assign a = 1 %}', 'same', 'liquid-line')],
    output: (d) => [L(d, '{{preferred}}', 'same', 'liquid-line')],
    capture1: (d) => [L(d, '{% capture x %}hi{% endcapture %}', 'same', 'liquid-line')],
    elseInline: (d) => [L(d, '{% if a %}A{% else %}B{% endif %}', 'same', 'liquid-inline-block')],
    ifThenTag: (d) => [L(d, '{% if a %}<p>A</p>{% endif %}', 'same', 'liquid-inline-block')],
    textThenClose: (d) => [L(d, '<span>', 'open', 'open-tag'), L(d + 1, 'A', 'same', 'text'), L(d, '</span> trailing text', 'same', 'close-then-text')],
    comment1: (d) => [L(d, '<!-- note -->', 'same', 'comment-line')],
    commentN: (d) => [L(d, '<!--', 'same', 'comment-open'), L(d, '<p>old</p>', 'same', 'in-comment'), L(d, '-->', 'same', 'comment-close')],
    style: (d) => [L(d, '<style>', 'open', 'style-open'), L(d + 1, '.a {', 'open', 'css-open'), L(d + 2, 'color: red;', 'same', 'css-decl'), L(d + 2, 'background: url(http://x/a.png);', 'same', 'css-decl-url'), L(d + 1, '}', 'same', 'css-close'), L(d + 1, '@media (max-width: 600px) {', 'open', 'css-media'), L(d + 2, '.b {', 'open', 'css-open'), L(d + 3, 'margin: 0;', 'same', 'css-decl'), L(d + 2, '}', 'same', 'css-close'), L(d + 1, '}', 'same', 'css-close'), L(d, '</style>', 'same', 'style-close')],
    styleLiquid: (d) => [L(d, '<style>', 'open', 'style-open'), L(d + 1, '.a {', 'open', 'css-open'), L(d + 2, 'background: {{bg}};', 'same', 'css-decl-liquid'), L(d + 2, 'color: red;', 'same', 'css-decl'), L(d + 1, '}', 'same', 'css-close'), L(d + 1, '{% if a %}', 'open', 'liquid-if'), L(d + 2, '.b {', 'open', 'css-open'), L(d + 3, 'color: blue;', 'same', 'css-decl'), L(d + 2, '}', 'same', 'css-close'), L(d + 1, '{% endif %}', 'same', 'liquid-end'), L(d, '</style>', 'same', 'style-close')],
    script: (d) => [L(d, '<script>', 'open', 'script-open'), L(d + 1, 'function go(a) {', 'open', 'js-open'), L(d + 2, 'var b = a + 1; // a {', 'same', 'js-stmt-comment'), L(d + 2, "var s = 'it\\'s (';", 'same', 'js-stmt-string'), L(d + 1, '}', 'same', 'js-close'), L(d + 1, "$('.x').on('click', function () {", 'open', 'js-open'), L(d + 2, 'go(1);', 'same', 'js-stmt'), L(d + 1, '});', 'same', 'js-close'), L(d + 1, 'var o = {', 'open', 'js-open'), L(d + 2, 'a: [1, 2],', 'same', 'js-prop'), L(d + 1, '};', 'same', 'js-close'), L(d, '</script>', 'same', 'script-close')],
    scriptLiquid: (d) => [L(d, '<script>', 'open', 'script-open'), L(d + 1, 'function go(a) {', 'open', 'js-open'), L(d + 2, "console.log('{{x}}');", 'same', 'js-stmt-liquid'), L(d + 2, 'var n = {{count}};', 'same', 'js-stmt-liquid-bare'), L(d + 2, '{% if a %}', 'open', 'liquid-if'), L(d + 3, 'go();', 'same', 'js-stmt'), L(d + 2, '{% endif %}', 'same', 'liquid-end'), L(d + 2, 'var b = a + 1;', 'same', 'js-stmt'), L(d + 1, '}', 'same', 'js-close'), L(d, '</script>', 'same', 'script-close')],
    deep: (d) => { const o = []; for (let i = 0; i < 12; i++) o.push(L(d + i, '<div>', 'open', 'open-tag')); o.push(L(d + 12, 'deep', 'same', 'text')); for (let i = 11; i >= 0; i--) o.push(L(d + i, '</div>', 'same', 'close-tag')); return o; },
  };
  const NESTING = Object.keys(C).filter((n) => C[n].length === 2);

  const enter = () => cm.triggerOnKeyDown({ type: 'keydown', keyCode: 13, which: 13, key: 'Enter', code: 'Enter', shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, preventDefault() {}, stopPropagation() {} });
  const cols = (s) => CodeMirror.countColumn(s.match(/^[ \t]*/)[0], null, cm.getOption('tabSize'));

  // Lines after a <!-- that isn't closed are in a comment: nothing opens.
  const markComments = (lines) => {
    let open = false;
    for (const l of lines) {
      if (open) { l.k = 'same'; l.inComment = true; if (l.t.includes('-->')) open = false; continue; }
      if (/<!--(?![\s\S]*-->)/.test(l.t)) open = true;
    }
    return lines;
  };

  const state = { checks: 0, fails: [], done: 0, total: 0, running: false };

  const check = (lines, label, unit = '  ') => {
    markComments(lines);
    const doc = lines.map((l) => unit.repeat(l.d) + l.t).join('\n');
    const level = cols(unit);
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      for (const where of ['end', 'after-indent']) {
        cm.setValue(doc);
        const ch = where === 'end' ? cm.getLine(i).length : cm.getLine(i).match(/^\s*/)[0].length;
        cm.setCursor({ line: i, ch });
        enter();
        state.checks++;
        const got = cols(cm.getLine(i + 1));
        const base = l.d * level;
        const opens = where === 'end' && l.k === 'open';
        const ok = opens ? got === base + level || (unit === '\t' && got === base + 2) : got === base;
        const kept = cm.getLine(i).trimEnd() === (where === 'end' ? doc.split('\n')[i] : doc.split('\n')[i].match(/^\s*/)[0]).trimEnd();
        if (!ok || !kept) state.fails.push({ label, where, tag: l.tag + (l.inComment ? ' (in comment)' : ''), line: l.t, got, want: opens ? base + level : base, kept, doc, i });
      }
    }
  };

  // Random mixed documents, from a seed.
  const randomDoc = (seed) => {
    let s = seed;
    const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    const names = Object.keys(C);
    let budget = 14;
    const block = (d) => {
      const out = [];
      const n = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < n && budget > 0; i++, budget--) {
        const name = names[Math.floor(rnd() * names.length)];
        out.push(...C[name](d, d < 7 ? block : leaf));
      }
      return out.length ? out : leaf(d);
    };
    return C.div(0, block);
  };

  const jobs = () => {
    const list = [];
    for (const unit of ['  ', '\t']) {
      const u = unit === '\t' ? 'tabs ' : '';
      for (const a of Object.keys(C)) {
        list.push([`${u}single ${a}`, () => C.div(0, (d) => C[a](d, leaf)), unit]);
        for (const b of Object.keys(C)) {
          // One after another, with spaces only: a line's indent comes from
          // that line, so only comments and <style> / <script> carry over.
          if (!u) list.push([`seq ${a}+${b}`, () => C.div(0, (d) => [...C[a](d, leaf), ...C[b](d, leaf)]), unit]);
          if (NESTING.includes(a)) list.push([`${u}nest ${a}>${b}`, () => C.div(0, (d) => C[a](d, (dd) => C[b](dd, leaf))), unit]);
        }
      }
      for (let seed = 1; seed <= 150; seed++) list.push([`${u}random ${seed}`, () => randomDoc(seed), unit]);
    }
    return list;
  };

  // Enter on a blank line, and in the middle of text.
  const extras = () => {
    const docs = [
      ['<div>\n  <p>a</p>\n‸\n  <p>b</p>\n</div>', 2],
      ['{% if a %}\n  <p>a</p>\n‸\n  <p>b</p>\n{% endif %}', 2],
      ['<ul>\n  <li>\n‸\n  </li>\n</ul>', 4],
      ['<div>\n  {% for i in items %}\n‸\n  {% endfor %}\n</div>', 4],
      ['<div>\n  <style>\n    .a {\n‸\n    }\n  </style>\n</div>', 6],
      ['<div>\n  Your status: ‸{{status_name}} today\n</div>', 2],
      ['{% if a %}\n  Hello ‸there\n{% endif %}', 2],
      ['<div>\n  <p>Hi ‸there</p>\n</div>', 4], // "there" is the <p>'s content
      ['<div>\n  <p>Hi‸</p>\n</div>', 2],
      ['<div>\n  <p>\n    Hi‸</p>\n</div>', 2],
      ['<div>\n  {% if a %}\n    Hello, ‸{{preferred}}\n  {% endif %}\n</div>', 4],
      ['<div>\n  {% if a %}\n    a‸{% endif %}\n</div>', 2],
      ['{% case x %}\n  {% when 1 %}\n    a‸{% when 2 %}\n{% endcase %}', 2],
      ['{% case x %}‸{% when 1 %}\n{% endcase %}', 2],
      ['<a\n  class="x"‸>Go</a>', 0],
      ['<a class="x"‸>Go</a>', 0],
      ['<script>\n  go(1,‸ 2);\n</script>', 4], // arguments go on one level in
      ['<script>\n  if (a) {\n    go();‸}\n</script>', 2],
    ];
    for (const [text, want] of docs) {
      playground.set(text);
      enter();
      state.checks++;
      const got = cols(cm.getLine(cm.getCursor().line));
      if (got !== want) state.fails.push({ label: 'extra ' + JSON.stringify(text), where: 'cursor', got, want });
    }
  };

  const start = () => {
    const list = jobs();
    Object.assign(state, { checks: 0, fails: [], done: 0, total: list.length + 1, running: true });
    const step = (i) => {
      if (i > list.length) { state.running = false; return; }
      try {
        if (i === list.length) extras();
        else check(list[i][1](), list[i][0], list[i][2]);
      } catch (e) {
        state.error = String(e.stack || e);
      }
      state.done = i + 1;
      setTimeout(() => step(i + 1), 0);
    };
    setTimeout(() => step(0), 0);
    return { jobs: state.total };
  };

  const status = () => ({ done: state.done, total: state.total, checks: state.checks, fails: state.fails.length, running: state.running, error: state.error });

  /** Failures grouped by job kind (single, seq, nest, random, extra), position, line tag and miss. */
  const report = (limit = 60) => {
    const groups = {};
    for (const f of state.fails) {
      const kind = f.label.replace(/ (?:single|seq|nest|random) .*/, (m) => ` ${m.trim().split(' ')[0]}`).replace(/^extra .*/, 'extra');
      const key = `${kind} | ${f.where} | ${f.tag || ''} | ${f.line ?? ''} | got ${f.got} want ${f.want}${f.kept === false ? ' | line changed' : ''}`;
      (groups[key] ||= []).push(f.label);
    }
    return Object.entries(groups).sort((a, b) => b[1].length - a[1].length).slice(0, limit)
      .map(([k, labels]) => `${labels.length}x ${k}  e.g. ${labels[0]}`);
  };

  window.enterFuzz = { start, status, report, check, C, state };
})();
