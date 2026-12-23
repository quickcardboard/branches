# Orchard balance simulator

An abstract, fast model of the prototype's rules (no 3D, no real physics) for testing hands, items and the season curve.

- `game.js` - rules: twigs and capacity, sap breaths, hands, wasted-fruit penalty, approximate knocks, items.
- `run.js` - bots (`random`, `greedy`, `smart` = build-aware discards), seasons against the spirit offering, coin payout, shop policies.
- `analyze.js` - per-item impact under random buying.
- `curve.js` - compares season-target growth rates.

```bash
node run.js 300
node analyze.js 600
node curve.js
```

## v10

`node sim/v10.js [runs]` plays the satchel, pattern and flower-chain rules by loading `prototype/src/rules.js`, the same file the game is built from. Knocks between falling fruit are not modelled. The older scripts describe rules up to v9.
