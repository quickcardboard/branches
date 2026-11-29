'use strict';
const N = 250;
const { execFileSync } = require('child_process');
for (const [base, cart] of [[3, 'old'], [4, 'old'], [3, 'packs'], [4, 'packs'], [5, 'packs']]) {
  const out = execFileSync('node', ['-e', `
    const R = require('./run'); const N = ${N}; const res = {};
    for (const pol of ['random', 'medley', 'big']) { let s = 0, w = 0, items = 0; for (let i = 1; i <= N; i++) { const r = R.run(i * 7919, 'smart', pol); s += r.seasons; w += r.seasons >= 12; items += r.g.bought.length; } res[pol] = { avg: (s / N).toFixed(2), win: (100 * w / N).toFixed(1) + '%', items: (items / N).toFixed(1) }; }
    console.log(JSON.stringify(res));`], { env: { ...process.env, BASE: base, CART: cart } }).toString().trim();
  console.log(`base ${base}, cart ${cart.padEnd(5)} -> ${out}`);
}
