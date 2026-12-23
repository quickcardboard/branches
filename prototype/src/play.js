/* ---------- run state ---------- */
let board = null, relics = [], coins = 0, season = 1, harvest = 0, shownHarvest = 0, offering = 0, prunesLeft = 0, discardsLeft = 0;
let phase = 'play', plays = [], shop = null, runSeed = Date.now() % 1000003, stats = { best: 0 };
const relicSet = () => new Set(relics), cutting = () => plays.some(p => p.cut);
const fmt = n => Math.round(n).toLocaleString('en-US');

/* ---------- playing a cut: the chain runs from the cut to the tip ---------- */
const STEP_T = 60 / 72 / 4;                                    // a sixteenth note of the background music
let rush = false, slowPulse = 0;
const ripeBeyond = (b, from) => b.spots.slice(from).filter(i => i && i.ripe);
function performCut(aim) {
  if (!aim || phase !== 'play' || prunesLeft <= 0 || cutting()) return false;
  const { bv, s, from } = aim, b = bv.b;
  const all = b.spots.slice(from).filter(Boolean).map(i => itemViews.get(i.id)), views = ripeBeyond(b, from).map(i => itemViews.get(i.id)), res = scoreCut(views.map(v => v.k), relicSet());
  prunesLeft--; board.cut(b, from);
  const c = bv.at(s), g = new THREE.Group(); g.position.copy(c); world.add(g);
  const pts = bv.slice(s, Math.max(s + .08, bv.grown)).map(p => p.sub(c)), geo = tubeGeo(pts, bv.radii(pts.length, s), 8);
  g.add(withOutline(new THREE.Mesh(geo, BARK), OUT_WOOD));
  for (const p of [...bv.pads]) if (p.userData.s > s) { bv.pads.splice(bv.pads.indexOf(p), 1); bv.g.remove(p); if (p.userData.k > .1) { p.position.sub(c); g.add(p); } }
  const ghost = { group: g, vel: new V3(bv.side * .05, .12, .1), ang: -bv.side * .05, ride: true, t: 0, tip: pts[pts.length - 1].clone() }; ghosts.push(ghost);
  const play = { cut: true, views, res, value: 0, mult: views.length ? res.mult && res.on.size : 0, knocks: 0, i: 0, wait: .3, ghost, members: new Set(), done: false, end: {}, name: res.name };
  res.steps.forEach((st, n) => play.end[st.i] = n);
  for (const v of all) { v.state = 'ride'; v.ghost = ghost; v.play = play; treeG.remove(v.group); v.group.position.sub(c); g.add(v.group); }
  for (const v of all) if (!views.includes(v)) { emitBits(v.pos, 2, petalMat(v.L.color), .1); v.remove(); }        // buds go back unopened
  views.forEach((v, i) => { if (v.fruit && !res.on.has(i)) { v.skin(WASTE); release(v, play); v.waste = true; } });
  bv.grown = s; bv.shape(Math.ceil(s / STEPL)); bv.rebuild(); bv.makePads(s);
  plays.push(play); rush = false;
  if (AC) { const grid = STEP_T, now = AC.currentTime; play.wait = .22 + (grid - ((now + .22 - nextBarTime) % grid + grid) % grid); }
  voice('snip', SCALE[CHORDS[chordIdx].start + 4], .9); emitBits(c, 7);
  if (views.some(v => v.fruit)) showChain(play); updateHud(); return true;
}
const WASTE = toon({ color: 0x9a93a4, emissive: 0x2a2436 });
function release(v, play) {
  if (v.state === 'ride') { const g = v.ghost.group; v.pos.set(0, v.off, .03).add(v.group.position).applyQuaternion(g.quaternion).add(g.position); g.remove(v.group); v.vel.copy(v.ghost.vel); }
  else { treeG.remove(v.group); v.vel.set(0, -.3, 0); }
  world.add(v.group); v.group.position.copy(v.pos); v.group.rotation.set(0, 0, 0); v.body.position.set(0, 0, 0); if (v.stem) v.stem.position.y = 0; v.budM.visible = false; v.body.scale.setScalar(1);
  setDim(v.group, false); v.state = 'fall'; v.play = play; v.life = 0; v.rest = 0; play.members.add(v); falling.push(v);
  v.ignore = new Set(hangingFruit().filter(h => h.pos.distanceTo(v.pos) < (h.r + v.r) * 1.25)); itemViews.delete(v.it.id);
}
const RISE = i => { const c = CHORDS[chordIdx].start + i; return c < SCALE.length ? SCALE[c] : SCALE[SCALE.length - 1 - (c % 3)]; };
function worldPos(v) { return v.state === 'ride' ? v.pos.set(0, v.off, .03).add(v.group.position).applyQuaternion(v.ghost.group.quaternion).add(v.ghost.group.position) : v.pos; }
function stepChain(p) {
  const st = p.res.steps[p.i], v = p.views[st.i], pos = worldPos(v), n = p.i++;
  p.value = st.value; p.mult = st.mult; v.flash = 1; v.skin(v.L.hi);
  if (st.type === 'fruit') { voice(v.L.voice, RISE(n), .95); if (n > 5) voice('piano', RISE(n) - 12, .4); emitMotes(pos, v.L.color, 7); }
  else if (st.type === 'flower') { voice('chime', RISE(n), .8); voice('bell', RISE(n) - 12, .45); emitBits(pos, 9, petalMat(v.L.petal), .16, 1); emitMotes(pos, v.L.petal, 12, 1.4); }
  else { pulseRelic(st.tag); voice('celesta', RISE(n), .6); emitMotes(pos, 0xfff0c0, 6); }
  if (p.end[st.i] === n) { if (v.fruit) release(v, p); else { emitBits(pos, 8, petalMat(v.L.petal), .2, 1.2); v.remove(); } }
  heat = Math.max(heat, clamp(Math.log2(Math.max(1, p.mult)) / 7, 0, 1)); showChain(p, st.type !== 'fruit');
}
function updatePlays(rdt) {
  for (const p of [...plays]) {
    if (p.cut && p.i < p.res.steps.length) { p.wait -= rdt; if (p.wait <= 0) { stepChain(p); p.wait += STEP_T * (rush ? .45 : 1); if (p.wait < 0) p.wait = 0; } continue; }
    if (p.ghost && p.ghost.ride) { p.ghost.ride = false; for (const v of p.views) if (v.state === 'ride') { emitBits(worldPos(v), 6, petalMat(v.L.petal), .2, .6); v.remove(); } }   // flowers that did nothing still scatter
    if ([...p.members].some(v => !v.landed)) continue;
    if ((p.tail = (p.tail === undefined ? (p.cut ? .25 : .05) : p.tail) - rdt) > 0) continue;
    finishPlay(p);
  }
}
const playTotal = p => p.value * (p.mult + p.knocks);
function finishPlay(p) {
  plays.splice(plays.indexOf(p), 1); const total = playTotal(p);
  if (total > 0) {
    harvest += total; stats.best = Math.max(stats.best, total); showTotal(total);
    const share = total / offering, ch = CHORDS[chordIdx];
    if (p.cut) { [0, 2].forEach(i => voice('bell', ch.pad[i] + 12, .4)); }
    if (share > .25 && p.cut) { slowPulse = .5; heat = 1; ch.arp.forEach((m, i) => voice('piano', m, .5, AC ? AC.currentTime + i * .07 : 0)); for (let i = 0; i < 26; i++) emitBits(new V3((fxRand() - .5) * 3, 4 + fxRand() * 2.6, .5), 1, petalMat([0xffd6e8, 0xfff0b8, 0xffffff][i % 3]), .3); }
    if (share > .6 && p.cut) { voice('thud', ch.pad[0], 1); ch.pad.forEach(m => voice('bell', m + 12, .5)); }
  } else hideChain();
  if (p.cut) { board.breathe(); sync(); }
  updateHud();
  if (plays.length || phase !== 'play') return;
  if (harvest >= offering) seasonWon(); else if (prunesLeft <= 0) gameOver();
}
function discard(v) {
  if (phase !== 'play') return;
  if (discardsLeft <= 0) { toast('No discards left this season'); return; }
  discardsLeft--; endAim();
  const play = { cut: false, views: [v], value: SEEDS[v.k].value || 0, mult: 1, knocks: 0, members: new Set(), res: { steps: [] }, i: 0 }; plays.push(play);
  board.discard(v.it);
  if (v.fruit) release(v, play); else { emitBits(v.pos, 14, petalMat(v.L.petal), .2, 1); v.remove(); }
  voice(v.L.voice || 'chime', SCALE[CHORDS[chordIdx].start + 2], .5); sync(); updateHud();
}

/* ---------- physics: fruit fall, bounce off wood and knock ripe fruit loose ---------- */
const G = 8.5, STEP = 1 / 120, KNOCK = 1.6, _n = new V3(), _d = new V3(), _w = new V3(), _c = new V3();
function closest(p, a, b) { _d.copy(b).sub(a); const t = clamp(_w.copy(p).sub(a).dot(_d) / (_d.lengthSq() || 1), 0, 1); return _c.copy(a).addScaledVector(_d, t); }
function push(f, rr, bounce) { const d2 = f.pos.distanceToSquared(_c); if (d2 >= rr * rr) return; const d = Math.sqrt(d2) || 1e-4; _n.copy(f.pos).sub(_c).multiplyScalar(1 / d); f.pos.copy(_c).addScaledVector(_n, rr); const vn = f.vel.dot(_n); if (vn < 0) f.vel.addScaledVector(_n, -(1 + bounce) * vn); }
function physics(dt) {
  for (const f of falling) {
    if (f.state !== 'fall') continue;
    f.vel.y -= G * dt; f.vel.x *= 1 - 1.6 * dt; f.vel.z *= 1 - 1.6 * dt; f.pos.addScaledVector(f.vel, dt);
    if (!f.landed) {
      for (const bv of branchViews.values()) { if (bv.b.gone || (f.pos.x * bv.side < -.3)) continue; const n = Math.min(bv.pts.length - 1, Math.floor(bv.grown / STEPL)); for (let i = 0; i + 3 <= n; i += 3) { closest(f.pos, bv.pts[i], bv.pts[i + 3]); push(f, f.r + .045, .25); } }
      for (const h of hangingFruit()) {
        const rr = f.r + h.r; if (f.pos.distanceToSquared(h.pos) >= rr * rr) continue;
        _n.copy(h.pos).sub(f.pos).normalize(); const vn = f.vel.dot(_n);
        if (f.ignore.has(h) || vn < KNOCK) { _c.copy(h.pos); push(f, rr, .25); h.flash = .5; continue; }
        board.lose(h.it); release(h, f.play); h.vel.set(_n.x * .5, Math.min(-.4, f.vel.y * .45), _n.z * .5); h.knocked = true; f.vel.multiplyScalar(.6);
        const p = f.play, kin = h.k === f.k || (relics.includes('redribbon') && [h.k, f.k].every(k => k === 'cherry' || k === 'apple')); f.flash = h.flash = 1; slowPulse = Math.max(slowPulse, .3);
        if (kin && p.value) { p.knocks++; showChain(p, true); emitMotes(h.pos, 0xffe08a, 14); voice('bell', RISE(p.i + p.knocks), .6); } else voice('chime', RISE(p.i), .4);
      }
    }
    if (f.pos.y < f.r) { f.pos.y = f.r; if (!f.landed) { f.landed = true; emitMotes(f.pos, f.waste || f.knocked ? 0x9a90a8 : f.L.color, f.waste || f.knocked ? 3 : 12); voice(f.waste ? 'thud' : f.L.voice, SCALE[CHORDS[chordIdx].start + (falling.indexOf(f) % 3)], .3); } if (f.vel.y < -1.2) f.vel.y *= -.25; else f.vel.y = 0; f.vel.x *= 1 - 3 * dt; f.vel.z *= 1 - 3 * dt; }
  }
  for (let i = 0; i < falling.length; i++) for (let j = i + 1; j < falling.length; j++) {
    const a = falling[i], b = falling[j], rr = a.r + b.r; if (a.state !== 'fall' || b.state !== 'fall') continue; const d2 = a.pos.distanceToSquared(b.pos); if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2) || 1e-4; _n.copy(b.pos).sub(a.pos).multiplyScalar(1 / d); const m = a.L.mass + b.L.mass; a.pos.addScaledVector(_n, -(rr - d) * b.L.mass / m); b.pos.addScaledVector(_n, (rr - d) * a.L.mass / m);
    const rel = _w.copy(a.vel).sub(b.vel).dot(_n); if (rel > 0) { const j2 = 1.2 * rel / (1 / a.L.mass + 1 / b.L.mass); a.vel.addScaledVector(_n, -j2 / a.L.mass); b.vel.addScaledVector(_n, j2 / b.L.mass); }
  }
}
function updateFalling(dt, rdt) {
  for (const f of [...falling]) {
    f.life += rdt; f.group.position.copy(f.pos); f.group.rotation.z -= f.vel.x * dt * 3; f.group.rotation.x += f.vel.z * dt * 3;
    if (f.flash > 0) { f.flash -= rdt * 1.5; if (!f.waste) f.skin(f.flash > .05 ? f.L.hi : f.L.mat); }
    if (f.state === 'fall') { if (f.landed && f.vel.lengthSq() < .06) f.rest += rdt; if (f.rest > .4 || f.life > 7) { f.landed = true; f.state = 'melt'; f.life = 0; } }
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

/* ---------- aiming: choose a branch, then slide along it ---------- */
const _v = new V3(), TIP = 46, FLICK = 750, HOLD_MS = 160, ARM_MS = 110, ACROSS = .5, STEADY = 380;
function toScreen(p, o = {}) { _v.copy(p).applyMatrix4(world.matrixWorld).project(camera); o.x = (_v.x * .5 + .5) * W(); o.y = (-_v.y * .5 + .5) * H(); o.z = _v.z; return o; }
const depthOf = p => _v.copy(p).applyMatrix4(world.matrixWorld).distanceTo(camera.position);
function nearOn(bv, tip) {                                     // nearest place on the wood, and nearest thing on the branch
  let line = 1e9, s = 0, any = 1e9; const q = {}, P = new V3();
  for (let u = .16; u <= bv.grown; u += STEPL) { toScreen(bv.at(u, P), q); const d = Math.hypot(q.x - tip.x, q.y - tip.y); if (d < line) { line = d; s = u; } }
  for (const v of itemViews.values()) if (v.bv === bv && v.state === 'hang' && v.pop > .5) { toScreen(v.pos, q); any = Math.min(any, Math.max(0, Math.hypot(q.x - tip.x, q.y - tip.y) - 9)); }
  return { bv, line, s, d: Math.min(line, any) };
}
function aimAt(tip, keep, drag) {
  world.updateMatrixWorld(); camera.updateMatrixWorld();
  const list = [...branchViews.values()].filter(v => !v.b.gone && v.b.spots.some(Boolean)).map(v => nearOn(v, tip)); let pick = null;
  const held = keep && list.find(o => o.bv === keep); if (held && held.d < 58) pick = held;
  else {
    const near = list.filter(o => o.d < 46); if (!near.length) return null;
    for (const o of near) { o.score = o.d; if (drag) { const a = toScreen(o.bv.at(Math.max(.1, o.s - .1))), b = toScreen(o.bv.at(o.s + .1)), l = Math.hypot(b.x - a.x, b.y - a.y) || 1; if (Math.abs(((b.x - a.x) * drag.x + (b.y - a.y) * drag.y) / l) > .92) o.score -= 8; } }
    near.sort((a, b) => a.score - b.score); pick = near[0];
    for (const o of near) if (o.score < near[0].score + 14 && depthOf(o.bv.at(o.s)) < depthOf(pick.bv.at(pick.s)) - .12) pick = o;      // the branch in front wins
  }
  const b = pick.bv.b; let last = -1; b.spots.forEach((x, i) => { if (x) last = i; });
  const s = clamp(pick.s, .2, spotS(last) - .06); let from = 0; while (from < last && spotS(from) < s) from++;
  const A = toScreen(pick.bv.at(Math.max(0, s - .06))), B = toScreen(pick.bv.at(s + .06)), C = toScreen(pick.bv.at(s));
  const items = ripeBeyond(b, from), res = scoreCut(items.map(i => i.k), relicSet());
  return { bv: pick.bv, s, from, x: C.x, y: C.y, dir: Math.atan2(B.y - A.y, B.x - A.x), items, res };
}
const pointers = new Map(); let pointerId = null, mode = null, downAt = 0, startPt = null, lastX = 0, lastY = 0, samples = [], trace = [], aimHist = [], aim = null, aimSince = 0, slash = null, pinch = null, lit = [];
const isArmed = () => !!aim && performance.now() - aimSince >= ARM_MS;
function clearLit() { for (const v of lit) if (v.state !== 'gone') { v.skin(v.waste ? WASTE : v.L.mat); if (v.state === 'hang') v.group.scale.setScalar(1); } lit = []; }
function setAim(a, t) {
  if (!a || !aim || a.bv !== aim.bv) { aimSince = performance.now(); dimOthers(a && a.bv); }
  clearLit(); aim = a;
  if (a) {
    const used = new Set(a.res.steps.map(s => s.i));
    a.items.forEach((it, i) => { const v = itemViews.get(it.id); if (!v) return; lit.push(v); const on = used.has(i) || a.res.on.has(i); v.skin(on ? v.L.hi : v.fruit ? WASTE : v.L.mat); if (on) v.group.scale.setScalar(1.1); });
    const own = new Set(a.items.map(i => i.id)); a.drops = a.items.map((it, i) => ({ v: itemViews.get(it.id), i })).filter(o => o.v && o.v.fruit).map(o => ({ v: o.v, hit: predict(o.v, own) }));
    aimHist.push({ aim: a, t, armed: isArmed() }); if (aimHist.length > 40) aimHist.shift();
  }
}
function predict(v, own) { let best = null; for (const h of hangingFruit()) if (!own.has(h.it.id) && h.pos.y < v.pos.y - .05 && Math.hypot(h.pos.x - v.pos.x, h.pos.z - v.pos.z) < (v.r + h.r) * .92 && (!best || h.pos.y > best.pos.y)) best = h; return best; }
function endAim() { if (!aim && !lit.length) return; clearLit(); aim = null; dimOthers(null); }
const dragDir = () => { const n = trace.length; if (n < 3) return null; const a = trace[Math.max(0, n - 8)], b = trace[n - 1], l = Math.hypot(b.x - a.x, b.y - a.y); return l > 18 ? { x: (b.x - a.x) / l, y: (b.y - a.y) / l } : null; };
const canAim = () => phase === 'play' && !cutting() && prunesLeft > 0;
function enterAim(x, y, t) { if (!canAim()) { mode = 'wait'; return; } mode = 'aim'; setAim(aimAt({ x, y: y - TIP }, null, dragDir()), t); }
function peak() { if (samples.length < 2) return { v: 0, dx: 0, dy: 0 }; const now = samples[samples.length - 1].t; samples = samples.filter(s => now - s.t <= 150); let v = 0; for (let i = 1; i < samples.length; i++) { const a = samples[i - 1], b = samples[i]; v = Math.max(v, Math.hypot(b.x - a.x, b.y - a.y) / Math.max(6, b.t - a.t) * 1000); } const a = samples[0], b = samples[samples.length - 1]; return { v, dx: b.x - a.x, dy: b.y - a.y }; }
const ray = new THREE.Raycaster(), cast = (x, y, o) => { ray.setFromCamera({ x: x / W() * 2 - 1, y: -(y / H()) * 2 + 1 }, camera); return ray.intersectObjects(o, false)[0]; };
canvas.addEventListener('pointerdown', e => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic touch */ } zoomIdle = 0;
  if (pointers.size === 2) { endAim(); mode = 'pinch'; pointerId = null; const [a, b] = [...pointers.values()]; pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y), z0: zoom }; const p = new V3(); ray.setFromCamera({ x: (a.x + b.x) / W() - 1, y: -(a.y + b.y) / H() + 1 }, camera); if (ray.ray.intersectPlane(new THREE.Plane(new V3(0, 0, 1), 0), p)) focus.set(clamp(p.x, -2, 2), clamp(p.y, 1, 6.4), 0); return; }
  if (pointerId !== null || pointers.size > 2) return;
  pointerId = e.pointerId; startPt = { x: e.clientX, y: e.clientY }; downAt = performance.now(); lastX = e.clientX; lastY = e.clientY; samples = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }]; trace = [samples[0]]; aimHist = [];
  mode = (canAim() && aimAt({ x: e.clientX, y: e.clientY - TIP })) ? 'pending' : cast(e.clientX, e.clientY, [ground, trunkMesh]) || !canAim() ? 'turnish' : 'pending';
});
canvas.addEventListener('pointermove', e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (mode === 'pinch' && pinch && pointers.size === 2) { const [a, b] = [...pointers.values()]; zoom = clamp(pinch.z0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0, 1, ZOOM_MAX); zoomIdle = 0; return; }
  if (e.pointerId !== pointerId) return;
  if (mode === 'turnish' && Math.hypot(e.clientX - startPt.x, e.clientY - startPt.y) > 6) mode = 'turn';
  if (mode === 'turn') { const dx = e.clientX - lastX, dy = e.clientY - lastY, edge = Math.max(0, Math.abs(turn) - TURN_MAX * .8) / (TURN_MAX * .4), k = turn * dx > 0 ? Math.max(0, 1 - edge) : 1; turn = clamp(turn + dx * .008 * k, -TURN_MAX, TURN_MAX); turnVel = dx * .008 * k; camTilt = clamp(camTilt + dy * .0025, TILT_MIN, TILT_MAX); lastX = e.clientX; lastY = e.clientY; $('turnHint').style.opacity = 0; return; }
  const prev = samples[samples.length - 1], step = prev ? Math.hypot(e.clientX - prev.x, e.clientY - prev.y) : 0;
  samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp }); trace.push(samples[samples.length - 1]); if (trace.length > 60) trace.shift();
  if (mode === 'pending' && Math.hypot(e.clientX - startPt.x, e.clientY - startPt.y) > 8) enterAim(e.clientX, e.clientY, e.timeStamp);
  if (mode !== 'aim') return;
  const sp = peak(); if (sp.v > FLICK || step > 70) { tryFlick(step > 70 && sp.v <= FLICK ? { v: sp.v, dx: e.clientX - prev.x, dy: e.clientY - prev.y } : sp); return; }
  if (sp.v < STEADY && step < 20) setAim(aimAt({ x: e.clientX, y: e.clientY - TIP }, aim && aim.bv, dragDir()), e.timeStamp);
});
function flickStart() { let i = trace.length - 1; while (i > 0) { const a = trace[i - 1], b = trace[i]; if (Math.hypot(b.x - a.x, b.y - a.y) / Math.max(4, b.t - a.t) * 1000 < 250) break; i--; } return trace[Math.max(0, i - 1)].t; }
function tryFlick(sp) {
  const t0 = flickStart(); let en = null; for (let k = aimHist.length - 1; k >= 0; k--) if (aimHist[k].t <= t0) { en = aimHist[k]; break; }
  const a = en ? en.aim : aim, armed = en ? en.armed || isArmed() : isArmed(), l = Math.hypot(sp.dx, sp.dy) || 1, ux = sp.dx / l, uy = sp.dy / l, across = a ? Math.abs(Math.cos(a.dir) * uy - Math.sin(a.dir) * ux) : 0;
  endAim(); mode = 'done'; if (!a || !armed) return; if (across < ACROSS) { toast('Flick across the branch to cut'); return; }
  slash = { x0: a.x - ux * 80, y0: a.y - uy * 80, x1: a.x + ux * 80, y1: a.y + uy * 80, t: 1 }; performCut(a);
}
function endPointer(e, cancelled) {
  pointers.delete(e.pointerId); if (mode === 'pinch') { if (!pointers.size) { mode = null; pinch = null; } return; } if (e.pointerId !== pointerId) return; pointerId = null;
  const tap = !cancelled && performance.now() - downAt < 400 && Math.hypot(e.clientX - startPt.x, e.clientY - startPt.y) <= 8;
  if (mode === 'aim') { samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp }); trace.push(samples[samples.length - 1]); const sp = peak(); if (!cancelled && sp.v > FLICK && aim) tryFlick(sp); else endAim(); }
  else if (tap && cutting()) rush = true;                      // a tap hurries a chain along
  else if (tap && (mode === 'pending' || mode === 'turnish')) { let best = 30, f = null; const q = {}; world.updateMatrixWorld(); for (const v of itemViews.values()) if (v.state === 'hang' && v.it.ripe && v.ripe > .8) { toScreen(v.pos, q); const d = Math.hypot(q.x - e.clientX, q.y - e.clientY); if (d < best) { best = d; f = v; } } if (f) discard(f); }
  mode = null;
}
canvas.addEventListener('pointerup', e => endPointer(e, false)); canvas.addEventListener('pointercancel', e => endPointer(e, true));

function drawOverlay() {
  tctx.clearRect(0, 0, W(), H()); tctx.lineCap = tctx.lineJoin = 'round'; const q = {}, r = {};
  if (mode === 'aim' && aim) {
    const armed = isArmed();
    tctx.beginPath(); for (let s = aim.s; s <= aim.bv.grown; s += STEPL) { toScreen(aim.bv.at(s), q); s === aim.s ? tctx.moveTo(q.x, q.y) : tctx.lineTo(q.x, q.y); }
    tctx.strokeStyle = armed ? 'rgba(255,226,150,.5)' : 'rgba(255,244,214,.28)'; tctx.lineWidth = 9; tctx.stroke(); tctx.strokeStyle = armed ? 'rgba(255,238,180,.95)' : 'rgba(255,244,214,.6)'; tctx.lineWidth = 2; tctx.stroke();
    for (const { v, hit } of aim.drops) { toScreen(v.pos, q); if (hit) toScreen(hit.pos, r); else toScreen(_w.set(v.pos.x, 0, v.pos.z), r); tctx.setLineDash([2, 6]); tctx.lineWidth = 1.2; tctx.strokeStyle = 'rgba(255,250,235,.4)'; tctx.beginPath(); tctx.moveTo(q.x, q.y + 16); tctx.lineTo(r.x, r.y - (hit ? 16 : 0)); tctx.stroke(); tctx.setLineDash([]); if (hit) { tctx.strokeStyle = hit.k === v.k ? 'rgba(255,214,120,1)' : 'rgba(255,250,235,.5)'; tctx.lineWidth = hit.k === v.k ? 2.5 : 1.2; tctx.beginPath(); tctx.arc(r.x, r.y, 19, 0, 6.29); tctx.stroke(); } }
    const nx = -Math.sin(aim.dir), ny = Math.cos(aim.dir); tctx.strokeStyle = '#fff6da'; tctx.lineWidth = 3; tctx.beginPath(); tctx.moveTo(aim.x - nx * 13, aim.y - ny * 13); tctx.lineTo(aim.x + nx * 13, aim.y + ny * 13); tctx.stroke();
    if (armed) { tctx.strokeStyle = 'rgba(255,226,140,.95)'; tctx.lineWidth = 2; tctx.beginPath(); tctx.arc(aim.x, aim.y, 18, 0, 6.29); tctx.stroke(); }
  }
  if (slash && slash.t > 0) for (const [w, a] of [[14, .25], [2.5, .95]]) { tctx.strokeStyle = `rgba(255,248,226,${a * slash.t})`; tctx.lineWidth = w; tctx.beginPath(); tctx.moveTo(slash.x0, slash.y0); tctx.lineTo(slash.x1, slash.y1); tctx.stroke(); }
}

/* ---------- readouts ---------- */
let heat = 0, chainTimer = null;
const bump = el => { if (el.animate) el.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' }); };
function showChain(p, multChanged) { clearTimeout(chainTimer); $('chain').className = 'on'; $('chVal').textContent = fmt(p.value); $('chX').textContent = '×'; $('chMult').textContent = fmt(p.mult + p.knocks); bump($(multChanged ? 'chMult' : 'chVal')); }
function showTotal(n) { clearTimeout(chainTimer); $('chain').className = 'on total'; $('chVal').textContent = '+' + fmt(n); $('chX').textContent = ''; $('chMult').textContent = ''; bump($('chVal')); chainTimer = setTimeout(hideChain, 1500); }
function hideChain() { $('chain').className = ''; }
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
function pulseRelic(k) { const el = document.querySelector(`#relics [data-relic="${k}"]`); if (el) { el.classList.remove('fire'); void el.offsetWidth; el.classList.add('fire'); } }
function updateHud() {
  $('coinsHud').textContent = `${coins} coin${coins === 1 ? '' : 's'}`; $('satchelN').textContent = board.bag.length;
  const dots = (id, n, max) => $(id).innerHTML = Array.from({ length: Math.max(n, max) }, (_, i) => `<i class="${i < n ? '' : 'used'}"></i>`).join('');
  dots('notches', prunesLeft, TUNE.prunes); dots('pips', discardsLeft, TUNE.discards);
  $('seasonHud').textContent = `${PALETTES[(season - 1) % 4].name}, year ${Math.ceil(season / 4)}`;
  $('relics').innerHTML = relics.map(k => `<span class="tg" data-relic="${k}" aria-label="${RELICS[k].name}">${RELICS[k].g}</span>`).join('');
}
function updateJar(dt) { shownHarvest += (harvest - shownHarvest) * Math.min(1, dt * 5); if (Math.abs(harvest - shownHarvest) < .6) shownHarvest = harvest; const t = `${fmt(shownHarvest)} / ${fmt(offering)}`; if ($('coinText').textContent !== t) { $('coinText').textContent = t; const f = clamp(shownHarvest / offering, 0, 1); $('jarFill').setAttribute('y', 36 - 30 * f); $('jarFill').setAttribute('height', 30 * f); } heat = Math.max(0, heat - dt * (cutting() ? .12 : .6)); $('glow').style.opacity = (heat * .85).toFixed(3); }
let tipTimer = null;
$('relics').addEventListener('pointerdown', e => { const t = e.target.closest('[data-relic]'); if (!t) return; e.stopPropagation(); const k = t.dataset.relic, tip = $('tip'), r = t.getBoundingClientRect(); tip.innerHTML = `<b>${RELICS[k].name}</b>${RELICS[k].text}`; tip.style.left = clamp(r.left - 120, 12, W() - 230) + 'px'; tip.style.top = r.bottom + 8 + 'px'; tip.classList.add('on'); });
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
  season = n; offering = offeringFor(n); harvest = shownHarvest = 0; prunesLeft = TUNE.prunes; discardsLeft = TUNE.discards; phase = 'play'; board.ripenAll(); sync(); applyPalette(n);
  updateHud(); $('coinText').textContent = ''; toast(n > 1 ? `${PALETTES[(n - 1) % 4].name}. The spirit asks for ${fmt(offering)}` : `The spirit asks for ${fmt(offering)}`);
}
function newRun() {
  runSeed = (runSeed * 31 + 17) % 1000003; relics = []; coins = 0; stats = { best: 0 }; plays = []; shop = null; endAim(); clearViews(); hideChain(); heat = 0; turn = turnVel = 0; camTilt = 0;
  buildTrunk(runSeed); board = new Board(runSeed, startDeck()); sync(true); for (const id of ['over', 'shop', 'satchel']) $(id).classList.remove('on'); startSeason(1);
}
function gameOver() { phase = 'over'; $('overText').textContent = `You reached ${PALETTES[(season - 1) % 4].name.toLowerCase()} of year ${Math.ceil(season / 4)}, short of the offering by ${fmt(offering - harvest)}. Your best cut was worth ${fmt(stats.best)}.`; setTimeout(() => phase === 'over' && $('over').classList.add('on'), 900); }
function seasonWon() {
  phase = 'won'; const pay = { base: season % 4 ? TUNE.basePay : TUNE.winterPay, unused: prunesLeft, interest: Math.min(TUNE.interestCap, Math.floor(coins / 5)) }; coins += pay.base + pay.unused + pay.interest; updateHud();
  const j = $('jar'); j.classList.remove('paid'); void j.getBoundingClientRect(); j.classList.add('paid'); if (AC) CHORDS[chordIdx].arp.slice(0, 4).forEach((m, i) => voice('bell', m + 12, .5, AC.currentTime + i * .1));
  setTimeout(() => phase === 'won' && openShop(pay), 1500);
}
const rnd = () => shop.R();
function openShop(pay) {
  const R = mulberry32(runSeed + season * 977); shop = { R, pay, packets: ['orchard', 'mixed', 'wild'].map(t => rollPacket(t, R)), packetDone: null, gift: null, giftDone: false, freeCompost: true, compostPrice: TUNE.compostPrice, reroll: TUNE.rerollPrice };
  const left = Object.keys(RELICS).filter(k => !relics.includes(k)); if (season % 4 === 1 && left.length && relics.length < TUNE.relicSlots) shop.gift = left.slice(0, 3);
  rollCart(); phase = 'shop'; renderShop(); $('shop').classList.add('on'); $('shop').scrollTop = 0;
}
function rollCart() { const left = Object.keys(RELICS).filter(k => !relics.includes(k)); shop.relic = left.length ? left[Math.floor(rnd() * left.length)] : null; shop.extra = rollPacket(['orchard', 'mixed', 'wild'][Math.floor(rnd() * 3)], shop.R); shop.extraSold = false; }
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
  const D = counts(board.deck()), price = s.freeCompost ? 0 : s.compostPrice;
  h += `<h3>Compost a seed <span>${s.freeCompost ? 'one free, gone for good' : price + ' coins for another'}</span></h3><div class="chips">${Object.keys(SEEDS).filter(k => D[k]).map(k => `<button class="chip" aria-label="Compost one ${SEEDS[k].name}" ${act('compost:' + k, coins < price || board.deck().length < 2)}>${img(k)}<b>${D[k]}</b></button>`).join('')}</div>`;
  h += `<h3>The cart</h3><div class="stack">`;
  if (s.relic && !relics.includes(s.relic)) h += `<button class="row" ${act('relic', coins < RELICS[s.relic].price || relics.length >= TUNE.relicSlots)}><span class="tg">${RELICS[s.relic].g}</span><span><b>${RELICS[s.relic].name}</b>${RELICS[s.relic].text}</span><em>${RELICS[s.relic].price}</em></button>`;
  h += s.extraSold ? '<p class="note">Packet planted.</p>' : `<button class="row packet" ${act('extra', coins < TUNE.packetPrice)}><span class="seeds">${s.extra.seeds.map(k => img(k)).join('')}</span><span><b>${PACKETS[s.extra.type].name}</b>${packetText(s.extra)}${packetRules(s.extra)}</span><em>${TUNE.packetPrice}</em></button>`;
  h += `<button class="skip" ${act('reroll', coins < s.reroll)}>New stock for ${s.reroll} coins</button></div>`;
  if (relics.length) h += `<h3>Your relics <span>drag one to the salesman to sell it for half</span></h3><div class="stack">${relics.map(k => `<div class="row own" data-own="${k}"><span class="tg">${RELICS[k].g}</span><span><b>${RELICS[k].name}</b>${RELICS[k].text}</span><em>${Math.floor(RELICS[k].price / 2)}</em></div>`).join('')}</div>`;
  $('shelf').innerHTML = h;
  $('nextSeason').textContent = s.packetDone === null ? 'Choose a packet or skip' : s.gift && !s.giftDone ? 'Choose a relic first' : `On to ${PALETTES[season % 4].name.toLowerCase()}`; $('nextSeason').disabled = s.packetDone === null || (s.gift && !s.giftDone);
}
function shopAct(a) {
  const [n, x] = a.split(':'), s = shop; if (!s) return; const spend = c => { if (coins < c) return false; coins -= c; return true; };
  if (n === 'gift' && !s.giftDone) { relics.push(x); s.giftDone = x; if (s.relic === x) { const left = Object.keys(RELICS).filter(k => !relics.includes(k)); s.relic = left.length ? left[Math.floor(rnd() * left.length)] : null; } voice('bell', SCALE[5], .6); }
  else if (n === 'packet' && s.packetDone === null) { s.packetDone = +x; plant(s.packets[+x]); }
  else if (n === 'skip') s.packetDone = -1;
  else if (n === 'compost') { const c = s.freeCompost ? 0 : s.compostPrice; if (board.deck().length > 1 && spend(c)) { if (c) s.compostPrice++; s.freeCompost = false; const it = board.compost(x), v = it && it.id && itemViews.get(it.id); if (v) v.remove(); voice('thud', SCALE[4], .6); } }
  else if (n === 'relic' && s.relic && !relics.includes(s.relic) && relics.length < TUNE.relicSlots && spend(RELICS[s.relic].price)) { relics.push(s.relic); voice('bell', SCALE[5], .6); }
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

/* ---------- loop ---------- */
let last = performance.now(), acc = 0, ts = 1, clockT = 0;
function loop(now) {
  const rdt = Math.min(.05, (now - last) / 1000); last = now;
  if (mode === 'pending' && now - downAt > HOLD_MS && startPt) enterAim(startPt.x, startPt.y, samples.length ? samples[samples.length - 1].t : 0);
  slowPulse = Math.max(0, slowPulse - rdt); ts += ((mode === 'aim' ? .3 : slowPulse > 0 ? .4 : 1) - ts) * Math.min(1, rdt * 10); const dt = rdt * ts; clockT += rdt; acc += dt;
  let n = 0; while (acc >= STEP && n++ < 12) { physics(STEP); acc -= STEP; }
  if (mode !== 'turn') { turn = clamp(turn + turnVel, -TURN_MAX, TURN_MAX); turnVel *= .9; }
  world.rotation.y = turn; crown.rotation.y = -turn * .85; for (const m of crown.children) m.rotation.z = Math.sin(clockT * .5 + m.userData.ph) * .02;
  if (!pointers.size && zoom > 1 && (zoomIdle += rdt) > 4) zoom = Math.max(1, zoom - rdt * .8);
  placeCamera(); if (slash) slash.t -= rdt * 2.5;
  for (const v of [...branchViews.values()]) v.update(rdt, clockT);
  for (const v of itemViews.values()) if (v.state === 'hang') v.update(rdt, clockT);
  updatePlays(rdt); updateFalling(dt, rdt); updateFx(rdt, clockT); updateJar(rdt); drawOverlay(); renderer.render(scene, camera); requestAnimationFrame(loop);
}
drawIcons(); resize(); newRun(); requestAnimationFrame(loop);
window.__orchard = { get board() { return board; }, get views() { return itemViews; }, get branches() { return branchViews; }, get plays() { return plays; }, get falling() { return falling; }, get relics() { return relics; }, set relics(r) { relics = r; updateHud(); }, get shop() { return shop; }, world, info: renderer.info, aimAt, performCut, discard, toScreen, spotS, scoreCut, shopAct, closeShop, newRun, sync, applyPalette, startSeason, setCoins(n) { coins = n; updateHud(); }, setTurn(a) { turn = a; world.rotation.y = a; world.updateMatrixWorld(true); }, clearBoard() { clearViews(); }, ripe() { return hangingFruit().length; },
  get state() { return { season, offering, harvest, prunesLeft, discardsLeft, coins, phase, mode, best: stats.best, aim: aim && { b: aim.bv.b.id, from: aim.from, total: aim.res.total }, armed: isArmed() }; } };
