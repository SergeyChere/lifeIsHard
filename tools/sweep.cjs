// Headless experiment runner: plays many games with engine.js (no drawing) across CPU cores
// and writes one CSV row per game. Usage:
//   node tools/sweep.cjs plan.json out.csv
// plan.json: {"side":80,"turns":1500,"seeds":[1,2,3],"cultures":[1,2,3,4,5],
//             "configs":[{"name":"base","flags":{...},"land":false,"traits":{...}}, ...]}
'use strict';
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm');
const FLAGS = ['race','resources','migration','forgiveness','bellyOn','aging','selection','soilMemory','thrift','conversion','memory','tragedy','mini','shock','progressive','kinds','attrition'];
const NEEDS_FOOD = ['migration','forgiveness','bellyOn'];
const COLUMNS = ['config','seed','density','peakTurn','peakPop','allDie','allLive','extinct','extinctTurn','survivors','alive250','alive500','oneTurn','topShare','popFinal','popMean','popCV',
  'turnover','frozen','desert','poor','usedLand','meanVisits','maxVisits','spared','meanBelly','meanAge','ms'];

function play(job) {
  const ctx = { Math, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float32Array, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8') +
    ';this.Colony=Colony;this.setSide=setSide;this.AREA=()=>AREA;', ctx);
  const t0 = Date.now();
  ctx.setSide(job.side);
  const s = new ctx.Colony(); s.resize(job.side);
  for (const f of FLAGS) if (job.flags[f] !== undefined) s[f] = job.flags[f];
  if (job.params) Object.assign(s, job.params); // numeric levers, e.g. memoryCap, memorySlow
  if (!s.resources) for (const f of NEEDS_FOOD) s[f] = false;
  if (job.traits) for (const c of Object.keys(s.traits)) Object.assign(s.traits[c], job.traits[c] || job.traits['*'] || {});
  if (job.land && s.resources) s.setLand(job.seed * 7919 >>> 0);
  s.randomize(job.seed, job.cultures);
  const area = ctx.AREA();
  let extinctTurn = -1, frozenFor = 0, prev = s.board.slice(), alive250 = 0, alive500 = 0, oneTurn = -1, changes = 0, ct = 0;
  const startPop = s.board.reduce((a, v) => a + (v ? 1 : 0), 0);
  const startCults = new Set(Array.from(s.board).filter(Boolean)).size;
  const pops = [], curve = [], aliveCurve = [], ageCurve = []; let peakPop = startPop, peakTurn = 0;
  for (let t = 1; t <= job.turns; t++) {
    s.step();
    let n = 0; const by = [0,0,0,0,0,0], ch = []; let diff = 0;
    for (let i = 0; i < area; i++) { const c = s.board[i]; if (c) { n++; by[c]++; } if ((c > 0) !== (prev[i] > 0)) diff++; }
    const alive = by.filter(Boolean).length;
    if (t === 250) alive250 = alive; if (t === 500) alive500 = alive;
    if (oneTurn < 0 && alive <= 1) oneTurn = t;
    if (n > peakPop) { peakPop = n; peakTurn = t; }
    if (t % 10 === 0) { curve.push(n); aliveCurve.push(alive); let a = 0; for (let i = 0; i < area; i++) if (s.board[i]) a += s.age[i]; ageCurve.push(n ? +(a / n).toFixed(2) : null); }
    if (t > job.turns / 2) { pops.push(n); changes += diff; ct++; }
    if (!n) { extinctTurn = t; for (let k = t + 1; k <= job.turns; k++) if (k % 10 === 0) { curve.push(0); aliveCurve.push(0); ageCurve.push(null); } break; }
    frozenFor = diff === 0 && s.board.every((v, i) => v === prev[i]) ? frozenFor + 1 : 0; prev = s.board.slice();
  }
  const by = new Array(6).fill(0); let bel = 0, age = 0, n = 0, desert = 0, poor = 0, visits = 0, used = 0, maxV = 0, land = 0;
  for (let i = 0; i < area; i++) {
    const c = s.board[i];
    if (c) { by[c]++; n++; bel += s.belly[i]; age += s.age[i]; }
    if (!s.cap[i]) continue; land++;
    if (s.resources && !c && s.food[i] === 0) desert++;
    if (s.resources && !c && s.food[i] * 2 < s.cap[i]) poor++;
    visits += s.visits[i]; if (s.visits[i]) used++; maxV = Math.max(maxV, s.visits[i]);
  }
  const mean = pops.length ? pops.reduce((a, b) => a + b, 0) / pops.length : 0;
  const sd = pops.length ? Math.sqrt(pops.reduce((a, b) => a + (b - mean) ** 2, 0) / pops.length) : 0;
  return { curve, aliveCurve, ageCurve, peakTurn, peakPop, allDie: extinctTurn >= 0 ? 1 : 0,
    allLive: by.filter(Boolean).length === 5 && startCults === 5 ? 1 : 0, config: job.name, seed: job.seed, density: +(startPop / area).toFixed(4), extinct: extinctTurn >= 0 ? 1 : 0, extinctTurn,
    survivors: by.filter(Boolean).length, alive250, alive500, oneTurn, topShare: n ? +(Math.max(...by) / n).toFixed(3) : 0,
    popFinal: n, popMean: Math.round(mean), popCV: mean ? +(sd / mean).toFixed(3) : 0,
    turnover: ct ? +(changes / ct / area).toFixed(4) : 0, frozen: frozenFor >= 50 ? 1 : 0,
    desert: +(desert / (land || 1)).toFixed(3), poor: +(poor / (land || 1)).toFixed(3), usedLand: +(used / (land || 1)).toFixed(3),
    meanVisits: +(visits / (land || 1)).toFixed(3), maxVisits: maxV, spared: 0,
    meanBelly: n ? +(bel / n / 100).toFixed(2) : 0, meanAge: n ? +(age / n).toFixed(1) : 0, ms: Date.now() - t0 };
}

if (!isMainThread) {
  parentPort.on('message', job => parentPort.postMessage(job ? play(job) : null));
} else {
  const [planFile, outFile] = process.argv.slice(2);
  const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
  const jobs = [];
  for (const cfg of plan.configs) for (const seed of plan.seeds)
    jobs.push({ name: cfg.name, flags: cfg.flags || {}, params: cfg.params, land: !!cfg.land, traits: cfg.traits || plan.traits,
      side: plan.side || 80, turns: plan.turns || 1500, seed, cultures: plan.cultures || [1,2,3,4,5] });
  const out = fs.createWriteStream(outFile); out.write(COLUMNS.join(',') + '\n');
  const curves = {}; // config -> sums of population, cultures alive and mean age every 10 turns
  const curveFile = outFile.replace(/\.csv$/, '') + '-curves.json';
  let next = 0, done = 0; const t0 = Date.now();
  const workers = Math.min(jobs.length, Number(process.env.WORKERS) || os.cpus().length);
  for (let w = 0; w < workers; w++) {
    const worker = new Worker(__filename);
    const feed = () => worker.postMessage(next < jobs.length ? jobs[next++] : null);
    worker.on('message', row => {
      if (!row) return;
      out.write(COLUMNS.map(k => row[k]).join(',') + '\n'); done++;
      const cv = curves[row.config] || (curves[row.config] = { games: 0, pop: [], alive: [], age: [], ageN: [] });
      cv.games++;
      row.curve.forEach((v, k) => { cv.pop[k] = (cv.pop[k] || 0) + v; cv.alive[k] = (cv.alive[k] || 0) + row.aliveCurve[k];
        if (row.ageCurve[k] !== null) { cv.age[k] = (cv.age[k] || 0) + row.ageCurve[k]; cv.ageN[k] = (cv.ageN[k] || 0) + 1; } });
      if (done === jobs.length) fs.writeFileSync(curveFile, JSON.stringify(Object.fromEntries(Object.entries(curves).map(([k, c]) =>
        [k, { games: c.games, pop: c.pop.map(v => +(v / c.games).toFixed(1)), alive: c.alive.map(v => +(v / c.games).toFixed(2)),
              age: c.age.map((v, i) => +(v / c.ageN[i]).toFixed(2)) }]))));
      if (done % 20 === 0 || done === jobs.length) process.stderr.write(`${done}/${jobs.length} games, ${((Date.now()-t0)/1000).toFixed(0)}s\n`);
      if (done === jobs.length) out.end(() => process.exit(0));
      else if (next < jobs.length) feed(); else worker.terminate();
    });
    feed();
  }
}
