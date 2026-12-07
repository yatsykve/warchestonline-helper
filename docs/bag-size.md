# Step 1: bag size per player

Goal (from the product owner): at any moment, show **how many coins are in each player's bag**, somewhere on the page. The server does not send bag size during a live match, and hides the opponent's hand identities. Step 2 (later) is showing icons of every coin type still unknown, see the end of this file.

Replays of finished games reveal both hands and bags, so they are our **ground truth** for testing the calculation.

## What is public in a live game

Per player, from `GET /api/game/:id/state` (see [site-api.md](site-api.md)):

- `in_supply` count per type, `eliminated` count, `deployed` coins (the board, with stacks), `discarded_faceup` coins.
- `in_hand` rows: for the opponent the identity is hidden but the **number of hand coins is visible**.
- The set of unit types and coins per type, from `/unitTypes` (plus 1 Royal Coin per player).
- The action log (`/log`), and snapshots that give state after each action.

Not public: bag contents and size, facedown discards (identity, and possibly their count). **VERIFY in a live game** which rows the opponent's response actually lists. In the finished sample, the opponent's rows added up to exactly all of their coins, with no bag or facedown-discard rows, because their bag was empty at the end.

## Idea

Let `C` = coins in circulation = `total − supply − eliminated − deployed`. Every circulating coin is in exactly one of: bag, hand, discard (face-up or face-down). The unknown split is bag versus discard. At the **start of a round** (all hands empty), `bag + discard = C`.

So we do not need to see the discard pile. We track `bag` with a small state machine that follows the rules:

```
start of game:          bag = 2 × 4 unit types + 1 Royal Coin = 9 coins     // always 4 types per player
                        // snapshot at round 1 showed 6 in bag + 3 in hand = 9 per player, matching
each draw of one coin:  if bag == 0: reshuffle first (see below)
                        bag -= 1, hand += 1
reshuffle (bag empty, need to draw):
                        bag = C_now − hand_now        // whole discard pile goes back in
```

`C_now` is recomputed from the public counts at the moment of the reshuffle, because it changes whenever a coin is deployed, recruited (+1 into circulation from supply) or eliminated. Coins deployed to the board leave circulation immediately (they never go to the discard pile). Recruited coins go from supply to the discard pile, so they raise `C` but not the bag until the next reshuffle.

Round start draws 3 coins per player (fewer if `C` is smaller). Each player's bag is tracked separately.

### Example (4 unit types, 9 coins per player at start)

1. Round 1: draw 3 → bag 6, hand 3. The player plays all three: say one deploys, two discard.
2. Round 2: draw 3 → bag 3, hand 3.
3. Round 3: draw 3 → bag 0, hand 3.
4. Round 4: need 3 but bag is 0 → reshuffle: `bag = C_now − 0`. If 1 coin is deployed and nothing else changed, `C = 8`, so bag 8, then draw 3 → bag 5.

The same function can start from any point if we are given a known bag size, which matters for a mid-game install (below).

## What the tracker needs from the data

- The **round number** and who has played how many coins, to know when draws happen. The state has `round`; the snapshot per action lets us replay the whole game in order, which is the most reliable way to get every draw and reshuffle exactly.
- Hand size per player, visible even for the opponent.

### Mid-game install (extension loaded after the game started)

Fetch `/snapshots/meta` and the snapshot pages (they are the page's own replay data, and for a game in progress the content must be checked for redaction, **VERIFY**) and replay from the start. If snapshots are not available for live games, fall back to the action log, which also covers the whole game. This makes the result independent of when the extension was installed.

## Things that can break the count

- **Unit effects that draw, discard, remove or move coins** (Warrior Priest draws an extra coin after acting, Berserker removes coins from its own stack, and the expansion units, see game-rules.md). Each one needs an explicit rule. Until it is modeled the overlay shows the count with a warning marker when a game includes an unmodeled unit.
- **Fewer than 3 coins available** in a round (rare, handled by "draw what you have").
- **Counting facedown plays and the in-play order.** The state-machine above avoids needing them, but if a bug appears it will most likely come from `C` changing mid-round. Compare against replay ground truth.
- **A player timing out, resigning or leaving** ends tracking for that game.

## Test plan

1. Pick a number of finished games (via the owner's match history) and fetch their snapshots (unredacted, so the real bag size is known after every action).
2. Run the bag-size calculation using **only the public fields** (hide in-bag and opponent-hand identities), and compare with the true `in_bag` count after every action.
3. The calculation must match 100% on games without unmodeled unit effects. Games with such units show exactly where the rules are missing.
4. Keep a handful of these snapshots (with names and ids stripped) as test fixtures.

## Step 2 (later): unknown coins

For the opponent, `unknown(t) = total(t) − supply(t) − eliminated(t) − deployed(t) − discardedFaceUp(t)` per unit type, which equals `bag(t) + hand(t) + faceDownDiscard(t)`. The overlay shows one icon per unknown coin type with its count, and the sizes of bag, hand and facedown pile (for example 2 in hand + 3 in bag + 2 facedown = 7 unknown). This follows the Board Game Arena style the owner referenced. The math is in [game-rules.md](game-rules.md).

Step 2 should not start until step 1 matches replay ground truth.

## Update: the server already returns counts

`GET /player/:playerId/units` (see [site-api.md](site-api.md)) returns `unitsInBag`, `unitsInHand` and `facedownUnits` rows for **both** players in a live game. For the opponent the coin types are null, but the number of rows is the bag, hand and face-down count. So:

- **Step 1 can read the bag size straight from the API.** The calculation above is kept as an independent check and as the base for step 2.
- **Ground truth for tests:** compare the calculation against the viewer's own `unitsInBag` after every action in live games, and against replay snapshots for finished games.
- **Step 2** is the part that really needs computation: the opponent's identities. `unknown(t) = total(t) − supply(t) − eliminated(t) − deployed(t) − discardedFaceUp(t)` covers bag, hand and face-down coins together, and the API's counts tell us how that pool is split in sizes.
