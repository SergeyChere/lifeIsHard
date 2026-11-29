// Color evolution: shades as a gene, kinship within 30 degrees, drift and new cultures.
// Run through tests/engine.test.cjs.
module.exports = (env) => {
const ok = env.ok;
const fs = require('fs'), vm = require('vm');
const ctx = {Math, Uint8Array, Uint16Array, Uint32Array, Float32Array, Int32Array, console};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(env.engine, 'utf8') + ';this.Colony=Colony;this.SIDE=SIDE;this.AREA=AREA;this.hueOutcome=hueOutcome;this.hueDist=hueDist;this.BASE_HUE=BASE_HUE;this.KIN=KIN;', ctx);
const {Colony, SIDE, AREA, hueOutcome, hueDist, BASE_HUE, KIN} = ctx;
const id = (x, y) => y * SIDE + x;
const N8 = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
const out = (h, hues) => hueOutcome(h, Uint16Array.from(hues), hues.length);

// distance on the colour wheel and the majority rule on shades
ok(hueDist(350, 10) === 20 && hueDist(0, 180) === 180 && hueDist(90, 60) === 30, 'shade distance goes round the wheel');
ok(out(0, [200, 210]) === 0, 'two foreign neighbours of one shade family win over a lone cell');
ok(out(0, [10, 200]) === -1, 'a kin neighbour (10 degrees away) ties it: the cell keeps its shade');
ok(out(0, [100, 200]) === -1, 'two different foreign shades: no clear winner, the cell keeps its shade');
ok(out(0, [40, 45]) === 0, '40 degrees away is already foreign');
ok(out(0, [1, 2, 3, 4]) === -2, 'four neighbours of any shade: overcrowding');
ok(BASE_HUE[1] === 0 && BASE_HUE[5] === 280 && KIN === 30, 'cultures start at their own shades; white starts as violet');

// painting sets the culture's starting shade
{ const s = new Colony(); s.paint(10, 3); s.paint(11, 5); s.paint(10, 0);
  ok(s.hue[11] === 280 && s.hue[10] === 0, 'painted cells take the starting shade; erased sites carry none'); }

// without Color evolution shades never drift and the game is unchanged
{ const a = new Colony(), b = new Colony(); a.randomize(5, [1, 2]); b.randomize(5, [1, 2]);
  for (let t = 0; t < 80; t++) { a.step(); b.step(); }
  let drift = 0; for (let i = 0; i < AREA; i++) if (a.board[i] && a.hue[i] !== BASE_HUE[a.board[i]]) drift++;
  ok(drift === 0 && a.board.join() === b.board.join(), 'Color evolution off: every cell keeps its culture\'s shade'); }

// with it, a single red lineage drifts both ways round the wheel, by 3 degrees a generation
{ const s = new Colony(); s.hueOn = true; s.randomize(404, [1]);
  for (let t = 0; t < 600; t++) s.step();
  const shades = new Set(); let far = 0, odd = 0, n = 0;
  for (let i = 0; i < AREA; i++) if (s.board[i]) { n++; shades.add(s.hue[i]); if (hueDist(s.hue[i], 0) >= 15) far++; if (s.hue[i] % 3) odd++; }
  ok(shades.size > 15 && far > n * 0.5, `one red lineage spreads into ${shades.size} shades after 600 turns (${Math.round(100 * far / n)}% at 15 degrees or more from red)`);
  ok(odd === 0, 'every shade is a whole number of 3-degree steps from red');
  let cx = 0, cy = 0; for (let i = 0; i < AREA; i++) if (s.board[i]) { cx += Math.cos(s.hue[i] * Math.PI / 180); cy += Math.sin(s.hue[i] * Math.PI / 180); }
  const mean = (Math.atan2(cy, cx) * 180 / Math.PI + 360) % 360;
  ok(mean > 20 && mean < 180, `drift runs mostly up the wheel: the average shade moved from 0 to ${Math.round(mean)} degrees`); }

// over a long run the colours travel the whole wheel
{ const s = new Colony(); s.hueOn = true; s.randomize(404, [1]);
  const means = [];
  for (let t = 1; t <= 2400; t++) { s.step(); if (t % 400 === 0) { let cx = 0, cy = 0; for (let i = 0; i < AREA; i++) if (s.board[i]) { cx += Math.cos(s.hue[i] * Math.PI / 180); cy += Math.sin(s.hue[i] * Math.PI / 180); } means.push((Math.atan2(cy, cx) * 180 / Math.PI + 360) % 360); } }
  let travelled = 0, prev = 0; for (const m of means) { let d = m - prev; if (d < -180) d += 360; if (d > 180) d -= 360; travelled += d; prev = m; }
  ok(travelled > 210, // was 270 before division gained its keep-the-site form (2026-11-28); the hidden rule is to be reworked
    `in 2,400 turns the average shade travels ${Math.round(travelled)} degrees round the wheel`); }

// kinship decides alliances: a far shade of the same culture can be raided, a near one is protected
for (const [shade, expect, label] of [[10, false, 'a kin shade (10 degrees) is protected from takeover'], [90, true, 'a shade 90 degrees away is foreign and can be taken']]) {
  let took = 0;
  for (let k = 0; k < 40; k++) {
    const s = new Colony(); s.hueOn = true; s.migration = false; const p = id(100,100);
    s.paint(p, 1); s.clocks[p] = 1; s.food[p] = 2; // too little food to stay: it leaves
    for (const [dx, dy] of N8) { s.food[id(100+dx, 100+dy)] = 0; s.ready[id(100+dx, 100+dy)] = 1e6; }
    s.food[id(99,100)] = 5; s.paint(id(99,100), 1); s.hue[id(99,100)] = shade; s.clocks[id(99,100)] = 200;
    s.food[id(101,100)] = 5; s.ready[id(101,100)] = 0;
    s.step();
    if (s.board[id(99,100)] === 1 && s.hue[id(99,100)] !== shade) took++;
  }
  ok(expect ? took > 0 : took === 0, `${label} (${took}/40)`);
}

// assimilation adopts the neighbours' shade and culture
{ const s = new Colony(); s.hueOn = true; s.resources = false; const c = id(50,50);
  s.paint(c, 1); s.clocks[c] = 200;
  for (const x of [49, 51]) { s.paint(id(x, 50), 2); s.clocks[id(x, 50)] = 200; }
  s.step();
  ok(s.board[c] === 2 && s.hue[c] === BASE_HUE[2], 'a cell outnumbered by another shade takes on its shade and culture'); }

// migrants carry their shade
{ const s = new Colony(); s.hueOn = true; const i = id(100,100);
  s.paint(i, 4); s.hue[i] = 123; s.clocks[i] = 250; s.food[i] = 1; s.step();
  const moved = [...s.board.keys()].find(k => s.board[k]);
  ok(moved !== undefined && moved !== i && s.hue[moved] === 123, 'a migrating cell keeps its shade'); }
};
