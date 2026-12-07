// Runs only on https://warchestonline.com/* (see manifest.json).
// Read-only: it only sends GET requests to the site's own API, using the tab's existing session.
// The session token is read from the page's localStorage at request time and is never stored or logged.
(function () {
  'use strict';
  const { parseGameId, summarizeUnits, stateSignature } = globalThis.WCH;

  const DEFAULTS = { enabled: true, bagSize: true };
  const POLL_MS = 3000;
  let settings = { ...DEFAULTS };
  let host = null; // overlay host element
  let body = null; // overlay content element
  let lastGameId = null;
  let lastSignature = '';
  let lastRows = null;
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

  // ---------- overlay ----------
  function ensureOverlay() {
    if (host) return;
    host = document.createElement('div');
    host.id = 'wch-overlay-host';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML =
      '<style>' +
      ':host{all:initial}' +
      '.box{position:fixed;right:12px;bottom:12px;z-index:2147483647;font:13px/1.4 system-ui,sans-serif;' +
      'background:rgba(20,22,28,.92);color:#eee;border:1px solid #555;border-radius:8px;padding:8px 10px;min-width:170px}' +
      '.t{font-weight:600;margin-bottom:4px;color:#9ecbff}' +
      '.row{display:flex;justify-content:space-between;gap:12px}' +
      '.n{font-weight:600}.me{color:#9f9}.msg{color:#bbb;font-style:italic}' +
      '</style><div class="box"><div class="t">Bag size</div><div class="b"></div></div>';
    body = root.querySelector('.b');
    document.documentElement.appendChild(host);
  }

  function removeOverlay() {
    if (host) host.remove();
    host = body = null;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function render(rows, message) {
    ensureOverlay();
    if (message) {
      body.innerHTML = '<div class="msg">' + esc(message) + '</div>';
      return;
    }
    body.innerHTML = rows
      .map(
        (r) =>
          '<div class="row"><span class="' + (r.me ? 'me' : '') + '">' + esc(r.name) + (r.me ? ' (you)' : '') +
          '</span><span>bag <span class="n">' + r.bag + '</span> · hand ' + r.hand +
          (r.facedown ? ' · facedown ' + r.facedown : '') + '</span></div>'
      )
      .join('');
  }

  // ---------- polling ----------
  async function refresh() {
    if (busy || document.hidden) return;
    const gameId = parseGameId(location.pathname);
    if (!settings.enabled || !settings.bagSize) {
      removeOverlay();
      lastGameId = null;
      return;
    }
    if (!gameId) {
      lastGameId = null;
      render(null, 'No game detected');
      return;
    }
    busy = true;
    try {
      if (gameId !== lastGameId) {
        lastGameId = gameId;
        lastSignature = '';
        lastRows = null;
      }
      const state = await apiGet('/game/' + gameId + '/state');
      if (state.state !== 'started' && state.state !== 'ended') {
        render(null, 'Waiting for the game to start');
        return;
      }
      const sig = stateSignature(state);
      if (sig === lastSignature && lastRows) {
        render(lastRows);
        return;
      }
      const rows = [];
      for (const p of state.players || []) {
        const s = summarizeUnits(await apiGet('/player/' + p.id + '/units'));
        rows.push({ name: (p.user && p.user.username) || 'Player', me: s.identified, bag: s.bag, hand: s.hand, facedown: s.facedown });
      }
      lastSignature = sig;
      lastRows = rows;
      render(rows);
    } catch (e) {
      render(null, 'Cannot read game data (' + e.message + ')');
    } finally {
      busy = false;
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
  });

  // The site is a single-page app, so poll the URL and the game state.
  setInterval(refresh, POLL_MS);
})();
