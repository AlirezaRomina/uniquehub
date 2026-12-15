/* Bridge: runs in the extension's isolated world, where chrome.storage exists.
 * It hands the current theme to engine.js (which runs in the page itself) by
 * writing it to the page's localStorage and bumping <html data-ie-request>.
 * Writing to localStorage also means the next page load starts with the right
 * theme before this script even runs, so there is no white flash.
 *
 * The config it writes is built by toEngineConfig() in core.js and includes
 * the active template's own theme.css (themes/<id>/theme.css), fetched here.
 */
(() => {
  const root = document.documentElement;
  const { toEngineConfig, loadTemplateCss, loadState, store } = window.IE_SKIN;
  const LS_CONFIG = 'ie-skin-config';
  let n = 0, seq = 0;

  async function push(state, onlyIfChanged) {
    const mine = ++seq;
    const a = state && state.enabled !== false && state.active;
    const css = a && a.css && a.base ? await loadTemplateCss(a.base) : '';
    if (mine !== seq) return; // a newer change arrived while the CSS was loading
    const json = JSON.stringify(toEngineConfig(state, css));
    if (onlyIfChanged) {
      let saved = null;
      try { saved = localStorage.getItem(LS_CONFIG); } catch (e) { /* ignore */ }
      if (json === saved) return;
    }
    try { localStorage.setItem(LS_CONFIG, json); } catch (e) { /* ignore */ }
    root.setAttribute('data-ie-request', String(++n) + ':' + Date.now());
  }

  store.get().then((state) => {
    if (state && state.active) return push(state, true);
    // nothing saved yet (fresh install): build the default state
    return loadState().then((r) => push(r.state, true));
  }).catch(() => { /* leave HubSpot as it is */ });
  store.onChange((state) => { push(state, false); });
})();

/* ---- pane tagger ------------------------------------------------------
 * HubSpot's class names are hashed and change on every deploy, so theme.css
 * can't rely on them. This finds the four inbox panes using stable hooks
 * (ids, data-test-id, layout) and labels them data-ie-pane="views|list|conv|side".
 * theme.css styles those labels.
 */
(() => {
  const isRow = (el) => {
    const cs = getComputedStyle(el);
    return cs.display === 'flex' && cs.flexDirection === 'row' && el.children.length >= 2;
  };
  const label = (el, name) => {
    if (el && el.getAttribute('data-ie-pane') !== name) el.setAttribute('data-ie-pane', name);
  };

  function tagPanes() {
    label(document.querySelector('[data-test-id="view-sidebar-collapsed-container"]'), 'views');

    const marker = document.querySelector('[data-test-id="selenium-test-marker-thread-list"]');
    if (!marker) return;
    let list = marker;
    while (list.parentElement && !isRow(list.parentElement)) list = list.parentElement;
    if (!list.parentElement) return;
    label(list, 'list');

    // conversation + contact sidebar live in the region to the right of the list
    // (climb past the list's resize handle until a wide sibling shows up)
    let host = list;
    while (host.parentElement && !(host.nextElementSibling && host.nextElementSibling.getBoundingClientRect().width > 400)) host = host.parentElement;
    const right = host.nextElementSibling;
    if (!right) return;
    const queue = [right];
    for (let i = 0; i < queue.length && i < 60; i++) {
      const el = queue[i];
      if (el.children.length === 2 && isRow(el)) {
        const [a, b] = el.children;
        if (a.getBoundingClientRect().width > 250 && b.getBoundingClientRect().width > 150) {
          label(a, 'conv');
          let side = b, best = 0;
          for (const c of b.children) {
            const w = c.getBoundingClientRect().width;
            if (w > best) { best = w; side = c; }
          }
          label(b.children.length > 1 ? side : b, 'side');
          return;
        }
      }
      for (const c of el.children) queue.push(c);
    }
  }

  let t = null;
  const soon = () => { clearTimeout(t); t = setTimeout(tagPanes, 250); };
  const start = () => {
    tagPanes();
    new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', soon);
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
