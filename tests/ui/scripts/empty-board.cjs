// Nothing to run on an empty board. Run through tests/ui/ui.test.cjs.
const { chromium } = require('playwright');
let URL_, CHROME_, ok, url;
module.exports = async (env) => {
  ({ url: URL_, chrome: CHROME_, ok } = env); url = URL_;
  const browser = await chromium.launch({ executablePath: CHROME_ });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); const errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL_, { waitUntil: 'load' });
  const st = () => page.innerText('#status');
  ok(await page.isDisabled('#run') && await page.isDisabled('#step') && await st() === 'Empty board', 'empty board: Run and Step disabled, status "Empty board"');
  ok(await page.getAttribute('#run', 'title') === 'Draw cells or press Randomize first.', 'Run says what to do');
  await page.evaluate(() => { document.getElementById('run').disabled = false; document.getElementById('run').click(); });
  await page.waitForTimeout(400);
  ok(await page.evaluate(() => sim.turn === 0 && !running), 'even a forced click does not run an empty board');
  const box = await page.locator('#board').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  ok(!(await page.isDisabled('#run')) && !(await page.isDisabled('#step')) && await st() === 'Paused', 'one painted cell enables Run and Step');
  await page.click('[data-tool="0"]'); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  ok(await page.isDisabled('#run') && await st() === 'Empty board', 'erasing it disables them again');
  await page.click('#random');
  ok(!(await page.isDisabled('#run')), 'Randomize enables Run');
  ok(await page.locator('#reroll').count() === 0, 'there is no New race button');
  // extinction during a run: one cell with 1 food, no migration. With endurance (core) eating the last food is not
  // starving, so it lives turn 1 and dies on turn 2.
  await page.evaluate(() => { sim.clear(); sim.paint(100 * SIDE + 100, 1); sim.clocks[100 * SIDE + 100] = 250; sim.food[100 * SIDE + 100] = 1; sim.migration = false; snapshot(); draw(); }); // engine flag only: the core keeps it on in normal play
  await page.click('#run');
  await page.waitForFunction(() => !running, null, { timeout: 10000 });
  const turn = await page.evaluate(() => sim.turn);
  await page.waitForTimeout(500);
  ok(turn === 2 && await page.evaluate(() => sim.turn) === 2, `the run stops by itself when the last cell dies (turn ${turn}) and the turn stops counting`);
  ok(await st() === 'All cells died' && await page.isDisabled('#run') && await page.isDisabled('#step'), 'status "All cells died", Run and Step disabled');
  ok((await page.getAttribute('#step', 'title')).startsWith('All cells have died.'), 'Step explains why');
  await page.click('#rewind');
  ok(!(await page.isDisabled('#run')) && await page.evaluate(() => sim.turn === 0 && sim.board.some(Boolean)), 'Restart brings the cell back and Run works again');
  // going back in history also re-enables
  await page.click('#step'); await page.click('#step');
  ok(await page.isDisabled('#step'), 'stepping into extinction disables Step');
  await page.evaluate(() => { const s = document.getElementById('historyTurn'); s.value = 0; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => sim.turn === 0 && document.getElementById('status').textContent !== 'Seeking…');
  ok(!(await page.isDisabled('#step')) && await st() === 'Paused', 'seeking back to a turn with cells enables Step');
  ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
};
