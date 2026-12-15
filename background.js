/* Service worker. Its only job: when the extension is installed or updated,
 * bring the saved state up to the current shape (see migrateState in core.js)
 * so themes saved by an older version keep working without opening a page. */
importScripts('core.js');

chrome.runtime.onInstalled.addListener(() => {
  self.IE_SKIN.loadState().catch((e) => console.warn('HubSpot Skin: migration failed', e));
});
