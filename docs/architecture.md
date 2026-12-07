# Extension architecture and data capture

## What we know about the site (checked 2026-12-07)

From the public HTML and JS bundle of <https://warchestonline.com/> (no login used):

- A single-page app: `<div id="app">` plus one ES-module bundle, `/static/index-<hash>.js`, built with **Vue 3 and Vuex**.
- **socket.io** for live updates, plus a **REST API** under `https://warchestonline.com/api`. The REST API returns the full game state, the action log and per-action snapshots. The app authenticates with a bearer token it keeps in `localStorage`.
- Details, endpoints and the per-coin state model are in [site-api.md](site-api.md). The headline: **the server already tracks every coin's zone** (`in_bag`, `in_hand`, `discarded_faceup`, `in_supply`, `eliminated`, `deployed`), and it redacts the opponent's hand identity in the state response.

What we **do not** know yet, and must measure in a live game: the real socket event names and payloads, whether live responses redact the opponent's bag and facedown coins the way the sample did, and whether the socket event is a full state push or a small "something changed" signal. See "Milestone 0".

## Capturing game data: options

### A. MAIN-world WebSocket wrapper (intercept the socket.io stream)

A content script declared with `"world": "MAIN"` and `"run_at": "document_start"` replaces `window.WebSocket` with a thin subclass before the site's code runs. It copies each incoming and outgoing frame to the extension through `window.postMessage`. socket.io frames are text like `42["event", {...}]`, easy to parse.

- Pros: sees every game event as the server sends it, in order. Works even if the UI changes. No scary permissions. Lets us build the tracker as an event-sourced state machine (replay a whole game).
- Cons: must be in place before the app opens its socket (so `document_start`, and a reload if the extension is installed mid-game). Event schema is unofficial and can change without notice. If engine.io starts on long polling and upgrades later, early events are in XHR, not WebSocket, so we may also need to wrap `XMLHttpRequest` or `fetch`. A mid-game join needs a state snapshot, which the stream alone may not give.

### B. Read the app's own state (Vuex store) from the MAIN world

Vue 3 exposes the app instance as `document.querySelector('#app').__vue_app__`, and the store is reachable through `.config.globalProperties.$store` (with `.subscribe(...)` for every mutation) from a MAIN-world script. (Vue 3 production builds do keep `__vue_app__`.)

- Pros: data is already parsed and normalized, a full snapshot is available at any moment (so mid-game install works), and the mutation stream gives change events.
- Cons: depends on the site's internal structure (Vue, Vuex, field names). It only has what the UI client keeps in state.

### F. Call the site's own REST API from the page (new, likely the best primary)

Because `GET /api/game/:id/state` returns the whole game with per-coin zones, a script can simply fetch it (same origin, same bearer token the page already uses) whenever something changes, and diff the result. Triggers: a tap on the socket (A) or a wrap of `fetch` to notice the page's own state fetches, so we never poll aggressively.

- Pros: simplest and sturdiest data source. Full snapshot on demand (mid-game install works). Clean JSON, no socket frame parsing. The server's own redaction applies, so we get only what the player is entitled to see.
- Cons: the extension reads the session token from `localStorage` (`warchest` key, `loginState.sessionId`) to authenticate, or has to piggyback on the page's own `fetch`. That token must never be stored, logged or sent anywhere. It is an unofficial API and can change. Extra requests add load on the site's server, so they must be rate limited and only run while a game tab is open. Be careful to use `GET` only.

### C. DOM parsing / MutationObserver in the isolated world

Read coins, discard piles and supply from the rendered page.

- Pros: the simplest permissions story, works with no page-context code.
- Cons: the weakest option. It only sees what is drawn (hidden zones are not in the DOM), animations and re-renders make it racy, and CSS or layout changes break it. Reconstructing history (what was played face-down, when a reshuffle happened) is unreliable. Good only as a last-resort fallback or for UI anchoring (where to place the overlay).

### D. `chrome.debugger` (DevTools protocol, `Network.webSocketFrameReceived`)

- Pros: sees all traffic with no page-context patch, and works for mid-game attach.
- Cons: shows the persistent "Chrome is being debugged" banner, needs the broad `debugger` permission, is a red flag in Chrome Web Store review, and only one debugger can attach per tab (conflicts with DevTools). **Reject** for a public extension. It is fine as a developer-only tool while we explore.

### E. `chrome.webRequest`

Cannot read WebSocket frames or response bodies. Not useful here except as a sanity check that the domain is loaded.

### Comparison

| | Data quality | Mid-game join | Fragility | Permissions / store risk | Effort |
|---|---|---|---|---|---|
| A. WS wrapper | Best (raw events) | No, unless snapshot is also available | Medium (event schema) | None extra | Medium |
| B. Vuex store | Good (normalized) | **Yes** | Medium-high (internals) | None extra | Low |
| F. REST state | Good (full state) | **Yes** | Medium (unofficial API) | None extra (reads page token) | **Low** |
| C. DOM | Poor | Partial | High | None | Low to start, high to keep working |
| D. debugger | Best | Yes | Low-medium | **High** | Medium |

### Recommendation

After looking at the real API, the order changes. Use **F as the primary source, with A as the change trigger**, and do not use D in the shipped extension.

- **F (REST state)** gives the whole picture on demand, so the tracker does not depend on understanding socket internals or on being installed before the game started.
- **A (socket tap)** is only used to know *when* to refetch ("something happened"), and as a source of events if the socket turns out to push full states. A wrap of `fetch` (the page's own state calls) is an alternative trigger.
- **B (Vuex)** is a fallback if the API changes or the token is hard to reuse.
- Keep all of these behind a `GameSource` interface that emits normalized game snapshots/events. The tracker only consumes those, so a broken source can be swapped without touching the tracker.
- C (DOM) only for overlay positioning.
- Ended games' snapshots (`/snapshots/:page`) are **unredacted replays**, which gives a free test corpus for the tracker with no live game needed.

Milestone 0 confirms F against a live game (does it redact the opponent's bag?) and picks the trigger.

## Extension layout (proposed)

```
manifest.json            MV3, host_permissions: https://warchestonline.com/*
src/
  background/            service worker: settings defaults, messaging hub (minimal)
  content/
    isolated.js          injects overlay UI, owns settings, talks to the worker
    main-world.js        world:"MAIN", document_start: WS wrapper + Vuex reader,
                         posts events to isolated.js via window.postMessage
  core/                  pure TypeScript, no browser APIs, unit-tested
    events.ts            normalized game event types
    zones.ts             per-player coin-zone state (see game-rules.md)
    baggraph.ts          bag/pool/probability calculations
  ui/                    overlay (shadow DOM so site CSS can't leak in)
  options/               settings page: per-feature toggles
docs/
```

Key choices:

- **Manifest permissions:** `host_permissions` and content-script `matches` only for `https://warchestonline.com/*`; `storage` for settings. No `<all_urls>`, no `tabs`, no `debugger`.
- **MAIN-world script messaging:** the script only posts plain JSON through `window.postMessage` with a fixed envelope and a source tag. The isolated script verifies `event.source === window` and the tag, and treats the payload as untrusted data.
- **Overlay:** a Shadow DOM root, so the site's styles do not affect it and ours do not affect the site. Draggable, collapsible, per-overlay toggle.
- **Settings:** a master switch plus one switch per feature, in `chrome.storage.sync`, read live (changing a toggle takes effect without a reload).
- **Core logic is pure and testable.** The tracker takes a list of events and returns zone state, so it can be tested with recorded games without a browser.
- **Build:** TypeScript with a small bundler (Vite or esbuild). To be decided at scaffolding time.

## Milestones

**Milestone 0 — Research spike (no tracker).** In a live game, check what `/state` and the socket contain for each side. Output: a short doc of event names and payloads, and a sample recorded game saved under `docs/samples/` with any personal data stripped. This answers the open question about hidden information and decides A versus B. Needs the user to play (or watch) one game with DevTools open, or a throwaway debug build of the extension that dumps frames to the console.

**Milestone 1 — Plain extension (the first deliverable).**
- MV3 manifest, matches `warchestonline.com` only.
- Detects the site is loaded and, when a game starts, shows a small overlay ("Game detected: <game id>").
- Master on/off toggle in a popup or options page.
- No game logic yet.
- Done when: loads unpacked, the overlay appears only on the site and only in a game, the toggle works.

**Milestone 2 — Capture and normalize.** The `GameSource` (A and/or B), logging normalized events in the overlay's debug panel.

**Milestone 3 — Bag size.** Implement the calculation in [bag-size.md](bag-size.md) as pure code in `core/`, test it against replay snapshots of finished games, then show each player's bag size in the overlay (own toggle). Step 2 (unknown-coin icons) follows only once this matches replay ground truth.

**Milestone 4 — Hardening and store prep.** Replay tests from recorded games, error states, privacy policy, store listing.

## Risks

- **Site changes** break capture. Mitigation: the `GameSource` interface, a visible "cannot read game" state, replay tests.
- **Hidden information in the stream.** If the server sends data the player should not see, the extension must discard it (fairness principle), and we should consider telling the site owner.
- **Unit effects** that move coins in non-standard ways (Warrior Priest and others, see game-rules.md) can make the tracker wrong. Mitigation: show a warning for units whose effects are not yet modeled, rather than a wrong count.
- **Chrome Web Store review** for reading another site's traffic. Mitigation: narrow permissions, single purpose, privacy policy, no remote code.
