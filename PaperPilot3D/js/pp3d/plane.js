// Paper Pilot 3D: the folded paper plane, the catapult on the school roof, the student, and ghost planes.
// All art made in code (low-poly meshes + canvas textures). Units are metres; x along the course, y up, z across.
//
//   makePlane(owned) -> { obj, setOwned(owned), update(f, dt, t) }
//     obj sits at (f.x, f.y, 0) and is pitched by f.angle (nose +x). Without f it hovers at its own position (shop preview).
//     Looks from owned levels 0..5: paper (pattern), fold (wing shape, winglets, fin, canard), tape (patches),
//     motor (propeller, spins while f.boosting with fuel), gadget (streamers, solar fan, tip lights, flag, star badge).
//     Flight: banks with turning, flutters with speed, darkens and droops when f.soggy; f.state 'landed' crumples it
//     into a ball, 'splash' makes a wet ball that bobs with ripples. A new flight object starts it fresh.
//     Extras: PLANE_LEN (metres, nose to tail), dispose().
//   makeLauncher(scene, world) -> { setPull(p 0..1, angle), mood(name [, seconds]), update(t) }
//     rulers on a stack of books at world.LAUNCH (or x 10 on the roof), a rubber band that stretches with pull, and a
//     student in school uniform. Moods: 'idle' | 'pull' | 'watch' | 'cheer' | 'facepalm'. With seconds the mood is a
//     short reaction, then it goes back. Pulling (p > 0.02) shows 'pull' unless a cheer/facepalm reaction is playing.
//     Extras: setOwned(owned) (band look), look(x, y) (student watches that point), launchPoint(pull, angle) -> {x, y}
//     (the pouch, where a flight should start), obj, dispose().
//   makeGhost(name, color) -> { obj, set(x, y, angle, flying), update(dt) }
//     simple see-through plane in the player's colour with a name tag; flying may be a boolean or 'fly'|'landed'|'splash'.
//     Extras: setName(name), dispose().
import * as THREE from 'three';

const TAU = Math.PI * 2;
export const PLANE_LEN = 0.9;           // metres, nose to tail (big enough to read on screen, like the 2D game)
const U = PLANE_LEN / 64;               // one 2D-game unit in metres
const SOG = new THREE.Color('#7d8a96');

const KEYS = ['paper', 'fold', 'band', 'motor', 'tape', 'gadget'];
function lvl(owned, key) {
  let v = owned && owned[key] != null ? +owned[key] : 0;
  if (!isFinite(v)) v = 0;
  return Math.max(0, Math.min(5, Math.floor(v)));
}
function levels(owned) { const o = {}; for (const k of KEYS) o[k] = lvl(owned, k); return o; }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------- paper textures ----------
const PAPERS = [
  { base: '#fbfaf3', shade: '#dcdacd', ink: '#8fb4e0', kind: 'lined' },
  { base: '#f1f8ee', shade: '#cfdcca', ink: '#9fcf9a', kind: 'grid' },
  { base: '#ff9f43', shade: '#d9772a', ink: '#ffd29a', kind: 'dots' },
  { base: '#4aa3df', shade: '#2f7cb3', ink: '#ffffff', kind: 'stars' },
  { base: '#f2c84b', shade: '#c99a22', ink: '#fff3c0', kind: 'foil' },
  { base: '#ff6f91', shade: '#c94d70', ink: '#ffffff', kind: 'rainbow' }
];
function starPath(g, x, y, r, r2) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r2 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath();
}
const texCache = new Map();
function paperTex(level) {
  if (texCache.has(level)) return texCache.get(level);
  const P = PAPERS[level], N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  g.fillStyle = P.base; g.fillRect(0, 0, N, N);
  g.strokeStyle = P.ink; g.fillStyle = P.ink; g.lineWidth = 3;
  // u runs along the plane (x), v across the wing (span). 4 px per game unit.
  if (P.kind === 'lined') {
    for (let y = 10; y < N; y += 22) { g.beginPath(); g.moveTo(0, y); g.lineTo(N, y); g.stroke(); }
    g.strokeStyle = '#ef7d7d'; g.beginPath(); g.moveTo(0, 30); g.lineTo(N, 30); g.stroke();
    g.fillStyle = '#d9d6c8'; for (let x = 40; x < N; x += 70) { g.beginPath(); g.arc(x, 236, 7, 0, TAU); g.fill(); }
  } else if (P.kind === 'grid') {
    g.lineWidth = 2;
    for (let i = 0; i < N; i += 20) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, N); g.moveTo(0, i); g.lineTo(N, i); g.stroke(); }
  } else if (P.kind === 'dots') {
    for (let i = 0, r = 0; i < N + 28; i += 28, r++) for (let j = 0; j < N + 28; j += 28) { g.beginPath(); g.arc(i + (j / 28 % 2 ? 14 : 0), j, 6, 0, TAU); g.fill(); }
  } else if (P.kind === 'stars') {
    for (let i = 10, r = 0; i < N; i += 46, r++) for (let j = 14; j < N; j += 42) { starPath(g, i + (r % 2 ? 0 : 20), j, 13, 5.5); g.fill(); }
  } else if (P.kind === 'foil') {
    g.lineWidth = 4;
    for (let i = -N; i < N * 2; i += 34) { g.beginPath(); g.moveTo(i, N); g.lineTo(i + N * 0.6, 0); g.stroke(); }
    const gr = g.createLinearGradient(0, 0, N, N);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.45, 'rgba(255,255,235,0.75)'); gr.addColorStop(0.55, 'rgba(255,255,235,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
  } else if (P.kind === 'rainbow') {
    const cols = ['#ff6f91', '#ffb347', '#ffe066', '#7bd389', '#5fb8ff', '#a78bfa'];
    g.lineWidth = 16; g.lineJoin = 'round';
    for (let i = 0; i < 16; i++) { g.strokeStyle = cols[i % 6]; g.beginPath(); g.moveTo(-60 + i * 26, N); g.lineTo(-20 + i * 26, N / 2); g.lineTo(-60 + i * 26, 0); g.stroke(); }
  }
  // a soft crease shadow near the body (v = 0) and a light edge at the tips
  const cg = g.createLinearGradient(0, 0, 0, N);
  cg.addColorStop(0, 'rgba(0,0,0,0.14)'); cg.addColorStop(0.3, 'rgba(0,0,0,0)'); cg.addColorStop(1, 'rgba(255,255,255,0.15)');
  g.fillStyle = cg; g.fillRect(0, 0, N, N);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  texCache.set(level, t);
  return t;
}
let tapeTexture = null;
function tapeTex() {
  if (tapeTexture) return tapeTexture;
  const c = document.createElement('canvas'); c.width = 64; c.height = 24; const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.88)'; g.fillRect(0, 0, 64, 24);
  g.fillStyle = 'rgba(255,255,255,1)'; for (let x = 2; x < 64; x += 9) g.fillRect(x, 0, 3, 24);
  g.clearRect(0, 0, 2, 24); g.clearRect(62, 0, 2, 24); // torn ends
  tapeTexture = new THREE.CanvasTexture(c); tapeTexture.colorSpace = THREE.SRGBColorSpace;
  return tapeTexture;
}
let rulerTexture = null;
function rulerTex() {
  if (rulerTexture) return rulerTexture;
  const c = document.createElement('canvas'); c.width = 32; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#ddb877'; g.fillRect(0, 0, 32, 256);
  g.fillStyle = '#5a4020';
  for (let y = 4, i = 0; y < 256; y += 8, i++) g.fillRect(0, y, i % 5 ? 9 : 16, 2);
  g.fillStyle = '#7a5a2a'; g.fillRect(0, 0, 32, 2); g.fillRect(0, 254, 32, 2);
  rulerTexture = new THREE.CanvasTexture(c); rulerTexture.colorSpace = THREE.SRGBColorSpace;
  return rulerTexture;
}
let stripeTexture = null;
function stripeTex() {
  if (stripeTexture) return stripeTexture;
  const c = document.createElement('canvas'); c.width = 8; c.height = 32; const g = c.getContext('2d');
  g.fillStyle = '#2b2b33'; g.fillRect(0, 0, 8, 32); g.fillStyle = '#ffd23f'; g.fillRect(0, 0, 8, 16);
  stripeTexture = new THREE.CanvasTexture(c); stripeTexture.colorSpace = THREE.SRGBColorSpace;
  stripeTexture.wrapS = stripeTexture.wrapT = THREE.RepeatWrapping;
  return stripeTexture;
}
function starShape(r, r2) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r2 : r; i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  return s;
}
const lam = (col, extra) => new THREE.MeshLambertMaterial(Object.assign({ color: col, flatShading: true }, extra || {}));

// ---------- plane shape by fold level (2D-game units: L = 64, nose at +32) ----------
const FOLDS = [
  { span: 16, sweep: 0.80, keel: 10, wing: 'dart', dih: 0.10 },
  { span: 20, sweep: 0.74, keel: 9, wing: 'dart', dih: 0.12 },
  { span: 25, sweep: 0.62, keel: 8, wing: 'glider', dih: 0.14 },
  { span: 27, sweep: 0.60, keel: 8, wing: 'glider', dih: 0.15, winglet: 1 },
  { span: 29, sweep: 0.55, keel: 7, wing: 'delta', dih: 0.16, winglet: 1, fin: 1 },
  { span: 31, sweep: 0.50, keel: 7, wing: 'delta', dih: 0.17, winglet: 1, fin: 1, canard: 1 }
];
// wing outline as (x, s) points: s = distance from the centre fold out to the tip
function wingOutline(g) {
  const L = 64, span = g.span, tipX = -L / 2 + L * (1 - g.sweep) * 0.6;
  const nose = [L / 2, 0], tail = [-L / 2, 0];
  let pts;
  if (g.wing === 'dart') pts = [nose, tail, [-L / 2 + 4, span]];
  else if (g.wing === 'glider') pts = [nose, tail, [-L / 2 + 2, span], [tipX + 10, span * 0.95]];
  else pts = [nose, [-L / 2 + 6, 0], tail, [-L / 2 - 3, span], [tipX + 14, span * 0.85]];
  // a crease point on the trailing edge: the second fold of a real paper plane
  const ti = g.wing === 'delta' ? 2 : 1, a = pts[ti], b = pts[ti + 1];
  pts.splice(ti + 1, 0, [a[0] + (b[0] - a[0]) * 0.42, a[1] + (b[1] - a[1]) * 0.42, 'crease']);
  return { pts, creaseS: pts[ti + 1][1], tip: g.wing === 'dart' ? pts[pts.length - 1] : pts[pts.length - 2] };
}

export function makePlane(owned) {
  const obj = new THREE.Group(); obj.name = 'pp3d-plane';
  const body = new THREE.Group(); obj.add(body);
  body.rotation.order = 'ZYX';
  const paperMat = lam(0xffffff, { side: THREE.DoubleSide });
  const shadeMat = lam(0xdddddd, { side: THREE.DoubleSide });
  const lineMat = new THREE.LineBasicMaterial({ color: 0x3a3a4a, transparent: true, opacity: 0.75 });
  const tapeMat = [];
  const TAPE_COLS = ['#ffaabe', '#8cd2f0', '#fadc6e', '#aae6aa', '#c8aaf0'];
  let L = levels(owned), parts = null;
  const st = { f: null, landT: null, spin: 0, bank: 0, wasT: 0, lastLand: null };

  // ball (crumpled) and splash ripple
  const ballGeo = new THREE.IcosahedronGeometry(13 * U, 1);
  { const p = ballGeo.attributes.position, key = new Map();
    for (let i = 0; i < p.count; i++) {
      const k = p.getX(i).toFixed(4) + p.getY(i).toFixed(4) + p.getZ(i).toFixed(4);
      if (!key.has(k)) key.set(k, 0.72 + 0.42 * (((key.size * 7919) % 13) / 13));
      const m = key.get(k); p.setXYZ(i, p.getX(i) * m * 1.15, p.getY(i) * m * 0.85, p.getZ(i) * m);
    }
    ballGeo.computeVertexNormals(); }
  const ball = new THREE.Mesh(ballGeo, paperMat); ball.visible = false; obj.add(ball);
  const ripple = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  ripple.rotation.x = -Math.PI / 2; ripple.visible = false; obj.add(ripple);
  const ripple2 = ripple.clone(); ripple2.material = ripple.material.clone(); obj.add(ripple2);

  function build() {
    if (parts) { body.remove(parts.group); parts.group.traverse(o => { if (o.geometry && o.geometry !== ballGeo) o.geometry.dispose(); }); }
    const g = FOLDS[L.fold], W = wingOutline(g), group = new THREE.Group();
    const P = PAPERS[L.paper];
    paperMat.map = paperTex(L.paper); paperMat.needsUpdate = true;
    paperMat.emissive.set(L.paper === 4 ? 0x332200 : 0x000000);
    shadeMat.color.set(P.shade);
    // vertices: each with a function that places it (droop + flutter change every frame)
    const V = [], tris = [], shadeTris = [], edges = [];
    const ROOT = 1.1;                                     // half gap between the wing roots at the tail
    const wingPos = (x, s, sgn, k, out) => {
      const droop = k.droop, sp = s * (1 - 0.25 * droop), fr = g.span ? s / g.span : 0;
      const sc = W.creaseS;
      let y = sp <= sc ? sp * 0.05 : sc * 0.05 + (sp - sc) * g.dih * 3.2;
      y -= droop * fr * fr * 7; y += k.wob * fr;
      const root = ROOT * clamp((32 - x) / 64, 0, 1);
      out.set((x - droop * 4 * fr) * U, y * U, sgn * (sp + root) * U);
      return out;
    };
    const addV = (fn, u, v) => { V.push({ fn, u, v }); return V.length - 1; };
    for (const sgn of [-1, 1]) {
      const idx = W.pts.map(p => addV((k, o) => wingPos(p[0], p[1], sgn, k, o), (p[0] + 32) / 64, p[1] / 32));
      for (let i = 1; i < idx.length - 1; i++) tris.push(idx[0], idx[i], idx[i + 1]);
      for (let i = 0; i < idx.length; i++) edges.push(idx[i], idx[(i + 1) % idx.length]);
      const ci = W.pts.findIndex(p => p[2] === 'crease'); edges.push(idx[0], idx[ci]);
      // keel side: hangs under the centre fold
      const kn = addV((k, o) => o.set(32 * U, 0, 0), 0, 0);
      const kt = addV((k, o) => o.set(-32 * U, 0, sgn * ROOT * U), 0, 0);
      const kb = addV((k, o) => o.set((-26 - k.droop * 2) * U, -(g.keel + k.droop * 4) * U, sgn * 0.15 * U), 0, 0);
      shadeTris.push(kn, kt, kb); edges.push(kn, kb, kt, kb);
      if (g.winglet) {
        const tp = W.tip, a = addV((k, o) => wingPos(tp[0], tp[1], sgn, k, o), 0, 0),
          b = addV((k, o) => wingPos(tp[0] + 7, tp[1] * 0.97, sgn, k, o), 0, 0),
          c = addV((k, o) => wingPos(tp[0] + 1, tp[1], sgn, k, o).add(new THREE.Vector3(0, 7 * U * (1 - k.droop * 0.6), 0)), 0, 0);
        shadeTris.push(a, b, c); edges.push(a, b, b, c, c, a);
      }
      if (g.canard) {
        const a = addV((k, o) => o.set(20 * U, 0.4 * U, sgn * 0.3 * U), 0, 0), b = addV((k, o) => o.set(10 * U, 0.4 * U, sgn * 0.6 * U), 0, 0),
          c = addV((k, o) => o.set(8 * U, (1 - k.droop) * 1.2 * U, sgn * 8 * U), 0, 0);
        shadeTris.push(a, b, c); edges.push(a, b, b, c, c, a);
      }
    }
    if (g.fin) {
      const a = addV((k, o) => o.set(-24 * U, 0, 0), 0, 0), b = addV((k, o) => o.set(-34 * U, 0, 0), 0, 0), c = addV((k, o) => o.set(-36 * U, 8 * U, 0), 0, 0);
      shadeTris.push(a, b, c); edges.push(a, b, b, c, c, a);
    }
    edges.push(V.length, V.length); // keep array non-empty
    const pos = new Float32Array((V.length + 1) * 3), uv = new Float32Array((V.length + 1) * 2);
    V.forEach((v, i) => { uv[i * 2] = v.u; uv[i * 2 + 1] = v.v; });
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(pos, 3); posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(tris.concat(shadeTris)); geo.addGroup(0, tris.length, 0); geo.addGroup(tris.length, shadeTris.length, 1);
    const mesh = new THREE.Mesh(geo, [paperMat, shadeMat]); group.add(mesh);
    const lgeo = new THREE.BufferGeometry(); lgeo.setAttribute('position', posAttr); lgeo.setIndex(edges);
    group.add(new THREE.LineSegments(lgeo, lineMat));
    // centre fold line
    const fold = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(32 * U, 0.003, 0), new THREE.Vector3(-30 * U, 0.003, 0)]), lineMat);
    group.add(fold);

    // tape patches (on alternate wings, flat on the inner panel)
    const tapes = [];
    for (let k = 0; k < L.tape; k++) {
      if (!tapeMat[k]) tapeMat[k] = new THREE.MeshLambertMaterial({ color: TAPE_COLS[k], map: tapeTex(), transparent: true, side: THREE.DoubleSide, depthWrite: false });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(14 * U, 5 * U), tapeMat[k]);
      m.rotation.order = 'YXZ'; m.rotation.x = -Math.PI / 2; m.rotation.y = -0.5 + (k % 2) * 0.9;
      tapes.push({ m, x: 4 - k * 9, s: g.span * (0.22 + 0.1 * (k % 3)), sgn: k % 2 ? 1 : -1 });
      group.add(m);
    }

    // motor + propeller
    let prop = null, blur = null;
    if (L.motor >= 1) {
      const big = (4 + L.motor + 4) * U;
      const can = new THREE.Mesh(new THREE.CylinderGeometry(2.2 * U, 2.6 * U, 10 * U, 8), lam(0x5a6270));
      can.rotation.z = Math.PI / 2; can.position.set(27 * U, -2.6 * U, 0); group.add(can);
      const hub = new THREE.Mesh(new THREE.SphereGeometry(2.6 * U, 8, 6), lam(['#e94b5a', '#e94b5a', '#3aa76d', '#4aa3df', '#f2a93b', '#a78bfa'][L.motor]));
      hub.position.set(33 * U, -2.6 * U, 0); group.add(hub);
      prop = new THREE.Group(); prop.position.set(34.5 * U, -2.6 * U, 0); group.add(prop);
      const blades = L.motor >= 4 ? 3 : 2, bladeMat = lam(0xf5e3b3);
      for (let b = 0; b < blades; b++) {
        const bl = new THREE.Mesh(new THREE.BoxGeometry(0.8 * U, big, 2.6 * U), bladeMat);
        bl.geometry.translate(0, big / 2, 0); bl.rotation.x = b * TAU / blades; prop.add(bl);
      }
      blur = new THREE.Mesh(new THREE.CircleGeometry(big, 20), new THREE.MeshBasicMaterial({ color: 0xdce6f0, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }));
      blur.rotation.y = Math.PI / 2; blur.position.copy(prop.position); blur.visible = false; group.add(blur);
    }

    // gadgets
    const gad = L.gadget, ribbons = [];
    let fan = null, lights = [], flag = null, flagGeo = null;
    if (gad >= 1) {
      const cols = gad >= 5 ? ['#ff6f91', '#ffe066', '#5fb8ff'] : ['#e94b5a', '#ffd23f'];
      cols.forEach((col, c) => {
        const rg = new THREE.PlaneGeometry(1, 1, 8, 1); const rp = rg.attributes.position; rp.setUsage(THREE.DynamicDrawUsage);
        const m = new THREE.Mesh(rg, lam(col, { side: THREE.DoubleSide })); m.frustumCulled = false;
        ribbons.push({ m, c, col: new THREE.Color(col) }); group.add(m);
      });
    }
    if (gad >= 2) {
      const sgn = -1, px = -8, s = g.span * 0.55;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(12 * U, 0.6 * U, 6 * U), lam(0x23395b));
      const p0 = wingPos(px, s, sgn, { droop: 0, wob: 0 }, new THREE.Vector3());
      panel.position.copy(p0).add(new THREE.Vector3(0, 0.7 * U, 0)); group.add(panel);
      const grid = new THREE.Mesh(new THREE.PlaneGeometry(11 * U, 5 * U), new THREE.MeshBasicMaterial({ color: 0x8fb8ff, wireframe: true }));
      grid.rotation.x = -Math.PI / 2; grid.position.copy(panel.position).add(new THREE.Vector3(0, 0.35 * U, 0)); group.add(grid);
      fan = new THREE.Group(); fan.position.copy(panel.position).add(new THREE.Vector3(9 * U, 1.2 * U, 0)); group.add(fan);
      const fm = lam(0xffffff);
      for (let b = 0; b < 3; b++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(0.4 * U, 4.5 * U, 1.6 * U), fm); bl.geometry.translate(0, 2.2 * U, 0); bl.rotation.x = b * TAU / 3; fan.add(bl); }
    }
    if (gad >= 3) {
      for (const sgn of [-1, 1]) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(2 * U, 8, 6), new THREE.MeshBasicMaterial({ color: 0x4dff88 }));
        lights.push({ m, sgn }); group.add(m);
      }
    }
    if (gad >= 4) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35 * U, 0.35 * U, 13 * U, 5), lam(0x555555));
      pole.position.set(-25 * U, 6.5 * U, 0); group.add(pole);
      flagGeo = new THREE.BufferGeometry(); flagGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
      flag = new THREE.Mesh(flagGeo, lam(0xe94b5a, { side: THREE.DoubleSide })); flag.frustumCulled = false; group.add(flag);
    }
    if (gad >= 5) {
      const sg = new THREE.ShapeGeometry(starShape(5 * U, 2.2 * U));
      for (const sgn of [-1, 1]) {
        const m = new THREE.Mesh(sg, lam(0xffd23f, { side: THREE.DoubleSide, emissive: 0x553300 }));
        m.rotation.x = -Math.PI / 2;
        m.position.copy(wingPos(6, g.span * 0.3, sgn, { droop: 0, wob: 0 }, new THREE.Vector3())).add(new THREE.Vector3(0, 0.5 * U, 0));
        group.add(m);
      }
    }
    body.add(group);
    parts = { group, V, posAttr, tapes, prop, blur, ribbons, fan, lights, flag, flagGeo, wingPos, W, g };
  }
  build();

  const tmp = new THREE.Vector3(), white = new THREE.Color(1, 1, 1), shadeBase = new THREE.Color();
  function shapeFrame(k, t) {
    const p = parts, a = p.posAttr.array;
    for (let i = 0; i < p.V.length; i++) { p.V[i].fn(k, tmp); a[i * 3] = tmp.x; a[i * 3 + 1] = tmp.y; a[i * 3 + 2] = tmp.z; }
    p.posAttr.needsUpdate = true;
    for (const tp of p.tapes) { p.wingPos(tp.x, tp.s, tp.sgn, k, tp.m.position); tp.m.position.y += 0.35 * U; }
    for (const L of p.lights) { p.wingPos(p.W.tip[0], p.W.tip[1], L.sgn, k, L.m.position); L.m.material.color.set(Math.sin(t * 6) > 0 ? 0x4dff88 : 0x1f7a40); }
    for (const r of p.ribbons) {
      const rp = r.m.geometry.attributes.position, n = rp.count / 2;
      for (let j = 0; j < n; j++) {
        const x = (-32 - j * 6) * U, y = (Math.sin(t * 12 - j * 0.9 + r.c) * (1 + j * 0.6) - j * k.soggy * 1.5 - r.c * 1.2) * U, z = (r.c - 0.5) * 1.5 * U;
        rp.setXYZ(j, x, y + 1.1 * U, z + 0.9 * U); rp.setXYZ(j + n, x, y - 0.4 * U, z - 0.9 * U);
      }
      rp.needsUpdate = true;
      r.m.material.color.copy(r.col).lerp(SOG, k.soggy * 0.5);
    }
    if (p.fan) p.fan.rotation.x = t * 18;
    if (p.flag) {
      const fa = p.flagGeo.attributes.position;
      fa.setXYZ(0, -25 * U, 13 * U, 0); fa.setXYZ(1, -25 * U, 8 * U, 0); fa.setXYZ(2, (-35 + Math.sin(t * 10) * 1.5) * U, 10.5 * U, Math.sin(t * 8) * 2 * U);
      fa.needsUpdate = true; p.flagGeo.computeVertexNormals();
    }
  }
  function tint(soggy) {
    paperMat.color.copy(white).lerp(SOG, soggy * 0.55);
    shadeBase.set(PAPERS[L.paper].shade).lerp(new THREE.Color('#56616b'), soggy * 0.6); shadeMat.color.copy(shadeBase);
  }

  function update(f, dt, t) {
    dt = dt || 0; t = t || 0;
    if (f !== st.f) { st.f = f; st.landT = null; }
    const soggy = f ? clamp(f.soggy || 0, 0, 1) : 0;
    const state = f ? f.state : 'flying';
    const spinning = !!(f && (f.boosting || f.motorOn || f.boost || f.thrust > 0) && (f.fuel == null || f.fuel > 0));
    st.spin += dt * (spinning ? 55 : L.motor ? 1.5 : 0);
    if (parts.prop) { parts.prop.rotation.x = st.spin; parts.blur.visible = spinning; parts.prop.children.forEach(b => b.visible = true); }
    if (f) obj.position.set(f.x || 0, f.y || 0, 0);
    if (state === 'landed' || state === 'splash') {
      if (st.landT == null) st.landT = t;
      const age = t - st.landT, k = Math.min(1, age / 0.5), wet = state === 'splash';
      tint(wet ? 1 : soggy);
      if (k < 0.35) {
        ball.visible = false; body.visible = true; body.scale.set(1 - k, 1 - k * 0.5, 1 - k);
        body.rotation.set(0, 0, wet ? -0.2 : 0);
      } else {
        body.visible = false; ball.visible = true;
        const pop = Math.min(1, 0.6 + (k - 0.35) * 1.6); ball.scale.setScalar(pop);
        const r = 13 * U * 0.85;
        if (wet) {
          ball.position.set(0, r * 0.25 + Math.sin(t * 2) * 0.05, 0); ball.rotation.set(Math.sin(t * 1.4) * 0.12, 0.4, Math.sin(t * 1.1) * 0.1);
        } else { ball.position.set(0, r, 0); ball.rotation.set(0.3, 0.8, -0.25 * k); }
      }
      ripple.visible = ripple2.visible = wet;
      if (wet) {
        [ripple, ripple2].forEach((rp, i) => {
          const ph = ((age * 0.6) + i * 0.5) % 1, R = 0.25 + ph * 1.2;
          rp.scale.set(R, R, R); rp.position.y = 0.02; rp.material.opacity = 0.8 * (1 - ph);
        });
      }
      return;
    }
    // flying (or the shop preview without f)
    ball.visible = false; ripple.visible = ripple2.visible = false; body.visible = true; body.scale.set(1, 1, 1);
    tint(soggy);
    if (L.paper === 4) paperMat.emissive.setRGB(0.18 + 0.12 * Math.sin(t * 3), 0.12 + 0.08 * Math.sin(t * 3), 0);
    const speed = f ? Math.hypot(f.vx || 0, f.vy || 0) : 6;
    const flutter = Math.min(1, 0.3 + speed / 30) * (1 - soggy * 0.5);
    const wob = (Math.sin(t * 23) * 1.2 + Math.sin(t * 37) * 0.6) * flutter;
    shapeFrame({ droop: soggy, wob, soggy }, t);
    const turn = f ? clamp(-(f.angVel || 0) * 0.18, -0.45, 0.45) : 0;
    st.bank += (turn - st.bank) * Math.min(1, dt * 6);
    const flut = Math.sin(t * 17) * 0.025 * flutter + Math.sin(t * 5.3) * 0.015;
    const roll = st.bank + Math.sin(t * 4.1) * 0.07 * flutter + Math.sin(t * 13) * 0.02 * flutter;
    const pitch = (f ? (f.angle || 0) : Math.sin(t * 1.2) * 0.08) + flut - soggy * 0.12;
    body.rotation.set(roll, Math.sin(t * 3.3) * 0.02 * flutter, pitch, 'ZYX');
    body.position.y = f ? 0 : Math.sin(t * 1.6) * 0.04;
  }

  function setOwned(o) {
    const n = levels(o);
    if (KEYS.every(k => n[k] === L[k])) return;
    L = n; build(); update(st.f, 0, st.wasT);
  }
  update(null, 0, 0);
  return {
    obj, setOwned, update(f, dt, t) { st.wasT = t || 0; update(f, dt, t); },
    dispose() { obj.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  };
}

// ---------- the catapult and the student ----------
const BANDS = [
  { col: '#d8b98a', n: 1, w: 2.2 }, { col: '#d8b98a', n: 2, w: 2.2 }, { col: '#e94b5a', n: 1, w: 3.4 },
  { col: '#e94b5a', n: 2, w: 3.2 }, { col: 'stripe', n: 2, w: 3.8 }, { col: '#3ddc84', n: 3, w: 3.2, glow: 1 }
];
const PULL_M = 1.0;                      // metres the pouch moves back at full pull
const UP = new THREE.Vector3(0, 1, 0);
function placeStick(mesh, a, b) {        // a unit cylinder (height 1 along y) from a to b
  const d = tmpV.subVectors(b, a), len = d.length();
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / (len || 1)));
  mesh.scale.y = len || 0.001;
  return len;
}
const tmpV = new THREE.Vector3();

export function makeLauncher(scene, world) {
  const w = world || (window.PP && window.PP.world) || {};
  const roof = typeof w.ROOF_Y === 'number' ? w.ROOF_Y : 12;
  const ax = w.LAUNCH && typeof w.LAUNCH.x === 'number' ? w.LAUNCH.x : typeof w.LAUNCH_X === 'number' ? w.LAUNCH_X : 10;
  const handY = w.LAUNCH && typeof w.LAUNCH.y === 'number' ? w.LAUNCH.y - roof : 1.5;
  const obj = new THREE.Group(); obj.name = 'pp3d-launcher'; obj.position.set(ax, roof, 0);
  if (scene) scene.add(obj);
  const st = { pull: 0, angle: 0.35, mood: 'idle', react: null, reactUntil: 0, reactFor: 0, t: 0, look: null, band: 0 };

  // stack of textbooks
  const books = [['#5bb36b', 0.95, 0.64], ['#e2a93b', 0.82, 0.58], ['#3f7cc4', 0.9, 0.62]];
  const pageMat = lam(0xfdfbf2);
  books.forEach(([col, bw, bd], i) => {
    const y = 0.065 + i * 0.13, ox = (i - 1) * 0.04;
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.13, bd), lam(col)); b.position.set(ox, y, (i - 1) * 0.02); obj.add(b);
    const pg = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.06, 0.1, 0.02), pageMat); pg.position.set(ox, y, (i - 1) * 0.02 + bd / 2 + 0.002); obj.add(pg);
    const pg2 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, bd - 0.06), pageMat); pg2.position.set(ox + bw / 2 + 0.002, y, (i - 1) * 0.02); obj.add(pg2);
  });
  const top = 0.39;
  // rulers: two forks across the flight line
  const rulerMat = new THREE.MeshLambertMaterial({ map: rulerTex() });
  const tips = [new THREE.Vector3(0.04, handY + 0.14, -0.3), new THREE.Vector3(0.06, handY + 0.12, 0.3)];
  const bases = [new THREE.Vector3(-0.02, top, -0.14), new THREE.Vector3(0.0, top, 0.14)];
  const clipMat = lam(0x2b2b33);
  for (let i = 0; i < 2; i++) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1, 0.018), rulerMat);
    const tipEnd = tips[i].clone().add(new THREE.Vector3(0, 0.05, i ? 0.02 : -0.02));
    placeStick(r, bases[i], tipEnd); r.rotateY(Math.PI / 2); obj.add(r);
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.09), clipMat); clip.position.copy(bases[i]).add(new THREE.Vector3(0, 0.06, 0)); obj.add(clip);
    const h1 = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.006, 4, 8, Math.PI), new THREE.MeshLambertMaterial({ color: 0xb0b6be }));
    h1.position.copy(clip.position).add(new THREE.Vector3(0, 0.05, 0)); obj.add(h1);
  }
  // pouch: a folded index card
  const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.16), lam(0xfff6d6)); obj.add(pouch);
  // band strands (rebuilt when the band level changes)
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 6);
  let strands = [];
  function buildBand(level) {
    strands.forEach(s => obj.remove(s.m)); strands = [];
    const B = BANDS[level];
    let mat, glowMat = null;
    if (B.col === 'stripe') mat = new THREE.MeshLambertMaterial({ map: stripeTex().clone() });
    else mat = lam(B.col, B.glow ? { emissive: 0x1a6a3a } : null);
    if (mat.map) { mat.map.wrapS = mat.map.wrapT = THREE.RepeatWrapping; mat.map.needsUpdate = true; }
    if (B.glow) glowMat = new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.25, depthWrite: false });
    for (let side = 0; side < 2; side++) for (let i = 0; i < B.n; i++) {
      const off = (i - (B.n - 1) / 2) * (B.w * 0.012 + 0.008);
      const m = new THREE.Mesh(cyl, mat); obj.add(m);
      const g = glowMat ? new THREE.Mesh(cyl, glowMat) : null; if (g) obj.add(g);
      strands.push({ m, g, side, off, r: B.w * 0.006 });
    }
    st.band = level;
  }
  buildBand(0);

  // ----- the student (built facing local +z, turned to face along the course and a little towards the camera) -----
  const kid = new THREE.Group(); kid.position.set(-1.45, top - 0.39, -0.1); kid.rotation.y = 1.05; obj.add(kid);
  const skin = lam(0xf0bd8f), skinD = lam(0xe0a878), navy = lam(0x26365f), shirtM = lam(0xfdfdfb), black = lam(0x1e1a1a), shoeM = lam(0x222222);
  const hips = new THREE.Group(); kid.add(hips);
  const legs = [], feet = [];
  for (const sx of [-0.08, 0.08]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1, 6), skinD); kid.add(l); legs.push(l);
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 6), shirtM); l.add(sock); sock.position.y = -0.38; sock.scale.y = 1;
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.2), shoeM); kid.add(f); feet.push({ m: f, sx });
  }
  const torso = new THREE.Group(); hips.add(torso);
  const shorts = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.2), navy); shorts.position.y = 0; torso.add(shorts);
  const shirt = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.165, 0.42, 8), shirtM); shirt.position.y = 0.28; shirt.scale.z = 0.72; torso.add(shirt);
  const collar = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.07, 3), shirtM); collar.position.set(0, 0.5, 0.04); collar.rotation.x = Math.PI; torso.add(collar);
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.025, 0.01), lam(0x3f7cc4)); badge.position.set(0.08, 0.38, 0.125); torso.add(badge);
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.006, 0.01), lam(0x9aa4ae)); pocket.position.set(-0.08, 0.36, 0.125); torso.add(pocket);
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.12), lam(0xe2a93b)); bag.position.set(0, 0.3, -0.17); torso.add(bag);
  const bagPocket = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.04), lam(0xc98f25)); bagPocket.position.set(0, 0.22, -0.24); torso.add(bagPocket);
  for (const sx of [-0.09, 0.09]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.36, 0.02), lam(0xc98f25)); s.position.set(sx, 0.32, 0.12); torso.add(s); }
  const neck = new THREE.Group(); neck.position.y = 0.55; torso.add(neck);
  const head = new THREE.Group(); head.position.y = 0.17; neck.add(head);
  head.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), skin));
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.168, 10, 6, 0, TAU, 0, Math.PI * 0.5), black); hair.position.y = 0.01; hair.rotation.x = -0.25; head.add(hair);
  const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.05), black); fringe.position.set(0, 0.1, 0.12); fringe.rotation.x = 0.5; head.add(fringe);
  for (const sx of [-1, 1]) { const ear = new THREE.Mesh(new THREE.SphereGeometry(0.035, 5, 4), skin); ear.position.set(sx * 0.16, 0, 0); head.add(ear); }
  const face = new THREE.Group(); face.position.z = 0.15; head.add(face);
  const eyeGeo = new THREE.SphereGeometry(0.022, 6, 4), eyes = [], closed = [];
  for (const sx of [-0.06, 0.06]) {
    const e = new THREE.Mesh(eyeGeo, black); e.position.set(sx, 0.02, 0); e.scale.z = 0.5; face.add(e); eyes.push(e);
    const c = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.007, 3, 8, Math.PI), black); c.position.set(sx, 0.01, 0.005); face.add(c); closed.push(c);
    const ch = new THREE.Mesh(new THREE.CircleGeometry(0.025, 8), new THREE.MeshBasicMaterial({ color: 0xf08a8a, transparent: true, opacity: 0.5 })); ch.position.set(sx * 1.7, -0.04, -0.01); ch.rotation.y = sx * 4; face.add(ch);
  }
  const mouthMat = lam(0x7a3a2a);
  const mouths = {
    smile: new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.008, 3, 10, Math.PI), mouthMat),
    open: new THREE.Mesh(new THREE.CircleGeometry(0.04, 10, Math.PI, Math.PI), lam(0x9a3a3a, { side: THREE.DoubleSide })),
    flat: new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.01), mouthMat),
    o: new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.007, 4, 10), mouthMat),
    wobble: new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.007, 3, 10, Math.PI), mouthMat)
  };
  mouths.smile.rotation.z = Math.PI; mouths.smile.position.y = -0.04;
  mouths.open.position.set(0, -0.05, 0.005);
  mouths.flat.position.y = -0.07; mouths.o.position.y = -0.07; mouths.wobble.position.y = -0.09;
  for (const k in mouths) face.add(mouths[k]);
  // arms (one stick from shoulder to hand) and hands
  const armMat = skinD, sleeveMat = shirtM, arms = [];
  for (const sx of [-1, 1]) {
    const a = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 1, 6), armMat); kid.add(a);
    const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 6), sleeveMat); kid.add(sl);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), skin); kid.add(h);
    arms.push({ sx, a, sl, h, hand: new THREE.Vector3(), sh: new THREE.Vector3() });
  }
  // cheer sparkles and the facepalm sweat drop
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide });
  const sparks = [-1, 1].map(sx => { const m = new THREE.Mesh(new THREE.ShapeGeometry(starShape(0.07, 0.03)), sparkMat); m.position.set(sx * 0.35, 1.6, 0.1); kid.add(m); return m; });
  const drop = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), new THREE.MeshBasicMaterial({ color: 0x7fc4ff })); drop.scale.y = 1.4; head.add(drop);

  const pouchPos = new THREE.Vector3();
  function pouchLocal(pull, angle, out) {
    const back = clamp(pull || 0, 0, 1) * PULL_M;
    return out.set(-Math.cos(angle) * back, handY - Math.sin(angle) * back, 0);
  }
  const local = new THREE.Vector3(), tv = new THREE.Vector3();
  function moodNow(t) {
    if (st.react && t < st.reactUntil) return st.react;
    if (st.react && t >= st.reactUntil) st.react = null;
    if (st.mood === 'cheer' || st.mood === 'facepalm') return st.mood;
    if (st.pull > 0.02) return 'pull';
    return st.mood;
  }
  function update(t) {
    t = t || 0; st.t = t;
    if (st.react && st.reactFor) { st.reactUntil = t + st.reactFor; st.reactFor = 0; }
    const pull = st.pull, angle = st.angle, mood = moodNow(t);
    const sh = pull > 0.7 ? (pull - 0.7) * 0.06 : 0;
    pouchLocal(pull, angle, pouchPos); pouchPos.x += Math.sin(t * 61) * sh; pouchPos.y += Math.cos(t * 53) * sh;
    pouch.position.copy(pouchPos); pouch.rotation.set(0, 0, angle);
    // bands
    const B = BANDS[st.band], thin = 1 - pull * 0.45;
    for (const s of strands) {
      const a = tips[s.side], b = tv.copy(pouchPos).add(new THREE.Vector3(0, 0, s.side ? 0.06 : -0.06));
      const p0 = a.clone(); p0.y += s.off; const p1 = b.clone(); p1.y += s.off;
      const len = placeStick(s.m, p0, p1); s.m.scale.x = s.m.scale.z = s.r * thin;
      if (s.m.material.map) s.m.material.map.repeat.set(1, Math.max(1, len * 14));
      if (s.g) { placeStick(s.g, p0, p1); s.g.scale.x = s.g.scale.z = s.r * thin * 2.4; s.g.material.opacity = 0.18 + 0.1 * Math.sin(t * 5); }
    }
    // student body
    const hop = mood === 'cheer' ? Math.abs(Math.sin(t * 9)) * 0.14 : 0;
    const sway = mood === 'idle' ? Math.sin(t * 1.8) * 0.02 : 0;
    const lean = mood === 'pull' ? -0.12 - pull * 0.2 : mood === 'facepalm' ? 0.2 : mood === 'watch' ? -0.06 : 0;
    const spread = mood === 'pull' ? 0.13 : 0.08;
    hips.position.set(sway, 0.62 + hop, mood === 'pull' ? -0.04 * pull : 0);
    torso.rotation.set(lean, 0, sway * 2);
    const footY = hop * 0.6;
    feet.forEach((F, i) => { F.m.position.set(Math.sign(F.sx) * spread + (mood === 'pull' && i ? 0 : 0), 0.035 + footY, mood === 'pull' ? (i ? 0.1 : -0.16) : 0.02); });
    legs.forEach((l, i) => {
      const foot = feet[i].m.position, hipP = tv.set(Math.sign(feet[i].sx) * 0.08 + sway, 0.56 + hop, hips.position.z);
      placeStick(l, foot.clone().add(new THREE.Vector3(0, 0.04, -0.02)), hipP);
    });
    // head: look at the plane while watching, blink, mouth by mood
    const watchTurn = st.look ? clamp((st.look.x - (obj.position.x - 1.45)) / 60, -0.4, 0.9) : 0.6;
    const watchUp = st.look ? clamp(Math.atan2(st.look.y - roof - 1.4, Math.max(2, Math.abs(st.look.x - obj.position.x))) * 0.6, -0.2, 0.6) : 0.25;
    neck.rotation.set(mood === 'watch' ? -watchUp : mood === 'facepalm' ? 0.35 : mood === 'pull' ? -0.1 : Math.sin(t * 0.7) * 0.05,
      mood === 'watch' ? watchTurn * 0.6 : mood === 'pull' ? 0.35 : Math.sin(t * 0.5) * 0.15, 0);
    const blink = (t % 3.7) < 0.12;
    eyes.forEach(e => { e.visible = mood !== 'cheer' && mood !== 'facepalm'; e.scale.y = blink ? 0.2 : 1; });
    closed.forEach((c, i) => { c.visible = mood === 'cheer' || (mood === 'facepalm' && i === 0); c.rotation.z = mood === 'facepalm' ? Math.PI : 0; });
    for (const k in mouths) mouths[k].visible = false;
    (mood === 'cheer' ? mouths.open : mood === 'facepalm' ? mouths.wobble : mood === 'pull' ? mouths.flat : mood === 'watch' ? mouths.o : mouths.smile).visible = true;
    sparks.forEach((s, i) => { s.visible = mood === 'cheer'; s.position.y = 1.65 + hop + Math.sin(t * 7 + i * 2) * 0.05; s.rotation.z = t * 3 * (i ? 1 : -1); });
    drop.visible = mood === 'facepalm'; drop.position.set(-0.17, 0.08 - ((t * 0.5) % 0.12), 0.08);
    // arms: shoulders follow the torso; hands by mood
    obj.updateMatrixWorld(true);
    const grip = kid.worldToLocal(obj.localToWorld(local.copy(pouchPos)));
    const headP = kid.worldToLocal(head.getWorldPosition(new THREE.Vector3()));
    for (const A of arms) {
      torso.localToWorld(A.sh.set(A.sx * 0.2, 0.46, 0)); kid.worldToLocal(A.sh);
      let h;
      if (mood === 'cheer') h = new THREE.Vector3(A.sx * 0.35, A.sh.y + 0.5 + Math.sin(t * 9) * 0.06 * A.sx, 0.05);
      else if (mood === 'pull') h = grip.clone().add(new THREE.Vector3(A.sx * 0.05, 0, 0));
      else if (mood === 'watch') h = A.sx > 0 ? headP.clone().add(new THREE.Vector3(0.02, 0.12, 0.17)) : new THREE.Vector3(-0.22, A.sh.y - 0.38, 0.02);
      else if (mood === 'facepalm') h = A.sx > 0 ? headP.clone().add(new THREE.Vector3(0.02, 0.0, 0.2)) : new THREE.Vector3(-0.2, A.sh.y - 0.4, 0.04);
      else h = new THREE.Vector3(A.sx * 0.23, A.sh.y - 0.42, Math.sin(t * 1.8) * 0.04 * A.sx);
      const d = h.clone().sub(A.sh), max = 0.56; if (d.length() > max) h = A.sh.clone().addScaledVector(d.normalize(), max);
      A.hand.copy(h); A.h.position.copy(h);
      placeStick(A.a, A.sh, h); A.a.scale.x = A.a.scale.z = 1;
      const elbow = A.sh.clone().lerp(h, 0.35); placeStick(A.sl, A.sh, elbow);
    }
  }
  function setPull(p, angle) { st.pull = clamp(+p || 0, 0, 1); if (typeof angle === 'number' && isFinite(angle)) st.angle = Math.abs(angle) > 1.6 ? angle * Math.PI / 180 : angle; }
  function mood(name, secs) {
    const ok = ['idle', 'pull', 'watch', 'cheer', 'facepalm'];
    if (ok.indexOf(name) < 0) name = 'idle';
    if (secs > 0) { st.react = name; st.reactFor = secs; }
    else { st.mood = name; st.react = null; }
  }
  update(0);
  return {
    obj, setPull, mood, update,
    setOwned(o) { const b = lvl(o, 'band'); if (b !== st.band) buildBand(b); },
    look(x, y) { st.look = x == null ? null : { x, y }; },
    launchPoint(pull, angle) { const p = pouchLocal(pull, angle == null ? st.angle : angle, new THREE.Vector3()); return { x: ax + p.x, y: roof + p.y }; },
    dispose() { if (obj.parent) obj.parent.remove(obj); obj.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  };
}

// ---------- ghost planes ----------
function nameSprite(name, color) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), size = 30, font = '800 ' + size + 'px "Segoe UI", Arial, sans-serif';
  g.font = font; const w = Math.min(420, Math.ceil(g.measureText(name).width) + size * 1.4), h = Math.ceil(size * 1.6);
  c.width = w; c.height = h;
  g.fillStyle = 'rgba(255,253,244,0.92)'; g.strokeStyle = color; g.lineWidth = 5;
  g.beginPath(); g.roundRect(3, 3, w - 6, h - 6, (h - 6) / 2); g.fill(); g.stroke();
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#26304a';
  g.fillText(name, w / 2, h / 2 + 1, w - size);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, sizeAttenuation: false }));
  const H = 0.034; s.scale.set(H * w / h, H, 1); s.renderOrder = 20;
  return s;
}
export function makeGhost(name, color) {
  const col = new THREE.Color(color || '#4aa3df'), tintC = col.clone().lerp(new THREE.Color(1, 1, 1), 0.25);
  const obj = new THREE.Group(); obj.name = 'pp3d-ghost';
  const body = new THREE.Group(); body.rotation.order = 'ZYX'; obj.add(body);
  const mat = new THREE.MeshLambertMaterial({ color: tintC, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: col.clone().multiplyScalar(0.7), transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, flatShading: true });
  const v = (x, y, z) => [x * U, y * U, z * U];
  const pos = [].concat(
    v(32, 0, 0), v(-32, 0, -1), v(-28, 3.5, -22),     // left wing
    v(32, 0, 0), v(-32, 0, 1), v(-28, 3.5, 22),       // right wing
    v(32, 0, 0), v(-32, 0, -1), v(-26, -8, 0),        // keel
    v(32, 0, 0), v(-32, 0, 1), v(-26, -8, 0));
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.addGroup(0, 6, 0); geo.addGroup(6, 6, 1);
  body.add(new THREE.Mesh(geo, [mat, dark]));
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(11 * U, 0), mat); ball.visible = false; ball.position.y = 9 * U; obj.add(ball);
  let tag = nameSprite(String(name || 'Player'), '#' + col.getHexString()); tag.position.y = 0.55; obj.add(tag);
  const st = { tx: 0, ty: 0, ta: 0, has: false, flying: true, a: 0, t: 0 };
  obj.visible = false;
  return {
    obj,
    set(x, y, angle, flying) {
      if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) { obj.visible = false; st.has = false; return; }
      const fl = typeof flying === 'string' ? flying === 'fly' || flying === 'flying' : flying !== false;
      if (!st.has || Math.hypot(x - obj.position.x, y - obj.position.y) > 60) { obj.position.set(x, y, 0); st.a = angle || 0; }
      st.tx = x; st.ty = y; st.ta = angle || 0; st.flying = fl; st.has = true; obj.visible = true;
    },
    update(dt) {
      dt = Math.min(0.1, dt || 0); st.t += dt;
      if (!st.has) return;
      const k = 1 - Math.exp(-dt * 9);
      obj.position.x += (st.tx - obj.position.x) * k; obj.position.y += (st.ty - obj.position.y) * k;
      let da = st.ta - st.a; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU; st.a += da * k;
      body.visible = st.flying; ball.visible = !st.flying;
      body.rotation.set(Math.sin(st.t * 4.1) * 0.08, 0, st.a, 'ZYX');
    },
    setName(n) { obj.remove(tag); tag.material.map.dispose(); tag = nameSprite(String(n || 'Player'), '#' + col.getHexString()); tag.position.y = 0.55; obj.add(tag); },
    dispose() { if (obj.parent) obj.parent.remove(obj); geo.dispose(); tag.material.map.dispose(); }
  };
}
