// Desktop UI tests. Run through tests/ui/ui.test.cjs.
const { chromium } = require('playwright');
let URL_, CHROME_, ok, url;

async function run(label, viewport) {
  console.log(`\n== ${label} ==`);
  const browser = await chromium.launch({ executablePath: CHROME_ });
  const ctx = await browser.newContext({ viewport, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('requestfailed', r => errors.push('requestfailed ' + r.url()));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
  await page.goto(url, { waitUntil: 'load' });
  const txt = id => page.locator('#' + id).innerText();
  const ev = (f, a) => page.evaluate(f, a);
  const boardState = () => ev(() => sim.turn + '|' + sim.board.join(''));

  ok(await ev(() => sim.board.every(v => !v)) && await txt('turn') === '0', 'board starts empty, turn 0');
  ok(await page.locator('[data-tool="pan"]').count() === 0 && await page.locator('#contested').count() === 0, 'Pan tool and Last turn block removed');

  async function drag(frac, button = 'left') {
    await page.locator('#board').scrollIntoViewIfNeeded();
    const box = await page.locator('#board').boundingBox();
    const pts = frac.map(([fx, fy]) => [box.x + box.width * fx, box.y + box.height * fy]);
    await page.mouse.move(...pts[0]); await page.mouse.down({ button });
    for (const p of pts.slice(1)) await page.mouse.move(...p, { steps: 6 });
    await page.mouse.up({ button }); await page.waitForTimeout(30);
  }
  await drag([[.2, .2], [.4, .2]]);
  const red = Number(await txt('n1'));
  ok(red > 20, `drag paints red (${red})`);
  await page.click('[data-tool="2"]'); await drag([[.2, .6], [.2, .8]]);
  const blue = Number(await txt('n2')); ok(blue > 20, `drag paints blue (${blue})`);
  await page.click('[data-tool="0"]'); await drag([[.2, .6], [.2, .8]]);
  ok(Number(await txt('n2')) < blue / 4, 'erase works');
  for (const [c, y] of [[3, .3], [4, .4], [5, .5]]) {
    await page.click(`[data-tool="${c}"]`); await drag([[.6, y], [.8, y]]);
    ok(Number(await txt('n' + c)) > 20, `paints culture ${c} (${await txt('n' + c)})`);
  }
  await page.click('[data-tool="1"]');

  // drawn board link round-trip (board + clocks + race seed + traits + rules)
  await page.selectOption('#min2', '7'); await page.selectOption('#max2', '9'); await page.uncheck('#raid1'); await page.check('#selection');
  await page.click('#share');
  const drawnLink = await ev(() => navigator.clipboard.readText());
  ok(/#.*b=/.test(drawnLink) && (await txt('hint')).startsWith('Link copied'), 'Copy link for a drawn board');
  for (let k = 0; k < 25; k++) await page.click('#step');
  const drawnRun = await boardState();

  // randomize
  const pops = [];
  for (let k = 0; k < 6; k++) { await page.click('#random'); pops.push(await ev(() => sim.board.reduce((a, v) => a + (v ? 1 : 0), 0))); }
  ok(new Set(pops).size === 6 && Math.min(...pops) > 20, `Randomize varies density (${pops.join(', ')})`);
  ok(await ev(() => trace.length === 1), 'history resets on Randomize');
  await page.click('#share');
  const layoutLink = await ev(() => navigator.clipboard.readText());
  ok(/l=\d+/.test(layoutLink) && !/b=/.test(layoutLink), 'Copy link for a randomized board uses the layout seed (short link: ' + layoutLink.split('#')[1].length + ' chars)');
  for (let k = 0; k < 25; k++) await page.click('#step');
  const layoutRun = await boardState();

  // step, run, pause, charts
  ok(await ev(() => trace.length === 26 && trace[25][0] === 25), 'history records every turn');
  await page.click('#run'); await page.waitForTimeout(800); await page.click('#run');
  const t1 = Number(await txt('turn')); await page.waitForTimeout(300);
  ok(t1 > 25 && Number(await txt('turn')) === t1 && await txt('status') === 'Paused', `Run / Pause (turn ${t1})`);
  const chartPixels = await ev(() => { const c = document.getElementById('popChart'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let r = 0, b = 0, g = 0; for (let i = 0; i < d.length; i += 4) { if (d[i] > 200 && d[i + 1] < 120 && d[i + 2] < 120) r++; if (d[i + 2] > 200 && d[i] < 120 && d[i + 1] > 130) b++; } const f = document.getElementById('foodChart').getContext('2d').getImageData(0, 0, 400, 100).data; for (let i = 0; i < f.length; i += 4) if (f[i] > 165 && f[i] < 200 && f[i + 1] > 150 && f[i + 2] > 135 && f[i + 2] < 170) g++; return [r, b, g]; });
  ok(chartPixels[0] > 50 && chartPixels[1] > 50 && chartPixels[2] > 20, `charts draw red, blue and food lines (${chartPixels})`);
  const agePixels = await ev(() => { const c = document.getElementById('ageChart'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let r = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 120 && d[i + 2] < 120) r++; return r; });
  ok(agePixels > 20 && await ev(() => trace.at(-1)[8] > 0), `mean age chart draws each culture (${agePixels} red pixels)`);
  await page.locator('#popChart').scrollIntoViewIfNeeded();
  const cb = await page.locator('#popChart').boundingBox();
  await page.mouse.move(cb.x + cb.width * .5, cb.y + cb.height * .5);
  ok(!(await page.locator('#popTip').isHidden()) && /^Turn \d+( · (Red|Blue|Yellow|Green|White) \d+)+$/.test(await txt('popTip')) && /Food [\d.]+%/.test(await txt('foodTip')) && /Mean age (Red|Blue|Yellow|Green|White) [\d.]+/.test(await txt('ageTip')), 'hover shows synced tooltips: ' + await txt('popTip') + ' / ' + await txt('foodTip'));
  await page.mouse.move(5, 5);
  ok(await page.locator('#popTip').isHidden(), 'tooltip hides on leave');
  await page.click('.table summary'); await page.waitForTimeout(100);
  ok(await page.locator('#historyTable tr').count() > 20, 'table view lists the history');

  // restart replays, speed independent of rules
  await page.click('#rewind');
  for (let k = 0; k < 25; k++) await page.click('#step');
  ok(await boardState() === layoutRun, 'Restart replays the same race');
  async function runFor(clicks) {
    await page.click('#rewind'); for (let k = 0; k < clicks; k++) await page.click('#faster');
    await page.click('#run'); await page.waitForTimeout(1000); await page.click('#run');
    for (let k = 0; k < clicks; k++) await page.click('#slower');
    const [n, b] = await ev(() => [sim.turn, sim.board.join('')]);
    await page.click('#rewind'); for (let k = 0; k < n; k++) await page.click('#step');
    return [n, b === await ev(() => sim.board.join(''))];
  }
  const s1 = await runFor(0), s100 = await runFor(2);
  ok(s1[1] && s100[1] && s100[0] > s1[0], `×1 (${s1[0]} turns) and ×100 (${s100[0]} turns) match Step-by-step`);

  // toggles and traits change on the fly without reset
  const before = await boardState();
  for (const t of ['noFood', 'noRace', 'selection', 'gradual', 'raid2', 'pool3']) {
    await page.click('#' + t);
    ok(await boardState() === before, `toggle ${t} without resetting the board`);
    await page.click('#' + t);
  }
  await page.selectOption('#min1', '8');
  ok(await ev(() => sim.traits[1].min === 8 && sim.traits[1].max === 8) && await page.inputValue('#max1') === '8', 'maturity min above max pushes max up');
  await page.selectOption('#max1', '2');
  ok(await ev(() => sim.traits[1].min === 2 && sim.traits[1].max === 2), 'maturity max below min pulls min down');
  ok(await boardState() === before, 'trait edits do not reset the board');

  // migration is part of the core: it always happens
  ok(await ev(() => sim.migration && !document.getElementById('migration')), 'migration is always on, with no checkbox');
  let moved2 = 0; for (let k = 0; k < 40; k++) { await page.click('#step'); moved2 += await ev(() => sim.stats.moved); }
  ok(moved2 > 0, `migration on: migrations happen (${moved2})`);

  // Randomize uses only the ticked cultures
  for (const c of [2, 4, 5]) await page.uncheck('#pool' + c);
  await page.click('#random');
  ok(await ev(() => { const s = new Set(sim.board); s.delete(0); return [...s].sort().join(); }) === '1,3', 'Randomize uses only ticked cultures (red, yellow)');
  await page.uncheck('#pool1'); await page.click('#pool3');
  ok(await page.isChecked('#pool3') && (await txt('hint')).includes('at least one'), 'cannot untick the last culture');
  for (const c of [1, 2, 4, 5]) await page.check('#pool' + c);
  // varied land
  await page.check('#land');
  const land = await ev(() => { const h = new Array(11).fill(0); for (const c of sim.cap) h[c]++; return h; });
  ok(land[0] > 0 && land[10] > 0, 'Varied land: barren to rich sites ' + land.join(','));
  ok(await ev(() => startingPosition().landSeed === sim.landSeed && sim.food.every((f, i) => f <= sim.cap[i])), 'land applies to the board and its starting position');
  await page.click('#random'); const land1 = await ev(() => sim.landSeed); await page.click('#random');
  ok(await ev(g => sim.landSeed !== g, land1), 'Randomize draws new land while Varied land is on');
  await page.click('#share');
  const landLink = await ev(() => navigator.clipboard.readText());
  for (let k = 0; k < 25; k++) await page.click('#step');
  const landRun = await boardState();
  await page.uncheck('#land');
  ok(await ev(() => sim.cap.every(c => c === 10) && sim.landSeed === null), 'Varied land off: flat land again');
  await page.click('#random');

  // soil overlay
  const darkGreen = () => ev(() => { const c = document.getElementById('board'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 46 && d[i] < 60 && d[i + 1] > 42 && d[i + 1] < 56 && d[i + 2] > 36 && d[i + 2] < 50) n++; return n; });
  const g0 = await darkGreen(); await page.check('#soil'); const g1 = await darkGreen();
  ok(g1 > g0 + 1000, `Show soil shades sites by food (${g1} px)`);
  await page.uncheck('#soil');

  // wheel zoom + right-drag pan
  await page.locator('#board').scrollIntoViewIfNeeded();
  const bb = await page.locator('#board').boundingBox();
  await page.mouse.move(bb.x + bb.width * .25, bb.y + bb.height * .25);
  for (let k = 0; k < 2; k++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(30); }
  ok(await txt('zoom') === '4×', 'scroll wheel zooms in');
  ok(await ev(() => originX < 50 && originY < 50), 'wheel zoom keeps the point under the cursor (' + await ev(() => originX + ',' + originY) + ')');
  const o0 = await ev(() => originX + ',' + originY), pop0 = await boardState();
  await drag([[.3, .3], [.6, .6]], 'right');
  ok(await ev(o => originX + ',' + originY !== o, o0) && await boardState() === pop0, 'right-drag pans without painting');
  await page.mouse.move(bb.x + bb.width * .5, bb.y + bb.height * .5);
  for (let k = 0; k < 4; k++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(30); }
  ok(await txt('zoom') === '1×', 'scroll wheel zooms out');
  for (let k = 0; k < 4; k++) await page.click('#in');
  ok(await txt('zoom') === '20×' && await page.locator('#in').isDisabled(), 'zoom buttons still work');
  for (let k = 0; k < 4; k++) await page.click('#out');

  // inspect + soil recovery + forgiveness counter
  await ev(() => { sim.clear(); sim.paint(100 * SIDE + 100, 1); sim.clocks[100 * SIDE + 100] = 250; sim.paint(15 * SIDE + 15, 2); sim.migration = sim.bellyOn = sim.aging = false; snapshot(); draw(); }); // engine flags only, to watch the soil alone
  await page.click('[data-tool="inspect"]');
  await page.locator('#board').click({ position: { x: bb.width * 100.5 / 200, y: bb.height * 100.5 / 200 } });
  ok(/^Site \(101, 101\) · Red · Age 0 ·( Maturity gene \d+ ·)? Food 10\/10/.test(await txt('detail')), 'Inspect: ' + await txt('detail'));
  for (let k = 0; k < 10; k++) await page.click('#step');
  ok(/Empty · Food 0\/10 .*Rest remaining 10/.test(await txt('detail')), 'dies in place and rests: ' + await txt('detail'));
  for (let k = 0; k < 10; k++) await page.click('#step');
  ok((await txt('detail')).includes('Food 0/10'), 'no food during 10 rest turns');
  await page.click('#step'); ok((await txt('detail')).includes('Food 0/10 · Uses 1 · Regrows +1 every 2 turns'), 'r = 1: the first growth tick is not enough: ' + await txt('detail'));
  await page.click('#step'); ok((await txt('detail')).includes('Food 1/10'), 'regrows on turn 12: +1 every 1 + r = 2 turns');
  await ev(() => { sim.forgiveness = true; });
  await ev(() => { sim.visits[100 * SIDE + 100] = 1; sim.fallow[100 * SIDE + 100] = 0; sim.food[100 * SIDE + 100] = 10; draw(); });
  for (let k = 0; k < 5; k++) await page.click('#step');
  ok(/Uses 1 .*Forgiving 5\/11/.test(await txt('detail')), 'Inspect shows forgiveness progress: ' + await txt('detail'));
  for (let k = 0; k < 6; k++) await page.click('#step');
  ok((await txt('detail')).includes('Uses 0 · Regrows +1 every 1 turn'), 'forgiveness erased one use after 10 + 1 full, empty turns: ' + await txt('detail'));
  await ev(() => { sim.migration = sim.bellyOn = sim.aging = true; }); await page.check('#selection');
  await ev(() => { sim.clear(); sim.paint(100 * SIDE + 100, 3); snapshot(); draw(); });
  ok(/Yellow · Age 0\/\d+ · Reserve 0\.00\/3 turns · Maturity gene \d+ · Food 10\/10/.test(await txt('detail')), 'Inspect shows culture, age, reserve and gene: ' + await txt('detail'));
  ok(/Maturity \d\.\d · Endurance 0\.20 · Age 0/.test(await txt('now3')) && await txt('now1') === '—', 'Cultures table shows live averages');
  await page.uncheck('#selection');

  // load links in a fresh page and verify exact reproduction
  for (const [name, link, expect] of [['drawn', drawnLink, drawnRun], ['randomized', layoutLink, layoutRun], ['varied land', landLink, landRun]]) {
    const p2 = await ctx.newPage(); const e2 = [];
    p2.on('pageerror', e => e2.push(String(e)));
    await p2.goto(link.replace(/^.*?(?=#)/, url.replace(/#.*$/, '')), { waitUntil: 'load' });
    if (name === 'drawn') {
      ok(await p2.evaluate(() => sim.traits[2].min === 7 && sim.traits[2].max === 9 && !sim.traits[1].raid && sim.selection && document.getElementById('selection').checked && sim.bellyOn && sim.aging && document.getElementById('min2').value === '7'), 'drawn link restores experiments, the core and color settings');
    }
    for (let k = 0; k < 25; k++) await p2.click('#step');
    ok(await p2.evaluate(() => sim.turn + '|' + sim.board.join('')) === expect && !e2.length, `${name} link reproduces the same 25-turn run`);
    await p2.close();
  }
  const p3 = await ctx.newPage();
  await p3.goto(url.replace(/#.*$/, '') + '#s=1&b=garbage', { waitUntil: 'load' });
  ok(await p3.locator('#hint').innerText() === 'That link could not be read, so the board starts empty.' && await p3.evaluate(() => sim.board.every(v => !v)), 'broken link falls back to an empty board');
  await p3.close();

  const ov = await ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(ov <= 0, `no horizontal overflow (${ov}px)`);
  const vis = await ev(() => document.body.innerText);
  ok(!/[А-Яа-яЁё]/.test(vis), 'all visible text is English');
  await page.click('#random'); for (let k = 0; k < 60; k++) await page.click('#step');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${require('os').tmpdir()}/${label}.png`, fullPage: true });
  ok(errors.length === 0, 'no console/load errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
}

module.exports = async (env) => {
  ({ url: URL_, chrome: CHROME_, ok } = env); url = URL_;
  await run('desktop-wide', { width: 1440, height: 900 });
  await run('desktop-laptop', { width: 1024, height: 700 });
};
