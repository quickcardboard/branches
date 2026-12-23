/* ---------- basics, renderer, camera ---------- */
const V3 = THREE.Vector3, UP = new V3(0, 1, 0), $ = id => document.getElementById(id);
const W = () => window.innerWidth, H = () => window.innerHeight;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
const easeOut = x => 1 - Math.pow(1 - x, 3), smooth = x => x * x * (3 - 2 * x);
const backOut = x => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);
const fxRand = mulberry32(99);
const canvas = $('stage'), trail = $('trail'), tctx = trail.getContext('2d');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x8a7aa6, 18, 40);
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
scene.add(new THREE.HemisphereLight(0xfff0e0, 0x5a4a78, 0.5));
const sun = new THREE.DirectionalLight(0xfff0d6, 0.56); sun.position.set(-4, 7, 7); scene.add(sun);
const rim = new THREE.DirectionalLight(0xffb48a, 0.2); rim.position.set(5, 2, -4); scene.add(rim);

let camTilt = 0, zoom = 1, zoomIdle = 0, camDist = 16, fitY = 3.4, turn = 0, turnVel = 0;
const focus = new V3(0, 3.4, 0), lookAt = new V3();
const TILT_MIN = -0.05, TILT_MAX = 0.28, BASE_EL = 0.05, ZOOM_MAX = 2.2, TURN_MAX = Math.PI / 3;
const REACH = 1.92, TOP = 6.95, BOTTOM = -0.55;      // the crown is built to fill exactly this frame
function resize() {
  const w = W(), h = H(), dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  trail.width = w * dpr; trail.height = h * dpr; tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), hud = 104 / h;          // keep the crown below the top strip
  const span = (TOP - BOTTOM) / (1 - hud);
  camDist = Math.max(span / 2 / t, REACH / (t * camera.aspect));
  const half = camDist * t; fitY = Math.max(BOTTOM + half, TOP + 2 * half * hud - half);
  fitY = lerp(BOTTOM + half, fitY, 0.6);
  placeCamera();
}
function placeCamera() {
  const el = BASE_EL + camTilt, d = camDist / zoom;
  lookAt.set(0, fitY, 0).lerp(focus, 1 - 1 / zoom);
  camera.position.set(lookAt.x, lookAt.y + Math.sin(el) * d, lookAt.z + Math.cos(el) * d);
  camera.lookAt(lookAt); camera.updateMatrixWorld();
}
window.addEventListener('resize', resize);

/* ---------- painted materials ---------- */
const GRAD = (() => {
  const c = document.createElement('canvas'); c.width = 4; c.height = 1; const g = c.getContext('2d');
  [128, 184, 228, 255].forEach((v, i) => { g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i, 0, 1, 1); });
  const t = new THREE.CanvasTexture(c); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; return t;
})();
function paintTex(base, tones, w, h, n, vertical) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    g.globalAlpha = 0.12 + fxRand() * 0.22; g.fillStyle = tones[Math.floor(fxRand() * tones.length)];
    const x = fxRand() * w, y = fxRand() * h, rx = vertical ? 1.5 + fxRand() * 4 : 6 + fxRand() * 16, ry = vertical ? 14 + fxRand() * 44 : 3 + fxRand() * 7, a = (fxRand() - .5) * .35;
    for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) { g.beginPath(); g.ellipse(x + ox, y + oy, rx, ry, a, 0, 6.29); g.fill(); }   // tiles without a seam
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const barkTex = paintTex('#8d6a58', ['#6a4a42', '#ab8467', '#7a5650', '#c39a78', '#6f5562'], 128, 256, 240, true);
const grassTex = paintTex('#e4ead8', ['#cfdcc0', '#f4f6e4', '#d9e4c6', '#c4d4b8'], 256, 256, 260, false); grassTex.repeat.set(3, 3);
const leafTex = (() => {
  const s = 64, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  g.beginPath(); g.moveTo(32, 2); g.bezierCurveTo(58, 16, 54, 48, 32, 62); g.bezierCurveTo(10, 48, 6, 16, 32, 2); g.closePath(); g.fillStyle = '#fff'; g.fill();
  g.save(); g.clip(); g.fillStyle = 'rgba(120,130,150,.22)'; g.fillRect(32, 0, 32, 64);
  g.restore(); return new THREE.CanvasTexture(c);
})();
const toon = o => new THREE.MeshToonMaterial(Object.assign({ gradientMap: GRAD }, o));
const BARK = toon({ color: 0xffffff, map: barkTex });
const outlineMat = (col, thick) => new THREE.ShaderMaterial({
  uniforms: { thick: { value: thick }, col: { value: new THREE.Color(col) } }, side: THREE.BackSide,
  vertexShader: 'uniform float thick; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * thick, 1.0); }',
  fragmentShader: 'uniform vec3 col; void main(){ gl_FragColor = vec4(col, 1.0); }' });
const OUT_WOOD = outlineMat(0x4b2f3c, 0.013), OUT_SOFT = outlineMat(0x5a3048, 0.011);
const withOutline = (m, mat = OUT_SOFT) => { const o = new THREE.Mesh(m.geometry, mat); o.userData.outline = true; m.add(o); return m; };

/* ---------- seasons: each has its own light, leaf and grass ---------- */
const PALETTES = [
  { name: 'Spring', sky: ['#39508a', '#a78fbd', '#f3bfb4', '#ffe3bd'], leaf: ['#a9d98a', '#8cc97c', '#c6e39a'], back: ['#5f9a72', '#4f8a6c', '#74ab7a'], grass: '#8fbf77', fog: 0xa996bf },
  { name: 'Summer', sky: ['#1f4a78', '#4f91a6', '#f0c98f', '#ffe9b0'], leaf: ['#7fc262', '#66ad5c', '#a5d36c'], back: ['#3f7f5c', '#356f58', '#52905f'], grass: '#74aa58', fog: 0x7fa9a8 },
  { name: 'Autumn', sky: ['#3a2f5c', '#8a5a7c', '#e39a70', '#ffd39a'], leaf: ['#d9a45a', '#c98850', '#e3bd70'], back: ['#7d5560', '#6c4a5e', '#8e6460'], grass: '#b29a5e', fog: 0x9a7484 },
  { name: 'Winter', sky: ['#1f2f55', '#5f78a8', '#b9c4dc', '#e9e6ee'], leaf: ['#c4dcd6', '#a9c9cb', '#dde9e4'], back: ['#6b8a9c', '#5c7a90', '#7d9aa6'], grass: '#cdd9dc', fog: 0x90a3c0 },
];
const leafMat = () => toon({ color: 0xffffff, map: leafTex, alphaTest: 0.5, side: THREE.DoubleSide });
const LEAF = [0, 1, 2].map(leafMat), BACK = [0, 1, 2].map(leafMat);
const grassMat = toon({ color: 0xffffff, map: grassTex }), tuftMats = [0, 1, 2].map(() => toon({ color: 0xffffff }));
function applyPalette(season) {
  const p = PALETTES[(season - 1) % 4], st = document.documentElement.style;
  p.sky.forEach((c, i) => st.setProperty('--sky' + i, c));
  LEAF.forEach((m, i) => m.color.set(p.leaf[i])); BACK.forEach((m, i) => m.color.set(p.back[i]));
  grassMat.color.set(p.grass); tuftMats.forEach((m, i) => m.color.set(p.grass).offsetHSL(0, 0, (i - 1) * 0.07));
  scene.fog.color.set(p.fog);
}

/* ---------- geometry helpers ---------- */
const lathe = (pts, r = 1, seg = 20) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x * r, y * r)), seg);
const mesh = (geo, mat, x = 0, y = 0, z = 0, out = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return out ? withOutline(m) : m; };
// a tube along points with a radius per ring; its base may flare into roots
function tubeGeo(pts, radii, seg = 8, flare = null) {
  const n = pts.length, pos = [], uv = [], idx = [], t = new V3(), s = new V3(), b = new V3(); let v = 0;
  for (let i = 0; i < n; i++) {
    t.copy(pts[Math.min(n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize();
    s.set(0, 0, 1).cross(t).normalize(); b.copy(t).cross(s).normalize();
    if (i) v += pts[i].distanceTo(pts[i - 1]);
    for (let j = 0; j <= seg; j++) {
      const a = j / seg * Math.PI * 2, r = radii[i] * (flare ? flare(i, a) : 1), c = Math.cos(a) * r, d = Math.sin(a) * r;
      pos.push(pts[i].x + s.x * c + b.x * d, pts[i].y + s.y * c + b.y * d, pts[i].z + s.z * c + b.z * d); uv.push(j / seg * 2, v * 0.55);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const p = i * (seg + 1) + j, q = p + seg + 1; idx.push(p, p + 1, q, q, p + 1, q + 1); }
  const cap = (i, tip) => { const c = pos.length / 3; pos.push(pts[i].x, pts[i].y, pts[i].z); uv.push(.5, 0); for (let j = 0; j < seg; j++) { const p = i * (seg + 1) + j; tip ? idx.push(p, p + 1, c) : idx.push(p + 1, p, c); } };
  cap(0, false); cap(n - 1, true);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const N = g.attributes.normal;                          // weld the seam so no line shows
  for (let i = 0; i < n; i++) { const p = i * (seg + 1), q = p + seg; const x = N.getX(p) + N.getX(q), y = N.getY(p) + N.getY(q), z = N.getZ(p) + N.getZ(q), l = Math.hypot(x, y, z) || 1; N.setXYZ(p, x / l, y / l, z / l); N.setXYZ(q, x / l, y / l, z / l); }
  return g;
}
// a soft cloud of leaf cards; normals point out from its centre, so it shades as one painted mass
function puffGeo(r, n, size, R, squash = 0.7) {
  const pos = [], nor = [], uv = [], idx = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new V3(), p = new V3(), v = new V3(), d = new V3();
  for (let i = 0; i < n; i++) {
    const y = 1 - 2 * (i + .5) / n, a = i * 2.39996 + R(), k = Math.sqrt(1 - y * y);
    d.set(Math.cos(a) * k, y, Math.sin(a) * k); const rr = r * (0.55 + 0.45 * R());
    p.set(d.x * rr, d.y * rr * squash, d.z * rr * 0.7);
    e.set((R() - .5) * 1.1 - 0.15, (R() - .5) * 1.1, Math.atan2(-d.x, Math.max(-.2, d.y) + .55) + (R() - .5) * .9); q.setFromEuler(e);
    const L = size * (.75 + R() * .5); s.set(L * .72, L, 1); m.compose(p, q, s);
    const base = pos.length / 3;
    [[-.5, -.3], [.5, -.3], [.5, .7], [-.5, .7]].forEach(([x, yy], j) => { v.set(x, yy, 0).applyMatrix4(m); pos.push(v.x, v.y, v.z); nor.push(d.x * .8, d.y + .1, d.z * .8 + .3); uv.push([0, 1, 1, 0][j], [0, 0, 1, 1][j]); });
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.normalizeNormals(); return g;
}

/* ---------- what each seed looks like: fruit hang below the branch, flowers stand on top ---------- */
const LOOK = {
  bellberry: { color: 0xff86be, glow: 0x7a2450, r: 0.115, mass: .4, stem: .09, voice: 'celesta' },
  cherry:    { color: 0xe0203c, glow: 0x5c0614, r: 0.135, mass: .6, stem: .13, voice: 'kalimba' },
  apple:     { color: 0xff9630, glow: 0x5a2500, r: 0.16, mass: 1.2, stem: .06, voice: 'piano' },
  pear:      { color: 0x55a8ff, glow: 0x0d3270, r: 0.185, mass: 2.2, stem: .05, voice: 'bell' },
  mistletoe: { color: 0xd8f0b0, glow: 0x46582a, r: 0.13, petal: 0xf6fbe6 },
  honey:     { color: 0xffd23c, glow: 0x6e4a00, r: 0.15, petal: 0xffd94a },
  lantern:   { color: 0xff6f2c, glow: 0xa83600, r: 0.13, petal: 0xffa050 },
  orchid:    { color: 0xe8ecff, glow: 0x6468a0, r: 0.15, petal: 0xeef0ff },
};
for (const k in LOOK) { const L = LOOK[k]; L.mat = toon({ color: L.color, emissive: L.glow, emissiveIntensity: .75, side: SEEDS[k].fruit ? THREE.FrontSide : THREE.DoubleSide }); L.hi = toon({ color: L.color, emissive: L.color, emissiveIntensity: .42, side: L.mat.side }); L.bud = toon({ color: L.color, emissive: L.color, emissiveIntensity: .15 }); }
const LEAFLET = toon({ color: 0x7dbb62, emissive: 0x1c3a12, side: THREE.DoubleSide }), STEM = toon({ color: 0x6f8a4a }), CREAM = toon({ color: 0xfffdf0, emissive: 0x88886a }), BROWN = toon({ color: 0x8a4b22, emissive: 0x2a1204 }), GOLD = toon({ color: 0xffd86a, emissive: 0x6a4500 }), VIOLET = toon({ color: 0xb48cf0, emissive: 0x3c2468, side: THREE.DoubleSide });
const petalGeoOf = (w, h, cup = 0) => { const s = new THREE.Shape(); s.moveTo(0, 0); s.bezierCurveTo(w, h * .25, w * .9, h, 0, h); s.bezierCurveTo(-w * .9, h, -w, h * .25, 0, 0); const g = new THREE.ShapeGeometry(s, 5), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, cup * Math.pow(p.getY(i) / h, 2)); g.computeVertexNormals(); return g; };
const GEO = {
  berry: (() => { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new V3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); const b = .92 + .16 * Math.abs(Math.sin(v.x * 7) * Math.sin(v.y * 7 + 1) * Math.sin(v.z * 7 + 2)); p.setXYZ(i, v.x * b, v.y * b * 1.1, v.z * b); } g.computeVertexNormals(); return g; })(),
  ball: new THREE.SphereGeometry(1, 20, 14), small: new THREE.SphereGeometry(1, 10, 8),
  apple: lathe([[0, -.8], [.35, -.95], [.8, -.8], [1.02, -.3], [1.02, .15], [.86, .65], [.5, .88], [.2, .8], [0, .62]], 1, 24),
  pear: lathe([[0, -1], [.5, -.98], [.88, -.76], [1, -.4], [.9, -.02], [.62, .34], [.47, .68], [.36, .98], [.2, 1.12], [0, 1.15]], 1, 24),
  lantern: (() => { const g = lathe([[0, -1], [.45, -.88], [.86, -.45], [.95, -.05], [.75, .45], [.38, .85], [.1, 1.2], [0, 1.3]], 1, 30), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 - .16 * Math.pow(Math.abs(Math.sin(a * 2.5)), .5); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); return g; })(),
  stem: (() => { const g = new THREE.CylinderGeometry(.011, .014, 1, 5); g.translate(0, .5, 0); return g; })(),
  bud: lathe([[0, -1], [.5, -.7], [.72, -.2], [.55, .4], [.22, .9], [0, 1.15]], 1, 12),
  petal: petalGeoOf(.055, .15, .03), sprig: petalGeoOf(.05, .2, -.04), wing: petalGeoOf(.13, .2, .04), leaflet: petalGeoOf(.05, .12, .03),
};
const stemMesh = len => { const m = new THREE.Mesh(GEO.stem, STEM); m.scale.y = len; return m; };
const ball = (r, mat, x, y, z, geo = GEO.small, out = true) => { const m = mesh(geo, mat, x, y, z, false); m.scale.setScalar(r); if (out) { const o = new THREE.Mesh(geo, OUTLINE_BY_R(r)); o.userData.outline = true; m.add(o); } return m; };
const _outs = {}; function OUTLINE_BY_R(r) { const k = r.toFixed(3); return _outs[k] = _outs[k] || outlineMat(0x5a3048, 0.011 / r); }
// the thing itself, centred on its own middle
function makeBody(k) {
  const L = LOOK[k], g = new THREE.Group(), r = L.r; g.userData.skin = [];
  const skin = m => { g.userData.skin.push(m); g.add(m); return m; };
  if (k === 'bellberry') { skin(ball(r, L.mat, 0, 0, 0, GEO.berry)); for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(GEO.leaflet, LEAFLET); l.position.y = r * .95; l.rotation.set(1.2, i * 2.1, 0, 'YXZ'); l.scale.setScalar(.8); g.add(l); } }
  else if (k === 'cherry') {                              // a pair on one forked stem
    skin(ball(r * .74, L.mat, -.085, -.03, .02, GEO.ball)); skin(ball(r * .74, L.mat, .085, .005, -.02, GEO.ball));
    for (const x of [-.085, .085]) { const s = stemMesh(.2); s.position.set(x, .06, 0); s.rotation.z = x * 5; g.add(s); }
    const l = new THREE.Mesh(GEO.leaflet, LEAFLET); l.position.y = .22; l.rotation.z = -1.1; g.add(l);
  }
  else if (k === 'apple') { skin(ball(r, L.mat, 0, 0, 0, GEO.apple)); const l = new THREE.Mesh(GEO.leaflet, LEAFLET); l.position.y = r * .8; l.rotation.z = -.9; g.add(l); }
  else if (k === 'pear') { skin(ball(r * .92, L.mat, 0, -.01, 0, GEO.pear)); const l = new THREE.Mesh(GEO.leaflet, LEAFLET); l.position.y = r; l.rotation.z = 1; g.add(l); }
  else if (k === 'mistletoe') {
    for (const [a, s] of [[-1.15, 1], [1.15, 1], [-.5, 1.12], [.5, 1.12]]) { const l = new THREE.Mesh(GEO.sprig, L.mat); l.position.y = -.08; l.rotation.z = a; l.scale.setScalar(s * 1.3); g.userData.skin.push(l); g.add(l); }
    g.add(ball(.055, CREAM, -.06, -.02, .06), ball(.055, CREAM, .062, -.015, .06), ball(.055, CREAM, .0, .075, .065));
  }
  else if (k === 'honey') {
    const face = new THREE.Group(); face.rotation.x = -.25; g.add(face);
    for (let i = 0; i < 11; i++) { const p = new THREE.Mesh(GEO.petal, L.mat); p.rotation.z = i / 11 * 6.283; p.scale.setScalar(1.05); g.userData.skin.push(p); face.add(p); }
    const c = ball(.062, BROWN, 0, 0, .012); c.scale.z = .03; face.add(c);
  }
  else if (k === 'lantern') { skin(ball(r, L.mat, 0, 0, 0, GEO.lantern)); const c = ball(.05, STEM, 0, -r * .95, 0, GEO.small, false); c.scale.y = .025; g.add(c); }
  else if (k === 'orchid') {
    for (const s of [-1, 1]) { const w = new THREE.Mesh(GEO.wing, L.mat); w.rotation.z = s * 1.15; w.scale.setScalar(1.02); g.userData.skin.push(w); g.add(w); }
    const t = new THREE.Mesh(GEO.wing, L.mat); t.scale.set(.5, .75, 1); g.userData.skin.push(t); g.add(t);
    const lip = new THREE.Mesh(GEO.petal, VIOLET); lip.rotation.z = Math.PI; lip.position.z = .03; lip.scale.setScalar(.85); g.add(lip); g.add(ball(.03, GOLD, 0, 0, .05, GEO.small, false));
  }
  return g;
}

/* ---------- world ---------- */
const world = new THREE.Group(); scene.add(world);
const treeG = new THREE.Group(); world.add(treeG);
const groundGeo = new THREE.SphereGeometry(16, 64, 24, 0, 6.2832, 0, .62); groundGeo.translate(0, -16, 0);
const ground = new THREE.Mesh(groundGeo, grassMat); grassTex.repeat.set(16, 5); world.add(ground);
const shade = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: 0x3a2a4c, transparent: true, opacity: .2, depthWrite: false }));
shade.rotation.x = -Math.PI / 2; shade.scale.set(1.9, 1.3, 1); shade.position.y = .012; world.add(shade);
{ const R = mulberry32(7), blade = new THREE.ConeGeometry(.035, .24, 4); blade.translate(0, .1, 0);
  for (let i = 0; i < 90; i++) { const a = R() * 6.283, d = 1 + Math.sqrt(R()) * 4.6, x = Math.cos(a) * d, z = Math.sin(a) * d, y = Math.sqrt(256 - d * d) - 16; for (let j = -1; j < 2; j++) { const m = new THREE.Mesh(blade, tuftMats[(i + j + 3) % 3]); m.position.set(x + j * .05, y, z); m.rotation.z = -j * .35 + (R() - .5) * .2; m.scale.setScalar(.7 + R() * .7); world.add(m); } }
  const st = new THREE.IcosahedronGeometry(.16, 1), sm = toon({ color: 0xc9bccb });
  for (let i = 0; i < 6; i++) { const a = R() * 6.283, d = 1.7 + R() * 3; const m = mesh(st, sm, Math.cos(a) * d, Math.sqrt(256 - d * d) - 15.98, Math.sin(a) * d); m.scale.set(1 + R(), .55, 1); world.add(m); } }

/* ---------- the tree: one trunk, a soft crown behind, a few long branches ---------- */
let trunkPts = [], crown = null, trunkMesh = null, treeR = mulberry32(1);
const trunkAt = y => { for (let i = 1; i < trunkPts.length; i++) if (trunkPts[i].y >= y) { const a = trunkPts[i - 1], b = trunkPts[i]; return a.clone().lerp(b, (y - a.y) / (b.y - a.y)); } return trunkPts[trunkPts.length - 1].clone(); };
const trunkR = y => lerp(.27, .03, Math.pow(clamp(y / 6, 0, 1), .95));
function buildTrunk(seed) {
  treeG.clear(); treeR = mulberry32(seed * 13 + 5); const R = treeR, s = R() < .5 ? -1 : 1;
  const c = new THREE.CatmullRomCurve3([[0, -.15], [.05 * s, .7], [.16 * s, 1.6], [-.1 * s, 2.7], [.12 * s, 3.8], [-.05 * s, 4.9], [.1 * s, 6.0]].map(([x, y]) => new V3(x + (R() - .5) * .08, y, (R() - .5) * .12)));
  trunkPts = c.getPoints(46); const ph = R() * 6.28;
  const g = tubeGeo(trunkPts, trunkPts.map(p => trunkR(p.y)), 18, (i, a) => { const y = trunkPts[i].y, k = Math.max(0, 1 - (y + .15) / .85); return 1 + k * k * (1.05 + .55 * Math.cos(a * 5 + ph)) + .05 * Math.sin(a * 3 + y * 1.6 + ph); });
  trunkMesh = withOutline(new THREE.Mesh(g, BARK), OUT_WOOD); treeG.add(trunkMesh);
  if (crown) world.remove(crown); crown = new THREE.Group(); world.add(crown);
  // the crown sits behind every branch, in a quieter tone, so branches and fruit read against it
  const rows = [[-.95, 2.75, .7], [.95, 2.9, .72], [-1.15, 3.9, .8], [1.15, 4.0, .8], [0, 3.5, .85], [-.95, 5.0, .85], [.95, 5.1, .85], [0, 4.7, .95], [0, 6.1, .85], [-.6, 5.95, .7], [.65, 6.0, .7]];
  rows.forEach(([x, y, r], i) => { const m = new THREE.Mesh(puffGeo(r * (.95 + R() * .15), 95, .4, R), BACK[i % 3]); m.position.set(x + (R() - .5) * .2, y + (R() - .5) * .2, -1.15 - R() * .5); m.userData.ph = R() * 6.28; crown.add(m); });
  for (const x of [-.34, 0, .36]) { const m = new THREE.Mesh(puffGeo(.4, 46, .27, R), LEAF[x ? 1 : 0]); m.position.set(trunkPts[46].x + x, x ? 5.95 : 6.05, x ? -.2 : .12); treeG.add(m); }
}

const SPOT = .35, FIRST = .50, STEPL = .05;                  // arc length between spots, to the first spot, per curve point
const SLOT_Y = i => 1.7 + (i >> 1) * 1.06 + (i % 2 ? .5 : 0) - (i === 7 ? .12 : 0);
const spotS = i => FIRST + i * SPOT, lenS = n => n ? spotS(n - 1) + .2 : .16;
const branchViews = new Map(), itemViews = new Map();
let falling = [], ghosts = [];
class BranchView {
  constructor(b) {
    this.b = b; this.side = b.slot % 2 ? 1 : -1; this.g = new THREE.Group(); treeG.add(this.g);
    this.shape(null); this.grown = 0; this.mesh = withOutline(new THREE.Mesh(new THREE.BufferGeometry(), BARK), OUT_WOOD); this.g.add(this.mesh);
    this.pads = []; this.makePads(0); this.rebuild();
  }
  // choose the clearest of several natural curves; keeps the part already grown when `keep` is given
  shape(keep) {
    let best = null;
    for (let t = 0; t < 30; t++) {
      const R = treeR, y0 = SLOT_Y(this.b.slot) + (R() - .5) * .1, e0 = .62 + R() * .3, e1 = .12 + R() * .3, e2 = .35 + R() * .5, w = (R() - .5) * .7, wob = (R() - .5) * .3, ph = R() * 6;
      const pts = keep ? this.pts.slice(0, keep).map(p => p.clone()) : [trunkAt(y0)]; const n = Math.ceil(lenS(TUNE.spots) / STEPL) + 1;
      while (pts.length < n) { const s = pts.length / n, el = (s < .5 ? lerp(e0, e1, smooth(s * 2)) : lerp(e1, e2, smooth(s * 2 - 1))) + wob * Math.sin(s * 6 + ph) * s, az = w * smooth(s); const p = pts[pts.length - 1]; pts.push(new V3(p.x + this.side * Math.cos(el) * Math.cos(az) * STEPL, p.y + Math.sin(el) * STEPL, p.z + (.12 + Math.sin(az)) * Math.cos(el) * STEPL)); }
      let room = 9; for (const o of branchViews.values()) if (o !== this && o.side === this.side && !o.b.gone) for (let i = 8; i < n; i += 4) for (let j = 8; j < n; j += 4) { const dx = Math.abs(pts[i].x - o.pts[j].x); if (dx < .2) room = Math.min(room, Math.abs(pts[i].y - o.pts[j].y)); }
      const reach = Math.max(...pts.map(p => Math.abs(p.x))), sc = Math.min(room, .9) - Math.max(0, reach - 1.72) * 4;
      if (!best || sc > best.sc) best = { sc, pts };
      if (room >= .86 && reach <= 1.72) break;
    }
    this.pts = best.pts;
  }
  at(s, out = new V3()) { const f = clamp(s / STEPL, 0, this.pts.length - 1.001), i = f | 0; return out.copy(this.pts[i]).lerp(this.pts[i + 1], f - i); }
  makePads(fromS) {
    const R = treeR;
    for (const s of [.62, 1.12, 1.62, 1.98]) if (s >= fromS) { const m = new THREE.Mesh(puffGeo(.2 + R() * .06, 20, .2, R, .75), LEAF[Math.floor(R() * 3)]); m.userData = { s, k: 0, ph: R() * 6.28 }; m.position.copy(this.at(s)).add(new V3(0, .12, -.2)); m.scale.setScalar(.001); this.g.add(m); this.pads.push(m); }
  }
  radii(n, s0 = 0) { const tot = Math.max(this.grown, .3); return Array.from({ length: n }, (_, i) => { const s = s0 + i * STEPL; return lerp(.085, .02, Math.pow(clamp(s / (tot + .15), 0, 1), .75)) * (1 + .6 * Math.max(0, 1 - s / .28)); }); }
  slice(a, b) { const out = [this.at(a)]; for (let i = Math.floor(a / STEPL) + 1; i * STEPL < b - .01 && i < this.pts.length; i++) out.push(this.pts[i].clone()); out.push(this.at(b)); return out; }
  rebuild() { const p = this.slice(0, Math.max(.1, this.grown)), g = tubeGeo(p, this.radii(p.length), 8), old = this.mesh.geometry; this.mesh.geometry = this.mesh.children[0].geometry = g; old.dispose(); }
  update(dt, time) {
    const want = this.b.gone ? 0 : lenS(this.b.len);
    if (this.cutS !== undefined && this.grown > this.cutS) this.cutS = undefined;
    if (Math.abs(this.grown - want) > .003) { this.grown += clamp(want - this.grown, -dt * 1.6, dt * .75); this.rebuild(); }
    for (const p of this.pads) { const t = this.grown > p.userData.s ? 1 : 0; p.userData.k += clamp(t - p.userData.k, -dt * 3, dt * 1.6); p.scale.setScalar(Math.max(.001, easeOut(p.userData.k))); p.rotation.z = Math.sin(time * .9 + p.userData.ph) * .04; }
    if (this.b.gone && this.grown < .02) { treeG.remove(this.g); branchViews.delete(this.b.id); }
  }
}
// the visible form of one seed on the tree: first a bud, then a fruit or an open flower
class ItemView {
  constructor(it, quick) {
    this.it = it; this.k = it.k; this.L = LOOK[it.k]; this.fruit = SEEDS[it.k].fruit; this.r = this.L.r; this.bv = branchViews.get(it.b.id); this.spot = it.b.spots.indexOf(it);
    this.s = spotS(this.spot); this.state = 'hang'; this.pop = 0; this.ripe = 0; this.wait = quick ? 0 : fxRand() * .35; this.flash = 0; this.vel = new V3(); this.pos = new V3();
    this.group = new THREE.Group(); this.body = makeBody(it.k); this.group.add(this.body);
    if (this.fruit) { this.stem = stemMesh(this.L.stem + this.r); this.group.add(this.stem); }
    this.budM = ball(.052, this.L.bud, 0, 0, 0, GEO.bud); if (this.fruit) this.budM.rotation.z = Math.PI; this.group.add(this.budM);
    this.ph = fxRand() * 6.28; treeG.add(this.group); this.place(); if (quick) { this.pop = 1; this.ripe = it.ripe ? 1 : 0; } this.dress(0);
  }
  place() { const p = this.bv.at(this.s); this.anchor = p; this.group.position.copy(p); const off = this.fruit ? -(this.L.stem + this.r + .02) : this.r + (this.k === 'lantern' ? .075 : .06); this.off = off; this.body.position.set(0, off, this.fruit ? .03 : .07); if (this.stem) this.stem.position.y = off; this.budM.position.set(0, this.fruit ? -.1 : .1, .04); this.pos.copy(p); this.pos.y += off; this.pos.z += .03; }
  dress() { const b = this.pop <= 0 ? .001 : clamp(backOut(this.pop), .001, 1.2), r = this.ripe; this.budM.scale.setScalar(Math.max(.001, .052 * b * (1 - clamp(r * 1.6, 0, 1)))); this.budM.visible = r < .7; this.body.visible = r > 0; this.body.scale.setScalar(Math.max(.001, r >= 1 ? 1 : backOut(r))); if (this.stem) this.stem.visible = r > .15; }
  update(dt, time) {
    if (this.bv.grown > this.s - .05 && (this.wait -= dt) <= 0 && this.pop < 1) this.pop = Math.min(1, this.pop + dt * 2.2);
    if (this.it.ripe && this.pop >= .6 && this.ripe < 1) this.ripe = Math.min(1, this.ripe + dt * 1.7);
    this.dress(); this.group.rotation.z = Math.sin(time * 1.3 + this.ph) * (this.fruit ? .05 : .03);
  }
  skin(mat) { for (const m of this.body.userData.skin) m.material = mat; }
  remove() { if (this.group.parent) this.group.parent.remove(this.group); this.state = 'gone'; itemViews.delete(this.it.id); const i = falling.indexOf(this); if (i >= 0) falling.splice(i, 1); }
}
// make the picture agree with the board: new branches, new buds
function sync(quick) {
  for (const b of board.branches) if (!branchViews.has(b.id)) { const v = new BranchView(b); branchViews.set(b.id, v); if (quick) { v.grown = lenS(b.len); v.rebuild(); for (const p of v.pads) p.userData.k = 1; } }
  for (const it of board.items()) if (!itemViews.has(it.id)) itemViews.set(it.id, new ItemView(it, quick));
}
const hangingFruit = () => [...itemViews.values()].filter(v => v.state === 'hang' && v.fruit && v.it.ripe && v.ripe > .8);
function clearViews() { for (const v of [...itemViews.values()]) v.remove(); for (const v of branchViews.values()) treeG.remove(v.g); branchViews.clear(); for (const g of ghosts) world.remove(g.group); ghosts = []; falling = []; itemViews.clear(); }

/* ---------- fade everything but the chosen branch while aiming ---------- */
const dims = new Map();
function dimOf(m) { if (!dims.has(m)) { const d = m.clone(); d.transparent = true; d.opacity = .2; d.depthWrite = false; dims.set(m, d); } const d = dims.get(m); if (d.color && m.color) d.color.copy(m.color); return d; }
function setDim(obj, on) {
  if (!!obj.userData.dim === on) return; obj.userData.dim = on;
  obj.traverse(o => { if (!o.isMesh) return; if (o.userData.outline) { o.visible = !on; return; } if (on) { o.userData.full = o.material; o.material = dimOf(o.material); } else if (o.userData.full) { o.material = o.userData.full; o.userData.full = null; } });
}
function dimOthers(bv) { for (const v of branchViews.values()) setDim(v.g, !!bv && v !== bv); for (const v of itemViews.values()) if (v.state === 'hang') setDim(v.group, !!bv && v.bv !== bv); }

/* ---------- motes, petals and leaves ---------- */
const MOTES = 420, mGeo = new THREE.BufferGeometry(), mPos = new Float32Array(MOTES * 3), mCol = new Float32Array(MOTES * 3);
const motes = Array.from({ length: MOTES }, () => ({ life: 0, p: new V3(0, -99, 0), v: new V3(), c: new THREE.Color() }));
mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3)); mGeo.setAttribute('color', new THREE.BufferAttribute(mCol, 3));
const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(.4, 'rgba(255,255,255,.6)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
const moteSys = new THREE.Points(mGeo, new THREE.PointsMaterial({ size: .16, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); moteSys.frustumCulled = false; world.add(moteSys);
let mHead = 0;
function emitMotes(p, col, n, sp = 1) { for (let i = 0; i < n; i++) { const m = motes[mHead]; mHead = (mHead + 1) % MOTES; m.life = .9 + fxRand() * .8; m.p.copy(p); m.v.set((fxRand() - .5) * 1.4 * sp, (fxRand() * 1.3) * sp, (fxRand() - .5) * sp); m.c.set(col); } }
const bitGeo = [petalGeoOf(.03, .07, .012), petalGeoOf(.045, .13, .02)], bits = [], petalMats = {};
const petalMat = c => petalMats[c] = petalMats[c] || toon({ color: c, emissive: c, emissiveIntensity: .25, side: THREE.DoubleSide });
function emitBits(p, n, mat, spread = .5, up = 0) {
  for (let i = 0; i < n; i++) {
    if (bits.length > 160) world.remove(bits.shift().m);
    const m = new THREE.Mesh(bitGeo[mat ? 0 : 1], mat || LEAF[i % 3]); m.position.copy(p).add(new V3((fxRand() - .5) * spread, (fxRand() - .5) * spread, (fxRand() - .5) * spread)); world.add(m);
    bits.push({ m, ph: fxRand() * 6.28, fq: 1.5 + fxRand() * 1.5, down: false, t: 0, spin: (fxRand() - .5) * 5, vx: (fxRand() - .5) * 1.6 * up, vy: fxRand() * 2 * up });
  }
}
function updateFx(dt, time) {
  for (const L of [...bits]) {
    L.t += dt;
    if (!L.down) { L.vy = Math.max(-.55, L.vy - dt * 3); L.vx *= 1 - 1.5 * dt; L.m.position.x += (L.vx + Math.sin(time * L.fq + L.ph) * .5) * dt; L.m.position.y += L.vy * dt; L.m.rotation.x += dt * L.spin; L.m.rotation.y += dt * 1.3; if (L.m.position.y < .03) { L.down = true; L.t = 0; L.m.rotation.set(-1.57, 0, L.ph); leafChime(); } }
    else if (L.t > 2.5) { L.m.position.y -= dt * .06; if (L.t > 3.2) { world.remove(L.m); bits.splice(bits.indexOf(L), 1); } }
  }
  for (let i = 0; i < MOTES; i++) { const m = motes[i]; if (m.life > 0) { m.life -= dt; m.v.multiplyScalar(1 - 1.2 * dt); m.v.y += dt * .5; m.p.addScaledVector(m.v, dt); } const a = clamp(m.life, 0, 1); mPos[i * 3] = m.p.x; mPos[i * 3 + 1] = m.life > 0 ? m.p.y : -99; mPos[i * 3 + 2] = m.p.z; mCol[i * 3] = m.c.r * a; mCol[i * 3 + 1] = m.c.g * a; mCol[i * 3 + 2] = m.c.b * a; }
  mGeo.attributes.position.needsUpdate = mGeo.attributes.color.needsUpdate = true;
}
