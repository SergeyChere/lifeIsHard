// Core rules: majority, crowding, maturity, race, food, soil memory, migration, randomize.
// Run through tests/engine.test.cjs.
module.exports = (env) => {
const ok = env.ok;
const fs = require('fs'), vm = require('vm');
const ctx = {Math, Uint8Array, Uint16Array, Uint32Array, Float32Array, console};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(env.engine, 'utf8') + ';this.Colony=Colony;this.SIDE=SIDE;this.AREA=AREA;this.outcome2=(c,r,b)=>{const t=new Uint8Array(8);t[1]=r;t[2]=b;return outcome(c,t,0)};', ctx);
const {Colony, SIDE, AREA} = ctx, outcome = ctx.outcome2;
const id = (x, y) => y * SIDE + x;
const fresh = (o = {}) => { const s = new Colony(); Object.assign(s, o); return s; };
const pop = s => s.board.reduce((a, v) => a + (v ? 1 : 0), 0);

// 1. outcome
ok(outcome(1, 4, 0) === 0 && outcome(2, 2, 2) === 0, 'four or more neighbours -> death');
ok(outcome(1, 0, 1) === 1, 'tie keeps colour (red, 0R 1B)');
ok(outcome(1, 0, 2) === 2, 'local majority incl. self flips red->blue (0R 2B)');
ok(outcome(2, 1, 0) === 2 && outcome(2, 2, 0) === 1, 'blue: tie keeps, majority flips');

// 2. maturity 3..6 and division, incl. at edge/corner
{
  const s = fresh(); s.resources = false;
  const clocks = new Set();
  for (let k = 0; k < 500; k++) { s.clear(); s.paint(id(100,100), 1); clocks.add(s.clocks[id(100,100)]); }
  ok([...clocks].sort().join() === '3,4,5,6', 'maturity clocks are 3..6');
  for (const [x, y] of [[0,0],[199,0],[0,199],[199,199],[0,100],[100,0]]) {
    const t = fresh(); t.resources = false; t.paint(id(x,y),1); t.clocks[id(x,y)] = 1;
    t.step();
    ok(pop(t) >= 2, `corner/edge (${x},${y}) cell divides (keeping its site or leaving it)`);
  }
  const m = fresh(); m.paint(id(50,50),2); m.clocks[id(50,50)] = 1; m.food[id(50,50)] = 2; m.step(); // too little food to stay: it leaves
  const ds = [...m.board.keys()].filter(i => m.board[i]);
  const [a, b] = ds.map(i => [i % SIDE, Math.floor(i / SIDE)]);
  ok(ds.length === 2 && a[0] + b[0] === 100 && a[1] + b[1] === 100, 'a centre cell that leaves uses an opposite pair');
}

// 3. race off: contested claims wait, only empty land is used
{
  let waited = 0, total = 0;
  for (let k = 0; k < 200; k++) {
    const s = fresh(); s.resources = false; s.race = false;
    // two cells two apart horizontally: their opposite axes overlap at the middle cell
    s.paint(id(100,100),1); s.paint(id(102,100),2); s.clocks[id(100,100)] = s.clocks[id(102,100)] = 1;
    s.step(); total++;
    if (s.stats.contested && s.board[id(100,100)] && s.board[id(102,100)]) waited++;
    if (s.stats.enemy || s.stats.own) { ok(false, 'race off replaced a cell'); break; }
  }
  ok(true, `race off: no replacements; contested pairs waited in ${waited}/${total} runs`);
  // determinism of no-race when everything waits
}

// 4. race on + resources: allies protected, enemies replaceable
{
  let enemy = 0, own = 0;
  for (let k = 0; k < 300; k++) {
    const s = fresh(); s.randomize(); s.race = true; s.resources = true;
    for (let t = 0; t < 5; t++) { s.step(); enemy += s.stats.enemy; own += s.stats.own; }
  }
  ok(own === 0, `resources on: no friendly replacements (enemy=${enemy})`);
  let own2 = 0;
  for (let k = 0; k < 50; k++) { const s = fresh(); s.randomize(); s.resources = false; s.race = true; for (let t = 0; t < 5; t++) { s.step(); own2 += s.stats.own; } }
  ok(own2 > 0, `resources off + race: friendly replacement can happen (${own2})`);
}

// 5. food: shared, cap 10, -1 per turn; leaving with food>=1 = immediately settleable
{
  const s = fresh(); s.migration = false;
  const i = id(100,100); s.paint(i,1); s.clocks[i] = 200;
  ok(s.food[i] === 10, 'food starts at 10');
  s.step(); ok(s.food[i] === 9, 'eats 1 per turn');
  for (let t = 0; t < 4; t++) s.step();
  ok(s.food[i] === 5 && s.board[i] === 1, 'after 5 turns food 5');
  s.paint(i,0); ok(s.ready[i] === 0 && !s.depleted[i], 'erased with food left -> no rest');
  s.paint(i,2); ok(s.board[i] === 2, 'other colour can settle immediately (shared food)');
  ok(s.food[i] === 5, 'food belongs to site, shared between colours');
}

// 6. depletion: rest 10 turns, then +1 food every 1 + r turns; each exhaustion is a use (forgiveness off here)
{
  const s = fresh(); s.migration = false; s.forgiveness = false;
  const i = id(100,100); s.paint(i,1); s.clocks[i] = 250;
  let t = 0; while (s.board[i]) { s.step(); t++; }
  ok(t === 10 && s.food[i] === 0 && s.depleted[i] && s.visits[i] === 1, `migration off: exhausted cell dies in place after ${t} turns; one use counted`);
  const firstFood = () => { let n = 0; while (s.food[i] === 0 && n < 200) { s.step(); n++; } return n; };
  const toFull = (n0) => { let n = n0; while (s.food[i] < 10 && n < 300) { s.step(); n++; } return n; };
  let n = firstFood(); ok(n === 12, `r = 1: rests 10 turns, the first food comes 2 turns later (got ${n})`);
  n = toFull(n); ok(n === 30, `r = 1: full again 30 turns after exhaustion (got ${n})`);
  for (let k = 0; k < 5; k++) s.step(); ok(s.food[i] === 10, 'regrowth stops at cap 10');
  // resettling alone is not a use; exhausting it again is
  s.paint(i,2); s.clocks[i] = 250; ok(s.visits[i] === 1, 'resettling is not a use');
  while (s.board[i]) s.step();
  ok(s.visits[i] === 2, 'second exhaustion: r = 2, history kept across colour change');
  n = toFull(0); ok(n === 40, `r = 2: full again after 10 + 30 = 40 turns (got ${n})`);
  s.paint(i,1); s.clocks[i] = 250; while (s.board[i]) s.step();
  n = toFull(0); ok(s.visits[i] === 3 && n === 50, `r = 3: full again after 50 turns (got ${n})`);
}

// 6b. a cell spares the last food: it moves to a richer neighbour instead of exhausting its site
{
  const s = fresh(); const i = id(100,100), j = id(101,100);
  for (const k of [id(99,99),id(100,99),id(101,99),id(99,100),id(99,101),id(100,101),id(101,101)]) s.food[k] = 0;
  s.paint(i,1); s.clocks[i] = 250; s.food[i] = 1; s.food[j] = 5;
  s.step();
  ok(!s.board[i] && s.board[j] === 1, 'with 1 food left the cell moves to the neighbour with 5');
  ok(s.food[i] === 1 && !s.depleted[i] && s.visits[i] === 0, 'the spared site keeps its food: no exhaustion, no use');
  const t = fresh(); const a = id(50,50);
  for (const k of [id(49,49),id(50,49),id(51,49),id(49,50),id(51,50),id(49,51),id(50,51),id(51,51)]) { t.cap[k] = 1; t.food[k] = 1; }
  t.paint(a,1); t.clocks[a] = 250; t.food[a] = 1; t.step();
  ok(t.food[a] === 0 && t.visits[a] === 1 && !t.board[a], 'no neighbour with 2+ food: it eats the last food, exhausts the site and moves on hungry');
}

// 6c. Culture memory: a tie is enough to return to the culture it was before; the memory follows the last change
{
  const make = (memory) => { const s = fresh(); s.memory = memory; s.migration = false; const i = id(80,80);
    s.paint(i,1); s.prev[i] = 2; s.paint(id(81,80),2); for (const k of [i,id(81,80)]) s.clocks[k] = 200; s.step(); return [s, i]; };
  const [a, i] = make(true), [b] = make(false);
  ok(a.board[i] === 2 && a.prev[i] === 1, 'memory on: red that used to be blue returns to blue on a 1:1 tie and now remembers red');
  ok(b.board[i] === 1, 'memory off: a tie keeps the colour');
  const c = fresh(); c.memory = true; c.paint(id(10,10),3); ok(c.prev[id(10,10)] === 0, 'a painted cell remembers nothing');
  const vmx = require('vm'), cx = {Math, Uint8Array, Uint16Array, Uint32Array, Float32Array, Int32Array, console};
  vmx.createContext(cx);
  vmx.runInContext(fs.readFileSync(env.engine, 'utf8') + ';this.Colony=Colony;this.SIDE=SIDE;this.T=PENT_TOWARD;this.V=PENT_VERTEX;this.G=PENT_GROUP;', cx);
  for (const memory of [true, false]) {
    const g = new cx.Colony(); g.memory = memory; g.gradual = true; g.migration = false; const S = cx.SIDE, k = 40*S+40;
    g.paint(k,1); g.prev[k] = 2; g.paint(k+1,2); g.paint(k-1,2); for (const q of [k,k-1,k+1]) g.clocks[q] = 200;
    const start = g.pos[k]; g.step();
    const one = cx.T[2][start], two = cx.T[2][one];
    ok(g.pos[k] === (memory ? two : one), `gradual: ${memory ? 'two steps' : 'one step'} towards blue ${memory ? 'with' : 'without'} memory of blue`);
  }
}

// 6d. Mass tragedy: when it strikes, every cell dies with the same chance of 10-20%
{
  const s = fresh(); s.tragedy = true; s.migration = false;
  let alive = 0; for (let y = 20; y < 120; y += 2) for (let x = 20; x < 120; x += 2) { s.paint(id(x,y), 1 + (x + y) % 5); s.clocks[id(x,y)] = 200; alive++; }
  s.nextTragedy = 1; // strike now
  s.step(); const died = s.stats.tragedy, share = died / alive;
  ok(share >= 0.07 && share <= 0.23, `a tragedy kills about 10-20% of the cells (${died} of ${alive})`);
  const q = fresh(); q.randomize(7, [1,2,3]); let total = 0; for (let t = 0; t < 300; t++) { q.step(); total += q.stats.tragedy; }
  ok(total === 0, 'tragedy off: no tragedy in 300 turns');
  const gaps = []; { const g = fresh(); g.tragedy = true; let prev = 0; for (let t = 0; t < 6000; t++) { const before = g.nextTragedy; g.step(); if (before && g.turn === before) { gaps.push(before - prev); prev = before; } } }
  ok(gaps.length >= 2 && gaps.every(x => x >= 1000 && x <= 2001), `tragedies come 1000-2000 turns apart (${gaps})`);
  const mg = []; { const g = fresh(); g.mini = true; let prev = 0; for (let t = 0; t < 1200; t++) { const before = g.nextMini; g.step(); if (before && g.turn === before) { mg.push(before - prev); prev = before; } } }
  ok(mg.length >= 5 && mg.every(x => x >= 100 && x <= 201), `mini tragedies come 100-200 turns apart (${mg})`);
  const m = fresh(); m.mini = true; let n0 = 0; for (let y = 0; y < 200; y += 2) for (let x = 0; x < 200; x += 2) { m.paint(id(x,y), 1 + (x + y) % 5); m.clocks[id(x,y)] = 200; n0++; }
  { const g = fresh(); g.shock = true; const before = g.food.slice(); g.nextShock = 1; g.step();
    let hit = 0, bad = 0; for (let i = 0; i < AREA; i++) { const d = before[i] - g.food[i]; if (d) { hit++; if (d < 1 || d > 3) bad++; } }
    ok(g.stats.shock >= 1 && hit === g.stats.shock && !bad, `soil shock: ${hit} sites lose 1-3 food each`);
    const z = fresh(); z.shock = true; z.food.fill(1); z.nextShock = 1; z.step(); ok(z.food.every(v => v <= 2) && z.food.filter(v => v < 2).length === z.stats.shock, 'soil shock never goes below 0 (a site with 2 food loses at most 2)'); }
  { const a = fresh(); a.attrition = true; a.migration = false; let n = 0;
    for (let y = 0; y < 200; y += 2) for (let x = 0; x < 200; x += 2) { a.paint(id(x,y), 1 + (x + y) % 5); a.clocks[id(x,y)] = 200; n++; }
    a.step(); const d = a.stats.attrition;
    ok(d >= 2 && d <= 25, `random deaths: about 0.1% of ${n} cells die in one turn (${d})`);
    const o = fresh(); o.randomize(7, [1,2,3]); let t0 = 0; for (let t = 0; t < 100; t++) { o.step(); t0 += o.stats.attrition; }
    ok(t0 === 0, 'random deaths off: nobody dies of it'); }
  m.nextMini = 1; m.step(); ok(m.stats.mini >= 1 && m.stats.mini / n0 <= 0.015, `a mini tragedy kills 0.1-1% (${m.stats.mini} of ${n0})`);
}

// 6e. Progressive regrowth: bare land grows slowly, half-eaten land fast (soil memory off here)
{
  const turnsTo = (start, target) => { const s = fresh(); s.progressive = true; const i = id(150,150); s.food[i] = start; let t = 0; while (s.food[i] < target && t < 200) { s.step(); t++; } return t; };
  ok(turnsTo(0,1) === 4, `from 0 food: +1 after 4 turns (${turnsTo(0,1)})`);
  ok(turnsTo(4,5) === 1, `from 4 food: +1 every turn (${turnsTo(4,5)})`);
  ok(turnsTo(0,10) === 4+2+2+5+2+2, `bare site back to 10 in 17 turns (${turnsTo(0,10)})`);
}

// 6f. Placement and food kinds
{
  const groups = fresh(); groups.randomize(4242, [1,2,3,4,5]);
  const mixed = fresh(); mixed.placement = 'mixed'; mixed.randomize(4242, [1,2,3,4,5]);
  const sameNeighbour = s => { let same = 0, all = 0; for (let i = 0; i < AREA; i++) if (s.board[i]) for (const j of [i+1, i+SIDE]) if (j < AREA && s.board[j]) { all++; if (s.board[j] === s.board[i]) same++; } return all ? same / all : 1; };
  ok(groups.placement === 'groups' && sameNeighbour(groups) > 0.9 && sameNeighbour(mixed) < 0.4, `Groups: neighbours are almost always the same culture (${sameNeighbour(groups).toFixed(2)} vs mixed ${sameNeighbour(mixed).toFixed(2)})`);
  ok(new Set(Array.from(groups.board).filter(Boolean)).size === 5, 'Groups: all five cultures are placed');
  const k = fresh(); k.kinds = true; k.randomize(9, [1,2]);
  const counts = [0,0,0,0]; for (const v of k.kind) counts[v]++;
  ok(counts.every(c => c > 0) && k.cap.every((c, i) => c <= [10,10,4,10][k.kind[i]]), `Food kinds: all four kinds laid out (${counts}), pasture holds at most 4`);
  const f = fresh(); f.kinds = true; const i = id(60,60);
  for (let y = 50; y <= 70; y++) for (let x = 50; x <= 70; x++) { const j = id(x,y); f.kind[j] = 3; f.cap[j] = 10; f.food[j] = (Math.abs(x-60) <= 3 && Math.abs(y-60) <= 3) ? 0 : 10; }
  let first = -1; for (let t = 1; t <= 60 && first < 0; t++) { f.step(); if (f.food[i]) first = t; }
  ok(first > 3, `bare forest regrows only as seeds spread in from the edge of the clearing (centre after ${first} turns)`);
}

// 7. partial-food site is never put to rest
{
  const s = fresh(); s.migration = false; const i = id(10,10);
  s.paint(i,1); s.clocks[i]=250; s.step(); s.step(); s.paint(i,0);
  ok(!s.depleted[i], 'site left with food is not marked depleted');
}

// 8. migration on: exhausted cell moves to a safe neighbour, prefers vacant/richer
{
  const s = fresh(); s.migration = true; const i = id(100,100);
  s.paint(i,1); s.clocks[i]=250; s.food[i] = 1;
  s.food.fill(3); s.food[i] = 1; s.food[id(101,100)] = 9;
  s.step();
  ok(!s.board[i] && s.board[id(101,100)] === 1 && s.stats.moved === 1, 'migrates to richest vacant neighbour');
  const m = fresh(); m.migration = false; m.paint(i,1); m.clocks[i]=250; m.food[i]=1; m.step();
  ok(pop(m) === 0 && m.stats.moved === 0, 'migration off: no move, cell dies');
  // migration with race on can claim enemy land when no vacant land is safe
  let enemyMove = 0;
  for (let k = 0; k < 50; k++) {
    const e = fresh(); e.race = true; e.migration = true;
    e.paint(i,1); e.clocks[i]=250; e.food[i]=1;
    // fill every neighbour except one with blue cells? Keep it simple: one blue neighbour, others depleted
    for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) { e.food[id(100+dx,100+dy)] = 0; e.ready[id(100+dx,100+dy)] = 1000; }
    e.food[id(101,100)] = 5; e.paint(id(101,100),2); e.clocks[id(101,100)] = 250;
    e.step(); if (e.board[id(101,100)] === 1) enemyMove++;
  }
  ok(enemyMove > 0, `race on: exhausted cell can migrate onto enemy land (${enemyMove}/50)`);
  let noRace = 0;
  for (let k = 0; k < 50; k++) {
    const e = fresh(); e.race = false; e.migration = true;
    e.paint(i,1); e.clocks[i]=250; e.food[i]=1;
    for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) { e.food[id(100+dx,100+dy)] = 0; e.ready[id(100+dx,100+dy)] = 1000; }
    e.food[id(101,100)] = 5; e.paint(id(101,100),2); e.clocks[id(101,100)] = 250;
    e.step(); if (e.board[id(101,100)] === 1) noRace++;
  }
  ok(noRace === 0, 'race off: migrant never takes enemy land');
}

// 9. randomize: varies density + layout, not empty
{
  const s = fresh(); const pops = new Set(), first = new Set();
  for (let k = 0; k < 20; k++) { s.randomize(); pops.add(pop(s)); first.add(s.board.indexOf(1) + ':' + s.board.indexOf(2)); }
  ok(pops.size > 15 && first.size > 15 && Math.min(...pops) >= 1, `randomize varies density (${Math.min(...pops)}..${Math.max(...pops)})`);
}

// 10. restart determinism + new race differs
{
  const s = fresh(); s.randomize(); s.turn = 0; const base = s.snapshot();
  for (let t = 0; t < 30; t++) s.step(); const a = s.board.join('');
  s.restore(base); for (let t = 0; t < 30; t++) s.step(); const b = s.board.join('');
  ok(a === b, 'restart reproduces the same run');
  base.seed = (base.seed + 12345) >>> 0; s.restore(base); for (let t = 0; t < 30; t++) s.step();
  ok(s.board.join('') !== a, 'new race (different seed) diverges');
}

// 11. step count = one turn
{ const s = fresh(); s.randomize(); s.step(); ok(s.turn === 1, 'step advances exactly one turn'); }

// With food on, crowding does not kill: a crowded cell lives but cannot reproduce; majority sees all 8 neighbours
{
  const vm2 = require('vm'), fs2 = require('fs');
  const c2 = {Math, Uint8Array, Uint16Array, Uint32Array, Float32Array, Int16Array, console}; vm2.createContext(c2);
  vm2.runInContext(fs2.readFileSync(env.engine, 'utf8') + ';this.Colony=Colony;this.SIDE=SIDE;this.out=outcome;', c2);
  const S = c2.SIDE, at = (x, y) => y * S + x, ring = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  const s = new c2.Colony(); s.migration = false; const i = at(100, 100);
  s.paint(i, 1); s.clocks[i] = 0;
  ring.slice(0, 5).forEach(([dx, dy], k) => { const j = at(100 + dx, 100 + dy); s.paint(j, 1); s.clocks[j] = 50; });
  s.step();
  ok(s.board[i] === 1 && s.clocks[i] === 0, 'food on: a cell with 5 neighbours survives and, crowded, does not divide');
  const f = new c2.Colony(); f.resources = false; f.paint(i, 1); f.clocks[i] = 50;
  ring.slice(0, 4).forEach(([dx, dy]) => { const j = at(100 + dx, 100 + dy); f.paint(j, 1); f.clocks[j] = 50; });
  f.step(); ok(!f.board[i], 'food off: 4 neighbours still kill by overcrowding');
  const t = new Uint8Array(8); t[1] = 2; t[2] = 2; t[3] = 2; t[4] = 2;
  ok(c2.out(5, t, 0, 99) === 5, 'food on: 2-2-2-2 around a white cell keeps it white');
  const u = new Uint8Array(8); u[2] = 5; u[5] = 2;
  ok(c2.out(5, u, 0, 99) === 2, 'food on: 5 blue against 3 white (with itself) turns it blue');
}
};
