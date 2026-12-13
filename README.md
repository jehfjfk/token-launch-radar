# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/jehfjfk/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/jehfjfk/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**All 758 protocols accounted — 198 pre-token ranked by value if launched × peer token odds.** 758 in, 758 placed: 40 watchlist + 158 early radar ranked, 416 token-on-record, 144 set aside with named reasons. Every number below is held-out, recomputed on the page, and checked by the cover self-check strip.

| Evidence (held-out) | This board | Previous model | Flat ×0.25 |
|---|---|---|---|
| LOO median miss (128 live peers) | **×3.40** | ×3.46 | ×4.91 |
| Walk-forward miss, dated | **×2.73** | ×2.86 | ×4.14 |
| Walk-forward miss, all | **×3.75** (21.9% within 2×) | ×3.78 (18.8%) | ×5.19 |
| Peer token odds, LOO AUC / Brier (all 758) | **0.7977 / 0.1825** | 0.7970 / 0.1828 | base Brier 0.2476 |

Implied value = TVL × Huber hinge size-curve multiple (fitted on 128 live-token peers) × asymmetric clamped 7-day growth (downside priced harder, extra slope below −10%) × centred tokenless-age maturity × chain-breadth bonus from the second chain. Every term passed leave-one-out and walk-forward tests at its shipped weight; terms that failed were dropped, not kept. Peer odds (IRLS logistic, 46 leak-free features) turn conditional value into expected value beside bootstrap rank intervals. Every row carries a five-screen farm verdict (18 FARM / 121 THIN / 59 SKIP) and a category-specific plan with dollar costs, durations, gas break-even and net per active hour. The dashboard is a static dark page: sortable columns, category/chain filters, Ctrl+K search, pin-to-compare, CSV export, a what-if sandbox, per-protocol breakdowns that recompute their own numbers, and a methodology section with the formula, calibration and odds-calibration tables, the full 758 ledger, and limitations stated plainly.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=mqcvq4ms&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
