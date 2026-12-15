# HubSpot Skin

Chrome MV3 extension that themes app.hubspot.com. It ships a set of templates and a template
manager (options.html) where the user applies, tweaks, saves, exports and imports them.

When the user says **"add a template that looks like X"**, follow the recipe below. You should not
need to touch core.js, engine.js, bridge.js, options.js or the shared theme.css to add a template.

## How it fits together

```
themes/index.json            list of template ids + the default. One line per template.
themes/<id>/theme.json       the template: name, description, tags, and every schema field
themes/<id>/theme.css        optional template-only styling, scoped under html[data-ie-theme="<id>"]
fonts/                       bundled woff2 files, fonts.css (@font-face), licence files

core.js        schema (FIELDS), fonts (FONTS), template loader, saved state + migration,
               themeVars() / themeAttrs() (theme -> --ie-* variables and data-ie-* attributes)
engine.js      runs in HubSpot's own JS world. Recolors HubSpot's same-origin stylesheets into
               the palette, sets the attributes and variables on <html>, injects the template CSS
bridge.js      isolated world. Reads chrome.storage.local, fetches the template's theme.css, hands
               a config to engine.js via localStorage + <html data-ie-request>. Tags the inbox panes
guard.js       isolated world, after bridge.js. Readability guard: measures text against what is
               really behind it and labels what fails (data-ie-fg, data-ie-bg). See constraints
theme.css      shared layout/effects for every template (cards, corners, glow, textures, editor fix)
background.js  migrates saved state on install/update; paints the toolbar icon in the active
               template's colours
options.*      template manager (gallery + editor). Controls are generated from FIELDS
preview.*      mock inbox used by the manager. Loads the real theme.css + the template's theme.css
popup.*        quick switcher
icons/         extension icons (icon.svg is the source of the PNGs)
docs/          README screenshots (mock inbox only, never a real HubSpot account)
dev-check.js, dev-hubspot-mock.html   development only, see "Test it"
```

Flow of a change: manager/popup writes state to `chrome.storage.local` → bridge.js (in each
HubSpot frame) builds the config with `toEngineConfig()` and writes it to localStorage → engine.js
applies it. No reload. A template's look is therefore fully described by its `theme.json` values
plus its optional `theme.css`.

### What a theme can set (the schema)

Defined once in `FIELDS` in core.js. Every field has a default, so old saved themes keep working.

| Field | Type | Notes |
|---|---|---|
| `dark` | bool | true flips HubSpot's white UI dark |
| `canvas`, `panel`, `text` | hex | background behind cards, card surface, main text |
| `accent`, `accent2` | hex | accent replaces HubSpot orange; accent2 is focus rings, edge glow, grid tint |
| `danger`, `success` | hex | HubSpot's reds and greens are mapped to these |
| `shell`, `shellText` | hex | top bar + left nav. **Shell must stay dark** (see constraints) |
| `fixContrast` | bool | readability guard (guard.js). Keep it `true` unless the description says otherwise |
| `font` | key of `FONTS` | `inter`, `quattro`, `saira`, `system`, `mono`, `lexend` |
| `cards` | bool | inbox panes as separate cards |
| `corners` | `round` \| `notched` | notched cuts top-left and bottom-right at 45° |
| `radius` | 0–36 | corner radius, or notch size |
| `gap` | 0–18 | space between cards. Shadows and edge glow are painted inside it |
| `borderWidth` | 0–4, step 0.5 | outline around each card |
| `elevation` | 0–5 | shadow depth: cards (in the gap), menus, dialogs, tooltips |
| `glow` | 0–100 | text glow in the accent colour |
| `edgeGlow` | 0–100 | neon ring around cards (accent → accent2). Replaces the card shadow |
| `scanlines` | 0–40 | CRT lines over the page |
| `texture` | `none` \| `grid` \| `noise` \| `paper` | CSS-gradient overlay |
| `motion` | bool | lets the template's animations run (still off under reduced motion) |

On the page these become `--ie-*` variables (`--ie-canvas`, `--ie-panel`, `--ie-text`,
`--ie-accent`, `--ie-accent-2`, `--ie-danger`, `--ie-success`, `--ie-shell`, `--ie-shell-text`,
`--ie-line`, `--ie-soft`, `--ie-muted`, `--ie-accent-soft`, `--ie-shadow`, `--ie-overlay-shadow`,
`--ie-radius`, `--ie-gap`, `--ie-bw`, `--ie-font`, …) and attributes on `<html>`:
`data-ie-theme="<template id>"`, `data-ie-scheme`, `data-ie-cards`, `data-ie-corners`,
`data-ie-outline`, `data-ie-elev`, `data-ie-glow`, `data-ie-edge`, `data-ie-scan`,
`data-ie-texture`, `data-ie-motion`, `data-ie-guard`, and `data-ie-frame` in embedded frames.
A user's own template keeps `base: "<template id>"`, so `data-ie-theme` and the template's
theme.css still apply to it.

## Recipe: add a template from a plain-English description

1. **Pick an id.** Lowercase with dashes (`vaporwave`). It is the folder name and the value of
   `data-ie-theme`.

2. **Pick the colours, with contrast checked.** Decide light or dark first. Choose `canvas`
   (behind cards), `panel` (cards, a step lighter than canvas on dark themes), `text`, `accent`,
   `accent2`, `danger`, `success`, `shell`, `shellText`. Rules:
   - `text`, `accent`, `accent2`, `danger`, `success` each need **4.5:1 or better on `panel`**;
     `shellText` on `shell` too. `node dev-check.js` prints every ratio and fails below 4.5.
   - `shell` must be dark (white must reach 4.5:1 on it), even in light templates.
   - `danger` stays reddish and `success` greenish: they recolor HubSpot's real error/success UI.

3. **Pick or bundle a font.** Prefer one already in `FONTS` (core.js). To bundle a new one:
   - It must be SIL OFL (or similarly free). Download the woff2 (latin subset is enough) into
     `fonts/` and put its licence text next to it as `fonts/<NAME>-LICENSE.txt`.
   - Add an `@font-face` per file to `fonts/fonts.css` (copy an existing block, family `"IE <Name>"`,
     keep the `chrome-extension://__MSG_@@extension_id__/fonts/...` URL form).
   - Add an entry to `FONTS` in core.js: `label`, `family` (the same `IE <Name>`), `stack` with
     fallbacks, and `files` (`file` + `weight` range, matching fonts.css).
   - Nothing may load from the web at runtime. No `@import`, no remote `url()`.

4. **Decide the effects** from the schema before writing any CSS: corners + radius, gap,
   borderWidth, elevation, glow, edgeGlow, scanlines, texture, motion. Most looks need no CSS at
   all. Text glow and scanlines reduce legibility: keep them low unless the description asks.

5. **Write `themes/<id>/theme.json`.** Copy an existing one (themes/cyberpunk/theme.json has every
   key). Set `name`, `description` (one sentence, shown on the card), `tags` (first tag is implied
   by `dark`; add one or two like `"neon"`, `"calm"`), and **every** field in the table above.
   Add `"css": true` only if you write a theme.css.

6. **Write `themes/<id>/theme.css` only for what the schema can't express** (corner cuts on
   buttons, a canvas gradient, bevels, a template animation). Rules:
   - Every selector starts with `html[data-ie-theme="<id>"]`.
   - Use the `--ie-*` variables, never hard-coded theme colours, so the user's tweaks carry through.
   - Target only stable hooks (see constraints). To change the card surface set `--ie-panel-fill`
     (a background image) on `[data-ie-pane]`; don't restate the pane's `background`.
   - Animations go inside `@media (prefers-reduced-motion: no-preference)` **and** behind
     `[data-ie-motion]`, and never on text the user reads (no glitching/flickering labels).
   - CSS only: no images, logos, characters or anything copyrighted. Textures are gradients.

7. **Add the id to `themes/index.json`** (`templates` array; order is gallery order).

8. **Test it** (next section), then bump `version` in manifest.json and add a line to README.md.

## Test it

- `node dev-check.js`: schema, scoping, fonts, contrast, migration and export round-trip. Must
  print "All templates OK".
- Serve the folder (`python3 -m http.server 8765`, or the `manager-preview` launch config) and open:
  - `http://localhost:8765/options.html`: the real manager. Outside the extension it stores state
    in localStorage instead of chrome.storage, everything else is identical. Check the new card in
    the gallery, open **Customise**, look at both preview scenes (Inbox, Menus and dialogs), click
    the mock's Comment tab, and move a few sliders.
  - `http://localhost:8765/dev-hubspot-mock.html`: a HubSpot-like page (white, orange, hashed class
    names, inline greys, a toast frame) running the real engine.js + bridge.js + theme.css. Keep it
    open next to options.html: applying or editing a template there updates it live. Use this for
    any change to engine.js, bridge.js or the shared theme.css.
  - The dev server caches aggressively. After editing a file, hard-reload.
- On real HubSpot (the user does this, or you look only): reload the extension at
  chrome://extensions, reload the HubSpot tab, then check top bar, nav, the four panes,
  notification toasts, the reply editor in Live Chat and Comment, a dropdown, a modal, a tooltip.
  **Never send messages or change data in HubSpot while testing.** Do not inject scripts into the
  user's live HubSpot tab.

## Constraints (learned the hard way, do not break)

- **HubSpot's class names are hashed** and change between deploys. Never target them. Use
  `data-test-id` (`hs-global-toolbar`, `hs-vertical-nav`, `inbox-container`, `rte-content`), the
  `data-ie-pane="views|list|conv|side"` labels from bridge.js, `data-button-use`
  (`primary`, `secondary`, `tertiary`, `tertiary-light`, `link`, `transparent`), ARIA roles
  (`dialog`, `menu`, `listbox`, `tooltip`), ids, or recolor through engine.js.
- **Do not recolor cross-origin stylesheets** from static.hsappstatic.net. It wrecked the top
  navigation. engine.js skips them on purpose. This is also why `shell` must be dark: the top bar's
  light icon colours live in one of those sheets and cannot be changed.
- **Embedded frames (notification toasts)** keep a transparent background (`data-ie-frame`) and
  the same `color-scheme` as the page. Full-page overlays (scanlines, textures) run in the top
  frame only.
- **The reply editor's default grey is an inline style.** The `.ProseMirror` override in the shared
  theme.css must keep working in every template. Never restyle `.ProseMirror` in a template.
- **Don't change `position`, `transform` or `filter` on `[data-ie-pane]`.** The panes hold HubSpot's
  absolutely positioned parts. That is why card shadows/glow are background layers in the pane's
  border area and the outline is an `outline`, not pseudo-elements. Notched corners use `clip-path`
  on the pane, which also clips anything that would stick out of it.
- **Colours that never pass through a stylesheet are guard.js's job.** Emails carry inline colours
  (black text, white boxes, `<font color>`), and some HubSpot surfaces stay white on dark themes.
  Do not chase these with selectors. guard.js compares each text colour with its real backdrop and
  labels failures: `data-ie-fg` (text; `--ie-fg` holds the replacement) and `data-ie-bg` (a light
  surface on a dark theme; `"clear"` for inline highlights). It skips the top bar, the nav, images,
  SVG and anything `contenteditable`, and it switches transitions off (`data-ie-probe`) while it
  measures: a colour read mid-transition gives a wrong verdict. A template must not style
  `[data-ie-fg]`, `[data-ie-bg]` or `[data-ie-probe]`. Test changes with the email cases in
  dev-hubspot-mock.html, in a dark and a light template.
- **No `scrollbar-width: thin`.**
- **No web requests at runtime**, no copyrighted assets.
- When a CSS decision is not obvious, use the modern-web-guidance skill if it is installed.

## Changing the system itself

- **New schema field:** add it to `FIELDS` (core.js) with a `def`. The manager control appears on
  its own. Emit it from `themeVars()` and/or `themeAttrs()`, style it in the shared theme.css, add
  the mock markup to preview.html if it needs something to show on, add it to every
  themes/*/theme.json (dev-check.js lists the ones missing), and to the table above.
- **State shape changes:** bump `STATE_VERSION` and extend `migrateState()` (core.js). It must stay
  idempotent and must keep accepting v0.3 state (`{ enabled, active, saved }`) and v0.3 exports.
- **engine.js only reruns the expensive recolor** when a colour, dark mode or the font changes;
  everything else is variables and attributes. Keep it that way so sliders stay smooth.
