'use strict';
const G = require('./game');
const { ITEMS } = G;
const VARS = Object.keys(G.BASE_TYPES);
const SEASONS = 12;
const targetOf = s => 40 * Math.pow(+(process.env.GROWTH || 1.4), s - 1);

// ---------------- bots ----------------
function bestCut(g, flags) {
  let best = null;
  for (const o of G.cutOptions(g)) { const { score } = G.scoreCut(g, o, flags); if (!best || score > best.score) best = { o, score }; }
  return best;
}
function bestPick(g) {
  let best = null;
  g.limbs.forEach((l, li) => l.twigs.forEach((tw, ti) => tw.fruits.forEach((k, i) => {
    let v = g.types[k].value * (G.has(g, 'lonely') ? 3 : 1);
    if (!best || v > best.v) best = { li, ti, i, v };
  })));
  return best;
}
// build-aware discard: imagine finished hands per twig (one variety, or a Medley), score them with the
// items owned, and discard toward the best one
function smartDiscard(g) {
  const kinds = Object.keys(g.types);
  let target = null;
  g.limbs.forEach((l, li) => l.twigs.forEach((tw, ti) => {
    if (!tw.fruits.length) return;
    const size = Math.min(tw.cap, g.handMax);
    const plans = kinds.map(k => ({ k, items: Array.from({ length: size }, () => ({ k, nb: 0 })) }));
    if (size >= 4) plans.push({ k: 'medley', items: Object.keys(G.BASE_TYPES).map(k => ({ k, nb: 0 })) });
    for (const p of plans) {
      const pot = G.scoreCut(g, { items: p.items, len: tw.cap }, {}).score;
      const fit = p.k === 'medley' ? tw.fruits.findIndex((k, i) => tw.fruits.indexOf(k) !== i) : tw.fruits.findIndex(k => k !== p.k);
      const have = p.k === 'medley' ? new Set(tw.fruits).size : tw.fruits.filter(k => k === p.k).length;
      const v = pot * (0.5 + have / Math.max(1, size));   // favour plans already under way
      if (!target || v > target.v) target = { li, ti, v, fit };
    }
  }));
  if (!target) return null;
  if (target.fit >= 0) return { li: target.li, ti: target.ti, i: target.fit };
  let cheap = null;   // plan complete or growing: dig elsewhere with the cheapest fruit
  g.limbs.forEach((l, li) => l.twigs.forEach((tw, ti) => tw.fruits.forEach((k, i) => {
    if (li === target.li && ti === target.ti) return;
    const v = g.types[k].value; if (!cheap || v < cheap.v) cheap = { li, ti, i, v };
  })));
  return cheap;
}
const BOTS = {
  random: (g, st) => {
    if (st.discards > 0 && g.R() < 0.3) { const f = []; g.limbs.forEach((l, li) => l.twigs.forEach((tw, ti) => tw.fruits.forEach((k, i) => f.push({ li, ti, i })))); if (f.length) return { pick: f[Math.floor(g.R() * f.length)] }; }
    const o = G.cutOptions(g); return { cut: o[Math.floor(g.R() * o.length)] };
  },
  greedy: (g, st) => { const b = bestCut(g, st.flags); return { cut: b && b.o }; },
  smart: (g, st) => {
    const b = bestCut(g, st.flags);
    const need = (st.target - st.score) / st.prunes;
    if (st.discards > 0) {
      const p = bestPick(g);
      if (p && G.has(g, 'lonely') && p.v >= Math.min(need, b ? b.score : 0)) return { pick: p };
      if (!b || b.score < need * 0.95) { const d = smartDiscard(g); if (d) return { pick: d }; }
    }
    return { cut: b && b.o };
  },
};

// ---------------- season ----------------
function playSeason(g, bot) {
  let score = 0, prunes = g.prunes, discards = g.discards + (g.rainNow || 0);
  const target = targetOf(g.season);
  let first = true;
  while (prunes > 0) {
    const flags = { first, last: prunes === 1 };
    const a = BOTS[bot](g, { score, target, prunes, discards, flags });
    if (a.pick) {
      const { total, tw } = G.doPick(g, a.pick.li, a.pick.ti, a.pick.i);
      score += total; discards--; G.breathe(g, tw);
    } else if (a.cut) {
      const { total, h } = G.doCut(g, a.cut, flags);
      score += total; prunes--; first = false; G.breathe(g, null);
      g.handsLog.push(h ? h.name : 'none');
    } else { prunes--; G.breathe(g, null); }
    if (score >= target) return { won: true, prunes, discards, score, target };
  }
  return { won: false, score, target };
}

// ---------------- shop ----------------
function offers(g, n) {
  const pool = Object.keys(ITEMS).filter(k => !(ITEMS[k].kind === 'tool' && G.has(g, k)) && !(k === 'starfruit' && g.types.starfruit) && !(k === 'thornapple' && g.types.thornapple));
  const out = [];
  while (out.length < n && pool.length) {
    const k = pool.splice(Math.floor(g.R() * pool.length), 1)[0];
    out.push({ k, variety: ITEMS[k].variety ? VARS[Math.floor(g.R() * VARS.length)] : null });
  }
  return out;
}
function buy(g, o) {
  const it = ITEMS[o.k];
  g.coins -= it.price; g.bought.push(o.k + (o.variety ? ':' + o.variety : ''));
  if (it.kind === 'tool') { if (g.tools.length >= 5) return; g.tools.push(o.k); if (o.k === 'fertiliser') g.sap++; if (o.k === 'trellis') { g.twigMax = 6; g.handMax = 6; } }
  else if (o.k === 'starfruit') g.types.starfruit = { value: 3, kin: 1, weight: 1.5 };
  else if (o.k === 'thornapple') g.types.thornapple = { value: 10, kin: 2, weight: 1 };
  else if (it.kind === 'seed') { g.seedMods[o.variety] = g.seedMods[o.variety] || {}; g.seedMods[o.variety][o.k] = true; }
  else if (o.k === 'rain') g.rainNext = (g.rainNext || 0) + 2;
  else if (o.k === 'moonwater') { g.tempWeight[o.variety] = 3; g.tempLeft = 2; }
  else if (o.k === 'springtonic') for (let i = 0; i < 4; i++) G.breathe(g, null);
  else if (o.k === 'pruningpaste') g.pasteNext = true;
}
const POLICIES = {
  none: () => -1,
  random: (g, o) => g.R(),
  // build-focused priorities
  big:     (g, o) => ({ pearlantern: 10, fertiliser: 7, heartwood: 7, oldgrowth: 6, longreach: 6, gilded: o.variety === 'glowpear' ? 9 : 0, moonwater: o.variety === 'glowpear' ? 8 : 0, twin: o.variety === 'glowpear' ? 8 : 0, springtonic: 2, rain: 2 })[o.k] || 0,
  berry:   (g, o) => ({ berrybasket: 10, trellis: 8, heartwood: 8, fertiliser: 6, twin: o.variety === 'bellberry' ? 9 : 0, moonwater: o.variety === 'bellberry' ? 8 : 0, neighbourly: o.variety === 'bellberry' ? 6 : 0, springtonic: 2, rain: 2 })[o.k] || 0,
  medley:  (g, o) => ({ rainbow: 10, beehive: 9, starfruit: 9, scarecrow: 7, fertiliser: 6, abundance: 5, springtonic: 2, rain: 2 })[o.k] || 0,
  engine:  (g, o) => ({ fertiliser: 9, heartwood: 9, oldgrowth: 8, trellis: 7, longreach: 7, springtonic: 4, pruningpaste: 4, rain: 2 })[o.k] || 0,
  lonely:  (g, o) => ({ lonely: 9, rain: 8, birdfeeder: 7, gilded: 6, firstlight: 5 })[o.k] || 0,
  bonsai:  (g, o) => ({ bonsaiwire: 10, sparse: 9, longreach: 7, heartwood: 6, fertiliser: 5, rain: 2 })[o.k] || 0,
};
const BASE_PAY = +(process.env.BASE || 4), CART = process.env.CART || 'packs';
function shop(g, policy) {
  const win = g.season % 4 === 0 ? BASE_PAY + 2 : BASE_PAY;
  g.coins += win + g.lastPrunes + Math.min(5, Math.floor(g.coins / 5)) + (G.has(g, 'birdfeeder') ? g.lastDiscards : 0);
  let offer = offers(g, 4);
  if (CART === 'packs') {
    const singles = offers(g, 2);
    const toolPack = offers(g, 8).filter(o => ITEMS[o.k].kind === 'tool').slice(0, 3);
    const anyPack = offers(g, 3);
    const best = list => list.slice().sort((a, b) => POLICIES[policy](g, b) - POLICIES[policy](g, a))[0];
    offer = [...singles];
    if (toolPack.length) offer.push({ ...best(toolPack), packPrice: 6 });
    if (anyPack.length) offer.push({ ...best(anyPack), packPrice: 5 });
  }
  offer.sort((a, b) => POLICIES[policy](g, b) - POLICIES[policy](g, a));
  for (const o of offer) {
    if (POLICIES[policy](g, o) <= 0 && policy !== 'random') continue;
    if (policy === 'random' && g.R() < 0.3) continue;
    const price = o.packPrice || ITEMS[o.k].price;
    if (price <= g.coins && !(ITEMS[o.k].kind === 'tool' && g.tools.length >= 5)) { buy(g, o); g.coins += ITEMS[o.k].price - price; }
  }
}
function run(seed, bot, policy, start = []) {
  const g = G.newGame(seed); g.bought = []; g.handsLog = [];
  for (const k of start) buy(g, { k, variety: k.includes(':') ? k.split(':')[1] : null, ...(k.includes(':') ? { k: k.split(':')[0] } : {}) }), g.coins = 0;
  for (; g.season <= SEASONS; g.season++) {
    g.rainNow = g.rainNext || 0; g.rainNext = 0; g.pasteNow = !!g.pasteNext; g.pasteNext = false;
    if (g.tempLeft > 0 && --g.tempLeft === 0) g.tempWeight = {};
    const r = playSeason(g, bot);
    if (!r.won) return { seasons: g.season - 1, g, lost: r };
    g.lastPrunes = r.prunes; g.lastDiscards = r.discards;
    for (let i = 0; i < 3; i++) G.breathe(g, null);   // the tree grows between seasons
    shop(g, policy);
  }
  return { seasons: SEASONS, g };
}
module.exports = { run, POLICIES, BOTS, targetOf };
if (require.main === module) {
  const N = +process.argv[2] || 400;
  const stat = (bot, policy, start) => {
    const res = []; for (let s = 1; s <= N; s++) res.push(run(s * 7919, bot, policy, start));
    const avg = res.reduce((a, r) => a + r.seasons, 0) / N;
    const dist = Array(SEASONS + 1).fill(0); res.forEach(r => dist[r.seasons]++);
    return { avg: avg.toFixed(2), win: (100 * dist[SEASONS] / N).toFixed(1) + '%', reach4: (100 * res.filter(r => r.seasons >= 4).length / N).toFixed(0) + '%', reach8: (100 * res.filter(r => r.seasons >= 8).length / N).toFixed(0) + '%', res };
  };
  console.log('targets:', Array.from({ length: SEASONS }, (_, i) => Math.round(targetOf(i + 1))).join(' '));
  for (const bot of ['random', 'greedy', 'smart']) { const s = stat(bot, 'none'); console.log(`bot ${bot.padEnd(6)} no shop    avg seasons ${s.avg}  reach4 ${s.reach4}  reach8 ${s.reach8}  win ${s.win}`); }
  for (const pol of Object.keys(POLICIES).filter(p => p !== 'none')) { const s = stat('smart', pol); console.log(`bot smart  shop ${pol.padEnd(7)} avg seasons ${s.avg}  reach4 ${s.reach4}  reach8 ${s.reach8}  win ${s.win}`); }
  // hand frequencies for the smart bot without items
  const s = stat('smart', 'none'); const hc = {}; let tot = 0; s.res.forEach(r => r.g.handsLog.forEach(h => { hc[h] = (hc[h] || 0) + 1; tot++; }));
  console.log('smart bot hands:', Object.entries(hc).sort((a, b) => b[1] - a[1]).map(([h, n]) => `${h} ${(100 * n / tot).toFixed(0)}%`).join(', '));
}
