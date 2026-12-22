# BotArena — replayable sealed-bid duel arena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/shincanx/botarena-replayable-ed4b19/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/shincanx/botarena-replayable-ed4b19/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two autonomous bots duel over 30 sealed-bid delivery orders. Every duel is
deterministic: the same seed and the same two bots always produce exactly the
same duel log, stamped with a short hash you can verify on replay or import.

Bounty: https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b

## Open the app

No build step, no network requests. Serve `game/` with any static server:

```sh
node serve.ts        # then open http://localhost:8417
# or: python3 -m http.server -d game 8417
```

(ES modules need http:// — opening `game/index.html` by double-click will not
load them in Chrome.)

## The duel

- Exactly 30 delivery orders; each needs 1–5 capacity units, ceiling 8–28 points.
- Each bot starts each playing with 24 capacity units; cost is 3 points per unit.
- Both bots submit one hidden integer bid, or pass. A bid is valid only above
  cost, at most the ceiling, with enough capacity left.
- Lowest valid bid wins; seat A wins equal bids (fixed, shown in the app).
  An order with no valid bid goes to nobody.
- The winner spends the capacity and earns bid − cost.
- The same order sequence is played twice with seats swapped; higher total
  wins, equal totals draw.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play / pause / step forward and
   back order by order with both bids, winner, capacity and running score.
2. **Replay** — reopen any duel from its seed, scrub every order, read why
   each order was won or lost; seed and duel-log hash are shown large.
3. **Leaderboard** — round-robin of all 6 built-in bots (each pair, both seat
   orders, seeds 11/42/137) with W/D/L, league points (3/1) and average score.
4. **Version comparison** — bot v1.0 vs v2.0 against the same three opponents
   on the same seeds: score delta, per-opponent table, and every order whose
   result changed.
5. **Developer** — the bot interface, plus JSON export/import of a full duel
   log (import re-verifies the hash; tampered logs are rejected).

Built-in bots: Sprint (volume), Marge (margin), Taktik (capacity-adaptive),
Zufall-fix (seeded pseudo-random), Sparsam (capacity hoarder), Spiegel
(undercuts the opponent's average revealed bid) — all deterministic.

## Bot interface / add a bot

A bot is a JavaScript object in `game/src/bots.js` with a `bid(state)`
function. It sees only the visible state and returns an integer bid or
`null` to pass:

```js
{
  id: 'my-bot', name: 'MyBot', version: '1.0',
  color: '#ffffff', blurb: 'What it does.',
  bid(state) {
    // state: { orderIndex, ordersLeft, size, ceiling, cost,
    //          capacityLeft, myScore, history, random }
    if (state.capacityLeft < state.size) return null;
    return state.cost + 2; // must be > cost and ≤ ceiling
  },
}
```

Add it to the `BOTS` array and it appears in the arena, replay and
leaderboard. `state.random` is a seeded stream, so keep bots deterministic:
never use `Math.random` or the clock.

Engine API (`game/src/engine.js`): `runDuel(botA, botB, seed)`,
`exportDuelLogJson(log)`, `importDuelLogJson(text)`,
`verifyDeterminism(botA, botB, seed, hash)`, `explainOrder(event, names)`.

## Tests

```sh
node tests/engine-test.mjs   # 18 checks: rules, seats swapped, determinism, log round-trip
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes game/, screenshots/, dossier.json
```

MIT licensed. No libraries; plain HTML/CSS/ES modules.
