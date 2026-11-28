# Tests

The site needs no install. The tests need Node.js 21 or newer.

| Command | What it checks | Time |
| --- | --- | --- |
| `npm test` | Engine rules, invariants of random games, turn history | about 2 minutes |
| `npm run test:ui` | The real page in Chromium, every feature end to end | about 10 minutes |
| `npm run test:all` | Both | |

Before the first browser run:

```
npm install
npx playwright install chromium
```

To use an installed Chrome instead of Playwright's Chromium, set `CHROME_PATH`, for example
`CHROME_PATH=/usr/bin/google-chrome npm run test:ui`.

## What is covered

**Engine** (`engine.test.cjs`, modules in `rules/`)
- Culture by clear local majority (ties keep the culture), overcrowding at 4 or more neighbours.
- Maturity in the culture's range, division into two safe sites, opposite pairs first, at the edges too.
- Racing for space: shuffled claims, waiting claims with racing off, allies protected with food on, raids per culture.
- Food: shared, at most 10, 1 per turn; land eaten empty rests 10, 11, 12 turns as it is resettled; forgiveness.
- Migration to safe land, preferring vacant then richer sites; no migration when it is off.
- Bellies and their upkeep, old age tied to maturity, selection with mutations, varied land.
- Cells placed by hand anywhere, without adding rest to dead land.
- New color (colour evolution, hidden in the page for now, code kept): shade distance round the wheel, the majority rule on shades, drift by 3-degree steps,
  kinship within 30 degrees deciding protection and raids, assimilation, migrants keeping their shade.
- With the optional rules off and two cultures, the engine still reproduces the original one
  (`fixtures/engine-original.js`) turn for turn.

**Invariants** (`invariants.test.cjs`): boards of 10, 30, 70 and 200 sites a side; 24 random games with random rules, cultures, land, rule switches and
cells placed by hand, checked after every turn: food never over capacity, no cell data left on empty land,
genes and bellies in range, no cell alive past its lifespan. The same seed gives the same game, and a saved
moment continues exactly like the original.

**Turn history** (`timeline.test.cjs`): compact snapshots that restore exactly, land stored as its seed,
seeking, replaying and branching after thinning and edits, Hand of God replays.

**Browser** (`ui/ui.test.cjs`, scripts in `ui/scripts/`): drawing with the mouse, Randomize, Run, Pause, Step,
Restart, New race, speeds ×1 to ×100 giving the same game, charts and table, rules switched mid-run, soil view,
zoom and panning, Inspect, shared links, turn history, Hand of God, culture settings, frozen settings,
info icons, board sizes from 10 × 10 to 200 × 200, the empty-board guard, painting on exhausted land, New color with its colour river and colour groups, no console errors, at 1440 and 1024 pixels wide.
