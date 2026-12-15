/* Template manager. The gallery and the editor are both drawn from the state
 * in core.js. Every change is saved to chrome.storage.local straight away,
 * which bridge.js picks up in open HubSpot tabs, so the real page updates
 * live. The controls are generated from FIELDS (core.js): a new schema field
 * shows up here without touching this file. */
(async () => {
  const S = window.IE_SKIN;
  const { FIELDS, FIELD, GROUPS, FONTS } = S;
  const $ = (id) => document.getElementById(id);
  const el = (tag, props, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'innerHTML') n.innerHTML = v; // only ever our own static SVG strings
      else if (k in n && typeof v !== 'string') n[k] = v;
      else n.setAttribute(k, v);
    }
    for (const kid of kids) if (kid) n.append(kid);
    return n;
  };
  const svg = (path, box) => `<svg viewBox="0 0 ${box || 20} ${box || 20}" aria-hidden="true">${path}</svg>`;
  const STAR = svg('<path d="m10 2.6 2.3 4.7 5.2.7-3.8 3.6.9 5.2L10 14.3l-4.6 2.5.9-5.2L2.5 8l5.2-.7z"/>');
  const UNDO = svg('<path d="M4 8h8a4 4 0 0 1 0 8H8"/><path d="M7 5 4 8l3 3"/>');

  S.registerFonts(document);
  let { T, state } = await S.loadState();
  let filter = 'all', query = '', scene = 'inbox';

  /* ------------------------------ state ops --------------------------- */
  const ids = () => [...T.order, ...state.user.map((u) => u.id)];
  const theme = (id) => S.resolveTheme(state, T, id);
  const isBuiltin = (id) => !!T.byId[id];
  const userTheme = (id) => state.user.find((u) => u.id === id);
  const isFav = (id) => state.favourites.includes(id);

  let saveTimer = null, lastSaved = JSON.stringify(state);
  function commit(message, immediate) {
    state.active = theme(state.activeId) || theme(state.activeId = T.defaultId);
    render();
    clearTimeout(saveTimer);
    const write = () => {
      const json = JSON.stringify(state);
      if (json === lastSaved) return;
      lastSaved = json;
      S.store.set(state).then(() => flash(message || (state.enabled ? 'Saved · live on HubSpot' : 'Saved')));
    };
    if (immediate) write(); else saveTimer = setTimeout(write, 120);
  }
  // another page (the popup, another manager tab) changed the state
  S.store.onChange((incoming) => {
    if (!incoming || JSON.stringify(incoming) === lastSaved) return;
    state = S.migrateState(incoming, T);
    lastSaved = JSON.stringify(incoming);
    render();
  });

  let flashTimer = null;
  function flash(msg) {
    const s = $('status');
    s.textContent = msg; s.classList.add('show');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => s.classList.remove('show'), 1800);
  }

  function setFields(id, values) {
    if (isBuiltin(id)) {
      const ov = Object.assign({}, state.overrides[id]);
      for (const [k, v] of Object.entries(values)) { if (v === T.byId[id][k]) delete ov[k]; else ov[k] = v; }
      if (Object.keys(ov).length) state.overrides[id] = ov; else delete state.overrides[id];
    } else {
      const u = userTheme(id);
      if (!u) return;
      Object.assign(u, values); u.updated = Date.now();
    }
  }
  function applyTemplate(id) {
    if (!theme(id)) return;
    state.activeId = id; state.enabled = true;
    commit(`Applied “${theme(id).name}”`, true);
  }
  function revert(id) {
    const orig = S.originalOf(state, T, id);
    if (!orig) return;
    if (isBuiltin(id)) delete state.overrides[id]; else setFields(id, S.pickFields(orig));
    commit(`Reverted to the original ${orig.name}`, true);
  }
  function addUserTheme(source, name, base) {
    const u = S.makeUserTheme(source, { name: S.uniqueName(state, T, name), base: base && T.byId[base] ? base : undefined });
    state.user.push(u);
    return u;
  }
  function toggleFav(id) {
    state.favourites = isFav(id) ? state.favourites.filter((x) => x !== id) : state.favourites.concat(id);
    commit(isFav(id) ? 'Added to favourites' : 'Removed from favourites', true);
  }
  function download(name, data) {
    const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'theme';
  function exportOne(id) {
    const t = theme(id);
    download(slug(t.name) + '.hubspot-skin.json', S.exportTheme(t));
    flash(`Exported “${t.name}”`);
  }

  /* dark mode switch: mirror the main colours' lightness, keep their hue */
  function hexToHsl(hex) {
    const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    let h = 0, s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    return { h, s, l };
  }
  function hslToHex({ h, s, l }) {
    const f = (n) => {
      const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
      return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0');
    };
    return '#' + f(0) + f(8) + f(4);
  }
  const clampL = (hex, lo, hi, flip) => { const c = hexToHsl(hex); c.l = Math.min(hi, Math.max(lo, flip ? 1 - c.l : c.l)); if (flip) c.s = Math.min(c.s, 0.22); return hslToHex(c); };
  function darkFlip(t, wantDark) {
    return wantDark
      ? { dark: true, canvas: clampL(t.canvas, 0.03, 0.1, true), panel: clampL(t.panel, 0.07, 0.16, true), text: clampL(t.text, 0.86, 0.95, true),
          accent: clampL(t.accent, 0.6, 0.78), accent2: clampL(t.accent2, 0.6, 0.78), danger: clampL(t.danger, 0.62, 0.78), success: clampL(t.success, 0.6, 0.78) }
      : { dark: false, canvas: clampL(t.canvas, 0.88, 0.94, true), panel: clampL(t.panel, 0.96, 0.995, true), text: clampL(t.text, 0.08, 0.16, true),
          accent: clampL(t.accent, 0.3, 0.44), accent2: clampL(t.accent2, 0.3, 0.44), danger: clampL(t.danger, 0.3, 0.42), success: clampL(t.success, 0.26, 0.36) };
  }

  /* ------------------------------ dialogs ----------------------------- */
  // ask({ title, text, label, value, ok, danger }) resolves to the entered name, true (confirm), or null
  function ask(o) {
    return new Promise((resolve) => {
      const dlg = $('dlg'), input = $('dlgInput');
      $('dlgTitle').textContent = o.title; $('dlgText').textContent = o.text || '';
      const wantsName = o.value !== undefined;
      $('dlgField').hidden = !wantsName; input.required = wantsName; input.disabled = !wantsName;
      if (wantsName) { $('dlgLabel').textContent = o.label || 'Name'; input.value = o.value; }
      const ok = $('dlgOk'); ok.textContent = o.ok || 'OK'; ok.classList.toggle('danger', !!o.danger); ok.classList.toggle('primary', !o.danger);
      dlg.returnValue = '';
      const done = () => { dlg.removeEventListener('close', done); resolve(dlg.returnValue === 'ok' ? (wantsName ? input.value.trim() || null : true) : null); };
      dlg.addEventListener('close', done);
      dlg.showModal();
      if (wantsName) input.select();
    });
  }
  $('dlgForm').addEventListener('submit', (e) => { e.preventDefault(); $('dlg').close('ok'); });
  $('dlgCancel').addEventListener('click', () => $('dlg').close(''));

  async function saveAsNew(id) {
    const t = theme(id);
    const name = await ask({ title: 'Save as my template', text: 'Keeps the current settings as a new template of your own.', value: S.uniqueName(state, T, isBuiltin(id) ? 'My ' + t.name : t.name + ' copy'), ok: 'Save' });
    if (!name) return;
    const u = addUserTheme(t, name, t.base);
    if (isBuiltin(id) && state.activeId === id) delete state.overrides[id]; // the built-in goes back to its original
    state.activeId = u.id;
    commit(`Saved “${u.name}”`, true);
  }
  function duplicate(id) {
    const t = theme(id);
    const u = addUserTheme(t, t.name + ' copy', t.base);
    commit(`Duplicated as “${u.name}”`, true);
    requestAnimationFrame(() => { const c = cards.get(u.id); if (c) { c.li.scrollIntoView({ block: 'nearest' }); c.apply.focus(); } });
  }
  async function rename(id) {
    const u = userTheme(id);
    if (!u) return;
    const name = await ask({ title: 'Rename template', value: u.name, ok: 'Rename' });
    if (!name || name === u.name) return;
    u.name = ''; u.name = S.uniqueName(state, T, name); u.updated = Date.now();
    commit(`Renamed to “${u.name}”`, true);
  }
  async function remove(id) {
    const u = userTheme(id);
    if (!u) return;
    if (!(await ask({ title: `Delete “${u.name}”?`, text: 'This removes your template. It cannot be undone (export it first if you want a copy).', ok: 'Delete', danger: true }))) return;
    state.user = state.user.filter((x) => x.id !== id);
    state.favourites = state.favourites.filter((x) => x !== id);
    if (state.activeId === id) { state.activeId = u.base && T.byId[u.base] ? u.base : T.defaultId; if (location.hash === '#edit') location.hash = ''; }
    commit(`Deleted “${u.name}”`, true);
  }

  /* ------------------------------ previews ---------------------------- */
  // Calls IE_PREVIEW.apply inside a preview frame, once that frame is ready.
  function paint(frame, t, opts) {
    const run = async () => {
      const css = t.css && t.base ? await S.loadTemplateCss(t.base) : '';
      const w = frame.contentWindow;
      if (w && w.IE_PREVIEW) w.IE_PREVIEW.apply(t, css, opts);
    };
    frame._paint = run;
    const w = frame.contentWindow;
    if (w && w.IE_PREVIEW) run();
  }
  const hookFrame = (frame) => frame.addEventListener('load', () => { if (frame._paint) frame._paint(); });

  /* ------------------------------ gallery ----------------------------- */
  const cards = new Map(); // id -> { li, ...parts, sig }
  function makeCard(id) {
    const frame = el('iframe', { src: 'preview.html?mini', tabindex: '-1', 'aria-hidden': 'true', loading: 'lazy', title: '' });
    hookFrame(frame);
    const apply = el('button', { class: 'apply', type: 'button' }, el('span', { text: 'Apply' }));
    const onAir = el('span', { class: 'on-air', text: 'Active' });
    const title = el('h3');
    const swatches = el('span', { class: 'swatches', 'aria-hidden': 'true' });
    const star = el('button', { class: 'star', type: 'button', innerHTML: STAR });
    const desc = el('p', { class: 'card-desc' });
    const tags = el('div', { class: 'tags' });
    const edit = el('button', { class: 'btn sm', type: 'button', text: 'Customise' });
    const more = el('button', { class: 'btn sm more', type: 'button', 'aria-haspopup': 'menu', text: '⋯' });
    const li = el('li', { class: 'card' },
      el('div', { class: 'thumb' }, frame, apply, onAir),
      el('div', { class: 'card-body' }, el('div', { class: 'card-title' }, title, swatches, star), desc),
      el('div', { class: 'card-actions' }, tags, edit, more));
    apply.addEventListener('click', () => applyTemplate(id));
    star.addEventListener('click', () => toggleFav(id));
    edit.addEventListener('click', () => { if (state.activeId !== id || !state.enabled) applyTemplate(id); location.hash = '#edit'; });
    more.addEventListener('click', () => openMenu(id, more));
    const c = { li, frame, apply, onAir, title, swatches, star, desc, tags, edit, more, sig: '' };
    cards.set(id, c);
    return c;
  }

  function tagList(id, t) {
    const out = [];
    out.push(el('span', { class: 'tag', text: t.dark ? 'Dark' : 'Light' }));
    if (isBuiltin(id)) for (const tag of (t.tags || []).filter((x) => !/^(dark|light)$/i.test(x))) out.push(el('span', { class: 'tag', text: tag }));
    else out.push(el('span', { class: 'tag mine', text: 'Mine' }));
    if (!isBuiltin(id) && t.base && T.byId[t.base]) out.push(el('span', { class: 'tag', text: 'From ' + T.byId[t.base].name }));
    if (isBuiltin(id) && S.isModified(state, T, id)) out.push(el('span', { class: 'tag mod', text: 'Modified' }));
    return out;
  }
  const describe = (id, t) => (isBuiltin(id) ? t.description : t.base && T.byId[t.base] ? `Your version of ${T.byId[t.base].name}.` : 'Your own template.') || '';

  function matches(id, t) {
    if (filter === 'fav' && !isFav(id)) return false;
    if (filter === 'mine' && isBuiltin(id)) return false;
    if (filter === 'dark' && !t.dark) return false;
    if (filter === 'light' && t.dark) return false;
    if (!query) return true;
    const hay = [t.name, describe(id, t), ...(t.tags || []), t.dark ? 'dark' : 'light', isBuiltin(id) ? 'built-in' : 'mine', (FONTS[t.font] || {}).label].join(' ').toLowerCase();
    return query.split(/\s+/).every((w) => hay.includes(w));
  }

  function renderGallery() {
    const grid = $('grid');
    const all = ids();
    for (const id of [...cards.keys()]) if (!all.includes(id)) { cards.get(id).li.remove(); cards.delete(id); }
    const shown = all.filter((id) => matches(id, theme(id))).sort((a, b) => isFav(b) - isFav(a)); // favourites first, order kept otherwise
    let prev = null;
    for (const id of shown) {
      const t = theme(id), c = cards.get(id) || makeCard(id);
      const active = state.activeId === id;
      const sig = JSON.stringify([t, active, state.enabled, isFav(id), S.isModified(state, T, id)]);
      if (sig !== c.sig) {
        const themeChanged = !c.sig || JSON.stringify(JSON.parse(c.sig)[0]) !== JSON.stringify(t);
        c.sig = sig;
        c.title.textContent = t.name;
        c.title.style.fontFamily = S.fontStack(t) || '';
        c.desc.textContent = describe(id, t);
        c.tags.replaceChildren(...tagList(id, t));
        c.swatches.replaceChildren(...[t.canvas, t.panel, t.accent, t.accent2].map((col) => el('i', { style: `background:${col}` })));
        c.li.classList.toggle('active', active);
        c.onAir.hidden = !active;
        c.onAir.textContent = state.enabled ? 'Active' : 'Active (theme off)';
        c.apply.setAttribute('aria-label', active ? `${t.name}, currently applied` : `Apply ${t.name}`);
        c.apply.firstChild.textContent = active && state.enabled ? 'Applied' : 'Apply';
        if (active) c.li.setAttribute('aria-current', 'true'); else c.li.removeAttribute('aria-current');
        c.star.setAttribute('aria-pressed', String(isFav(id)));
        c.star.setAttribute('aria-label', `${isFav(id) ? 'Remove' : 'Add'} ${t.name} ${isFav(id) ? 'from' : 'to'} favourites`);
        c.edit.setAttribute('aria-label', `Customise ${t.name}`);
        c.more.setAttribute('aria-label', `More actions for ${t.name}`);
        if (themeChanged) paint(c.frame, t, { scene: 'inbox' });
      }
      // keep DOM order in sync without re-inserting cards that are already in place
      const want = prev ? prev.nextSibling : grid.firstChild;
      if (want !== c.li) grid.insertBefore(c.li, want);
      c.li.hidden = false;
      prev = c.li;
    }
    for (const [id, c] of cards) if (!shown.includes(id)) c.li.hidden = true;
    $('empty').hidden = shown.length > 0;
  }

  // thumbnails are a 1000px-wide frame scaled down to the card
  new ResizeObserver(() => {
    const first = document.querySelector('.thumb');
    if (first && first.clientWidth) $('grid').style.setProperty('--thumb-scale', String(first.clientWidth / 1000));
  }).observe($('grid'));

  /* card menu (one shared popover) */
  let menuFor = null, menuInvoker = null;
  function openMenu(id, invoker) {
    const menu = $('menu'), t = theme(id);
    const item = (label, fn, cls) => { const b = el('button', { type: 'button', role: 'menuitem', class: cls || '', text: label }); b.addEventListener('click', () => { menu.hidePopover(); fn(); }); return b; };
    const items = [item('Customise', () => invokerEdit(id)), item('Duplicate', () => duplicate(id))];
    if (!isBuiltin(id)) items.push(item('Rename', () => rename(id)));
    items.push(item('Export as JSON', () => exportOne(id)));
    if (S.isModified(state, T, id)) items.push(item(`Revert to original${isBuiltin(id) ? '' : ' ' + T.byId[t.base].name}`, () => revert(id)));
    if (!isBuiltin(id)) items.push(el('hr'), item('Delete', () => remove(id), 'danger'));
    menu.replaceChildren(...items);
    menuFor = id; menuInvoker = invoker;
    menu.showPopover();
    const r = invoker.getBoundingClientRect(), m = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(r.right - m.width, innerWidth - m.width - 8)) + 'px';
    menu.style.top = (r.bottom + m.height + 8 > innerHeight ? r.top - m.height - 6 : r.bottom + 6) + 'px';
    menu.querySelector('button').focus();
  }
  const invokerEdit = (id) => { if (state.activeId !== id || !state.enabled) applyTemplate(id); location.hash = '#edit'; };
  $('menu').addEventListener('keydown', (e) => {
    const items = [...$('menu').querySelectorAll('button')], i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
    else if (e.key === 'Tab') { $('menu').hidePopover(); }
  });
  $('menu').addEventListener('toggle', (e) => { if (e.newState === 'closed' && menuInvoker && $('menu').contains(document.activeElement)) menuInvoker.focus(); });
  addEventListener('scroll', () => { if ($('menu').matches(':popover-open')) $('menu').hidePopover(); }, true);

  /* ------------------------------- editor ----------------------------- */
  const controls = {}; // key -> { set(value), reset }
  function buildFields() {
    const form = $('fields');
    form.addEventListener('submit', (e) => e.preventDefault());
    for (const group of GROUPS) {
      const fs = el('fieldset', {}, el('legend', { text: group.label }));
      for (const f of FIELDS.filter((x) => x.group === group.id)) {
        const cid = 'f-' + f.key;
        const label = el('label', { for: cid, text: f.label });
        if (f.hint) label.append(el('span', { class: 'hint', id: cid + '-hint', text: f.hint }));
        const reset = el('button', { class: 'reset', type: 'button', innerHTML: UNDO, 'aria-label': `Reset ${f.label} to the original`, title: 'Reset to the original' });
        reset.addEventListener('click', () => {
          const id = state.activeId, orig = S.originalOf(state, T, id);
          setFields(id, { [f.key]: orig ? orig[f.key] : S.fieldDefault(f, state.active) });
          commit();
        });
        let control, set;
        const change = (value) => {
          const id = state.activeId;
          if (f.key === 'dark') setFields(id, darkFlip(state.active, value)); else setFields(id, { [f.key]: value });
          commit();
        };
        if (f.type === 'color') {
          const picker = el('input', { type: 'color', id: cid, 'aria-describedby': cid + '-hint' });
          const hex = el('input', { type: 'text', maxlength: '7', spellcheck: 'false', 'aria-label': f.label + ' hex code' });
          picker.addEventListener('input', () => { hex.value = picker.value; hex.removeAttribute('aria-invalid'); change(picker.value); });
          hex.addEventListener('input', () => {
            let v = hex.value.trim().toLowerCase();
            if (v[0] !== '#') v = '#' + v;
            if (/^#[0-9a-f]{3}$/.test(v)) v = '#' + v.slice(1).split('').map((ch) => ch + ch).join('');
            const ok = /^#[0-9a-f]{6}$/.test(v);
            hex.setAttribute('aria-invalid', String(!ok));
            if (ok) { picker.value = v; change(v); }
          });
          hex.addEventListener('blur', () => { hex.value = picker.value; hex.removeAttribute('aria-invalid'); });
          control = el('span', { class: 'color' }, picker, hex);
          set = (v) => { picker.value = v; if (document.activeElement !== hex) hex.value = v; };
        } else if (f.type === 'range') {
          const input = el('input', { type: 'range', id: cid, min: String(f.min), max: String(f.max), step: String(f.step), 'aria-describedby': cid + '-hint' });
          const out = el('output', { for: cid });
          const show = (v) => { out.textContent = v + (f.unit || ''); input.setAttribute('aria-valuetext', v + (f.unit === 'px' ? ' pixels' : f.unit === '%' ? ' percent' : '')); };
          input.addEventListener('input', () => { show(input.value); change(Number(input.value)); });
          control = el('span', { class: 'range' }, input, out);
          set = (v) => { input.value = String(v); show(v); };
        } else if (f.type === 'toggle') {
          const input = el('input', { type: 'checkbox', role: 'switch', class: 'switch', id: cid, 'aria-describedby': cid + '-hint' });
          input.addEventListener('change', () => change(input.checked));
          control = input;
          set = (v) => { input.checked = !!v; };
        } else {
          const input = el('select', { id: cid, 'aria-describedby': cid + '-hint' });
          for (const o of S.fieldOptions(f)) input.append(el('option', { value: o.value, text: o.label }));
          input.addEventListener('change', () => change(input.value));
          control = input;
          set = (v) => { input.value = v; };
        }
        controls[f.key] = { set, reset };
        fs.append(el('div', { class: 'field' }, label, control, reset));
      }
      if (group.id === 'colours') fs.append(el('div', { class: 'contrast', id: 'contrast', role: 'group', 'aria-label': 'Contrast check' }));
      form.append(fs);
    }
  }

  function renderContrast(t) {
    const rows = [['Text on panels', t.text, t.panel], ['Accent on panels', t.accent, t.panel], ['Bar text on the top bar', t.shellText, t.shell]];
    $('contrast').replaceChildren(...rows.map(([label, a, b]) => {
      const r = S.contrast(a, b);
      return el('div', {}, el('span', { text: label }), el('b', { class: r < 4.5 ? 'low' : '', text: `${r.toFixed(1)}:1 ${r < 4.5 ? 'low' : 'AA'}`, title: r < 4.5 ? 'Below 4.5:1, small text will be hard to read' : 'Meets WCAG AA for text' }));
    }));
  }

  function renderEditor() {
    const id = state.activeId, t = state.active, builtin = isBuiltin(id);
    const orig = S.originalOf(state, T, id), modified = S.isModified(state, T, id);
    $('edName').textContent = t.name;
    $('edTags').replaceChildren(...tagList(id, t), ...(builtin ? [el('span', { class: 'tag', text: 'Built-in' })] : []));
    $('edFav').setAttribute('aria-pressed', String(isFav(id)));
    $('edFav').setAttribute('aria-label', `${isFav(id) ? 'Remove' : 'Add'} ${t.name} ${isFav(id) ? 'from' : 'to'} favourites`);
    $('edRename').hidden = builtin; $('edDelete').hidden = builtin;
    $('edRevert').hidden = !orig; $('edRevert').disabled = !modified;
    $('edRevert').textContent = builtin || !orig ? 'Revert to original' : `Revert to ${orig.name}`;
    $('edSaveAs').textContent = builtin ? 'Save as my template' : 'Save a copy';
    $('edSaveAs').classList.toggle('primary', builtin && modified);
    $('edNote').textContent = builtin
      ? (modified ? 'Your changes to this built-in template are kept. Save them as your own template, or revert any time.' : 'Changes save automatically and apply to HubSpot as you make them.')
      : 'This is your template. Changes save automatically.';
    for (const f of FIELDS) {
      controls[f.key].set(t[f.key]);
      const base = orig ? orig[f.key] : S.fieldDefault(f, t);
      controls[f.key].reset.disabled = t[f.key] === base;
    }
    renderContrast(t);
    paint($('frame'), t, { scene });
    $('frameWrap').classList.toggle('off', !state.enabled);
    $('offNote').hidden = state.enabled;
  }

  /* ------------------------------- render ----------------------------- */
  function render() {
    const editing = location.hash === '#edit';
    $('gallery').hidden = editing; $('editor').hidden = !editing;
    $('enabled').checked = state.enabled;
    $('exportAllBtn').hidden = state.user.length === 0;
    document.title = editing ? `${state.active.name} · HubSpot Skin` : 'HubSpot Skin · Template manager';
    if (editing) renderEditor(); else renderGallery();
  }
  addEventListener('hashchange', () => { render(); $('content').focus({ preventScroll: true }); if (location.hash !== '#edit') scrollTo(0, 0); });

  /* -------------------------------- wiring ---------------------------- */
  buildFields();
  hookFrame($('frame'));

  $('enabled').addEventListener('change', (e) => { state.enabled = e.target.checked; commit(state.enabled ? 'Theme on' : 'Theme off', true); });
  $('search').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); renderGallery(); });
  const radios = (box, attr, onPick) => {
    const btns = [...box.querySelectorAll('button')];
    const pick = (b, focus) => { for (const x of btns) { x.setAttribute('aria-checked', String(x === b)); x.tabIndex = x === b ? 0 : -1; } if (focus) b.focus(); onPick(b.dataset[attr]); };
    btns.forEach((b, i) => {
      b.tabIndex = b.getAttribute('aria-checked') === 'true' ? 0 : -1;
      b.addEventListener('click', () => pick(b));
      b.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (d) { e.preventDefault(); pick(btns[(i + d + btns.length) % btns.length], true); }
      });
    });
    return (value) => pick(btns.find((b) => b.dataset[attr] === value));
  };
  const setFilter = radios($('filters'), 'filter', (v) => { filter = v; renderGallery(); });
  radios($('scenes'), 'scene', (v) => { scene = v; renderEditor(); });
  $('clearFilters').addEventListener('click', () => { $('search').value = ''; query = ''; setFilter('all'); $('search').focus(); });

  $('edFav').addEventListener('click', () => toggleFav(state.activeId));
  $('edSaveAs').addEventListener('click', () => saveAsNew(state.activeId));
  $('edRename').addEventListener('click', () => rename(state.activeId));
  $('edRevert').addEventListener('click', () => revert(state.activeId));
  $('edExport').addEventListener('click', () => exportOne(state.activeId));
  $('edDelete').addEventListener('click', () => remove(state.activeId));

  $('exportAllBtn').addEventListener('click', () => {
    download('my-templates.hubspot-skin.json', { format: 'hubspot-skin-bundle', schema: S.STATE_VERSION, themes: state.user.map((u) => S.exportTheme(u)) });
    flash(`Exported ${state.user.length} template${state.user.length === 1 ? '' : 's'}`);
  });
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let found = [];
    try { found = S.parseImport(JSON.parse(await file.text())); } catch (err) { /* handled below */ }
    if (!found.length) {
      await ask({ title: 'Nothing to import', text: 'That file is not a HubSpot Skin theme. Choose a .json file exported from this manager (older exports work too).', ok: 'OK' });
      return;
    }
    const added = found.map((t) => addUserTheme(t, t.name, t.base));
    if (added.length === 1) state.activeId = added[0].id;
    commit(added.length === 1 ? `Imported and applied “${added[0].name}”` : `Imported ${added.length} templates`, true);
    if (location.hash !== '#edit') { setFilter('mine'); }
  });

  render();
})();
