// Hand of God. Run through tests/ui/ui.test.cjs.
const { chromium } = require('playwright');
let URL_, CHROME_, ok, url;
module.exports = async (env) => {
  ({ url: URL_, chrome: CHROME_, ok } = env); url = URL_;
  const browser = await chromium.launch({ executablePath: CHROME_ });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); const errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL_, { waitUntil: 'load' });
  const ev = (f, a) => page.evaluate(f, a);
  const state = () => ev(() => sim.turn + '|' + sim.board.join('') + '|' + sim.food.join('') + '|' + sim.clocks.join(''));
  const pos = () => page.innerText('#historyPosition');
  async function seek(turn) {
    await ev(t => { const s = document.getElementById('historyTurn'); s.value = t; s.dispatchEvent(new Event('input', { bubbles: true })); }, turn);
    await page.waitForFunction(t => sim.turn === t && document.getElementById('status').textContent !== 'Seeking…', turn, { timeout: 30000 });
  }
  async function drawLine(tool, row) {
    await page.click(`[data-tool="${tool}"]`);
    await page.locator('#board').scrollIntoViewIfNeeded();
    const b = await page.locator('#board').boundingBox(), y = b.y + b.height * (row + .5) / 200;
    await page.mouse.move(b.x + b.width * 60.5 / 200, y); await page.mouse.down();
    await page.mouse.move(b.x + b.width * 139.5 / 200, y, { steps: 20 }); await page.mouse.up();
  }
  await page.click('#random');
  const orig = new Map();
  for (let t = 1; t <= 40; t++) { await page.click('#step'); orig.set(t, await state()); }
  await seek(20);
  const baseBefore = await ev(() => baseline.board.join(''));
  await drawLine(5, 100);
  ok(await ev(() => sim.turn) === 20 && await pos() === '20 / 20', 'drawing at turn 20 keeps the turn and branches there (20 / 20)');
  ok(await ev(() => { let n = 0; for (let x = 60; x < 140; x++) if (sim.board[100 * SIDE + x] === 5) n++; return n; }) === 80, 'the 80 white cells are on the board');
  ok(await ev(b => baseline.board.join('') === b, baseBefore) && await ev(() => trace.length === 21), 'the starting position is untouched and the charts keep turns 0-20');
  ok(/^Hand of God at turn 20: \d+ cells placed\. Run goes on from here; the old future is replaced\./.test(await page.innerText('#hint')), 'hint: ' + await page.innerText('#hint'));
  ok(await ev(() => document.querySelectorAll('#historyMarks span').length) === 1, 'a gold tick marks the turn');
  const after20 = await state();
  for (let k = 0; k < 20; k++) await page.click('#step');
  ok(await pos() === '40 / 40' && await state() !== orig.get(40), 'the run goes on from there on a new path');
  const end = await state();
  await seek(19); ok(await state() === orig.get(19), 'turn 19 is still the original history');
  await seek(20); ok(await state() === after20, 'turn 20 comes back with the drawn cells');
  await seek(30); for (let k = 0; k < 10; k++) await page.click('#step');
  ok(await state() === end, 'replaying from turn 30 reaches exactly the same turn 40');
  const markLeft = await ev(() => document.querySelector('#historyMarks span').style.left);
  ok(markLeft === '50%', `the tick sits at turn 20 of 40 (${markLeft})`);
  // erase at turn 35 too: second tick, erased count in hint
  await seek(35); await drawLine(0, 100);
  ok((await page.innerText('#hint')).includes('erased') && await ev(() => document.querySelectorAll('#historyMarks span').length) === 2 && await pos() === '35 / 35', 'erasing is a Hand of God too: second tick, branch at 35');
  // turn 0 still edits the starting position
  await seek(0); await drawLine(2, 150);
  ok(await pos() === '0 / 0' && await ev(() => baseline.board[150 * SIDE + 100] === 2) && await ev(() => document.querySelectorAll('#historyMarks span').length) === 0, 'drawing at turn 0 changes the starting position, as before');
  // keyboard painting at a later turn is a Hand of God too
  for (let k = 0; k < 5; k++) await page.click('#step');
  await page.click('[data-tool="4"]');
  await page.locator('#board').focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press(' ');
  ok((await page.innerText('#hint')).startsWith('Hand of God at turn 5') && await pos() === '5 / 5', 'Space on the board at turn 5 is a Hand of God');
  await page.click('#rewind');
  ok(await pos() === '0 / 0' && await ev(() => document.querySelectorAll('#historyMarks span').length) === 0, 'Restart returns to the starting position without the hand');
  ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await page.click('#random'); for (let k = 0; k < 60; k++) await page.click('#step');
  await seek(25); await drawLine(5, 90); for (let k = 0; k < 30; k++) await page.click('#step'); await seek(28);
  await page.locator('.timeline').scrollIntoViewIfNeeded(); const tb = await page.locator('.timeline').boundingBox();
  await page.screenshot({ path: require('os').tmpdir() + '/hand.png', clip: { x: tb.x - 10, y: tb.y - 300, width: tb.width + 20, height: tb.height + 310 } });
  await browser.close();
};
