// Isolate an idea: each mode switches the right rules and draws a fitting board. Run through tests/ui/ui.test.cjs.
const { chromium } = require('playwright');
module.exports = async ({ url, chrome, ok }) => {
  const browser = await chromium.launch({ executablePath: chrome });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => setBoardSize(60));
  const state = () => page.evaluate(() => ({ pop: sim.board.reduce((a, v) => a + (v ? 1 : 0), 0), cults: new Set(Array.from(sim.board).filter(Boolean)).size,
    dividing: sim.dividing, eating: sim.eating, conversion: sim.conversion, resources: sim.resources, note: !document.getElementById('isolateNote').hidden }));
  await page.selectOption('#isolate', 'population'); let s = await state();
  ok(s.dividing && !s.resources && !s.conversion && s.cults === 1 && s.note, 'Population only: division without food or culture change, one culture, a note');
  await page.selectOption('#isolate', 'culture'); s = await state();
  ok(!s.dividing && !s.eating && s.conversion && s.cults === 5 && s.pop > 2500, `Culture only: a nearly full mixed board, no division or eating (${s.pop} cells)`);
  const before = s.pop; await page.evaluate(() => { for (let k = 0; k < 20; k++) advance(); }); s = await state();
  ok(s.pop === before, 'Culture only: nobody is born or dies');
  await page.selectOption('#isolate', 'soil'); s = await state();
  ok(!s.dividing && s.eating && !s.conversion && s.cults === 1 && await page.isChecked('#soil'), 'Soil only: eating wanderers of one culture, soil shown');
  await page.selectOption('#isolate', ''); s = await state();
  ok(s.dividing && s.eating && s.conversion && s.resources && !s.note && s.cults >= 2, 'Everything: the full game again');
  ok(!errors.length, 'no page errors: ' + errors.join(' | '));
  await browser.close();
};
