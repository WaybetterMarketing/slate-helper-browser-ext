# Slate Helper

A browser extension that improves Technolutions Slate's admin UI. It works on any client's Slate instance, in Chrome, Brave and Edge.

## Install

If your work Chrome profile already shows the Slate Helper icon, your admin installed it for you and you're done. Otherwise:

1. In Chrome, sign in with your work Google account.
2. Open the [Slate Helper listing](LISTING_URL) in the Chrome Web Store. Only accounts in our Google Workspace can see it.
3. Click **Add to Chrome**.

### Coming from the unpacked version

The store version is a separate extension, so it starts with the default settings.

1. Before you remove the old copy, open its popup, click **Settings**, and under **Export settings** click **Download file**.
2. Install the store version, then import the file (see Move your settings).
3. On `chrome://extensions`, remove the old copy. Its card says **Unpacked extension**. Until you do, Slate pages show a note reminding you.
4. If you used **Update now** in the old copy, remove its updater. Open PowerShell and run:

   ```powershell
   irm https://raw.githubusercontent.com/WaybetterMarketing/slate-helper-browser-ext/main/updater/uninstall.ps1 | iex
   ```

   It's safe to run even if the updater was never installed. You can then delete the old copy's folder (`%USERPROFILE%\Slate Helper` if you used the PowerShell install).

## Update

Chrome updates Slate Helper by itself. After an update, Slate pages show a short note with a link to what's new.

## Use

- Click the toolbar icon to switch features and their options on or off. Reload the Slate page to apply changes.
- A green dot on the icon means Slate Helper is active on the current page.
- If it misreads a site, set **This site** in the popup to **On** or **Off**. **Auto** goes back to detecting.

Every feature starts on. Your settings sync with your browser profile.

### Move your settings

To take your settings to another browser profile or a new install of Slate Helper:

1. In the popup, click **Settings** at the bottom.
2. Under **Export settings**, click **Download file**. This saves `slate-helper-settings.json`.
3. In the other copy, open **Settings** the same way. Under **Import settings**, click **Choose file…** and pick the file.
4. Check what it says the file holds, then click **Replace my settings**. Reload open Slate pages.

Recent impersonations aren't included.

## Features

### Dialogs

| Feature | What it does |
|---|---|
| Dialog size | Better sizing for Slate dialogs. Options: keep dialogs inside the window, resize them by dragging an edge or corner, and set the height of editor dialogs (10–90% of the window) |
| Keep editor open after Save | Pressing **Save** in a block's editor saves without closing it. Adds a **Save & Close** button for the old behavior |
| Link dialog shortcuts | Shortcuts in the editor's **Link** dialog: adds an **Open in new tab** button, and pressing the Tab key in the **URL** field opens the **Target** tab |
| Impersonate on pick | In an **Impersonate** dialog, picking a record impersonates it without pressing **Impersonate** |
| Recent impersonations | In an **Impersonate** dialog, lists the last 30 records you impersonated on this Slate instance. Each record's details come from Slate when the list is shown, and only its name and ID are saved. **Clear** empties the list, and an instance's list is deleted after 30 days without an impersonation |
| Double-click to pick query parts | Double-click an item in an **Insert Query Part** dialog to pick it and press **Continue** in one step |
| Delete registrations in one step | A **Delete** button in a registered form response's popup cancels and deletes it in one step |
| Copy subquery name, type and aggregate | Ctrl+C and Ctrl+V in a subquery's **Edit Part** dialog also copy its **Name** (if the other dialog's is empty), **Type** (with **Category** and **Base**), **Aggregate** and the fields under it, between tabs of the same Slate instance |

### Editing

In an editor's **Source view**. The tab is split into **Toolbar buttons**, **Coloring**, **Coding**, **Checks & docs** and **Extras**.

| Feature | What it does |
|---|---|
| Find & replace | A find and replace panel like VS Code's. Ctrl+F or **Find** opens it, Ctrl+H or **Replace** adds the replace row. Clicking **Source** puts the cursor in the editor, so Ctrl+F works right away. It stays open until you press Esc, highlighting every match in the text and in the scrollbar. Enter and Shift+Enter (or F3 and Shift+F3) go to the next and previous match. Buttons in the panel match case, match whole words, use a regex (`$1` in the replacement for its groups), find only in the selection, and preserve case when replacing. The selected text fills the find box, and the last search and buttons are remembered |
| Format button | A **Format** button (Shift+Alt+F) formats the current code in the **Source view**. Options, off by default: format with Prettier instead (better Liquid, CSS and JS formatting), also when the **Source view** opens or saves, with your own Prettier config. Prettier's formatting is discarded when the editor closes |
| Email and Phone link buttons | **Email** and **Phone** buttons for the **Source view** that add links to detected email addresses, phone numbers or Liquid in the selected text |
| Wrap button | A **Wrap** button that turns line wrapping on and off in the **Source view**. Option: *Wrap long lines* |
| Highlight current element | Shades the element/section the cursor is inside of in the **Source view**. Option: shade the current Liquid statement light blue |
| Re-color Liquid syntax | Colors different parts of Liquid in various shades of blue |
| Indentation | How the Tab, Backspace and Enter keys and paste handle indentation: the Tab key inserts 2 spaces (Shift+Tab outdents), the Backspace key removes a whole indent level, the Enter key indents inside tags and Liquid blocks, and pasted code is re-indented. Option, off by default: split block tags onto 3 lines as you type |
| Auto-close pairs | Typing an opening character (`( [ { " '`) adds the closing one |
| Autocomplete | Suggestions as you type in the **Source view**: HTML tags, attribute snippets and entities, CSS properties, values and snippets, JavaScript snippets and suggestions, and Liquid keywords, filters, end tags and variables. Tab or Enter accepts, Esc closes |
| Triple-click to select contents | Triple-clicking text in the **Source view** selects an element's contents, or an attribute's value |
| Lint HTML, CSS and JavaScript | Underlines HTML, CSS and JavaScript errors in the **Source view**. Hover over an underline for details |
| Check Liquid tags | Underlines Liquid errors in the **Source view**. Hover over an underline for details |
| Hover docs | Hover HTML, CSS or JavaScript in the **Source view** to see its MDN docs. Options: which languages, how much detail, and which parts to show (description, browser support, syntax, CSS selector specificity, links) |
| Color picker | Shows a small swatch before each color in the **Source view** (in `<style>`, `style` and color attributes like `bgcolor`, JavaScript strings and Liquid strings). Click it to pick a new color with a shade square and hue and opacity sliders, or type one. The color keeps the format it was written in (hex, `rgb()`, `hsl()`); click the color at the top to switch formats, or the right end to go back to the original. Option: *Also in JavaScript strings* |

### Utilities

| Feature | What it does |
|---|---|
| Instance badge | Adds a corner badge with the client hostname and Slate area. Click to hide |
| Client favicon in header | Shows the instance's favicon to the left of the Slate logo |
| Impersonate from portal pages | Adds the portal's **Impersonate** button to all its view, method and query pages |
| Insert between blocks | In the portal editor, hover between blocks for a **+** button that adds a block there |
| Click to copy record number | On a record, click the record number at the top right to copy it |

### Extension

| Feature | What it does |
|---|---|
| What's new note | After Slate Helper updates, shows a note once with a link to what changed |
| Second copy warning | If an old copy of Slate Helper is still running next to this one, shows a note with a button that opens the **Extensions** page so you can remove it |

## Development

See [DEVELOPMENT.md](DEVELOPMENT.md).
