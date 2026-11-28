// Random games with random rules: after every turn the board must obey the laws of the game,
// the same seed must give the same game, and a saved moment must continue exactly like the original.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

for (const script of ['engine', 'timeline']) vm.runInThisContext(readFileSync(join(__dirname, '..', script + '.js'), 'utf8'));

const RULES = ['race', 'resources', 'migration', 'forgiveness', 'bellyOn', 'aging', 'selection', 'hueOn', 'budding', 'leap', 'wrap', 'gradual'];

function randomGame(seed) {
  const random = mulberry(seed), sim = new Colony();
  for (const rule of RULES) sim[rule] = random() < 0.6;
  for (let c = 1; c <= CULTURES; c++) {
    const min = 1 + Math.floor(random() * 6);
    sim.traits[c] = {min, max: Math.min(10, min + Math.floor(random() * 4)), raid: random() < 0.7,
      belly: Math.floor(random() * (BELLY_MAX + 1)), life: 10 * (2 + Math.floor(random() * 14))};
  }
  if (random() < 0.5) sim.setLand(Math.floor(random() * 1e9));
  const cultures = [1, 2, 3, 4, 5].filter(() => random() < 0.7);
  sim.randomize(Math.floor(random() * 1e9), cultures.length ? cultures : [1, 2]);
  sim.everHue = sim.hueOn;
  return {sim, random};
}

function checkLaws(sim, where) {
  const problems = [];
  for (let i = 0; i < AREA && problems.length < 5; i++) {
    const c = sim.board[i];
    if (c > CULTURES) problems.push(`site ${i}: unknown culture ${c}`);
    if (sim.cap[i] > CAPACITY) problems.push(`site ${i}: capacity ${sim.cap[i]} over ${CAPACITY}`);
    if (sim.food[i] > sim.cap[i]) problems.push(`site ${i}: food ${sim.food[i]} over capacity ${sim.cap[i]}`);
    if (!c) {
      if (sim.clocks[i] || sim.belly[i] || sim.age[i] || sim.gMat[i] || sim.gBelly[i] || sim.ate[i] || sim.hue[i])
        problems.push(`empty site ${i} still carries a cell's data`);
      continue;
    }
    if (sim.gMat[i] < 1 || sim.gMat[i] > 10) problems.push(`site ${i}: maturity gene ${sim.gMat[i]}`);
    if (sim.hue[i] >= 360) problems.push(`site ${i}: shade ${sim.hue[i]}`);
    if (!sim.hueOn && sim.hue[i] !== BASE_HUE[c] && !sim.everHue) problems.push(`site ${i}: shade ${sim.hue[i]} drifted with Color evolution off`);
    if (sim.gBelly[i] > BELLY_MAX) problems.push(`site ${i}: belly gene ${sim.gBelly[i]}`);
    if (sim.clocks[i] > 10) problems.push(`site ${i}: clock ${sim.clocks[i]}`);
    if (sim.bellyOn && sim.resources && sim.belly[i] > sim.bellyCap(i)) problems.push(`site ${i}: belly ${sim.belly[i]} over its size`);
    if (sim.aging && sim.age[i] >= sim.lifespan(c, sim.gMat[i])) problems.push(`site ${i}: alive past its lifespan`);
  }
  assert.deepEqual(problems, [], where + '\n  ' + problems.join('\n  '));
}

test('the laws hold after every turn of 24 random games', () => {
  for (let seed = 1; seed <= 24; seed++) {
    const {sim, random} = randomGame(seed);
    checkLaws(sim, `game ${seed}, start`);
    for (let turn = 1; turn <= 120; turn++) {
      sim.step();
      checkLaws(sim, `game ${seed}, turn ${turn}`);
      if (random() < 0.05) { // the Hand of God: a few cells placed or erased by hand
        for (let k = 0; k < 20; k++) sim.paint(Math.floor(random() * AREA), Math.floor(random() * (CULTURES + 1)));
      }
      if (random() < 0.03) { const rule = RULES[Math.floor(random() * RULES.length)]; sim[rule] = !sim[rule]; } // a rule switched mid-run
      if (sim.hueOn) sim.everHue = true;
    }
  }
});

test('the same seed and rules give exactly the same game', () => {
  for (const seed of [3, 11, 19]) {
    const a = randomGame(seed).sim, b = randomGame(seed).sim;
    for (let t = 0; t < 150; t++) { a.step(); b.step(); }
    for (const key of SITE_ARRAYS) assert.deepEqual(a[key], b[key], `game ${seed}: ${key}`);
  }
});

test('a saved moment continues exactly like the game it was taken from', () => {
  for (const seed of [5, 13, 21]) {
    const {sim} = randomGame(seed);
    for (let t = 0; t < 70; t++) sim.step();
    const copy = restoreCheckpoint(checkpoint(sim));
    for (let t = 0; t < 80; t++) { sim.step(); copy.step(); }
    for (const key of SITE_ARRAYS) {
      if (key === 'ready') assert.deepEqual(copy.ready.map(r => r > copy.season ? r : 0), sim.ready.map(r => r > sim.season ? r : 0), `game ${seed}: pending rest`);
      else assert.deepEqual(copy[key], sim[key], `game ${seed}: ${key}`);
    }
  }
});

test('nothing happens on an empty board except the soil recovering', () => {
  const sim = new Colony();
  for (let t = 0; t < 50; t++) sim.step();
  assert.equal(sim.board.some(Boolean), false);
  assert.ok(sim.food.every((f, i) => f === sim.cap[i]));
});

test('small boards: any size from 10 to 200 plays by the same laws', () => {
  try {
    for (const size of [10, 30, 70]) {
      const sim = new Colony();
      sim.wrap = false; // the shared grid may still be a torus from an earlier random game
      sim.resize(size);
      assert.equal(SIDE, size); assert.equal(AREA, size * size); assert.equal(sim.board.length, size * size);
      assert.equal(neighbors[0].length, 3, 'a corner has 3 neighbours');
      assert.equal(neighbors[size + 1].length, 8, 'an inner site has 8 neighbours');
      for (const seed of [1, 2, 3]) {
        const {sim: game, random} = randomGame(seed * 7 + size);
        assert.equal(game.board.length, size * size);
        for (let turn = 1; turn <= 80; turn++) {
          game.step(); checkLaws(game, `${size} x ${size}, game ${seed}, turn ${turn}`);
          if (random() < 0.05) for (let k = 0; k < 5; k++) game.paint(Math.floor(random() * AREA), 1 + Math.floor(random() * CULTURES));
        }
        const copy = restoreCheckpoint(checkpoint(game));
        for (let t = 0; t < 20; t++) { game.step(); copy.step(); }
        assert.deepEqual(copy.board, game.board, `${size} x ${size}: a saved moment continues exactly`);
      }
      const land = new Colony(); land.setLand(42);
      assert.ok(land.cap.some(c => c === 0) && land.cap.some(c => c === CAPACITY), `${size} x ${size}: varied land still has barren and rich sites`);
    }
    const back = new Colony(); back.resize(200);
    assert.equal(AREA, 40000);
    assert.throws(() => { const a = new Colony(); a.resize(5); if (SIDE !== MIN_SIDE) throw new Error('clamped'); throw new Error('ok'); }, /ok/, 'sizes below 10 are raised to 10');
  } finally { setSide(200); }
});
