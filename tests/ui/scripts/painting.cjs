// Painting after a long run. Run through tests/ui/ui.test.cjs.
const { chromium } = require('playwright');
let URL_, CHROME_, ok, url;
module.exports = async (env) => {
  ({ url: URL_, chrome: CHROME_, ok } = env); url = URL_;
  const browser = await chromium.launch({ executablePath: CHROME_ });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); const errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL_, { waitUntil: 'load' });
  for (const land of [false, true]) {
    if (land) await page.check('#land');
    await page.click('#random');
    await page.evaluate(() => { for (let k = 0; k < 300; k++) advance(); draw(); });
    const row = 74;
    const before = await page.evaluate(r => { let empty = 0, dead = 0; for (let x = 10; x < 190; x++) { const i = r * SIDE + x; if (!sim.board[i]) { empty++; if (!sim.food[i]) dead++; } } return { empty, dead }; }, row);
    await page.click('[data-tool="4"]');
    await page.locator('#board').scrollIntoViewIfNeeded();
    const box = await page.locator('#board').boundingBox(), y = box.y + box.height * 74.5 / 200;
    await page.mouse.move(box.x + box.width * 10.5 / 200, y); await page.mouse.down();
    await page.mouse.move(box.x + box.width * 189.5 / 200, y, { steps: 40 }); await page.mouse.up();
    const painted = await page.evaluate(r => { let n = 0; for (let x = 10; x < 190; x++) if (sim.board[r * SIDE + x] === 4) n++; return n; }, row);
    ok(painted === 180, `${land ? 'varied land' : 'flat land'}, turn 300: a drag paints every site on the line (${painted}/180; ${before.dead} of ${before.empty} empty sites there had no food)`);
    ok((await page.innerText('#hint')).includes('on land with no food will move or die next turn'), 'the hint explains cells on land with no food');
  }
  ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
};
