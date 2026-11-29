// Board size: from 10 x 10 to 200 x 200, chosen in the Board panel.
// Run through tests/ui/ui.test.cjs.
const { chromium } = require('playwright');
module.exports = async ({ url, chrome, ok }) => {
  const browser = await chromium.launch({ executablePath: chrome });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  const ev = (f, a) => page.evaluate(f, a);
  const options = await ev(() => [...document.getElementById('boardSize').options].map(o => o.value));
  ok(options.length === 20 && options[0] === '10' && options.at(-1) === '200' && await page.inputValue('#boardSize') === '200', 'sizes 10 to 200 in steps of 10, 200 chosen');
  await page.click('#random');
  await page.selectOption('#boardSize', '10');
  ok(await ev(() => SIDE === 10 && sim.board.length === 100 && !sim.board.some(Boolean) && sim.turn === 0), 'choosing 10 × 10 starts a new empty 10 × 10 board');
  ok(await page.innerText('#dims') === '10 × 10' && (await page.innerText('#hint')).startsWith('New empty 10 × 10 board'), 'the size is shown and the hint explains');
  ok(await page.isDisabled('#run') && await page.innerText('#historyPosition') === '0 / 0', 'nothing to run yet; history starts fresh');
  // paint the centre site by mouse
  await page.locator('#board').scrollIntoViewIfNeeded();
  const b = await page.locator('#board').boundingBox();
  await page.mouse.click(b.x + b.width * 5.5 / 10, b.y + b.height * 5.5 / 10);
  ok(await ev(() => sim.board[5 * 10 + 5] === 1), 'a click paints the site under the pointer on the small board');
  await page.click('#random');
  ok(await ev(() => sim.board.some(Boolean) && sim.board.length === 100), 'Randomize fills the small board');
  for (let k = 0; k < 15; k++) if (!(await page.isDisabled('#step'))) await page.click('#step');
  ok(await ev(() => sim.turn > 0 && sim.board.length === 100), 'it runs: turn ' + await ev(() => sim.turn));
  ok(await ev(() => zoomLevels.join()) === '1,2' && await page.isDisabled('#out'), 'zoom offers only levels that show at least 5 sites (1×, 2×)');
  await page.click('#in'); ok(await page.innerText('#zoom') === '2×' && await page.isDisabled('#in'), 'zoom 2× is the closest on 10 × 10');
  await page.click('#out');
  await page.check('#soil');
  const soil = await ev(() => { const c = document.getElementById('board'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 20 && d[i + 1] > 20) n++; return n; });
  ok(soil > 1000, 'Show soil draws the small board');
  await page.uncheck('#soil');
  // link carries the size
  await page.click('[data-tool="2"]'); await page.mouse.click(b.x + b.width * 1.5 / 10, b.y + b.height * 1.5 / 10);
  await page.click('#share');
  const link = await ev(() => navigator.clipboard.readText());
  const start = await ev(() => baseline.board.join(''));
  ok(/[#&]n=10(&|$)/.test(link.slice(link.indexOf('#'))), 'Copy link stores the size (n=10)');
  const p2 = await ctx.newPage(); await p2.goto(link.replace(/^.*?(?=#)/, url), { waitUntil: 'load' });
  ok(await p2.evaluate(s => SIDE === 10 && sim.board.join('') === s && document.getElementById('boardSize').value === '10', start), 'the link opens the same 10 × 10 board');
  await p2.close();
  // a middle size with every rule on
  await page.selectOption('#boardSize', '50');
  for (const id of ['bellyOn', 'aging', 'selection', 'land']) await page.check('#' + id);
  await page.click('#random');
  await ev(() => { for (let k = 0; k < 150; k++) advance(); draw(); });
  ok(await ev(() => SIDE === 50 && sim.cap.length === 2500 && sim.cap.some(c => c === 0) && sim.turn === 150), '50 × 50 with all rules runs 150 turns, varied land included');
  await ev(() => { const s = document.getElementById('historyTurn'); s.value = 60; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => sim.turn === 60 && document.getElementById('status').textContent !== 'Seeking…');
  ok(await ev(() => sim.board.length === 2500), 'turn history works on the 50 × 50 board');
  // Wrap edges: a torus; the link carries it and an older link opens with it off
  await page.selectOption('#boardSize', '20');
  ok(!(await page.isChecked('#wrap')) && await ev(() => !sim.wrap && neighbors[0].length === 3), 'Wrap edges is off by default: a corner has 3 neighbours');
  await page.check('#wrap');
  ok(await ev(() => sim.wrap && neighbors[0].length === 8 && neighbors[0].includes(SIDE * SIDE - 1)), 'Wrap edges on: the corner has 8 neighbours, the far corner among them');
  await page.click('#random'); await ev(() => { for (let k = 0; k < 40; k++) advance(); draw(); });
  await page.click('#share');
  const wrapLink = await ev(() => navigator.clipboard.readText());
  const p3 = await ctx.newPage(); await p3.goto(wrapLink.replace(/^.*?(?=#)/, url), { waitUntil: 'load' });
  ok(await p3.evaluate(() => sim.wrap && document.getElementById('wrap').checked && neighbors[0].length === 8), 'a link carries Wrap edges');
  await p3.close();
  const p4 = await ctx.newPage(); await p4.goto(wrapLink.replace(/^.*?(?=#)/, url).replace(/r=([01]{8})[01]{2}([01])/, (m, a, l) => 'f=' + a + '00' + l), { waitUntil: 'load' });
  ok(await p4.evaluate(() => !sim.wrap && neighbors[0].length === 3), 'an older 11-flag link opens with Wrap edges off');
  await p4.close();
  await page.uncheck('#wrap');
  await page.selectOption('#boardSize', '200');
  ok(await ev(() => SIDE === 200 && sim.board.length === 40000) && await page.innerText('#dims') === '200 × 200', 'back to 200 × 200');
  ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
};
