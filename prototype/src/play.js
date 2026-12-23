/* ---------- run state ---------- */
let board = null, relics = [], coins = 0, trims = 0, season = 1, harvest = 0, shownHarvest = 0, offering = 0, prunesLeft = 0, discardsLeft = 0;
let phase = 'play', plays = [], shop = null, runSeed = Date.now() % 1000003, stats = { best: 0 };
const relicSet = () => new Set(relics), cutting = () => plays.some(p => p.cut);
const fmt = n => Math.round(n).toLocaleString('en-US');

/* ---------- playing a cut: the chain runs from the cut to the tip ---------- */
const STEP_T = TICK;                                    // a sixteenth note of the background music
let rush = false, slowPulse = 0;
const ripeBeyond = (b, from) => b.spots.slice(from).filter(i => i && i.ripe);
function performCut(aim) {
  if (!aim || phase !== 'play' || prunesLeft <= 0 || cutting()) return false;
  const { bv, from } = aim, b = bv.b, s = b.spots.slice(0, from).some(Boolean) ? aim.s : .1;        // nothing left behind the cut: the whole branch comes down
  const out = board.play(ripeBeyond(b, from), relicSet()), all = b.spots.slice(from).filter(Boolean).map(i => itemViews.get(i.id)), views = ripeBeyond(b, from).map(i => itemViews.get(i.id)), res = out.res;
  prunesLeft--; board.cut(b, from);
  const c = bv.at(s), g = new THREE.Group(); g.position.copy(c); world.add(g);
  const pts = bv.slice(s, Math.max(s + .08, bv.grown)).map(p => p.sub(c)), geo = tubeGeo(pts, bv.radii(pts.length, s), 8);
  g.add(withOutline(new THREE.Mesh(geo, BARK), OUT_WOOD));
  for (const p of [...bv.pads]) if (p.userData.s > s) { bv.pads.splice(bv.pads.indexOf(p), 1); bv.g.remove(p); if (p.userData.k > .1) { p.position.sub(c); g.add(p); } }
  const ghost = { group: g, vel: new V3(0, .1, 0), ang: -bv.side * .03, ride: true, t: 0, tip: pts[pts.length - 1].clone() }; ghosts.push(ghost);
  const play = { cut: true, out, views, res, value: 0, mult: res.start, knocks: 0, extra: 0, j: 0, i: 0, wait: .3, ghost, members: new Set(), done: false, end: {}, name: res.name };
  res.steps.forEach((st, n) => play.end[st.i] = n); assignHits(play, out); board.settle(out, relicSet());
  for (const v of all) { v.state = 'ride'; v.ghost = ghost; v.play = play; treeG.remove(v.group); v.group.position.sub(c); g.add(v.group); }
  for (const v of all) if (!views.includes(v)) { emitBits(v.pos, 2, petalMat(v.L.color), .1); v.remove(); }        // buds go back unopened
  views.forEach((v, i) => { if (v.fruit && !res.on.has(i)) { v.skin(WASTE); release(v, play); v.waste = true; } });
  bv.grown = s; if (!b.gone) { board.shape.grow(b, board.branches.filter(o => o !== b), Math.max(4, Math.ceil(s / STEPL))); bv.reshape(); bv.rebuild(); bv.makePads(s); } else { treeG.remove(bv.g); branchViews.delete(b.id); }
  plays.push(play); rush = false;
  if (AC) { const grid = STEP_T, now = AC.currentTime; play.wait = .22 + (grid - ((now + .22 - nextBarTime) % grid + grid) % grid); }
  voice('snip', SCALE[CHORDS[chordIdx].start + 4], .9); emitBits(c, 9, null, .3, 1); emitMotes(c, 0xfff0c0, 12, 1.5);
  if (views.some(v => v.fruit)) showChain(play); updateHud(); return true;
}
const WASTE = toon({ color: 0x9a93a4, emissive: 0x2a2436 });
// how everything falls is settled at the cut: each fruit carries its path and what it strikes on the way
function assignHits(play, out) {
  const by = new Map(out.hits.map(h => [h.hit.it, h]));
  for (const f of out.falls) { const v = itemViews.get(f.it.id); if (!v) continue; v.path = f.path; v.tt = 0; v.events = f.events.map(e => { const h = by.get(e.to); return { at: e.n * FALL.dt, solid: e.solid, v: itemViews.get(e.to.id), match: e.solid && h.match, adds: e.solid ? out.adds(h) : 0, val: e.solid ? out.vals(h) : 0 }; }); if (by.has(f.it)) { v.doomed = true; v.play = play; play.members.add(v); } }
}
function release(v, play) {
  if (v.state === 'ride') { const g = v.ghost.group; v.pos.set(0, v.off, .03).add(v.group.position).applyQuaternion(g.quaternion).add(g.position); g.remove(v.group); v.vel.set(0, -.2, 0); }
  else { treeG.remove(v.group); v.vel.set(0, -.3, 0); }
  v.pos.z = .16 + fxRand() * .08; world.add(v.group); v.group.position.copy(v.pos); v.group.rotation.set(0, 0, 0); v.body.position.set(0, 0, 0); if (v.stem) v.stem.position.y = 0; v.budM.visible = false; v.body.scale.setScalar(1); v.group.scale.setScalar(1);
  setDim(v.group, false); v.state = 'fall'; v.play = play; v.life = 0; v.rest = 0; play.members.add(v); falling.push(v);
  itemViews.delete(v.it.id);
}
const RISE = i => { const c = CHORDS[chordIdx].start + i; return c < SCALE.length ? SCALE[c] : SCALE[SCALE.length - 1 - (c % 3)]; };
function worldPos(v) { return v.state === 'ride' ? v.pos.set(0, v.off, .03).add(v.group.position).applyQuaternion(v.ghost.group.quaternion).add(v.ghost.group.position) : v.pos; }
function stepChain(p) {
  const st = p.res.steps[p.i], v = p.views[st.i], pos = worldPos(v), n = p.i++;
  const was = p.mult; p.value = st.value; p.mult = st.mult; v.flash = 1; v.skin(v.L.hi); explain(st, was, v);
  if (st.to !== undefined && p.views[st.to]) links.push({ a: v, b: p.views[st.to], t: 1 });
  if (st.type === 'fruit') { voice(v.L.voice, RISE(n), .95); if (n > 5) voice('piano', RISE(n) - 12, .4); emitMotes(pos, v.L.color, 7); }
  else if (st.type === 'flower') { voice('chime', RISE(n), .8); voice('bell', RISE(n) - 12, .45); emitBits(pos, 9, petalMat(v.L.petal), .16, 1); emitMotes(pos, v.L.petal, 12, 1.4); }
  else { pulseRelic(st.tag); voice('celesta', RISE(n), .6); emitMotes(pos, 0xfff0c0, 6); }
  if (p.end[st.i] === n) { if (v.fruit) release(v, p); else { emitBits(pos, 8, petalMat(v.L.petal), .2, 1.2); v.remove(); } }
  heat = Math.max(heat, clamp(Math.log2(Math.max(1, p.mult)) / 7, 0, 1)); showChain(p, st.type !== 'fruit');
}
function updatePlays(rdt) {
  for (const p of [...plays]) {
    if (p.cut && p.i < p.res.steps.length) { p.wait -= rdt; if (p.wait <= 0) { stepChain(p); p.wait += STEP_T * (p.res.steps[p.i - 1].type === 'fruit' ? 1 : 2) * (rush ? .45 : 1); if (p.wait < 0) p.wait = 0; } continue; }
    if (p.ghost && p.ghost.ride) { p.ghost.ride = false; for (const v of p.views) if (v.state === 'ride') { emitBits(worldPos(v), 6, petalMat(v.L.petal), .2, .6); v.remove(); } }   // flowers that did nothing still scatter
    if ([...p.members].some(v => !v.landed)) continue;
    if (p.cut && p.j < p.out.after.length) {                   // relics that look at the whole cut speak last
      if ((p.wait -= rdt) > 0) continue; p.wait = STEP_T * 2.4 * (rush ? .45 : 1); const st = p.out.after[p.j++], v = st.it && itemViews.get(st.it.id), n = (p.i || 0) + p.j; p.value = st.value; p.mult = st.mult; p.knocks = p.extra = 0;
      pulseRelic(st.tag); $('chWhy').innerHTML = `<b>${RELICS[st.tag].name}</b> ${st.say}`; $('chWhy').dataset.keep = '1'; bump($('chWhy')); if (v) { emitBits(v.pos, 9, petalMat(v.L.petal), .16, 1); emitMotes(v.pos, v.L.petal, 12, 1.4); v.flash = 1; }
      voice('celesta', RISE(n), .7); voice('bell', RISE(n) - 12, .45); heat = Math.max(heat, clamp(Math.log2(Math.max(1, p.mult)) / 7, 0, 1)); showChain(p, true); continue;
    }
    if ((p.tail = (p.tail === undefined ? (p.cut ? .25 : .05) : p.tail) - rdt) > 0) continue;
    finishPlay(p);
  }
}
const playTotal = p => p.cut ? p.out.total : p.value * p.mult;
function finishPlay(p) {
  plays.splice(plays.indexOf(p), 1); const total = playTotal(p);
  if (total > 0) {
    harvest += total; stats.best = Math.max(stats.best, total); showTotal(total);
    const share = total / offering, ch = CHORDS[chordIdx];
    if (p.cut) { [0, 2].forEach(i => voice('bell', ch.pad[i] + 12, .4)); }
    if (share > .25 && p.cut) { slowPulse = .5; heat = 1; ch.arp.forEach((m, i) => voice('piano', m, .5, AC ? AC.currentTime + i * .07 : 0)); for (let i = 0; i < 26; i++) emitBits(new V3((fxRand() - .5) * 3, 4 + fxRand() * 2.6, .5), 1, petalMat([0xffd6e8, 0xfff0b8, 0xffffff][i % 3]), .3); }
    if (share > .6 && p.cut) { voice('thud', ch.pad[0], 1); ch.pad.forEach(m => voice('bell', m + 12, .5)); }
  } else hideChain();
  if (p.cut) { board.breathe(relicSet()); sync(); }
  updateHud();
  if (plays.length || phase !== 'play') return;
  if (harvest >= offering) seasonWon(); else if (prunesLeft <= 0) gameOver();
}
function discard(v) {
  if (phase !== 'play' || cutting()) return;
  if (discardsLeft <= 0) { toast('No discards left this season'); return; }
  discardsLeft--; endAim();
  const play = { cut: false, views: [v], value: SEEDS[v.k].value || 0, mult: 1, knocks: 0, members: new Set(), res: { steps: [] }, i: 0 }; plays.push(play);
  board.discard(v.it); board.breathe(relicSet()); if (v.fruit) { release(v, play); v.state = 'pick'; v.from = v.pos.clone(); emitMotes(v.pos, v.L.color, 8); } else { emitBits(v.pos, 14, petalMat(v.L.petal), .2, 1); v.remove(); }
  voice(v.L.voice || 'chime', SCALE[CHORDS[chordIdx].start + 2], .5); sync(); updateHud();
}
// let a turn pass: it costs a cut, and the tree grows and draws
let sureWait = 0;
function waitTurn() {
  if (phase !== 'play' || cutting() || prunesLeft <= 0) return;
  if (prunesLeft === 1 && performance.now() - sureWait > 4000) { sureWait = performance.now(); toast('This is your last cut. Tap again to let it go'); return; }
  prunesLeft--; endAim(); board.wait(); board.breathe(relicSet()); sync(); updateHud(); [0, 2, 4].forEach((n, i) => voice('chime', SCALE[CHORDS[chordIdx].start + n], .5, AC ? AC.currentTime + i * .1 : 0));
  for (const it of board.items()) if (!it.ripe) { const w = itemViews.get(it.id); if (w) emitMotes(w.pos, w.L.color, 5, .6); }
  if (!plays.length && prunesLeft <= 0) gameOver();
}
$('waitBtn').addEventListener('click', waitTurn);

/* ---------- physics: fruit fall, bounce off wood and knock ripe fruit loose ---------- */
const G = FALL.g, STEP = 1 / 120, _n = new V3(), _w = new V3();
function strike(f, h) {
  const v = h.v, p = f.play; if (!v || v.state !== 'hang') return;
  if (!h.solid) { v.swing = 1; v.swingDir = f.pos.x > v.pos.x ? 1 : -1; voice('kalimba', RISE(p.i || 0) - 12, .25); return; }        // a graze only sets it swinging
  release(v, p); v.knocked = true; f.flash = v.flash = 1; slowPulse = Math.max(slowPulse, .16);
  p.knocks += h.adds; p.extra += h.val; if ((h.adds || h.val) && p.value) showChain(p, !!h.adds);
  if (h.match) { emitMotes(v.pos, 0xffe08a, 16, 1.3); voice('bell', RISE((p.i || 0) + p.knocks), .7); voice('piano', RISE((p.i || 0) + p.knocks) - 12, .4); } else { emitMotes(v.pos, 0xffffff, 5); voice('kalimba', RISE(p.i || 0), .45); }
}
function physics(dt) {
  for (const f of falling) {
    if (f.state !== 'fall') continue;
    if (f.path) {                                              // follow the path; ease in from where the sinking branch let go
      if (!f.off0) { f.off0 = [f.pos.x - f.path[0], f.pos.y - f.path[1]]; f.ease = Math.min(.25, f.events.length ? f.events[0].at : .25) || .02; }
      f.tt += dt; const P = f.path, N = P.length / 2 - 1, u = Math.min(N, f.tt / FALL.dt), i = Math.min(N - 1, u | 0), q = u - i, k = 1 - smooth(clamp(f.tt / f.ease, 0, 1)), dx = P[i * 2 + 2] - P[i * 2], dy = P[i * 2 + 3] - P[i * 2 + 1];
      f.pos.x = P[i * 2] + dx * q + f.off0[0] * k; f.pos.y = P[i * 2 + 1] + dy * q + f.off0[1] * k; f.vel.set(dx / FALL.dt, dy / FALL.dt, 0);
      while (f.events.length && f.tt >= f.events[0].at) strike(f, f.events.shift());
      if (u >= N) { while (f.events.length) strike(f, f.events.shift()); f.path = null; f.pos.y = Math.min(f.pos.y, f.r - .001); }
    } else { f.vel.y -= G * dt; f.pos.addScaledVector(f.vel, dt); }
    if (f.pos.y < f.r) { f.pos.y = f.r; if (!f.landed) { f.landed = true; emitMotes(f.pos, f.waste || f.knocked ? 0x9a90a8 : f.L.color, f.waste || f.knocked ? 3 : 12); voice(f.waste ? 'thud' : f.L.voice, SCALE[CHORDS[chordIdx].start + (falling.indexOf(f) % 3)], .3); } f.vel.x += (fxRand() - .5) * 1.4; f.vel.z += fxRand() * .5; if (f.vel.y < -1.2) f.vel.y *= -.25; else f.vel.y = 0; f.vel.x *= 1 - 3 * dt; f.vel.z *= 1 - 3 * dt; }
  }
  for (let i = 0; i < falling.length; i++) for (let j = i + 1; j < falling.length; j++) {
    const a = falling[i], b = falling[j], rr = a.r + b.r; if (!a.landed || !b.landed || a.state !== 'fall' || b.state !== 'fall') continue; const d2 = a.pos.distanceToSquared(b.pos); if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2) || 1e-4; _n.copy(b.pos).sub(a.pos).multiplyScalar(1 / d); const m = a.L.mass + b.L.mass; a.pos.addScaledVector(_n, -(rr - d) * b.L.mass / m); b.pos.addScaledVector(_n, (rr - d) * a.L.mass / m);
    const rel = _w.copy(a.vel).sub(b.vel).dot(_n); if (rel > 0) { const j2 = 1.2 * rel / (1 / a.L.mass + 1 / b.L.mass); a.vel.addScaledVector(_n, -j2 / a.L.mass); b.vel.addScaledVector(_n, j2 / b.L.mass); }
  }
}
const jarSpot = () => { const p = new V3(40 / W() * 2 - 1, 1 - 60 / H() * 2, .5).unproject(camera).sub(camera.position); return p.multiplyScalar((1.2 - camera.position.z) / p.z).add(camera.position); };
function updateFalling(dt, rdt) {
  for (const f of [...falling]) {
    f.life += rdt; f.group.position.copy(f.pos); f.group.rotation.z -= f.vel.x * dt * 3; f.group.rotation.x += f.vel.z * dt * 3;
    if (f.flash > 0) { f.flash -= rdt * 1.5; if (!f.waste) f.skin(f.flash > .05 ? f.L.hi : f.L.mat); }
    if (f.state === 'pick') {                                    // picked by hand: it sails up into the jar and touches nothing
      const k = smooth(clamp(f.life / .6, 0, 1)), to = jarSpot(); f.pos.lerpVectors(f.from, to, k); f.pos.y += Math.sin(k * Math.PI) * .5; f.pos.z = lerp(f.from.z, 1.2, k); f.group.position.copy(f.pos); f.group.scale.setScalar(1 - .6 * k); if (f.life >= .6) { f.landed = true; f.state = 'melt'; f.life = .3; f.group.visible = false; }
    } else if (f.state === 'fall') { if (f.landed && f.vel.lengthSq() < .06) f.rest += rdt; if (f.rest > .4 || f.life > 7) { f.landed = true; f.state = 'melt'; f.life = 0; } }
    else { const k = clamp(f.life / .5, 0, 1); f.group.scale.setScalar(Math.max(.001, 1 - k)); if (k >= 1) { world.remove(f.group); falling.splice(falling.indexOf(f), 1); } }
  }
  for (const g of [...ghosts]) {
    g.t += dt; const o = g.group;
    if (g.ride) { g.vel.y = lerp(g.vel.y, -.13, Math.min(1, dt * 2)); o.rotation.z += g.ang * dt; }
    else { g.vel.y -= G * .6 * dt; o.rotation.z += g.ang * 9 * dt; }
    o.position.addScaledVector(g.vel, dt);
    const tipY = o.position.y + Math.min(0, g.tip.x * Math.sin(o.rotation.z) + g.tip.y * Math.cos(o.rotation.z));
    if (!g.ride && tipY < .05) { if (!g.hit) { g.hit = 0.001; voice('thud', SCALE[2], .6); emitBits(o.position, 8); } g.vel.set(0, 0, 0); g.ang = 0; }
    if (g.hit) { g.hit += rdt; o.scale.setScalar(Math.max(.001, 1 - smooth(clamp((g.hit - .3) / .6, 0, 1)))); if (g.hit > .95) { world.remove(o); ghosts.splice(ghosts.indexOf(g), 1); } }
  }
}

/* ---------- swipe to cut: the blade cuts the first branch it crosses. Resting a finger on a branch previews that cut. ---------- */
const _v = new V3(), _p = new V3(), SWIPE = 320, CROSS = .34, PEEK_MS = 220;     // px/s to count as a swipe; |sin| of the angle to the branch
function toScreen(p, o = {}) { _v.copy(p).applyMatrix4(world.matrixWorld).project(camera); o.x = (_v.x * .5 + .5) * W(); o.y = (-_v.y * .5 + .5) * H(); o.z = _v.z; return o; }
function aimFor(bv, s) {                                       // what a cut here would bring down; null when there is nothing past it
  const b = bv.b; let last = -1; b.spots.forEach((x, i) => { if (x) last = i; }); if (bv.b.gone || last < 0 || spotS(last) < s) return null;
  s = Math.max(.16, s); let from = 0; while (from < last && spotS(from) < s) from++;
  const A = toScreen(bv.at(Math.max(0, s - .06))), B = toScreen(bv.at(s + .06)), C = toScreen(bv.at(s)), items = ripeBeyond(b, from);
  return { bv, s, from, x: C.x, y: C.y, dir: Math.atan2(B.y - A.y, B.x - A.x), items, out: board.play(items, relicSet()), get res() { return this.out.res; } };
}
// where the segment p-q crosses a branch; the earliest crossing along the swipe wins
function crossing(p, q) {
  world.updateMatrixWorld(); camera.updateMatrixWorld(); let best = null; const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1, a = {}, c = {};
  for (const bv of branchViews.values()) { if (bv.b.gone) continue; const n = Math.floor(bv.grown / STEPL);
    for (let i = 2; i < n; i += 2) { toScreen(bv.pts[i], a); toScreen(bv.pts[Math.min(bv.pts.length - 1, i + 2)], c); const ex = c.x - a.x, ey = c.y - a.y, l = Math.hypot(ex, ey) || 1, den = dx * ey - dy * ex; if (Math.abs(den) / (L * l) < CROSS) continue;
      const t = ((a.x - p.x) * ey - (a.y - p.y) * ex) / den, u = ((a.x - p.x) * dy - (a.y - p.y) * dx) / den; if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      if (!best || t < best.t) { const aim = aimFor(bv, (i + u * 2) * STEPL); if (aim) best = { t, aim }; } } }
  return best && best.aim;
}
function aimAt(pt) {                                           // the branch nearest a resting finger, by its wood or anything on it
  world.updateMatrixWorld(); camera.updateMatrixWorld(); let best = null; const q = {}, P = new V3();
  for (const bv of branchViews.values()) { if (bv.b.gone) continue; let line = 1e9, s = 0, any = 1e9;
    for (let u = .16; u <= bv.grown; u += STEPL) { toScreen(bv.at(u, P), q); const d = Math.hypot(q.x - pt.x, q.y - pt.y); if (d < line) { line = d; s = u; } }
    for (const v of itemViews.values()) if (v.bv === bv && v.state === 'hang' && !v.doomed) { toScreen(v.pos, q); any = Math.min(any, Math.max(0, Math.hypot(q.x - pt.x, q.y - pt.y) - 9)); }
    const d = Math.min(line, any); if (d < 44 && (!best || d < best.d)) { const last = bv.b.spots.reduce((m, x, i) => x ? i : m, -1); if (last >= 0) best = { d, bv, s: Math.min(s, spotS(last) - .06) }; } }
  return best && aimFor(best.bv, best.s);
}
const pointers = new Map(); let pointerId = null, mode = null, downAt = 0, startPt = null, stillAt = 0, blade = [], aim = null, pinch = null, lit = [], slash = null;
function clearLit() { for (const v of lit) if (v.state !== 'gone') { v.skin(v.waste ? WASTE : v.L.mat); if (v.state === 'hang') v.group.scale.setScalar(1); } lit = []; }
function setAim(a) {
  if (!a !== !aim || (a && a.bv !== aim.bv)) dimOthers(a && a.bv);
  clearLit(); aim = a; if (!a) return;
  const used = new Set(a.res.steps.map(s => s.i));
  a.items.forEach((it, i) => { const v = itemViews.get(it.id); if (!v) return; lit.push(v); const on = used.has(i) || a.res.on.has(i); v.skin(on ? v.L.hi : v.fruit ? WASTE : v.L.mat); if (on) v.group.scale.setScalar(1.1); });
  a.hits = a.out.hits.map(h => ({ v: itemViews.get(h.hit.it.id), match: h.match })).filter(h => h.v);
  a.paths = a.out.falls.filter(f => f.events.some(e => e.solid)).map(f => ({ path: f.path, n: f.events.filter(e => e.solid).pop().n }));
  for (const h of a.hits) setDim(h.v.group, false);            // fruit it would knock loose stays bright
}
function endAim() { if (!aim && !lit.length) return; clearLit(); aim = null; dimOthers(null); }
const canCut = () => phase === 'play' && !cutting() && prunesLeft > 0;
const ray = new THREE.Raycaster();
canvas.addEventListener('pointerdown', e => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic touch */ } zoomIdle = 0;
  if (pointers.size === 2) { endAim(); mode = 'pinch'; pointerId = null; const [a, b] = [...pointers.values()]; pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y), z0: zoom }; const p = new V3(); ray.setFromCamera({ x: (a.x + b.x) / W() - 1, y: -(a.y + b.y) / H() + 1 }, camera); if (ray.ray.intersectPlane(new THREE.Plane(new V3(0, 0, 1), 0), p)) focus.set(clamp(p.x, -2, 2), clamp(p.y, 1, 6.4), 0); return; }
  if (pointerId !== null || pointers.size > 2) return;
  pointerId = e.pointerId; startPt = { x: e.clientX, y: e.clientY }; downAt = stillAt = performance.now(); mode = 'down'; blade = [{ x: e.clientX, y: e.clientY, t: e.timeStamp, at: performance.now() }];
});
function slice(p, q, dt) {                                     // one step of the blade
  if (mode !== 'down' && mode !== 'peek') return; const L = Math.hypot(q.x - p.x, q.y - p.y); if (L < 2 || L / Math.max(4, dt) * 1000 < SWIPE) return;
  stillAt = performance.now(); endAim(); showAbout(null); mode = 'down'; if (!canCut()) return;
  const a = crossing(p, q); if (!a) return;
  const ux = (q.x - p.x) / L, uy = (q.y - p.y) / L; slash = { x0: a.x - ux * 90, y0: a.y - uy * 90, x1: a.x + ux * 90, y1: a.y + uy * 90, t: 1 }; mode = 'spent'; performCut(a);     // one swipe, one cut
}
canvas.addEventListener('pointermove', e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (mode === 'pinch' && pinch && pointers.size === 2) { const [a, b] = [...pointers.values()]; zoom = clamp(pinch.z0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0, 1, ZOOM_MAX); zoomIdle = 0; return; }
  if (e.pointerId !== pointerId) return;
  // measure over the last few points, so one slow sample does not blunt a swipe
  const q = { x: e.clientX, y: e.clientY, t: e.timeStamp, at: performance.now() }, p = blade[blade.length - 1]; blade.push(q); if (blade.length > 40) blade.shift();
  let k = blade.length - 2; while (k > 0 && q.t - blade[k].t < 40) k--; const far = Math.hypot(q.x - blade[k].x, q.y - blade[k].y), dt = Math.max(4, q.t - blade[k].t), step = Math.hypot(q.x - p.x, q.y - p.y);
  slice(p, q, step ? Math.min(Math.max(4, q.t - p.t), step * dt / Math.max(1, far)) : 1e4);
  if (mode === 'peek') { setAim(canCut() ? aimAt(q) : null); showAbout(itemNear(q, 34)); }
});
function endPointer(e, cancelled) {
  pointers.delete(e.pointerId); if (mode === 'pinch') { if (!pointers.size) { mode = null; pinch = null; } return; } if (e.pointerId !== pointerId) return; pointerId = null;
  const moved = Math.hypot(e.clientX - startPt.x, e.clientY - startPt.y), quick = performance.now() - downAt < 400;
  if (!cancelled && mode === 'down' && moved > 30 && blade.length > 1) {      // a swipe that stopped just short of the wood still counts
    const a = blade[Math.max(0, blade.length - 5)], b = { x: e.clientX, y: e.clientY }, l = Math.hypot(b.x - a.x, b.y - a.y) || 1, dt = Math.max(4, blade[blade.length - 1].t - a.t); slice(a, { x: b.x + (b.x - a.x) / l * 16, y: b.y + (b.y - a.y) / l * 16 }, dt); }
  else if (!cancelled && quick && moved <= 8) {
    if (cutting()) rush = true;                                // a tap hurries a chain along
    else { let best = 30, f = null; const q = {}; world.updateMatrixWorld(); for (const v of itemViews.values()) if (v.state === 'hang' && !v.doomed && v.it.ripe && v.ripe > .8) { toScreen(v.pos, q); const d = Math.hypot(q.x - e.clientX, q.y - e.clientY); if (d < best) { best = d; f = v; } } if (f) discard(f); }
  }
  endAim(); showAbout(null); mode = null;
}
canvas.addEventListener('pointerup', e => endPointer(e, false)); canvas.addEventListener('pointercancel', e => endPointer(e, true));

function drawOverlay() {
  tctx.clearRect(0, 0, W(), H()); tctx.lineCap = tctx.lineJoin = 'round'; const q = {}, r = {};
  if (blade.length > 1 && mode !== 'peek') {                   // the blade: a tapering ribbon of light behind the finger
    const now = performance.now(), P = blade.filter(p => now - p.at < 170); tctx.shadowColor = 'rgba(255,214,130,.9)'; tctx.shadowBlur = 12;
    for (let i = 1; i < P.length; i++) { const k = (i / P.length) * (1 - (now - P[i].at) / 170); if (k <= 0) continue; tctx.strokeStyle = `rgba(255,252,238,${.35 + .65 * k})`; tctx.lineWidth = 1 + 8 * k; tctx.beginPath(); tctx.moveTo(P[i - 1].x, P[i - 1].y); tctx.lineTo(P[i].x, P[i].y); tctx.stroke(); } tctx.shadowBlur = 0;
  }
  if (mode === 'peek' && aim) {
    tctx.beginPath(); for (let s = aim.s; s <= aim.bv.grown; s += STEPL) { toScreen(aim.bv.at(s), q); s === aim.s ? tctx.moveTo(q.x, q.y) : tctx.lineTo(q.x, q.y); }
    tctx.strokeStyle = 'rgba(255,226,150,.45)'; tctx.lineWidth = 9; tctx.stroke(); tctx.strokeStyle = 'rgba(255,238,180,.9)'; tctx.lineWidth = 2; tctx.stroke();
    tctx.setLineDash([2, 6]); tctx.lineWidth = 1.6; tctx.strokeStyle = 'rgba(255,244,214,.75)';
    for (const { path, n } of aim.paths) { tctx.beginPath(); for (let i = 0; i <= n; i = i < n ? Math.min(n, i + 3) : n + 1) { toScreen(_p.set(path[Math.min(i, path.length / 2 - 1) * 2], path[Math.min(i, path.length / 2 - 1) * 2 + 1], .1), q); i ? tctx.lineTo(q.x, q.y) : tctx.moveTo(q.x, q.y); } tctx.stroke(); }
    tctx.setLineDash([]); for (const { v, match } of aim.hits) { toScreen(v.pos, r); tctx.lineWidth = match ? 3 : 1.5; tctx.strokeStyle = match ? 'rgba(255,224,140,.9)' : 'rgba(255,250,235,.55)'; tctx.beginPath(); tctx.arc(r.x, r.y, 21, 0, 6.29); tctx.stroke(); }
    const nx = -Math.sin(aim.dir), ny = Math.cos(aim.dir); tctx.strokeStyle = '#fff6da'; tctx.lineWidth = 3; tctx.beginPath(); tctx.moveTo(aim.x - nx * 13, aim.y - ny * 13); tctx.lineTo(aim.x + nx * 13, aim.y + ny * 13); tctx.stroke();
  }
  for (const L of [...links]) { L.t -= 1 / 40; if (L.t <= 0) { links.splice(links.indexOf(L), 1); continue; } if (L.a.state !== 'gone') toScreen(worldPos(L.a), L.p = L.p || {}); toScreen(worldPos(L.b), r); if (!L.p) continue; tctx.strokeStyle = `rgba(240,255,205,${L.t})`; tctx.lineWidth = 3; tctx.beginPath(); tctx.moveTo(L.p.x, L.p.y); tctx.quadraticCurveTo((L.p.x + r.x) / 2, Math.min(L.p.y, r.y) - 26, r.x, r.y); tctx.stroke(); }
  if (slash && slash.t > 0) for (const [w, a] of [[14, .25], [2.5, .95]]) { tctx.strokeStyle = `rgba(255,248,226,${a * slash.t})`; tctx.lineWidth = w; tctx.beginPath(); tctx.moveTo(slash.x0, slash.y0); tctx.lineTo(slash.x1, slash.y1); tctx.stroke(); }
}

/* ---------- saying what a flower or relic just did, beside the running score ---------- */
const links = [];
function explain(st, was, v) {
  const el = $('chWhy'); if (st.type === 'fruit') { if (!el.dataset.keep) el.textContent = ''; return; }
  const up = Math.round(st.mult - was), eff = st.as === 'lantern' ? '×2' : st.as === 'honey' ? `+${up} for ${up} scored` : 'scores it again';
  el.innerHTML = st.type === 'relic' ? `<b>${RELICS[st.tag].name}</b> ${st.tag === 'cherrybell' ? '+2 mult' : 'last flower again'}` : `${img(v.k)}<b>${SEEDS[v.k].name}</b> ${v.k === 'orchid' ? 'copies ' + SEEDS[st.as].name + ', ' : ''}${eff}`; el.dataset.keep = '1'; bump(el);
}
const relicText = k => { const M = board.mem, now = k === 'bramble' && M.berry ? `Now +${M.berry}.` : k === 'bark' && M.bark ? `Now +${M.bark} mult.` : k === 'glove' && M.picks ? `Next cut +${M.picks * 5} mult.` : k === 'roots' && M.waited ? 'Ready for the next cut.' : ''; return RELICS[k].text + (now ? `. <b class="now">${now}</b>` : ''); };
const about = k => `${img(k)}<span><b>${SEEDS[k].name}</b>${SEEDS[k].text || 'Worth ' + SEEDS[k].value}</span>`;
function showAbout(v) { const t = $('about'); if (!v) { t.classList.remove('on'); t.dataset.k = ''; return; } if (t.dataset.k !== v.k) { t.innerHTML = about(v.k); t.dataset.k = v.k; } t.classList.add('on'); }
function itemNear(pt, max) { let best = max, f = null; const q = {}; for (const v of itemViews.values()) if (v.state === 'hang' && !v.doomed) { toScreen(v.ripe > .5 ? v.pos : v.group.position, q); const d = Math.hypot(q.x - pt.x, q.y - pt.y); if (d < best) { best = d; f = v; } } return f; }

/* ---------- readouts ---------- */
let heat = 0, chainTimer = null;
const bump = el => { if (el.animate) el.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' }); };
function showChain(p, multChanged) { clearTimeout(chainTimer); $('chain').className = 'on'; $('chVal').textContent = fmt(p.value + (p.extra || 0)); $('chX').textContent = '×'; $('chMult').textContent = fmt(p.mult + p.knocks); bump($(multChanged ? 'chMult' : 'chVal')); }
function showTotal(n) { clearTimeout(chainTimer); $('chain').className = 'on total'; $('chWhy').textContent = ''; $('chWhy').dataset.keep = ''; $('chVal').textContent = '+' + fmt(n); $('chX').textContent = ''; $('chMult').textContent = ''; bump($('chVal')); chainTimer = setTimeout(hideChain, 1500); }
function hideChain() { $('chain').className = ''; $('chWhy').textContent = ''; $('chWhy').dataset.keep = ''; }
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
function pulseRelic(k) { const el = document.querySelector(`#relics [data-relic="${k}"]`); if (el) { el.classList.remove('fire'); void el.offsetWidth; el.classList.add('fire'); } }
function updateHud() {
  $('coinsHud').textContent = `${coins} coin${coins === 1 ? '' : 's'}`; $('satchelN').textContent = board.bag.length;
  const dots = (id, n, max) => $(id).innerHTML = Array.from({ length: Math.max(n, max) }, (_, i) => `<i class="${i < n ? '' : 'used'}"></i>`).join('');
  dots('notches', prunesLeft, TUNE.prunes); dots('pips', discardsLeft, TUNE.discards);
  $('waitBtn').disabled = prunesLeft <= 0; $('seasonHud').textContent = `${PALETTES[(season - 1) % 4].name}, year ${Math.ceil(season / 4)}`;
  $('relics').innerHTML = relics.map(k => `<span class="tg" data-relic="${k}" aria-label="${RELICS[k].name}">${RELICS[k].g}</span>`).join('');
}
function updateJar(dt) { shownHarvest += (harvest - shownHarvest) * Math.min(1, dt * 5); if (Math.abs(harvest - shownHarvest) < .6) shownHarvest = harvest; const t = `${fmt(shownHarvest)} / ${fmt(offering)}`; if ($('coinText').textContent !== t) { $('coinText').textContent = t; const f = clamp(shownHarvest / offering, 0, 1); $('jarFill').setAttribute('y', 36 - 30 * f); $('jarFill').setAttribute('height', 30 * f); } heat = Math.max(0, heat - dt * (cutting() ? .12 : .6)); $('glow').style.opacity = (heat * .85).toFixed(3); }
let tipTimer = null;
$('relics').addEventListener('pointerdown', e => { const t = e.target.closest('[data-relic]'); if (!t) return; e.stopPropagation(); const k = t.dataset.relic, tip = $('tip'), r = t.getBoundingClientRect(); tip.innerHTML = `<b>${RELICS[k].name}</b>${relicText(k)}`; tip.style.left = clamp(r.left - 120, 12, W() - 230) + 'px'; tip.style.top = r.bottom + 8 + 'px'; tip.classList.add('on'); });
for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => $('tip').classList.remove('on'));

/* ---------- pictures of the seeds for the satchel and the cart ---------- */
const ICON = {};
function drawIcons() {
  const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(20, 1, .1, 10); c.position.set(0, .05, 1.55); c.lookAt(0, .02, 0);
  s.add(new THREE.HemisphereLight(0xfff4ea, 0x6a5a80, .55)); const l = new THREE.DirectionalLight(0xfff4e0, .55); l.position.set(-2, 3, 4); s.add(l);
  renderer.setPixelRatio(1); renderer.setSize(144, 144, false);
  for (const k in SEEDS) { const b = makeBody(k); if (k === 'cherry') b.position.y = -.05; s.add(b); renderer.render(s, c); ICON[k] = canvas.toDataURL(); s.remove(b); }
}
const img = (k, c = '') => `<img class="${c}" src="${ICON[k]}" alt="${SEEDS[k].name}">`;

/* ---------- seasons, satchel and the travelling salesman ---------- */
function startSeason(n) {
  season = n; offering = offeringFor(n); harvest = shownHarvest = 0; prunesLeft = TUNE.prunes; discardsLeft = TUNE.discards; phase = 'play'; const older = board.newSeason(n); if (older) { grownBy = board.year - 1; buildTree(runSeed + board.year); [0, 1, 2, 4].forEach((k, i) => voice('bell', SCALE[CHORDS[chordIdx].start + k], .6, AC ? AC.currentTime + i * .14 : 0)); } sync(); applyPalette(n);
  updateHud(); $('coinText').textContent = ''; toast(older ? `A new year, and your tree has grown. The spirit asks for ${fmt(offering)}` : n > 1 ? `${PALETTES[(n - 1) % 4].name}. The spirit asks for ${fmt(offering)}` : `The spirit asks for ${fmt(offering)}`);
}
function newRun() {
  runSeed = (runSeed * 31 + 17) % 1000003; relics = []; coins = 0; trims = 0; stats = { best: 0 }; plays = []; shop = null; endAim(); clearViews(); hideChain(); heat = 0;
  board = new Board(runSeed, startDeck()); grownBy = showBy = 0; fitCamera(); buildTree(runSeed); sync(true); for (const id of ['over', 'shop', 'satchel']) $(id).classList.remove('on'); startSeason(1);
}
function gameOver() { phase = 'over'; $('overText').textContent = `You reached ${PALETTES[(season - 1) % 4].name.toLowerCase()} of year ${Math.ceil(season / 4)}, short of the offering by ${fmt(offering - harvest)}. Your best cut was worth ${fmt(stats.best)}.`; setTimeout(() => phase === 'over' && $('over').classList.add('on'), 900); }
function seasonWon() {
  phase = 'won'; const pay = { base: season % 4 ? TUNE.basePay : TUNE.winterPay, unused: prunesLeft, interest: Math.min(TUNE.interestCap, Math.floor(coins / 5)) }; coins += pay.base + pay.unused + pay.interest; updateHud();
  const j = $('jar'); j.classList.remove('paid'); void j.getBoundingClientRect(); j.classList.add('paid'); if (AC) CHORDS[chordIdx].arp.slice(0, 4).forEach((m, i) => voice('bell', m + 12, .5, AC.currentTime + i * .1));
  setTimeout(() => phase === 'won' && openShop(pay), 1500);
}
const rnd = () => shop.R();
function openShop(pay) {
  const R = mulberry32(runSeed + season * 977); shop = { R, pay, packets: ['orchard', 'mixed', 'wild'].map(t => rollPacket(t, R)), packetDone: null, gift: null, giftDone: false, reroll: TUNE.rerollPrice };
  const left = Object.keys(RELICS).filter(k => !relics.includes(k)); if (season % 4 === 1 && left.length && relics.length < TUNE.relicSlots) shop.gift = pickRelics(3);
  rollCart(); phase = 'shop'; renderShop(); $('shop').classList.add('on'); $('shop').scrollTop = 0;
}
const pickRelics = (n, not = []) => { const left = Object.keys(RELICS).filter(k => !relics.includes(k) && !not.includes(k)), out = []; while (out.length < n && left.length) out.push(...left.splice(Math.floor(rnd() * left.length), 1)); return out; };
function rollCart() { shop.stock = pickRelics(2, shop.gift || []); shop.extra = rollPacket(['orchard', 'mixed', 'wild'][Math.floor(rnd() * 3)], shop.R); shop.extraSold = false; }
function closeShop() { $('shop').classList.remove('on'); shop = null; startSeason(season + 1); }
function plant(p) { for (const k of p.seeds) board.add(k); voice('kalimba', SCALE[5], .5); voice('chime', SCALE[8], .5, AC ? AC.currentTime + .12 : 0); }
const counts = list => { const c = {}; for (const k of list) c[k] = (c[k] || 0) + 1; return c; };
const packetText = p => { const c = counts(p.seeds); return Object.entries(c).map(([k, n]) => `${n} ${n > 1 ? SEEDS[k].plural : SEEDS[k].name}`).join(', '); };
const packetRules = p => [...new Set(p.seeds)].filter(k => SEEDS[k].text).map(k => `<span class="rule"><b>${SEEDS[k].name}</b> ${SEEDS[k].text}</span>`).join('');
function renderShop() {
  const s = shop, act = (a, dis) => `data-act="${a}" ${dis ? 'disabled' : ''}`;
  $('payout').textContent = `Offering met. +${s.pay.base} for the season, +${s.pay.unused} for unused cuts, +${s.pay.interest} interest.`; $('wallet').textContent = `${coins} coin${coins === 1 ? '' : 's'}`;
  let h = '';
  if (s.gift) h += `<h3>A gift from the spirit <span>${s.giftDone ? '' : 'keep one relic'}</span></h3>` + (s.giftDone ? `<p class="note">You kept ${RELICS[s.giftDone].name}.</p>` : `<div class="stack">${s.gift.map(k => `<button class="row" ${act('gift:' + k)}><span class="tg">${RELICS[k].g}</span><span><b>${RELICS[k].name}</b>${RELICS[k].text}</span></button>`).join('')}</div>`);
  h += `<h3>Seeds for the satchel <span>${s.packetDone === null ? 'choose one packet, or skip' : ''}</span></h3>`;
  h += s.packetDone !== null ? `<p class="note">${s.packetDone < 0 ? 'You kept the satchel as it is.' : 'Planted ' + packetText(s.packets[s.packetDone]) + '.'}</p>` : `<div class="stack">${s.packets.map((p, i) => `<button class="row packet" ${act('packet:' + i)}><span class="seeds">${p.seeds.map(k => img(k)).join('')}</span><span><b>${PACKETS[p.type].name}</b>${packetText(p)}${packetRules(p)}</span></button>`).join('')}<button class="skip" ${act('skip')}>Skip</button></div>`;
  const D = counts(board.deck()), price = TUNE.trim + trims * TUNE.trimStep;
  h += `<h3>Compost a seed <span>${`${price} coins, gone for good`}</span></h3><div class="chips">${Object.keys(SEEDS).filter(k => D[k]).map(k => `<button class="chip" aria-label="Compost one ${SEEDS[k].name}" ${act('compost:' + k, coins < price || board.deck().length < 2)}>${img(k)}<b>${D[k]}</b></button>`).join('')}</div>`;
  h += `<h3>The cart</h3><div class="stack">`;
  for (const k of s.stock) h += `<button class="row" ${act('relic:' + k, coins < RELICS[k].price || relics.length >= TUNE.relicSlots)}><span class="tg">${RELICS[k].g}</span><span><b>${RELICS[k].name}</b>${RELICS[k].text}</span><em>${RELICS[k].price}</em></button>`;
  if (s.stock.length && relics.length >= TUNE.relicSlots) h += `<p class="note">You carry ${TUNE.relicSlots} relics, which is all you can. Sell one to make room.</p>`;
  h += s.extraSold ? '<p class="note">Packet planted.</p>' : `<button class="row packet" ${act('extra', coins < TUNE.packetPrice)}><span class="seeds">${s.extra.seeds.map(k => img(k)).join('')}</span><span><b>${PACKETS[s.extra.type].name}</b>${packetText(s.extra)}${packetRules(s.extra)}</span><em>${TUNE.packetPrice}</em></button>`;
  h += `<button class="skip" ${act('reroll', coins < s.reroll)}>New stock for ${s.reroll} coins</button></div>`;
  if (relics.length) h += `<h3>Your relics <span>drag one to the salesman to sell it for half</span></h3><div class="stack">${relics.map(k => `<div class="row own" data-own="${k}"><span class="tg">${RELICS[k].g}</span><span><b>${RELICS[k].name}</b>${relicText(k)}</span><em>${Math.floor(RELICS[k].price / 2)}</em></div>`).join('')}</div>`;
  $('shelf').innerHTML = h;
  $('nextSeason').textContent = s.packetDone === null ? 'Choose a packet or skip' : s.gift && !s.giftDone ? 'Choose a relic first' : `On to ${PALETTES[season % 4].name.toLowerCase()}`; $('nextSeason').disabled = s.packetDone === null || (s.gift && !s.giftDone);
}
function shopAct(a) {
  const [n, x] = a.split(':'), s = shop; if (!s) return; const spend = c => { if (coins < c) return false; coins -= c; return true; };
  if (n === 'gift' && !s.giftDone) { relics.push(x); s.giftDone = x; voice('bell', SCALE[5], .6); }
  else if (n === 'packet' && s.packetDone === null) { s.packetDone = +x; plant(s.packets[+x]); }
  else if (n === 'skip') s.packetDone = -1;
  else if (n === 'compost') { if (board.deck().length > 1 && spend(TUNE.trim + trims * TUNE.trimStep)) { trims++; board.compost(x); voice('thud', SCALE[4], .6); } }
  else if (n === 'relic' && s.stock.includes(x) && relics.length < TUNE.relicSlots && spend(RELICS[x].price)) { relics.push(x); s.stock.splice(s.stock.indexOf(x), 1); voice('bell', SCALE[5], .6); }
  else if (n === 'extra' && !s.extraSold && spend(TUNE.packetPrice)) { plant(s.extra); s.extraSold = true; }
  else if (n === 'reroll' && spend(s.reroll)) { s.reroll++; rollCart(); }
  updateHud(); renderShop();
}
$('shelf').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) shopAct(b.dataset.act); });
$('nextSeason').addEventListener('click', () => shop && shop.packetDone !== null && closeShop());
{ let drag = null; const cart = $('cart'), over = e => { const r = cart.getBoundingClientRect(); return e.clientY < r.bottom && e.clientY > 0; };
  $('shelf').addEventListener('pointerdown', e => { const t = e.target.closest('[data-own]'); if (!t) return; e.preventDefault(); const g = t.cloneNode(true); g.classList.add('ghost'); document.body.appendChild(g); drag = { k: t.dataset.own, g }; $('shop').scrollTo({ top: 0, behavior: 'smooth' }); g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px'; });
  window.addEventListener('pointermove', e => { if (drag) { drag.g.style.left = e.clientX + 'px'; drag.g.style.top = e.clientY + 'px'; cart.classList.toggle('sell', over(e)); } });
  const drop = ok => e => { if (!drag) return; if (ok && over(e)) { relics.splice(relics.indexOf(drag.k), 1); coins += Math.floor(RELICS[drag.k].price / 2); updateHud(); if (shop) renderShop(); } drag.g.remove(); cart.classList.remove('sell'); drag = null; };
  window.addEventListener('pointerup', drop(true)); window.addEventListener('pointercancel', drop(false)); }
function openSatchel() {
  const bag = counts(board.bag), all = counts(board.deck());
  $('satchelList').innerHTML = Object.keys(SEEDS).filter(k => all[k]).map(k => `<div class="row">${img(k)}<span><b>${SEEDS[k].name}</b>${SEEDS[k].text || 'Worth ' + SEEDS[k].value}</span><em>${bag[k] || 0} of ${all[k]}</em></div>`).join('');
  $('satchel').classList.add('on');
}
$('satchelBtn').addEventListener('click', openSatchel); $('closeSatchel').addEventListener('click', () => $('satchel').classList.remove('on'));
let sure = 0; $('restart').addEventListener('click', () => { if (performance.now() - sure < 3000) { sure = 0; $('restart').textContent = 'Start a new tree'; newRun(); } else { sure = performance.now(); $('restart').textContent = 'Tap again to give up this tree'; setTimeout(() => $('restart').textContent = 'Start a new tree', 3000); } });
$('again').addEventListener('click', newRun);
$('mute').addEventListener('click', () => { muted = !muted; if (master) master.gain.value = muted ? 0 : .8; $('waves').style.opacity = muted ? .15 : 1; $('mute').setAttribute('aria-label', muted ? 'Turn sound on' : 'Mute sound'); });
function startGame() { if (!AC) { try { initAudio(); } catch (err) { /* sound is optional */ } } else if (AC.state === 'suspended') AC.resume(); $('start').classList.add('gone'); }
window.addEventListener('pointerdown', startGame, true); window.addEventListener('touchend', () => AC && AC.state === 'suspended' && AC.resume(), true); $('begin').addEventListener('click', startGame);

/* ---------- petals, leaves or snow drifting across the scene ---------- */
let nextDrift = 0;
function drift(dt) { if ((nextDrift -= dt) > 0) return; nextDrift = palette.every * (.6 + fxRand() * .8); const c = palette.drift[Math.floor(fxRand() * palette.drift.length)]; if (palette.name === 'Summer') { const p = new V3((fxRand() - .5) * 3.6, .4 + fxRand() * 3, .8); for (let i = 0; i < 2; i++) emitMotes(p, c, 1, .25); return; } emitBits(new V3((fxRand() - .5) * 4.4, 7.4, -.6 + fxRand() * 1.6), 1, petalMat(c), .1); const L = bits[bits.length - 1]; L.quiet = true; }

/* ---------- loop ---------- */
let last = performance.now(), acc = 0, ts = 1, clockT = 0;
function loop(now) {
  const rdt = Math.min(.05, (now - last) / 1000); last = now;
  if (mode === 'down' && now - stillAt > PEEK_MS && phase === 'play') { mode = 'peek'; const q = blade[blade.length - 1]; if (canCut()) setAim(aimAt(q)); showAbout(itemNear(q, 34)); }
  slowPulse = Math.max(0, slowPulse - rdt); ts += ((slowPulse > 0 ? .4 : 1) - ts) * Math.min(1, rdt * 10); const dt = rdt * ts; clockT += rdt; acc += dt;
  let n = 0; while (acc >= STEP && n++ < 12) { physics(STEP); acc -= STEP; }
  for (const m of crown.children) m.rotation.z = Math.sin(clockT * .5 + m.userData.ph) * .02;
  if (!pointers.size && zoom > 1 && (zoomIdle += rdt) > 4) zoom = Math.max(1, zoom - rdt * .8);
  if (showBy !== grownBy) { showBy = Math.min(grownBy, showBy + rdt * .5); fitCamera(); } placeCamera(); if (slash) slash.t -= rdt * 2.5;
  for (const v of [...branchViews.values()]) v.update(rdt, clockT);
  for (const v of itemViews.values()) if (v.state === 'hang') v.update(rdt, clockT);
  for (const p of plays) for (const v of p.views) if (v.state === 'ride' && v.flash > 0) { v.flash = Math.max(0, v.flash - rdt * 2.2); v.group.scale.setScalar(1 + .55 * v.flash); }
  updatePlays(rdt); updateFalling(dt, rdt); updateFx(rdt, clockT); drift(rdt); updateJar(rdt); drawOverlay(); renderer.render(scene, camera); requestAnimationFrame(loop);
}
drawIcons(); resize(); newRun(); requestAnimationFrame(loop);
window.__orchard = { get board() { return board; }, get views() { return itemViews; }, get branches() { return branchViews; }, get plays() { return plays; }, get falling() { return falling; }, get relics() { return relics; }, set relics(r) { relics = r; updateHud(); }, get shop() { return shop; }, world, info: renderer.info, waitTurn, aimAt, aimFor, performCut, discard, toScreen, spotS, scoreCut, shopAct, closeShop, newRun, sync, applyPalette, startSeason, setCoins(n) { coins = n; updateHud(); }, clearBoard() { clearViews(); }, ripe() { return hangingFruit().length; },
  get state() { return { season, offering, harvest, prunesLeft, discardsLeft, coins, phase, mode, best: stats.best, aim: aim && { b: aim.bv.b.id, from: aim.from, total: aim.res.total } }; } };
