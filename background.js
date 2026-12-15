/* Service worker. Two jobs:
 * 1. When the extension is installed or updated, bring the saved state up to
 *    the current shape (see migrateState in core.js) so themes saved by an
 *    older version keep working without opening a page.
 * 2. Paint the toolbar icon in the colours of the active template, so the
 *    icon shows which look is on (grey when the theme is switched off).
 *    The static PNGs in icons/ are what Chrome shows before this has run. */
importScripts('core.js');

const { STORAGE_KEY, normalizeTheme, loadState } = self.IE_SKIN;
const OFF = { panel: '#2a2d33', text: '#c9ccd3', accent: '#8a8f99', accent2: '#5d626c' };

function drawIcon(size, t) {
  const c = new OffscreenCanvas(size, size);
  const x = c.getContext('2d');
  x.scale(size / 128, size / 128); // drawn on a 128 grid, like icons/icon.svg
  const box = (px, py, w, h, r) => { x.beginPath(); x.roundRect(px, py, w, h, r); };
  const grad = x.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, t.accent); grad.addColorStop(1, t.accent2);

  x.fillStyle = t.panel; box(6, 6, 116, 116, 26); x.fill();
  x.strokeStyle = grad; x.lineWidth = size <= 16 ? 10 : 6; box(8, 8, 112, 112, 24); x.stroke();
  x.fillStyle = grad; box(26, 28, 76, 16, 7); x.fill();
  x.fillStyle = t.text;
  x.globalAlpha = 0.92; box(26, 54, 24, 46, 7); x.fill();
  x.globalAlpha = 0.4; box(58, 54, 44, 46, 7); x.fill();
  return x.getImageData(0, 0, size, size);
}

async function paintIcon(state) {
  try {
    if (!state) state = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY];
    const on = state && state.enabled !== false && state.active;
    const t = on ? normalizeTheme(state.active) : OFF;
    await chrome.action.setIcon({ imageData: { 16: drawIcon(16, t), 32: drawIcon(32, t), 48: drawIcon(48, t) } });
    await chrome.action.setTitle({ title: on ? `HubSpot Skin: ${t.name}` : 'HubSpot Skin (off)' });
  } catch (e) { /* the static icon stays */ }
}

chrome.runtime.onInstalled.addListener(() => {
  loadState().then((r) => paintIcon(r.state)).catch((e) => console.warn('HubSpot Skin: migration failed', e));
});
chrome.runtime.onStartup.addListener(() => { paintIcon(); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY]) paintIcon(changes[STORAGE_KEY].newValue);
});
