# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/lrsx163/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/lrsx163/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Pre-token protocols, ranked by what their token would be worth if the record
stayed as it is. Built for the make.fun bounty
**Build the best token launch radar** (`token-radar-01`).

## What it is

`main.ts` reads the sealed DefiLlama snapshot (`/input/snapshot.json`), scores
every clean pre-token protocol with model `radar-4`, and writes:

- `board.json` — 198 ranked rows: the 40-protocol watchlist, plus every other
  clean pre-token protocol in the snapshot (158 more below and above the
  $50,000,000 floor). Wrapped, staked or bridged products, exchanges, and
  versioned pools are excluded from the board entirely
- `dashboard/` — a static page (no network): sortable, filterable board with
  a watchlist toggle and a chain filter, a top-three spotlight, a category
  peer-multiple table, a detail view for every protocol with its model
  breakdown, uncertainty interval and farm plan, and a separate live-token view
- `screenshots/` — the board, a detail view, and a filtered view
- `dossier.json` — the summary the judge reads

## The model (radar-4)

The multiple is not a guess: it is the median market-cap / TVL ratio of the
snapshot's own live-token protocols, computed at run time — by category
where the category has enough live peers, otherwise globally.

```
live ratio = mcap_usd / tvl_usd, kept only in [0.02, 2.00]
category peer multiple = median live ratio in the category, used when n >= 4
global peer multiple   = median of all 94 live ratios = 0.2046 (fallback)
implied = round(TVL x category peer multiple
        x growth multiplier (7-day change clamped -60%..120%, up at 0.6 weight, down at 1.0)
        x maturity multiplier (0.65 + age up to 4 years x 0.35)
        x breadth multiplier (+2% per extra chain, capped at +10%))
```

Category multiples in this snapshot (n >= 4):

| Category | Multiple | n | p25–p75 |
| --- | ---: | ---: | --- |
| Basis Trading | 0.4822 | 6 | 0.2307–0.9124 |
| Dexs | 0.2932 | 9 | 0.0682–1.4434 |
| Lending | 0.1505 | 10 | 0.0937–0.3983 |
| RWA | 0.2748 | 9 | 0.1399–0.4145 |
| Yield | 0.2561 | 8 | 0.1570–0.9999 |
| Yield Aggregator | 0.1510 | 4 | 0.0456–0.3085 |

Every multiple and quartile is rounded to 4 decimals once and the board is
scored with the rounded values, so the dashboard recomputation matches
`board.json` exactly. Each row also carries an uncertainty interval:
`TVL x p25` to `TVL x p75` with the same growth/maturity/breadth
multipliers (category quartiles when n >= 4, else the global quartiles
0.0698–0.8159). The interval is the interquartile range of comparable
live-token multiples, not a price promise.

Only the snapshot's own figures are used — TVL, 7-day growth, age, chains,
and the live peers' market caps. No protocol name is special-cased. A
protocol counts as pre-token when its record carries no token; that record
is not proof it has none.

Farm plans are derived from each row's own category, chains, TVL and age:
seven steps, each with a cost and a time, including a second-chain position
for multi-chain protocols and an exit plan. Step 2 carries a category risk
line (starting "Risk:") — for example liquidation risk for lending,
impermanent loss for Dexs, funding flips for basis trades.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Node 22.18 or later, standard library only. The program runs twice in the
grader's sandbox and must write the same bytes both times; it uses only the
snapshot's `as_of` date, never the clock.

## License

MIT. See `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=lrsx163&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
