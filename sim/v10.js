// Balance bots for v10. Runs prototype/src/rules.js, the same rules the game uses. 
// node sim/v10.js [runs]
const fs = require('fs'), path = require('path');
const API = new Function(fs.readFileSync(path.join(__dirname, '../prototype/src/rules.js'), 'utf8') + ';return {TUNE,SEEDS,FRUITS,FLOWERS,RELICS,Board,scoreCut,startDeck,rollPacket,offeringFor,mulberry32};')();
const { TUNE, SEEDS, FLOWERS, RELICS, Board, scoreCut, startDeck, rollPacket, offeringFor, mulberry32 } = API;
const ripe = (b, i) => b.spots.slice(i).filter(x => x && x.ripe).map(x => x.k);
function options(B, rel) { const L = []; for (const b of B.branches) for (let i = 0; i < TUNE.spots; i++) if (b.spots[i]) { const s = scoreCut(ripe(b, i), rel), hits = B.hits(b.spots.slice(i).filter(x => x && x.ripe), rel); s.total = s.value * (s.mult + hits.filter(h => h.match).length); L.push({ b, i, s, hits }); } return L.sort((x, y) => y.s.total - x.s.total || y.i - x.i); }
function run(seed, play, shop, stats) {
  const R = mulberry32(seed * 7 + 3), rel = new Set(); let B = new Board(seed, startDeck()), coins = 0;
  for (let season = 1; season <= 30; season++) {
    const need = offeringFor(season); let got = 0, d = TUNE.discards, c = TUNE.prunes; B.newSeason();
    while (c > 0 && got < need) {
      let L = options(B, rel);
      if (play === 'smart') while (d > 0) {                        // discard the fruit whose gap brings the best neighbours together
        const base = L[0] ? L[0].s.total : 0; if (base >= (need - got) / c * 1.3) break; let G = [-1];
        for (const b of B.branches) for (let i = 0; i < 5; i++) { const it = b.spots[i]; if (!it || !it.ripe) continue; b.spots[i] = null; let m = 0; for (let z = 0; z < 5; z++) m = Math.max(m, scoreCut(ripe(b, z), rel).total); b.spots[i] = it; m -= (SEEDS[it.k].value || 9) * .5 + (it.k === 'lantern' ? 9 : 0); if (m > G[0] || !G[1]) G = [m, it]; }
        if (!G[1]) break; const h = B.hits([G[1]], rel), v = SEEDS[G[1].k].value || 0; got += v * (1 + h.filter(x => x.match).length); B.discard(G[1]); h.forEach(x => B.lose(x.hit.it)); B.breathe(); d--; L = options(B, rel);
      }
      if (play === 'smart' && L[0] && c > 1 && L[0].s.total * c * 1.6 < need - got && B.items().length < 16) { B.breathe(); c--; if (stats) stats.wait++; continue; }      // wait a turn
      const p = play === 'random' ? L[Math.floor(R() * L.length)] : L[0]; if (!p) { B.breathe(); c--; continue; }
      if (stats) { stats.n++; stats.items += B.items().length; stats.sizes[p.s.on.size] = (stats.sizes[p.s.on.size] || 0) + 1; if (season <= 1) { stats.first += p.s.total; stats.fn++; } (stats.best[season] = stats.best[season] || []).push(p.s.total); stats.waste += p.s.wasted; }
      B.cut(p.b, p.i); p.hits.forEach(h => B.lose(h.hit.it)); got += p.s.total; if (stats) { stats.kn += p.hits.length; stats.km += p.hits.filter(h => h.match).length; } B.breathe(); c--;
    }
    if (got < need) return season - 1;
    if (stats) (stats.by[season] = stats.by[season] || []).push(got / (TUNE.prunes - c));
    if (shop === 'none') continue;
    const types = ['orchard', 'mixed', 'wild'], pk = types.map(t => rollPacket(t, R));
    const score = p => {                                          // imagined value of a packet for a deck plan
      const want = { cherry: { cherry: 3, orange: rel.has('redribbon') ? 2 : 0, honey: 2, mistletoe: 2, lantern: 2.5, orchid: 1 }, pear: { pear: 4, honey: 1.5, lantern: 2.5, mistletoe: 3, orchid: 1 }, flower: { honey: 3, lantern: 4, orchid: 3, mistletoe: 2.5, pear: 1 }, balanced: { pear: 2, orange: 1.5, cherry: 1, bellberry: .5, lantern: 3, honey: 2.5, mistletoe: 2, orchid: 1.5 } }[shop];
      return p.seeds.reduce((a, k) => a + (want[k] || 0), 0); };
    const take = shop === 'random' ? pk[Math.floor(R() * 3)] : shop === 'orchard' ? pk[0] : shop === 'wild' ? pk[2] : pk.sort((a, b) => score(b) - score(a))[0];
    take.seeds.forEach(k => B.add(k));
    const keep = { cherry: ['cherry', 'orange'], pear: ['pear'], flower: ['pear', 'orange'], balanced: ['pear', 'orange', 'cherry'] }[shop];
    const chuck = () => { const D = B.deck(); if (shop === 'random') return B.compost(D[Math.floor(R() * D.length)]); if (shop === 'orchard' || shop === 'wild') return; const j = ['bellberry', 'cherry', 'orange'].filter(k => !keep.includes(k)).find(k => D.includes(k)); if (j) return B.compost(j); };
    chuck();
    coins += (season % 4 ? TUNE.basePay : TUNE.winterPay) + c + Math.min(TUNE.interestCap, Math.floor(coins / 5));
    const left = Object.keys(RELICS).filter(k => !rel.has(k));
    if (left.length && (season === 1)) { const k = shop === 'cherry' ? 'cherrybell' : shop === 'random' ? left[Math.floor(R() * left.length)] : 'fullmoon'; rel.add(k); }
    else if (left.length && coins >= 6) { rel.add(left[Math.floor(R() * left.length)]); coins -= 6; }
    if (coins >= TUNE.packetPrice + 2) { const p = rollPacket(types[Math.floor(R() * 3)], R); if (shop === 'random' || score && ['orchard', 'wild'].includes(shop) || score(p) >= 5) { p.seeds.forEach(k => B.add(k)); coins -= TUNE.packetPrice; } }
    if (coins >= TUNE.compostPrice && !['orchard', 'wild'].includes(shop)) { if (chuck()) coins -= TUNE.compostPrice; }
  }
  return 30;
}
if (require.main === module) {
  const N = +process.argv[2] || 300, med = a => a.sort((x, y) => x - y)[a.length >> 1];
  for (const [p, s] of [['random', 'none'], ['greedy', 'none'], ['smart', 'none'], ['random', 'random'], ['smart', 'random'], ['smart', 'orchard'], ['smart', 'wild'], ['smart', 'cherry'], ['smart', 'pear'], ['smart', 'flower'], ['smart', 'balanced']]) {
    const st = { n: 0, sizes: {}, first: 0, fn: 0, best: {}, by: {}, waste: 0, kn: 0, km: 0, wait: 0, items: 0 }, r = []; for (let i = 0; i < N; i++) r.push(run(i + 1, p, s, st));
    const av = r.reduce((a, b) => a + b, 0) / N, w = k => Math.round(100 * r.filter(x => x >= k).length / N);
    console.log(`${p}/${s}`.padEnd(16), `avg ${av.toFixed(1)}`, `| s1 ${w(1)}% s4 ${w(4)}% s8 ${w(8)}% s12 ${w(12)}% |`, 'pattern size', [1, 2, 3, 4, 5].map(k => Math.round(100 * (st.sizes[k] || 0) / st.n) + '%').join(' '), `| knocked/cut ${(st.kn / st.n).toFixed(2)} matching ${(st.km / st.n).toFixed(2)} | on tree ${(st.items / st.n).toFixed(1)} waits/run ${(st.wait / N).toFixed(1)} | top cut by season`, [1, 2, 4, 6, 8, 12].map(q => st.best[q] ? Math.max(...st.best[q]) : '-').join(' '), '| per-cut', [1, 2, 4, 6, 8, 12].map(q => st.by[q] ? Math.round(med(st.by[q])) : '-').join(' '));
  }
}
module.exports = API;
