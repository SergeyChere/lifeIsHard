// Info tooltips. Run through tests/ui/ui.test.cjs.
const { chromium } = require('playwright');
let URL_, CHROME_, ok, url;
module.exports = async (env) => {
  ({ url: URL_, chrome: CHROME_, ok } = env); url = URL_;
  const browser = await chromium.launch({ executablePath: CHROME_ });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }); const errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL_, { waitUntil: 'load' });
  const infos = page.locator('button.info:visible');
  ok(await infos.count() === 28, `28 visible info icons (6 core rules, 10 experiments, placement, isolate, Wrap edges, Varied land, Show soil, Board size, 6 culture columns): ${await infos.count()}`);
  const n = await infos.count(); let inside = 0;
  for (let k = 0; k < n; k++) {
    const b = infos.nth(k); await b.scrollIntoViewIfNeeded(); await b.hover();
    await page.waitForFunction(tip => { const e = document.getElementById('tooltip'); return !e.hidden && e.textContent === tip; }, await b.getAttribute('data-tip'), { timeout: 3000 }).catch(() => {});
    const t = await page.evaluate(() => { const e = document.getElementById('tooltip'); const r = e.getBoundingClientRect(); return { hidden: e.hidden, text: e.textContent, ok: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; });
    if (!t.hidden && t.text.length > 30 && t.ok && t.text === await b.getAttribute('data-tip')) inside++;
    else console.log('   bad tip', k, t);
  }
  ok(inside === n, `every icon shows its text on hover, fully inside the window (${inside}/${n})`);
  await page.mouse.move(5, 5);
  ok(await page.locator('#tooltip').isHidden(), 'tooltip hides when the pointer leaves');
  const before = await page.isChecked('#selection');
  const selInfo = page.locator('.rule:has(#selection) button.info');
  await selInfo.click();
  ok(await page.isChecked('#selection') === before && await page.evaluate(() => sim.selection) === before, 'clicking the i does not toggle the rule');
  ok((await page.innerText('#tooltip')).startsWith('Daughters inherit'), 'Selection explains itself');
  await page.keyboard.press('Escape'); ok(await page.locator('#tooltip').isHidden(), 'Escape hides it');
  await page.locator('#selection').focus(); await page.keyboard.press('Tab');
  ok(await page.evaluate(() => document.activeElement.classList.contains('info')) && !(await page.locator('#tooltip').isHidden()), 'keyboard focus on the i shows the tooltip');
  ok(await page.evaluate(() => document.activeElement.getAttribute('aria-describedby') === 'tooltip'), 'screen readers get the text through aria-describedby');
  await page.click('label:has(#selection)');
  ok(await page.isChecked('#selection') !== before, 'clicking the rule name still toggles it');
  ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  const rules = page.locator('aside section:has(#noFood)'); await rules.scrollIntoViewIfNeeded();
  await page.locator('.rule:has(#noFood) button.info').hover();
  const rb = await rules.boundingBox(); await page.screenshot({ path: require('os').tmpdir() + '/tips1.png', clip: { x: rb.x - 340, y: rb.y - 10, width: rb.width + 360, height: rb.height + 60 } });
  const head = page.locator('.cultures-head'); await page.locator('section.cultures').scrollIntoViewIfNeeded();
  await page.locator('th:has-text("Lifespan") button.info').hover();
  const cb = await page.locator('section.cultures').boundingBox(); await page.screenshot({ path: require('os').tmpdir() + '/tips2.png', clip: { x: cb.x, y: cb.y, width: cb.width, height: 260 } });
  await browser.close();
};
