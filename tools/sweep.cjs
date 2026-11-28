// Headless experiment runner: plays many games with engine.js (no drawing) across CPU cores
// and writes one CSV row per game. Usage:
//   node tools/sweep.cjs plan.json out.csv
// plan.json: {"side":80,"turns":1500,"seeds":[1,2,3],"cultures":[1,2,3,4,5],
//             "configs":[{"name":"base","flags":{...},"land":false,"traits":{...}}, ...]}
'use strict';
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm');
const FLAGS = ['race','resources','migration','forgiveness','bellyOn','aging','selection','budding','leap'];
const NEEDS_FOOD = ['migration','forgiveness','bellyOn'];
const COLUMNS = ['config','seed','extinct','extinctTurn','survivors','topShare','popFinal','popMean','popCV',
  'frozen','desert','meanVisits','meanMat','meanBelly','meanAge','budded','ms'];

function play(job) {
  const ctx = { Math, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float32Array, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8') +
    ';this.Colony=Colony;this.setSide=setSide;this.AREA=()=>AREA;', ctx);
  const t0 = Date.now();
  ctx.setSide(job.side);
  const s = new ctx.Colony(); s.resize(job.side);
  for (const f of FLAGS) if (job.flags[f] !== undefined) s[f] = job.flags[f];
  if (!s.resources) for (const f of NEEDS_FOOD) s[f] = false;
  if (job.traits) for (const c of Object.keys(s.traits)) Object.assign(s.traits[c], job.traits[c] || job.traits['*'] || {});
  if (job.land && s.resources) s.setLand(job.seed * 7919 >>> 0);
  s.randomize(job.seed, job.cultures);
  const area = ctx.AREA();
  let extinctTurn = -1, budded = 0, frozenFor = 0, prev = s.board.slice();
  const pops = [];
  for (let t = 1; t <= job.turns; t++) {
    s.step(); budded += s.stats.budded || 0;
    let n = 0; for (let i = 0; i < area; i++) if (s.board[i]) n++;
    if (t > job.turns / 2) pops.push(n);
    if (!n) { extinctTurn = t; break; }
    let same = true; for (let i = 0; i < area && same; i++) if (s.board[i] !== prev[i]) same = false;
    frozenFor = same ? frozenFor + 1 : 0; prev = s.board.slice();
  }
  const by = new Array(6).fill(0); let mat = 0, bel = 0, age = 0, n = 0, desert = 0, visits = 0;
  for (let i = 0; i < area; i++) {
    const c = s.board[i];
    if (c) { by[c]++; n++; mat += s.gMat[i]; bel += s.belly[i]; age += s.age[i]; }
    if (s.resources && s.cap[i] && !c && s.food[i] === 0) desert++;
    visits += s.visits[i];
  }
  const mean = pops.length ? pops.reduce((a, b) => a + b, 0) / pops.length : 0;
  const sd = pops.length ? Math.sqrt(pops.reduce((a, b) => a + (b - mean) ** 2, 0) / pops.length) : 0;
  return { config: job.name, seed: job.seed, extinct: extinctTurn >= 0 ? 1 : 0, extinctTurn,
    survivors: by.filter(Boolean).length, topShare: n ? +(Math.max(...by) / n).toFixed(3) : 0,
    popFinal: n, popMean: Math.round(mean), popCV: mean ? +(sd / mean).toFixed(3) : 0,
    frozen: frozenFor >= 50 ? 1 : 0, desert: +(desert / area).toFixed(3), meanVisits: +(visits / area).toFixed(3),
    meanMat: n ? +(mat / n).toFixed(2) : 0, meanBelly: n ? +(bel / n).toFixed(2) : 0, meanAge: n ? +(age / n).toFixed(1) : 0,
    budded, ms: Date.now() - t0 };
}

if (!isMainThread) {
  parentPort.on('message', job => parentPort.postMessage(job ? play(job) : null));
} else {
  const [planFile, outFile] = process.argv.slice(2);
  const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
  const jobs = [];
  for (const cfg of plan.configs) for (const seed of plan.seeds)
    jobs.push({ name: cfg.name, flags: cfg.flags || {}, land: !!cfg.land, traits: cfg.traits || plan.traits,
      side: plan.side || 80, turns: plan.turns || 1500, seed, cultures: plan.cultures || [1,2,3,4,5] });
  const out = fs.createWriteStream(outFile); out.write(COLUMNS.join(',') + '\n');
  let next = 0, done = 0; const t0 = Date.now();
  const workers = Math.min(jobs.length, Number(process.env.WORKERS) || os.cpus().length);
  for (let w = 0; w < workers; w++) {
    const worker = new Worker(__filename);
    const feed = () => worker.postMessage(next < jobs.length ? jobs[next++] : null);
    worker.on('message', row => {
      if (!row) return;
      out.write(COLUMNS.map(k => row[k]).join(',') + '\n'); done++;
      if (done % 20 === 0 || done === jobs.length) process.stderr.write(`${done}/${jobs.length} games, ${((Date.now()-t0)/1000).toFixed(0)}s\n`);
      if (done === jobs.length) out.end(() => process.exit(0));
      else if (next < jobs.length) feed(); else worker.terminate();
    });
    feed();
  }
}
