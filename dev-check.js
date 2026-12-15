#!/usr/bin/env node
/* DEVELOPMENT ONLY (not loaded by the extension).  Run:  node dev-check.js
 * Checks every template in themes/: listed in the index, valid fields,
 * scoped theme.css, bundled font, and text contrast of 4.5:1 or better. */
const fs = require('fs');
const path = require('path');
process.chdir(__dirname);
globalThis.fetch = async (p) => ({ ok: fs.existsSync(p), json: async () => JSON.parse(fs.readFileSync(p, 'utf8')), text: async () => fs.readFileSync(p, 'utf8') });
require('./core.js');
const S = globalThis.IE_SKIN;

(async () => {
  let problems = 0;
  const bad = (id, msg) => { problems++; console.log(`  ✗ ${id}: ${msg}`); };
  const index = JSON.parse(fs.readFileSync('themes/index.json', 'utf8'));
  const T = await S.loadTemplates();
  for (const dir of fs.readdirSync('themes')) {
    if (fs.statSync(path.join('themes', dir)).isDirectory() && !index.templates.includes(dir)) bad(dir, 'folder exists but is not listed in themes/index.json');
  }
  for (const id of index.templates) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) bad(id, 'id must be lowercase letters, digits and dashes');
    const t = T.byId[id];
    if (!t) { bad(id, 'theme.json missing or not valid JSON'); continue; }
    const raw = JSON.parse(fs.readFileSync(`themes/${id}/theme.json`, 'utf8'));
    for (const f of S.FIELDS) {
      if (raw[f.key] === undefined) bad(id, `"${f.key}" is not set (it would fall back to the default ${JSON.stringify(S.fieldDefault(f, t))})`);
      else if (raw[f.key] !== t[f.key]) bad(id, `"${f.key}": ${JSON.stringify(raw[f.key])} is not valid, it became ${JSON.stringify(t[f.key])}`);
    }
    for (const k of Object.keys(raw)) if (!S.FIELD[k] && !['name', 'description', 'tags', 'css'].includes(k)) bad(id, `unknown key "${k}"`);
    if (!raw.name || !raw.description || !Array.isArray(raw.tags)) bad(id, 'needs name, description and tags');
    const cssPath = `themes/${id}/theme.css`;
    if (!!raw.css !== fs.existsSync(cssPath)) bad(id, raw.css ? '"css": true but theme.css is missing' : 'theme.css exists but theme.json lacks "css": true');
    if (raw.css && fs.existsSync(cssPath)) {
      const css = fs.readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      const scope = `html[data-ie-theme="${id}"]`;
      for (const m of css.matchAll(/(^|})\s*([^{}@]+)\{/g)) {
        const sel = m[2].trim();
        if (/^(from|to|[\d.,%\s]+)$/.test(sel)) continue; // keyframe steps
        for (const part of sel.split(/,(?![^(]*\))/)) if (!part.trim().startsWith(scope)) bad(id, `theme.css selector is not scoped under ${scope}: ${part.trim().slice(0, 60)}`);
      }
      if (/scrollbar-width\s*:\s*thin/.test(css)) bad(id, 'no scrollbar-width: thin');
      if (/url\(\s*["']?https?:/.test(css) || /@import/.test(css)) bad(id, 'theme.css must not load anything from the web');
      if (/animation|transition/.test(css) && !/prefers-reduced-motion/.test(css)) bad(id, 'animations must sit inside @media (prefers-reduced-motion: no-preference)');
      if (/\.ProseMirror/.test(css)) bad(id, 'do not restyle .ProseMirror in a template (the shared reply-editor override must keep working)');
    }
    const font = S.FONTS[t.font];
    for (const file of (font && font.files) || []) if (!fs.existsSync('fonts/' + file.file)) bad(id, `font file fonts/${file.file} is missing`);
    const pairs = [['text', t.text, t.panel], ['text on canvas', t.text, t.canvas], ['accent', t.accent, t.panel], ['accent2', t.accent2, t.panel], ['danger', t.danger, t.panel], ['success', t.success, t.panel], ['shellText on shell', t.shellText, t.shell]];
    const ratios = pairs.map(([n, a, b]) => [n, S.contrast(a, b)]);
    for (const [n, r] of ratios) if (r < 4.5) bad(id, `contrast ${n} is ${r.toFixed(2)}:1 (needs 4.5:1)`);
    if (S.contrast('#ffffff', t.shell) < 4.5) bad(id, 'shell must stay dark: HubSpot draws light icons on the top bar');
    console.log(`${problems ? ' ' : '✓'} ${id.padEnd(12)} ${ratios.map(([n, r]) => `${n} ${r.toFixed(1)}`).join(' · ')}`);
  }
  // saved-state checks: fresh install, v0.3 migration, idempotence, export round trip
  const v1 = { name: 'Old', dark: true, canvas: '#000804', panel: '#03110a', text: '#8dffaa', accent: '#ff8800', shell: '#000804', shellText: '#7dff9c', font: 'quattro', radius: 6, gap: 5, cards: true, glow: true, scanlines: false };
  const s = S.migrateState({ enabled: true, active: Object.assign({ id: 'saved:Old' }, v1), saved: [v1] }, T);
  if (s.user.length !== 1 || s.activeId !== s.user[0].id || s.user[0].glow !== 45) bad('migration', 'v0.3 state did not migrate as expected');
  if (JSON.stringify(S.migrateState(JSON.parse(JSON.stringify(s)), T)) !== JSON.stringify(s)) bad('migration', 'migrating twice changes the state');
  for (const id of T.order) if (!S.sameFields(S.normalizeTheme(S.parseImport(JSON.parse(JSON.stringify(S.exportTheme(T.byId[id]))))[0]), T.byId[id])) bad(id, 'export then import changes the theme');
  console.log(problems ? `\n${problems} problem(s)` : '\nAll templates OK');
  process.exit(problems ? 1 : 0);
})();
