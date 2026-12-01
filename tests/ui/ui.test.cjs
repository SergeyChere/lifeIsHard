// Browser tests: each script drives the real page in Chromium through Playwright.
// The site is served locally under /lifeIsHard/, the same path as on GitHub Pages.
// Needs `npm install` and `npx playwright install chromium` (or CHROME_PATH pointing at Chrome).
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json'};
let playwright = null;
try { playwright = require('playwright'); } catch { /* reported as a skip below */ }

let server, url;
test.before(async () => {
  server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!pathname.startsWith('/lifeIsHard/')) { res.writeHead(404); return res.end(); }
    const file = path.join(root, pathname.slice('/lifeIsHard/'.length) || 'index.html');
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream'});
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}/lifeIsHard/`;
});
test.after(() => server && server.close());

const skip = playwright ? false : 'Playwright is not installed: run npm install and npx playwright install chromium';
for (const [name, file] of [
  ['drawing, Randomize, playback, charts, rules, soil, zoom, Inspect, links', 'main-ui.cjs'],
  ['turn history: exact seeking, replay, branches, memory budget', 'turn-history.cjs'],
  ['Hand of God: draw in the past and run on from there', 'hand-of-god.cjs'],
  ['Randomize cultures and Reset cultures', 'cultures.cjs'],
  ['settings freeze while the rule they need is off', 'frozen-settings.cjs'],
  ['info icons explain every rule and culture setting', 'info-tips.cjs'],
  ['nothing runs on an empty board; a run stops when all cells die', 'empty-board.cjs'],
  ['division and gradual culture: checkboxes, play, links', 'division.cjs'],
  ['cells can be painted anywhere, even on exhausted land', 'painting.cjs'],
  ['New color (hidden for now): shades, the colour river, colour groups, links', 'color-evolution.cjs'],
  ['board size from 10 × 10 to 200 × 200', 'board-size.cjs'],
  ['Isolate an idea: each mode runs one mechanism on a fitting board', 'isolate.cjs']
]) {
  test(name, {skip, timeout: 300000}, async () => { // a stuck scenario fails after 5 minutes instead of hanging the run
    const failed = [];
    await require('./scripts/' + file)({url, chrome: process.env.CHROME_PATH || undefined,
      ok: (condition, message) => { if (!condition) failed.push(message); }});
    assert.deepEqual(failed, [], 'failed checks:\n  ' + failed.join('\n  '));
  });
}
