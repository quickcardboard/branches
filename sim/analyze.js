'use strict';
const { run } = require('./run');
const G = require('./game');
const N = +process.argv[2] || 600;
const res = []; for (let s = 1; s <= N; s++) res.push(run(s * 104729, 'smart', 'random'));
const avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
console.log('avg items bought', avg(res.map(r => r.g.bought.length)).toFixed(1), ' avg seasons', avg(res.map(r => r.seasons)).toFixed(2));
// per item: seasons survived for runs that bought it within the first 4 seasons vs runs that did not
const items = Object.keys(G.ITEMS);
const rows = [];
for (const k of items) {
  const withIt = res.filter(r => r.g.bought.slice(0, 4).some(b => b.split(':')[0] === k));
  const without = res.filter(r => !r.g.bought.some(b => b.split(':')[0] === k) && r.seasons >= 2);
  rows.push([k, withIt.length, avg(withIt.map(r => r.seasons)) - avg(without.map(r => r.seasons))]);
}
rows.sort((a, b) => b[2] - a[2]);
console.log('item impact (seasons gained when bought early, n):');
for (const [k, n, d] of rows) console.log('  ', k.padEnd(13), (d >= 0 ? '+' : '') + d.toFixed(2), ' n=' + n);
// where does score come from: cut types
let limb = 0, twig = 0;
const g = G.newGame(1);
