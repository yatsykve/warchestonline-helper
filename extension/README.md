# Extension (v0.1)

Unpacked Chrome extension, no build step.

## Load it

1. Open `chrome://extensions`, turn on **Developer mode**.
2. **Load unpacked** and pick this `extension/` folder.
3. Log in to https://warchestonline.com/ and open a game (`/game/<id>`).

A small box in the bottom-right corner shows, per player, the coins in the bag, the hand, and any face-down discards. The toolbar popup has the on/off switches. After editing files, press the reload icon on the extension card, then refresh the game tab.

## How it works

- `content.js` runs only on `https://warchestonline.com/*`. On a `/game/<id>` page it sends `GET /api/game/<id>/state` every 3 s (the browser answers unchanged states with a cheap 304), and only when the state changed it asks `GET /api/player/<playerId>/units` for each player. Counts come from the length of `unitsInBag`, `unitsInHand`, `facedownUnits`. For the opponent the server hides coin types but still sends the rows, so the count is available.
- The tab's own session token is read from the page's `localStorage` for each request. It is never stored, logged or sent anywhere else.
- Only `GET` is used. Nothing is sent to any other server.
- The overlay lives in a Shadow DOM, so site styles do not affect it.
- `core.js` has the pure helpers (URL parsing, counting, change signature).

Details: see `../docs/`.
