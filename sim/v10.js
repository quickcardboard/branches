// Balance bots. Runs prototype/src/rules.js, the same rules the game uses.
// node sim/v10.js [runs]            every deck plan
// node sim/v10.js relics [runs]     what each relic adds to the plan it suits
const fs = require('fs'), path = require('path');
const API = new Function(fs.readFileSync(path.join(__dirname, '../prototype/src/rules.js'), 'utf8') + ';return {TUNE,SEEDS,FRUITS,FLOWERS,RELICS,Board,scoreCut,startDeck,rollPacket,offeringFor,mulberry32};')();
const { TUNE, SEEDS, RELICS, Board, scoreCut, startDeck, rollPacket, offeringFor, mulberry32 } = API;
const ripe = (b, i) => b.spots.slice(i).filter(x => x && x.ripe);
// deck plans: how much each seed is wanted, which fruit to keep, which relics to look for (best first)
const F = { lantern: 2.5, honey: 2, mistletoe: 2, orchid: 1 };
const PLANS = {
  cherry:  { want: { ...F, cherry: 3 }, keep: ['cherry'], rel: ['cherrybell', 'fullmoon', 'windfall', 'echo', 'pollen'] },
  ribbon:  { want: { ...F, cherry: 2.5, orange: 2.5 }, keep: ['cherry', 'orange'], rel: ['redribbon', 'cherrybell', 'zest', 'echo', 'bark'] },
  orange:  { want: { ...F, orange: 3 }, keep: ['orange'], rel: ['zest', 'fullmoon', 'echo', 'windfall', 'crown'] },
  pear:    { want: { ...F, pear: 4 }, keep: ['pear'], rel: ['ladder', 'fullmoon', 'echo', 'crown', 'glove'] },
  berry:   { want: { ...F, bellberry: 3 }, keep: ['bellberry'], rel: ['bramble', 'fullmoon', 'echo', 'bark', 'windfall'] },
  medley:  { want: { ...F, pear: 3, orange: 1.5, cherry: 1.5, bellberry: .2 }, keep: ['pear', 'orange', 'cherry'], rel: ['woven', 'crown', 'fullmoon', 'echo', 'glove'] },
  knock:   { want: { pear: 2, orange: 2, cherry: 1.5, bellberry: 1, lantern: 1, honey: .5, mistletoe: .5 }, keep: ['pear', 'orange', 'cherry'], rel: ['windfall', 'basket', 'echo', 'bark', 'graft'] },
  flower:  { want: { honey: 3, lantern: 4, orchid: 3, mistletoe: 2.5, pear: 1 }, keep: ['pear', 'orange'], rel: ['fullmoon', 'pollen', 'echo', 'graft', 'windfall'] },
  // the same plans, trimming as hard as the coins allow and skipping packets they do not want
  thinPear:   { thin: 1, want: { pear: 4, lantern: 2 }, keep: ['pear'], rel: ['ladder', 'fullmoon', 'echo', 'crown', 'glove'] },
  thinCherry: { thin: 1, want: { cherry: 4, lantern: 2 }, keep: ['cherry'], rel: ['cherrybell', 'fullmoon', 'windfall', 'echo', 'pollen'] },
  thinBerry:  { thin: 1, want: { bellberry: 4, lantern: 2 }, keep: ['bellberry'], rel: ['bramble', 'fullmoon', 'echo', 'bark', 'windfall'] },
  thinTwo:    { thin: 1, want: { pear: 3, orange: 3, lantern: 2 }, keep: ['pear', 'orange'], rel: ['woven', 'zest', 'ladder', 'echo', 'crown'] },
  patient: { want: { ...F, pear: 2.5, orange: 1.5 }, keep: ['pear', 'orange', 'cherry'], rel: ['roots', 'crown', 'glove', 'bark', 'echo'] },
};
function options(B, rel) { const L = []; for (const b of B.branches) for (let i = 0; i < TUNE.spots; i++) if (b.spots[i]) { const it = ripe(b, i); if (it.length) L.push({ b, i, out: B.play(it, rel) }); } return L.sort((x, y) => y.out.total - x.out.total || y.i - x.i); }
function run(seed, play, shop, stats, force) {
  const R = mulberry32(seed * 7 + 3), rel = new Set(force || []), P = PLANS[shop]; let B = new Board(seed, startDeck()), coins = 0, trims = 0; rel.mem = B.mem;
  for (let season = 1; season <= 30; season++) {
    const need = offeringFor(season); let got = 0, d = TUNE.discards, c = TUNE.prunes; B.newSeason(season);
    while (c > 0 && got < need) {
      let L = options(B, rel);
      if (play === 'smart') while (d > 0) {                        // discard the fruit whose gap brings the best neighbours together
        const base = L[0] ? L[0].out.total : 0; if (base >= (need - got) / c * 1.3) break; let G = null;
        for (const b of B.branches) for (let i = 0; i < 5; i++) { const it = b.spots[i]; if (!it || !it.ripe) continue; b.spots[i] = null; let m = 0; for (let z = 0; z < 5; z++) m = Math.max(m, scoreCut(ripe(b, z).map(x => x.k), rel).total); b.spots[i] = it; m -= (SEEDS[it.k].value || 9) * .5 + (it.k === 'lantern' ? 9 : 0); if (!G || m > G[0]) G = [m, it]; }
        if (!G) break; got += SEEDS[G[1].k].value || 0; B.discard(G[1]); B.breathe(rel); d--; L = options(B, rel);
      }
      const hoard = rel.has('roots') && !B.mem.waited && c > 1 ? 1 : 0;
      if (play === 'smart' && L[0] && c > 1 && (hoard ? c % 2 === 0 : L[0].out.total * c * 1.6 < need - got && B.items().length < 16)) { B.wait(); B.breathe(rel); c--; if (stats) stats.wait++; continue; }      // let it grow
      const p = play === 'random' ? L[Math.floor(R() * L.length)] : L[0]; if (!p) { if (stats) stats.dead++; B.wait(); B.breathe(rel); c--; continue; }
      if (stats) { stats.n++; stats.items += B.items().length; const k = p.out.hits.length; stats.kn += k; stats.km += p.out.hits.filter(h => h.match).length; if (k > 3) stats.big++; stats.most = Math.max(stats.most, k); stats.sizes[p.out.res.on.size] = (stats.sizes[p.out.res.on.size] || 0) + 1; }
      got += p.out.total; B.cut(p.b, p.i); B.settle(p.out, rel); const bare = B.branches.reduce((a, b) => a + b.bare.length, 0), n0 = B.items().length; B.breathe(rel); if (stats && B.items().length - n0 - bare >= TUNE.draw) stats.d5++; c--;
    }
    if (got < need) return season - 1;
    if (stats) (stats.by[season] = stats.by[season] || []).push(got / (TUNE.prunes - c));
    if (shop === 'none') continue;
    const types = ['orchard', 'mixed', 'wild'], pk = types.map(t => rollPacket(t, R)), score = p => P ? p.seeds.reduce((a, k) => a + (P.want[k] || 0), 0) : 0;
    const best = P ? pk.sort((a, b) => score(b) - score(a))[0] : pk[Math.floor(R() * 3)]; if (!P || !P.thin || best.seeds.every(k => P.want[k])) best.seeds.forEach(k => B.add(k));
    const chuck = () => { const D = B.deck(); if (!P) return B.compost(D[Math.floor(R() * D.length)]); const j = ['bellberry', 'cherry', 'orange', 'pear'].filter(k => !P.keep.includes(k)).find(k => D.includes(k)); if (j) return B.compost(j); };
    const trim = () => { while (coins >= TUNE.trim + trims * TUNE.trimStep && B.deck().length > 1) { if (!chuck()) return; coins -= TUNE.trim + trims++ * TUNE.trimStep; } };
    coins += (season % 4 ? TUNE.basePay : TUNE.winterPay) + c + Math.min(TUNE.interestCap, Math.floor(coins / 5));
    if (P && P.thin) trim();
    if (force) continue;                                          // relic trials keep a fixed set
    const left = Object.keys(RELICS).filter(k => !rel.has(k)), some = n => { const a = [...left].sort(() => R() - .5).filter(k => !rel.has(k)); return a.slice(0, n); }, rank = k => P ? (P.rel.includes(k) ? P.rel.indexOf(k) : 9) : R() * 8;
    const take = (list, free) => { const k = list.sort((a, b) => rank(a) - rank(b))[0]; if (!k || rel.size >= TUNE.relicSlots) return; if (!free && (coins < RELICS[k].price || (rank(k) > 8 && rel.size > 1))) return; if (!free) coins -= RELICS[k].price; rel.add(k); };
    if (season % 4 === 1) take(some(3), true); take(some(2)); if (coins >= 8 && rel.size < TUNE.relicSlots) { coins -= 2; take(some(2)); }
    if (coins >= TUNE.packetPrice + 2) { const p = rollPacket(types[Math.floor(R() * 3)], R); if (!P || score(p) >= 5) { p.seeds.forEach(k => B.add(k)); coins -= TUNE.packetPrice; } }
    if (rel.size >= 4 || coins > 12) trim(); if (stats) { stats.deck += B.deck().length; stats.seasons++; stats.trims += trims; }
  }
  return 30;
}
if (require.main === module) {
  const only = process.argv[4] && process.argv[4].split(','), mode = process.argv[2] === 'relics', N = +process.argv[mode ? 3 : 2] || 100, med = a => a.sort((x, y) => x - y)[a.length >> 1], mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const many = (p, s, st, force) => Array.from({ length: N }, (_, i) => run(i + 1, p, s, st, force));
  if (mode) { for (const [k, plan] of Object.entries({ bramble: 'berry', cherrybell: 'cherry', zest: 'orange', ladder: 'pear', redribbon: 'ribbon', woven: 'medley', fullmoon: 'flower', windfall: 'knock', basket: 'knock', echo: 'knock', pollen: 'flower', graft: 'knock', bark: 'knock', crown: 'medley', glove: 'medley', roots: 'patient' })) if (!only || only.includes(k)) console.log(k.padEnd(11), plan.padEnd(8), 'without', mean(many('smart', plan, null, [])).toFixed(1), 'with', mean(many('smart', plan, null, [k])).toFixed(1)); }
  else for (const [p, s] of [['random', 'none'], ['random', 'random'], ['greedy', 'random'], ['smart', 'none'], ['smart', 'random'], ...Object.keys(PLANS).map(k => ['smart', k])]) {
    if (process.argv[3] && !process.argv[3].split(',').includes(s)) continue;
    const st = { n: 0, sizes: {}, by: {}, kn: 0, km: 0, wait: 0, items: 0, big: 0, most: 0, dead: 0, deck: 0, seasons: 0, trims: 0, d5: 0 }, r = many(p, s, st), w = k => Math.round(100 * r.filter(x => x >= k).length / N);
    console.log(`${p}/${s}`.padEnd(15), `avg ${mean(r).toFixed(1)} | s1 ${w(1)}% s4 ${w(4)}% s8 ${w(8)}% s12 ${w(12)}% s16 ${w(16)}% | knocked/cut ${(st.kn / st.n).toFixed(1)} match ${(st.km / st.n).toFixed(1)} 4+ ${Math.round(100 * st.big / st.n)}% most ${st.most} | on tree ${(st.items / st.n).toFixed(1)} drew all 5 ${Math.round(100 * st.d5 / st.n)}% satchel ${(st.deck / (st.seasons || 1)).toFixed(0)} | per cut s1,4,8,12`, [1, 4, 8, 12].map(q => st.by[q] ? Math.round(med(st.by[q])) : '-').join(' '));
  }
}
module.exports = API;
