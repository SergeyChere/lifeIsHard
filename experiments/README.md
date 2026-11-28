# Experiments

Headless runs of `engine.js` (no drawing), spread across CPU cores.

    node tools/sweep.cjs experiments/pairs.json experiments/pairs.csv   # play the games
    node tools/analyze.cjs experiments/pairs.csv                         # summarise

- `pairs.json` — the site defaults, every rule switched alone, and every pair of rules switched together
  (60 × 60 board, 1500 turns, 8 seeds, all five cultures with default traits). Rules that need food are
  dropped when food is off, so duplicates are removed (52 configurations, 416 games).
- Columns: `extinct`/`extinctTurn` (everyone died), `survivors` (cultures alive at the end), `topShare`
  (largest culture's share), `popMean`/`popCV` (population over the second half and its variation),
  `frozen` (board unchanged for 50+ turns), `desert` (share of land empty with no food), `meanVisits`
  (average soil memory r), `meanMat`, `meanBelly`, `meanAge`, `budded`.
