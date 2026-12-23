/* ---------- RULES: pure game logic, no drawing. The balance bots in sim/v10.js run this same file. ---------- */
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const TUNE = {
  hold: 14, branches: 5, slots: 8, spots: 5, surge: 2,
  prunes: 6, discards: 5, offering: [60, 90, 130, 180, 250, 340, 460, 610], offeringGrowth: 1.25,
  start: { bellberry: 6, cherry: 5, apple: 5, pear: 3, lantern: 1 },
  basePay: 4, winterPay: 6, interestCap: 5, relicSlots: 5, packetPrice: 4, compostPrice: 3, rerollPrice: 2,
};
// fruit make the pattern; flowers change the score
const SEEDS = {
  bellberry: { name: 'Bellberry', plural: 'Bellberries', fruit: true, value: 1 },
  cherry:    { name: 'Cherry', plural: 'Cherries', fruit: true, value: 2 },
  apple:     { name: 'Apple', plural: 'Apples', fruit: true, value: 4 },
  pear:      { name: 'Pear', plural: 'Pears', fruit: true, value: 8 },
  mistletoe: { name: 'Mistletoe', plural: 'Mistletoes', text: 'Scoring fruit beside it score once more' },
  honey:     { name: 'Honeybloom', plural: 'Honeyblooms', text: '+1 mult for every fruit scored so far in the chain' },
  lantern:   { name: 'Lanternflower', plural: 'Lanternflowers', text: '×2 mult' },
  orchid:    { name: 'Mirror orchid', plural: 'Mirror orchids', text: 'Copies the flower before it, on the cut side' },
};
const FRUITS = ['bellberry', 'cherry', 'apple', 'pear'], FLOWERS = ['mistletoe', 'honey', 'lantern', 'orchid'];
const RELICS = {
  cherrybell: { name: 'Cherry bell', g: 'Cb', price: 6, text: '+2 mult each time a Cherry scores' },
  fullmoon:   { name: 'Full moon', g: 'Fm', price: 6, text: 'If the cut wastes no fruit, its last flower triggers again' },
  redribbon:  { name: 'Red ribbon', g: 'Rr', price: 6, text: 'Cherries and Apples count as the same fruit' },
};
const offeringFor = s => { const o = TUNE.offering; return s <= o.length ? o[s - 1] : Math.round(o[o.length - 1] * Math.pow(TUNE.offeringGrowth, s - o.length) / 10) * 10; };

/* A chain: the ripe things a cut brings down, in order from the cut to the tip.
   The best pattern (neighbouring fruit all alike, or all different) sets the starting mult and is the only fruit that scores. */
function runChain(kinds, on, relics) {
  // what each flower acts as; an orchid copies the flower before it
  const act = []; let before = null;
  kinds.forEach((k, i) => { if (SEEDS[k].fruit) return; act[i] = k === 'orchid' ? before : k; before = act[i]; });
  const steps = []; let value = 0, mult = on.size, scored = 0;
  const push = (i, type, tag) => steps.push({ i, type, tag, value, mult });
  const score = i => {
    value += SEEDS[kinds[i]].value; scored++; push(i, 'fruit');
    if (relics.has('cherrybell') && kinds[i] === 'cherry') { mult += 2; push(i, 'relic', 'cherrybell'); }
  };
  const flower = i => {
    if (act[i] === 'honey') { if (scored) { mult += scored; push(i, 'flower'); } }
    else if (act[i] === 'lantern') { mult *= 2; push(i, 'flower'); }
    else if (act[i] === 'mistletoe') for (const j of [i - 1, i + 1]) if (on.has(j)) { push(i, 'flower'); score(j); }
  };
  let last = -1;
  kinds.forEach((k, i) => {
    if (SEEDS[k].fruit) { if (on.has(i)) { score(i); for (const j of [i - 1, i + 1]) if (act[j] === 'mistletoe') { push(j, 'flower'); score(i); } } }
    else { if (act[i] !== 'mistletoe') flower(i); if (act[i]) last = i; }
  });
  const fruitCount = kinds.filter(k => SEEDS[k].fruit).length;
  if (relics.has('fullmoon') && last >= 0 && on.size && on.size === fruitCount) { push(last, 'relic', 'fullmoon'); flower(last); }
  return { steps, value, mult, total: value * mult, on, wasted: fruitCount - on.size };
}
function scoreCut(kinds, relics = new Set()) {
  const fr = []; kinds.forEach((k, i) => { if (SEEDS[k].fruit) fr.push(i); });
  if (!fr.length) return { steps: [], value: 0, mult: 0, total: 0, on: new Set(), wasted: 0, name: '' };
  const kin = k => relics.has('redribbon') && k === 'apple' ? 'cherry' : k;
  let best = null;
  for (let a = 0; a < fr.length; a++) for (let b = a; b < fr.length; b++) {
    const ks = fr.slice(a, b + 1).map(i => kinds[i]), alike = ks.every(k => kin(k) === kin(ks[0])), medley = new Set(ks).size === ks.length;
    if (!alike && !medley) continue;
    const r = runChain(kinds, new Set(fr.slice(a, b + 1)), relics); r.name = ks.length === 1 ? 'Single' : alike ? `${ks.length} alike` : `${ks.length} different`;
    if (!best || r.total > best.total || (r.total === best.total && r.on.size > best.on.size)) best = r;
  }
  return best;
}

/* The board: a few branches, each with up to five spots, fed from one shuffled satchel. */
class Board {
  constructor(seed, deck) {
    this.R = mulberry32(seed); this.id = 0; this.branches = []; this.pile = []; this.lastSlot = -1;
    this.bag = this.shuffle([...deck]);
    while (this.branches.length < TUNE.branches) this.sprout(3 + this.int(2));
    this.refill(this.branches, true);
  }
  int(n) { return Math.floor(this.R() * n); }
  shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = this.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  items() { return this.branches.flatMap(b => b.spots.filter(Boolean)); }
  deck() { return [...this.items().map(i => i.k), ...this.bag, ...this.pile]; }
  add(k) { this.bag.splice(this.int(this.bag.length + 1), 0, k); }
  // take one seed of this kind out for good: from the satchel or pile first, else off the tree
  compost(k) {
    if (this.deck().length <= 1) return null;
    for (const a of [this.bag, this.pile]) { const i = a.indexOf(k); if (i >= 0) { a.splice(i, 1); return { k }; } }
    const it = this.items().find(i => i.k === k); if (it) this.lift(it); return it || null;
  }
  draw() { if (!this.bag.length) { this.bag = this.shuffle(this.pile); this.pile = []; } return this.bag.pop(); }
  sprout(len) {
    let free = [...Array(TUNE.slots).keys()].filter(s => !this.branches.some(b => b.slot === s));
    const el = free.filter(s => s !== this.lastSlot); if (el.length) free = el;
    // keep left and right balanced
    const side = [0, 0]; this.branches.forEach(b => side[b.slot % 2]++);
    const lean = free.filter(s => side[s % 2] <= side[1 - s % 2]); if (lean.length) free = lean;
    const b = { id: ++this.id, slot: free[this.int(free.length)], len: len, spots: Array(TUNE.spots).fill(null) };
    this.branches.push(b); return b;
  }
  gaps(b) { const g = []; for (let i = 0; i < b.len; i++) if (!b.spots[i]) g.push(i); return g; }
  place(k, b, ripe) { const g = this.gaps(b), i = g[this.int(g.length)], it = { id: ++this.id, k, ripe, b }; b.spots[i] = it; return it; }
  refill(first, ripe) {
    let guard = 60;
    while (this.items().length < TUNE.hold && guard--) {
      let c = first.filter(b => this.gaps(b).length); if (!c.length) c = this.branches.filter(b => this.gaps(b).length);
      if (!c.length) { const g = this.branches.filter(b => b.len < TUNE.spots); if (!g.length) break; g[this.int(g.length)].len++; continue; }
      const k = this.draw(); if (!k) break;
      this.place(k, c[this.int(c.length)], ripe);
    }
  }
  lift(it) { const i = it.b.spots.indexOf(it); if (i >= 0) it.b.spots[i] = null; return i; }
  lose(it) { if (this.lift(it) >= 0) this.pile.push(it.k); }                       // knocked loose: back to the pile
  beyond(b, from) { return b.spots.slice(from).filter(Boolean); }
  cut(b, from) {
    const got = this.beyond(b, from); for (const it of got) this.lose(it);
    b.len = from;
    if (!b.spots.some(Boolean)) { this.branches.splice(this.branches.indexOf(b), 1); this.lastSlot = b.slot; b.gone = true; }
    return got;
  }
  // a discard draws at once, onto the same branch
  discard(it) { const b = it.b; this.lift(it); const k = this.draw(); let n = null; if (k) n = this.place(k, b, true); this.pile.push(it.k); return n; }
  // after every cut: buds ripen, one or two branches flourish, and the satchel refills the tree
  breathe() {
    for (const it of this.items()) it.ripe = true;
    while (this.branches.length < TUNE.branches) this.sprout(2);
    const grow = this.shuffle(this.branches.filter(b => b.len < TUNE.spots || this.gaps(b).length)).slice(0, TUNE.surge);
    for (const b of grow) b.len = Math.min(TUNE.spots, b.len + 1 + this.int(2));
    this.refill(grow, false);
  }
  ripenAll() { for (const it of this.items()) it.ripe = true; }
}
const startDeck = () => Object.entries(TUNE.start).flatMap(([k, n]) => Array(n).fill(k));
// packets of three seeds: orchard (fruit), mixed, wildflower
const PACKETS = { orchard: { name: 'Orchard packet' }, mixed: { name: 'Mixed packet' }, wild: { name: 'Wildflower packet' } };
function rollPacket(type, R) {
  const pick = a => a[Math.floor(R() * a.length)];
  if (type === 'orchard') { const k = pick(FRUITS); return { type, seeds: k === 'pear' ? ['pear', 'pear', pick(FRUITS.slice(0, 3))] : [k, k, k] }; }
  if (type === 'mixed') { const k = pick(FRUITS); return { type, seeds: [k, k === 'pear' ? pick(FRUITS.slice(0, 3)) : k, pick(FLOWERS)] }; }
  const f = pick(FLOWERS); return { type, seeds: [pick(FRUITS), f, pick(FLOWERS.filter(x => x !== f))] };
}
/* ---------- END RULES ---------- */
