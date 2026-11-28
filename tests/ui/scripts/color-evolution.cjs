// New color (colour evolution) in the page: shades on the board, the colour river, colour groups, links, history.
// Run through tests/ui/ui.test.cjs.
const { chromium } = require('playwright');
module.exports = async ({ url, chrome, ok }) => {
  const browser = await chromium.launch({ executablePath: chrome });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  const ev = (f, a) => page.evaluate(f, a);
  async function seek(turn) {
    await ev(t => { const s = document.getElementById('historyTurn'); s.value = t; s.dispatchEvent(new Event('input', { bubbles: true })); }, turn);
    await page.waitForFunction(t => sim.turn === t && document.getElementById('status').textContent !== 'Seeking…', turn, { timeout: 30000 });
  }
  ok(await page.locator('#riverBlock').isHidden() && await page.locator('#groupsReading').isHidden(), 'off by default: no colour river, no colour groups');
  ok(await page.locator('#hueRule').isHidden(), 'New color is hidden from the rules for now');
  await page.evaluate(() => { document.getElementById('hueRule').hidden = false; }); // the code stays: reveal it to test it
  ok((await page.innerText('.rule:has(#hueOn) label')).trim() === 'New color', 'the colour rule is listed as New color');
  await page.locator('.rule:has(#hueOn) button.info').hover();
  ok((await page.innerText('#tooltip')).startsWith('Every cell carries its own shade.'), 'its i explains it');
  for (const c of [2, 3, 4, 5]) await page.uncheck('#pool' + c);
  await page.check('#hueOn');
  ok(await page.locator('#riverBlock').isVisible() && await page.locator('#groupsReading').isVisible(), 'turning it on shows the colour river and the colour groups');
  ok((await page.innerText('[data-tool="5"]')).trim() === 'White (violet)', 'the white tool says it paints violet');
  await page.click('#random');
  await ev(() => { for (let k = 0; k < 400; k++) advance(); draw(); });
  const shades = await ev(() => { const s = new Set(); for (let i = 0; i < AREA; i++) if (sim.board[i]) s.add(sim.hue[i]); return s.size; });
  ok(shades > 10, `one red culture drifts into ${shades} shades in 400 turns`);
  const pixels = await ev(() => { const c = document.getElementById('board'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 16) if (d[i + 3] && (d[i] || d[i + 1] || d[i + 2])) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return seen.size; });
  ok(pixels > 10, `the board draws the shades (${pixels} distinct colours on screen)`);
  const river = await ev(() => { const c = document.getElementById('riverChart'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60 && (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])) > 60) n++; return n; });
  ok(river > 2000, `the colour river is drawn (${river} coloured pixels)`);
  ok(/^\d+$/.test(await page.innerText('#groups')), 'the colour groups count is shown: ' + await page.innerText('#groups'));
  await page.locator('#riverChart').scrollIntoViewIfNeeded();
  const rb = await page.locator('#riverChart').boundingBox();
  await page.mouse.move(rb.x + rb.width * 0.5, rb.y + rb.height * 0.5);
  ok(/^Turn \d+ · \d+ colour groups? · \d+–\d+° \d+%/.test(await page.innerText('#riverTip')), 'hovering the river names the turn, groups and main shades: ' + await page.innerText('#riverTip'));
  await page.mouse.move(5, 5);
  await page.click('[data-tool="inspect"]');
  const cell = await ev(() => sim.board.findIndex(Boolean));
  await page.locator('#board').scrollIntoViewIfNeeded();
  const bb = await page.locator('#board').boundingBox();
  await page.mouse.click(bb.x + bb.width * ((cell % 200) + .5) / 200, bb.y + bb.height * (Math.floor(cell / 200) + .5) / 200);
  ok(/Red line, shade \d+°/.test(await page.innerText('#detail')), 'Inspect shows the shade: ' + await page.innerText('#detail'));
  // history restores shades exactly
  const at200 = await ev(() => 0);
  await seek(200); const s200 = await ev(() => sim.hue.join());
  await seek(380); await seek(200);
  ok(await ev(() => sim.hue.join()) === s200, 'turn history restores every shade exactly');
  // links carry the rule; links made before it still open
  await page.click('#share');
  const link = await ev(() => navigator.clipboard.readText());
  ok(/[?&#]f=[01]{12}(&|$)/.test(link.split('#')[1].replace(/^/, '#')), 'links now carry 12 flags');
  const p2 = await ctx.newPage(); await p2.goto(link.replace(/^.*?(?=#)/, url), { waitUntil: 'load' });
  ok(await p2.evaluate(() => !sim.hueOn && !document.getElementById('hueOn').checked && document.getElementById('hueRule').hidden), 'while New color is hidden, a link cannot switch it on');
  await p2.close();
  const old = link.replace(/f=([01]{7})[01]{4}([01])/, 'f=$1$2');
  const p3 = await ctx.newPage(); await p3.goto(old.replace(/^.*?(?=#)/, url), { waitUntil: 'load' });
  ok(await p3.evaluate(() => !sim.hueOn && sim.board.some(Boolean)), 'an older 8-flag link still opens, with New color off');
  await p3.close();
  await page.uncheck('#hueOn');
  ok(await page.locator('#groupsReading').isHidden() && await page.locator('#riverBlock').isVisible(), 'turning it off hides the groups but keeps the river of the turns already recorded');
  ok((await page.innerText('[data-tool="5"]')).trim() === 'White', 'the white tool is white again');
  ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await page.check('#hueOn'); await page.click('#random'); await ev(() => { for (let k = 0; k < 600; k++) advance(); draw(); });
  await page.locator('#board').scrollIntoViewIfNeeded(); await page.screenshot({ path: require('os').tmpdir() + '/color-board.png' });
  await page.locator('#riverBlock').scrollIntoViewIfNeeded(); await page.locator('#riverBlock').screenshot({ path: require('os').tmpdir() + '/color-river.png' });
  await browser.close();
};
