# Extension (v0.2)

Unpacked Chrome extension, no build step.

## Load it

1. Open `chrome://extensions`, turn on **Developer mode**.
2. **Load unpacked** and pick this `extension/` folder.
3. Log in to https://warchestonline.com/ and open a live game (`/game/<id>`).

The site draws a number on your own bag icon but not on the opponent's during a live game. The extension draws the **opponent's bag count on the opponent's bag icon**, in the same spot and style. The toolbar popup has the on/off switches. After editing files, press the reload icon on the extension card, then refresh the game tab.

## How it works

- `content.js` runs only on `https://warchestonline.com/*`. On a `/game/<id>` page it sends `GET /api/game/<id>/state` every 3 s (the browser answers unchanged states with a cheap 304), and only when the state changed it asks `GET /api/player/<playerId>/units` for both players. The opponent is the player whose coin types are hidden. Their bag size is the number of `unitsInBag` rows: the server hides the types but still sends the rows.
- The badge is a `<span class="quantity-in-bag">` added to the bag icon that has no number of its own. It copies the bag image's Vue `data-v-*` attribute, so the site's own CSS styles it exactly like your number. A MutationObserver puts it back after the site re-renders.
- It shows nothing when it is not sure: replay and ended games (the site already shows both bags), spectating (can't tell whose bag is whose), or when the page isn't drawn yet.
- The tab's own session token is read from the page's `localStorage` for each request. It is never stored, logged or sent anywhere else.
- Only `GET` is used. Nothing is sent to any other server.
- `core.js` has the pure helpers (URL parsing, counting, change signature, opponent pick).

If the site changes its markup (`.bag-wrapper`, `img.bag`, `.quantity-in-bag`), the badge stops appearing rather than showing something wrong. Details: see `../docs/`.

## Unknown coins panel (v0.2)

A small card under the opponent's bag icon lists the unit types the opponent may be holding **unseen** (hand + bag + face-down discards), as coin icons with counts, plus the Royal Coin. Click its header to fold it. It has its own switch in the popup.

- Per type: `unknown = quantity (from /game/:id/unitTypes) - coins in_supply - deployed - discarded_faceup - eliminated` of that player, all public rows of `/game/:id/state`. Coins `in_reserve` (the Decoy Coin) are ignored.
- The total must equal the opponent's bag + hand + face-down count from `/player/:id/units`. If not (a unit effect the math does not cover, or a type missing from the unit list), the panel shows a warning line.
- Icons: the site's images have hashed file names, so the script reads the site's own JS bundle (one plain `GET`) to find `archer.png` -> `/static/archer-<hash>.png`. If that fails, the tiles show the unit name.
- Only the opponent's public rows and counts are used. No hidden identities are read or shown.
