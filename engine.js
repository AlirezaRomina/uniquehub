/* HubSpot Skin: palette engine (runs in the page's own JS world).
 *
 * HubSpot's colors come from two places: design tokens (CSS custom
 * properties) and plain literals inside generated styled-components CSS.
 * This script rewrites both. It scans every stylesheet rule that sets a
 * color, builds a recolored override rule with the same selector, and
 * injects those overrides. It also hooks CSSStyleSheet.insertRule so rules
 * HubSpot creates later (when you open a new view) are recolored on the fly.
 *
 * It knows nothing about templates. bridge.js hands it a ready-made config
 * (see toEngineConfig in core.js): the palette used for recoloring, the
 * data-ie-* attributes to put on <html>, the --ie-* variables, and the
 * active template's own theme.css text. Layout styling lives in theme.css.
 */
(() => {
  'use strict';
  if (window.__ieSkin) return;

  const LS_CONFIG = 'ie-skin-config';
  const CONFIG_VERSION = 2; // configs written by older versions are ignored until bridge.js replaces them
  const HEX = /^#[0-9a-f]{6}$/i;
  const PALETTE_KEYS = ['canvas', 'panel', 'text', 'accent', 'danger', 'success', 'shell', 'shellText'];

  const root = document.documentElement;
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

  /* ---------------------------- color utils --------------------------- */
  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length <= 4) h = h.split('').map((c) => c + c).join('');
    const c = { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
    if (h.length === 8) c.a = parseInt(h.slice(6, 8), 16) / 255;
    return c;
  }
  function hslToRgb({ h, s, l }) {
    if (s === 0) { const v = l * 255; return { r: v, g: v, b: v, a: 1 }; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = (t) => {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return { r: f(h + 1 / 3) * 255, g: f(h) * 255, b: f(h - 1 / 3) * 255, a: 1 };
  }
  function rgbToHsl({ r, g, b }) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return { h, s, l };
  }
  function parseAny(str) {
    str = str.trim().toLowerCase();
    if (str === 'white') return { r: 255, g: 255, b: 255, a: 1 };
    if (str === 'black') return { r: 0, g: 0, b: 0, a: 1 };
    if (str[0] === '#') return hexToRgb(str);
    const m = str.match(/^(rgba?|hsla?)\(\s*([\d.]+)(deg)?[\s,]+([\d.]+)%?[\s,]+([\d.]+)%?(?:[\s,/]+([\d.]+%?))?\s*\)$/);
    if (!m) return null;
    let a = 1;
    if (m[6] !== undefined) a = m[6].endsWith('%') ? parseFloat(m[6]) / 100 : parseFloat(m[6]);
    if (m[1][0] === 'r') return { r: +m[2], g: +m[4], b: +m[5], a };
    const c = hslToRgb({ h: (+m[2] % 360) / 360, s: +m[4] / 100, l: +m[5] / 100 });
    c.a = a;
    return c;
  }
  function toCss(c) {
    const r = Math.round(clamp(c.r, 0, 255)), g = Math.round(clamp(c.g, 0, 255)), b = Math.round(clamp(c.b, 0, 255));
    if (c.a >= 0.999) return '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('');
    return `rgba(${r},${g},${b},${+c.a.toFixed(3)})`;
  }
  const mix = (a, b, t) => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: 1 });

  /* ---------------------------- palette state ------------------------- */
  let P = null, pc = null; // palette + its parsed colors
  let paletteKey = '';     // what the last full recolor was built from
  function setPalette(cfg) {
    for (const k of PALETTE_KEYS) if (!HEX.test(cfg[k])) return false;
    P = cfg;
    pc = {
      panel: hexToRgb(P.panel), text: hexToRgb(P.text), accent: hexToRgb(P.accent),
      shellLo: hexToRgb(P.shell), shellHi: hexToRgb(P.shellText),
    };
    pc.accentHsl = rgbToHsl(pc.accent);
    pc.dangerHsl = rgbToHsl(hexToRgb(P.danger));
    pc.successHsl = rgbToHsl(hexToRgb(P.success));
    pc.danger = hexToRgb(P.danger); pc.success = hexToRgb(P.success);
    return true;
  }

  /* ---------------------------- color mapping ------------------------- */
  // ctx: the property or custom-property name the color belongs to
  function mapColor(ctx, c) {
    const hsl = rgbToHsl(c);
    const spread = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
    const neutral = spread < 45 || hsl.s < 0.1 || hsl.l > 0.93 || hsl.l < 0.08;
    let out;

    if (neutral) {
      const t = (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255; // 0 black .. 1 white
      if (/global-shell/.test(ctx)) out = mix(pc.shellLo, pc.shellHi, t);
      else if (P.dark) out = mix(pc.panel, pc.text, 1 - t);
      else out = mix(pc.text, pc.panel, t);
    } else {
      const hue = hsl.h * 360;
      const brandish = (hue >= 8 && hue <= 30 && hsl.s > 0.65) || /brand|link/.test(ctx);
      // HubSpot's orange becomes the accent; its reds and greens (errors,
      // success, online status) become the theme's danger and success colors.
      let target = null, targetRgb = null;
      if (brandish && !/tag|badge|ribbon|alert|danger|caution|warning/.test(ctx)) { target = pc.accentHsl; targetRgb = pc.accent; }
      else if (hsl.s > 0.4 && (hue >= 345 || hue < 8)) { target = pc.dangerHsl; targetRgb = pc.danger; }
      else if (hsl.s > 0.35 && hue >= 95 && hue <= 180) { target = pc.successHsl; targetRgb = pc.success; }
      if (target) {
        if (hsl.l > 0.72) {
          out = mix(pc.panel, targetRgb, P.dark ? 0.22 : 0.14);
        } else {
          const a = target;
          let l = a.l + (0.5 - hsl.l) * 0.5;
          if (P.dark && /text|link|icon|border/.test(ctx)) l = clamp(a.l + (0.4 - hsl.l) * 0.6, 0.55, 0.9);
          out = hslToRgb({ h: a.h, s: a.s, l: clamp(l, 0.08, 0.95) });
        }
      } else if (P.dark) {
        out = hslToRgb({ h: hsl.h, s: hsl.s * 0.9, l: clamp(0.1 + 0.8 * (1 - hsl.l), 0.08, 0.92) });
      } else {
        return null;
      }
    }
    out.a = c.a;
    return out;
  }

  /* ----------------------- stylesheet rewriting ----------------------- */
  const COLOR_PROPS = new Set([
    'color', 'background-color', 'background-image', 'fill', 'stroke', 'caret-color',
    'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
    'border-block-start-color', 'border-block-end-color', 'border-inline-start-color', 'border-inline-end-color',
    'outline-color', 'text-decoration-color', '-webkit-text-fill-color', 'column-rule-color',
    'scrollbar-color', 'accent-color',
  ]);
  const COLOR_RE = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![0-9a-z_-])|rgba?\([^)]*\)|hsla?\([^)]*\)|(?<![\w-])(?:white|black)(?![\w-])/gi;
  const HAS_COLOR = /#[0-9a-f]{3}|rgb|hsl|white|black/i;

  function recolorValue(ctx, value) {
    return value.replace(COLOR_RE, (m) => {
      const c = parseAny(m);
      if (!c || c.a < 0.01) return m;
      const o = mapColor(ctx, c);
      return o ? toCss(o) : m;
    });
  }

  function ruleOverride(rule) {
    const st = rule.style;
    let d = '';
    for (let i = 0; i < st.length; i++) {
      const p = st[i];
      const isVar = p.charCodeAt(0) === 45 && p.charCodeAt(1) === 45;
      if (p === 'font-family' || (isVar && /font-family/.test(p) && !/icon|mono|code/.test(p))) {
        if (!P.fontStack) continue; // keep HubSpot's own font
        const fv = st.getPropertyValue(p);
        if (/lexend/i.test(fv) || isVar) d += p + ':' + P.fontStack + '!important;';
        continue;
      }
      if (!isVar && !COLOR_PROPS.has(p)) continue;
      const v = st.getPropertyValue(p);
      if (!v || v.indexOf('var(') > -1 || v.indexOf('url(') > -1 || !HAS_COLOR.test(v)) continue;
      if (isVar && !/^\s*(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\))\s*$/i.test(v)) continue; // only plain color tokens
      const nv = recolorValue(p, v);
      if (nv !== v) d += p + ':' + nv + '!important;';
    }
    return d ? rule.selectorText + '{' + d + '}' : '';
  }

  function rulesToCss(rules) {
    let out = '';
    for (let i = 0; i < rules.length; i++) {
      const r = rules[i];
      if (r.selectorText !== undefined && r.style) {
        out += ruleOverride(r);
      } else if (r.cssRules && r.cssRules.length) {
        const inner = rulesToCss(r.cssRules);
        if (!inner) continue;
        let head = '';
        if (r.media) head = '@media ' + r.media.mediaText;
        else if (r.conditionText !== undefined && r.type === 12) head = '@supports ' + r.conditionText;
        else if (r.containerQuery !== undefined) head = '@container ' + (r.containerName ? r.containerName + ' ' : '') + r.containerQuery;
        else if (r.name !== undefined && !r.keyText) head = '@layer ' + r.name;
        if (head) out += head + '{' + inner + '}';
      }
    }
    return out;
  }

  /* ---------------------------- injection ----------------------------- */
  let bulkEl = null, dynEl = null, varsEl = null, tplEl = null;
  const isOurs = (sheet) => !!(sheet && sheet.ownerNode && sheet.ownerNode.id && sheet.ownerNode.id.indexOf('ie-skin') === 0);

  function ensureEls() {
    const make = (id) => { const el = document.createElement('style'); el.id = id; return el; };
    if (!varsEl) varsEl = make('ie-skin-vars'); // --ie-* variables
    if (!bulkEl) bulkEl = make('ie-skin-bulk'); // recolored copies of HubSpot's rules
    if (!dynEl) dynEl = make('ie-skin-dyn');    // same, for rules HubSpot adds later
    if (!tplEl) tplEl = make('ie-skin-tpl');    // the active template's own theme.css
    for (const el of [varsEl, bulkEl, dynEl, tplEl]) if (!el.isConnected) root.appendChild(el);
  }

  /* Note: a few HubSpot stylesheets come from its CDN (static.hsappstatic.net)
   * and are cross-origin, so they are skipped. That's deliberate: one of them
   * holds the dark top-bar scope, and recoloring it wipes out the top bar. */

  function scanAll() {
    ensureEls();
    let css = '';
    for (const sheet of document.styleSheets) {
      if (isOurs(sheet) || sheet.disabled) continue;
      let rules;
      try { rules = sheet.cssRules; } catch (e) { continue; } // cross-origin, see note above
      css += rulesToCss(rules);
    }
    bulkEl.textContent = css;
    // clear dynamic rules; they were folded into the scan above
    const ds = dynEl.sheet;
    if (ds) while (ds.cssRules.length) ds.deleteRule(0);
  }

  /* hook insertRule so rules created after load are recolored too */
  const origInsert = CSSStyleSheet.prototype.insertRule;
  CSSStyleSheet.prototype.insertRule = function (text, index) {
    const res = origInsert.call(this, text, index);
    if (P && !isOurs(this)) {
      try {
        const rule = this.cssRules[res];
        const css = rulesToCss([rule]);
        if (css && dynEl && dynEl.sheet) origInsert.call(dynEl.sheet, css, dynEl.sheet.cssRules.length);
      } catch (e) { /* never break the page */ }
    }
    return res;
  };

  /* ------------------------------ lifecycle --------------------------- */
  const flag = (name, on) => { if (on) root.setAttribute(name, ''); else root.removeAttribute(name); };

  // every data-ie-* attribute on <html> is ours, except the request counter
  function clearAttrs(keep) {
    for (const a of Array.from(root.attributes)) {
      if (a.name.indexOf('data-ie-') === 0 && a.name !== 'data-ie-request' && !(keep && a.name in keep && keep[a.name] !== null)) root.removeAttribute(a.name);
    }
  }

  function apply(cfg) {
    if (!cfg || cfg.v !== CONFIG_VERSION) return; // nothing usable yet, bridge.js will send one
    if (cfg.off || !cfg.attrs || !setPalette(cfg)) {
      clearAttrs();
      for (const el of [varsEl, bulkEl, tplEl]) if (el) el.textContent = '';
      if (dynEl && dynEl.sheet) while (dynEl.sheet.cssRules.length) dynEl.sheet.deleteRule(0);
      P = null; paletteKey = '';
      return;
    }
    ensureEls();
    clearAttrs(cfg.attrs);
    for (const name in cfg.attrs) {
      const v = cfg.attrs[name];
      if (name.indexOf('data-ie-') === 0 && v !== null && root.getAttribute(name) !== String(v)) root.setAttribute(name, String(v));
    }
    flag('data-ie-frame', window !== window.top); // embedded frames keep a transparent page background
    const vars = 'html[data-ie-theme]{' + String(cfg.vars || '') + '}';
    if (varsEl.textContent !== vars) varsEl.textContent = vars;
    const tpl = String(cfg.css || '');
    if (tplEl.textContent !== tpl) tplEl.textContent = tpl;
    // Recoloring every stylesheet is the expensive part, so it only reruns
    // when a color, the mode or the font changed (not for radius, gap, effects).
    const key = PALETTE_KEYS.map((k) => cfg[k]).join() + '|' + !!cfg.dark + '|' + cfg.fontStack;
    if (key !== paletteKey) { paletteKey = key; scanAll(); }
  }

  function readConfig() {
    try { return JSON.parse(localStorage.getItem(LS_CONFIG)); } catch (e) { return null; }
  }

  let timer = null;
  const rescanSoon = (ms) => { clearTimeout(timer); timer = setTimeout(() => { if (P) scanAll(); }, ms || 300); };

  // stylesheets from <link> tags: recolor as soon as each one loads
  document.addEventListener('load', (e) => {
    if (e.target && e.target.tagName === 'LINK' && P) rescanSoon(30);
  }, true);
  document.addEventListener('DOMContentLoaded', () => rescanSoon(100));
  window.addEventListener('load', () => rescanSoon(400));

  // bridge.js stores the theme in localStorage, then bumps data-ie-request
  let lastReq = null;
  new MutationObserver(() => {
    const v = root.getAttribute('data-ie-request');
    if (v && v !== lastReq) { lastReq = v; apply(readConfig()); }
  }).observe(root, { attributes: true, attributeFilter: ['data-ie-request'] });

  window.__ieSkin = { apply, rescan: scanAll };
  apply(readConfig());
})();
