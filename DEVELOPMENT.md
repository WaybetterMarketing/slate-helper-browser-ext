# Developing Slate Helper

How the extension works, how to add a feature, and how to test and release it. For installing and using it, see the [README](README.md).

## Setup

1. Clone the repo.
2. Run `npm install`.
3. Load the folder unpacked: `chrome://extensions`, **Developer mode**, **Load unpacked**.

The extension has no build step. Chrome loads `manifest.json`, `icons/` and `src/` as they are. `package.json`, `node_modules/`, `test/` and `tools/` are dev tooling and aren't released.

After editing, reload a Slate page. An unpacked copy checks on each Slate page load whether its files changed, and if they did, it reloads itself and that tab. Other open tabs stay disconnected until you refresh them (they might have unsaved work); the popup offers a Reload button. If Chrome rejects a manifest change, the extension stops loading: fix it and click reload on `chrome://extensions`.

To log to the console, run `chrome.storage.sync.set({ debug: true })` in the extension's service worker console.

## Layout

```
manifest.json
src/
  background.js                toolbar icon, dev auto-reload, what's-new flag, recents expiry
  shared/recents-store.js      Recent impersonations storage, loaded by both the isolated world and background.js
  content/                     isolated world
    probe-main.js              (runs in MAIN world) checks for Slate's FW global
    core.js                    SlateHelper namespace, settings, feature registry, DOM/nav hooks
    detect.js                  Slate detection + area
    features/                  DOM-only features
    page-features.js           popup metadata for the page-world features
    second-copy.js             store build: note when another copy of the extension runs on the page
    main.js                    entry point: detection, starts features, hands off to page world (loads last)
  page/                        MAIN world
    runtime.js                 SlateHelperPage namespace, element watcher, activation, on-demand loading
    cm-utils.js                CodeMirror/CKEditor helpers, Liquid masking, hover tooltip
    features/                  features that use CKEditor / CodeMirror / FW
    boot.js                    starts the page runtime (loads last)
  popup/                       status, per-site override, feature toggles (a tab per group)
  options/                     Settings page (the options page): settings export and import
  vendor/source-tools.js       generated bundle of the HTML/CSS language tools, loaded on demand
  vendor/js-tools.js           generated bundle of the JavaScript language service, loaded on demand
  vendor/format-tools.js       generated bundle of Prettier and its Liquid plugin, loaded on demand
  vendor/carbon-icons/         Carbon icons (Apache 2.0) copied into the toolbar buttons and find & replace
  vendor/codicons/             VS Code codicons (CC BY 4.0) copied into the find & replace panel
tools/                         build script for src/vendor/ (dev only)
docs/                          GitHub Pages site: landing page and privacy policy (for the store listing)
```

## How it works

### Detection

The content scripts load on every http/https page and stay idle unless the page looks like Slate. `src/content/detect.js` scores the page:

| Signal | Weight |
|---|---|
| Hostname is `*.technolutions.net` | 10 |
| Slate's `FW` framework is present (checked in the MAIN world by `probe-main.js`) | 5 |
| Link to technolutions.com / .net | 3 |
| Path starts with `/manage`, `/apply`, `/portal`, `/register`, `/account` | 2 |
| Assets loaded from `/shared/` | 2 |

A score of 5 or more counts as Slate. Detection also sets an **area** from the path: `admin` (`/manage`), `apply`, `portal` or `other`. Features can limit themselves to areas.

The popup's *This site* setting overrides detection per host (*Auto* goes back to it). When the extension is active, the toolbar icon gets a green dot and `<html>` gets the classes `slate-helper-active` and `slate-helper-area-<area>`.

### Two worlds

Content scripts run in an *isolated world*: they share the page's DOM but can't see its JavaScript objects. DOM-only features run there (`src/content/`). Features that need Slate's objects (CKEditor, CodeMirror, `FW`) run in the page's *MAIN world* (`src/page/`).

The isolated world owns detection and settings. Once it decides the page is Slate, it writes the enabled page-world feature ids and options to `<html data-slate-helper-config>` and fires `slate-helper:activate`. `src/page/runtime.js` picks that up and starts those features.

The other way, a page feature can save a setting someone changed on the page by firing `slate-helper:set-setting` on `document` with a JSON string `{ key, value }` as `detail` (a string, since objects don't cross worlds). Any script on the page can fire that event, so `main.js` only saves keys listed in `SH.PAGE_SETTINGS` (`core.js`), and only `true` / `false`. The one so far is `source-wrap-button.wrap` ("Wrap long lines"), from the Wrap button. The change applies to other tabs when they next load, like a change in the popup.

### On-demand libraries

The language tools are too big to load into every page, so they live in `src/vendor/` and load only when a page feature asks:

- `source-tools.js` (about 2 MB): VS Code's CSS and HTML language services, HTMLHint and JSHint, for lint, HTML/CSS hover docs and CSS autocomplete. Features load it with `SHP.cm.loadTools()` when an editor opens.
- `js-tools.js` (about 7 MB): TypeScript's language service with the DOM, ES2023 and jQuery 3 type definitions, for JavaScript suggestions and hover docs. The definitions' comments are where the docs and MDN links come from. Features load it with `SHP.cm.loadJsTools()`, only for an editor that has a `<script>` or once someone types in one, and it then answers a first query right away, since that one reads all the definitions (a few hundred ms).
- `format-tools.js` (about 1 MB): Prettier with Shopify's Liquid plugin (`@shopify/prettier-plugin-liquid`, which parses HTML with Liquid and formats `<style>` and `<script>` through Prettier's CSS and JavaScript parsers). `source-format` loads it the first time someone formats.

Loading works the same for all of them:

1. A feature calls `SHP.load(name)`, which fires `slate-helper:load`.
2. `main.js` checks the name against `SH.VENDOR_SCRIPTS` and messages the background.
3. The background injects the file into that frame's MAIN world with `chrome.scripting` (hence the `scripting` permission). Its own `VENDOR_SCRIPTS` list must match.
4. The bundle hands its exports over with `SHP.provide`.

The tools don't know Liquid, so `SHP.cm` gives them same-length copies of the template with Liquid masked: `{{ }}` becomes underscores, which reads as a name in CSS and JS, and `{% %}` becomes spaces. For JavaScript, `SHP.cm.js` puts every `<script>` into one file, since they share one global scope, so a variable from one script is suggested in the next. Suggestions drop names made only of underscores (masked Liquid) and TypeScript's "warning" entries (words seen elsewhere in the file).

`tools/build-vendor.mjs` builds all three (`npm run vendor`; each bundle's entry is `tools/<name>.entry.js`). They're committed, so the extension still has no build step. Rebuild after upgrading any of those packages. TypeScript sets up a Node file system when `process` exists, so tests evaluate `js-tools.js` with `process` hidden (`provideJsTools()` in `test/helpers/codemirror.js`); in a page there's no `process` to hide.

### Format button

By default `source-format` uses Slate's own tidying: a round trip through CKEditor's WYSIWYG view, which re-indents the HTML the way reopening the editor does. Its `prettier` option (off by default) switches to Prettier, and the button then reads "Prettier" instead of "Format". That's meant for working in the source view: Slate re-formats the code its own way the next time the editor opens, so Prettier's layout doesn't last, and the popup says so in the option's note. (Switching to WYSIWYG and back within the same editor keeps it: `getData()` returns the source as it was, checked on a real Slate instance.) With the option off, Shift+Alt+F does nothing in a CodeMirror outside CKEditor; with it on, it formats any CodeMirror.

With the option on, `source-format` runs Prettier (`format-tools.js`) with default settings (`CONFIG` in `src/page/features/source-format.js`: 120 columns, 2-space indent, `htmlWhitespaceSensitivity: 'css'`). `parser` and `plugins` always come from the feature (`liquid-html`, or `css` / `babel` for an editor in a CSS or JavaScript mode). Keep `'css'` whitespace sensitivity as the default: `'ignore'` splits `</a>.` onto two lines in email copy, which renders as "link .".

The `prettierConfig` option is a JSON box in the popup (like a `.prettierrc`) whose keys go over those defaults. It's a text option that `requires: 'prettier'`, so it's greyed out while Prettier is off. Its allowed keys and their types are `PRETTIER_CONFIG` in `src/content/page-features.js`: only options that change layout, including the Liquid plugin's `embeddedSingleQuote`, `singleLineLinkTags` and `captureWhitespaceSensitivity`. The popup checks the JSON as you type (`checkJson` in `popup.js`): it must parse, be an object, and use only known keys with values of the right type. Errors show under the box and nothing is saved until they're fixed; `"htmlWhitespaceSensitivity": "ignore"` is allowed but gets a warning. It saves when you leave the box, capped at 2,000 characters to stay well inside `storage.sync`'s 8 KB per-item limit (all settings are one `features` item). If Prettier still rejects a value when formatting (its errors read `Invalid <option> value.`), Format leaves the text alone and the notice says to check the config, rather than falling back to Slate's tidying.

Prettier formats the layout around Liquid but not the Liquid itself. The Liquid plugin is built for Shopify's Liquid and would otherwise respace `{{x}}` to `{{ x }}`, swap quotes, add `{%- -%}` whitespace trimming (Slate's support for it is unknown) and rewrite Slate's `{% if {{x}} == … %}` to `{% if x == … %}`. So after formatting, every `{{ }}` and `{% %}` in the output is replaced with the original tag at the same position, after checking that the input and output have the same tags in the same order (same count, same tag names). If they don't, Prettier changed more than layout (it closes an unclosed `{% if %}` itself, for example), and the text is left as it was.

The cursor isn't Prettier's `formatWithCursor`: that diffs the text of the syntax node the cursor is in, character by character, which is quadratic. A cursor at the top of a page wrapped in `<html>` sits in a node spanning everything, and a 50,000-character portal widget took 30 seconds and froze the tab (12 seconds for 24,000 characters; plain `format` is about 100 ms either way). Instead `mapCursor` counts the characters before the cursor that aren't whitespace, `;` or `,` (what Prettier adds and removes) and puts the cursor after the same count in the output, after the Liquid is restored. That's the same spot unless Prettier changed more, such as parentheses around an arrow function's argument. A test formats a 24,000-character page with the cursor at the top in under 2 seconds.

Slate's tidying gives back a new CodeMirror, so its cursor is placed by `findCursor`: CKEditor also lowercases tag names, swaps attribute quotes, writes `<br />`, rewrites entities and drops empty tags, so counting characters drifts. It looks for the 32 characters before the cursor (ignoring whitespace, `;`, `,`, quotes and `/`, lowercased) in the output, the occurrence nearest the counted spot, then the 32 after, then 16 and 8 of each, and only falls back to counting if none is found. A cursor in a line's indentation goes before that line's first character.

After Format (button, Shift+Alt+F, Slate's tidying, and onSave), the cursor's line is scrolled back to the same height in the editor as before (`cursorRow` / `scrollToRow`), so the code reflows around it; if it was off screen, it's brought just into view. It scrolls sideways only if the cursor would be out of view. Format on open keeps the old scroll position instead.

When Prettier fails or the Liquid check fails, a Format inside CKEditor falls back to Slate's own tidying. Either way a notice in the editor's corner says why. The Liquid parser is tolerant of broken HTML (unclosed or mismatched tags) and returns it unchanged rather than failing, so "No changes" can mean that too. The edit is one undo step.

The `onOpen` option (off by default, `requires: 'prettier'`) formats with Prettier every time a CKEditor's source view opens. Slate makes a new CodeMirror each time (the old one leaves the page), so `SHP.onCodeMirror` is the trigger, for CodeMirrors inside a `.cke` in source mode only. The bundle is loaded as soon as a CKEditor appears, so it's usually done before the first Source click and the text changes within about 50 ms. It's quiet unless Prettier can't format (then a notice, with no fallback to Slate's tidying, which the code just came out of). It's skipped if the CodeMirror changed while Prettier ran (`cm.isClean(generation)`), so typing is never overwritten, or if the source view closed. Format's own fallback round trip also reopens the source view, so it sets `editor.slateHelperFormatRoundTrip` and on-open skips that one. It calls `editor.resetDirty()` if CKEditor reported no changes before; in Slate, `checkDirty()` doesn't react to source-view edits anyway, so this only matters if that changes. The edit is one undo step, so Ctrl+Z gives back Slate's version.

The `onSave` option (off by default, `requires: 'prettier'`) formats with Prettier before a Save in a dialog with a CKEditor in source mode. A capture-phase click listener on `window` runs before any other handler, including Slate's onclick and `editor-keep-open`'s document listener. It catches Slate's Save (the same `FW.Lazy.Commit(this, { cmd: 'save' … })` onclick test as `editor-keep-open`, so not Save as Copy) and `editor-keep-open`'s Save & Close. It holds the click, formats every source-mode CodeMirror in the dialog (`formatForSave`), then clicks the same button again with `window.slateHelperFormattedSave` set, so that click (and Save & Close's own click on Save inside it) goes through untouched. The flag lives on `window` rather than in the closure so that another copy of the listener (each booted runtime in the tests adds one) can't hold the click again. Ctrl+S is a click on a Save button too, from Slate or `editor-keep-open`. More clicks while Prettier runs are swallowed, so they all count as one save. The save always happens: if Prettier fails, takes over 10 seconds (`SAVE_FORMAT_TIMEOUT`), or the text changed while it ran, that editor is saved as it was, with a notice when Prettier failed. A dialog with no source view open saves straight away. As with `onOpen`, the bundle loads as soon as a CKEditor appears. What's saved is Prettier's layout (`getData()` returns the source as it is), but the editor still shows Slate's own layout the next time it opens.

### Chrome Web Store and what's new

Slate Helper ships as **Waybetter Slate Helper**, a private Chrome Web Store listing for the company's Google Workspace domain, so Chrome installs and updates it. The name and the "not affiliated with Technolutions" line in the manifest's description keep clear of suggesting Technolutions endorses it. `STORE-LISTING.md` has the listing's text by Developer Dashboard tab (description, permission justifications, data disclosures, test instructions), and `docs/` is a tiny GitHub Pages site in Markdown, which Pages renders with its default theme: `index.md` says what the extension is and links to `privacy.md` (served as `privacy.html`), the privacy policy the listing links to. Update the listing text and the policy when a feature changes what's stored or sent, or the permissions change. (It used to be loaded unpacked and updated by a Windows native messaging host in `updater/`, which the store doesn't allow: an extension can't replace its own files.)

- `update-toast` is the *What's new note*: on `chrome.runtime.onInstalled` with reason `update`, `background.js` stores the new version in `chrome.storage.local.whatsNew`. The next Slate page shows a note linking to that version's GitHub release (`SH.RELEASE_NOTES_URL`), until it's closed or the link is followed. A stored version other than the running one is ignored. If the repo goes private, the link only works for people with access to it.
- `src/content/second-copy.js` catches an old unpacked copy running next to the store build. It's always on, not a feature, so it has no popup toggle. Without the `management` permission an extension can't see other extensions, and 0.1.27 and older copies leave no ID on the page, so `main.js` watches for their page handoff instead: `<html data-slate-helper-config>` already set before this copy sets it, or a `slate-helper:activate` event it didn't fire itself. Either one calls `SH.warnSecondCopy()` once. In store installs only (`update_url` in the manifest, so a developer can run both), it shows a bottom-right note whose **Open Extensions** asks the background (`slate-helper:open-extensions`) to open `chrome://extensions/`, which a page can't. **Not now** hides it for a day (`chrome.storage.local.otherCopySnoozedUntil`). It only sees copies that are switched on for the same page.
- Dev auto-reload only runs in unpacked copies: Chrome adds `update_url` to the manifest of store installs, and `IS_DEV` checks for it.
- The extension asks for every site (`http://*/*`, `https://*/*`) because it has to work on any client's Slate domain; the listing explains why. `activeTab` isn't needed: host access already covers the popup's messages to the tab and the vendor injection.
- `updater/uninstall.ps1` is the README's one-line removal of the old updater (`irm …/main/updater/uninstall.ps1 | iex`): it deletes the host's `NativeMessagingHosts` keys under HKCU for Chrome, Chromium, Brave and Edge and `%LOCALAPPDATA%\SlateHelper\updater`, and leaves the extension folder alone. It's fetched from `main`, so it works once this is merged there. It's the only file left in `updater/`, and isn't in the release zip. Windows PowerShell 5.1, run through `iex`, so no `param` block or `$PSScriptRoot`.
- Settings in `chrome.storage.sync` belong to the extension ID, so moving from an unpacked copy to the store build starts from the defaults. The **Settings** page's export and import (see Settings) carries them over.

### Portal editor insert

`portal-insert-block` (isolated world) reuses Slate's own palette click instead of creating blocks itself. In the portal editor each column is a jQuery UI sortable `.part_rows_container`, and the palette is `.toolbox_container > .toolbox_element[data-clickable="1"]`. Clicking a palette item appends a placeholder `<div id="part_<timestamp>">` to the *first* container and opens the block's editor dialog, which refers to the placeholder by id. The feature clicks the real palette item, moves the new placeholder into the hovered gap, and leaves the rest to Slate: when the block is saved Slate renders it in place of the placeholder and posts `save_part_order` with the page's order, so the position sticks (checked on a live portal). Cancel removes the placeholder as usual. Gaps are computed per container, so layouts with several columns work the same way. The menu is a fresh copy of the palette each time it opens, so it shows whatever block types that editor offers.

### Subquery copy and paste

In a subquery's **Edit Part** dialog (`form.form_part_edit` whose hidden `source_type` is `subquery`), Slate's Ctrl+C writes `{ type: 'subquery', parts, base }` with `navigator.clipboard.writeText`, and Ctrl+V reads it back with `navigator.clipboard.readText` (a `paste` event also fires) and adds the exports, filters and joins. The Name, Type (with Category and Base), Aggregate and the fields under it aren't in that JSON, and Slate refuses to paste it with any key added (checked on a live instance). So `subquery-copy-paste` leaves the clipboard alone: it wraps `writeText`, and for a subquery copy saves the dialog's `name`, `#subquery_type` and `config_subquery_*` fields, plus `#subquery_base_category` and the `config_subquery_independent_*` fields for an independent subquery, in `localStorage['slateHelper.subqueryCopy']` together with the copied text. A paste whose clipboard text matches fills them in after Slate's paste: the Name only if it's empty, then Type, Category, `config_subquery_independent_uuid` and Base, in that order. Picking a Base makes Slate build a join part ("<Base> (independent subquery)") with that uuid, so the copy's uuid is kept. Slate's paste also brings a stale copy of that join, which shows "This filter no longer exists and will be removed upon saving" and has no hidden inputs; the feature removes it once Slate's own join is there. Then the Aggregate first (its `change` shows the rows under it), then the rest, retrying for up to 4 seconds while **Field 1** / **Field 2** wait for the pasted exports. Same-name fields (two `config_subquery_operator`, two `config_subquery_value2`) are matched by position. It works only between tabs of the same Slate instance, since `localStorage` is per origin.

### Enter indentation

`source-indent`'s Enter doesn't use CodeMirror's `newlineAndIndent`. CodeMirror's modes got Slate's code wrong in several ways, found by pressing Enter on every line of thousands of generated documents (`.claude/playground/enter-fuzz.js`, below):

- They add `indentUnit` (2) to a tab-indented parent, landing between levels in Slate's own tab-indented formatting.
- They line attributes up under the first one, not one level in as Prettier does.
- They count both opening tags in `{% if %}<div a>{% else %}<div b>{% endif %}`.
- They lose track of JavaScript after `'{{ x }}'` in a string (the multiplexed Liquid mode ends the string early), putting every later line about 12 columns too deep.

So `enterIndent` works the new line's indent out from the line Enter is pressed on, the way VS Code does:

- Start from that line's indent (the nearest non-blank line above for a blank line).
- Go one level in if the line leaves something open: a tag, a Liquid block, a bracket in CSS or JavaScript, or a tag whose attributes continue on the next line. Several things open still count as one level, as in Prettier's `foo(function () {`.
- Go one level out if the line closes, after other text, something it didn't open (`text</p>`).
- Go one level out again if the text moving to the new line starts with a closer (`</`, `>` ending a tag, `}`, `)` or `]`).

`lineChange` reads the line as events. In HTML these are tags, Liquid tags and other text, with quoted attribute values and Liquid inside tags skipped, so `title="a > b"` doesn't end a tag. Inside `<style>` and `<script>` (`SHP.cm.regions`) they're brackets outside strings and comments, read from a copy with Liquid masked (`SHP.cm.maskLiquid`), plus the Liquid tags. A line that starts inside a tag (CodeMirror's xml state at the line start has a `tagName`) has its attributes skipped up to the `>`, which opens the element unless it's void or `/>`. After `{% else %}`, `{% elsif %}` or `{% when %}` on the same line as its block's start, that block's other tags aren't counted. When a block ends on the line, a tag its first branch opened stays open.

Some cases don't use these rules:

- Enter before a line's text moves the text down where it was.
- Inside an unclosed `<!--`, the line's indent is kept.
- Liquid end and branch tags moving down line up with their block (`openBlock`): an end tag with the opening tag, `{% else %}` / `{% elsif %}` with the latest branch, and `{% when %}` with the latest `when`, or one level inside `{% case %}` for the first.
- Enter between a pair (`<div>‸</div>`, `{‸}`, a Liquid block and its end) splits it onto three lines, as before.

A level is a tab where the reference line's indent contains one, otherwise 2 spaces, and the new line is written in the same style. Inside `{{ }}` / `{% %}` Enter is left to CodeMirror.

Tab uses the same rules on a blank (or whitespace-only) line. If the line is indented less than `enterIndent` would put a new line there (worked out from the nearest non-blank line above), Tab re-indents it to that point in one press. At or past that point, and on lines with text, Tab inserts spaces to the next 2-column stop as before.

`<script type="application/ld+json">` and other non-JavaScript scripts are read as HTML, so braces in them don't indent. `</div><div>` on one line counts as opening one `<div>`, and a `<div>` inside a `<p>` indents like any tag (CodeMirror closed the `<p>`, as browsers do).

To check changes to these rules, open the playground with `?only=source-indent,source-autoclose,source-autocomplete` and load `/.claude/playground/enter-fuzz.js` with a `<script>` tag. `enterFuzz.start()` runs about 3,900 documents in the background, about 15 minutes. They cover each construct alone, every construct nested in every other (with spaces and with tabs), every pair one after another, and random mixes, plus blank lines and Enter mid-line. Read the result with `enterFuzz.status()` and `enterFuzz.report()`. It uses Prettier's layout as the expected indent.

### Toolbar buttons and line wrapping

Format, Wrap, Email and Phone are buttons in the CKEditor toolbar made by `SHP.addToolbarButton` (`cm-utils.js`): a copy of CKEditor's own Source button with its label swapped (Format shows text; Wrap, Email and Phone pass `icon`, the path data of a 32×32 SVG, and show only that, named by their `aria-label` and title), greyed out outside the source view and while its `isEnabled()` says no (a feature calls `SHP.updateToolbarButton(button)` when that may have changed). Phone goes after Email, Email after Wrap, Wrap after Format, Format after Find/Replace. The Wrap, Email and Phone icons are `text--wrap`, `email` and `phone--filled` from IBM's Carbon icon set (Apache 2.0); the original SVGs and the license are in `src/vendor/carbon-icons/`, and their path data is copied into `source-wrap-button.js` and `source-contact-links.js` (`text--wrap`'s two bars, `<rect>`s in the SVG, as path commands). `SHP.cm.notice(cm, message)` shows a short message in the editor's corner for a few seconds.

Email and Phone (`source-contact-links`, both shown while it's on) are greyed out until something is selected (rechecked on CodeMirror's `cursorActivity`). In each selection they wrap only the email addresses or phone numbers found, in `<a href="mailto:…">` / `<a href="tel:…">`, and only in body text: a match must have `SHP.cm.context` `'text'` at its start and no unclosed `<a` before it in the document, and matches inside Liquid are dropped. Phone numbers are North American ((555) 123-4567, 1-555…, +1 …) or start with +; the href is `+` and the digits, with +1 added to 10-digit numbers, and an extension (x12, ext. 12) becomes `;ext=12`. With no match, a `{{ }}` output is linked as written: the ones whose text names the kind (email / phone, tel, mobile, cell), else the only one selected. With nothing to link, a notice says why.

`SHP.lineWrap` holds the line-wrapping choice for every source view on the page. The Wrap button (`source-wrap-button`, on by default) sets it when the page loads if its "Wrap long lines" option (`wrap`, on by default, like Slate) is off; the button flips it, applies it to every open CodeMirror and the ones opened later, and saves it as `source-wrap-button.wrap` (see Two worlds). Until either sets it, editors keep Slate's own setting, which wraps. With the Wrap button off, editors always keep Slate's setting. Older versions had a separate "Don't wrap long lines" feature (`source-no-wrap`); `main.js` turns a saved `source-no-wrap: true` into `source-wrap-button.wrap: false` and drops the old key. The button shows CKEditor's pressed look (`cke_button_on`, `aria-pressed`) while lines wrap.

### Find & replace

`source-find-replace` replaces CodeMirror's own search bar (which Slate's Ctrl+F opens, and which closes after each match) with a panel modeled on VS Code's find widget. It's built per editor by `controllerFor(cm)` and appended to the CodeMirror wrapper, top right, left of the scrollbar.

- **Where:** only editors inside a `.cke` (`SHP.onAdded('.cke .CodeMirror', ...)`), so Slate's other code editors keep their own search bar. CKEditor's **Find** and **Replace** commands are enabled in source mode and open the panel instead of CKEditor's dialog. Every editor still gets the old guard that stops Esc in CodeMirror's search bar from closing Slate's dialog.
- **Focus on Source:** clicking **Source** leaves the focus where it was (usually the dialog's Name box), so Ctrl+F used to open the browser's find until you clicked in the editor. After CKEditor's `source` command (`afterCommandExec`) the feature focuses the source view's CodeMirror, polling every 50 ms for up to 2 s because Slate builds it a moment (about 300 ms) after the switch. A dialog that opens straight into source view is left alone.
- **Keys** (CodeMirror keymap, names in CodeMirror's `Shift-Cmd-Ctrl-Alt-` order): Ctrl/Cmd+F find; Ctrl+H, Cmd+Alt+F, Shift+Ctrl+F and Shift+Ctrl+R open with the replace row; F3 / Shift+F3 and Ctrl/Cmd+G / Shift+Ctrl/Cmd+G go to the next and previous match (opening the panel if needed); while it's open, Alt+Enter selects every match, Alt+C/W/R/P/L flip the toggles, and with the replace row Shift+Ctrl+1 replaces one and Ctrl+Alt+Enter all. In the find box Enter is next (Shift+Enter previous), in the replace box Enter replaces, and Ctrl+Enter types a line break. Esc closes it from the panel or the editor (a capture listener on the wrapper, skipped while the suggestion list is open or when another handler already took the key) and is stopped there so Slate doesn't close the dialog.
- **Searching:** one RegExp (`gm`, plus `i` without Match case) over `cm.getValue()`, so a search can span lines. Plain text is escaped. Whole word wraps it in lookarounds that, as in VS Code, only refuse a match that continues a word (`\w`) on either side. Matches are `markText`ed (`slate-helper-find-match`, the current one also `-current`), and counted and highlighted up to 5,000; Replace all searches again without the cap. Edits are searched again 30 ms later (`changes`), and `cursorActivity` keeps the "n of N" count on the match the selection covers.
- **Find in selection** marks the selected ranges (`slate-helper-find-scope`, inclusive, so they follow edits) and keeps only matches inside them. If the selection is a match the panel picked, it uses the selection made before that (`userSelection`); with nothing selected, the cursor's line.
- **Replacing:** Replace changes the selected match (or only moves to the next one if the selection isn't a match), then selects the next match after it. Replace all makes every change in one `cm.operation`, which CodeMirror records as one undo step. The origin is `slate-helper-replace`, so typing handlers that look for `+input` ignore it. In regex mode the replacement takes `$0`–`$99`, `$&`, `$<name>`, `$$`, `\n`, `\t`, `\`, and `\u` `\U` `\l` `\L` before a `$` reference. Preserve case makes the replacement all capitals or all lower case like the match, else capitalizes (or lower-cases) its first letter like the match's.
- **Scrollbar:** a `pointer-events: none` overlay on CodeMirror's native vertical scrollbar, shown while that scrollbar is, with one tick per pixel row (`heightAtLine` scaled to the scrollbar's track) in the bar's right half, so the thumb still shows, and the current match across the whole bar in a darker color. On Windows and Linux a bar at least 15px wide (the classic 17px kind) is taken to have arrow buttons as tall as it is wide, which the track leaves out; the thin 11px bars of Windows 11 browsers have none. Redrawn after CodeMirror's `update` and `refresh`.
- **Remembered:** the find and replace text and the Match case, Whole word, Regex and Preserve case toggles are kept in the page's `localStorage` (`slate-helper-find`, so per Slate site) and read again on each open. Find in selection always starts off. The selection fills the find box (escaped in regex mode), unless it's already the current match.

The panel's controls start from `all: unset` because Slate's button and textarea CSS would reach them, and the buttons cancel `mousedown` so clicking one leaves the focus in the find box. **Replace** and **Replace all** are text buttons. Find in selection's icon is Carbon's `text--selection` (in `CARBON`, from `src/vendor/carbon-icons/`); the others are VS Code's codicons (CC BY 4.0), whose original SVGs and license are in `src/vendor/codicons/` and whose insides are copied into `ICONS`. The playground's editor sits in a plain `<div class="cke">` so the panel shows up there.

### Color picker

`source-color-picker` finds colors with `SHP.colors.find(text, { js })` on the Liquid-masked text (`SHP.cm.maskLiquid`, so `#{{ x }}` or `rgb({{ r }}, 0, 0)` isn't a color): declaration values in `<style>` (comments blanked; a "value" followed by `{` is a selector like `a:not(#abc)` and is skipped), `style` attributes, the whole value of color attributes (`bgcolor`, `color`, `text`, `link`, `vlink`, `alink`, `fill`, `stroke`, `stop-color`, `flood-color`, `lighting-color`, `bordercolor`), JavaScript strings (a whole-string color, hex and `rgb()`/`hsl()` anywhere, named colors only as a declaration value like `'color: red'`; the `js` option) and Liquid strings that are a hex or function color. `SHP.colors.parse` reads hex (3, 4, 6, 8 digits), `rgb[a]()`/`hsl[a]()` in comma and space syntax, the 148 named colors and `transparent`, and records how it was written; `SHP.colors.format` writes a color back the same way (short hex only when it fits, upper case kept, `rgb` becomes `rgba` when comma syntax gains transparency, a named color stays named only while it's exactly that color, else hex).

Each color gets a `setBookmark` widget (`insertLeft`, `handleMouseEvents`) rebuilt 30 ms after `changes`, keeping bookmarks whose offset and text still match. Clicking one opens the picker (`SHP.colors.open(cm, from, to, anchor)`), a `position: fixed` popover on `document.body` styled from `all: unset`. Every change rewrites the color's text with the origin `*slate-helper-color-<n>`, so one picker session is one undo step. The header shows the color in its output format; clicking it cycles hex, rgb, hsl. The text box takes any color `parse` reads. It closes on Enter or Esc (stopped so Slate's dialog stays open), a click elsewhere, scrolling, or an edit that isn't its own.

### Settings

Settings live in `chrome.storage.sync`, so they follow the browser profile:

```js
{ siteOverrides: { "host": "on" | "off" }, features: { "id": true | false, "id.option": true | false | "choice value" | "text" }, debug: false }
```

The **Settings** page (`src/options/`, opened from the popup's bottom row or **Extension options** in Chrome) exports `features` and `siteOverrides` to `slate-helper-settings.json` and imports them again. It's how settings move to a copy with a different extension ID (for example from an unpacked install to the Chrome Web Store build), since `chrome.storage.sync` belongs to the ID. It lives on its own page because a file picker can close the popup. The file:

```js
{ app: "slate-helper", version: "0.1.27", exportedAt: "<ISO date>", settings: { features: { ... }, siteOverrides: { ... } } }
```

Import refuses a file that isn't ours or has a `features` value that isn't a boolean, string or number, or a `siteOverrides` value that isn't `on` or `off`. Otherwise it shows what the file holds and replaces both keys when **Replace my settings** is pressed (**Choose file…** is hidden meanwhile, so each step has one button). `debug` isn't exported and import leaves it alone. Nothing in `chrome.storage.local` is exported: recent impersonations hold student names and IDs, and they expire anyway. Feature keys the installed version doesn't know are kept; they do nothing.

Per-browser data lives in `chrome.storage.local` instead:

- `whatsNew`: the version Chrome just updated to, until its note is closed (`update-toast`).
- `recentImpersonations`: `{ "host": { usedAt, lists: { "<scope>": [{ id, name }] } } }`, the records impersonated per Slate instance, most recent first, at most 30 per list (`impersonate-recents`, with its storage logic in `src/shared/recents-store.js`). The scope is the Impersonate dialog's hidden `type` input (`person`, `application`, ...), so a dialog only offers records of its own kind. A record is added when Impersonate is pressed, with its name from the lookup's dropdown item (`.suggest_item[data-id]`). `usedAt` is set when Impersonate is pressed or a recent is clicked. A host whose `usedAt` is more than 30 days old is deleted by `sweep()`, which runs when the feature starts on a page and, in `background.js`, on browser startup, on install or update, and on a daily `chrome.alarms` alarm (whether the feature is on or not).
  - Only the id and name are stored, because each Slate instance chooses what its lookup dropdown shows (Ref, Major, Term, maybe more) and the markup has no field names to filter by. Once a row is visible (`IntersectionObserver`), the feature searches the dialog's own lookup service (the `service` of its inline `new Suggest({...})` script, same origin only) for the stored name, takes the result with the stored id, and shows its `data` lines as text, at most 4 requests at a time, each aborted after 10 s. Results stay in memory for the page load; a record whose dropdown item was seen on the page needs no request. If Slate returns a different name, the row shows it and the stored name is updated. A record the search doesn't find shows its name only.
  - Versions up to 0.1.25 stored `impersonateRecents` (`{ "host": { "<scope>": [{ id, name, lines }] } }`, no cap). `sweep()` moves it to `recentImpersonations` without the `lines`, keeping the 30 most recent per list with `usedAt` set to the time of the move, then removes the old key.

## Adding a feature

### DOM-only feature

1. Create `src/content/features/my-feature.js`.
2. Add it to the isolated-world `js` list in `manifest.json`, before `src/content/main.js`.

```js
(() => {
  const SH = globalThis.SlateHelper;
  SH.registerFeature({
    id: 'my-feature',
    name: 'My feature',
    group: 'Dialogs',          // popup tab (see SH.GROUPS in core.js)
    // subgroup: 'Coding',     // optional heading inside the tab (SH.SUBGROUPS)
    description: 'What it does, shown in the popup.',
    defaultEnabled: true,
    areas: ['admin'],          // or '*'
    options: [               // checkboxes, a select when it has choices, a text box when text: true, a slider when it has range
      { id: 'part', name: 'One part of it', defaultEnabled: true },
      // note (checkboxes only): a smaller line under the name, for a caveat.
      // requires (checkboxes, text boxes and sliders): greyed out while that checkbox option is off.
      { id: 'risky', name: 'A risky part', defaultEnabled: false, note: 'What to watch out for.', requires: 'part' },
      { id: 'size', name: 'Size', choices: [{ value: 's', label: 'Small' }, { value: 'l', label: 'Large' }], defaultValue: 's' },
      // Its value is a string ('' by default). requires: a checkbox option it only applies with.
      // json: checked in the popup as you type (see text() in src/content/page-features.js).
      { id: 'config', name: 'Config', text: true, defaultValue: '', requires: 'part', json: { keys: { width: 'number' } } },
      // A number from min to max, saved when the slider is let go. Read with SHP.optionValue.
      { id: 'width', name: 'Width', range: { min: 10, max: 90, step: 5, unit: '%' }, defaultValue: 50, requires: 'part' },
    ],
    init(ctx) {                // ctx: { host, area, settings, option(id) }; may be async
      if (!ctx.option('part')) return;
      SH.injectStyle('my-feature', `/* css */`);
      // Slate swaps content in place, so re-apply on DOM changes:
      SH.onDomChange(() => { /* idempotent DOM tweaks */ });
    },
  });
})();
```

### Page-world feature

1. Add its metadata to `src/content/page-features.js`.
2. Create `src/page/features/my-feature.js`.
3. Add it to the MAIN-world `js` list in `manifest.json`, before `src/page/boot.js`.

```js
(() => {
  const SHP = window.SlateHelperPage;
  SHP.registerFeature('my-feature', () => {
    if (!SHP.option('my-feature', 'part')) return; // options, as declared in page-features.js
    SHP.onCodeMirror((cm) => { /* every source-view editor */ });
    SHP.onCKEditor((editor) => { /* every CKEditor, once ready */ });
    SHP.onAdded('.dialog_host', (el) => { /* every new matching element */ });
  });
})();
```

### Rules

- Make `onDomChange` callbacks idempotent. They run, debounced, after DOM mutations.
- Use timers, not `requestAnimationFrame`, for that kind of work: rAF doesn't run in hidden tabs.
- The popup shows one tab per group in `SH.GROUPS` that has features (plus *Other* for features without a known group). Keep the names short enough that the tabs fit on one row. A feature's optional `subgroup` puts it in a card under that heading inside its tab, in the order of `SH.SUBGROUPS[group]`; features without one go last, with no heading.
- Popup wording (descriptions, option names and notes) marks names the way the popup shows them: `**…**` is bold and `*…*` italic (`rich()` in `popup.js` turns them into `<strong>` / `<em>`, never HTML). Bold the names of buttons, dialogs, tabs and fields (`**Save & Close**`, the `**Impersonate**` dialog, the `**Target**` tab, the `**URL**` field), without quotes. The source view is always `**Source view**` or `**Source editor**`; other editors (the portal editor, the WYSIWYG editor) stay plain. Italicize a setting's name when other wording mentions it (`*Wrap long lines*`). Keyboard keys are plain and called keys (the Tab key, Ctrl+F). The README follows the same rules.

## Tests

```bash
npm test
```

- Tests use [Vitest](https://vitest.dev) with jsdom. Nothing runs against a real Slate instance.
- Each test loads the extension's scripts into the page the way Chrome does.
- Source-view features run against CodeMirror 5 from npm, set up like Slate's editor (htmlmixed with Liquid multiplexed in). See `test/helpers/codemirror.js`; `provideSourceTools()` and `provideJsTools()` hand the page the vendor bundles, as the background would.
- In test strings, `‸` marks the cursor (`|` is Liquid's filter pipe).
- `test/manifest.test.js` checks that `manifest.json` lists every feature file in order and that each page feature has popup metadata.
- `test/popup.test.js` opens the popup against a stubbed `chrome.*`.

The Test workflow runs the tests on every push to `main` and `dev` and on pull requests.

## Releasing

Work happens on `dev`. To release:

1. Bump `"version"` in `manifest.json` on `dev`.
2. Merge `dev` into `main`.
3. Push both.

On a push to `main`, the Release workflow checks whether `v<version>` exists. If it doesn't, the workflow runs the tests, zips `manifest.json`, `icons/` and `src/`, uploads the zip to the Chrome Web Store and submits it for review, then tags the commit and publishes a GitHub Release with the zip (where the *What's new note* links). Its notes are the first lines of the commit messages since the previous `v*` tag, oldest first, as a list (merge commits left out), then a **Full Changelog** link comparing the previous tag with this one.

- A push to `main` without a version bump releases nothing. The store also refuses an upload whose version isn't higher than the last one.
- If the tests or the store upload fail, nothing is tagged. Fix it and push again. If the upload went through but submitting it failed, submit it from the Developer Dashboard instead: the same version can't be uploaded twice.
- Chrome updates installed copies once the store approves the version, which can take a few days.
- The store steps need the secret `CWS_SERVICE_ACCOUNT_KEY` (a service account's JSON key, with the account added in the Developer Dashboard under **Account**) and the variables `CWS_PUBLISHER_ID` and `CWS_ITEM_ID`. Without `CWS_ITEM_ID` they're skipped and only the GitHub Release is made. The store's API can't create a listing, so the first version is uploaded by hand in the Developer Dashboard.
