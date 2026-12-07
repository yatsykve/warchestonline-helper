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

  // Step 2: which coins can the opponent still be holding unseen (hand + bag + face-down discards)?
  // unknown(type) = quantity - (in_supply + deployed + discarded_faceup + eliminated), all public rows.
  // Coins in_reserve (e.g. the Decoy Coin) are outside circulation and ignored.
  // `pool` is bag + hand + face-down count of the opponent (from the units API): the unknown coins must add up to it.
  // `warnings` is non-empty whenever the math does not cover the game, so the UI can say so.
  const PUBLIC_STATES = ['in_supply', 'deployed', 'discarded_faceup', 'recruited', 'eliminated'];
  const isRoyal = (t) => typeof t === 'string' && t.indexOf('ROYAL_COIN') === 0;

  function computeUnknown(state, unitTypes, oppPlayerId, pool) {
    const warnings = [];
    const player = ((state && state.players) || []).find((p) => p.id === oppPlayerId);
    if (!player) return null;
    const rows = Array.isArray(unitTypes) ? unitTypes : [];
    let mine = rows.filter((u) => u.playerId === oppPlayerId);
    if (!mine.length && player.teamId != null) mine = rows.filter((u) => u.playerId === player.teamId);
    if (!mine.length) return null;

    const seen = {};
    for (const u of player.units || []) {
      if (u && u.type && PUBLIC_STATES.indexOf(u.state) >= 0) seen[u.type] = (seen[u.type] || 0) + 1;
    }
    const types = [];
    const known = new Set();
    for (const t of mine) {
      if (isRoyal(t.type) || known.has(t.type)) continue;
      known.add(t.type);
      types.push({ type: t.type, name: t.name || t.type, imageName: t.imageName || null, total: Number(t.quantity) || 0 });
    }
    // The Royal Coin: one per player, it may not be listed in /unitTypes.
    const royalRow = mine.find((t) => isRoyal(t.type)) || (player.units || []).find((u) => u && isRoyal(u.type));
    const royalType = royalRow ? royalRow.type : 'ROYAL_COIN';
    types.push({ type: royalType, name: 'Royal Coin', imageName: null, total: 1, royal: true });
    known.add(royalType);

    const stray = Object.keys(seen).filter((k) => !known.has(k) && !/^DECOY_COIN/.test(k));
    if (stray.length) warnings.push('Coin types missing from the unit list: ' + stray.join(', '));

    let sum = 0;
    const units = [];
    for (const t of types) {
      const n = t.total - (seen[t.type] || 0);
      if (n < 0) warnings.push(t.name + ': more coins visible than exist');
      const count = Math.max(0, n);
      sum += count;
      if (count > 0) units.push({ ...t, count });
    }
    if (typeof pool === 'number' && sum !== pool) {
      warnings.push('Unknown coins (' + sum + ') differ from bag + hand + face-down (' + pool + '): a unit effect is not covered');
    }
    units.sort((a, b) => (a.royal ? 1 : 0) - (b.royal ? 1 : 0) || b.count - a.count || a.name.localeCompare(b.name));
    return { units, total: sum, warnings };
  }

  globalThis.WCH = { parseGameId, summarizeUnits, stateSignature, pickOpponent, computeUnknown };
})();
