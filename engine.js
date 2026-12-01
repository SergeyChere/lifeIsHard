// The board is SIDE x SIDE sites: 200 by default, any size from 10 to 200 (see setSide).
let SIDE = 200;
let AREA = SIDE * SIDE;
const MIN_SIDE = 10, MAX_SIDE = 200;
const CAPACITY = 10;   // most food a site can hold
// Progressive regrowth (experiment): turns per +1 food by the food left on the site (0..9); like a stock that breeds,
// nearly bare or nearly full land grows slowly, half-eaten land grows fastest.
const GROW_STEP = [4,2,2,1,1,1,1,1,2,2];
// Food kinds (experiment): 0 farmland, 1 water (fish), 2 pasture (herds), 3 forest. Each kind has its own capacity,
// its own regrowth and its own soil-memory weight. Laid out in smooth patches from the layout seed.
const KIND_NAMES = ['Farmland','Water','Pasture','Forest'];
const KIND_CAP = [10, 10, 4, 10];
const KIND_MEMORY = [1, 0.5, 0, 1];   // how strongly soil memory r slows regrowth on this kind
const KIND_STEP = [1, 0, 1, 3];       // turns per +1 food (0 = by GROW_STEP: progressive, like a stock that breeds)
const PLACEMENTS = ['groups','origin','mixed']; // Randomize: each culture its own group / all groups side by side / every cell anywhere
const SHOCK_MIN = 100, SHOCK_SPAN = 201; // Soil shock: 100-300 turns apart, a random patch of land loses 1-3 food per site
const MINI_MIN = 100, MINI_SPAN = 101; // Mini tragedy: 100-200 turns apart, 0.1-1% of the cells die
const TRAGEDY_MIN = 1000, TRAGEDY_SPAN = 1001; // Mass tragedy: the next one comes 1000-2000 turns after the last (or after it is switched on)
const REST = 10;       // soil memory r: an exhausted site rests REST turns, then regrows +1 every 1 + r turns; REST + r full, empty turns forget one use
const CULTURES = 5;    // 1 red, 2 blue, 3 yellow, 4 green, 5 white
const STRIDE = 8;      // per-site slot width in neighbor tallies (index = color)
const MUTATION = 0.2;  // chance per gene that a daughter differs from its parent by one step
// Endurance (code names kept from the old Bellies rule): traits.belly and the gene gBelly hold a culture's endurance
// in tenths (0..BELLY_MAX = 0.0..0.5); belly holds a cell's reserve in hundredths of a turn (0..RESERVE_CAP = 3 turns).
const BELLY_MAX = 5, LIFE_MAX = 15; // lifespan 1..15 turns: single cells live fast
const RESERVE_CAP = 300, TURN = 100;
// Color evolution: every cell carries a hue (0-359 degrees). Daughters inherit it and, half the time,
// shift it by 3 degrees: three times in four up the wheel, once in four down, so colours travel round it. Cells whose hues differ by less than KIN degrees count as one culture.
const KIN = 30, HUE_STEP = 3;
const BASE_HUE = [0, 0, 215, 45, 160, 280]; // red, blue, yellow, green; white has no hue, so it starts as violet
const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
// The majority rule on hues. hues = the hues of the occupied neighbours. Returns -2 for overcrowding,
// -1 to keep the cell's own culture, or the index of the neighbour whose culture it adopts.
function hueOutcome(h, hues, n, crowd = 4) {
  if (n >= crowd) return -2;
  let own = 1;
  for (let k = 0; k < n; k++) if (hueDist(hues[k], h) < KIN) own++;
  let best = -1, bestCount = 0, tie = false;
  for (let k = 0; k < n; k++) {
    if (hueDist(hues[k], h) < KIN) continue;
    let count = 0;
    for (let m = 0; m < n; m++) if (hueDist(hues[m], hues[k]) < KIN) count++;
    if (count > bestCount) { bestCount = count; best = k; tie = false; }
    else if (count === bestCount && hueDist(hues[k], hues[best]) >= KIN) tie = true;
  }
  return best < 0 || bestCount <= own || tie ? -1 : best;
}

// Gradual culture: the pentagon of worldviews. Five equal sectors around the vertices (in this order round
// the pentagon: red, yellow, green, blue, white), each a PENT_N x PENT_N grid, so every culture owns the same
// number of cells. A cell's position p is one of PENT_CELLS cells; its group is the culture of p's sector.
const PENT_N = 5, PENT_CELLS = 5 * PENT_N * PENT_N;
const PENT_ORDER = [1, 3, 4, 2, 5];
const pentCell = (k, u, v) => (k * PENT_N + u) * PENT_N + v;
const PENT_GROUP = new Uint8Array(PENT_CELLS), PENT_XY = [], PENT_VERTEX = new Uint8Array(CULTURES + 1);
const pentNeighbors = Array.from({ length: PENT_CELLS }, () => []);
const PENT_TOWARD = []; // PENT_TOWARD[c][p]: the next cell from p on a shortest path to culture c's vertex
(function buildPentagon() {
  const V = [], M = [];
  for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k * 2 * Math.PI / 5; V.push([Math.cos(a), Math.sin(a)]); }
  for (let k = 0; k < 5; k++) M.push([(V[k][0] + V[(k + 1) % 5][0]) / 2, (V[k][1] + V[(k + 1) % 5][1]) / 2]);
  const link = (a, b) => { if (a !== b && !pentNeighbors[a].includes(b)) { pentNeighbors[a].push(b); pentNeighbors[b].push(a); } };
  for (let k = 0; k < 5; k++) {
    // sector k is the kite centre - M[k-1] - V[k] - M[k]; u runs towards M[k-1], v towards M[k]
    const A = M[(k + 4) % 5], B = M[k], P = V[k];
    PENT_VERTEX[PENT_ORDER[k]] = pentCell(k, PENT_N - 1, PENT_N - 1);
    for (let u = 0; u < PENT_N; u++) for (let v = 0; v < PENT_N; v++) {
      const p = pentCell(k, u, v), s = (u + .5) / PENT_N, t = (v + .5) / PENT_N;
      PENT_GROUP[p] = PENT_ORDER[k];
      PENT_XY[p] = [s * A[0] + t * B[0] + s * t * (P[0] - A[0] - B[0]), s * A[1] + t * B[1] + s * t * (P[1] - A[1] - B[1])];
      for (let du = -1; du <= 1; du++) for (let dv = -1; dv <= 1; dv++) {
        const uu = u + du, vv = v + dv;
        if (uu >= 0 && vv >= 0 && uu < PENT_N && vv < PENT_N) link(p, pentCell(k, uu, vv));
      }
    }
    // the border centre - M[k] is row u = 0 of sector k and column v = 0 of sector k + 1
    const next = (k + 1) % 5;
    for (let j = 0; j < PENT_N; j++) for (let d = -1; d <= 1; d++)
      if (j + d >= 0 && j + d < PENT_N) link(pentCell(k, 0, j), pentCell(next, j + d, 0));
  }
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) link(pentCell(a, 0, 0), pentCell(b, 0, 0));
  for (let c = 1; c <= CULTURES; c++) {
    const dist = new Int16Array(PENT_CELLS).fill(-1), queue = [PENT_VERTEX[c]]; dist[PENT_VERTEX[c]] = 0;
    for (let q = 0; q < queue.length; q++) for (const b of pentNeighbors[queue[q]]) if (dist[b] < 0) { dist[b] = dist[queue[q]] + 1; queue.push(b); }
    PENT_TOWARD[c] = Uint8Array.from({ length: PENT_CELLS }, (_, p) => {
      let best = p;
      for (const b of pentNeighbors[p]) if (dist[b] < dist[best] || (dist[b] === dist[best] && best !== p && b < best)) best = b;
      return best;
    });
  }
})();

const neighbors = [], axes = [];
// WRAP: Wrap edges — the board is a torus (right edge joins the left, top joins the bottom).
let WRAP = false;
const wrapGap = d => { d = Math.abs(d); return WRAP ? Math.min(d, SIDE - d) : d; };
const adjacent = (a, b) => wrapGap(a % SIDE - b % SIDE) <= 1 && wrapGap(Math.floor(a / SIDE) - Math.floor(b / SIDE)) <= 1;
function buildGrid() {
neighbors.length = 0; axes.length = 0;
for (let i = 0; i < AREA; i++) {
  const x = i % SIDE, y = Math.floor(i / SIDE);
  const at = (x, y) => WRAP ? ((y + SIDE) % SIDE) * SIDE + (x + SIDE) % SIDE
    : x >= 0 && y >= 0 && x < SIDE && y < SIDE ? y * SIDE + x : -1;
  neighbors[i] = []; axes[i] = [];
  for (const [dx, dy] of [[1,0],[0,1],[1,1],[1,-1]]) {
    const a = at(x+dx,y+dy), b = at(x-dx,y-dy);
    if (a >= 0) neighbors[i].push(a);
    if (b >= 0) neighbors[i].push(b);
    if (a >= 0 && b >= 0) axes[i].push([a,b]);
  }
}
}
buildGrid();
// Changes the board size for every game on the page; a Colony then needs resize() to match.
function setSide(n) {
  n = Math.max(MIN_SIDE, Math.min(MAX_SIDE, Math.round(n)));
  if (n === SIDE) return;
  SIDE = n; AREA = n * n; buildGrid();
}

// cnt[base+k] = neighbors of culture k (the cell itself excluded).
// Four or more neighbors: death. Otherwise the cell adopts the culture with a strict local
// majority, counting itself; any tie that involves its own culture (or no clear winner) keeps it.
// crowd: neighbours that kill by overcrowding (4; with food on crowding does not kill, see Colony.crowd)
function outcome(color, cnt, base, crowd = 4) {
  let total = 0, best = 0, winner = 0, tie = false;
  for (let k = 1; k <= CULTURES; k++) {
    const n = cnt[base+k]; total += n;
    const v = n + (k === color ? 1 : 0);
    if (v > best) { best = v; winner = k; tie = false; } else if (v === best && v > 0) tie = true;
  }
  if (total >= crowd) return 0;
  if (cnt[base+color] + 1 === best || tie) return color;
  return winner;
}
function counts(board) {
  const cnt = new Uint8Array(AREA*STRIDE);
  for (let i=0; i<AREA; i++) { const c = board[i]; if (c) for (const j of neighbors[i]) cnt[j*STRIDE+c]++; }
  return cnt;
}
function mulberry(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0; let t = s;
    t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const SITE_ARRAYS = ['board','clocks','food','cap','kind','ready','depleted','visits','fallow','grow','belly','age','gMat','gBelly','ate','hue','shape','pos','prev'];

class Colony {
  // Wrap edges lives in the shared grid, so switching it rebuilds the neighbour tables.
  get wrap() { return WRAP; }
  // With Varied land on, the same land seed is redrawn to suit the new edges (seamless on a torus).
  // Food kinds: switching on lays out the patches (from the layout seed) and limits each site to its kind's capacity.
  get kinds() { return this._kinds; }
  set kinds(on) {
    on = !!on; if (on === this._kinds) return; this._kinds = on;
    if (!on) { this.kind.fill(0); this.applyCaps(); }
    else if (!this.kind.some(Boolean)) { this.layKinds(this.layout ?? 1); this.applyCaps(); } // a restored map keeps its own patches
  }
  set wrap(on) { on = !!on; if (on !== WRAP) { WRAP = on; buildGrid(); if (this._kinds) this.layKinds(this.layout ?? 1); this.applyCaps(); } }
  constructor() {
    this.race = this.resources = this.migration = this.forgiveness = true;
    this.bellyOn = this.aging = this.selection = this.hueOn = this.gradual = false;
    this.soilMemory = this.thrift = this.conversion = true;
    // experiment switches: soil memory r grows; cells spare the last food; neighbours convert by majority
    this.memory = this.tragedy = this.mini = this.attrition = this.shock = this.progressive = false;
    this._kinds = false; this.placement = 'groups';
    // run-only levers: soil memory r never exceeds memoryCap; regrowth every 1 + floor(r / memorySlow) turns
    this.memoryCap = Infinity; this.memorySlow = 1;
    this.traits = {};
    for (let c = 1; c <= CULTURES; c++) this.traits[c] = {min:3, max:6, raid:true, belly:2, life:15}; // belly: endurance 0.2
    this.cap = new Uint8Array(AREA).fill(CAPACITY); this.kind = new Uint8Array(AREA); this.landSeed = null;
    this.clear();
  }
  clear() {
    const cap = this.cap;
    this.board = new Uint8Array(AREA); this.clocks = new Uint8Array(AREA);
    this.food = cap.slice(); this.cap = cap;
    this.ready = new Uint32Array(AREA); this.depleted = new Uint8Array(AREA);
    this.visits = new Uint32Array(AREA); this.fallow = new Uint16Array(AREA); this.grow = new Uint16Array(AREA);
    this.belly = new Uint16Array(AREA); this.age = new Uint16Array(AREA);
    this.gMat = new Uint8Array(AREA); this.gBelly = new Uint8Array(AREA); this.ate = new Uint8Array(AREA); this.hue = new Uint16Array(AREA);
    this.shape = new Uint8Array(AREA); this.pos = new Uint8Array(AREA); // Gradual culture: origin and worldview
    this.prev = new Uint8Array(AREA); // Culture memory: the culture the cell was before its present one (0 = none)
    this.season = this.turn = 0; this.layout = null; this.nextTragedy = this.nextMini = this.nextShock = 0;
    this.seed = Math.floor(Math.random()*4294967296);
    this.resetStats();
  }
  // A new empty board of n x n sites (land of the same seed is drawn again at the new size).
  resize(n) {
    setSide(n);
    const seed = this.landSeed, kinds = this._kinds;
    this.cap = new Uint8Array(AREA).fill(CAPACITY); this.kind = new Uint8Array(AREA); this.landSeed = null;
    if (kinds) this.layKinds(this.layout ?? 1);
    this.clear();
    this.setLand(seed);
  }
  resetStats() { this.stats = { contested:0, own:0, enemy:0, moved:0, aged:0, budded:0, tragedy:0, mini:0, attrition:0, shock:0 }; }
  roll(n) {
    this.seed = (Math.imul(this.seed,1664525)+1013904223)>>>0;
    return Math.floor(this.seed/4294967296*n);
  }
  mature(c) { const t=this.traits[c]; return t.min+this.roll(t.max-t.min+1); }
  mutate(v, lo, hi) {
    if (this.roll(1000) >= MUTATION*1000) return v;
    return Math.min(hi, Math.max(lo, v + (this.roll(2) ? 1 : -1)));
  }
  // Overcrowding kills only with food off; with food on a crowded cell lives but cannot reproduce.
  get crowd() { return this.resources ? 99 : 4; }
  crowded(i, cnt) { let n = 0; for (let k = 1; k <= CULTURES; k++) n += cnt[i*STRIDE+k]; return n >= 4; }
  endurance(i) { return this.selection ? this.gBelly[i] : this.traits[this.board[i]].belly; } // tenths
  // Slow developers live longer: lifespan scales with the cell's own maturity, relative to the
  // middle of its culture's range (a cell maturing at the middle lives exactly the set lifespan).
  lifespan(c, mat) { const t=this.traits[c]; return Math.max(1, Math.round(t.life*mat*2/(t.min+t.max))); }
  snapshot() {
    const s = {seed:this.seed, season:this.season, turn:this.turn, landSeed:this.landSeed, nextTragedy:this.nextTragedy, nextMini:this.nextMini, nextShock:this.nextShock};
    for (const k of SITE_ARRAYS) s[k]=this[k].slice();
    return s;
  }
  restore(s) {
    for (const k of Object.keys(s)) this[k] = s[k] === null || typeof s[k]==='number' ? s[k] : s[k].slice();
    this.resetStats();
  }
  // Varied land: smooth fertile and barren regions, capacity 0..10. Off: every site holds 10.
  setLand(seed) {
    if (seed === null) { this.landSeed = null; this.applyCaps(); return; }
    this.landSeed = seed >>> 0;
    this.applyCaps();
  }
  // Smooth noise 0..1 over the board from a seed (seamless on the torus with Wrap edges).
  noise(seed) {
    const random = mulberry(seed >>> 0), v = new Float32Array(AREA);
    for (const [size, weight] of [[40, .6], [14, .3], [5, .1]]) {
      let cell = Math.max(2, Math.round(size * SIDE / 200)); // regions keep their share of a smaller board
      // Wrap edges: the noise lattice repeats exactly once across the board, so land flows over the joined edges.
      const period = WRAP ? Math.max(2, Math.round(SIDE / cell)) : 0;
      if (WRAP) cell = SIDE / period;
      const n = WRAP ? period : Math.ceil(SIDE/cell)+2, grid = Float32Array.from({length:n*n}, random);
      const smooth = t => t*t*(3-2*t);
      for (let i=0;i<AREA;i++) {
        const x=(i%SIDE)/cell, y=Math.floor(i/SIDE)/cell, gx=Math.floor(x), gy=Math.floor(y);
        const fx=smooth(x-gx), fy=smooth(y-gy);
        const g = WRAP ? (a,b)=>grid[((gy+b)%n)*n+(gx+a)%n] : (a,b)=>grid[(gy+b)*n+gx+a];
        v[i] += weight*((g(0,0)*(1-fx)+g(1,0)*fx)*(1-fy)+(g(0,1)*(1-fx)+g(1,1)*fx)*fy);
      }
    }
    let lo=Infinity, hi=-Infinity; for (const x of v) { lo=Math.min(lo,x); hi=Math.max(hi,x); }
    for (let i=0;i<AREA;i++) v[i] = (v[i]-lo)/(hi-lo||1);
    return v;
  }
  // Capacity = Varied land (or 10) limited by the food kind's own capacity.
  applyCaps() {
    if (this.landSeed === null) this.cap.fill(CAPACITY);
    else { const v = this.noise(this.landSeed); for (let i=0;i<AREA;i++) this.cap[i] = Math.max(0, Math.min(CAPACITY, Math.round((v[i]-.12)*12))); }
    if (this._kinds) for (let i=0;i<AREA;i++) this.cap[i] = Math.min(this.cap[i], KIND_CAP[this.kind[i]]);
    for (let i=0;i<AREA;i++) if (this.food[i] > this.cap[i]) this.food[i] = this.cap[i];
  }
  // Food kinds in patches: the lowest fifth of one noise field is water, the highest fifth forest;
  // the rest splits by a second field into pasture (a third) and farmland.
  layKinds(seed) {
    const a = this.noise((Math.imul(seed, 2246822519) + 7) >>> 0), b = this.noise((Math.imul(seed, 3266489917) + 11) >>> 0);
    for (let i=0;i<AREA;i++) this.kind[i] = a[i] < .3 ? 1 : a[i] > .7 ? 3 : b[i] < .4 ? 2 : 0;
  }
  // Turns per +1 food on an empty site: the kind's (or progressive) step plus the soil-memory slowdown.
  growStep(i) {
    const f = this.food[i], k = this._kinds ? this.kind[i] : -1;
    const base = k >= 0 ? (KIND_STEP[k] || GROW_STEP[f]) : this.progressive ? GROW_STEP[f] : 1;
    const weight = k >= 0 ? KIND_MEMORY[k] : 1;
    return base + Math.floor(this.visits[i] * weight / this.memorySlow);
  }
  // Forest that was cut bare seeds again only from a neighbouring site that still has food.
  canGrow(i) {
    if (!this._kinds || this.kind[i] !== 3 || this.food[i]) return true;
    for (const j of neighbors[i]) if (this.food[j]) return true;
    return false;
  }
  // The whole starting position (layout, density, cultures, maturity clocks, land) follows from one layout seed.
  randomize(layout = Math.floor(Math.random()*4294967296), cultures = [1,2]) {
    if (this.landSeed !== null) this.setLand((Math.imul(layout, 2654435761) + 12345) >>> 0);
    if (this._kinds) { this.layKinds(layout); this.applyCaps(); }
    this.clear();
    const random = mulberry(layout);
    this.seed = (layout ^ 0x9E3779B9) >>> 0;
    const low = 0.002, high = 0.65; // log-uniform density: from sparse (~80 cells) to dense
    const density = Math.exp(Math.log(low) + random()*Math.log(high/low));
    const pick = () => cultures[this.roll(cultures.length)];
    if (this.placement === 'mixed') {
      for (let i=0;i<AREA;i++) if(random()<density) this.paint(i,pick());
    } else this.placeGroups(random, Math.max(cultures.length*3, Math.round(density*AREA)), cultures);
    if (!this.board.some(Boolean)) { for (let k=0;k<AREA*4 && !this.board.some(Boolean);k++) this.paint(this.roll(AREA),pick()); }
    this.layout = layout >>> 0;
  }
  // Groups: each culture starts as one compact group grown site by site from its centre.
  // 'groups' spreads the centres apart (each people its own homeland); 'origin' puts them side by side around one spot.
  placeGroups(random, total, cultures) {
    const k = cultures.length, each = Math.max(3, Math.floor(total / k)), at = (x, y) => (((y % SIDE) + SIDE) % SIDE) * SIDE + (((x % SIDE) + SIDE) % SIDE);
    const centres = [];
    if (this.placement === 'origin') {
      const cx = Math.floor(random()*SIDE), cy = Math.floor(random()*SIDE), r = Math.max(1, Math.round(Math.sqrt(each) * 0.6));
      for (let c = 0; c < k; c++) { const a = 2*Math.PI*c/k + random(); centres.push([Math.round(cx + r*Math.cos(a)), Math.round(cy + r*Math.sin(a))]); }
    } else {
      const gap = SIDE / Math.ceil(Math.sqrt(k) + 1);
      for (let c = 0; c < k; c++) {
        let best = null, bestD = -1;
        for (let t = 0; t < 60; t++) {
          const x = Math.floor(random()*SIDE), y = Math.floor(random()*SIDE);
          const d = Math.min(Infinity, ...centres.map(([px, py]) => Math.hypot(px - x, py - y)));
          if (d >= gap) { best = [x, y]; break; }
          if (d > bestD) { bestD = d; best = [x, y]; }
        }
        centres.push(best);
      }
    }
    cultures.forEach((c, n) => {
      const [x, y] = centres[n], start = at(Math.max(0, Math.min(SIDE-1, x)), Math.max(0, Math.min(SIDE-1, y))), group = [];
      if (!this.board[start]) { this.paint(start, c); group.push(start); }
      for (let tries = 0; group.length < each && tries < each * 30; tries++) {
        const from = group.length ? group[Math.floor(random()*group.length)] : start, around = neighbors[from], j = around[Math.floor(random()*around.length)];
        if (!this.board[j]) { this.paint(j, c); group.push(j); }
      }
    });
  }
  // A cell leaves (moves, dies or is erased). Exhausting real food starts the rest; a stay on land
  // that was already dead (belly-fed, or a cell placed there by hand) adds no waiting turns.
  leave(i) {
    if (!this.food[i] && this.cap[i]) {
      // one more use of the land: this rest still counts the earlier uses, the next one will be a turn longer
      if (this.ate[i]) { this.depleted[i]=1; this.ready[i]=this.season+REST+1; if (this.soilMemory && this.visits[i] < this.memoryCap) this.visits[i]++; }
    } else if (this.food[i]) this.ready[i]=0;
    this.ate[i]=0; this.grow[i]=0; this.fallow[i]=0;
  }
  paint(i,c) {
    const old=this.board[i];
    if(old===c) return false; // a cell can be placed anywhere; on land without food the rules decide its fate
    if(this.resources && !c) this.leave(i);
    this.board[i]=c; this.fallow[i]=0; this.grow[i]=0;
    if (c) {
      const m=this.mature(c);
      this.clocks[i]=this.gMat[i]=m; this.gBelly[i]=this.traits[c].belly; this.belly[i]=0; // a reserve is earned by eating
      this.age[i]=0; this.ate[i]=0; this.hue[i]=BASE_HUE[c]; this.shape[i]=c; this.pos[i]=PENT_VERTEX[c]; this.prev[i]=0;
    } else this.clocks[i]=this.belly[i]=this.age[i]=this.gMat[i]=this.gBelly[i]=this.ate[i]=this.hue[i]=this.shape[i]=this.pos[i]=this.prev[i]=0;
    return true;
  }
  // Can a cell of culture c with this reserve settle site i? Dead soil only with a reserve of at least one turn.
  eligible(i,c,board,belly,from) {
    if (this.resources && !this.food[i] && !(this.bellyOn && belly >= TURN)) return false;
    const o = board[i];
    if (!o) return true;
    if (!this.race) return false;
    const ally = this.hueOn ? hueDist(this.nhue[i], this.nhue[from]) < KIN : o === c;
    return ally ? !this.resources : this.traits[c].raid; // allies protected with food on; raiding is per culture
  }
  // Would a cell of culture c (from site `from`) placed at a keep its culture there?
  // stays: the parent buds and stays put (otherwise it leaves its site).
  keeps(a,c,cnt,touchB,board,from,stays=false) {
    if (this.hueOn) {
      const h = this.nhue[from], hues = this.hues || (this.hues = new Uint16Array(8));
      let n = 0;
      for (const j of neighbors[a]) {
        if (j === from && !stays) continue; // the parent leaves
        if (j === touchB) hues[n++] = h; // the sibling
        else if (board[j]) hues[n++] = this.nhue[j];
      }
      return hueOutcome(h, hues, n, this.crowd) === -1;
    }
    const t = this.tally || (this.tally = new Uint8Array(STRIDE));
    for (let k=1;k<=CULTURES;k++) t[k]=cnt[a*STRIDE+k];
    if (!stays && adjacent(a, from)) t[c]--; // the parent leaves (an L-shaped step is not next to it)
    if (touchB >= 0) { t[c]++; if (board[touchB]) t[board[touchB]]--; }
    const r=outcome(c,t,0,this.crowd); return this.conversion ? r===c : r!==0;
  }
  // Ways to split in two: pairs of safe neighbouring sites, opposite pairs first.
  // all: every pair, not only opposite ones first.
  splits(i,c,board,cnt,belly,all=false) {
    const safe=(a,b,touch)=>this.eligible(a,c,board,belly,i) && this.keeps(a,c,cnt,touch?b:-1,board,i);
    const options=all?[]:axes[i].filter(([a,b])=>safe(a,b,false)&&safe(b,a,false));
    if(!options.length) {
      const group=neighbors[i];
      for(let j=1;j<group.length;j++) for(let k=0;k<j;k++){
        const a=group[k],b=group[j],touch=neighbors[a].includes(b);
        if(safe(a,b,touch)&&safe(b,a,touch)) options.push([a,b]);
      }
    }
    return options;
  }
  // Ways to bud: one safe site for the daughter, where the parent, staying put, also keeps its culture.
  buds(i,c,board,cnt,belly) {
    const group=neighbors[i], options=[];
    for(const a of group){
      if(!this.eligible(a,c,board,belly,i) || !this.keeps(a,c,cnt,-1,board,i,true)) continue;
      if(adjacent(a,i) && !this.parentKeeps(i,a,c,cnt,board)) continue;
      options.push(a);
    }
    return options;
  }
  parentKeeps(i,a,c,cnt,board) {
    if (this.hueOn) {
      const h = this.nhue[i], hues = this.hues || (this.hues = new Uint16Array(8));
      let n = 0;
      for (const j of neighbors[i]) { if (j === a) hues[n++] = h; else if (board[j]) hues[n++] = this.nhue[j]; }
      return hueOutcome(h, hues, n, this.crowd) === -1;
    }
    const t = this.tally || (this.tally = new Uint8Array(STRIDE));
    for (let k=1;k<=CULTURES;k++) t[k]=cnt[i*STRIDE+k];
    t[c]++; if (board[a]) t[board[a]]--;
    const r=outcome(c,t,0,this.crowd); return this.conversion ? r===c : r!==0;
  }
  // Empty sites around j (site `gone` counts as empty: the parent that leaves it).
  free(j,board,gone=-1) { let n=0; for(const k of neighbors[j]) if(!board[k] || k===gone) n++; return n; }
  // Picks one of the best-scoring options at random.
  best(options,score) {
    let top=-Infinity, picks=[];
    for(const o of options){ const s=score(o); if(s>top){top=s;picks=[];} if(s===top) picks.push(o); }
    return picks[this.roll(picks.length)];
  }
  // Division, in one of two forms: keep the site and take one more (the parent stays, one daughter beside it),
  // or leave the site and take two others. Returns [targets, keeps] or null.
  // On food it keeps its site while the site holds enough food for another full maturity;
  // without food it leaves only if the two daughters land somewhere freer than here.
  division(i,c,board,cnt,belly) {
    const pairs=this.splits(i,c,board,cnt,belly,!this.resources);
    const sites=this.buds(i,c,board,cnt,belly);
    if(!pairs.length && !sites.length) return null;
    if(this.resources){
      const stay=sites.length && (!pairs.length || this.food[i]>=this.gMat[i]); // a cell eats 1 a turn
      if(stay) return [[this.best(sites,a=>this.food[a]+(!board[a]?CAPACITY+1:0))],true];
      return [pairs[this.roll(pairs.length)],false];
    }
    const pairFree=([a,b])=>this.free(a,board,i)+this.free(b,board,i);
    const pair=pairs.length?this.best(pairs,pairFree):null;
    if(pair && (!sites.length || pairFree(pair)>2*this.free(i,board))) return [pair,false];
    return [[this.best(sites,a=>this.free(a,board))],true];
  }
  destination(i,c,board,cnt,belly,minFood=0) {
    let score=-1, options=[];
    for(const j of neighbors[i]) {
      if(this.food[j]<minFood || !this.eligible(j,c,board,belly,i) || !this.keeps(j,c,cnt,-1,board,i)) continue;
      const s=this.food[j]+(!board[j]?CAPACITY+1:0);
      if(s>score){score=s;options=[];}
      if(s===score) options.push(j);
    }
    return options.length?[options[this.roll(options.length)]]:null;
  }
  step() {
    this.resetStats();
    if(this.resources) this.season++;
    // Mass tragedy (experiment): 1000-2000 turns apart, each cell dies with the same chance of 10-20%,
    // so by luck some cultures lose more than others. The emptied sites follow the usual soil rules.
    if(!this.tragedy) this.nextTragedy=0;
    else if(!this.nextTragedy) this.nextTragedy=this.turn+TRAGEDY_MIN+this.roll(TRAGEDY_SPAN);
    if(this.tragedy && this.turn+1>=this.nextTragedy){
      this.nextTragedy=this.turn+1+TRAGEDY_MIN+this.roll(TRAGEDY_SPAN);
      const share=10+this.roll(11);
      for(let i=0;i<AREA;i++) if(this.board[i] && this.roll(100)<share){ this.paint(i,0); this.stats.tragedy++; } // paint(0) applies the soil rules
    }
    // Mini tragedy (experiment): 100-200 turns apart, each cell dies with the same chance of 0.1-1%.
    if(!this.mini) this.nextMini=0;
    else if(!this.nextMini) this.nextMini=this.turn+MINI_MIN+this.roll(MINI_SPAN);
    if(this.mini && this.turn+1>=this.nextMini){
      this.nextMini=this.turn+1+MINI_MIN+this.roll(MINI_SPAN);
      const share=1+this.roll(10); // per mille
      for(let i=0;i<AREA;i++) if(this.board[i] && this.roll(1000)<share){ this.paint(i,0); this.stats.mini++; }
    }
    // Random deaths (experiment): every turn each cell dies with a chance of 1 in 1000.
    if(this.attrition) for(let i=0;i<AREA;i++) if(this.board[i] && this.roll(1000)<1){ this.paint(i,0); this.stats.attrition++; }
    const old=counts(this.board);
    const next=new Uint8Array(AREA), clocks=new Uint8Array(AREA), belly=new Uint16Array(AREA), age=new Uint16Array(AREA);
    const gMat=new Uint8Array(AREA), gBelly=new Uint8Array(AREA), ate=new Uint8Array(AREA), starved=new Uint8Array(AREA), hue=new Uint16Array(AREA);
    const shape=new Uint8Array(AREA), pos=new Uint8Array(AREA), prev=new Uint8Array(AREA);
    const around=new Uint16Array(8), aroundAt=new Int32Array(8), spare=new Uint8Array(AREA);
    const eat=(i,c)=>{
      this.food[i]--; ate[i]=1;
      if(this.bellyOn){
        // Endurance: each meal adds e x (3 - reserve) / 3 turns: the fuller the reserve, the smaller the gain
        const e=(this.selection?gBelly[i]:this.traits[c].belly)*10; // hundredths of a turn per meal
        belly[i]=Math.min(RESERVE_CAP, belly[i]+Math.round(e*(RESERVE_CAP-belly[i])/RESERVE_CAP));
      }
    };
    for(let i=0;i<AREA;i++){
      if(!this.board[i]){
        if(this.resources){
          // regrowth: +1 every 1 + r turns once the rest is over; the more often the site was exhausted, the slower it recovers
          if(this.food[i]<this.cap[i] && this.ready[i]<=this.season && this.canGrow(i) && ++this.grow[i]>=this.growStep(i)){ this.food[i]++; this.grow[i]=0; }
          // forgiveness: only a full, untouched site forgets one use after REST + r turns
          if(this.food[i]<this.cap[i]) this.fallow[i]=0;
          else if(this.forgiveness && this.visits[i] && ++this.fallow[i]>=REST+this.visits[i]){ this.visits[i]--; this.fallow[i]=0; }
        }
        continue;
      }
      this.fallow[i]=0;
      let c, h=this.hue[i], sh=this.shape[i], ps=this.pos[i], pv=this.prev[i];
      if(this.hueOn){
        let n=0;
        for(const j of neighbors[i]) if(this.board[j]){ around[n]=this.hue[j]; aroundAt[n++]=j; }
        const r=hueOutcome(h,around,n,this.crowd);
        if(r===-2) c=0; else if(r===-1) c=this.board[i]; else { c=this.board[aroundAt[r]]; h=around[r]; } // adopt the neighbour's culture
      } else if(this.gradual){
        // Gradual culture: one step across the pentagon towards the majority, never a jump
        const own=this.board[i], w=outcome(own,old,i*STRIDE,this.crowd);
        if(!w) c=0;
        else {
          let goal=0;
          if(w!==own) goal=w;
          else { let rival=0; for(let k=1;k<=CULTURES;k++) if(k!==own) rival=Math.max(rival,old[i*STRIDE+k]); if(old[i*STRIDE+own]+1>rival) goal=own; }
          if(goal) ps=PENT_TOWARD[goal][ps];
          if(goal && this.memory && goal===pv) ps=PENT_TOWARD[goal][ps]; // Culture memory: two steps back towards the culture it was before
          c=PENT_GROUP[ps];
          if(c!==own){ h=BASE_HUE[c]; sh=c; pv=own; } // crossing into another sector: that culture's shape (and hidden hue)
        }
      } else {
        const own=this.board[i];
        c=outcome(own,old,i*STRIDE,this.crowd);
        if(c && !this.conversion) c=own; // experiment: culture passes only from parent to child
        else if(c===own && this.memory && pv && pv!==own){
          // Culture memory: a tie at the top is enough to return to the culture it was before
          let best=0; for(let k=1;k<=CULTURES;k++) best=Math.max(best,old[i*STRIDE+k]+(k===own?1:0));
          if(old[i*STRIDE+pv]>0 && old[i*STRIDE+pv]===best) c=pv;
        }
        if(c && c!==own){ h=BASE_HUE[c]; sh=c; ps=PENT_VERTEX[c]; pv=own; }
      }
      if(c && this.aging && this.age[i]+1>=this.lifespan(c,this.gMat[i])){ c=0; this.stats.aged++; }
      if(c){
        next[i]=c; hue[i]=h; shape[i]=sh; pos[i]=ps; prev[i]=pv; clocks[i]=Math.max(0,this.clocks[i]-1);
        age[i]=Math.min(65535,this.age[i]+1); gMat[i]=this.gMat[i]; gBelly[i]=this.gBelly[i]; belly[i]=this.belly[i]; ate[i]=this.ate[i];
        if(this.resources){
          if(this.food[i]===1 && this.thrift) spare[i]=1; // the last food: the cell waits and decides in the claims (spares the soil)
          else if(this.food[i]) eat(i,c);
          else if(this.bellyOn && belly[i]>=TURN) belly[i]-=TURN; // a turn lived on the reserve
          else starved[i]=1;
        }
      } else if(this.resources) this.leave(i);
    }
    this.ate=ate; this.nhue=hue;
    const cnt=counts(next);
    const actions=[], hungry=[], claims=new Uint8Array(AREA), taken=new Uint8Array(AREA);
    for(let i=0;i<AREA;i++){
      const c=next[i]; if(!c)continue;
      let targets=null;
      if(spare[i]){
        // the last food: move to a richer neighbour (2+ food) rather than exhaust the site; nowhere to go -> eat it now
        if(this.migration) targets=this.destination(i,c,next,cnt,this.bellyOn?belly[i]:0,2);
        if(targets) targets=[targets,false];
        else { spare[i]=0; eat(i,c); }
      }
      if(!targets){
        if(this.resources && !this.food[i]){
          hungry.push(i);
          if(this.migration) targets=this.destination(i,c,next,cnt,this.bellyOn?belly[i]:0);
          if(targets) targets=[targets,false];
        } else if(!clocks[i] && !(this.resources && this.crowded(i,cnt))) targets=this.division(i,c,next,cnt,this.bellyOn?Math.floor(belly[i]/3):0); // daughters carry a third of the reserve
      }
      if(targets){
        const [sites,bud]=targets; targets=sites;
        actions.push([i,targets,bud]);
        for(const j of targets) if(++claims[j]===2)this.stats.contested++;
      }
    }
    if(this.race) for(let k=actions.length-1;k>0;k--){
      const j=this.roll(k+1);[actions[j],actions[k]]=[actions[k],actions[j]];
    }
    for(const [i,targets,bud] of actions){
      const share=Math.floor(belly[i]/3); // division spends a third of the reserve; each new cell gets a third
      if(taken[i] || targets.some(j=>taken[j] || (!this.race && claims[j]>1))) continue;
      const c=next[i], move=!bud && targets.length===1;
      for(const j of targets){
        if(next[j] && (this.hueOn ? hueDist(hue[j],hue[i])<KIN : next[j]===c))this.stats.own++;
        else if(next[j])this.stats.enemy++;
        next[j]=c; taken[j]=1; ate[j]=0; starved[j]=0;
        shape[j]=shape[i]; pos[j]=pos[i]; prev[j]=prev[i]; // new cells and movers carry the memory
        if(move){ clocks[j]=clocks[i]; age[j]=age[i]; gMat[j]=gMat[i]; gBelly[j]=gBelly[i]; belly[j]=belly[i]; hue[j]=hue[i]; }
        else {
          if(this.selection){ gMat[j]=this.mutate(gMat[i],1,10); gBelly[j]=this.mutate(gBelly[i],0,BELLY_MAX); clocks[j]=gMat[j]; }
          else { clocks[j]=gMat[j]=this.mature(c); gBelly[j]=this.traits[c].belly; }
          age[j]=0; belly[j]=share;
          hue[j]=hue[i];
          if(this.hueOn && this.roll(2)===0) hue[j]=(hue[i]+(this.roll(4)?HUE_STEP:360-HUE_STEP))%360; // colour drifts, mostly up the wheel
        }
      }
      if(move)this.stats.moved++;
      if(bud){ this.stats.budded++; clocks[i]=this.selection?gMat[i]:this.mature(c); belly[i]=share; continue; } // the parent stays and matures again
      if(this.resources)this.leave(i);
      next[i]=clocks[i]=belly[i]=age[i]=gMat[i]=gBelly[i]=ate[i]=hue[i]=shape[i]=pos[i]=prev[i]=0;
    }
    // A cell that spared its last food but could not move eats it now (and does not starve).
    for(let i=0;i<AREA;i++) if(spare[i] && next[i] && !taken[i]) eat(i,next[i]);
    // A hungry cell that stayed dies: always without bellies, otherwise only if it found nothing to eat.
    for(const i of hungry) if(next[i] && (!this.bellyOn || starved[i])){
      this.leave(i); next[i]=clocks[i]=belly[i]=age[i]=gMat[i]=gBelly[i]=hue[i]=shape[i]=pos[i]=prev[i]=0;
    }
    // Soil shock (experiment, at the end of the turn): 100-300 turns apart, a patch of neighbouring sites of random size and shape
    // (grown site by site from a random start, up to 5% of the board) loses 1-3 food on each site, never below 0.
    if(!this.shock) this.nextShock=0;
    else if(!this.nextShock) this.nextShock=this.turn+SHOCK_MIN+this.roll(SHOCK_SPAN);
    if(this.shock && this.turn+1>=this.nextShock){
      this.nextShock=this.turn+1+SHOCK_MIN+this.roll(SHOCK_SPAN);
      const size=1+this.roll(Math.max(1,Math.floor(AREA/20))), patch=[this.roll(AREA)], inPatch=new Uint8Array(AREA);
      inPatch[patch[0]]=1;
      for(let tries=0; patch.length<size && tries<size*20; tries++){
        const from=patch[this.roll(patch.length)], around=neighbors[from], j=around[this.roll(around.length)];
        if(!inPatch[j]){ inPatch[j]=1; patch.push(j); }
      }
      for(const i of patch){ const loss=1+this.roll(3); this.food[i]=Math.max(0,this.food[i]-loss); this.grow[i]=0; this.fallow[i]=0; }
      this.stats.shock=patch.length;
    }
    this.board=next;this.clocks=clocks;this.belly=belly;this.age=age;this.gMat=gMat;this.gBelly=gBelly;this.hue=hue;this.shape=shape;this.pos=pos;this.prev=prev;this.nhue=null;this.turn++;
  }
}
