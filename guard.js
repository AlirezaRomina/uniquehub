/* Readability guard: runs in the isolated world, after bridge.js.
 *
 * engine.js recolors HubSpot's stylesheets, but some colours never pass
 * through a stylesheet it can reach: emails carry their own inline colours
 * (black text, white boxes, <font color>), and a few HubSpot surfaces stay
 * white whatever the theme. On a dark theme that gives dark text on a dark
 * card, or pale theme text on a white box.
 *
 * This measures instead of guessing. For every element that holds text it
 * compares the text colour with the colour actually behind it, and where the
 * contrast is too low it labels the element:
 *
 *   data-ie-bg   a large, light surface on a dark theme (theme.css gives it a
 *                dark surface colour; "clear" for inline text highlights)
 *   data-ie-fg   text too close to its backdrop (theme.css applies --ie-fg,
 *                which is set here: the theme text colour for greys, the same
 *                hue made lighter or darker for coloured text)
 *
 * It only adds those labels and the --ie-fg variable. It never targets
 * HubSpot's class names, never touches the top bar, the left nav, images or
 * the reply editor, and it is off when the theme's "Readable text guard" is
 * off (no data-ie-guard on <html>).
 */
(() => {
  const root = document.documentElement;
  const FG = 'data-ie-fg', BG = 'data-ie-bg', PROBE = 'data-ie-probe';
  const SKIP = 'svg, img, picture, video, canvas, iframe, object, embed, script, style, link, meta, noscript, template, '
    + '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], '
    + '[data-test-id="hs-global-toolbar"], [data-test-id="hs-vertical-nav"]';
  const TRIGGER = 4;      // fix text below this contrast ratio
  const TARGET = 4.5;     // and bring it to at least this
  const LIGHT = 0.55;     // a background brighter than this is "light"
  const SHADOW_CSS = '[data-ie-fg]{color:var(--ie-fg,var(--ie-text))!important}'
    + '[data-ie-bg]{background-color:var(--ie-soft)!important}'
    + '[data-ie-bg="clear"]{background-color:transparent!important}'
    + '[data-ie-probe]{transition:none!important}';

  /* ------------------------------ colours ------------------------------ */
  const parsed = new Map();
  let ctx = null;
  function parse(str) {
    if (!str) return null;
    let c = parsed.get(str);
    if (c !== undefined) return c;
    c = null;
    let m;
    if ((m = /^rgba?\(([^)]+)\)$/.exec(str))) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
      c = [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    } else if ((m = /^color\(srgb ([^)]+)\)$/.exec(str))) {
      const p = m[1].split(/[\s/]+/).filter(Boolean).map(parseFloat);
      c = [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1];
    } else if ((m = /^#([0-9a-f]{6})$/i.exec(str.trim()))) {
      const n = parseInt(m[1], 16);
      c = [n >> 16, (n >> 8) & 255, n & 255, 1];
    } else {
      try { // any other syntax: let the browser resolve it
        if (!ctx) ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
        ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = str; ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        c = [d[0], d[1], d[2], d[3] / 255];
      } catch (e) { c = null; }
    }
    if (c && c.some((n) => !isFinite(n))) c = null;
    if (parsed.size > 4000) parsed.clear();
    parsed.set(str, c);
    return c;
  }
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1); };

  function toHsl(c) {
    const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
    return [h, s, l];
  }
  function fromHsl(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255, 1];
  }
  const css = (c) => `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])})`;

  /* A readable replacement for `fg` on `back`: greys become the theme text
   * colour, colours keep their hue and move lighter or darker. */
  let TEXT = [20, 20, 20, 1], CANVAS = [255, 255, 255, 1], dark = false;
  function pick(fg, back) {
    const [h, s, l] = toHsl(fg);
    if (s < 0.2 && ratio(TEXT, back) >= TARGET) return ''; // '' = fall back to var(--ie-text)
    const up = lum(back) < 0.2; // lighter text on dark backdrops, darker on light ones
    if (s >= 0.2) {
      for (let i = 1; i <= 24; i++) {
        const c = fromHsl(h, s, up ? l + (1 - l) * (i / 24) : l * (1 - i / 24));
        if (ratio(c, back) >= TARGET) return css(c);
      }
    }
    return up ? '#ffffff' : '#111111';
  }

  /* ------------------------------ measuring ---------------------------- */
  const parentOf = (el) => el.parentElement || (el.parentNode && el.parentNode.host) || null;
  let backs = new WeakMap();
  /* The opaque colour behind an element's text. */
  function backdrop(el) {
    if (!el) return CANVAS;
    let c = backs.get(el);
    if (c) return c;
    const own = parse(getComputedStyle(el).backgroundColor);
    if (own && own[3] >= 0.98) c = own;
    else {
      const under = backdrop(parentOf(el));
      c = own && own[3] > 0.02 ? over(own, under) : under;
    }
    backs.set(el, c);
    return c;
  }
  const FIELD_TAGS = { INPUT: 1, TEXTAREA: 1, SELECT: 1 };
  function hasText(el) {
    if (FIELD_TAGS[el.tagName]) return !/^(checkbox|radio|range|color|file|image|hidden)$/.test(el.type || '');
    for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(n.nodeValue)) return true;
    return false;
  }

  function visit(el) {
    // PROBE switches the element's transitions off while it is measured and
    // relabelled. Otherwise a colour read right after a change is a value
    // part-way through a transition, and the verdict is wrong.
    let probed = el.hasAttribute(BG) || el.hasAttribute(FG);
    if (probed) { // measure the element as HubSpot styled it
      el.setAttribute(PROBE, '');
      el.removeAttribute(BG); el.removeAttribute(FG);
      el.style.removeProperty('--ie-fg');
    }
    const cs = getComputedStyle(el);
    if (dark) {
      const bg = parse(cs.backgroundColor);
      if (bg && bg[3] >= 0.5 && lum(bg) > LIGHT) {
        let kind = null;
        if (cs.display === 'inline') kind = 'clear';
        else {
          const r = el.getBoundingClientRect();
          if (r.width >= 48 && r.height >= 18) kind = '';
        }
        if (kind !== null) {
          if (!probed) { el.setAttribute(PROBE, ''); probed = true; }
          el.setAttribute(BG, kind);
        }
      }
    }
    if (hasText(el) && !el.closest('[disabled], [aria-disabled="true"]')) {
      const fg = parse(cs.color);
      if (fg && fg[3] > 0.3) {
        const back = backdrop(el);
        if (ratio(over(fg, back), back) < TRIGGER) {
          const fix = pick(fg, back);
          if (fix) el.style.setProperty('--ie-fg', fix);
          if (!probed) { el.setAttribute(PROBE, ''); probed = true; }
          el.setAttribute(FG, '');
        }
      }
    }
    if (probed) { void getComputedStyle(el).color; el.removeAttribute(PROBE); }
    const sr = shadowOf(el);
    if (sr) { adoptShadow(sr); extra.push(sr); }
  }

  /* ------------------------------ shadow DOM --------------------------- */
  const shadows = new Set();
  function shadowOf(el) {
    try {
      if (typeof chrome !== 'undefined' && chrome.dom && chrome.dom.openOrClosedShadowRoot) return chrome.dom.openOrClosedShadowRoot(el);
    } catch (e) { /* fall through */ }
    return el.shadowRoot || null;
  }
  function adoptShadow(sr) {
    if (shadows.has(sr)) return;
    shadows.add(sr);
    const s = document.createElement('style');
    s.setAttribute('data-ie-guard-style', '');
    s.textContent = SHADOW_CSS;
    sr.appendChild(s);
    observer.observe(sr, OBSERVE);
  }

  /* ------------------------------ scheduling --------------------------- */
  const OBSERVE = { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'disabled', 'aria-disabled', 'aria-selected', 'aria-current', 'bgcolor', 'color'] };
  let on = false, full = false, pending = new Set(), timer = 0, running = false, delay = 140;
  let extra = [];

  const observer = new MutationObserver((records) => {
    if (!on) return;
    for (const r of records) {
      if (r.type === 'attributes') queue(r.target);
      else for (const n of r.addedNodes) if (n.nodeType === 1) queue(n);
    }
  });
  function queue(el) {
    if (full || !el.isConnected) return;
    if (el.closest && el.closest(SKIP)) return;
    pending.add(el);
    if (pending.size > 60) { full = true; pending.clear(); }
    schedule();
  }
  function schedule(ms) {
    if (timer) return;
    timer = setTimeout(run, ms === undefined ? delay : ms);
  }
  const idle = () => new Promise((res) => (window.requestIdleCallback ? requestIdleCallback(() => res(), { timeout: 300 }) : setTimeout(res, 16)));

  function readTheme() {
    const cs = getComputedStyle(root);
    dark = root.getAttribute('data-ie-scheme') === 'dark';
    TEXT = parse(cs.getPropertyValue('--ie-text').trim()) || (dark ? [240, 240, 240, 1] : [20, 20, 20, 1]);
    CANVAS = parse(cs.getPropertyValue('--ie-canvas').trim()) || (dark ? [16, 16, 16, 1] : [255, 255, 255, 1]);
  }

  async function walk(start) {
    const filter = { acceptNode: (el) => (el.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) };
    const w = document.createTreeWalker(start, NodeFilter.SHOW_ELEMENT, filter);
    let el = start.nodeType === 1 ? start : w.nextNode();
    let t0 = performance.now(), spent = 0;
    while (el && on) {
      visit(el);
      el = w.nextNode();
      if (performance.now() - t0 > 8) { // yield: keep HubSpot responsive
        spent += performance.now() - t0;
        observer.takeRecords(); // the labels just written are not news
        await idle();
        backs = new WeakMap();
        t0 = performance.now();
      }
    }
    observer.takeRecords();
    return spent + (performance.now() - t0);
  }

  async function run() {
    timer = 0;
    if (running) { schedule(); return; }
    if (!on || !document.body) return;
    running = true;
    try {
      readTheme();
      backs = new WeakMap();
      let roots;
      if (full) roots = [document.body, ...shadows];
      else {
        const all = [...pending].filter((n) => n.isConnected);
        roots = all.filter((n) => !all.some((o) => o !== n && o.contains(n)));
      }
      full = false; pending = new Set();
      let cost = 0;
      for (let i = 0; i < roots.length; i++) {
        const r = roots[i];
        if (r.nodeType === 1 && r.closest(SKIP)) continue;
        extra = [];
        cost += await walk(r);
        roots.push(...extra.filter((s) => !roots.includes(s)));
      }
      delay = cost > 40 ? 500 : 140; // busy page: look less often
    } finally { running = false; }
  }

  function clearAll() {
    for (const scope of [document, ...shadows]) {
      scope.querySelectorAll(`[${FG}], [${BG}]`).forEach((el) => {
        el.removeAttribute(FG); el.removeAttribute(BG); el.style.removeProperty('--ie-fg');
      });
    }
    observer.takeRecords();
  }

  /* The theme changed (or the guard was switched): start over, once now and
   * once more after engine.js has finished recoloring the stylesheets. */
  let later = 0;
  function refresh() {
    const want = root.hasAttribute('data-ie-guard');
    if (!want) {
      if (on) { on = false; observer.disconnect(); clearAll(); }
      return;
    }
    if (!document.body) return;
    if (!on) {
      on = true;
      observer.observe(document.body, OBSERVE);
      for (const sr of shadows) observer.observe(sr, OBSERVE);
    }
    full = true; schedule(250);
    clearTimeout(later);
    later = setTimeout(() => { if (on) { full = true; schedule(0); } }, 1600);
  }

  new MutationObserver(refresh).observe(root, { attributes: true, attributeFilter: ['data-ie-guard', 'data-ie-scheme', 'data-ie-theme', 'data-ie-request'] });
  if (document.body) refresh();
  else document.addEventListener('DOMContentLoaded', refresh);
  window.addEventListener('load', refresh);
})();
