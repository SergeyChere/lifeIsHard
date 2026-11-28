// Defaults reproduce the original engine; soil forgiveness; culture traits; layout seeds.
// Run through tests/engine.test.cjs.
module.exports = (env) => {
const ok = env.ok;
const fs = require('fs'), vm = require('vm');
function load(path) {
  const ctx = {Math, Uint8Array, Uint16Array, Uint32Array, Float32Array, console};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path, 'utf8') + ';this.Colony=Colony;this.SIDE=SIDE;this.AREA=AREA;', ctx);
  return ctx;
}
const N = load(env.engine), O = load(env.original);
const {SIDE, AREA} = N;
const id = (x, y) => y * SIDE + x;

// identical to the original engine with forgiveness off (forgiveness only acts after 20 fallow turns)
// With food on, crowding no longer kills (2026-11-28), so only the food-off game still matches the original engine.
for (const flags of [{race:true,resources:false,migration:true},{race:false,resources:false,migration:false}]) {
  const a = new N.Colony(), b = new O.Colony();
  Object.assign(a, flags, {forgiveness:false}); Object.assign(b, flags);
  a.seed = b.seed = 123456789;
  for (let i = 0; i < AREA; i++) if ((i * 2654435761 >>> 0) % 7 === 0) { const c = 1 + (i % 2); a.paint(i, c); b.paint(i, c); }
  let same = true;
  for (let t = 0; t < 120 && same; t++) { a.step(); b.step(); same = a.board.join() === b.board.join() && a.food.join() === b.food.join() && a.visits.join() === b.visits.join(); }
  ok(same, `defaults reproduce the original engine for 120 turns ${JSON.stringify(flags)}`);
}

// forgiveness: one return is erased after 20 turns at full food
{
  const s = new N.Colony(); s.migration = false; const i = id(100,100);
  s.visits[i] = 2; s.depleted[i] = 1;
  for (let t = 0; t < 19; t++) s.step();
  ok(s.visits[i] === 2, 'no forgiveness before 20 fallow turns');
  s.step(); ok(s.visits[i] === 1, 'one return erased after 20 turns at full food');
  for (let t = 0; t < 20; t++) s.step(); ok(s.visits[i] === 0, 'second return erased after 20 more');
  for (let t = 0; t < 40; t++) s.step(); ok(s.visits[i] === 0, 'never below 0');
  const f = new N.Colony(); f.forgiveness = false; f.visits[i] = 2; for (let t = 0; t < 60; t++) f.step();
  ok(f.visits[i] === 2, 'forgiveness off: history kept');
  const g = new N.Colony(); g.visits[i] = 2; g.food[i] = 9; for (let t = 0; t < 20; t++) g.step();
  ok(g.visits[i] === 2, 'turns spent regrowing do not count as fallow');
}

// traits: maturity range per colour
{
  const s = new N.Colony(); s.traits[1] = {min:1, max:2, raid:true}; s.traits[2] = {min:8, max:10, raid:true};
  const r = new Set(), b = new Set();
  for (let k = 0; k < 300; k++) { s.clear(); s.paint(0,1); s.paint(5,2); r.add(s.clocks[0]); b.add(s.clocks[5]); }
  ok([...r].sort().join() === '1,2' && [...b].sort((x,y)=>x-y).join() === '8,9,10', 'per-colour maturity range');
}

// traits: peaceful colour never replaces enemies; raiding colour can
{
  let redTook = 0, blueTook = 0;
  // direct claim: red parent, only safe pair needs enemy sites
  for (const raid of [false, true]) {
    let took = 0;
    for (let k = 0; k < 40; k++) {
      const s = new N.Colony(); s.traits[1].raid = raid; s.migration = false;
      const p = id(100,100); s.paint(p,1); s.clocks[p] = 1;
      // block all empty neighbours by making them food-less & resting, except an opposite pair holding blue cells
      for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) { s.food[id(100+dx,100+dy)] = 0; s.ready[id(100+dx,100+dy)] = 1e6; }
      s.food[id(99,100)] = 5; s.paint(id(99,100),2); s.clocks[id(99,100)] = 200; s.food[id(101,100)] = 5; s.ready[id(101,100)] = 0;
      s.step();
      if (s.stats.enemy) took++;
    }
    if (raid) redTook = took; else blueTook = took;
  }
  ok(blueTook === 0 && redTook > 0, `raid off: never takes enemy land (0); raid on: does (${redTook}/40)`);
}

// layout seed fully reproduces a randomized start (board + clocks), any number of times
{
  const a = new N.Colony(), b = new N.Colony();
  a.randomize(424242); b.randomize(424242);
  ok(a.board.join() === b.board.join() && a.clocks.join() === b.clocks.join() && a.seed === b.seed && a.layout === 424242, 'same layout seed -> same start and race seed');
  b.randomize(424243); ok(a.board.join() !== b.board.join(), 'different layout seed -> different start');
  const t = new N.Colony(); t.traits[2] = {min:7,max:9,raid:true}; t.randomize(424242);
  ok(t.board.join() === a.board.join(), 'layout does not depend on maturity settings');
}
};
