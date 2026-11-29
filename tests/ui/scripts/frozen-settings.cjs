// Frozen dependent settings. Run through tests/ui/ui.test.cjs.
const { chromium } = require('playwright');
let URL_, CHROME_, ok, url;
module.exports = async (env) => {
  ({ url: URL_, chrome: CHROME_, ok } = env); url = URL_;
  const browser = await chromium.launch({ executablePath: CHROME_ });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL_, { waitUntil: 'load' });
  const col = (key) => page.evaluate(k => [1, 2, 3, 4, 5].map(c => document.getElementById(k + c).disabled), key);
  const allFrozen = async k => (await col(k)).every(Boolean), allOpen = async k => (await col(k)).every(x => !x);
  const headFrozen = k => page.evaluate(n => [...document.querySelectorAll('.traits thead th')].find(th => th.textContent.trim().startsWith(n)).classList.contains('frozen'), k);
  async function seek(turn) {
    await page.evaluate(t => { const s = document.getElementById('historyTurn'); s.value = t; s.dispatchEvent(new Event('input', { bubbles: true })); }, turn);
    await page.waitForFunction(t => sim.turn === t && document.getElementById('status').textContent !== 'Seeking…', turn, { timeout: 30000 });
  }
  // core rules are always on: no checkboxes for them, their columns are open
  ok(await page.evaluate(() => ['race', 'resources', 'migration', 'forgiveness', 'bellyOn', 'aging'].every(id => !document.getElementById(id))), 'core rules have no checkboxes');
  ok(await page.evaluate(() => sim.race && sim.resources && sim.migration && sim.forgiveness && sim.bellyOn && sim.aging), 'core rules are on');
  ok(await allOpen('life') && await allOpen('belly') && await allOpen('raid'), 'Lifespan, Endurance and Raids are open');
  ok(await allOpen('min') && await allOpen('max') && await allOpen('pool'), 'Matures in and In Randomize never freeze');
  // No race freezes Raids; No food freezes Endurance and Varied land
  await page.check('#noRace'); ok(!(await page.evaluate(() => sim.race)) && await allFrozen('raid') && await headFrozen('Raids'), 'No race: Raids frozen');
  ok(await page.getAttribute('#raid3', 'title') === 'Raids need the race: turn off No race to set them.', 'a frozen field says what to turn off');
  await page.uncheck('#noRace'); ok(await allOpen('raid'), 'race back: Raids open');
  await page.selectOption('#belly3', '4');
  await page.check('#noFood');
  ok(!(await page.evaluate(() => sim.resources)) && await allFrozen('belly') && await page.inputValue('#belly3') === '4', 'No food: Endurance frozen, value kept');
  ok(await page.evaluate(() => document.getElementById('land').disabled && document.getElementById('land').closest('.rule').classList.contains('frozen')), 'No food: Varied land frozen');
  ok(await page.evaluate(() => ['selection', 'gradual', 'wrap', 'noRace'].every(id => !document.getElementById(id).disabled)), 'independent options stay open');
  await page.uncheck('#noFood');
  ok(await page.evaluate(() => sim.resources && !document.getElementById('land').disabled) && await allOpen('belly'), 'food back: all open');
  // turn history: freezing follows the turn shown
  await page.click('#random');
  for (let k = 0; k < 5; k++) await page.click('#step');
  await page.check('#noRace');
  for (let k = 0; k < 5; k++) await page.click('#step');
  await seek(3); ok(await allOpen('raid') && !(await page.isChecked('#noRace')), 'seek before No race was turned on: Raids open');
  await seek(8); ok(await allFrozen('raid') && await page.isChecked('#noRace'), 'seek after: Raids frozen');
  // links carry the experiments and the freezing follows them
  await page.click('#share');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const p2 = await ctx.newPage(); await p2.goto(link.replace(/^.*?(?=#)/, URL_), { waitUntil: 'load' });
  ok(await p2.evaluate(() => !sim.race && document.getElementById('noRace').checked && [1, 2, 3, 4, 5].every(c => document.getElementById('raid' + c).disabled)), 'opening a link sets No race and freezes Raids');
  await p2.close();
  // an older link with core rules off opens with the core on
  const old = link.replace(/r=([01]{2})[01]{4}/, 'r=$10000');
  const p3 = await ctx.newPage(); await p3.goto(old.replace(/^.*?(?=#)/, URL_), { waitUntil: 'load' });
  ok(await p3.evaluate(() => sim.migration && sim.forgiveness && sim.bellyOn && sim.aging), 'a link with core rules off opens with the core on');
  await p3.close();
  ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await page.locator('section.cultures').scrollIntoViewIfNeeded();
  const cb = await page.locator('section.cultures').boundingBox(); await page.screenshot({ path: require('os').tmpdir() + '/frozen.png', clip: { x: cb.x, y: cb.y, width: cb.width, height: 300 } });
  await browser.close();
};
