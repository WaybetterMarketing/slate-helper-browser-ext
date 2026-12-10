// Find & replace in the source view: a panel like VS Code's, in place of
// CodeMirror's own search bar (Slate's Ctrl+F), which closes after each match.
//  - Ctrl+F opens it, Ctrl+H opens it with the replace row, and so do
//    CKEditor's Find and Replace toolbar buttons (which CKEditor greys out in
//    source view). The arrow on its left shows and hides the replace row.
//  - It stays open until Esc or its close button, highlighting every match in
//    the text and in the vertical scrollbar.
//  - Match case, Whole word and Regex toggles, Find in selection, and Preserve
//    case for replacing. In regex mode the replacement takes $1, $<name>, $&,
//    \n, \t, and \u \U \l \L before a $ reference.
//  - The selection fills the find box. The search, the replacement and the
//    toggles (not Find in selection) are kept in the page's localStorage, so
//    they carry over to the next source view and page.
// Only editors inside a CKEditor (.cke) get the panel; Slate's other code
// editors keep their own search bar.
(() => {
  const SHP = window.SlateHelperPage;
  const STORE_KEY = 'slate-helper-find';
  /** Matches past this many aren't counted or highlighted (Replace all still gets them all). */
  const MAX = 5000;
  const P = 'slate-helper-find';

  // Codicons from VS Code (CC BY 4.0), the inside of each 16x16 SVG; the
  // original SVGs and the license are in src/vendor/codicons/.
  const ICONS = {
    previous: '<path d="M13.854 7.14576L8.85401 2.14576C8.65901 1.95076 8.34201 1.95076 8.14701 2.14576L3.14601 7.14576C2.95101 7.34076 2.95101 7.65776 3.14601 7.85276C3.34101 8.04776 3.65801 8.04776 3.85301 7.85276L7.99901 3.70676V13.4998C7.99901 13.7758 8.22301 13.9998 8.49901 13.9998C8.77501 13.9998 8.99901 13.7758 8.99901 13.4998V3.70676L13.145 7.85276C13.243 7.95076 13.371 7.99876 13.499 7.99876C13.627 7.99876 13.755 7.94976 13.853 7.85276C14.048 7.65776 14.048 7.34076 13.853 7.14576H13.854Z"/>',
    next: '<path d="M13.854 8.146C13.659 7.951 13.342 7.951 13.147 8.146L9.00096 12.292V2.5C9.00096 2.224 8.77696 2 8.50096 2C8.22496 2 8.00096 2.224 8.00096 2.5V12.293L3.85496 8.147C3.65996 7.952 3.34296 7.952 3.14796 8.147C2.95296 8.342 2.95296 8.659 3.14796 8.854L8.14796 13.854C8.24596 13.952 8.37396 14 8.50196 14C8.62996 14 8.75796 13.951 8.85596 13.854L13.856 8.854C14.051 8.659 14.051 8.342 13.856 8.147L13.854 8.146Z"/>',
    caseSensitive: '<path fill-rule="evenodd" d="M4.02602 3.34176C4.16218 2.93404 4.83818 2.93398 4.97426 3.34176L6.97426 9.34274C6.97526 9.34674 6.97817 9.35544 6.97817 9.35544L7.97426 12.3427C8.06126 12.6047 7.91984 12.8875 7.65786 12.9756C7.60486 12.9926 7.55165 13.0009 7.49965 13.0009C7.29082 13.0008 7.09602 12.868 7.02602 12.6591L6.14028 10.0009H2.86L1.97426 12.6591C1.88728 12.919 1.60634 13.0634 1.34243 12.9746C1.08043 12.8866 0.93902 12.6038 1.02602 12.3418L2.02211 9.35544C2.02311 9.35144 2.02602 9.34274 2.02602 9.34274L4.02602 3.34176ZM3.19399 8.99997H5.80629L4.49965 5.08102L3.19399 8.99997Z"/><path fill-rule="evenodd" d="M11.8581 6.66794C13.165 6.73296 13.9427 7.48427 13.9967 8.69626L13.9997 8.83297V12.5078C13.9957 12.7568 13.809 12.9621 13.568 12.9951L13.4997 13C13.2469 12.9998 13.0376 12.8121 13.0045 12.5683L12.9997 12.5V12.4297C12.3407 12.8066 11.7316 13 11.1666 13C9.94081 12.9998 8.99965 12.1369 8.99965 10.833C8.99967 9.68299 9.79211 8.82889 11.1061 8.66989C11.7279 8.59493 12.3589 8.64164 12.9987 8.80954C12.9915 8.07194 12.6279 7.70704 11.8082 7.66598C11.1672 7.63398 10.7158 7.72415 10.4518 7.90915C10.2258 8.06799 9.91347 8.01301 9.75551 7.78708C9.59671 7.56115 9.65178 7.24878 9.87758 7.09079C10.3165 6.78283 10.9138 6.64715 11.6666 6.6611L11.8581 6.66794ZM12.7965 9.8154C12.2587 9.66749 11.7361 9.62551 11.2262 9.68747C10.4042 9.78747 9.99868 10.2244 9.99868 10.8574C9.99884 11.5881 10.474 12.0242 11.1657 12.0244C11.6196 12.0244 12.1777 11.8137 12.8336 11.3818L12.9987 11.2695V9.87594L12.7965 9.8154Z"/>',
    wholeWord: '<path d="M15.5 12.5C15.776 12.5 16 12.724 16 13V13.5C16 14.327 15.327 15 14.5 15H1.5C0.673 15 0 14.327 0 13.5V13C0 12.724 0.224 12.5 0.5 12.5C0.776 12.5 1 12.724 1 13V13.5C1 13.775 1.224 14 1.5 14H14.5C14.776 14 15 13.775 15 13.5V13C15 12.724 15.224 12.5 15.5 12.5Z"/><path fill-rule="evenodd" d="M4.8584 5.6709C6.16516 5.73603 6.94308 6.48734 6.99707 7.69922L7 7.83594V11.5107C6.996 11.7596 6.80919 11.9649 6.56836 11.998L6.5 12.0029C6.24709 12.0029 6.038 11.8152 6.00488 11.5713L6 11.5029V11.4326C5.341 11.8096 4.73199 12.0029 4.16699 12.0029C2.941 12.0029 2 11.1399 2 9.83594C2.00003 8.68597 2.79247 7.83185 4.10645 7.67285C4.7283 7.59793 5.35918 7.64552 5.99902 7.81348C5.99202 7.07548 5.62762 6.70995 4.80762 6.66895C4.16686 6.637 3.7161 6.72717 3.45215 6.91211C3.22615 7.07111 2.91386 7.01604 2.75586 6.79004C2.5969 6.56404 2.65194 6.25174 2.87793 6.09375C3.31692 5.78579 3.91404 5.65006 4.66699 5.66406L4.8584 5.6709ZM5.79688 8.81836C5.25888 8.67037 4.73558 8.62843 4.22559 8.69043C3.40389 8.79054 2.99902 9.22747 2.99902 9.86035C2.99917 10.5911 3.47413 11.0273 4.16602 11.0273C4.62001 11.0273 5.17799 10.8168 5.83398 10.3848L5.99902 10.2725V8.87891L5.79688 8.81836Z"/><path fill-rule="evenodd" d="M9.55078 2.00586C9.78578 2.02986 9.97307 2.21715 9.99707 2.45215C10 2.46907 10 2.48601 10 2.50293V6.60254C10.418 6.22566 10.9371 6.00293 11.5 6.00293C12.881 6.00293 14 7.34596 14 9.00293C14 10.6599 12.881 12.0029 11.5 12.0029C10.9371 12.0029 10.418 11.7802 10 11.4033V11.5029C10 11.7619 9.80278 11.974 9.55078 12C9.53385 12.003 9.51693 12.0029 9.5 12.0029C9.224 12.0029 9 11.7789 9 11.5029V2.50293C9 2.486 9.00095 2.46907 9.00293 2.45215C9.02793 2.20015 9.241 2.00293 9.5 2.00293C9.51692 2.00293 9.53386 2.00388 9.55078 2.00586ZM11.4355 7.00391C11.0307 7.03208 10.5769 7.31545 10.29 7.82227C10.1232 8.12611 10.018 8.49479 10.002 8.89453C9.99995 8.92952 10 8.96597 10 9.00195C10 9.03795 10.001 9.07438 10.002 9.10938C10.018 9.50814 10.1222 9.87582 10.2891 10.1797C10.576 10.6875 11.0307 10.9728 11.4355 11C11.4565 11.002 11.478 11.002 11.5 11.002C11.522 11.002 11.5435 11.001 11.5645 11C11.9693 10.9728 12.424 10.6875 12.7109 10.1797C12.8778 9.87582 12.982 9.50814 12.998 9.10938C13 9.07438 13 9.03795 13 9.00195C13 8.96597 12.999 8.92952 12.998 8.89453C12.982 8.49479 12.8768 8.12611 12.71 7.82227C12.4231 7.31545 11.9693 7.03109 11.5645 7.00391C11.5435 7.00191 11.522 7.00195 11.5 7.00195C11.478 7.00195 11.4565 7.00291 11.4355 7.00391Z"/>',
    regex: '<path d="M11.498 5H9.705L10.973 3.732C11.168 3.537 11.168 3.22 10.973 3.025C10.778 2.83 10.461 2.83 10.266 3.025L8.998 4.293V2.5C8.998 2.224 8.774 2 8.498 2C8.222 2 7.998 2.224 7.998 2.5V4.293L6.73 3.025C6.535 2.83 6.218 2.83 6.023 3.025C5.828 3.22 5.828 3.537 6.023 3.732L7.291 5H5.498C5.222 5 4.998 5.224 4.998 5.5C4.998 5.776 5.222 6 5.498 6H7.291L6.023 7.268C5.828 7.463 5.828 7.78 6.023 7.975C6.121 8.073 6.249 8.121 6.377 8.121C6.505 8.121 6.633 8.072 6.731 7.975L7.999 6.707V8.5C7.999 8.776 8.223 9 8.499 9C8.775 9 8.999 8.776 8.999 8.5V6.707L10.267 7.975C10.365 8.073 10.493 8.121 10.621 8.121C10.749 8.121 10.877 8.072 10.975 7.975C11.17 7.78 11.17 7.463 10.975 7.268L9.707 6H11.5C11.776 6 12 5.776 12 5.5C12 5.224 11.776 5 11.5 5H11.498ZM5 12C5 12.552 4.552 13 4 13C3.448 13 3 12.552 3 12C3 11.448 3.448 11 4 11C4.552 11 5 11.448 5 12Z"/>',
    preserveCase: '<path fill-rule="evenodd" d="M4.02602 3.3418C4.16216 2.93404 4.8382 2.93397 4.97426 3.3418L6.97426 9.34277C6.97526 9.34677 6.97817 9.35547 6.97817 9.35547L7.97426 12.3428C8.06126 12.6048 7.91985 12.8876 7.65786 12.9756C7.60486 12.9926 7.55165 13.001 7.49965 13.001C7.29083 13.0008 7.09603 12.868 7.02602 12.6592L6.14028 10.001H2.86L1.97426 12.6592C1.88727 12.919 1.60632 13.0634 1.34243 12.9746C1.08043 12.8866 0.93902 12.6038 1.02602 12.3418L2.02211 9.35547C2.02311 9.35147 2.02602 9.34277 2.02602 9.34277L4.02602 3.3418ZM3.19399 9H5.80629L4.49965 5.08105L3.19399 9Z"/><path fill-rule="evenodd" d="M11.4997 3C12.8777 3 13.9997 4.121 13.9997 5.5C13.9997 6.19496 13.7164 6.82435 13.2575 7.27734C14.2852 7.75346 14.9997 8.79421 14.9997 10C14.9997 11.654 13.6537 13 11.9997 13H9.49965C9.22381 12.9998 8.99965 12.7759 8.99965 12.5V3.5C8.99965 3.22411 9.22381 3.00018 9.49965 3H11.4997ZM9.99965 8V12H11.9997C13.1027 12 13.9997 11.103 13.9997 10C13.9997 8.897 13.1027 8 11.9997 8H9.99965ZM9.99965 4V7H11.4997C12.3267 7 12.9997 6.327 12.9997 5.5C12.9997 4.673 12.3267 4 11.4997 4H9.99965Z"/>',
    close: '<path d="M8.70701 8.00001L12.353 4.35401C12.548 4.15901 12.548 3.84201 12.353 3.64701C12.158 3.45201 11.841 3.45201 11.646 3.64701L8.00001 7.29301L4.35401 3.64701C4.15901 3.45201 3.84201 3.45201 3.64701 3.64701C3.45201 3.84201 3.45201 4.15901 3.64701 4.35401L7.29301 8.00001L3.64701 11.646C3.45201 11.841 3.45201 12.158 3.64701 12.353C3.74501 12.451 3.87301 12.499 4.00101 12.499C4.12901 12.499 4.25701 12.45 4.35501 12.353L8.00101 8.70701L11.647 12.353C11.745 12.451 11.873 12.499 12.001 12.499C12.129 12.499 12.257 12.45 12.355 12.353C12.55 12.158 12.55 11.841 12.355 11.646L8.70901 8.00001H8.70701Z"/>',
    expand: '<path d="M6.14601 3.14579C5.95101 3.34079 5.95101 3.65779 6.14601 3.85279L10.292 7.99879L6.14601 12.1448C5.95101 12.3398 5.95101 12.6568 6.14601 12.8518C6.34101 13.0468 6.65801 13.0468 6.85301 12.8518L11.353 8.35179C11.548 8.15679 11.548 7.83979 11.353 7.64478L6.85301 3.14479C6.65801 2.94979 6.34101 2.95079 6.14601 3.14579Z"/>',
    collapse: '<path d="M3.14598 5.85423L7.64598 10.3542C7.84098 10.5492 8.15798 10.5492 8.35298 10.3542L12.853 5.85423C13.048 5.65923 13.048 5.34223 12.853 5.14723C12.658 4.95223 12.341 4.95223 12.146 5.14723L7.99998 9.29323L3.85398 5.14723C3.65898 4.95223 3.34198 4.95223 3.14698 5.14723C2.95198 5.34223 2.95098 5.65923 3.14598 5.85423Z"/>',
  };
  // text--selection from IBM's Carbon icon set (Apache 2.0), on a 32x32 grid;
  // the original SVG and the license are in src/vendor/carbon-icons/.
  const CARBON = {
    inSelection: '<path d="M28,27H21a3,3,0,0,1-3-3V22a3,3,0,0,1,3-3h5V17a1,1,0,0,0-1-1H19V14h6a3,3,0,0,1,3,3Zm-7-6a1,1,0,0,0-1,1v2a1,1,0,0,0,1,1h5V21Z"/><path d="M13,7h3V5H13a4,4,0,0,0-3,1.38A4,4,0,0,0,7,5H4V7H7A2,2,0,0,1,9,9v5H5v2H9v7a2,2,0,0,1-2,2H4v2H7a4,4,0,0,0,3-1.38A4,4,0,0,0,13,27h3V25H13a2,2,0,0,1-2-2V16h4V14H11V9A2,2,0,0,1,13,7Z"/>',
  };
  const svg = (name) => {
    const size = CARBON[name] ? 32 : 16;
    return `<svg viewBox="0 0 ${size} ${size}" width="16" height="16" fill="currentColor" aria-hidden="true">${CARBON[name] || ICONS[name]}</svg>`;
  };

  // --- The remembered search ---------------------------------------------------
  const saved = { find: '', replace: '', caseSensitive: false, wholeWord: false, regex: false, preserveCase: false };
  const restore = () => {
    try {
      const stored = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      for (const key of Object.keys(saved)) if (typeof stored?.[key] === typeof saved[key]) saved[key] = stored[key];
    } catch { /* nothing saved yet, or no localStorage */ }
  };
  const store = () => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)); } catch { /* no localStorage */ }
  };

  // --- Searching -----------------------------------------------------------------
  const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /** The search as a global RegExp, null when the find box is empty, or the SyntaxError of a bad regex. */
  const searchRegExp = ({ find, regex, caseSensitive, wholeWord }) => {
    if (!find) return null;
    let source = regex ? find : escapeRegExp(find);
    // As in VS Code, a whole word may not continue a word on either side: a
    // match that starts or ends with a non-word character is fine there.
    if (wholeWord) source = `(?:(?<!\\w)|(?!\\w))(?:${source})(?:(?!\\w)|(?<!\\w))`;
    try {
      return new RegExp(source, `gm${caseSensitive ? '' : 'i'}`);
    } catch (err) {
      return err;
    }
  };

  /**
   * Every match of re in text, as { from, to, m } (offsets and the exec
   * result), keeping only those inside one of scopes ([{ from, to }], or null
   * for anywhere). Stops after limit + 1, so the caller can tell there are more.
   */
  const findMatches = (text, re, scopes, limit) => {
    const matches = [];
    re.lastIndex = 0;
    for (let m; (m = re.exec(text));) {
      const from = m.index;
      const to = from + m[0].length;
      if (from === to) re.lastIndex += 1;
      if (scopes && !scopes.some((s) => from >= s.from && to <= s.to)) continue;
      matches.push({ from, to, m });
      if (matches.length > limit) break;
    }
    return matches;
  };

  // --- Replacing -----------------------------------------------------------------
  const CASE = {
    u: (s) => s.charAt(0).toUpperCase() + s.slice(1),
    l: (s) => s.charAt(0).toLowerCase() + s.slice(1),
    U: (s) => s.toUpperCase(),
    L: (s) => s.toLowerCase(),
  };
  const REFERENCE = /(\\[uUlL])?\$(\$|&|\d{1,2}|<([^>]*)>)|\\([nt\\])/g;

  /** A regex mode replacement for match m, with its $ references and \ escapes filled in. */
  const expand = (replace, m) => replace.replace(REFERENCE, (all, change, ref, name, escape) => {
    if (escape) return { n: '\n', t: '\t', '\\': '\\' }[escape];
    let value;
    if (ref === '$') value = '$';
    else if (ref === '&') value = m[0];
    else if (name !== undefined) {
      if (!m.groups) return all;
      value = m.groups[name] ?? '';
    } else if (Number(ref) < m.length) value = m[Number(ref)] ?? '';
    else if (ref.length === 2 && Number(ref[0]) < m.length) value = (m[Number(ref[0])] ?? '') + ref[1];
    else return all;
    return change ? CASE[change[1]](value) : value;
  });

  /** text cased like matched: all capitals, all lower case, or a capital (or not) first. */
  const preserveCase = (matched, text) => {
    if (!text || matched.toUpperCase() === matched.toLowerCase()) return text;
    if (matched === matched.toUpperCase()) return text.toUpperCase();
    if (matched === matched.toLowerCase()) return text.toLowerCase();
    const first = matched.charAt(0);
    if (first !== first.toLowerCase()) return CASE.u(text);
    if (first !== first.toUpperCase()) return CASE.l(text);
    return text;
  };

  const replacementFor = (match) => {
    const text = saved.regex ? expand(saved.replace, match.m) : saved.replace;
    return saved.preserveCase ? preserveCase(match.m[0], text) : text;
  };

  // --- Looks ---------------------------------------------------------------------
  // Slate's own button and textarea CSS would reach the panel, so its
  // controls start from all: unset.
  const STYLE = `
    .CodeMirror .${P} {
      position: absolute; top: 0; right: 14px; z-index: 10;
      display: flex; align-items: stretch; gap: 2px;
      box-sizing: border-box; max-width: calc(100% - 28px);
      padding: 4px 4px 4px 2px;
      background: #f8f8f8; color: #3b3b3b;
      border: 1px solid #e0e0e0; border-top: 0; border-radius: 0 0 4px 4px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16);
      font: 13px/20px system-ui, -apple-system, 'Segoe UI', sans-serif;
      cursor: default;
    }
    .CodeMirror .${P} button.${P}-button {
      all: unset; box-sizing: border-box; flex: none;
      display: inline-flex; align-items: center; justify-content: center;
      width: 22px; height: 22px; border: 1px solid transparent; border-radius: 3px;
      color: #3b3b3b; cursor: pointer;
    }
    .CodeMirror .${P} button.${P}-button:hover { background: rgba(184, 184, 184, 0.31); }
    .CodeMirror .${P} button.${P}-button:focus-visible { outline: 1px solid #005fb8; outline-offset: -1px; }
    .CodeMirror .${P} button.${P}-button[aria-pressed="true"] {
      background: rgba(0, 95, 184, 0.12); border-color: #005fb8; color: #005fb8;
    }
    .CodeMirror .${P} button.${P}-button:disabled { opacity: 0.4; cursor: default; background: none; }
    .CodeMirror .${P} button.${P}-button.${P}-expand { width: 16px; height: auto; }
    .CodeMirror .${P} button.${P}-button.${P}-text-button { width: auto; padding: 0 6px; font-size: 12px; line-height: 20px; }
    .CodeMirror .${P} .${P}-box button.${P}-button { width: 20px; height: 20px; }
    .CodeMirror .${P}-rows { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .CodeMirror .${P}-row { display: flex; align-items: center; gap: 2px; min-width: 0; }
    .CodeMirror .${P}:not(.${P}-replacing) .${P}-replace-row { display: none; }
    .CodeMirror .${P}-box {
      display: flex; align-items: flex-start; flex: 0 1 260px; min-width: 100px;
      box-sizing: border-box; padding: 1px 1px 1px 4px;
      background: #fff; border: 1px solid #cecece; border-radius: 2px;
    }
    .CodeMirror .${P}-box:focus-within { border-color: #005fb8; }
    .CodeMirror .${P}-box.${P}-none { border-color: #e51400; }
    .CodeMirror .${P} textarea.${P}-input {
      all: unset; display: block; flex: 1; min-width: 0; height: auto;
      resize: none; overflow: hidden; white-space: pre;
      font: inherit; line-height: 20px; color: #3b3b3b; cursor: text;
    }
    .CodeMirror .${P} textarea.${P}-input::placeholder { color: #767676; }
    .CodeMirror .${P}-count { flex: none; min-width: 64px; padding: 0 6px; font-size: 12px; white-space: nowrap; }
    /* In this order: a match's span inside the scope has both classes. */
    .CodeMirror .${P}-scope { background: rgba(173, 214, 255, 0.4); }
    .CodeMirror .${P}-match { background: rgba(255, 210, 0, 0.45); }
    .CodeMirror .${P}-current { background: rgba(245, 140, 0, 0.55); box-shadow: 0 0 0 1px rgba(200, 100, 0, 0.7); }
    .CodeMirror .${P}-ruler { position: absolute; top: 0; right: 0; z-index: 7; pointer-events: none; }
    /* The right half, so the scrollbar's thumb still shows beside the ticks. */
    .CodeMirror .${P}-ruler > div { position: absolute; left: 50%; right: 1px; background: #e8b800; }
    .CodeMirror .${P}-ruler > div.${P}-ruler-current { left: 1px; background: #c25e00; }
  `;

  // --- One editor's panel --------------------------------------------------------
  const controllers = new WeakMap();

  const controllerFor = (cm) => {
    if (controllers.has(cm)) return controllers.get(cm);
    const wrapper = cm.getWrapperElement();
    const ui = {};
    let matches = [];
    let more = false;
    let current = -1;
    let error = null;
    let matchMarks = [];
    let currentMark = null;
    let scopeMarks = [];
    let userSelection = null;
    let searchTimer = 0;
    let rulerTimer = 0;

    const isOpen = () => !!ui.panel?.isConnected;
    const index = (pos) => cm.indexFromPos(pos);
    const pos = (i) => cm.posFromIndex(i);

    /** The match the primary selection covers exactly, or -1. */
    const matchAtSelection = () => {
      const from = index(cm.getCursor('from'));
      const to = index(cm.getCursor('to'));
      return matches.findIndex((m) => m.from === from && m.to === to);
    };

    const scopes = () => (scopeMarks.length
      ? scopeMarks.map((mark) => mark.find()).filter(Boolean).map((r) => ({ from: index(r.from), to: index(r.to) }))
      : null);

    // --- Showing the matches ---
    const showCount = () => {
      const none = !!saved.find && (!!error || !matches.length);
      ui.findBox.classList.toggle(`${P}-none`, none);
      ui.count.title = error ? error.message : '';
      ui.count.textContent = !saved.find ? ''
        : error ? 'Invalid regex'
          : !matches.length ? 'No results'
            : `${current >= 0 ? current + 1 : '?'} of ${matches.length}${more ? '+' : ''}`;
      for (const name of ['previous', 'next', 'replace', 'replaceAll']) ui[name].disabled = !matches.length;
    };

    const drawRuler = () => {
      rulerTimer = 0;
      if (!isOpen()) return;
      const vbar = wrapper.querySelector(':scope > .CodeMirror-vscrollbar');
      const shown = vbar && vbar.style.display === 'block';
      ui.panel.style.right = `${(shown ? vbar.offsetWidth : 0) + 14}px`;
      if (!shown || !matches.length) {
        ui.ruler.remove();
        return;
      }
      // Classic Windows and Linux scrollbars (17px) have arrow buttons as tall
      // as the bar is wide; the thin ones of Windows 11 browsers (11px) and
      // Mac's don't.
      const width = vbar.offsetWidth || 8;
      const button = width >= 15 && !/Mac|iPhone|iPad/.test(navigator.platform) ? width : 0;
      const track = vbar.offsetHeight - 2 * button;
      const scale = track / Math.max(1, vbar.scrollHeight);
      const tick = Math.max(3, Math.round(cm.defaultTextHeight() * scale));
      const rows = new Set();
      for (const m of matches) rows.add(Math.round(cm.heightAtLine(pos(m.from).line, 'local') * scale));
      const top = (m) => Math.min(track - tick, Math.round(cm.heightAtLine(pos(m.from).line, 'local') * scale));
      let html = '';
      for (const y of rows) html += `<div style="top:${Math.min(track - tick, y)}px;height:${tick}px"></div>`;
      if (current >= 0) html += `<div class="${P}-ruler-current" style="top:${top(matches[current])}px;height:${tick}px"></div>`;
      ui.ruler.style.top = `${vbar.offsetTop + button}px`;
      ui.ruler.style.width = `${width}px`;
      ui.ruler.style.height = `${track}px`;
      ui.ruler.innerHTML = html;
      if (!ui.ruler.isConnected) wrapper.append(ui.ruler);
    };
    const scheduleRuler = () => {
      if (!rulerTimer && isOpen()) rulerTimer = setTimeout(drawRuler, 30);
    };

    const showCurrent = () => {
      currentMark?.clear();
      currentMark = null;
      const m = matches[current];
      if (m && m.from !== m.to) currentMark = cm.markText(pos(m.from), pos(m.to), { className: `${P}-current` });
      showCount();
      scheduleRuler();
    };

    /** Search again, highlight every match, and count the one the selection is on. */
    const search = () => {
      clearTimeout(searchTimer);
      searchTimer = 0;
      const re = searchRegExp(saved);
      error = re instanceof Error ? re : null;
      matches = re && !error ? findMatches(cm.getValue(), re, scopes(), MAX) : [];
      more = matches.length > MAX;
      if (more) matches.length = MAX;
      cm.operation(() => {
        matchMarks.forEach((mark) => mark.clear());
        matchMarks = matches.filter((m) => m.from !== m.to)
          .map((m) => cm.markText(pos(m.from), pos(m.to), { className: `${P}-match` }));
        current = matchAtSelection();
        showCurrent();
      });
    };
    /** Bring the matches up to date if the text changed since the last search. */
    const flush = () => {
      if (searchTimer) search();
    };

    // --- Moving between matches ---
    const select = (i) => {
      current = i;
      const { from, to } = matches[i];
      cm.setSelection(pos(from), pos(to), { scroll: false });
      cm.scrollIntoView({ from: pos(from), to: pos(to) }, 80);
      showCurrent();
    };
    /** Select the first match at or after offset at, else the first one. */
    const selectFrom = (at) => {
      if (!matches.length) return showCurrent();
      const i = matches.findIndex((m) => m.from >= at);
      select(i < 0 ? 0 : i);
    };
    const next = () => {
      flush();
      if (!matches.length) return;
      if (current >= 0 && matchAtSelection() === current) return select((current + 1) % matches.length);
      const head = cm.somethingSelected() ? index(cm.getCursor('to')) : index(cm.getCursor('from'));
      selectFrom(head);
    };
    const previous = () => {
      flush();
      if (!matches.length) return;
      if (current >= 0 && matchAtSelection() === current) return select((current - 1 + matches.length) % matches.length);
      const at = index(cm.getCursor('from'));
      const i = matches.findLastIndex((m) => m.from < at);
      select(i < 0 ? matches.length - 1 : i);
    };
    const selectAll = () => {
      flush();
      if (!matches.length) return;
      cm.setSelections(matches.map((m) => ({ anchor: pos(m.from), head: pos(m.to) })));
      cm.focus();
    };

    // --- Replacing ---
    /** Replace the selected match and go to the next one, or just go to the next one. */
    const replaceOne = () => {
      flush();
      const i = matchAtSelection();
      if (i < 0) return next();
      const match = matches[i];
      const text = replacementFor(match);
      cm.replaceRange(text, pos(match.from), pos(match.to), 'slate-helper-replace');
      search();
      selectFrom(match.from + text.length);
    };
    /** Replace every match in one change (one undo). */
    const replaceAll = () => {
      flush();
      const re = searchRegExp(saved);
      if (!re || re instanceof Error) return;
      const all = findMatches(cm.getValue(), re, scopes(), Infinity);
      cm.operation(() => {
        for (let i = all.length - 1; i >= 0; i--) {
          cm.replaceRange(replacementFor(all[i]), pos(all[i].from), pos(all[i].to), 'slate-helper-replace');
        }
      });
      search();
    };

    // --- Find in selection ---
    const clearScope = () => {
      scopeMarks.forEach((mark) => mark.clear());
      scopeMarks = [];
    };
    const toggleScope = () => {
      if (scopeMarks.length) {
        clearScope();
      } else {
        // The selection, unless it's a match the panel selected: then the one
        // made before that. With nothing selected, the cursor's line.
        const ranges = (matchAtSelection() >= 0 && userSelection ? userSelection : cm.listSelections())
          .map((r) => ({ from: r.from(), to: r.to() })).filter((r) => index(r.from) !== index(r.to));
        if (!ranges.length) {
          const { line } = cm.getCursor();
          ranges.push({ from: { line, ch: 0 }, to: { line, ch: cm.getLine(line).length } });
        }
        scopeMarks = ranges.map((r) => cm.markText(r.from, r.to, {
          className: `${P}-scope`, inclusiveLeft: true, inclusiveRight: true, clearWhenEmpty: false,
        }));
      }
      ui.inSelection.setAttribute('aria-pressed', String(!!scopeMarks.length));
      search();
      const scope = scopes()?.[0];
      selectFrom(scope ? scope.from : index(cm.getCursor('from')));
    };

    // --- The panel ---
    const setReplacing = (on) => {
      ui.panel.classList.toggle(`${P}-replacing`, on);
      ui.expand.setAttribute('aria-expanded', String(on));
      ui.expand.innerHTML = svg(on ? 'collapse' : 'expand');
    };
    const toggleOption = (name) => {
      saved[name] = !saved[name];
      store();
      ui[name].setAttribute('aria-pressed', String(saved[name]));
      search();
      if (name !== 'preserveCase') selectFrom(index(cm.getCursor('from')));
    };
    const fitInput = (input) => {
      input.rows = Math.min(4, input.value.split('\n').length);
    };

    const button = (name, label, onClick, { icon = name, text = '', toggle = false } = {}) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `${P}-button ${P}-${name}${text ? ` ${P}-text-button` : ''}`;
      b.title = label;
      b.setAttribute('aria-label', label.replace(/ \(.*\)$/, ''));
      if (toggle) b.setAttribute('aria-pressed', 'false');
      if (text) b.textContent = text;
      else b.innerHTML = svg(icon);
      // Keep the focus where it is (the find box, usually).
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', onClick);
      ui[name] = b;
      return b;
    };
    const input = (name, label) => {
      const el = document.createElement('textarea');
      el.className = `${P}-input ${P}-${name}-input`;
      el.rows = 1;
      el.placeholder = label;
      el.spellcheck = false;
      el.setAttribute('wrap', 'off');
      el.setAttribute('aria-label', label);
      ui[`${name}Input`] = el;
      return el;
    };
    const div = (className, ...children) => {
      const el = document.createElement('div');
      el.className = className;
      el.append(...children);
      return el;
    };

    const build = () => {
      SHP.injectStyle('find-replace', STYLE);
      ui.panel = div(P);
      ui.panel.setAttribute('role', 'dialog');
      ui.panel.setAttribute('aria-label', 'Find and replace');
      ui.count = document.createElement('span');
      ui.count.className = `${P}-count`;
      ui.count.setAttribute('aria-live', 'polite');
      ui.findBox = div(`${P}-box`,
        input('find', 'Find'),
        button('caseSensitive', 'Match case (Alt+C)', () => toggleOption('caseSensitive'), { toggle: true }),
        button('wholeWord', 'Match whole word (Alt+W)', () => toggleOption('wholeWord'), { toggle: true }),
        button('regex', 'Use regular expression (Alt+R)', () => toggleOption('regex'), { toggle: true }));
      const replaceBox = div(`${P}-box`,
        input('replace', 'Replace'),
        button('preserveCase', 'Preserve case (Alt+P)', () => toggleOption('preserveCase'), { toggle: true }));
      ui.panel.append(
        button('expand', 'Toggle replace (Ctrl+H)', () => setReplacing(!ui.panel.classList.contains(`${P}-replacing`))),
        div(`${P}-rows`,
          div(`${P}-row`, ui.findBox, ui.count,
            button('previous', 'Previous match (Shift+Enter)', previous),
            button('next', 'Next match (Enter)', next),
            button('inSelection', 'Find in selection (Alt+L)', toggleScope, { toggle: true }),
            button('close', 'Close (Escape)', close)),
          div(`${P}-row ${P}-replace-row`, replaceBox,
            button('replace', 'Replace (Enter)', replaceOne, { text: 'Replace' }),
            button('replaceAll', 'Replace all (Ctrl+Alt+Enter)', replaceAll, { text: 'Replace all' }))));
      ui.ruler = div(`${P}-ruler`);

      ui.findInput.addEventListener('input', () => {
        fitInput(ui.findInput);
        saved.find = ui.findInput.value;
        store();
        search();
        // Like VS Code, typing jumps to the first match from the selection on.
        selectFrom(index(cm.getCursor('from')));
      });
      ui.replaceInput.addEventListener('input', () => {
        fitInput(ui.replaceInput);
        saved.replace = ui.replaceInput.value;
        store();
      });
      ui.panel.addEventListener('keydown', onPanelKey);
    };

    const ALT_TOGGLES = { KeyC: 'caseSensitive', KeyW: 'wholeWord', KeyR: 'regex', KeyP: 'preserveCase' };
    const onPanelKey = (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      const box = e.target === ui.findInput || e.target === ui.replaceInput;
      if (e.key === 'Escape') close();
      else if (e.key === 'Enter' && ctrl && e.altKey) replaceAll();
      else if (e.key === 'Enter' && ctrl && box) {
        // A line break in the search, as in VS Code.
        e.target.setRangeText('\n', e.target.selectionStart, e.target.selectionEnd, 'end');
        e.target.dispatchEvent(new Event('input'));
      } else if (e.key === 'Enter' && e.altKey) selectAll();
      else if (e.key === 'Enter' && e.target === ui.replaceInput) replaceOne();
      else if (e.key === 'Enter' && e.target === ui.findInput) (e.shiftKey ? previous : next)();
      else if (e.key === 'F3') (e.shiftKey ? previous : next)();
      else if (e.altKey && !ctrl && ALT_TOGGLES[e.code]) toggleOption(ALT_TOGGLES[e.code]);
      else if (e.altKey && !ctrl && e.code === 'KeyL') toggleScope();
      else if (ctrl && e.shiftKey && e.code === 'Digit1') replaceOne();
      else if (ctrl && !e.shiftKey && e.code === 'KeyF') {
        ui.findInput.focus();
        ui.findInput.select();
      } else if (ctrl && !e.shiftKey && e.code === 'KeyH') {
        setReplacing(true);
        ui.replaceInput.focus();
        ui.replaceInput.select();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };

    function close() {
      if (!isOpen()) return;
      clearTimeout(searchTimer);
      searchTimer = 0;
      cm.operation(() => {
        matchMarks.forEach((mark) => mark.clear());
        currentMark?.clear();
        clearScope();
      });
      matchMarks = [];
      currentMark = null;
      matches = [];
      current = -1;
      ui.inSelection.setAttribute('aria-pressed', 'false');
      ui.panel.remove();
      ui.ruler.remove();
      cm.focus();
    }

    /** Open the panel (or bring it back to the find box), with the replace row if replace. */
    const open = ({ replace = false, focus = true } = {}) => {
      restore();
      const wasOpen = isOpen();
      if (!ui.panel) build();
      // The selection fills the find box, unless it's a match already.
      const selected = cm.getRange(cm.getCursor('from'), cm.getCursor('to'));
      if (selected && !(wasOpen && matchAtSelection() >= 0)) {
        saved.find = saved.regex ? escapeRegExp(selected) : selected;
        store();
      }
      if (!wasOpen) wrapper.append(ui.panel);
      setReplacing(replace || (wasOpen && ui.panel.classList.contains(`${P}-replacing`)));
      ui.findInput.value = saved.find;
      ui.replaceInput.value = saved.replace;
      fitInput(ui.findInput);
      fitInput(ui.replaceInput);
      for (const name of ['caseSensitive', 'wholeWord', 'regex', 'preserveCase']) ui[name].setAttribute('aria-pressed', String(saved[name]));
      if (matchAtSelection() < 0 || !wasOpen) userSelection = cm.listSelections();
      search();
      if (focus) {
        const target = replace && saved.find ? ui.replaceInput : ui.findInput;
        target.focus();
        target.select();
      }
    };

    // --- Following the editor ---
    cm.on('changes', () => {
      if (isOpen() && !searchTimer) searchTimer = setTimeout(search, 30);
    });
    cm.on('cursorActivity', () => {
      if (!isOpen() || searchTimer) return;
      const i = matchAtSelection();
      // A selection the panel didn't make is what Find in selection uses.
      if (i < 0) userSelection = cm.listSelections();
      if (i !== current) {
        current = i;
        showCurrent();
      }
    });
    cm.on('update', scheduleRuler);
    cm.on('refresh', scheduleRuler);
    // Esc in the editor closes the panel, and must not reach Slate, which
    // would close the whole dialog. Not while the suggestion list is open
    // (source-autocomplete closes that first).
    wrapper.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !isOpen() || e.defaultPrevented || ui.panel.contains(e.target)) return;
      if (cm.state.completionActive) return;
      close();
      e.preventDefault();
      e.stopPropagation();
    }, true);

    const controller = {
      open, close, isOpen, next, previous, replaceOne, replaceAll, selectAll, toggleScope, toggleOption,
      replacing: () => isOpen() && ui.panel.classList.contains(`${P}-replacing`),
    };
    controllers.set(cm, controller);
    return controller;
  };

  // --- Keys in the editor --------------------------------------------------------
  const keyMap = (c) => {
    const whenOpen = (fn) => () => (c.isOpen() ? fn() : window.CodeMirror.Pass);
    const find = () => c.open();
    const replace = () => c.open({ replace: true });
    const step = (fn) => () => {
      if (!c.isOpen()) c.open({ focus: false });
      fn();
    };
    return {
      name: 'slate-helper-find',
      'Ctrl-F': find,
      'Cmd-F': find,
      'Ctrl-H': replace,
      'Cmd-Alt-F': replace,
      // CodeMirror's own keys for its replace and replace all.
      'Shift-Ctrl-F': replace,
      'Shift-Ctrl-R': replace,
      F3: step(c.next),
      'Shift-F3': step(c.previous),
      'Ctrl-G': step(c.next),
      'Shift-Ctrl-G': step(c.previous),
      'Cmd-G': step(c.next),
      'Shift-Cmd-G': step(c.previous),
      'Alt-Enter': whenOpen(c.selectAll),
      'Shift-Ctrl-1': () => (c.replacing() ? c.replaceOne() : window.CodeMirror.Pass),
      'Ctrl-Alt-Enter': () => (c.replacing() ? c.replaceAll() : window.CodeMirror.Pass),
      'Alt-C': whenOpen(() => c.toggleOption('caseSensitive')),
      'Alt-W': whenOpen(() => c.toggleOption('wholeWord')),
      'Alt-R': whenOpen(() => c.toggleOption('regex')),
      'Alt-P': whenOpen(() => c.toggleOption('preserveCase')),
      'Alt-L': whenOpen(c.toggleScope),
    };
  };

  SHP.registerFeature('source-find-replace', () => {
    restore();

    SHP.onCKEditor((editor) => {
      // CKEditor greys out Find and Replace in source view; let them through
      // and open the panel instead of CKEditor's dialog.
      const COMMANDS = { find: false, replace: true };
      for (const name of Object.keys(COMMANDS)) {
        const command = editor.getCommand(name);
        if (command) command.modes = { ...command.modes, source: 1 };
      }
      editor.on('beforeCommandExec', (ev) => {
        if (editor.mode !== 'source' || !(ev.data.name in COMMANDS)) return;
        const cm = SHP.sourceEditorOf(editor);
        if (!cm) return;
        ev.cancel();
        // After the toolbar click is done: CKEditor focuses its button then.
        setTimeout(() => controllerFor(cm).open({ replace: COMMANDS[ev.data.name] }), 0);
      });

      // Clicking Source leaves the focus where it was (often the dialog's Name
      // box), so Ctrl+F went to the browser until you clicked in. Slate builds
      // the source view's CodeMirror a moment after the switch: focus it once
      // it's there. Only on the user's switch, not when a dialog opens in
      // source view, where Slate puts the focus itself.
      editor.on('afterCommandExec', (ev) => {
        if (ev.data.name !== 'source') return;
        let tries = 40;
        const tick = () => {
          const cm = SHP.sourceEditorOf(editor);
          if (cm) {
            if (!cm.hasFocus()) cm.focus();
          } else if (editor.mode !== 'wysiwyg' && --tries > 0) {
            setTimeout(tick, 50);
          }
        };
        tick();
      });
    });

    SHP.onAdded('.cke .CodeMirror', (el) => {
      const cm = el.CodeMirror;
      cm.addKeyMap(keyMap(controllerFor(cm)));
    }, (el) => !!el.CodeMirror);

    // Other editors keep CodeMirror's search bar, which closes itself on Esc;
    // stop the key there so Slate doesn't close the whole dialog too.
    SHP.onCodeMirror((cm) => {
      cm.getWrapperElement().addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && e.target.closest?.('.CodeMirror-dialog')) e.stopPropagation();
      });
    });
  });
})();
