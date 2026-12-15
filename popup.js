/* Toolbar popup: a quick template switcher. Everything else (editing, saving,
 * import/export) lives in the template manager (options.html). */
(async () => {
  const S = window.IE_SKIN;
  S.registerFonts(document);
  let { T, state } = await S.loadState();
  const list = document.getElementById('list');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

  function render() {
    document.getElementById('enabled').checked = state.enabled;
    const ids = [...T.order, ...state.user.map((u) => u.id)].sort((a, b) => state.favourites.includes(b) - state.favourites.includes(a));
    list.textContent = '';
    for (const id of ids) {
      const t = S.resolveTheme(state, T, id);
      const active = id === state.activeId;
      const b = el('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(active));
      const sw = el('span', 'sw');
      sw.style.background = t.canvas;
      for (const c of [t.shell, t.accent, t.panel]) { const i = el('i'); i.style.background = c; sw.append(i); }
      const nm = el('span', 'nm', t.name);
      nm.style.fontFamily = S.fontStack(t) || '';
      b.append(sw, nm);
      if (state.favourites.includes(id)) { const f = el('span', 'meta fav', '★'); f.setAttribute('aria-label', 'Favourite'); b.append(f); }
      if (!T.byId[id]) b.append(el('span', 'meta', 'Mine'));
      else if (S.isModified(state, T, id)) b.append(el('span', 'meta', 'Modified'));
      b.append(el('span', 'check', active ? '✓' : ''));
      b.addEventListener('click', () => { state.activeId = id; state.enabled = true; save(); });
      const li = el('li'); li.append(b); list.append(li);
    }
  }
  function save() {
    state.active = S.resolveTheme(state, T, state.activeId);
    S.store.set(state);
    render();
  }

  document.getElementById('enabled').addEventListener('change', (e) => { state.enabled = e.target.checked; save(); });
  document.getElementById('open').addEventListener('click', () => {
    if (window.chrome && chrome.runtime && chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage(); else window.open('options.html');
  });
  S.store.onChange((incoming) => { if (incoming) { state = S.migrateState(incoming, T); render(); } });
  render();
})();
