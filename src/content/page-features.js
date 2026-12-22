// Popup/settings metadata for features that run in the page's MAIN world
// (src/page/features/). Their code registers separately via
// SlateHelperPage.registerFeature(id, init); main.js passes the enabled ids
// and options over.
(() => {
  const SH = globalThis.SlateHelper;
  const page = (meta) => SH.registerFeature({areas: ["admin"], defaultEnabled: true, ...meta, world: "page"});
  // extra.note: a smaller line under the option's name in the popup (a caveat).
  // extra.requires: the id of another checkbox option it only applies with
  // (greyed out while that one is off).
  const opt = (id, name, defaultEnabled = true, extra = {}) => ({id, name, defaultEnabled, ...extra});
  const choice = (id, name, choices, defaultValue) => ({
    id,
    name,
    defaultValue,
    choices: choices.map(([value, label]) => ({value, label})),
  });
  // A text box (its value is a string, '' when empty). requires: the id of a
  // checkbox option it only applies with. json: the value must be a JSON
  // object whose keys are in json.keys, each 'number' (a positive whole
  // number), 'boolean' or a list of allowed strings; json.warn flags allowed
  // values that need a caveat: [{ key, value, message }].
  const text = (id, name, extra) => ({id, name, text: true, defaultValue: "", ...extra});
  // A slider from min to max (its value is a number). extra.step (default 1),
  // extra.unit (shown after the value, like '%'), extra.requires as above.
  const range = (id, name, min, max, defaultValue, {step = 1, unit = "", ...extra} = {}) => ({
    id,
    name,
    range: {min, max, step, unit},
    defaultValue,
    ...extra,
  });

  // The Prettier options Format lets you set: the ones that change layout.
  // parser and plugins are always Format's own.
  const PRETTIER_CONFIG = {
    keys: {
      printWidth: "number",
      tabWidth: "number",
      useTabs: "boolean",
      semi: "boolean",
      singleQuote: "boolean",
      quoteProps: ["as-needed", "consistent", "preserve"],
      trailingComma: ["all", "es5", "none"],
      bracketSpacing: "boolean",
      objectWrap: ["preserve", "collapse"],
      bracketSameLine: "boolean",
      arrowParens: ["always", "avoid"],
      singleAttributePerLine: "boolean",
      htmlWhitespaceSensitivity: ["css", "strict", "ignore"],
      embeddedLanguageFormatting: ["auto", "off"],
      // Shopify's Liquid plugin
      embeddedSingleQuote: "boolean",
      singleLineLinkTags: "boolean",
      captureWhitespaceSensitivity: ["strict", "ignore"],
    },
    warn: [
      {
        key: "htmlWhitespaceSensitivity",
        value: "ignore",
        message:
          '"ignore" can add or remove spaces that show in the email or page, like "visit ." where a line breaks between a link and a period.',
      },
    ],
  };

  page({
    id: "editor-dialog-size",
    group: "Dialogs",
    subgroup: "Editors",
    name: "Dialog size",
    description: "Better sizing for Slate dialogs.",
    options: [
      opt("fit", "Keep dialogs inside the window"),
      opt("resize", "Resize dialogs by dragging an edge or corner"),
      opt("taller", "Set the height of editor dialogs"),
      range("height", "% of window height", 10, 90, 85, {step: 5, unit: "%", requires: "taller"}),
    ],
  });

  page({
    id: "editor-keep-open",
    group: "Dialogs",
    subgroup: "Editors",
    name: "Keep editor open after Save",
    description:
      "Pressing **Save** in a block's editor saves without closing it. Adds a **Save & Close** button for the old behavior.",
  });

  page({
    id: "link-dialog",
    group: "Dialogs",
    subgroup: "Editors",
    name: "Link dialog shortcuts",
    description: "Shortcuts in the editor's **Link** dialog.",
    options: [
      opt("newTabButton", "Add an **Open in new tab** button"),
      opt("tabToTarget", "Pressing the Tab key in the **URL** field opens the **Target** tab"),
    ],
  });

  page({
    id: "form-response-delete",
    group: "Dialogs",
    subgroup: "Forms & queries",
    name: "Delete registrations in one step",
    description: "A **Delete** button in a registered form response's popup cancels and deletes it in one step.",
  });

  page({
    id: "subquery-copy-paste",
    group: "Dialogs",
    subgroup: "Forms & queries",
    name: "Copy subquery name, type and aggregate",
    description:
      "Ctrl+C and Ctrl+V in a subquery's **Edit Part** dialog also copy its **Name** (if the other is empty), **Type** (with **Category** and **Base**), **Aggregate** and the fields under it.",
  });

  page({
    id: "source-find-replace",
    group: "Editing",
    subgroup: "Toolbar buttons",
    name: "Find & replace",
    description: "A find and replace panel in the **Source view**, like VS Code's: Ctrl+F or **Find** opens it, Ctrl+H or **Replace** adds the replace row. It stays open, highlighting every match in the text and the scrollbar, and can match case, whole words, a regex, or only the selection.",
  });

  page({
    id: "source-format",
    group: "Editing",
    subgroup: "Toolbar buttons",
    name: "Format button",
    description: "A **Format** button (Shift+Alt+F) formats the current code in the **Source view**.",
    options: [
      opt("prettier", "Format with Prettier instead (better Liquid, CSS and JS formatting)", false, {
        note: "Prettier formatting is discarded on editor close, code is reformatted with the Slate formatter.",
      }),
      opt("onOpen", "Format with Prettier on **Source view** open", false, {
        requires: "prettier",
        note: "Ctrl+Z undoes it.",
      }),
      opt("onSave", "Format with Prettier on **Source view** save", false, {
        requires: "prettier",
      }),
      text("prettierConfig", "Prettier config/.prettierrc", {
        requires: "prettier",
        placeholder: '{ "printWidth": 100, "singleAttributePerLine": true }',
        maxLength: 2000,
        json: PRETTIER_CONFIG,
      }),
    ],
  });

  page({
    id: "source-contact-links",
    group: "Editing",
    subgroup: "Toolbar buttons",
    name: "Email and Phone link buttons",
    description:
      "**Email** and **Phone** buttons for the **Source view** that add links to detected email addresses, phone numbers or Liquid in the selected text.",
  });

  page({
    id: "source-wrap-button",
    group: "Editing",
    subgroup: "Toolbar buttons",
    name: "Wrap button",
    description: "A **Wrap** button that turns line wrapping on and off in the **Source view**.",
    options: [opt("wrap", "Wrap long lines", true)],
  });

  page({
    id: "source-element-highlight",
    group: "Editing",
    subgroup: "Coloring",
    name: "Highlight current element",
    description: "Shades the element/section the cursor is inside of in the **Source view**.",
    options: [opt("liquid", "Shade the current Liquid statement light blue")],
  });

  page({
    id: "source-liquid-colors",
    group: "Editing",
    subgroup: "Coloring",
    name: "Re-color Liquid syntax",
    description: "Colors different parts of Liquid in various shades of blue.",
  });

  page({
    id: "source-color-picker",
    group: "Editing",
    subgroup: "Extras",
    name: "Color picker",
    description: "Shows a small swatch before each color in the **Source view**. Click it to pick a new color.",
    options: [opt("js", "Also in JavaScript strings")],
  });

  page({
    id: "source-indent",
    group: "Editing",
    subgroup: "Coding",
    name: "Indentation",
    description: "How the Tab, Backspace and Enter keys and paste handle indentation.",
    options: [
      opt("tab", "Tab key inserts 2 spaces (Shift+Tab outdents)"),
      opt("backspace", "Backspace key removes a whole indent level"),
      opt("enter", "Enter key indents inside tags and Liquid blocks"),
      opt("paste", "Re-indent pasted code"),
      opt("splitOnType", "Split block tags onto 3 lines as you type", false),
    ],
  });

  page({
    id: "source-autoclose",
    group: "Editing",
    subgroup: "Coding",
    name: "Auto-close pairs",
    description: "Typing an opening character adds the closing one.",
    options: [opt("brackets", "Brackets: ( [ {"), opt("quotes", "Quotes: \" '")],
  });

  page({
    id: "source-autocomplete",
    group: "Editing",
    subgroup: "Coding",
    name: "Autocomplete",
    description: "Suggestions as you type in the **Source view**. Tab or Enter accepts, Esc closes.",
    options: [
      opt("tags", "HTML tags"),
      opt("snippets", "HTML attribute snippets"),
      opt("entities", "HTML entities"),

      opt("cssProperties", "CSS properties and values"),
      opt("cssSnippets", "CSS snippets"),
      opt("jsSnippets", "JavaScript snippets"),
      opt("jsSuggestions", "JavaScript suggestions"),
      opt("liquidKeywords", "Liquid keywords and filters"),
      opt("liquidEndTags", "Liquid end tags"),
      opt("liquidVariables", "Liquid variables"),
    ],
  });

  page({
    id: "source-triple-click",
    group: "Editing",
    subgroup: "Coding",
    name: "Triple-click to select contents",
    description: "Triple-clicking text in the **Source view** selects an element's contents, or an attribute's value.",
  });

  page({
    id: "source-lint",
    group: "Editing",
    subgroup: "Checks & docs",
    name: "Lint HTML, CSS and JavaScript",
    description: "Underlines HTML, CSS and JavaScript errors in the **Source view**. Hover over an underline for details.",
    options: [opt("html", "HTML"), opt("css", "CSS in <style> tags"), opt("js", "JavaScript in <script> tags")],
  });

  page({
    id: "source-liquid-check",
    group: "Editing",
    subgroup: "Checks & docs",
    name: "Check Liquid tags",
    description:
      "Underlines Liquid errors in the **Source view**. Hover over an underline for details.",
  });

  page({
    id: "source-docs",
    group: "Editing",
    subgroup: "Checks & docs",
    name: "Hover docs",
    description: "Hover HTML, CSS or JavaScript in the **Source view** to see its MDN docs.",
    options: [
      opt("html", "HTML tags and attributes"),
      opt("css", "CSS in <style> tags"),
      opt("js", "JavaScript in <script> tags"),
      choice(
        "view",
        "Detail",
        [
          ["compact", "Compact: first sentence of description"],
          ["standard", "Standard: first sentence plus syntax"],
          ["verbose", "Verbose: full text"],
        ],
        "standard",
      ),
      opt("description", "Description"),
      opt("support", "Browser support"),
      opt("syntax", "Syntax (CSS value grammar, JavaScript signatures)"),
      opt("selector", "CSS selector specificity"),
      opt("links", "Links to MDN and other references"),
    ],
  });
})();
