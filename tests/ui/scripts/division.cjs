// Division and Gradual culture in the page: checkboxes, play, links. Run through tests/ui/ui.test.cjs.
const { chromium } = require('playwright');
module.exports = async ({ url, chrome, ok }) => {
  const browser = await chromium.launch({ executablePath: chrome });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  ok(await page.locator('#budding').count() === 0 && await page.locator('#leap').count() === 0, 'no Budding or L-shaped reach checkboxes: division always has both forms');
  // one lone cell, food off, room all round: it keeps its site and places one daughter
  await page.check('#noFood');
  await page.evaluate(() => { sim.clear(); const i = 100 * SIDE + 100; sim.paint(i, 1); sim.clocks[i] = 0; snapshot(); draw(); });
  await page.click('#step');
  ok(await page.evaluate(() => sim.board[100 * SIDE + 100] === 1 && sim.board.filter(Boolean).length === 2), 'a lone cell keeps its site and one daughter appears');
  await page.uncheck('#noFood');
  await page.click('#random'); await page.evaluate(() => { for (let k = 0; k < 60; k++) advance(); draw(); });
  ok(await page.evaluate(() => sim.turn === 60 && sim.board.some(Boolean)), 'a random game plays');
  await page.click('#share');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  ok(/[?&#]r=[01]{11}(&|$)/.test(link.split('#')[1].replace(/^/, '#')), 'links carry 11 flags');
  // a 12-flag r link from when Budding was a checkbox: its bit is dropped, the rest read in place
  const withBud = link.replace(/r=([01]{8})([01]{3})/, (m, a, b) => 'r=' + a + '1' + b);
  const p3 = await ctx.newPage(); await p3.goto(withBud, { waitUntil: 'load' });
  ok(await p3.evaluate(() => !('budding' in sim) && sim.board.some(Boolean) && sim.wrap === false), 'an older link with Budding opens, the bit ignored');
  await p3.close();
  // a 13-flag f link (with L-shaped reach and Budding)
  const f13 = link.replace(/r=([01]{8})([01]{3})/, (m, a, b) => 'f=' + a + '11' + b);
  const p6 = await ctx.newPage(); await p6.goto(f13, { waitUntil: 'load' });
  ok(await p6.evaluate(() => sim.board.some(Boolean) && !('leap' in sim)), 'an older link with L-shaped reach and Budding opens');
  await p6.close();
  // Gradual culture: checkbox, drawing, links
  ok(await page.isVisible('#gradual') && !(await page.isChecked('#gradual')), 'Gradual culture is in Rules, off by default');
  await page.selectOption('#placement', 'mixed'); // cultures must meet to drift
  ok(await page.evaluate(() => sim.placement === 'mixed' && sim.board.some(Boolean)), 'Placement: Mixed re-randomizes the board');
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
  const p5 = await ctx.newPage(); await p5.goto(glink.replace(/r=([01]{8})([01])[01]([01])/, (m, a, w, l) => 'f=' + a + '00' + w + l), { waitUntil: 'load' });
  ok(await p5.evaluate(() => !sim.gradual), 'an older 12-flag link opens with Gradual culture off');
  await p5.close();
  ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
};
