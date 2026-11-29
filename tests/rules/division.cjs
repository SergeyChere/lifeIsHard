// Division (keep the site or leave it), wrap edges, gradual culture. Run through tests/engine.test.cjs.
module.exports = (env) => {
const ok = env.ok;
const fs = require('fs'), vm = require('vm');
const ctx = {Math, Uint8Array, Uint16Array, Uint32Array, Float32Array, console};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(env.engine, 'utf8') + ';this.Colony=Colony;this.SIDE=SIDE;this.neighbors=neighbors;this.P={N:PENT_N,CELLS:PENT_CELLS,GROUP:PENT_GROUP,VERTEX:PENT_VERTEX,TOWARD:PENT_TOWARD,nb:pentNeighbors};', ctx);
const {Colony, SIDE} = ctx;
const id = (x, y) => y * SIDE + x;
const cells = s => s.board.reduce((a, v, i) => (v && a.push(i), a), []);
const far = (a, b) => Math.max(Math.abs(a % SIDE - b % SIDE), Math.abs(Math.floor(a / SIDE) - Math.floor(b / SIDE)));
const lone = (setup, seed) => {
  const s = new Colony(); Object.assign(s, setup); s.seed = seed;
  const i = id(100, 100); s.paint(i, 1); s.clocks[i] = 0; s.gMat[i] = 3;
  return [s, i];
};

// Daughters only ever land on the 8 neighbours (no jumps over a cell)
{
  let bad = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const [s, i] = lone({}, seed); s.food[i] = 2; s.step(); // too little food to stay: it leaves
    const d = cells(s);
    if (d.length !== 2 || d.includes(i) || d.some(j => far(i, j) !== 1)) bad++;
  }
  ok(bad === 0, 'a cell that leaves puts two daughters on two of its 8 neighbours');
}

// Keeping the site without food: a lone cell has more room where it stands, so it buds
{
  const [s, i] = lone({resources: false}, 7); s.step();
  const d = cells(s);
  ok(d.length === 2 && s.board[i] === 1 && far(i, d.find(j => j !== i)) === 1, 'food off: a lone cell buds and stays put');
  ok(s.clocks[i] >= 3 && s.clocks[i] <= 6, 'a parent that keeps its site starts a new maturity');
  ok(s.stats.budded === 1, 'keeping the site is counted');
}
// Keeping the site without food: crowded on one side, it splits away to freer land
{
  const s = new Colony(); s.resources = false; s.seed = 11;
  const i = id(100, 100); s.paint(i, 1); s.clocks[i] = 0;
  for (const [x, y] of [[99, 99], [99, 101]]) { s.paint(id(x, y), 1); s.clocks[id(x, y)] = 50; }
  s.step();
  ok(!s.board[i] && cells(s).length >= 3, 'food off: with neighbours crowding it, the cell splits onto freer land');
}
// Keeping the site with food: buds while its site can feed another maturity, splits when it cannot
{
  const [s, i] = lone({}, 3); s.step();
  ok(s.board[i] === 1 && cells(s).length === 2, 'food on: a full site lets the parent bud and stay');
  const [t, k] = lone({}, 3); t.food[k] = 3; t.step();
  ok(!t.board[k] && cells(t).length === 2, 'food on: a site with too little food left makes the parent split away');
}
// a parent that keeps its site never crowds itself: with 3 neighbours already it leaves instead
{
  const s = new Colony(); s.resources = false; s.race = false; s.seed = 5;
  const i = id(100, 100); s.paint(i, 1); s.clocks[i] = 0;
  for (const [x, y] of [[99, 99], [99, 100], [99, 101]]) { s.paint(id(x, y), 1); s.clocks[id(x, y)] = 50; }
  s.step();
  ok(!s.board[i], 'a parent with 3 neighbours does not bud a 4th next to itself');
}

// Splitting may use any pair of the 8 neighbours (all 28 shapes, CLAUDE.md), straight axes first
{
  const key = (i, j) => [(j % SIDE) - (i % SIDE), Math.floor(j / SIDE) - Math.floor(i / SIDE)].join(',');
  const pair = (a, b) => [a, b].sort().join(' ');
  const seen = new Set(); let bad = 0;
  for (const setup of [{}, {resources: false}, {race: false}, {migration: false}, {wrap: false}]) {
    const s = new Colony(); Object.assign(s, setup); s.randomize(31);
    const plain = s.division.bind(s);
    s.division = (i, ...rest) => { const r = plain(i, ...rest); if (r && !r[1]) { const [a, b] = r[0]; if (far(i, a) !== 1 || far(i, b) !== 1 || a === b) bad++; seen.add(pair(key(i, a), key(i, b))); } return r; };
    for (let t = 0; t < 60; t++) s.step();
  }
  ok(bad === 0, 'both daughters always land on two different neighbours of the parent');
  ok(seen.size === 28, `all 28 shapes occur in play (${seen.size})`);
}

// Wrap edges: the board becomes a torus
{
  const s = new Colony();
  ok(!s.wrap && ctx.neighbors[0].length === 3, 'edges not joined by default: a corner has 3 neighbours');
  s.wrap = true;
  const n0 = ctx.neighbors[0];
  ok(n0.length === 8 && n0.includes(SIDE - 1) && n0.includes(SIDE * (SIDE - 1)) && n0.includes(SIDE * SIDE - 1), 'Wrap edges: the corner has 8 neighbours across both edges');
  ok(ctx.neighbors.every(n => n.length === 8), 'Wrap edges: every site has 8 neighbours');
  // crowding works across the edge: a corner cell with 4 neighbours on the far side dies
  s.resources = false;
  s.paint(0, 1); s.clocks[0] = 9;
  for (const j of [SIDE - 1, SIDE * (SIDE - 1), SIDE * SIDE - 1, 2 * SIDE - 1]) { s.paint(j, 2); s.clocks[j] = 9; }
  s.step();
  ok(!s.board[0], 'crowding counts neighbours across the joined edges');
  // a lone cell at the edge can split across it
  const t = new Colony(); t.resources = false; t.seed = 3;
  t.paint(0, 1); t.clocks[0] = 0;
  let across = false;
  for (let k = 0; k < 20 && !across; k++) { t.step(); across = t.board.some((v, i) => v && (i % SIDE === SIDE - 1 || Math.floor(i / SIDE) === SIDE - 1)); }
  ok(across, 'daughters can land across the edge');
  // Varied land on a torus is seamless: across the joined edges it changes as gently as inside
  const land = new Colony(); land.wrap = false; land.setLand(4242); const plain = land.cap.slice();
  land.wrap = true;
  let seam = 0, inner = 0;
  for (let y = 0; y < SIDE; y++) { seam += Math.abs(land.cap[y * SIDE] - land.cap[y * SIDE + SIDE - 1]); inner += Math.abs(land.cap[y * SIDE + 100] - land.cap[y * SIDE + 99]); }
  for (let x = 0; x < SIDE; x++) seam += Math.abs(land.cap[x] - land.cap[(SIDE - 1) * SIDE + x]);
  ok(seam <= 3 * inner, `Wrap edges: land flows over the joined edges (seam ${seam}, an inner line ${inner})`);
  ok(land.cap.some((c, i) => c !== plain[i]) && land.landSeed === 4242, 'switching Wrap edges redraws the same land seed to suit the edges');
  land.wrap = false;
  ok(land.cap.every((c, i) => c === plain[i]), 'switching it back gives the original land');
  ok(ctx.neighbors[0].length === 3, 'switching Wrap edges off restores the plain edges');
}

// Gradual culture: the pentagon of worldviews
{
  const P = ctx.P, per = [0, 0, 0, 0, 0, 0];
  for (let p = 0; p < P.CELLS; p++) per[P.GROUP[p]]++;
  ok(per.slice(1).every(n => n === P.N * P.N), `every culture owns the same number of pentagon cells (${per.slice(1).join(', ')})`);
  const stepsTo = (from, c) => { let p = from, n = 0; while (p !== P.VERTEX[c] && n < 99) { p = P.TOWARD[c][p]; n++; } return n; };
  const d = [1, 2, 3, 4, 5].flatMap(a => [1, 2, 3, 4, 5].filter(b => b !== a).map(b => stepsTo(P.VERTEX[a], b)));
  ok(d.every(x => x === d[0]), `every corner is equally far from every other (${d[0]} steps)`);
  const s = new Colony(); s.wrap = false; s.resources = false; s.gradual = true;
  const i = 100 * SIDE + 100;
  s.paint(i, 1); s.clocks[i] = 50;
  ok(s.shape[i] === 1 && s.pos[i] === P.VERTEX[1], 'a painted cell stands at its own corner');
  // two blue neighbours: red takes one step towards blue, keeps its shape, stays red until it crosses into blue's sector
  for (const j of [i - SIDE - 1, i + SIDE + 1]) { s.paint(j, 2); s.clocks[j] = 50; }
  s.step();
  ok(s.board[i] === 1 && s.shape[i] === 1 && s.pos[i] === P.TOWARD[2][P.VERTEX[1]], 'outnumbered, the cell takes one step towards the majority and keeps its culture and shape for now');
  let turns = 1;
  while (s.board[i] === 1 && turns < 30) { s.step(); turns++; }
  ok(s.board[i] === 2 && s.shape[i] === 2, `it joins Blue, and takes Blue's shape, only on crossing into Blue's sector (${turns} turns)`);
  // alone, a cell walks back to its own corner
  const t = new Colony(); t.resources = false; t.gradual = true; t.paint(i, 3); t.clocks[i] = 50;
  t.pos[i] = P.TOWARD[1][P.TOWARD[1][P.VERTEX[3]]];
  t.step(); t.step();
  ok(t.pos[i] === P.VERTEX[3], 'alone (its own culture leads), a cell steps back to its own corner');
  // daughters keep shape and worldview
  const u = new Colony(); u.resources = false; u.gradual = true; u.seed = 5; u.paint(i, 4); u.clocks[i] = 0;
  u.pos[i] = P.TOWARD[2][P.VERTEX[4]];
  u.step();
  const kids = Array.from(u.board).map((c, k) => c ? k : -1).filter(k => k >= 0);
  ok(kids.length === 2 && kids.every(k => u.shape[k] === 4 && u.board[k] === 4), 'daughters keep their parent\'s shape and culture');
  // instant mode: converting gives the new culture's shape and corner
  const v = new Colony(); v.resources = false; v.paint(i, 1); v.clocks[i] = 50;
  for (const j of [i - SIDE - 1, i + SIDE + 1]) { v.paint(j, 2); v.clocks[j] = 50; }
  v.step();
  ok(v.board[i] === 2 && v.shape[i] === 2 && v.pos[i] === P.VERTEX[2], 'Gradual culture off: a converted cell takes the new shape and corner at once');
}
};
