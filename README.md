# Token Radar — make.fun bounty entry

Pre-token protocols, ranked by what their token would be worth if the record
stayed as it is. Built for the make.fun bounty
**Build the best token launch radar** (`token-radar-01`).

## What it is

`main.ts` reads the sealed DefiLlama snapshot (`/input/snapshot.json`), scores
every pre-token protocol with model `radar-2`, and writes:

- `board.json` — 226 ranked rows (the 40-protocol watchlist, plus the 186
  highest-TVL rankable pre-token protocols below the $50,000,000 floor; the
  snapshot holds 342 strictly pre-token protocols, 210 below the floor, of
  which 15 exchanges and 9 versioned pools are not rankable)
- `dashboard/` — a static page (no network): sortable, filterable board, a
  detail view for every protocol with its model breakdown and farm plan, and a
  separate live-token view
- `screenshots/` — the board, a detail view, and a filtered view
- `dossier.json` — the summary the judge reads

## The model (radar-2)

```
implied = TVL × 0.25
        × growth multiplier (up: half weight, down: full weight, clamped -80%..200%)
        × maturity multiplier (0.55 + age up to 4 years × 0.45)
        × breadth multiplier (+2% per extra chain, capped at +10%)
```

Only the snapshot's own figures are used — TVL, 7-day growth, age, chains.
No protocol name is special-cased. A protocol counts as pre-token when its
record carries no token; that record is not proof it has none.

Farm plans are derived from each row's own category, chains, TVL and age:
five steps, each with a cost and a time.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Node 22.18 or later, standard library only. The program runs twice in the
grader's sandbox and must write the same bytes both times; it uses only the
snapshot's `as_of` date, never the clock.

## License

MIT. See `LICENSE`.
