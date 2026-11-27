const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

for (const script of ['engine', 'timeline']) {
  vm.runInThisContext(readFileSync(join(__dirname, '..', script + '.js'), 'utf8'));
}

// A rest deadline that has already passed acts exactly like 0, and checkpoints store it as 0.
const pending = sim => sim.ready.map(r => r > sim.season ? r : 0);

function assertSame(actual, expected) {
  for (const key of SITE_ARRAYS) if (key !== 'ready') assert.deepEqual(actual[key], expected[key], key);
  assert.deepEqual(pending(actual), pending(expected), 'ready (pending rest)');
  for (const key of ['turn', 'seed', 'season', 'landSeed', 'layout', 'traits', 'stats', ...RULE_FLAGS])
    assert.deepEqual(actual[key], expected[key], key);
}

const seek = (history, turn) => history.seek(turn, () => Promise.resolve(), () => false);

test('checkpoint encoding preserves uniform, sparse, dense and high-bit fields', () => {
  const sim = new Colony(), random = mulberry(83);
  for (const key of SITE_ARRAYS) {
    for (let i = 0; i < AREA; i++) {
      const pattern = Math.floor(i / 256) % 8;
      sim[key][i] = [0, 255, 0xffffffff, random() * 2 ** 32,
        i % 3 ? 0xffffffff : 0, i % 253 ? 212 : 40, i % 11, 100 + (i * 7919) % 97][pattern];
    }
  }
  assertSame(restoreCheckpoint(checkpoint(sim)), sim);
});

test('land is stored as its seed and rebuilt exactly; a mismatching map is stored in full', () => {
  const sim = new Colony(); sim.setLand(1234); sim.randomize(55, [1, 2, 3]);
  const point = checkpoint(sim);
  assert.equal(point.ownCap, false);
  assertSame(restoreCheckpoint(point), sim);
  sim.cap[17] = 3;
  const odd = checkpoint(sim);
  assert.equal(odd.ownCap, true);
  assertSame(restoreCheckpoint(odd), sim);
});

test('a dense checkpoint stays far below the raw state', () => {
  const sim = new Colony(); sim.bellyOn = sim.aging = sim.selection = true; sim.setLand(1);
  sim.randomize(404, [1, 2, 3, 4, 5]);
  for (let t = 0; t < 300; t++) sim.step();
  const raw = SITE_ARRAYS.reduce((sum, key) => sum + sim[key].byteLength, 0);
  assert.ok(checkpoint(sim).bytes.length < raw / 4, `checkpoint ${checkpoint(sim).bytes.length} of ${raw} bytes`);
});

test('seek, replay and branch stay exact after thinning and mid-run edits', async () => {
  const sim = new Colony(), reference = new Colony(), history = new TurnHistory(4, 600000);
  for (const game of [sim, reference]) game.randomize(91, [1, 2, 3, 4, 5]);
  history.reset(sim);
  const edits = new Map([
    [0, [{type:'rule', key:'aging', value:true}]],
    [4, [{type:'rule', key:'resources', value:false}, {type:'rule', key:'resources', value:true}]],
    [10, [{type:'land', seed:93}, {type:'traits', culture:2, value:{min:2,max:5,raid:false,belly:1,life:70}}]],
    [32, [{type:'rule', key:'race', value:false}]],
    [60, [{type:'land', seed:null}]]
  ]);
  const turns = new Set([0, 3, 4, 9, 10, 32, 59, 60, 63, 80, 110]), states = new Map();
  for (let turn = 0; turn <= 110; turn++) {
    if (turn) { history.advance(sim); reference.step(); }
    for (const event of edits.get(turn) || []) {
      history.edit(sim, event);
      applyDecision(reference, event);
    }
    if (turns.has(turn)) states.set(turn, checkpoint(reference));
  }
  assert.ok(history.stride > 4 && history.bytes <= history.budget);
  for (const [turn, state] of states) assertSame(await seek(history, turn), restoreCheckpoint(state));
  const replay = await seek(history, 3);
  while (replay.turn < 110) history.advance(replay);
  assertSame(replay, reference);

  const past = await seek(history, 9), branch = restoreCheckpoint(states.get(9));
  const event = {type:'rule', key:'migration', value:false};
  history.edit(past, event); applyDecision(branch, event);
  assert.equal(history.last, 9);
  await assert.rejects(seek(history, 10), RangeError);
  for (let i = 0; i < 65; i++) { history.advance(past); branch.step(); }
  assertSame(await seek(history, 74), branch);
});

test('Hand of God: cells drawn mid-run replay exactly and branch the future', async () => {
  const sim = new Colony(), reference = new Colony(), history = new TurnHistory(4, 600000);
  for (const game of [sim, reference]) game.randomize(77, [1, 2, 3]);
  history.reset(sim);
  const hands = new Map([
    [7, {type:'paint', cells:[[100 * SIDE + 100, 5], [100 * SIDE + 101, 5], [5, 4]]}],
    [21, {type:'paint', cells:[[100 * SIDE + 100, 0], [50 * SIDE + 50, 2]]}]
  ]);
  const states = new Map();
  for (let turn = 0; turn <= 60; turn++) {
    if (turn) { history.advance(sim); reference.step(); }
    const event = hands.get(turn);
    if (event) {
      for (const [i, c] of event.cells) sim.paint(i, c);  // drawn by hand first, as the page does
      history.edit(sim, event, true);
      applyDecision(reference, event);
    }
    states.set(turn, checkpoint(reference));
  }
  assertSame(sim, reference);
  for (const turn of [6, 7, 8, 20, 21, 22, 45, 60]) assertSame(await seek(history, turn), restoreCheckpoint(states.get(turn)));
  assert.deepEqual(history.handTurns(), [7, 21]);
  // a new hand in the past replaces the future after it
  const past = await seek(history, 15), branch = restoreCheckpoint(states.get(15));
  const event = {type:'paint', cells:[[120 * SIDE + 30, 1]]};
  for (const [i, c] of event.cells) past.paint(i, c);
  history.edit(past, event, true); applyDecision(branch, event);
  assert.equal(history.last, 15);
  assert.deepEqual(history.handTurns(), [7, 15]);
  for (let i = 0; i < 20; i++) { history.advance(past); branch.step(); }
  assertSame(await seek(history, 35), branch);
});
