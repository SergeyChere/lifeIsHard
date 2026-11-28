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
  // defaults: Old age off, Endurance off, Race on
  ok(await allFrozen('life') && await headFrozen('Lifespan'), 'Old age off: Lifespan frozen');
  ok(await allFrozen('belly') && await headFrozen('Endurance'), 'Endurance off: Endurance column frozen');
  ok(await allOpen('raid') && !(await headFrozen('Raids')), 'Race on: Raids open');
  ok(await allOpen('min') && await allOpen('max') && await allOpen('pool'), 'Matures in and In Randomize never freeze');
  await page.check('#aging');
  ok(await allOpen('life') && !(await headFrozen('Lifespan')), 'Old age on: Lifespan unfrozen');
  await page.selectOption('#life3', '120');
  await page.uncheck('#aging');
  ok(await allFrozen('life') && await page.inputValue('#life3') === '120' && await page.evaluate(() => sim.traits[3].life === 120), 'frozen again, value kept (Yellow 120)');
  ok(await page.getAttribute('#life3', 'title') === 'Turn on Old age to set lifespans.', 'a frozen field says what to turn on');
  await page.check('#bellyOn'); ok(await allOpen('belly'), 'Endurance on: Endurance column unfrozen');
  await page.uncheck('#race'); ok(await allFrozen('raid') && await headFrozen('Raids'), 'Race off: Raids frozen');
  await page.check('#race'); ok(await allOpen('raid'), 'Race on again: Raids open');
  // Food off freezes the rules that need it, and the Endurance column with them
  await page.uncheck('#resources');
  const rules = await page.evaluate(() => ['migration', 'forgiveness', 'bellyOn', 'land'].map(id => [document.getElementById(id).disabled, document.getElementById(id).closest('.rule').classList.contains('frozen')]));
  ok(rules.every(([d, f]) => d && f), 'Food off: Migration, Soil forgiveness, Bellies and Varied land frozen');
  ok(await page.isChecked('#bellyOn') && await page.isChecked('#migration'), 'their checked state is kept');
  ok(await allFrozen('belly'), 'Food off freezes the Endurance column even with Endurance on');
  ok(await page.evaluate(() => ['race', 'aging', 'selection', 'resources'].every(id => !document.getElementById(id).disabled)), 'independent rules stay open');
  await page.check('#resources');
  ok(await page.evaluate(() => ['migration', 'forgiveness', 'bellyOn', 'land'].every(id => !document.getElementById(id).disabled)) && await allOpen('belly'), 'Food on: all unfrozen');
  // the info icon of a frozen rule still explains
  await page.uncheck('#resources');
  await page.locator('.rule:has(#land) button.info').hover();
  ok((await page.innerText('#tooltip')).endsWith('Needs Food & soil recovery.'), 'frozen rule tooltip says what it needs');
  await page.check('#resources');
  // turn history: freezing follows the turn shown
  await page.click('#random');
  for (let k = 0; k < 5; k++) await page.click('#step');
  await page.check('#aging');
  for (let k = 0; k < 5; k++) await page.click('#step');
  await seek(3); ok(await allFrozen('life'), 'seek before Old age was turned on: Lifespan frozen');
  await seek(8); ok(await allOpen('life'), 'seek after: Lifespan open');
  // links carry the rules and the freezing follows them
  await page.uncheck('#race');
  await page.click('#share');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const p2 = await ctx.newPage(); await p2.goto(link.replace(/^.*?(?=#)/, URL_), { waitUntil: 'load' });
  ok(await p2.evaluate(() => [1, 2, 3, 4, 5].every(c => document.getElementById('raid' + c).disabled && !document.getElementById('life' + c).disabled)), 'opening a link freezes by its rules (Race off, Old age on)');
  await p2.close();
  ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await page.locator('section.cultures').scrollIntoViewIfNeeded();
  const cb = await page.locator('section.cultures').boundingBox(); await page.screenshot({ path: require('os').tmpdir() + '/frozen.png', clip: { x: cb.x, y: cb.y, width: cb.width, height: 300 } });
  await browser.close();
};
