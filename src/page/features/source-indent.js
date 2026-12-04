// Source view indentation:
//  - Tab inserts 2 spaces (Slate inserts a tab character shown 4 wide);
//    with a selection it indents the selected lines. Shift-Tab outdents. On
//    a blank line indented less than Enter would, Tab goes straight there.
//  - Backspace in a line's leading spaces removes a whole indent level.
//  - Enter between an opening and closing tag (or a Liquid block and its end
//    tag) splits it onto three lines with the middle one indented. Anywhere
//    else the new line's indent comes from the line Enter is pressed on (see
//    enterIndent), in tabs where that line uses tabs. Typing a closing tag
//    inside a Liquid block doesn't pull its line back out of the block.
//  - Pasted multi-line code is re-indented to line up with the cursor.
//  - Typing a block tag no longer splits it onto three lines (Slate default).
// Each is a separate option in the popup.
(() => {
  const SHP = window.SlateHelperPage;
  const { INDENT } = SHP;
  const UNIT = INDENT.length;

  const LIQUID_BLOCK = /\{%-?\s*(if|unless|for|case|capture|comment|raw|tablerow)\b[^%]*-?%\}$/;

  const BLOCKS = ['if', 'unless', 'for', 'case', 'capture', 'comment', 'raw', 'tablerow'];
  const BRANCHES = ['else', 'elsif', 'when'];
  // Blocks whose content isn't parsed as Liquid.
  const VERBATIM = ['comment', 'raw'];
  const TAG = /\{%-?\s*(\w+)[\s\S]*?-?%\}/g;

  const columns = (cm, text) => window.CodeMirror.countColumn(text, null, cm.getOption('tabSize'));
  const indentOf = (cm, line) => columns(cm, SHP.cm.leadingWhitespace(cm.getLine(line)));

  /**
   * The innermost Liquid block open at pos, as { line, indent, tag, start }:
   * the line of its latest tag ({% if %} or a later {% else %} / {% when %}),
   * that line's indent and that tag's name, and start, the same for its
   * opening tag. null outside any block.
   */
  const openBlock = (cm, pos) => {
    const text = cm.getRange({ line: 0, ch: 0 }, pos);
    const stack = []; // { name, start, latest, latestTag }
    TAG.lastIndex = 0;
    let m;
    while ((m = TAG.exec(text))) {
      const name = m[1];
      const top = stack.at(-1);
      if (top && VERBATIM.includes(top.name)) {
        if (name === `end${top.name}`) stack.pop();
      } else if (BLOCKS.includes(name)) {
        stack.push({ name, start: m.index, latest: m.index, latestTag: name });
      } else if (top && BRANCHES.includes(name)) {
        top.latest = m.index;
        top.latestTag = name;
      } else if (name.startsWith('end')) {
        const i = stack.findLastIndex((t) => `end${t.name}` === name);
        if (i !== -1) stack.splice(i);
      }
    }
    const top = stack.at(-1);
    if (!top) return null;
    const at = (index) => {
      const line = cm.posFromIndex(index).line;
      return { line, indent: indentOf(cm, line) };
    };
    return { ...at(top.latest), tag: top.latestTag, start: at(top.start) };
  };

  /**
   * How far the line after pos should be indented for the Liquid block it's
   * in, or null outside one. One level in from the block's tag, but no deeper
   * than the line Enter is pressed on, so code that isn't indented inside its
   * blocks stays that way. Text after the cursor that starts with the block's
   * end or {% else %} lines up with the block instead.
   */
  const liquidIndent = (cm, pos) => {
    const block = openBlock(cm, pos);
    if (!block) return null;
    const after = cm.getLine(pos.line).slice(pos.ch);
    if (/^\s*\{%-?\s*end/.test(after)) return block.start.indent;
    if (/^\s*\{%-?\s*(else|elsif|when)\b/.test(after)) return block.indent;
    return enteredIndent(cm, pos, block);
  };

  const enteredIndent = (cm, pos, block) => {
    // A blank line says nothing about the indent: go by the one above.
    let ref = pos.line;
    while (ref > 0 && !cm.getLine(ref).trim()) ref--;
    const wanted = block.indent + UNIT;
    return ref === block.line ? wanted : Math.min(wanted, indentOf(cm, ref));
  };

  // On a blank line indented less than Enter would have put it (after
  // deleting it back, say), Tab goes straight there, in tabs where the code
  // uses them. Otherwise it inserts spaces to the next 2-column stop.
  const tab = (cm) => {
    if (cm.somethingSelected()) return cm.execCommand('indentMore');
    const cur = cm.getCursor();
    const line = cm.getLine(cur.line);
    if (!line.trim() && cm.listSelections().length === 1) {
      const wanted = enterIndent(cm, cur);
      if (columns(cm, line) < wanted.cols) {
        const ws = whitespace(cm, wanted);
        cm.replaceRange(ws, { line: cur.line, ch: 0 }, { line: cur.line, ch: line.length }, '+input');
        cm.setCursor({ line: cur.line, ch: ws.length });
        return undefined;
      }
    }
    cm.replaceSelection(' '.repeat(UNIT - (cur.ch % UNIT)));
    return undefined;
  };

  const backspace = (cm) => {
    if (cm.somethingSelected()) return window.CodeMirror.Pass;
    const cur = cm.getCursor();
    const before = cm.getLine(cur.line).slice(0, cur.ch);
    if (cur.ch === 0 || !/^ +$/.test(before)) return window.CodeMirror.Pass;
    const target = Math.floor((cur.ch - 1) / UNIT) * UNIT;
    cm.replaceRange('', { line: cur.line, ch: target }, cur, '+delete');
  };

  const isBetweenPair = (before, after) => {
    const open = before.match(/<([\w:-]+)(?:\s[^<>]*)?>$/);
    if (open && !open[0].endsWith('/>')) {
      return new RegExp(`^</${open[1]}\\s*>`, 'i').test(after);
    }
    if (/[^{]\{$|^\{$/.test(before) && after.startsWith('}')) return true; // CSS/JS braces
    return LIQUID_BLOCK.test(before) && /^\{%-?\s*end/.test(after);
  };

  // --- Enter: the new line's indent ------------------------------------------
  // Worked out from the line Enter is pressed on, the way VS Code does, not by
  // CodeMirror's mode: start from that line's indent, one level in if the line
  // leaves something open (a tag, a Liquid block, a bracket in CSS or
  // JavaScript, a tag whose attributes go on), one level out if it closes
  // something it didn't open after other text, and one level out again if
  // the text moving to the new line starts with a closer. A level is a tab
  // where the line is indented with tabs (as Slate's own formatting does),
  // otherwise 2 spaces. CodeMirror's mode gets these wrong in Slate's code: it
  // adds 2 spaces to a tab-indented parent (landing between levels), lines up
  // attributes under the first one (Prettier puts them one level in), counts
  // both opening tags in {% if %}<div a>{% else %}<div b>{% endif %}, and
  // loses track of JavaScript after '{{ x }}' in a string.

  /** Whether pos is inside an HTML comment (<!-- not yet closed by -->). */
  const inHtmlComment = (cm, pos) => {
    if (SHP.cm.context(cm, pos) !== 'text') return false;
    const before = cm.getRange({ line: 0, ch: 0 }, pos);
    return before.lastIndexOf('<!--') > before.lastIndexOf('-->');
  };

  const VOID = new Set(['area', 'base', 'br', 'col', 'command', 'embed', 'hr', 'img', 'input', 'keygen', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
  // An attribute's value or Liquid, which can hold a ">" that doesn't end the tag.
  const ATTR = String.raw`"[^"]*(?:"|$)|'[^']*(?:'|$)|\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}|[^'">]`;
  // In HTML: a comment, a Liquid tag (1: its name), output, a tag (2: "/" if
  // it closes, 3: its name, 4: how it ends: ">", "/>" or "" where the line
  // ends inside it), or any other text.
  const HTML_TOKEN = new RegExp(String.raw`<!--[\s\S]*?(?:-->|$)|\{%-?\s*(\w+)[\s\S]*?-?%\}|\{\{[\s\S]*?\}\}|<(\/?)([a-zA-Z][\w:-]*)(?:${ATTR})*?(\/?>|$)|\S`, 'g');
  // The rest of a tag whose attributes started on an earlier line.
  const TAG_REST = new RegExp(String.raw`^(?:${ATTR})*?(\/?>)`);
  const LIQUID_TAG = /\{%-?\s*(\w+)[\s\S]*?-?%\}/g;

  const liquidEvent = (name, at) => {
    if (BLOCKS.includes(name)) return { at, t: 'open', kind: 'liquid', name };
    if (BRANCHES.includes(name)) return { at, t: 'branch' };
    if (name.startsWith('end')) return { at, t: 'close', kind: 'liquid', name: name.slice(3) };
    return { at, t: 'content' };
  };

  /** What happens in a stretch of HTML (text with Liquid), as events. */
  const htmlEvents = (text, at, inTag) => {
    const events = [];
    let from = 0;
    if (inTag) {
      const rest = text.match(TAG_REST);
      if (!rest) return [{ at, t: 'content' }]; // more attributes
      // The ">" ending a tag that opened on an earlier line.
      events.push(rest[1] === '>' && !VOID.has(inTag) ? { at: at + rest[0].length - 1, t: 'open', kind: 'html', name: inTag } : { at, t: 'content' });
      from = rest[0].length;
    }
    HTML_TOKEN.lastIndex = from;
    let m;
    while ((m = HTML_TOKEN.exec(text))) {
      const pos = at + m.index;
      if (m[1]) events.push(liquidEvent(m[1], pos));
      else if (!m[3]) events.push({ at: pos, t: 'content' });
      else {
        const name = m[3].toLowerCase();
        if (m[2]) events.push({ at: pos, t: 'close', kind: 'html', name });
        else if (m[4] === '') events.push({ at: pos, t: 'unclosed' });
        else if (m[4] === '/>' || VOID.has(name)) events.push({ at: pos, t: 'content' });
        else events.push({ at: pos, t: 'open', kind: 'html', name });
      }
    }
    return events;
  };

  /** The end of a quoted string starting at i, past escaped quotes. */
  const stringEnd = (text, i) => {
    for (let j = i + 1; j < text.length; j++) {
      if (text[j] === '\\') j++;
      else if (text[j] === text[i]) return j;
    }
    return text.length;
  };

  /**
   * What happens in a stretch of CSS or JavaScript, as events: brackets,
   * outside strings and comments, with Liquid output read as a name (so
   * '{{ x }}' is a plain string) and Liquid tags as Liquid.
   */
  const codeEvents = (text, at, lang) => {
    const events = [];
    LIQUID_TAG.lastIndex = 0;
    let m;
    while ((m = LIQUID_TAG.exec(text))) events.push(liquidEvent(m[1], at + m.index));
    const code = SHP.cm.maskLiquid(text);
    for (let i = 0; i < code.length; i++) {
      const c = code[i];
      if (c === '"' || c === "'" || c === '`') {
        events.push({ at: at + i, t: 'content' });
        i = stringEnd(code, i);
      } else if (c === '/' && code[i + 1] === '*') {
        const end = code.indexOf('*/', i + 2);
        i = end < 0 ? code.length : end + 1;
      } else if (c === '/' && code[i + 1] === '/' && lang === 'javascript') {
        break;
      } else if ('{(['.includes(c)) {
        events.push({ at: at + i, t: 'open', kind: 'code' });
      } else if ('})]'.includes(c)) {
        events.push({ at: at + i, t: 'close', kind: 'code' });
      } else if (!/\s/.test(c)) {
        events.push({ at: at + i, t: 'content' });
      }
    }
    return events.sort((a, b) => a.at - b.at);
  };

  /** The tag name pos's line starts inside (its attributes go on), if any. */
  const tagAtLineStart = (cm, line) => {
    if (!line) return null;
    const state = cm.getStateAfter(line - 1, true);
    const inner = state && window.CodeMirror.innerMode(cm.getMode(), state);
    return inner?.mode.name === 'xml' && inner.state.tagName ? inner.state.tagName.toLowerCase() : null;
  };

  /**
   * How a line, up to ch, changes the indent of the line after it: 1 if it
   * leaves something open, -1 if it closes something it didn't open after
   * other text (text</p>), else 0. Several things open count as one level, as
   * in Prettier's foo(function () {. After {% else %} (or {% when %}) on the
   * same line as its block's start, that block's tags aren't counted, so
   * {% if %}<div a>{% else %}<div b>{% endif %} opens one <div>.
   */
  const lineChange = (cm, line, ch) => {
    const start = cm.indexFromPos({ line, ch: 0 });
    const end = start + ch;
    const text = cm.getLine(line).slice(0, ch);
    const regions = SHP.cm.regions(SHP.cm.maskLiquid(cm.getValue()));
    const events = [];
    let at = start;
    let inTag = tagAtLineStart(cm, line);
    const html = (to) => {
      if (to > at) events.push(...htmlEvents(text.slice(at - start, to - start), at, inTag));
      inTag = null;
    };
    for (const r of regions) {
      if (r.to <= at || r.from >= end) continue;
      html(r.from);
      const to = Math.min(r.to, end);
      events.push(...codeEvents(text.slice(Math.max(r.from, at) - start, to - start), Math.max(r.from, at), r.lang));
      at = to;
    }
    html(end);

    const stack = []; // { kind, name, skip }
    let seen = false; // text before this point on the line
    let opens = false;
    let late = false;
    const skipping = () => stack.some((e) => e.skip);
    for (const e of events) {
      if (e.t === 'content') {
        seen = true;
      } else if (e.t === 'branch') {
        const block = stack.findLast((x) => x.kind === 'liquid');
        if (block) block.skip = true;
        else if (!seen) opens = true; // {% else %} starting the line
        seen = true;
      } else if (e.kind === 'liquid' || !skipping()) {
        if (e.t === 'unclosed') {
          opens = true;
          seen = true;
        } else if (e.t === 'open') {
          stack.push({ kind: e.kind, name: e.name, skip: VERBATIM.includes(e.name) });
          seen = true;
        } else if (e.t === 'close') {
          const i = stack.findLastIndex((x) => x.kind === e.kind && (e.kind === 'code' || x.name === e.name));
          if (i === -1) {
            if (seen) late = true;
          } else if (e.kind === 'liquid') {
            // A tag the block's first branch opened stays open.
            const inside = stack.splice(i);
            stack.push(...inside.filter((x) => x.kind !== 'liquid'));
          } else {
            stack.splice(i);
          }
        }
      }
    }
    return (opens || stack.length ? 1 : 0) - (late ? 1 : 0);
  };

  /**
   * The new line's indent in columns, and whether to write it with tabs, for
   * Enter at pos (not between a pair: see isBetweenPair).
   */
  const enterIndent = (cm, pos) => {
    const lineText = cm.getLine(pos.line);
    const before = lineText.slice(0, pos.ch);
    const after = lineText.slice(pos.ch).trimStart();
    let ref = pos.line;
    let ch = pos.ch;
    if (!before.trim()) {
      // Enter before the line's text: it moves down where it was.
      if (after) return { cols: indentOf(cm, pos.line), tabs: lineText.match(/^[ \t]*/)[0].includes('\t') };
      // A blank line says nothing about the indent: go by the one above.
      do ref--; while (ref >= 0 && !cm.getLine(ref).trim());
      if (ref < 0) return { cols: 0, tabs: false };
      ch = cm.getLine(ref).length;
    }
    const tabs = SHP.cm.leadingWhitespace(cm.getLine(ref)).includes('\t');
    const unit = tabs ? cm.getOption('tabSize') : UNIT;
    const base = indentOf(cm, ref);
    // In a comment nothing opens or closes.
    if (inHtmlComment(cm, pos)) return { cols: base, tabs };

    // Liquid end and branch tags moving down line up with their block.
    const liquid = after.match(/^\{%-?\s*(end\w*|else|elsif|when)\b/);
    const block = liquid && openBlock(cm, pos);
    if (block) {
      const tag = liquid[1];
      if (tag.startsWith('end')) return { cols: block.start.indent, tabs };
      if (tag !== 'when' || block.tag === 'when') return { cols: block.indent, tabs };
      return { cols: block.start.indent + unit, tabs }; // a case's first when
    }
    let cols = base + unit * lineChange(cm, ref, ch);
    const context = SHP.cm.context(cm, pos);
    const closes = /^<\//.test(after)
      || (context === 'tag' && /^\/?>/.test(after))
      || ((context === 'css' || context === 'javascript') && /^[}\])]/.test(after));
    if (closes) cols -= unit;
    return { cols: Math.max(0, cols), tabs };
  };

  const whitespace = (cm, { cols, tabs }) => {
    if (!tabs) return ' '.repeat(cols);
    const size = cm.getOption('tabSize');
    return '\t'.repeat(Math.floor(cols / size)) + ' '.repeat(cols % size);
  };

  // Enter anywhere but between a pair: a new line indented by enterIndent,
  // taking the text after the cursor without its leading spaces.
  const enterIndented = (cm, cur) => {
    if (SHP.cm.context(cm, cur) === 'liquid') return window.CodeMirror.Pass;
    const ws = whitespace(cm, enterIndent(cm, cur));
    const rest = cm.getLine(cur.line).slice(cur.ch);
    const to = { line: cur.line, ch: cur.ch + SHP.cm.leadingWhitespace(rest).length };
    cm.replaceRange(`\n${ws}`, cur, to, '+input');
    cm.setCursor({ line: cur.line + 1, ch: ws.length });
  };

  // Typing a closing tag like </p> re-indents its line to where CodeMirror's
  // HTML indenting puts it (its "electric" input), which ignores Liquid
  // blocks: inside {% for %} that pulls the line back out of the block. Such
  // a dedent stops at the block's level, or where the line already was if
  // that's less. Shift-Tab still outdents freely.
  const keepLiquidDedent = (cm, change) => {
    if (change.origin !== '+input' || cm.state.slateHelperOutdent) return;
    const { from, to, text } = change;
    if (from.ch !== 0 || to.line !== from.line || text.length !== 1 || /\S/.test(text[0])) return;
    const lineText = cm.getLine(from.line);
    const ws = SHP.cm.leadingWhitespace(lineText);
    const rest = lineText.slice(ws.length);
    if (to.ch !== ws.length || !rest) return;
    const now = columns(cm, ws);
    const proposed = columns(cm, text[0]);
    if (proposed >= now) return;
    const target = liquidIndent(cm, from);
    if (target === null) return;
    const floor = Math.min(now, target);
    if (floor > proposed) change.update(from, to, [' '.repeat(floor)]);
  };

  const outdent = (cm) => {
    cm.state.slateHelperOutdent = true;
    try {
      cm.execCommand('indentLess');
    } finally {
      cm.state.slateHelperOutdent = false;
    }
  };

  const enter = (cm) => {
    if (cm.somethingSelected() || cm.listSelections().length > 1) return window.CodeMirror.Pass;
    const cur = cm.getCursor();
    const line = cm.getLine(cur.line);
    if (!isBetweenPair(line.slice(0, cur.ch), line.slice(cur.ch))) return enterIndented(cm, cur);
    const indent = SHP.cm.leadingWhitespace(line);
    const unit = indent.includes('\t') ? '\t' : INDENT;
    cm.replaceRange(`\n${indent}${unit}\n${indent}`, cur, cur, '+input');
    cm.setCursor({ line: cur.line + 1, ch: indent.length + unit.length });
  };

  // Strip the indent the pasted lines share, then indent every line after the
  // first to match the line being pasted into.
  const reindentPaste = (cm, change) => {
    if (change.origin !== 'paste' || change.text.length < 2) return;
    const lines = change.text;
    const rest = lines.slice(1).filter((l) => l.trim());
    if (!rest.length) return;
    const common = Math.min(...rest.map((l) => SHP.cm.leadingWhitespace(l).length));

    const lineText = cm.getLine(change.from.line);
    const before = lineText.slice(0, change.from.ch);
    const base = SHP.cm.leadingWhitespace(lineText).slice(0, change.from.ch);
    // If the cursor sits in the indentation already, the first line doesn't
    // need its own leading whitespace.
    const first = /^\s*$/.test(before) ? lines[0].trimStart() : lines[0];

    change.update(change.from, change.to, [
      first,
      ...lines.slice(1).map((l) => (l.trim() ? base + l.slice(common) : '')),
    ]);
  };

  // Slate's editor splits block tags like <div> onto three lines the moment
  // you type the ">" (CodeMirror's closetag "indentTags"). Turning that list
  // off still auto-closes tags, just on one line: <div>|</div>.
  const stopSplitOnType = (cm) => {
    const current = cm.getOption('autoCloseTags');
    if (!current) return;
    cm.setOption('autoCloseTags', { ...(typeof current === 'object' ? current : {}), indentTags: [] });
  };

  SHP.registerFeature('source-indent', () => {
    const on = (option) => SHP.option('source-indent', option);
    SHP.onCodeMirror((cm) => {
      const keys = { name: 'slate-helper-indent' };
      if (on('tab')) Object.assign(keys, { Tab: tab, 'Shift-Tab': outdent });
      if (on('backspace')) keys.Backspace = backspace;
      if (on('enter')) keys.Enter = enter;
      cm.addKeyMap(keys, true);
      if (on('enter')) cm.on('beforeChange', keepLiquidDedent);
      if (on('paste')) cm.on('beforeChange', reindentPaste);
      if (!on('splitOnType')) stopSplitOnType(cm);
    });
  });
})();
