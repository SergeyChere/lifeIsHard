// Rule tests for engine.js. Each module checks one group of rules and reports every failed check.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const env = {
  engine: path.join(__dirname, '..', 'engine.js'),
  original: path.join(__dirname, 'fixtures', 'engine-original.js') // the engine as first published
};

for (const [name, file] of [
  ['core rules: majority, crowding, maturity, race, food, soil memory, migration', './rules/core.cjs'],
  ['defaults reproduce the original engine; forgiveness; culture traits; layout seeds', './rules/features.cjs'],
  ['five cultures, bellies, old age, selection, varied land, cells placed by hand', './rules/cultures.cjs'],
  ['color evolution: shades as a gene, kinship within 30 degrees, drift', './rules/color.cjs'],
  ['budding, L-shaped reach, wrap edges, gradual culture', './rules/division.cjs']
]) {
  test(name, () => {
    const failed = [];
    require(file)({...env, ok: (condition, message) => { if (!condition) failed.push(message); }});
    assert.deepEqual(failed, [], 'failed checks:\n  ' + failed.join('\n  '));
  });
}
