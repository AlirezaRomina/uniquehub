/* Preview frame: applies a theme to the mock inbox exactly the way engine.js
 * applies it to HubSpot (same attributes, same variables, same template CSS).
 * The manager calls window.IE_PREVIEW.apply(theme, cssText, { scene }). */
(() => {
  const { normalizeTheme, themeAttrs, themeVars, registerFonts, contrast } = window.IE_SKIN;
  const root = document.documentElement;
  const varsEl = document.getElementById('ie-skin-vars');
  const tplEl = document.getElementById('ie-skin-tpl');
  registerFonts(document);
  if (new URLSearchParams(location.search).has('mini')) root.setAttribute('data-mini', '');

  function apply(theme, css, opts) {
    const t = normalizeTheme(theme);
    const attrs = themeAttrs(t);
    for (const a of Array.from(root.attributes)) {
      if (a.name.startsWith('data-ie-') && !(attrs[a.name] !== null && a.name in attrs)) root.removeAttribute(a.name);
    }
    for (const [name, v] of Object.entries(attrs)) if (v !== null && root.getAttribute(name) !== v) root.setAttribute(name, v);
    // the mock's primary button needs a readable label on any accent
    const onAccent = contrast(t.accent, '#ffffff') >= contrast(t.accent, t.canvas) ? '#ffffff' : t.canvas;
    varsEl.textContent = `html[data-ie-theme]{${themeVars(t)};--ie-on-accent:${onAccent}}`;
    if (tplEl.textContent !== (css || '')) tplEl.textContent = css || '';
    if (opts && opts.scene) root.setAttribute('data-scene', opts.scene);
  }

  // Live Chat / Comment tabs work in the mock so both editor states can be checked
  document.querySelector('.mk-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mode]');
    if (!btn) return;
    for (const b of document.querySelectorAll('.mk-tabs [data-mode]')) b.setAttribute('aria-selected', String(b === btn));
    document.querySelector('.mk-compose').classList.toggle('comment', btn.dataset.mode === 'comment');
  });
  document.addEventListener('click', (e) => { if (e.target.closest('a[href="#"]')) e.preventDefault(); });

  window.IE_PREVIEW = { apply };
  window.dispatchEvent(new Event('ie-preview-ready'));
  if (window.parent !== window) window.parent.postMessage({ iePreviewReady: true }, location.origin === 'null' ? '*' : location.origin);
})();
