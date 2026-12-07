# Product goals

## What it is

A Chrome extension (Manifest V3) that adds optional helpers on top of <https://warchestonline.com/>. The first helper is a **bag tracker**: it shows what can be deduced about the coins still in each player's bag. See [game-rules.md](game-rules.md) for the math.

## Principles

1. **Domain-locked.** The extension does nothing outside `warchestonline.com`. Host permissions and content-script matches name only that domain.
2. **No login of its own.** It works inside the tab's existing game session. It stores no credentials, makes no account, and calls no backend of ours.
3. **Everything toggleable.** Each feature and each overlay has its own on/off switch, with a master switch. Settings are saved with `chrome.storage.sync`.
4. **Fair play: public information only.** The tracker uses only what a player at a physical table could see or deduce: board, supply, face-up discards, recruits, counts, their own hand. If the site's data stream ever carries hidden information (the opponent's hand, facedown coin identities), the extension must ignore it. This is both an ethics point and a Chrome Web Store and site-owner relations point.
5. **Read-only.** It never sends game actions, clicks for the player, or modifies game traffic.
6. **Private.** No analytics or telemetry by default. Nothing leaves the browser. Game data is kept in memory and cleared when the game ends or the tab closes.
7. **Resilient.** The site can change. When the extension cannot read the game state, the overlay says so plainly and shows nothing instead of wrong numbers.

## Non-goals (for now)

- Move suggestions, AI play, or automation of any kind.
- Support for other sites, such as Board Game Arena or Tabletopia.
- Team and 4-player games.
- A backend or accounts.

## Feature list

| # | Feature | Notes |
|---|---|---|
| 0 | Detect site, detect game start, show a minimal overlay | First milestone. No game logic. |
| 1 | **Bag size** per player, shown on the page at any moment (see [bag-size.md](bag-size.md)) | First real feature. Validated against replay ground truth. |
| 1b | Unknown-coin icons: opponent hand + bag + facedown discards, by unit type | Step 2, only after bag size matches replays. |
| 2 | Discard/supply/board summary panel | Falls out of the tracker's state. |
| 3 | Reshuffle and "bag will refill" indicator | Small add-on. |
| 4 | Post-game export of the tracked history | Optional, local file only. |

## Distribution

Developed unpacked from this repo. Later public on the Chrome Web Store. That means: minimum permissions, a clear privacy policy, a single-purpose description, no remote code, and a store listing that says it is an unofficial fan project. Contacting the site owner before a public release is a good idea, since the extension reads their game traffic.

## Open questions for the product owner

- Is the site owner aware of and fine with this? Do they have an API policy?
- Should the overlay be allowed in rated/tournament games? A site-level "disable helpers" signal would be a courtesy to respect if the owner offers one.
- Supported unit sets (base game only at first, or the expansions too)?
