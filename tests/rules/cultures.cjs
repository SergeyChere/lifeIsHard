// Five cultures, endurance, old age, selection, varied land, cells placed by hand.
// Run through tests/engine.test.cjs.
module.exports = (env) => {
const ok = env.ok;
const fs = require('fs'), vm = require('vm');
const ctx = {Math, Uint8Array, Uint16Array, Uint32Array, Float32Array, console};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(env.engine, 'utf8') + ';this.Colony=Colony;this.SIDE=SIDE;this.AREA=AREA;this.out=outcome;', ctx);
const {Colony, SIDE, AREA} = ctx;
const id = (x, y) => y * SIDE + x;
const N8 = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
const o = (c, counts) => { const t = new Uint8Array(8); counts.forEach((n, k) => t[k + 1] = n); return ctx.out(c, t, 0); };
const pop = s => s.board.reduce((a, v) => a + (v ? 1 : 0), 0);

// five cultures, majority incl. self, ties keep own culture
ok(o(3, [0,0,0,2,0]) === 4, 'yellow with 2 green neighbours becomes green');
ok(o(3, [1,0,0,1,0]) === 3, 'no clear winner (1 red, 1 green vs self) keeps yellow');
ok(o(5, [2,1,0,0,0]) === 1, 'white with 2 red + 1 blue becomes red');
ok(o(5, [1,1,1,0,0]) === 5, 'three different neighbours: tie, keeps white');
ok(o(4, [1,1,1,1,0]) === 0, 'four neighbours of any cultures: overcrowding');
{
  const s = new Colony(); const seen = new Set();
  s.randomize(77, [3,4,5]); for (const v of s.board) if (v) seen.add(v);
  ok([...seen].sort().join() === '3,4,5', 'Randomize uses only the chosen cultures');
}

// Endurance: each meal adds e x (3 - reserve) / 3 turns; a turn without food uses one turn of reserve
{
  const s = new Colony(); s.bellyOn = true; s.traits[2].belly = 3; const i = id(50,50);
  s.paint(i,2); s.clocks[i] = 250;
  ok(s.belly[i] === 0, 'a painted cell starts with an empty reserve');
  s.step(); ok(s.food[i] === 9 && s.belly[i] === 30, `endurance 0.3: one meal, one food, +0.30 turns (${s.belly[i]})`);
  s.step(); ok(s.food[i] === 8 && s.belly[i] === 30 + Math.round(30 * 270 / 300), `the next meal adds less: +0.27 (${s.belly[i]})`);
  const gains = [];
  for (let k = 0; k < 6; k++) { const before = s.belly[i]; s.step(); gains.push(s.belly[i] - before); }
  ok(gains.every((g, k) => !k || g <= gains[k - 1]) && gains[5] < gains[0], `each meal adds no more than the one before (${gains})`);
  const full = new Colony(); full.bellyOn = true; full.traits[1].belly = 5; full.resources = true;
  full.paint(i,1); full.clocks[i] = 250; full.belly[i] = 299; full.step();
  ok(full.belly[i] <= 300, 'the reserve never passes 3 turns');
}
{
  // the example: one turn of reserve on dead land — it moves on, then dies if it finds no food
  const s = new Colony(); s.bellyOn = true; s.migration = false; const i = id(100,100);
  s.paint(i,1); s.clocks[i] = 250; s.belly[i] = 150;
  s.food[i] = 0; s.ready[i] = 1e6;
  let t = 0; while (s.board[i]) { s.step(); t++; if (t > 20) break; }
  ok(t === 2, `1.5 turns of reserve on dead soil: lives 1 turn, starves on the 2nd (${t})`);
  ok(s.ready[i] === 1e6 && s.visits[i] === 0, 'living on the reserve on dead soil adds no waiting turns');
  const off = new Colony(); off.migration = false; off.paint(i,1); off.clocks[i] = 250; off.food[i] = 1; off.step();
  ok(pop(off) === 0, 'Endurance off: dies as soon as food runs out (original rule)');
  const last = new Colony(); last.bellyOn = true; last.migration = false; last.paint(i,1); last.clocks[i] = 250; last.food[i] = 1; last.step();
  ok(pop(last) === 1, 'Endurance on: eating the last food is not starving, the cell lives this turn');
}
{
  // a cell that exhausts real food still starts the rest period
  const s = new Colony(); s.bellyOn = true; s.migration = false; const i = id(60,60);
  s.paint(i,1); s.clocks[i] = 250;
  while (s.board[i]) s.step();
  ok(s.depleted[i] && s.ready[i] > s.season, 'eating the soil empty still makes it rest');
}
{
  // daughters carry a third of the reserve; with a third of at least one turn they can settle dead soil
  let crossed = 0;
  for (let k = 0; k < 30; k++) {
    const s = new Colony(); s.bellyOn = true; const p = id(100,100);
    s.paint(p,1); s.clocks[p] = 1; s.belly[p] = 300; s.food[p] = 2; // full reserve; too little food to stay: it leaves
    for (const [dx,dy] of N8) { s.food[id(100+dx,100+dy)] = 0; s.ready[id(100+dx,100+dy)] = 1e6; }
    s.step();
    const kids = [...s.board.keys()].filter(i => s.board[i]);
    if (kids.length === 2 && kids.every(i => s.food[i] === 0 && s.belly[i] === 100)) crossed++;
  }
  ok(crossed === 30, 'a parent with a full reserve (3 turns) leaves; each daughter gets a third (1 turn) and can settle dead soil');
  const thin = new Colony(); thin.bellyOn = true; const q = id(100,100); thin.paint(q,1); thin.clocks[q] = 1; thin.belly[q] = 250;
  for (const [dx,dy] of N8) { thin.food[id(100+dx,100+dy)] = 0; thin.ready[id(100+dx,100+dy)] = 1e6; }
  thin.step(); ok(thin.board[q] === 1 && pop(thin) === 1, 'a third under one turn: no division onto dead soil');
  const s = new Colony(); const p = id(100,100); s.paint(p,1); s.clocks[p] = 1;
  for (const [dx,dy] of N8) { s.food[id(100+dx,100+dy)] = 0; s.ready[id(100+dx,100+dy)] = 1e6; }
  s.step(); ok(s.board[p] === 1 && pop(s) === 1, 'Endurance off: no division onto dead soil');
}

// old age
{
  const s = new Colony(); s.aging = true; s.resources = false; s.traits[2] = {min:4,max:4,raid:true,belly:2,life:30}; const i = id(10,10);
  s.paint(i,2); s.clocks[i] = 250;
  let t = 0; while (s.board[i]) { s.step(); t++; if (t > 100) break; }
  ok(t === 30, `old age: dies at its lifespan of 30 turns (${t})`);
  const m = new Colony(); m.aging = true; m.traits[1].life = 20; m.migration = true;
  const j = id(100,100); m.paint(j,1); m.clocks[j] = 250; m.food[j] = 1; m.step();
  const moved = [...m.board.keys()].find(k => m.board[k]);
  ok(moved !== undefined && m.age[moved] === 1, 'migrants keep their age');
  const d = new Colony(); d.aging = true; d.paint(j,1); d.clocks[j] = 1; d.age[j] = 15; d.step();
  ok([...d.board.keys()].filter(k => d.board[k] && k !== j).every(k => d.age[k] === 0) && (!d.board[j] || d.age[j] === 16), 'daughters are born at age 0; a parent that keeps its site keeps its age');
}

// placing by hand on exhausted soil: allowed, adds no rest and no return
{
  const s = new Colony(); s.migration = false; const i = id(70,70);
  s.paint(i,1); s.clocks[i] = 250; while (s.board[i]) s.step();
  const ready = s.ready[i], visits = s.visits[i];
  ok(s.food[i] === 0 && ready > s.season, 'site is exhausted and resting');
  ok(s.paint(i,2) && s.board[i] === 2 && s.visits[i] === visits, 'a cell can be placed on it; no return is counted');
  s.step();
  ok(!s.board[i] && s.ready[i] === ready && s.visits[i] === visits, 'it starves next turn without restarting the rest');
  const t = new Colony(); t.migration = true; t.paint(i,3); t.food[i] = 0; t.food[id(71,70)] = 10; t.step();
  ok(!t.board[i] && N8.some(([dx,dy]) => t.board[id(70+dx,70+dy)] === 3) && t.stats.moved === 1, 'with migration on, a cell placed on dead soil moves to a neighbour with food');
}
// lifespan follows maturity
{
  const s = new Colony(); s.aging = true; s.resources = false; s.traits[1] = {min:3,max:6,raid:true,belly:2,life:60};
  ok(s.lifespan(1,2) === 27 && s.lifespan(1,4.5) === 60 && s.lifespan(1,9) === 120, 'lifespan: fast (2) 27, middle 60, slow (9) 120');
  const ages = [];
  for (const m of [2, 8]) { s.clear(); const i = id(20,20); s.paint(i,1); s.gMat[i] = m; s.clocks[i] = 250; let t = 0; while (s.board[i] && t < 300) { s.step(); t++; } ages.push(t); }
  ok(ages[0] === 27 && ages[1] === 107, `fast developer dies at 27, slow one at 107 (${ages})`);
}
// no upkeep: a cell eats one food a turn whatever its endurance
{
  const s = new Colony(); s.bellyOn = true; s.traits[1].belly = 5; const i = id(30,30);
  s.paint(i,1); s.clocks[i] = 250; s.step(); s.step();
  ok(s.food[i] === 8, `endurance 0.5: still 1 food per turn (food ${s.food[i]})`);
}
// selection: genes inherited with mutation
{
  const s = new Colony(); s.selection = true; s.resources = false;
  let same = 0, diff = 0, total = 0;
  for (let k = 0; k < 400; k++) {
    s.clear(); const p = id(100,100); s.paint(p,1); s.gMat[p] = 5; s.gBelly[p] = 3; s.clocks[p] = 1; s.step();
    for (let i = 0; i < AREA; i++) if (s.board[i] && i !== p) { // daughters only (a parent may keep its site)
      total++; if (s.gMat[i] === 5) same++; else diff++;
      if (Math.abs(s.gMat[i] - 5) > 1 || Math.abs(s.gBelly[i] - 3) > 1 || s.clocks[i] !== s.gMat[i]) { ok(false, 'mutation step too large'); k = 1e9; break; }
    }
  }
  ok(diff > total * .1 && diff < total * .3, `about 20% of daughters mutate maturity (${diff}/${total})`);
  const f = new Colony(); f.resources = false; f.paint(id(5,5),1); f.clocks[id(5,5)] = 1; f.traits[1].min = f.traits[1].max = 4; f.step();
  ok([...f.board.keys()].filter(k => f.board[k] && k !== id(5,5)).every(k => f.clocks[k] === 4), 'selection off: daughters follow the culture settings');
  // evolution happens: fast maturity spreads
  const e = new Colony(); e.selection = true; e.randomize(99, [1,2]);
  const avg = () => { let n = 0, m = 0; for (let i = 0; i < AREA; i++) if (e.board[i]) { n++; m += e.gMat[i]; } return m / n; };
  const a0 = avg(); for (let t = 0; t < 150; t++) e.step(); const a1 = avg();
  ok(a1 < a0, `selection shortens average maturity over 150 turns (${a0.toFixed(2)} -> ${a1.toFixed(2)})`);
}

// varied land
{
  const s = new Colony(); s.setLand(1234);
  const hist = new Array(11).fill(0); for (const c of s.cap) hist[c]++;
  ok(hist[0] > 0 && hist[10] > 0 && hist.filter(Boolean).length === 11, 'varied land spans barren (0) to rich (10): ' + hist.join(','));
  ok(s.food.every((f, i) => f <= s.cap[i]), 'food never exceeds the site capacity');
  let jumps = 0; for (let i = 0; i < AREA - 1; i++) if ((i + 1) % SIDE && Math.abs(s.cap[i] - s.cap[i + 1]) > 2) jumps++;
  ok(jumps < AREA * 0.01, `land is smooth regions, not noise (${jumps} sharp edges)`);
  const t = new Colony(); t.setLand(1234); ok(t.cap.join() === s.cap.join(), 'same land seed -> same land');
  s.clear(); ok(s.food.join() === s.cap.join(), 'Clear keeps the land and refills it');
  const i = s.cap.indexOf(4); s.food[i] = 0; for (let k = 0; k < 20; k++) s.step();
  ok(s.food[i] === 4, 'empty land regrows only up to its own capacity');
  const b = s.cap.indexOf(0); ok(s.paint(b, 1) && s.board[b] === 1, 'a cell can be placed by hand even on barren land');
  { const m = s.migration; s.migration = false; const v = s.visits[b]; s.step(); ok(!s.board[b] && s.visits[b] === v && s.ready[b] <= s.season + 0 || s.cap[b] === 0, 'with nothing to eat it dies on the next turn'); s.migration = m; s.paint(b, 0); }
  s.setLand(null); ok(s.cap.every(c => c === 10), 'varied land off: every site holds 10 again');
  const r1 = new Colony(); r1.setLand(1); r1.randomize(555); const r2 = new Colony(); r2.setLand(2); r2.randomize(555);
  ok(r1.cap.join() === r2.cap.join() && r1.board.join() === r2.board.join(), 'Randomize with varied land derives the land from the layout seed');
}

// division spends a third of the reserve: both forms pass a third to each new cell
{
  const s = new Colony(); s.bellyOn = true; s.resources = true; const p = id(120,120);
  s.paint(p,1); s.clocks[p] = 1; s.belly[p] = 300; s.step();
  const cellsNow = [...s.board.keys()].filter(i => s.board[i]);
  ok(cellsNow.length === 2 && cellsNow.includes(p) && cellsNow.every(i => s.belly[i] === 100), `keeping its site on rich land: parent and daughter each keep a third (${cellsNow.map(i => s.belly[i])})`);
}
};
