# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/jehfjfk/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/jehfjfk/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar that prices pre-token protocols from the snapshot itself: implied value is TVL × a category-calibrated mcap/TVL multiple (median of live-token peers, market-median fallback) × clamped 7-day growth × tokenless-age maturity × a small chain-breadth bonus. The board covers all 40 watchlist protocols plus a 158-row early radar chosen by implied value, separates 24 live-token references, and gives every row a category-specific farm plan with dollar costs and durations. The dashboard is a static dark page with sortable columns, category and chain filters, a per-protocol breakdown that recomputes its own numbers, and a methodology section stating the formula, calibration table and limitations.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=mqcvq4ms&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
