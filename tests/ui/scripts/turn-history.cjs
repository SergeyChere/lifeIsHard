// Timeline UI tests. Run through tests/ui/ui.test.cjs.
const { chromium } = require('playwright');
let URL_, CHROME_, ok, url;
module.exports = async (env) => {
  ({ url: URL_, chrome: CHROME_, ok } = env); url = URL_;
  const browser = await chromium.launch({ executablePath: CHROME_ });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
  await page.goto(URL_, { waitUntil: 'load' });
  const ev = (f, a) => page.evaluate(f, a);
  const state = () => ev(() => sim.turn + '|' + sim.board.join('') + '|' + sim.food.join('') + '|' + sim.clocks.join(''));
  async function seek(turn) {
    await ev(t => { const s = document.getElementById('historyTurn'); s.value = t; s.dispatchEvent(new Event('input', { bubbles: true })); }, turn);
    await page.waitForFunction(t => sim.turn === t && document.getElementById('status').textContent !== 'Seeking…', turn, { timeout: 30000 });
  }
  ok(await page.isDisabled('#historyTurn') && (await page.innerText('#historyPosition')) === '0 / 0', 'slider starts disabled at 0 / 0');
  await page.check('#selection');
  await page.click('#random');
  const rec = new Map();
  for (let t = 1; t <= 70; t++) { await page.click('#step'); if ([5, 10, 15, 33, 64, 70].includes(t)) rec.set(t, await state()); }
  ok((await page.innerText('#historyPosition')) === '70 / 70' && !(await page.isDisabled('#historyTurn')), 'slider tracks the run: 70 / 70');
  ok(/^Saved moments: \d+ · [\d.]+ MB of 8\.0 MB · one every \d+ turns$/.test(await page.innerText('#historyMemory')), 'memory line: ' + await page.innerText('#historyMemory'));
  for (const t of [33, 5, 64, 70, 10]) { await seek(t); ok(await state() === rec.get(t), `seek to turn ${t} restores it exactly`); }
  ok((await page.innerText('#historyPosition')) === '10 / 70', 'position reads 10 / 70 in the past');
  const traceLen = await ev(() => trace.length);
  for (let k = 0; k < 5; k++) await page.click('#step');
  ok(await state() === rec.get(15) && await ev(() => trace.length) === traceLen, 'Step from the past replays the recorded run without duplicating the charts');
  await page.check('#noRace');
  ok((await page.innerText('#historyPosition')) === '15 / 15' && await ev(() => trace.length === 16 && trace.at(-1)[0] === 15), 'changing a rule in the past starts a new branch (15 / 15) and trims the charts');
  for (let k = 0; k < 10; k++) await page.click('#step');
  ok((await page.innerText('#historyPosition')) === '25 / 25' && await ev(() => !sim.race), 'the branch grows with the new rule');
  await seek(12); await seek(20);
  ok(await ev(() => sim.race === false && document.getElementById('noRace').checked === true), 'rules shown follow the turn: No race after the branch point');
  await seek(14);
  ok(await ev(() => sim.race === true && document.getElementById('noRace').checked === false), 'and the race before it');
  // painting in the past makes a new starting position
  await seek(8);
  const box = await page.locator('#board').boundingBox();
  // the stroke must change something: pick a culture that is not already on the top-left strip
  const tool = await ev(() => { const seen = new Set(); for (let i = 0; i < AREA; i++) if (sim.board[i]) seen.add(sim.board[i]); for (const c of [5,4,3,2,1]) if (!seen.has(c)) return c; return 5; });
  await page.click(`[data-tool="${tool}"]`);
  await page.mouse.move(box.x + 20, box.y + 20); await page.mouse.down(); await page.mouse.move(box.x + 120, box.y + 20, { steps: 5 }); await page.mouse.up();
  ok((await page.innerText('#historyPosition')) === '8 / 8' && await ev(() => sim.turn === 8 && trace.length === 9), 'drawing in the past is a Hand of God: the run branches at turn 8');
  // land toggled mid-run survives Restart
  for (let k = 0; k < 12; k++) await page.click('#step');
  await page.check('#land');
  const seed = await ev(() => sim.landSeed);
  await page.click('#rewind');
  ok(await ev(s => sim.turn === 0 && sim.landSeed === s && document.getElementById('land').checked, seed), 'Restart keeps land changed during the run');
  // long fast run: memory stays in budget and any turn can be rebuilt exactly
  await page.click('#faster'); await page.click('#faster');
  await page.click('#run'); await page.waitForTimeout(25000); await page.click('#run');
  const info = await ev(() => ({ last: timeline.last, points: timeline.points.length, bytes: timeline.bytes, budget: timeline.budget, stride: timeline.stride }));
  ok(info.last > 300 && info.points <= 256 && info.bytes <= info.budget, `long run: ${info.last} turns kept in ${info.points} moments, ${(info.bytes / 1048576).toFixed(1)} MB, one every ${info.stride} turns`);
  const target = Math.floor(info.last * 0.6) + 3;
  const t0 = Date.now(); await seek(target); const took = Date.now() - t0;
  const exact = await ev(() => {
    const r = new Colony(); r.restore(baseline);
    for (const k of RULE_FLAGS) r[k] = sim[k]; r.traits = structuredClone(sim.traits);
    while (r.turn < sim.turn) r.step();
    return ['board', 'food', 'clocks', 'belly', 'age', 'gMat', 'gBelly', 'visits', 'cap'].every(k => r[k].join() === sim[k].join());
  });
  ok(exact, `turn ${target} rebuilt from a saved moment matches a full replay from the start (seek took ${took} ms)`);
  ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
};
