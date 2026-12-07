# War Chest: rules relevant to bag tracking

Source: the official AEG rulebook (base game, 2-player rules), <https://alderac.com/wp-content/uploads/2025/03/WarChest_Rulebook.pdf>. This file only covers what matters for tracking coins. It is not a full rules summary. Items marked **VERIFY** are not confirmed by the base rulebook and must be checked against the online game.

## Components that matter

- Each player has a **bag**, one **Royal Coin**, and **Unit Coins**. Each unit type has a fixed number of coins (the supply is the unit's coin pile next to its unit card). Unit types in play are chosen per game (random deal or draft), so the set of types differs between games. **VERIFY** the coin count per type in the online version.
- The Royal Coin has no unit. It only does facedown actions (and the Royal Guard tactic).
- 2-player game only for now. Team and 4-player variants are out of scope.

## The zones a coin can be in

For one player, every coin they own is in exactly one of these places:

| Zone | Visible to opponent? | Notes |
|---|---|---|
| **Supply** | Yes (counts, per type) | Per-type piles. Recruiting takes from here. |
| **Bag** | No | Drawn from at random. |
| **Hand** | No | 3 coins drawn at round start. |
| **Discard pile, face-up** | Yes (type) | Stays face-up and visible until reshuffled into the bag. |
| **Discard pile, face-down** | No (count only) | Coins used for Claim Initiative, Recruit, Pass. Owner knows what they were. |
| **Board** | Yes | Coins stacked on a deployed unit. Bolstering adds coins to the stack. |
| **Box** | Yes (removed) | Out of the game for good. |

## Setup

- Each player puts **2 coins of each unit type in play plus the Royal Coin** into their bag.
- The remaining coins of each type form that player's supply.
- Control markers, initiative marker and board are not relevant to bag tracking.

## Round flow

1. **Draw:** each player draws 3 coins from their bag into their hand.
   - If the bag is empty when a draw is needed, **put the whole discard pile into the bag, shuffle, and keep drawing** until the hand has 3. This can happen in the middle of a draw, with some coins already drawn.
   - If a player has fewer than 3 coins total between hand and discard, they draw what they have and play fewer actions that round.
2. **Use coins:** starting with the initiative holder, players alternate using one coin at a time until both hands are empty. Each coin does one action.
3. The initiative marker decides who goes first next round and can be claimed once per round.

## What each action does to the coin zones

| Action | Coin played | Effect on zones |
|---|---|---|
| Deploy | Unit coin | Hand to board (new stack). |
| Bolster | Unit coin | Hand to board (added to existing stack). |
| Claim Initiative | Any coin, face-down | Hand to discard, face-down. |
| Recruit | Any coin, face-down | Hand to discard, face-down. **Plus** one coin of any type taken from supply, shown to the opponent, placed face-up in discard. |
| Pass | Any coin, face-down | Hand to discard, face-down. |
| Move / Control / Tactic | Matching unit coin | Hand to discard, face-up. |
| Attack | Matching unit coin | Hand to discard, face-up. The target loses **one coin from its stack, which goes to the box**, not to supply or discard. If it was the last coin, the unit is gone and can be redeployed later with another coin. |

Deploy and Bolster put the coin on the board, not in the discard pile. Coins on the board stay there until an attack sends them to the box, so a coin on the board is out of the bag for the rest of the game. **VERIFY** that no unit effect returns board coins to the player.

## Special unit effects to check

Some unit tactics or attributes change coin flow. These are the main risk for correct bag math and must be mapped when we know which units the site supports. **VERIFY** each against the unit card and observed game data:

- **Warrior Priest:** after controlling or attacking, the player draws a coin from the bag and must use it immediately (the rulebook FAQ says it can always be used, for example as a pass). That is a draw outside the normal round start.
- **Berserker:** consecutive maneuvers are paid by removing coins from the unit (to box), not by discarding more hand coins.
- **Footman:** may have two units on the board.
- Other tactics (Royal Guard, Ensign, Diplomat, Marshal, and the expansion units) may move, discard or remove coins in ways not covered above. The base rulebook unit cards are images, so these need reading from the cards or the site.

## The core invariant (why the bag is computable)

For each player and each unit type `t`, the number of coins of that type is fixed, and each coin is in exactly one zone:

```
total(t) = fixed number of coins of that type
total(t) = supply(t) + boxed(t) + board(t) + discard(t) + hand(t) + bag(t)
```

Everything except bag, hand and face-down discards is public. So for the **opponent's view**:

```
unseen(t) = total(t) - supply(t) - boxed(t) - board(t) - discardFaceUp(t)
unseen(t) = bag(t) + hand(t) + discardFaceDown(t)
```

The sizes of bag, hand and the face-down pile are known (we can count them), but how `unseen(t)` splits between them is not known exactly. That gives a **probability** for each type in the bag, and exact answers in many cases:

- **Right after a reshuffle**, the discard pile is empty, so `unseen = bag + hand` exactly.
- Face-down plays are always one of the player's types, and the Royal Coin can only be played face-down (a visible hint).
- Once a type's `unseen` count is 0, it is certainly not in the bag.

For the **player's own view** the facedown discards and hand are known to them, so the bag contents are an **exact** multiset: `bag(t) = unseen(t) - hand(t) - discardFaceDown(t)`.

So "always computable" is true for your own bag and for the opponent's bag-plus-hand-plus-facedown pool. A per-coin probability for the opponent's bag is the best we can do for them.

## Open questions about the online version

- Coin counts per unit type, and which sets (base, expansions) are supported.
- Whether the site's data stream includes facedown coin identity for the opponent. If it does, the overlay must **not** use it (see product-goals.md, fairness principle).
- Exact timing of the reshuffle events in the site's event log, since the tracker needs to detect a reshuffle to reset the face-up discard pile.
