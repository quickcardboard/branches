// Abstract simulator of the orchard rules (no 3D, no real physics).
'use strict';
function rng(seed) { let a = seed | 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const BASE_TYPES = {
  glowpear:    { value: 8, kin: 2,    weight: 1.5 },
  sunapple:    { value: 4, kin: 1,    weight: 4 },
  embercherry: { value: 2, kin: 0.5,  weight: 3 },
  bellberry:   { value: 1, kin: 0.25, weight: 5 },
};
const HANDS = { Single: 1, Pair: 2, Trio: 3, 'Two pair': 4, Medley: 5, Bushel: 6, Branchful: 8 };

// ---------------- items ----------------
// kind: tool (permanent, 5 slots), seed (permanent pouch change), tonic (applies at purchase to future seasons)
const ITEMS = {
  // tools: always-on
  fertiliser:  { kind: 'tool', price: 6, text: '+1 sap' },
  trellis:     { kind: 'tool', price: 6, text: 'twigs grow to 6; hands use up to 6; six of a kind x12' },
  beehive:     { kind: 'tool', price: 6, text: '+1 mult per different variety in the hand beyond the first' },
  windchime:   { kind: 'tool', price: 5, text: 'kin knocks give +2 extra mult; knocks twice as likely' },
  scarecrow:   { kind: 'tool', price: 5, text: 'no wasted fruit penalty' },
  wheelbarrow: { kind: 'tool', price: 5, text: 'Pair, Trio and Two pair +1 mult' },
  birdfeeder:  { kind: 'tool', price: 4, text: '+1 coin per unused discard' },
  // tools: conditional on the tree
  sundial:     { kind: 'tool', price: 6, text: 'last prune of the season scores x2' },
  oldgrowth:   { kind: 'tool', price: 6, text: '+0.3 mult for each twig on the tree that is 4+ long' },
  sparse:      { kind: 'tool', price: 6, text: 'x2 if 6 or fewer fruit remain on the tree after the cut' },
  abundance:   { kind: 'tool', price: 6, text: '+1 mult per 8 fruit on the tree before the cut' },
  longreach:   { kind: 'tool', price: 6, text: 'x1.5 when the cut twig was 5+ long' },
  lonely:      { kind: 'tool', price: 5, text: 'Singles (incl. picks) score x3' },
  // strategy-specific xMult and scaling (v2)
  pearlantern: { kind: 'tool', price: 7, text: 'x2.5 if every fruit in the hand is a Glowpear' },
  berrybasket: { kind: 'tool', price: 7, text: 'x3 if every fruit in the hand is a Bellberry' },
  rainbow:     { kind: 'tool', price: 7, text: 'Medley x2.5' },
  bonsaiwire:  { kind: 'tool', price: 7, text: 'x2 if the tree has 7 or fewer twigs' },
  heartwood:   { kind: 'tool', price: 7, text: 'gains +0.5 mult each time you play a Bushel or Branchful' },
  firstlight:  { kind: 'tool', price: 5, text: 'first prune of the season x2' },
  // seeds (pre-assigned in the shop)
  starfruit:   { kind: 'seed', price: 5, text: 'adds Starfruit: wild, counts as any variety' },
  thornapple:  { kind: 'seed', price: 5, text: 'adds Thornapple: worth 10; each wasted fruit in its hand costs extra -0.5' },
  gilded:      { kind: 'seed', price: 4, variety: true, text: '+3 value for one variety' },
  neighbourly: { kind: 'seed', price: 4, variety: true, text: '+1 value per same fruit beside it on the twig' },
  twin:        { kind: 'seed', price: 5, variety: true, text: 'its blossoms open as two fruit' },
  // tonics (immediate)
  rain:        { kind: 'tonic', price: 3, text: '+2 discards next season' },
  moonwater:   { kind: 'tonic', price: 3, variety: true, text: 'that variety is 3x as common for 2 seasons' },
  springtonic: { kind: 'tonic', price: 3, text: 'the tree grows 4 breaths now' },
  pruningpaste:{ kind: 'tonic', price: 3, text: 'next season, stumps regrow full length' },
};

// ---------------- state ----------------
function newGame(seed, opts = {}) {
  const R = rng(seed);
  const g = { R, seed, season: 1, coins: 0, tools: [], seedMods: {}, types: JSON.parse(JSON.stringify(BASE_TYPES)),
    sap: 3, twigMax: 5, handMax: 5, prunes: 6, discards: 5, limbs: [], tempWeight: {}, rainNext: 0, pasteNext: false,
    stumps: [], target: 40, log: [], ...opts };
  for (let l = 0; l < 3; l++) {
    const limb = { twigs: [] };
    const n = 3;
    for (let i = 0; i < n; i++) limb.twigs.push({ cap: 1 + (R() < 0.45 ? 1 : 0), fruits: [], blooms: [] });
    g.limbs.push(limb);
  }
  for (const tw of allTwigs(g)) while (tw.fruits.length < tw.cap) tw.fruits.push(draw(g));
  return g;
}
const allTwigs = g => g.limbs.flatMap(l => l.twigs);
const has = (g, k) => g.tools.includes(k);
function draw(g) {
  let tot = 0; const ks = Object.keys(g.types);
  const w = k => g.types[k].weight * (g.tempWeight[k] || 1);
  for (const k of ks) tot += w(k);
  let x = g.R() * tot; for (const k of ks) { x -= w(k); if (x <= 0) return k; } return ks[0];
}
const fruitCount = g => allTwigs(g).reduce((n, t) => n + t.fruits.length, 0);

// one breath: blossoms open, stumps regrow, sap grows twigs, sap blossoms appear
function breathe(g, priority) {
  for (const tw of allTwigs(g)) {
    for (const b of tw.blooms) {
      const n = g.seedMods[b] && g.seedMods[b].twin ? 2 : 1;
      for (let i = 0; i < n && tw.fruits.length < tw.cap; i++) tw.fruits.splice(Math.floor(g.R() * (tw.fruits.length + 1)), 0, b);
    }
    tw.blooms = [];
  }
  for (const st of g.stumps) st.cap = g.pasteNow ? g.twigMax : Math.min(g.twigMax, st.cap + 1);
  g.stumps = [];
  const tws = allTwigs(g);
  for (let i = 0; i < g.sap; i++) {
    const growable = tws.filter(t => t.cap < g.twigMax);
    if (growable.length && g.R() < 0.85) growable[Math.floor(g.R() * growable.length)].cap++;
    else { const limb = g.limbs[Math.floor(g.R() * g.limbs.length)]; if (limb.twigs.length < 6) limb.twigs.push({ cap: 1, fruits: [], blooms: [] }); }
  }
  let draws = g.sap;
  const order = [...(priority ? [priority] : []), ...allTwigs(g).sort(() => g.R() - 0.5)];
  for (const tw of order) { while (draws > 0 && tw.fruits.length + tw.blooms.length < tw.cap) { tw.blooms.push(draw(g)); draws--; } }
  if (fruitCount(g) === 0) breathe(g, null);
}

// ---------------- hands ----------------
function valueOf(g, k, ctx) {
  let v = g.types[k].value;
  const m = g.seedMods[k];
  if (m && m.gilded) v += 3;
  if (m && m.neighbourly && ctx) v += ctx.neighbours || 0;
  return v;
}
function bestHand(g, items) {   // items: [{k, nb}] fruit brought down
  if (!items.length) return null;
  const max = g.handMax;
  const wild = items.filter(i => i.k === 'starfruit');
  const real = items.filter(i => i.k !== 'starfruit');
  const by = {}; for (const i of real) (by[i.k] = by[i.k] || []).push(i);
  for (const k in by) by[k].sort((a, b) => valueOf(g, b.k, b) - valueOf(g, a.k, a));
  const groups = Object.entries(by).sort((a, b) => b[1].length - a[1].length || valueOf(g, b[0]) - valueOf(g, a[0]));
  const cands = [];
  const add = (name, hand) => cands.push({ name, hand });
  // wilds join the largest group
  const big = groups[0] ? [...groups[0][1], ...wild] : [...wild];
  const second = groups[1] ? groups[1][1] : [];
  if (big.length >= 5) add('Branchful', big.slice(0, Math.min(max, big.length)));
  if (big.length >= 4) add('Bushel', big.slice(0, 4));
  const baseKinds = Object.keys(BASE_TYPES);   // Thornapple is not needed for a Medley
  const missing = baseKinds.filter(k => !by[k]).length;
  if (missing <= wild.length) add('Medley', [...baseKinds.filter(k => by[k]).map(k => by[k][0]), ...wild.slice(0, missing)]);
  if (big.length >= 2 && second.length >= 2) add('Two pair', [...big.slice(0, 2), ...second.slice(0, 2)]);
  if (big.length >= 3) add('Trio', big.slice(0, 3));
  if (big.length >= 2) add('Pair', big.slice(0, 2));
  add('Single', [[...items].sort((a, b) => valueOf(g, b.k, b) - valueOf(g, a.k, a))[0]]);
  let best = null;
  for (const c of cands) {
    const wasted = items.length - c.hand.length;
    let mult = HANDS[c.name];
    if (c.name === 'Branchful' && c.hand.length > 5) mult = 12;
    if (has(g, 'wheelbarrow') && ['Pair', 'Trio', 'Two pair'].includes(c.name)) mult += 1;
    if (has(g, 'beehive')) mult += new Set(c.hand.map(i => i.k)).size - 1;
    let pen = (has(g, 'scarecrow') ? 0 : 0.5) * wasted;
    if (c.hand.some(i => i.k === 'thornapple')) pen += 0.5 * wasted;
    mult = Math.max(1, mult - pen);
    if (c.name === 'Single' && has(g, 'lonely')) mult *= 3;
    const value = c.hand.reduce((s, i) => s + valueOf(g, i.k, i), 0);
    const sc = value * mult;
    if (!best || sc > best.score) best = { ...c, wasted, mult, value, score: sc };
  }
  return best;
}
function withNeighbours(fruits) { return fruits.map((k, i) => ({ k, nb: (fruits[i - 1] === k ? 1 : 0) + (fruits[i + 1] === k ? 1 : 0), neighbours: (fruits[i - 1] === k ? 1 : 0) + (fruits[i + 1] === k ? 1 : 0) })); }

// all possible cuts: any twig at any position, or a whole limb
function cutOptions(g) {
  const opts = [];
  g.limbs.forEach((limb, li) => {
    limb.twigs.forEach((tw, ti) => {
      const nb = withNeighbours(tw.fruits);
      for (let p = 0; p < tw.fruits.length; p++) opts.push({ type: 'twig', li, ti, p, items: nb.slice(p), len: tw.cap });
    });
    const all = limb.twigs.flatMap(tw => withNeighbours(tw.fruits));
    if (all.length) opts.push({ type: 'limb', li, items: all, len: 0 });
  });
  return opts;
}
// multipliers that depend on the tree / season state
function scoreCut(g, opt, ctxFlags) {
  const h = bestHand(g, opt.items); if (!h) return { score: 0, h: null };
  let s = h.score;
  const fruitsBefore = fruitCount(g), after = fruitsBefore - opt.items.length;
  let multAdd = 0;
  if (has(g, 'oldgrowth')) multAdd += 0.3 * allTwigs(g).filter(t => t.cap >= 4).length;
  if (has(g, 'heartwood')) multAdd += g.heartwood || 0;
  if (has(g, 'abundance')) multAdd += Math.floor(fruitsBefore / 8);
  s = h.value * (h.mult + multAdd);
  if (has(g, 'sparse') && after <= 6) s *= 2;
  const kinds = new Set(h.hand.map(i => i.k));
  if (has(g, 'pearlantern') && kinds.size === 1 && kinds.has('glowpear')) s *= 2.5;
  if (has(g, 'berrybasket') && kinds.size === 1 && kinds.has('bellberry')) s *= 3;
  if (has(g, 'rainbow') && h.name === 'Medley') s *= 2.5;
  if (has(g, 'bonsaiwire') && allTwigs(g).length <= 7) s *= 2;
  if (has(g, 'longreach') && opt.len >= 5) s *= 1.5;
  if (has(g, 'sundial') && ctxFlags.last) s *= 2;
  if (has(g, 'firstlight') && ctxFlags.first) s *= 2;
  return { score: s, h };
}
// knocks: each freed fruit has a chance to knock a ripe fruit elsewhere; kin raises mult, mismatch lowers it
function applyKnocks(g, opt, h) {
  let add = 0;
  const others = [];
  allTwigs(g).forEach(tw => tw.fruits.forEach((k, i) => others.push({ tw, i, k })));
  for (const it of opt.items) {
    if (g.R() > (has(g, 'windchime') ? 0.5 : 0.25) || !others.length) continue;
    const j = Math.floor(g.R() * others.length), o = others.splice(j, 1)[0];
    if (o.k === it.k) add += g.types[it.k].kin + (has(g, 'windchime') ? 2 : 0); else add -= 0.5;
    o.tw.fruits[o.i] = null;
  }
  for (const tw of allTwigs(g)) tw.fruits = tw.fruits.filter(k => k !== null);
  return add;
}
function doCut(g, opt, flags) {
  const { score, h } = scoreCut(g, opt, flags);
  const limb = g.limbs[opt.li];
  if (opt.type === 'twig') {
    const tw = limb.twigs[opt.ti]; tw.fruits = tw.fruits.slice(0, opt.p); tw.cap = Math.max(opt.p, 0); tw.blooms = tw.blooms.filter(() => g.R() < opt.p / Math.max(1, tw.cap + 1)); g.stumps.push(tw);
  } else { limb.twigs = [{ cap: 0, fruits: [], blooms: [] }]; g.stumps.push(limb.twigs[0]); }
  let total = score;
  if (h) { const add = applyKnocks(g, opt, h); total = h.value * Math.max(1, (score / h.value) + add); if (has(g, 'heartwood') && (h.name === 'Bushel' || h.name === 'Branchful')) g.heartwood = (g.heartwood || 0) + 0.5; }
  return { total, h };
}
function doPick(g, li, ti, i) {
  const tw = g.limbs[li].twigs[ti]; const k = tw.fruits.splice(i, 1)[0];
  let v = valueOf(g, k, null); if (has(g, 'lonely')) v *= 3;
  return { total: v, tw };
}

module.exports = { newGame, ITEMS, breathe, cutOptions, scoreCut, doCut, doPick, allTwigs, fruitCount, bestHand, has, BASE_TYPES };
