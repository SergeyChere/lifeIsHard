// Budding and Gradual culture in the page: checkboxes, play, links. Run through tests/ui/ui.test.cjs.
const { chromium } = require('playwright');
module.exports = async ({ url, chrome, ok }) => {
  const browser = await chromium.launch({ executablePath: chrome });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  ok(await page.isVisible('#budding') && await page.locator('#leap').count() === 0, 'Budding is in Rules; L-shaped reach is gone');
  ok(await page.evaluate(() => !sim.budding) && !(await page.isChecked('#budding')), 'Budding is off by default');
  await page.check('#budding');
  ok(await page.evaluate(() => sim.budding), 'the checkbox switches Budding on');
  // one lone cell, food off: it buds and stays
  await page.uncheck('#resources');
  await page.evaluate(() => { sim.clear(); const i = 100 * SIDE + 100; sim.paint(i, 1); sim.clocks[i] = 0; snapshot(); draw(); });
  await page.click('#step');
  ok(await page.evaluate(() => sim.board[100 * SIDE + 100] === 1 && sim.board.filter(Boolean).length === 2), 'a lone cell buds: the parent stays and one daughter appears');
  await page.check('#resources');
  await page.click('#random'); await page.evaluate(() => { for (let k = 0; k < 60; k++) advance(); draw(); });
  ok(await page.evaluate(() => sim.turn === 60 && sim.board.some(Boolean)), 'a random game plays with Budding on');
  await page.click('#share');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const p2 = await ctx.newPage(); await p2.goto(link, { waitUntil: 'load' });
  ok(await p2.evaluate(() => sim.budding && document.getElementById('budding').checked), 'a link carries Budding');
  await p2.close();
  const old = link.replace(/r=([01]{8})[01]{3}([01])/, 'f=$1$2');
  const p3 = await ctx.newPage(); await p3.goto(old, { waitUntil: 'load' });
  ok(await p3.evaluate(() => !sim.budding && sim.board.some(Boolean)), 'an older 9-flag link opens with Budding off');
  await p3.close();
  // a 13-flag link from before L-shaped reach was removed: its knight bit is ignored, the rest is read in place
  const withLeap = link.replace(/r=([01]{9})([01]{2})([01])/, (m, a, b, c) => 'f=' + a + '1' + b + c);
  const p6 = await ctx.newPage(); await p6.goto(withLeap, { waitUntil: 'load' });
  ok(await p6.evaluate(() => sim.budding && !('leap' in sim && sim.leap) && sim.board.some(Boolean)), 'an older link with L-shaped reach on opens, the knight move ignored');
  await p6.close();
  // Gradual culture: checkbox, drawing, links
  ok(await page.isVisible('#gradual') && !(await page.isChecked('#gradual')), 'Gradual culture is in Rules, off by default');
  await page.check('#gradual');
  ok(await page.evaluate(() => sim.gradual), 'the checkbox switches Gradual culture on');
  await page.evaluate(() => { for (let k = 0; k < 40; k++) advance(); draw(); });
  ok(await page.evaluate(() => sim.board.some((c, i) => c && sim.pos[i] !== PENT_VERTEX[c]) && sim.board.every((c, i) => !c || PENT_GROUP[sim.pos[i]] === c)),
     'cells drift away from their corners and their culture always matches their sector');
  await page.click('#share');
  const glink = await page.evaluate(() => navigator.clipboard.readText());
  const p4 = await ctx.newPage(); await p4.goto(glink, { waitUntil: 'load' });
  ok(await p4.evaluate(() => sim.gradual && document.getElementById('gradual').checked), 'a link carries Gradual culture');
  await p4.close();
  const p5 = await ctx.newPage(); await p5.goto(glink.replace(/r=([01]{9})([01])[01]([01])/, (m, a, w, l) => 'f=' + a + '0' + w + l), { waitUntil: 'load' });
  ok(await p5.evaluate(() => !sim.gradual), 'an older 12-flag link opens with Gradual culture off');
  await p5.close();
  ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
};
