// Runs only on https://warchestonline.com/* (see manifest.json).
// Read-only: it only sends GET requests to the site's own API, using the tab's existing session.
// The session token is read from the page's localStorage at request time and is never stored or logged.
//
// What it does: the site draws a number on your own bag icon, but not on the opponent's bag icon
// during a live game. This script reads the opponent's bag size from the API and draws that number
// on the opponent's bag icon, in the same place and style as the site draws yours.
(function () {
  'use strict';
  const { parseGameId, summarizeUnits, stateSignature, pickOpponent } = globalThis.WCH;

  const DEFAULTS = { enabled: true, bagSize: true };
  const POLL_MS = 3000;
  const BADGE_ATTR = 'data-wch-bag';
  let settings = { ...DEFAULTS };
  let lastGameId = null;
  let lastSignature = '';
  let oppBag = null; // number, or null when unknown / not applicable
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
    const wrappers = Array.from(document.querySelectorAll('.bag-wrapper')).filter((w) => w.querySelector('img.bag'));
    const targets = wrappers.filter((w) => !w.querySelector('.quantity-in-bag:not([' + BADGE_ATTR + '])'));
    // Exactly one bag without a number means "that is the opponent". Anything else (spectating,
    // both numbers shown, page not drawn yet): show nothing rather than guess.
    if (targets.length !== 1) {
      removeBadges();
      return;
    }
    const wrapper = targets[0];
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

  // ---------- polling ----------
  async function refresh() {
    if (busy || document.hidden) return;
    const gameId = parseGameId(location.pathname);
    if (!settings.enabled || !settings.bagSize || !gameId) {
      oppBag = null;
      lastGameId = null;
      lastSignature = '';
      applyBadge();
      return;
    }
    busy = true;
    try {
      if (gameId !== lastGameId) {
        lastGameId = gameId;
        lastSignature = '';
        oppBag = null;
      }
      const state = await apiGet('/game/' + gameId + '/state');
      if (state.state !== 'started') {
        // Not started yet, or finished (the site shows both bags in replays and ended games).
        oppBag = null;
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
      lastSignature = sig;
    } catch (e) {
      oppBag = null;
      lastSignature = '';
    } finally {
      busy = false;
      applyBadge();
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
    applyBadge();
  });

  // The site is a single-page app and Vue re-renders the board often: keep the badge in place.
  let scheduled = false;
  new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      applyBadge();
    }, 100);
  }).observe(document.documentElement, { childList: true, subtree: true });

  setInterval(refresh, POLL_MS);
})();
