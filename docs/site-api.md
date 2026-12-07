# warchestonline.com: what the client talks to (observed 2026-12-07)

Found by reading the public JS bundle and making read-only `GET` calls on one finished game with the owner's own session. No credentials or game data are stored in this repo. Everything here is unofficial and can change.

## Stack

- Single-page app, Vue 3 (the bundle uses `unmounted` / `beforeUnmount`) with Vuex. Bundle path is hashed: `/static/index-<hash>.js`.
- REST API at `https://warchestonline.com/api`, JSON, same origin as the site.
- Live updates over **socket.io**. The client emits `joinRoomChannel` with the game id when it opens a game, and re-fetches state when the socket reconnects (it polls the connection every 3 s).
- Auth: the app's own request helper reads `localStorage["warchest"]` (JSON), takes `loginState.sessionId`, and sends it as `Authorization: Bearer <sessionId>`. So a script running in the page can reuse the tab's session without any login of its own. The extension must never store, log or transmit that value.

## Endpoints seen (all `GET` unless noted)

| Path | What it returns |
|---|---|
| `/game/:id` | Game summary. |
| `/game/:id/state` | **Current state for the viewing user**: round, active player, initiative, both players, every coin ("unit") with its `state` and `position`. |
| `/game/:id/unitTypes` | The unit types in this game, per player (`type`, `name`, `quantity`, expansion flags). `quantity` was 5 for every type in the sample game. |
| `/game/:id/log` | Action log, newest first: `{id, label, color, snapshotId}`. Labels are plain text such as "X deploys a Pitch Thrower", "X recruits a Sapper", "X claims the initiative". |
| `/game/:id/snapshots/meta` | `{total, limit}`: number of snapshots and the page size (20). |
| `/game/:id/snapshots/:page` | Full game states, one per action, 20 per page, **page numbers start at 1** (0 returns "Invalid offset"). Used by the site's replay view. |
| `/game/:id/snapshot/last` | Timestamp of the last snapshot. |
| `/game/:id/decrees`, `/forts`, `/draftUnits` | Expansion mechanics and drafting. |
| `POST /game/:id/timeout`, `/game/command`, ... | Actions. **The extension never calls these.** |

## Coin ("unit") objects

Every physical coin is a separate row with a stable `id` and a `state`:

- Seen states: `in_supply`, `in_bag`, `in_hand`, `discarded_faceup`, `deployed`, `eliminated`, `in_reserve`.
- Other fields: `type`, `typeId`, `name`, `position` (hex like `"3,4"` when on the board), `parentUnitId` and `bolsterUnits` (stacks).
- `in_reserve` appeared for one player in a snapshot, probably the Royal Coin. **VERIFY.**

## Hidden information (the key finding)

In the **current-state** response for a finished game, the *opponent's* `in_hand` coin came back as `{"state":"in_hand","id":null,"type":null,...}`: the server withheld the identity. The viewer's own coins had full identity. In the same response there were no `in_bag` or facedown-discard rows listed for the opponent.

In the **snapshots** (replay) of the same finished game, both players' coins had full identities, including the opponent's bag and hand at round 1. That is expected for a replay of an ended game, but it means:

- Snapshots of an **ended** game are unredacted and are a perfect test corpus for the tracker.
- During a **live** game the same endpoints may or may not redact. **VERIFY in a live game before building anything on them.** The fairness principle in product-goals.md applies: the extension must never display anything the player could not know at a physical table. If a live request leaks the opponent's hand or bag, the extension ignores those fields and we should tell the site owner.

## What this means for the tracker

- The server already keeps per-coin zone state (`in_bag`, `in_hand`, `discarded_faceup`, `in_supply`, `eliminated`, `deployed`). For the **player's own coins** the bag contents are directly readable: it is the coins with state `in_bag`, if the live response includes them. **VERIFY.**
- For the **opponent**, the tracker still has to do the computation from game-rules.md: `unseen = total − supply − eliminated − deployed − faceup-discards`, plus counts.
- The action log gives a plain-text event stream that can be used to detect reshuffles, recruits and facedown plays without depending on socket internals.

## Live game check (2026-12-07, one game in progress, round 1, read-only)

- `GET /game/:id/state` works with the bearer token and returns **no `in_bag` rows at all** for either player. Hand coins are listed with `id`/`type` null for **both** players, including the viewer's own in this response. So bag size is not returned (as expected), but **the number of coins in each hand is**, and every supply/board/discard row is public.
- Supply counts were consistent with the rules: a player with 4 types ×5 coins and 2 types ×4 showed 10 and 12 supply coins at round 1 (the rest are in the bag and hand). Type quantities differ per type (4 or 5), so **always read `quantity` from `/unitTypes`**.
- A request without the bearer token gets `401`. The extension can only read what the logged-in tab can read.
- `/snapshots/1` returned `404` for the live game, so **per-action snapshots are only available for finished games** (replay). A mid-game install must rebuild history from `/log` (labels only) or from socket events. This needs checking against a game with a few moves played.
- The client code names these coin states: `in_bag`, `in_hand`, `in_supply`, `in_reserve`, `top_of_bag`, `recruited`, `discarded_facedown`, `discarded_faceup`, `deployed`, `eliminated`. `top_of_bag` suggests some units can reveal the top coin of the bag, which would be extra public information. **VERIFY.**
- **Open question for Milestone 0:** how the page learns the viewer's own hand (a different endpoint, or the socket push). That channel probably also decides how reliably we can learn what each side played face-down.

## Which units are in a game

`GET /game/:id/unitTypes` lists the unit types of both players (one row per type, with `playerId`, `name`, `type`, `quantity` and expansion flags). A game always has **4 unit types per player, 2 players**, so 8 rows. The extension reads this once per game to know which coin types exist, how many coins of each type there are (`quantity`, 4 or 5), and the icon (`imageName`) for the step 2 overlay. Each player's starting bag is therefore always 2 × 4 + 1 Royal Coin = **9 coins**.

## `GET /player/:playerId/units` (the page's own-bag source)

Returns `{ unitsInHand, unitsInBag, facedownUnits }`, three arrays of coin rows. Checked on a live game (round 1), read-only, with both player ids of that game:

- **Own player:** all three arrays are fully identified (`type` filled in). `unitsInBag` listed the 6 coins in the bag by type, `unitsInHand` the 3 hand coins including the Royal Coin (`ROYAL_COIN_<color>`).
- **Opponent player id:** the call succeeds, and the rows are present but **`type` is null**. `unitsInBag` had 6 rows, `unitsInHand` 3 rows, `facedownUnits` 0 rows. So the server withholds the opponent's coin **identities** but still reveals the **counts** of bag, hand and face-down discards.

Consequences:
- Bag size, hand size and face-down count of the opponent can be read directly, and the calculation in [bag-size.md](bag-size.md) becomes a **cross-check** instead of the only source. Keep the calculation anyway: it is needed for step 2 (which types are unknown) and it protects against the API changing.
- The viewer's own `/player/:id/units` response is **ground truth** for testing the bag-size calculation during a live game: the computed own-bag size and composition must equal `unitsInBag`.
- Open question: whether this count leak is intended by the site owner. It is bag size only, which is deducible from public information, so it fits the fairness principle in product-goals.md. Identities are never read for the opponent.

## Full `/game/:id/state` response: fields useful for the tracker

Top level (live game, round 1):

- `state` (`started` / `ended`), `round`, `activePlayerId`, `turnOrder`, `initiativeTakenRound`, `numOfPlayers` (always 2 for us), `winningScore` (6), `startedAt`/`updatedAt`. `round` and the initiative fields drive when draws and reshuffles happen.
- `players[]`: `id`, `teamId`, `turn` (action counter per player, 0 at start), `hasInitiative`, `timeLeft`, `user` (`username`, rating, `bot`/`ai` flags), `team` (`color`, `controlledBases`), and `units[]` (the coin rows).
- `settings`: variant flags that change the rules and the coin model: `altFootman`, `altLancer`, `altMarshal`, `altTrebuchet`, `mastery`, `blitz`, expansion flags (`nobility`, `siege`, `nightfall`, `shock`, `highSeas`, `champions`), `twoPlayersFullBoard`. **Use these to decide whether a game contains units the bag model does not cover yet** and show a warning.
- `timeLimit`, `blitz`, `ranked`, `draftType`, `poisonTokens`, `creator` are not needed.

Coin rows in `/state`:

- Supply rows are identified and public. Supply per type = `quantity − 2` at the start (quantity 5 gives 3, quantity 4 gives 2), which confirms 2 coins of each type start in the bag.
- Hand rows are hidden (`id`/`type` null) for everyone in this response. The identified hand comes from `/player/:id/units` instead.
- Bag rows are not listed here, only in `/player/:id/units`.

**Special coins outside normal circulation:** one player had a row in state `in_reserve`, type `DECOY_COIN_INFILTRATOR` (the Infiltrator's Decoy Coin from the Nightfall expansion). It is not in the bag, hand or supply, so the bag model must **ignore `in_reserve` coins** unless a unit effect brings them into play. **VERIFY** how the decoy enters the game and whether it can reach a bag or discard pile.

Coin rows in `/player/:id/units` (own player) carry more per-type data that is handy for step 2 icons and tooltips: `imageName`, `moveRange`, `attackRange`, `isRanged`, `maxDeployable`, `immuneVsUnbolstered`, `quantity`. The Royal Coin appears there as `ROYAL_COIN_WHITE` / `ROYAL_COIN_BLACK`, with a stable `id`, so it can be tracked like any coin.

The per-coin `id` is **stable across zones**, so for the viewer's own coins nothing needs to be computed, and for any coin the opponent plays face-up (deploy, discard) we learn its id and type from public rows.
