// Summarises a sweep CSV: per-config means, single-rule effects vs base, and pairwise interactions
// (how much a pair differs from the sum of its two single effects). Usage: node tools/analyze.cjs out.csv
'use strict';
const fs = require('node:fs');
const [head, ...lines] = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n');
const cols = head.split(','), rows = lines.map(l => { const v = l.split(','); return Object.fromEntries(cols.map((c, i) => [c, i < 1 ? v[i] : +v[i]])); });
const M = ['extinct','survivors','topShare','popMean','popCV','frozen','desert','meanVisits','meanAge'];
const by = {};
for (const r of rows) (by[r.config] ||= []).push(r);
const mean = (rs, k) => rs.reduce((a, r) => a + r[k], 0) / rs.length;
const S = Object.fromEntries(Object.entries(by).map(([c, rs]) => [c, Object.fromEntries(M.map(k => [k, mean(rs, k)]))]));
const f = (x, k) => k === 'popMean' ? x.toFixed(0) : x.toFixed(2);
console.log('config\t' + M.join('\t'));
for (const [c, s] of Object.entries(S)) console.log(c + '\t' + M.map(k => f(s[k], k)).join('\t'));
const base = S.base, rel = (s, k) => (s[k] - base[k]) / (Math.abs(base[k]) || 1);
console.log('\nInteractions on popMean and survivors (pair effect minus sum of single effects), largest first:');
const out = [];
for (const c of Object.keys(S)) {
  const parts = c.split(' '); if (parts.length !== 2 || !S[parts[0]] || !S[parts[1]]) continue;
  for (const k of ['popMean', 'survivors', 'extinct']) {
    const inter = rel(S[c], k) - rel(S[parts[0]], k) - rel(S[parts[1]], k);
    out.push([Math.abs(inter), c, k, inter]);
  }
}
out.sort((a, b) => b[0] - a[0]);
for (const [, c, k, v] of out.slice(0, 15)) console.log(`${c}\t${k}\t${(v * 100).toFixed(0)}%`);
