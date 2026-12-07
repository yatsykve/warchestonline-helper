// Pure helpers. No DOM, no chrome.* APIs, so they are easy to test.
// Loaded before content.js and exposed as globalThis.WCH.
(function () {
  'use strict';

  // "/game/123" is a live or finished game page. "/game/123/replay/..." is a replay, which we ignore.
  function parseGameId(pathname) {
    const m = /^\/game\/(\d+)\/?$/.exec(pathname || '');
    return m ? m[1] : null;
  }

  // Counts for one player from the /api/player/:id/units response.
  // For the opponent the server sends rows with type === null: the counts are still usable.
  function summarizeUnits(resp) {
    const rows = (k) => (resp && Array.isArray(resp[k]) ? resp[k] : []);
    const bag = rows('unitsInBag');
    const hand = rows('unitsInHand');
    const facedown = rows('facedownUnits');
    const identified = bag.concat(hand, facedown).some((u) => u && u.type);
    return { bag: bag.length, hand: hand.length, facedown: facedown.length, identified };
  }

  // Cheap fingerprint of /api/game/:id/state, to fetch the units only when the game changed.
  function stateSignature(state) {
    if (!state) return '';
    const players = (state.players || []).map((p) => [p.id, p.turn, p.hasInitiative ? 1 : 0].join(':'));
    return [state.state, state.round, state.activePlayerId, state.updatedAt, players.join(',')].join('|');
  }

  // The opponent is the one player whose coin types are hidden while the other one's are visible.
  // Returns null if that is not exactly the case (for example when spectating).
  function pickOpponent(summaries) {
    if (!Array.isArray(summaries) || summaries.length !== 2) return null;
    const hidden = summaries.filter((s) => !s.identified);
    const visible = summaries.filter((s) => s.identified);
    return hidden.length === 1 && visible.length === 1 ? hidden[0] : null;
  }

  globalThis.WCH = { parseGameId, summarizeUnits, stateSignature, pickOpponent };
})();
