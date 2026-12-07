const DEFAULTS = { enabled: true, bagSize: true, unknownCoins: true };
chrome.storage.sync.get(DEFAULTS, (v) => {
  for (const k of Object.keys(DEFAULTS)) {
    const el = document.getElementById(k);
    el.checked = v[k];
    el.addEventListener('change', () => chrome.storage.sync.set({ [k]: el.checked }));
  }
});
