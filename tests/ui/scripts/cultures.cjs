// Randomize / Reset cultures. Run through tests/ui/ui.test.cjs.
const { chromium } = require('playwright');
let URL_, CHROME_, ok, url;
module.exports = async (env) => {
  ({ url: URL_, chrome: CHROME_, ok } = env); url = URL_;
  const browser = await chromium.launch({ executablePath: CHROME_ });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL_, { waitUntil: 'load' });
  const ev = (f, a) => page.evaluate(f, a);
  const traits = () => ev(() => JSON.stringify(sim.traits));
  const valid = () => ev(() => [1, 2, 3, 4, 5].every(c => { const t = sim.traits[c]; return t.min >= 1 && t.max <= 10 && t.min <= t.max && t.belly >= 0 && t.belly <= BELLY_MAX && t.life >= 20 && t.life <= 150 && t.life % 10 === 0 && typeof t.raid === 'boolean'; }));
  const shown = () => ev(() => [1, 2, 3, 4, 5].every(c => { const t = sim.traits[c]; return +document.getElementById('min' + c).value === t.min && +document.getElementById('max' + c).value === t.max && +document.getElementById('belly' + c).value === t.belly && +document.getElementById('life' + c).value === t.life && document.getElementById('raid' + c).checked === t.raid; }));
  async function seek(turn) {
    await ev(t => { const s = document.getElementById('historyTurn'); s.value = t; s.dispatchEvent(new Event('input', { bubbles: true })); }, turn);
    await page.waitForFunction(t => sim.turn === t && document.getElementById('status').textContent !== 'Seeking…', turn, { timeout: 30000 });
  }
  await page.click('#random');
  for (let k = 0; k < 10; k++) await page.click('#step');
  const board = await ev(() => sim.turn + '|' + sim.board.join(''));
  const before = await traits();
  const seen = new Set();
  for (let k = 0; k < 6; k++) {
    await page.click('#randomCultures');
    seen.add(await traits());
    ok(await valid() && await shown(), `randomized settings are in range and shown in the table (${k + 1})`);
  }
  ok(seen.size === 6 && !seen.has(before), 'each press gives new settings');
  ok(await ev(() => new Set([1, 2, 3, 4, 5].map(c => JSON.stringify(sim.traits[c]))).size) >= 3, 'cultures differ from each other');
  ok(await ev(() => sim.turn + '|' + sim.board.join('')) === board, 'the board and turn are untouched');
  ok((await page.innerText('#hint')).startsWith('Each culture now has its own settings'), 'hint confirms');
  const random = await traits();
  for (let k = 0; k < 5; k++) await page.click('#step');
  await seek(5);
  ok(await traits() === before && await shown(), 'turn history: before the press the old settings come back');
  await seek(12);
  ok(await traits() === random && await shown(), 'after the press the random settings return');
  await page.click('#share');
  const link = await ev(() => navigator.clipboard.readText());
  const p2 = await ctx.newPage(); await p2.goto(link.replace(/^.*?(?=#)/, URL_), { waitUntil: 'load' });
  ok(await p2.evaluate(() => JSON.stringify(sim.traits)) === random, 'Copy link carries the random culture settings');
  await p2.close();
  await page.click('#resetCultures');
  ok(await ev(() => [1, 2, 3, 4, 5].every(c => JSON.stringify(sim.traits[c]) === JSON.stringify({ min: 3, max: 6, raid: true, belly: 2, life: 60 }))) && await shown(), 'Reset cultures restores the equal defaults');
  ok((await page.innerText('#historyPosition')) === '12 / 12', 'a press in the past starts a new branch like any other setting');
  ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
};
