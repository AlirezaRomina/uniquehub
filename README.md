# HubSpot Skin

A Chrome extension that re-themes the HubSpot app, with a template manager to apply, tweak, save
and share themes. Changes show up in your open HubSpot tabs straight away, no reload.

![Template gallery](docs/gallery.png)

> **Unofficial.** This project is not affiliated with, endorsed by or supported by HubSpot, Inc.
> "HubSpot" is a trademark of HubSpot, Inc. The extension only changes how the app looks in your
> own browser. It reads no HubSpot data and sends nothing anywhere.

## What it does

- **Eight templates** out of the box: Sage, Matrix, Cyberpunk, 3D Modern Minimalist, Midnight,
  Terminal, Paper and Ocean.
- **Gallery** with a live mini preview of every template. One click applies it.
- **Editor** with a live mock of the inbox next to the controls: colours, font, corner style and
  size, spacing, outline, shadow depth, text glow, neon edge glow, scanlines, textures.
  Every control has its own reset, and a contrast readout warns when text gets hard to read.
- **Your own templates:** save a tweaked version, duplicate, rename, favourite, delete, or revert
  a built-in template to its original.
- **Import and export** as JSON, one template or all of yours in a single file.
- **Self-contained:** fonts are bundled, textures are CSS gradients, nothing loads from the web.
  The only permission it asks for is `storage`.

| Cyberpunk | 3D Modern Minimalist | Matrix |
|---|---|---|
| ![Cyberpunk in the editor](docs/editor-cyberpunk.png) | ![3D Modern Minimalist in the editor](docs/editor-minimal-3d.png) | ![Matrix in the editor](docs/editor-matrix.png) |

The screenshots show the template manager and its built-in mock inbox, not a real HubSpot account.

## Install

The extension is not on the Chrome Web Store. You load it from a folder:

1. Download this repository: **Code → Download ZIP** and unzip it, or `git clone` it.
   Keep the folder somewhere permanent, because Chrome loads the extension from there.
2. Open `chrome://extensions` and switch on **Developer mode** (top right).
3. Click **Load unpacked** and pick the folder that contains `manifest.json`.
4. Reload any open HubSpot tab.

To update, replace the folder's contents (or `git pull`), click the reload arrow on the HubSpot
Skin card at `chrome://extensions`, and reload HubSpot. Your saved templates are kept.

It needs a Chromium browser with Manifest V3 support. It was developed in Chrome.

## Use it

- **Toolbar icon** (pin it from the puzzle-piece menu): quick template switcher, an on/off switch,
  and **Open template manager**.
- **Gallery:** click a preview to apply it. Search, or filter by Dark, Light, Favourites or Mine.
  The ⋯ menu on each card has Duplicate, Rename, Export, Revert and Delete.
- **Customise** opens the editor. Changes save automatically. Switch the preview to
  **Menus and dialogs** to see a dropdown, a modal, a tooltip and a toast in the theme.
- **Save as my template** keeps your version as a new template. Tweaks to a built-in template are
  remembered too, and **Revert to original** undoes them.
- **Import** takes a JSON file exported from here (single template or bundle).

## Templates

| Template | Look |
|---|---|
| Sage | Off-white with soft greens. The default. |
| Matrix | Black-green terminal with glow and scanlines, set in iA Writer Quattro. |
| Cyberpunk | Deep night base, neon magenta and cyan, notched cards with an edge glow and a faint grid. |
| 3D Modern Minimalist | Light neutral surfaces with layered shadows, soft bevels and buttons that press down. |
| Midnight | Deep blue-black with a periwinkle accent. |
| Terminal | Dark green-black with a clean sans and a mint accent. |
| Paper | Warm cream paper with a burnt-orange accent. |
| Ocean | Cool blue-grey with white panels and a bright blue accent. |

## Add your own template

A template is one folder: `themes/<id>/theme.json` (name, description, tags and the theme values),
an optional `themes/<id>/theme.css` for anything the values can't express, and one line in
`themes/index.json`.

1. Copy `themes/cyberpunk/theme.json` (it has every key) into a new folder and change the values.
2. Add the folder name to `themes/index.json`.
3. Run `node dev-check.js`. It checks the schema, CSS scoping, fonts and that every text colour
   reaches a 4.5:1 contrast ratio.
4. Reload the extension.

[CLAUDE.md](CLAUDE.md) has the full recipe, the schema table and the rules a template must follow.
It is written so that an AI coding assistant such as Claude Code can add a template from a
one-line description ("add a template that looks like vaporwave").

## How it works

HubSpot's class names are hashed and change with every deploy, so the extension never targets
them. Instead:

- `engine.js` runs in the page's own JavaScript world. It rewrites the colours in HubSpot's
  same-origin stylesheets into the theme's palette (white to the panel colour, orange to the
  accent, reds and greens to the theme's danger and success colours), including rules HubSpot
  adds later.
- `bridge.js` reads your settings from `chrome.storage.local`, hands them to the engine, and
  labels the four inbox panes so the shared `theme.css` can lay them out as cards.
- `core.js` holds the theme schema. The editor's controls are generated from it, and it converts
  each theme into CSS variables and attributes on `<html>`.
- `guard.js` handles colours no stylesheet controls, mostly emails with their own inline colours.
  It compares every piece of text with the colour really behind it and fixes what falls below a
  readable contrast: greys become the theme's text colour, coloured text keeps its hue and gets
  lighter or darker, and white boxes turn into a dark surface on dark themes.
- Most changes are only variables and attributes, so sliders stay smooth. The expensive recolour
  reruns only when a colour, dark mode or the font changes.

```
themes/           the templates (index.json lists them)
core.js           theme schema, fonts, template loader, saved state and its migration
engine.js         recolours HubSpot's stylesheets into the active theme
bridge.js         passes settings to the page and labels the inbox panes
guard.js          keeps text readable where emails or HubSpot bring their own colours
theme.css         shared layout, cards, corners, depth, effects
background.js     converts saved themes on update, paints the toolbar icon in the theme's colours
options.*         template manager        preview.*   its mock inbox
popup.*           toolbar switcher        icons/      extension icons
fonts/            bundled fonts and their licences
dev-check.js, dev-hubspot-mock.html      development helpers, not used by the extension
```

## Development

No build step and no dependencies. Validate every template:

```bash
node dev-check.js
```

Serve the folder to work on the manager outside the extension:

```bash
python3 -m http.server 8765
```

With the server running, `http://localhost:8765/options.html` is the real manager (it stores state
in localStorage outside the extension), and `http://localhost:8765/dev-hubspot-mock.html` is a
HubSpot-like test page running the real engine. Edits in one show up live in the other.

## Limitations

- Built for the **Conversations inbox**. Other parts of HubSpot are recoloured by the engine but
  have had less attention.
- Developed mostly against the local mock. HubSpot ships changes often, and one of them can break
  a detail. Please open an issue with a screenshot (hide any customer data first).
- The top bar and left navigation must stay dark in every template: their icon colours come from a
  stylesheet the extension deliberately leaves alone.
- Dark templates darken white areas inside emails so the text stays readable. A dark logo drawn
  for a white background can then be hard to see. Switch **Readable text guard** off in the editor
  to see emails in their original colours.
- With notched corners, anything that would stick out of a card is clipped. Switch **Corner
  style** to Round if a menu gets cut off.

## Changelog

### 0.5
- Readable text guard: email text and other text with its own colours now stays readable in every
  template, whatever is behind it. White areas that ignored dark templates (selected rows, side
  panels, boxes inside emails) follow the theme. On by default, with a switch in the editor.
- The toolbar icon takes the colours of the active template, and turns grey when the theme is off.

### 0.4
- Template manager: gallery with live previews, editor with a live mock, favourites, search,
  save, duplicate, rename, delete, revert, import and export (single and bundle).
- New templates: Cyberpunk and 3D Modern Minimalist.
- Themes can now set a secondary accent, danger and success colours, corner style (round or
  notched), card outline, elevation, card edge glow, texture (grid, noise, paper) and animated
  accents. Text glow and scanlines are adjustable strengths instead of on/off.
- HubSpot's reds and greens follow the theme's danger and success colours.
- Templates live in `themes/<id>/`, so adding one is a folder plus one line.
- Themes saved in 0.3 are converted automatically and appear under "Mine".
- Saira Semi Condensed bundled. Extension icons added.

### 0.3
- Notification pop-ups follow the theme.
- Text typed in the reply editor uses the theme's text colour. Colours you pick in the toolbar
  are kept.

## Licence

Code: [MIT](LICENSE).

Fonts in `fonts/` keep their own licences, all SIL Open Font License 1.1: Inter, iA Writer Quattro
and Saira Semi Condensed. The licence files sit next to the fonts.
