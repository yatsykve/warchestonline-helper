// Runs only on https://warchestonline.com/* (see manifest.json).
// Read-only: it only sends GET requests to the site's own API, using the tab's existing session.
// The session token is read from the page's localStorage at request time and is never stored or logged.
//
// Two helpers for a live game:
// 1. Bag size: the site draws a number on your own bag icon, but not on the opponent's. This script reads the
//    opponent's bag size from the API and draws it on the opponent's bag icon, in the site's style.
// 2. Unknown coins: icons of the unit types the opponent may be holding (hand + bag + face-down discards),
//    grouped by type with counts. Computed from public rows only (see core.js computeUnknown).
(function () {
  'use strict';
  const { parseGameId, summarizeUnits, stateSignature, pickOpponent, computeUnknown } = globalThis.WCH;

  const DEFAULTS = { enabled: true, bagSize: true, unknownCoins: true };
  const POLL_MS = 3000;
  const BADGE_ATTR = 'data-wch-bag';
  const PANEL_ATTR = 'data-wch-unknown';
  let settings = { ...DEFAULTS };
  let lastGameId = null;
  let lastSignature = '';
  let oppBag = null; // number, or null when unknown / not applicable
  let oppUnknown = null; // computeUnknown result, or null
  let unitTypesCache = { gameId: null, rows: null };
  let iconMap = null; // "archer.png" -> hashed asset url, read from the site's own bundle
  let iconPromise = null;
  let panelCollapsed = false;
  let busy = false;

  function authHeaders() {
    const h = { 'Content-Type': 'application/json' };
    try {
      const sid = JSON.parse(localStorage.getItem('warchest')).loginState.sessionId;
      if (sid) h.Authorization = 'Bearer ' + sid;
    } catch (e) {
      /* not logged in */
    }
    return h;
  }

  async function apiGet(path) {
    const r = await fetch('/api' + path, { method: 'GET', headers: authHeaders() });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  // Exactly one bag without a number of its own means "that is the opponent". Anything else (spectating,
  // both numbers shown, page not drawn yet) returns null: show nothing rather than guess.
  function findOpponentBagWrapper() {
    const wrappers = Array.from(document.querySelectorAll('.bag-wrapper')).filter((w) => w.querySelector('img.bag'));
    const targets = wrappers.filter((w) => !w.querySelector('.quantity-in-bag:not([' + BADGE_ATTR + '])'));
    return targets.length === 1 ? targets[0] : null;
  }

  // ---------- badge on the opponent's bag icon ----------
  function removeBadges() {
    document.querySelectorAll('[' + BADGE_ATTR + ']').forEach((el) => el.remove());
  }

  // The site renders <div class="bag-wrapper"> ... <img class="bag"> <span class="quantity-in-bag">N</span>.
  // In a live game the span exists only on your own bag. The wrapper without it is the opponent's.
  function applyBadge() {
    const active = settings.enabled && settings.bagSize && oppBag !== null && parseGameId(location.pathname);
    if (!active) {
      removeBadges();
      return;
    }
    const wrapper = findOpponentBagWrapper();
    if (!wrapper) {
      removeBadges();
      return;
    }
    const parent = wrapper.querySelector('.bag-content') || wrapper;
    let badge = wrapper.querySelector('[' + BADGE_ATTR + ']');
    if (!badge) {
      removeBadges();
      badge = document.createElement('span');
      badge.setAttribute(BADGE_ATTR, '1');
      badge.className = 'quantity-in-bag';
      // Vue scoped styles match on a data-v-* attribute. Copy it from the bag image so the site's own
      // CSS for .quantity-in-bag applies to our number too.
      const img = wrapper.querySelector('img.bag');
      for (const a of Array.from(img.attributes)) {
        if (a.name.indexOf('data-v-') === 0) badge.setAttribute(a.name, '');
      }
      parent.appendChild(badge);
    }
    const text = String(oppBag);
    if (badge.textContent !== text) badge.textContent = text;
  }

  // ---------- unknown coins panel ----------
  // Unit images are bundled with hashed file names ("/static/archer-AbC123.png"). The site's own bundle holds the
  // map "../assets/units/archer.png" -> variable -> url, so read that (a plain GET of the site's own script).
  function loadIcons() {
    if (iconPromise) return iconPromise;
    iconPromise = (async () => {
      const map = {};
      try {
        const src = Array.from(document.scripts)
          .map((s) => s.src)
          .find((u) => /\/static\/index-[^/]*\.js$/.test(u));
        if (!src) return map;
        const code = await (await fetch(src, { method: 'GET' })).text();
        const re = /"\.\.\/assets\/units\/([a-z0-9_]+\.png)":([A-Za-z_$][\w$]*)/g;
        const vars = {};
        let m;
        while ((m = re.exec(code))) vars[m[2]] = m[1];
        for (const v of Object.keys(vars)) {
          const e = v.replace(/\$/g, '\\$');
          const u = new RegExp('[,;\\s]' + e + '="(/static/[^"]+\\.png)"').exec(code);
          if (u) map[vars[v]] = u[1];
        }
      } catch (e) {
        /* fall back to text tiles */
      }
      iconMap = map;
      applyPanel();
      return map;
    })();
    return iconPromise;
  }

  function removePanel() {
    document.querySelectorAll('[' + PANEL_ATTR + ']').forEach((el) => el.remove());
  }

  function styleOnce() {
    if (document.getElementById('wch-style')) return;
    const st = document.createElement('style');
    st.id = 'wch-style';
    st.textContent =
      '.wch-panel{position:fixed;z-index:50;max-width:260px;padding:6px 8px;border-radius:8px;' +
      'background:rgba(30,30,34,.88);color:#eee;font:12px/1.3 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4)}' +
      '.wch-panel .wch-head{display:flex;justify-content:space-between;gap:8px;cursor:pointer;user-select:none;font-weight:600}' +
      '.wch-panel .wch-grid{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}' +
      '.wch-panel .wch-unit{position:relative;width:38px;height:38px;border-radius:50%;background:#555 center/cover no-repeat;' +
      'display:flex;align-items:center;justify-content:center;font-size:9px;text-align:center;overflow:hidden;border:1px solid #999}' +
      '.wch-panel .wch-count{position:absolute;right:-2px;bottom:-2px;min-width:16px;padding:0 3px;border-radius:8px;' +
      'background:#111;border:1px solid #ccc;font-weight:700;text-align:center;line-height:15px}' +
      '.wch-panel .wch-warn{margin-top:6px;color:#ffb74d}';
    document.head.appendChild(st);
  }

  function applyPanel() {
    const active = settings.enabled && settings.unknownCoins && oppUnknown && parseGameId(location.pathname);
    const wrapper = active ? findOpponentBagWrapper() : null;
    if (!wrapper) {
      removePanel();
      return;
    }
    styleOnce();
    let panel = document.querySelector('[' + PANEL_ATTR + ']');
    if (!panel) {
      panel = document.createElement('div');
      panel.setAttribute(PANEL_ATTR, '1');
      panel.className = 'wch-panel';
      document.body.appendChild(panel);
    }
    // Rebuild only when the content changed, so Vue re-renders don't make it flicker.
    const key = JSON.stringify([oppUnknown, panelCollapsed, iconMap ? 1 : 0]);
    if (panel.getAttribute('data-key') !== key) {
      panel.setAttribute('data-key', key);
      panel.textContent = '';
      const head = document.createElement('div');
      head.className = 'wch-head';
      head.title = 'Opponent coins you cannot see: hand + bag + face-down discards. Click to fold.';
      const a = document.createElement('span');
      a.textContent = 'Unknown coins';
      const b = document.createElement('span');
      b.textContent = oppUnknown.total + (panelCollapsed ? ' ▸' : ' ▾');
      head.append(a, b);
      head.addEventListener('click', () => {
        panelCollapsed = !panelCollapsed;
        applyPanel();
      });
      panel.appendChild(head);
      if (!panelCollapsed) {
        const grid = document.createElement('div');
        grid.className = 'wch-grid';
        for (const u of oppUnknown.units) {
          const tile = document.createElement('div');
          tile.className = 'wch-unit';
          tile.title = u.name + ' × ' + u.count;
          const url = iconMap && u.imageName && iconMap[u.imageName.toLowerCase()];
          if (url) tile.style.backgroundImage = 'url("' + url + '")';
          else tile.textContent = u.royal ? '♛' : u.name.slice(0, 8);
          const c = document.createElement('span');
          c.className = 'wch-count';
          c.textContent = String(u.count);
          tile.appendChild(c);
          grid.appendChild(tile);
        }
        panel.appendChild(grid);
        if (oppUnknown.warnings.length) {
          const w = document.createElement('div');
          w.className = 'wch-warn';
          w.textContent = '⚠ ' + oppUnknown.warnings.join(' / ');
          panel.appendChild(w);
        }
      }
    }
    // Sit just under the opponent's bag icon, kept on screen.
    const r = wrapper.getBoundingClientRect();
    const pw = panel.offsetWidth;
    const left = Math.max(4, Math.min(window.innerWidth - pw - 4, r.right - pw));
    const top = Math.min(window.innerHeight - panel.offsetHeight - 4, r.bottom + 6);
    panel.style.left = left + 'px';
    panel.style.top = Math.max(4, top) + 'px';
  }

  function applyAll() {
    applyBadge();
    applyPanel();
  }

  // ---------- polling ----------
  function wantsData() {
    return settings.enabled && (settings.bagSize || settings.unknownCoins);
  }

  async function refresh() {
    if (busy || document.hidden) return;
    const gameId = parseGameId(location.pathname);
    if (!wantsData() || !gameId) {
      oppBag = null;
      oppUnknown = null;
      lastGameId = null;
      lastSignature = '';
      applyAll();
      return;
    }
    busy = true;
    try {
      if (gameId !== lastGameId) {
        lastGameId = gameId;
        lastSignature = '';
        oppBag = null;
        oppUnknown = null;
      }
      const state = await apiGet('/game/' + gameId + '/state');
      if (state.state !== 'started') {
        // Not started yet, or finished (the site shows both bags in replays and ended games).
        oppBag = null;
        oppUnknown = null;
        lastSignature = '';
        return;
      }
      const sig = stateSignature(state);
      if (sig === lastSignature) return;
      const summaries = [];
      for (const p of state.players || []) {
        summaries.push({ id: p.id, ...summarizeUnits(await apiGet('/player/' + p.id + '/units')) });
      }
      const opp = pickOpponent(summaries);
      oppBag = opp ? opp.bag : null;
      oppUnknown = null;
      if (opp && settings.unknownCoins) {
        if (unitTypesCache.gameId !== gameId) {
          unitTypesCache = { gameId, rows: await apiGet('/game/' + gameId + '/unitTypes') };
        }
        oppUnknown = computeUnknown(state, unitTypesCache.rows, opp.id, opp.bag + opp.hand + opp.facedown);
        loadIcons();
      }
      lastSignature = sig;
    } catch (e) {
      oppBag = null;
      oppUnknown = null;
      lastSignature = '';
    } finally {
      busy = false;
      applyAll();
    }
  }

  // ---------- settings ----------
  chrome.storage.sync.get(DEFAULTS, (v) => {
    settings = { ...DEFAULTS, ...v };
    refresh();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const k of Object.keys(changes)) settings[k] = changes[k].newValue;
    lastSignature = '';
    refresh();
    applyAll();
  });

  // The site is a single-page app and Vue re-renders the board often: keep our elements in place.
  let scheduled = false;
  new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      applyAll();
    }, 100);
  }).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('resize', applyPanel);

  setInterval(refresh, POLL_MS);
})();
