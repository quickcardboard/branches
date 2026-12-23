/* ---------- RULES: pure game logic, no drawing. The balance bots in sim/v10.js run this same file. ---------- */
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const TUNE = {
  start0: 12, draw: 4, branches: 5, most: 7, spots: 5, surge: 2,
  prunes: 6, discards: 5, offering: [60, 90, 135, 190, 270, 380, 520, 690], offeringGrowth: 1.3,
  start: { bellberry: 6, cherry: 5, orange: 5, pear: 3, lantern: 1 },
  basePay: 4, winterPay: 6, interestCap: 5, relicSlots: 5, packetPrice: 4, compostPrice: 3, rerollPrice: 2,
};
// fruit make the pattern; flowers change the score
const SEEDS = {
  bellberry: { name: 'Bellberry', plural: 'Bellberries', fruit: true, value: 1 },
  cherry:    { name: 'Cherry', plural: 'Cherries', fruit: true, value: 2 },
  orange:     { name: 'Orange', plural: 'Oranges', fruit: true, value: 4 },
  pear:      { name: 'Pear', plural: 'Pears', fruit: true, value: 8 },
  mistletoe: { name: 'Mistletoe', plural: 'Mistletoes', text: 'Scoring fruit beside it score once more' },
  honey:     { name: 'Honeybloom', plural: 'Honeyblooms', text: '+1 mult for every fruit scored so far in the chain' },
  lantern:   { name: 'Lanternflower', plural: 'Lanternflowers', text: '×2 mult' },
  orchid:    { name: 'Mirror orchid', plural: 'Mirror orchids', text: 'Copies the flower before it, on the cut side' },
};
const FRUITS = ['bellberry', 'cherry', 'orange', 'pear'], FLOWERS = ['mistletoe', 'honey', 'lantern', 'orchid'];
const RELICS = {
  cherrybell: { name: 'Cherry bell', g: 'Cb', price: 6, text: '+2 mult each time a Cherry scores' },
  fullmoon:   { name: 'Full moon', g: 'Fm', price: 6, text: 'If the cut wastes no fruit, its last flower triggers again' },
  redribbon:  { name: 'Red ribbon', g: 'Rr', price: 6, text: 'Cherries and Oranges count as the same fruit' },
};
const offeringFor = s => { const o = TUNE.offering; return s <= o.length ? o[s - 1] : Math.round(o[o.length - 1] * Math.pow(TUNE.offeringGrowth, s - o.length) / 10) * 10; };

/* A chain: the ripe things a cut brings down, in order from the cut to the tip.
   The best pattern (neighbouring fruit all alike, or all different) sets the starting mult and is the only fruit that scores. */
function runChain(kinds, on, relics) {
  // what each flower acts as; an orchid copies the flower before it
  const act = []; let before = null;
  kinds.forEach((k, i) => { if (SEEDS[k].fruit) return; act[i] = k === 'orchid' ? before : k; before = act[i]; });
  const steps = []; let value = 0, mult = on.size, scored = 0;
  const push = (i, type, tag) => steps.push({ i, type, tag, value, mult, as: act[i] });
  const score = i => {
    value += SEEDS[kinds[i]].value; scored++; push(i, 'fruit');
    if (relics.has('cherrybell') && kinds[i] === 'cherry') { mult += 2; push(i, 'relic', 'cherrybell'); }
  };
  const flower = i => {
    if (act[i] === 'honey') { if (scored) { mult += scored; push(i, 'flower'); } }
    else if (act[i] === 'lantern') { mult *= 2; push(i, 'flower'); }
    else if (act[i] === 'mistletoe') for (const j of [i - 1, i + 1]) if (on.has(j)) { push(i, 'flower'); steps[steps.length - 1].to = j; score(j); }
  };
  let last = -1;
  kinds.forEach((k, i) => {
    if (SEEDS[k].fruit) { if (on.has(i)) { score(i); for (const j of [i - 1, i + 1]) if (act[j] === 'mistletoe') { push(j, 'flower'); steps[steps.length - 1].to = i; score(i); } } }
    else { if (act[i] !== 'mistletoe') flower(i); if (act[i]) last = i; }
  });
  const fruitCount = kinds.filter(k => SEEDS[k].fruit).length;
  if (relics.has('fullmoon') && last >= 0 && on.size && on.size === fruitCount) { push(last, 'relic', 'fullmoon'); flower(last); }
  return { steps, value, mult, total: value * mult, on, wasted: fruitCount - on.size };
}
function scoreCut(kinds, relics = new Set()) {
  const fr = []; kinds.forEach((k, i) => { if (SEEDS[k].fruit) fr.push(i); });
  if (!fr.length) return { steps: [], value: 0, mult: 0, total: 0, on: new Set(), wasted: 0, name: '' };
  const kin = k => relics.has('redribbon') && k === 'orange' ? 'cherry' : k;
  let best = null;
  for (let a = 0; a < fr.length; a++) for (let b = a; b < fr.length; b++) {
    const ks = fr.slice(a, b + 1).map(i => kinds[i]), alike = ks.every(k => kin(k) === kin(ks[0])), medley = new Set(ks).size === ks.length;
    if (!alike && !medley) continue;
    const r = runChain(kinds, new Set(fr.slice(a, b + 1)), relics); r.name = ks.length === 1 ? 'Single' : alike ? `${ks.length} alike` : `${ks.length} different`;
    if (!best || r.total > best.total || (r.total === best.total && r.on.size > best.on.size)) best = r;
  }
  return best;
}

/* The shape of the tree, flat: x across, y up. Branches sprout anywhere on the trunk or its limbs that has room. */
const SPOT = .35, FIRST = .5, STEPL = .05, spotS = i => FIRST + i * SPOT, lenS = n => n ? spotS(n - 1) + .2 : .16;
const SIZE = { bellberry: { r: .115, w: .115, stem: .09 }, cherry: { r: .135, w: .18, stem: .13 }, orange: { r: .155, w: .155, stem: .06 }, pear: { r: .185, w: .17, stem: .05 } };
const FRAME = { x: 1.72, top: 6.15, low: 1.5 };
class Shape {
  constructor(R) {
    this.R = R; const s = R() < .5 ? -1 : 1, j = a => (R() - .5) * a, lean = (.1 + R() * .28) * s, top = 5.5 + R() * .4;
    this.limbs = [this.curve([[0, -.15], [j(.1), .7], [lean, 1.6], [lean * .2 + j(.2), 2.7], [-lean * .8, 3.8], [-lean * .2 + j(.2), 4.8], [lean + j(.2), top]])];
    // no, one or two heavy limbs give every run its own silhouette
    const n = R() < .2 ? 0 : R() < .6 ? 1 : 2; let side = R() < .5 ? -1 : 1, y = 1.7 + R() * .9;
    for (let i = 0; i < n; i++, side = -side, y += .5 + R() * .7) { const o = this.on(this.limbs[0], y), out = .75 + R() * .35, h = 1.5 + R() * 1.1; this.limbs.push(this.curve([[o[0], y], [o[0] + side * out * .5, y + h * .22], [side * out, y + h * .55], [side * (out + j(.25)), Math.min(5.7, y + h)]])); }
  }
  curve(P) { const out = [], c = (a, b, d, e, t) => .5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t); for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], d = P[i + 1], e = P[Math.min(P.length - 1, i + 2)], n = Math.max(4, Math.round(Math.hypot(d[0] - b[0], d[1] - b[1]) / .11)); for (let k = 0; k < n; k++) out.push([c(a[0], b[0], d[0], e[0], k / n), c(a[1], b[1], d[1], e[1], k / n)]); } out.push(P[P.length - 1]); return out; }
  on(l, y) { for (let i = 1; i < l.length; i++) if (l[i][1] >= y) return l[i]; return l[l.length - 1]; }
  // try many curves; keep one that has room for at least three spots, favouring open space and long branches
  grow(b, others, prefix) {
    const R = this.R, N = Math.round(lenS(TUNE.spots) / STEPL) + 1; let best = null;
    for (let t = 0; t < 110; t++) {
      let pts, side, lim;
      if (prefix) { pts = b.pts.slice(0, prefix).map(p => [...p]); side = b.side; }
      else { lim = this.limbs[Math.floor(R() * this.limbs.length)]; const o = lim[Math.floor(lim.length * (.12 + R() * .84))]; if (o[1] < 1.35 || o[1] > 5.5) continue; side = R() < .5 ? -1 : 1; pts = [[...o]]; }
      const start = pts.length, e0 = .1 + R() * .8, e1 = -.02 + R() * .75, e2 = .15 + R() * .75, w = (R() - .5) * .5, ph = R() * 6;
      const p0 = pts[pts.length - 1], q0 = pts[pts.length - 2], was = q0 ? Math.atan2(p0[1] - q0[1], Math.abs(p0[0] - q0[0])) : e0;
      while (pts.length < N) { const s = pts.length / N, k = s < .5 ? e0 + (e1 - e0) * s * 2 : e1 + (e2 - e1) * (s * 2 - 1), f = Math.min(1, (pts.length - start) / 8), e = Math.max(.02, Math.min(.88, was + (k + w * Math.sin(s * 5 + ph) * s - was) * f)), p = pts[pts.length - 1]; pts.push([p[0] + side * Math.cos(e) * STEPL, p[1] + Math.sin(e) * STEPL]); }
      // how far it can run before it leaves the frame or crowds its neighbours
      let room = 1.4, stop = N;
      for (let i = 9; i < N && stop === N; i += 2) {
        const [x, y] = pts[i]; if (Math.abs(x) > FRAME.x || y > FRAME.top || y < FRAME.low) { stop = i; break; }
        for (const l of this.limbs) for (const q of l) if (Math.hypot(q[0] - x, q[1] - y) < .27) { stop = i; break; }
        for (const o of others) for (let j = 8; j < o.pts.length && j * STEPL < lenS(o.max); j += 2) { const dx = Math.abs(o.pts[j][0] - x); if (dx < .3) { const dy = Math.abs(o.pts[j][1] - y); if (dy < .8) { stop = i; break; } room = Math.min(room, dy); } }
      }
      const max = Math.min(TUNE.spots, Math.floor((stop * STEPL - .1 - FIRST) / SPOT) + 1), score = Math.min(max, 5) * .5 + room * .5 + R() * 1.6 - (max < 3 ? 6 : 0);
      if (!best || score > best.score) best = { score, pts, side, max };
    }
    b.pts = best.pts; b.side = best.side; b.max = Math.max(prefix ? b.len : 2, best.max);
  }
}
const pointOn = (b, s) => { const f = Math.max(0, Math.min(b.pts.length - 1.001, s / STEPL)), i = Math.floor(f), t = f - i, p = b.pts[i], q = b.pts[i + 1]; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
const fruitAt = (b, i, k) => { const p = pointOn(b, spotS(i)), z = SIZE[k]; return [p[0], p[1] - z.stem - z.r - .02]; };
/* Knocks: a falling fruit drops straight down and knocks loose the first ripe fruit it meets on another branch. One each:
   knocked fruit do not knock in turn, so a cut can never clear the tree. Worked out at the cut, so the preview is exact. */
function knocks(drops, hanging, relics) {
  const kin = k => relics.has('redribbon') && k === 'orange' ? 'cherry' : k, met = new Map();
  for (const f of drops) { let t = null; for (const h of hanging) if (h.it.b !== f.it.b && f.y > h.y + .05 && Math.abs(f.x - h.x) < (SIZE[f.k].w + SIZE[h.k].w) * .85 && (!t || h.y > t.y)) t = h; if (t) met.set(t, [...(met.get(t) || []), f]); }
  return [...met].map(([hit, by]) => { const m = by.find(f => kin(f.k) === kin(hit.k)); return { hit, all: by, by: m || by[0], match: !!m }; });
}

/* The board: a few branches, each with up to five spots, fed from one shuffled satchel. */
class Board {
  constructor(seed, deck) {
    this.R = mulberry32(seed); this.id = 0; this.branches = []; this.pile = []; this.shape = new Shape(this.R);
    this.bag = this.shuffle([...deck]);
    while (this.branches.length < TUNE.branches) this.sprout(3 + this.int(3));
    this.fill(TUNE.start0, this.branches, true);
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
    const b = { id: ++this.id, len, spots: Array(TUNE.spots).fill(null), rest: Array(TUNE.spots).fill(0) };
    this.shape.grow(b, this.branches); b.len = Math.min(len, b.max); this.branches.push(b); return b;
  }
  gaps(b) { const g = []; for (let i = 0; i < b.len; i++) if (!b.spots[i] && !b.rest[i]) g.push(i); return g; }
  place(k, b, ripe) { const g = this.gaps(b), i = g[this.int(g.length)], it = { id: ++this.id, k, ripe, b }; b.spots[i] = it; return it; }
  // draw n seeds onto the tree; stops early only when there is no room or no seed left
  fill(n, first, ripe) {
    while (n > 0) {
      let c = first.filter(b => this.gaps(b).length); if (!c.length) c = this.branches.filter(b => this.gaps(b).length);
      if (!c.length) { const g = this.branches.filter(b => b.len < b.max); if (g.length) { g[this.int(g.length)].len++; continue; } if (this.branches.length >= TUNE.most) break; const b = this.sprout(3); if (b.max < 3) { this.branches.pop(); break; } continue; }
      const k = this.draw(); if (!k) break;
      this.place(k, c[this.int(c.length)], ripe); n--;
    }
  }
  wither(b) { const i = this.branches.indexOf(b); if (i >= 0) this.branches.splice(i, 1); b.gone = true; }
  lift(it) { const i = it.b.spots.indexOf(it); if (i >= 0) it.b.spots[i] = null; return i; }
  lose(it) { if (this.lift(it) >= 0) this.pile.push(it.k); }                       // knocked loose: back to the pile
  beyond(b, from) { return b.spots.slice(from).filter(Boolean); }
  cut(b, from) {
    const got = this.beyond(b, from); for (const it of got) this.lose(it);
    b.len = from;
    if (!b.spots.some(Boolean)) this.wither(b);
    return got;
  }
  // a discard leaves a gap, so its neighbours now sit side by side; nothing buds there this turn
  discard(it) { const b = it.b, i = this.lift(it); b.rest[i] = 1; this.pile.push(it.k); }
  hanging(skip = []) { return this.branches.flatMap(b => b.spots.map((it, i) => { if (!it || !it.ripe || !SEEDS[it.k].fruit || skip.includes(it)) return null; const [x, y] = fruitAt(b, i, it.k); return { it, k: it.k, x, y }; }).filter(Boolean)); }
  // what would be knocked loose if these fell
  hits(items, relics) { const all = this.hanging(), d = all.filter(h => items.includes(h.it)); return knocks(d, all.filter(h => !items.includes(h.it)), relics); }
  // a turn passes after every cut, discard or wait: buds ripen, two branches flourish, and a set number of seeds are drawn
  breathe() {
    for (const it of this.items()) it.ripe = true;
    while (this.branches.length < TUNE.branches) this.sprout(2);
    const grow = this.shuffle(this.branches.filter(b => b.len < b.max || this.gaps(b).length)).slice(0, TUNE.surge);
    for (const b of grow) b.len = Math.min(b.max, b.len + 1 + this.int(2));
    this.fill(TUNE.draw, grow, false);
    for (const b of this.branches) b.rest = b.rest.map(n => Math.max(0, n - 1));
  }
  // a season opens with everything ripe, and never on a bare tree
  newSeason() { for (const it of this.items()) it.ripe = true; while (this.branches.length < TUNE.branches) this.sprout(3); this.fill(TUNE.start0 - this.items().length, this.branches, true); }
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
