# Extension (v0.1)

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
