'use strict';
const R = require('./run');
const N = 250;
for (const growth of [1.5, 1.4, 1.3]) {
  require.cache[require.resolve('./run')].exports.targetOf; // noop
  const run = require('./run');
  const src = require('fs').readFileSync('./run.js', 'utf8').replace('Math.pow(1.5, s - 1)', `Math.pow(${growth}, s - 1)`);
  const m = { exports: {} }; new Function('module', 'exports', 'require', src)(m, m.exports, p => require(p));
  for (const pol of ['none', 'random', 'medley', 'big']) {
    const res = []; for (let s = 1; s <= N; s++) res.push(m.exports.run(s * 7919, 'smart', pol));
    const avg = res.reduce((a, r) => a + r.seasons, 0) / N;
    console.log(`target x${growth}/season  shop ${pol.padEnd(7)} avg seasons ${avg.toFixed(2)}  reach8 ${(100 * res.filter(r => r.seasons >= 8).length / N).toFixed(0)}%  win ${(100 * res.filter(r => r.seasons >= 12).length / N).toFixed(1)}%`);
  }
}
