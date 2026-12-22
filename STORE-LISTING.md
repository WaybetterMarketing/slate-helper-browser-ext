# Chrome Web Store listing

Text to paste into the Developer Dashboard for Waybetter Slate Helper, by tab. Keep it in step with `manifest.json`, `README.md` and `docs/privacy.md` when features or permissions change.

## Store listing

**Name** (from the manifest): Waybetter Slate Helper

**Summary** (from the manifest's `description`, 132 characters at most):

> UI and UX improvements for Technolutions Slate, on any client's Slate instance. Not affiliated with Technolutions.

**Category:** Productivity → Workflow & Planning

**Language:** English

**Description:**

> Waybetter Slate Helper improves the admin screens of Technolutions Slate for Waybetter Marketing staff. It works on any client's Slate instance, whatever its domain, and switches itself on only when a page is part of Slate.
>
> Dialogs
> • Better dialog sizing: keep dialogs inside the window, resize them by dragging, set the height of editor dialogs
> • Keep a block's editor open after Save, with a separate Save & Close
> • Shortcuts in the editor's Link dialog
> • Impersonate a record as soon as you pick it, and a list of the records you impersonated recently
> • Pick query parts with a double-click
> • Delete a registered form response in one step
> • Copy a subquery's name, type and aggregate between dialogs
>
> Source view
> • A find and replace panel like VS Code's
> • A Format button, with optional Prettier formatting
> • Email, Phone and Wrap buttons
> • Highlighting for the current element and recolored Liquid
> • Indentation, auto-closing brackets and quotes, and autocomplete for HTML, CSS, JavaScript and Liquid
> • Error underlines for HTML, CSS, JavaScript and Liquid
> • MDN documentation on hover
> • A color picker for colors in the code
>
> Utilities
> • A corner badge with the client's hostname and Slate area
> • The client's favicon in the Slate header
> • The portal's Impersonate button on all of its pages
> • A + button between blocks in the portal editor
> • Click a record number to copy it
>
> Every feature can be turned on or off from the toolbar popup. Settings can be exported and imported from the Settings page.
>
> Your data stays in your browser: the extension sends nothing to Waybetter Marketing or anyone else, and has no analytics or tracking.
>
> Waybetter Slate Helper is made by Waybetter Marketing. It is not affiliated with, endorsed by or sponsored by Technolutions. Slate is a trademark of Technolutions.

**Icon:** `icons/icon-128.png`

**Screenshots:** at least one, 1280×800 or 640×400. Suggested: a Slate admin page with the popup open; the **Source view** with find and replace, autocomplete and a hover doc; the **Impersonate** dialog with recent impersonations.

## Privacy

**Single purpose:**

> Improves the user interface of Technolutions Slate, a CRM used by colleges and universities, on whichever domain a client's Slate instance runs.

**Permission justifications:**

| Permission | Justification |
|---|---|
| `storage` | Saves the user's settings (which features and options are on, per-site on/off choices) and the list of recently impersonated records (ID and name only, deleted after 30 days without use). |
| `scripting` | Injects large libraries packaged with the extension (code checking, formatting and documentation tools for the Source view editor) into a Slate page only when an editor needs them, instead of loading them on every page. |
| `alarms` | Runs a daily cleanup that deletes stored recent impersonations for Slate sites not used in 30 days, for browsers that stay open for days. |
| Host permissions (`http://*/*`, `https://*/*`) | Slate is hosted on each client's own domain (for example apply.example.edu), and there is no fixed list of them. The extension has to run on any site to recognize Slate pages; on pages that aren't Slate it does nothing else. It also downloads the Slate site's favicon, which is usually on another domain, to compare it with Slate's default icon. |

**Remote code:** No, I am not using remote code. All JavaScript is packaged with the extension. The libraries in `src/vendor/` (VS Code's CSS and HTML language services, HTMLHint, JSHint, TypeScript, Prettier) are bundled with esbuild and not minified by hand or obfuscated.

**Data usage**, what to tick:

- **Personally identifiable information:** the names and IDs of records the user impersonated in Slate, kept in the browser for the *Recent impersonations* list.
- **Website content:** the extension reads and changes the Slate pages it runs on to add its features.

None of it leaves the user's browser. Tick all three certifications: the data isn't sold to third parties, isn't used or transferred for purposes unrelated to the single purpose, and isn't used to determine creditworthiness or for lending.

**Privacy policy URL:** https://waybettermarketing.github.io/slate-helper-browser-ext/privacy.html

**Homepage URL** (Store listing tab, optional): https://waybettermarketing.github.io/slate-helper-browser-ext/

Both are the GitHub Pages site in `docs/`, where Pages turns `index.md` and `privacy.md` into those pages. They work once Pages is turned on for the repository (**Settings → Pages**, deploy from a branch, `/docs` folder) and the branch it deploys from has `docs/`.

## Distribution

**Visibility:** Private, everyone in the Google Workspace domain.

**Test instructions** (for reviewers, who don't have a Slate account): the extension recognizes public Slate pages too, such as a college's online application or event registration pages built on Slate. On those it adds the corner badge with the site's hostname, and the toolbar icon gets a green dot. The admin features need a Slate staff login, which can't be shared.
