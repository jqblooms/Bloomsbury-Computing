// Paper Pilot 3D: AIR. The living air and everything in it, drawn in 3D.
//   buildAir(scene, world) -> { update(t, f, camera), handleEvents(events, f), clear(), popup(text, x, y, color), setQuality(q) }
//   world = window.PP.world (thermalsIn, gustsIn, items, groundAt, round).  f = physics flight (x, y, vx, vy, t, soggy, boosting).
//   Axes: three x = course x, y = up, z = across (flight line z = 0).
// Thermals: soft shimmering heat-haze columns (pooled cylinders) with rising sparkles.
// Gusts: wind streaks blowing through the gust area. Rain clouds: fluffy low-poly puffs with rain falling below.
// Items: spinning paper stars, flapping birds, bobbing balloons and kites (instanced, only near the camera).
// Particles: one THREE.Points pool (launch puff, speed streaks, splash, landing scraps, drips, sparkles, feathers),
// a few flat rings, and a small pool of "+N" text sprites. Nothing is allocated per frame.
import * as THREE from 'three';

const NP = 900;                 // particle pool
const SH = { soft: 0, star: 1, glow: 2, scrap: 3, streak: 4, feather: 5, ring: 6, dot: 7 };
const VIEW_BACK = 160, VIEW_AHEAD = 460;     // stream things in this x range around the camera
const MAX_TH = 10, MAX_CLOUD = 8, PUFFS = 11, MAX_STAR = 160, MAX_BIRD = 16, MAX_BAL = 12, MAX_KITE = 12;
const BAL_COL = ['#e8554e', '#f2b134', '#3fa7d6', '#7bc950'];
const KITE_COL = ['#e8554e', '#f2b134', '#3fa7d6', '#b46fd6'];

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function hash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = (a, b) => a + Math.random() * (b - a);

// ---------- particle atlas: 8 white shapes in 512 x 64, tinted per particle ----------
let atlas = null;
function getAtlas() {
  if (atlas) return atlas;
  atlas = canvasTex(512, 64, (g) => {
    const cell = (i, f) => { g.save(); g.translate(i * 64 + 32, 32); f(); g.restore(); };
    const radial = (r, stops) => { const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); stops.forEach(([o, c]) => gr.addColorStop(o, c)); return gr; };
    cell(0, () => { g.fillStyle = radial(30, [[0, 'rgba(255,255,255,.95)'], [0.55, 'rgba(255,255,255,.6)'], [1, 'rgba(255,255,255,0)']]); g.fillRect(-32, -32, 64, 64); });
    cell(1, () => {
      g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 10 : 27, a = -Math.PI / 2 + k * Math.PI / 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.closePath(); g.fillStyle = '#fff'; g.fill();
    });
    cell(2, () => { g.fillStyle = radial(30, [[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]); g.fillRect(-32, -32, 64, 64); });
    cell(3, () => { g.fillStyle = '#fff'; g.fillRect(-20, -14, 40, 28); g.fillStyle = 'rgba(170,200,235,1)'; for (let y = -8; y < 14; y += 7) g.fillRect(-20, y, 40, 2); });
    cell(4, () => { g.scale(1, 0.16); g.fillStyle = radial(31, [[0, 'rgba(255,255,255,1)'], [0.6, 'rgba(255,255,255,.7)'], [1, 'rgba(255,255,255,0)']]); g.beginPath(); g.arc(0, 0, 31, 0, 7); g.fill(); });
    cell(5, () => {
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, 0, 26, 8, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(90,80,70,1)'; g.lineWidth = 2; g.beginPath(); g.moveTo(-30, 0); g.lineTo(24, 0); g.stroke();
    });
    cell(6, () => { g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 24, 0, 7); g.stroke(); g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.arc(-9, -9, 4, 0, 7); g.fill(); });
    cell(7, () => { g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 22, 0, 7); g.fill(); });
  });
  return atlas;
}

const PVERT = `
attribute float aSize; attribute float aAlpha; attribute float aShape; attribute float aRot; attribute float aMode;
attribute vec3 aCol; attribute vec3 aDir;
uniform float uScale; uniform vec2 uRes;
varying float vAlpha; varying float vShape; varying float vRot; varying vec3 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec4 cp = projectionMatrix * mv;
  gl_Position = cp;
  float r = aRot;
  if (aMode > 0.5) {
    vec4 c2 = projectionMatrix * (modelViewMatrix * vec4(position + aDir * 0.04, 1.0));
    vec2 d = (c2.xy / max(c2.w, 0.0001) - cp.xy / max(cp.w, 0.0001)) * uRes;
    r = dot(d, d) > 0.000001 ? -atan(d.y, d.x) : 0.0;
  }
  gl_PointSize = aAlpha > 0.0 ? clamp(aSize * projectionMatrix[1][1] * uScale / max(0.5, -mv.z), 0.0, 220.0) : 0.0;
  vAlpha = aAlpha; vShape = aShape; vRot = r; vCol = aCol;
}`;
const PFRAG = `
uniform sampler2D uMap;
varying float vAlpha; varying float vShape; varying float vRot; varying vec3 vCol;
void main() {
  vec2 p = gl_PointCoord - 0.5; float c = cos(vRot), s = sin(vRot);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) discard;
  vec4 tx = texture2D(uMap, vec2((vShape + p.x) / 8.0, 1.0 - p.y));
  gl_FragColor = vec4(tx.rgb * vCol, tx.a * vAlpha);
  if (gl_FragColor.a < 0.01) discard;
  #include <colorspace_fragment>
}`;

// heat-haze column: open cylinder, wavy rising bands, brighter at the silhouette, fades at the bottom and top
const TVERT = `
varying vec2 vUv; varying float vEdge; varying float vNear;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * normal);
  vEdge = 1.0 - abs(dot(n, normalize(-mv.xyz)));
  vNear = smoothstep(6.0, 45.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const TFRAG = `
uniform float uTime; uniform float uH; uniform float uStr; uniform vec3 uCol; uniform float uPh;
varying vec2 vUv; varying float vEdge; varying float vNear;
void main() {
  float y = vUv.y * uH;
  float a = vUv.x * 6.2832;
  float band = 0.5 + 0.5 * sin(y * 0.55 - uTime * 3.2 + sin(a * 3.0 + uTime * 0.9 + uPh) * 1.6);
  float fade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y));
  float alpha = (0.012 + 0.07 * vEdge * vEdge + 0.03 * band * band) * fade * uStr * vNear;
  gl_FragColor = vec4(uCol * (0.85 + 0.3 * band), alpha);
  #include <colorspace_fragment>
}`;

function starGeometry() {
  const s = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const r = k % 2 ? 0.42 : 1, a = Math.PI / 2 + k * Math.PI / 5;
    if (k === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 1 });
  g.translate(0, 0, -0.11); return g;
}
function wingGeometry(side) {         // flat triangle wing, root on the body, tip out along +z or -z
  const g = new THREE.BufferGeometry();
  const z = side * 1.35;
  g.setAttribute('position', new THREE.Float32BufferAttribute([0.45, 0, 0, -0.35, 0, 0, -0.15, 0, z, 0.45, 0, 0, -0.15, 0, z, -0.35, 0, 0], 3));
  g.computeVertexNormals(); return g;
}
function kiteGeometry() {
  const g = new THREE.BufferGeometry();
  const P = [0, 1.3, 0, -0.85, 0.2, 0, 0, -1.4, 0, 0.85, 0.2, 0];
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]);
  g.computeVertexNormals(); return g;
}
function lambert(color, emi = 0.25, extra = {}) {
  const c = new THREE.Color(color);
  return new THREE.MeshLambertMaterial(Object.assign({ color: c, emissive: c.clone().multiplyScalar(emi), flatShading: true }, extra));
}
function instanced(geo, mat, n) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return m;
}

export function buildAir(scene, world) {
  const root = new THREE.Group(); root.name = 'pp3d-air'; scene.add(root);
  const W = () => world || window.PP && window.PP.world || null;
  let quality = 1, lastT = null, lastFT = 0, lastRound = null;
  const gone = new Set();                 // ids collected this flight (hidden)
  const flee = new Map();                 // bird id -> {t0, x, y, dir}
  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();

  // ================= particles =================
  const pos = new Float32Array(NP * 3), vel = new Float32Array(NP * 3), col = new Float32Array(NP * 3);
  const size = new Float32Array(NP), alpha = new Float32Array(NP), shape = new Float32Array(NP), rot = new Float32Array(NP), mode = new Float32Array(NP);
  const age = new Float32Array(NP), life = new Float32Array(NP), s0 = new Float32Array(NP), s1 = new Float32Array(NP),
    grav = new Float32Array(NP), drag = new Float32Array(NP), spin = new Float32Array(NP), a0 = new Float32Array(NP), fadeIn = new Uint8Array(NP);
  let next = 0;
  const geo = new THREE.BufferGeometry();
  const attr = (name, arr, n) => { const a = new THREE.BufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
  const aPos = attr('position', pos, 3), aDir = attr('aDir', vel, 3), aCol = attr('aCol', col, 3), aSize = attr('aSize', size, 1),
    aAlpha = attr('aAlpha', alpha, 1), aShape = attr('aShape', shape, 1), aRot = attr('aRot', rot, 1), aMode = attr('aMode', mode, 1);
  const pUni = { uMap: { value: getAtlas() }, uScale: { value: 360 }, uRes: { value: new THREE.Vector2(1280, 720) } };
  const pMat = new THREE.ShaderMaterial({ vertexShader: PVERT, fragmentShader: PFRAG, transparent: true, depthWrite: false, uniforms: pUni });
  const points = new THREE.Points(geo, pMat); points.frustumCulled = false; points.renderOrder = 8; root.add(points);
  const rSize = new THREE.Vector2();
  points.onBeforeRender = (renderer) => {
    renderer.getDrawingBufferSize(rSize);
    pUni.uScale.value = rSize.y * 0.5; pUni.uRes.value.set(rSize.x * 0.5, rSize.y * 0.5);
  };

  // x, y, z, vx, vy, vz, life, size start, size end, colour, shape, gravity, drag, spin, alpha, aligned
  function emit(x, y, z, vx, vy, vz, lf, sa, sb, hex, sh, g = 0, dr = 0, sp = 0, al = 1, aligned = 0) {
    const i = next; next = (next + 1) % NP;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
    age[i] = 0; life[i] = lf; s0[i] = sa; s1[i] = sb; size[i] = sa; grav[i] = g; drag[i] = dr; spin[i] = sp; a0[i] = al;
    shape[i] = sh; rot[i] = Math.random() * 6.28; alpha[i] = al; mode[i] = aligned; fadeIn[i] = 0;
    tmpCol.set(hex); col[i * 3] = tmpCol.r; col[i * 3 + 1] = tmpCol.g; col[i * 3 + 2] = tmpCol.b;
    return i;
  }
  const n = (c) => Math.max(1, Math.round(c * quality));
  function sphere(sp, up = 0) {
    let x, y, z, d; do { x = R(-1, 1); y = R(-1, 1); z = R(-1, 1); d = x * x + y * y + z * z; } while (d > 1 || d < 0.01);
    d = Math.sqrt(d); return [x / d * sp, (y / d + up) * sp, z / d * sp];
  }
  function stepParticles(dt) {
    for (let i = 0; i < NP; i++) {
      if (alpha[i] <= 0) continue;
      age[i] += dt;
      const k = age[i] / life[i];
      if (k >= 1) { alpha[i] = 0; continue; }
      const j = i * 3, dm = drag[i] ? Math.max(0, 1 - drag[i] * dt) : 1;
      vel[j] *= dm; vel[j + 1] = vel[j + 1] * dm + grav[i] * dt; vel[j + 2] *= dm;
      pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
      size[i] = s0[i] + (s1[i] - s0[i]) * k;
      rot[i] += spin[i] * dt;
      alpha[i] = a0[i] * Math.min(1, (1 - k) * 2.5) * (fadeIn[i] ? Math.min(1, k * 6) : 1) || 0.0001;
    }
    aPos.needsUpdate = aDir.needsUpdate = aCol.needsUpdate = aSize.needsUpdate = aAlpha.needsUpdate = aShape.needsUpdate = aRot.needsUpdate = aMode.needsUpdate = true;
  }

  // ================= rings (water ripples, star pop) =================
  const ringGeo = new THREE.RingGeometry(0.82, 1, 40);
  const rings = [];
  for (let k = 0; k < 8; k++) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false; m.renderOrder = 7; root.add(m);
    rings.push({ m, age: 0, life: 1, r0: 0, r1: 1, delay: 0, flat: true, on: false });
  }
  let rNext = 0;
  function ring(x, y, z, r0, r1, lf, hex, flat, delay = 0) {
    const g = rings[rNext]; rNext = (rNext + 1) % rings.length;
    g.m.position.set(x, y, z); g.m.material.color.set(hex); g.m.material.opacity = 0; g.m.visible = false;
    g.age = -delay; g.life = lf; g.r0 = r0; g.r1 = r1; g.flat = flat; g.on = true;
  }
  function stepRings(dt, camera) {
    for (const g of rings) {
      if (!g.on) continue;
      g.age += dt; if (g.age < 0) continue;
      const k = g.age / g.life;
      if (k >= 1) { g.on = false; g.m.visible = false; continue; }
      const e = 1 - (1 - k) * (1 - k), r = g.r0 + (g.r1 - g.r0) * e;
      g.m.visible = true; g.m.scale.set(r, r, r); g.m.material.opacity = 0.85 * (1 - k);
      if (g.flat) g.m.rotation.set(-Math.PI / 2, 0, 0); else if (camera) g.m.quaternion.copy(camera.quaternion);
    }
  }

  // ================= "+N" text sprites =================
  const words = [];
  for (let k = 0; k < 6; k++) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 96;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true }));
    sp.visible = false; sp.renderOrder = 12; root.add(sp);
    words.push({ c, g: c.getContext('2d'), tex, sp, age: 0, life: 1, on: false, x: 0, y: 0, z: 0, big: false });
  }
  let wNext = 0;
  function popup(text, x, y, color = '#ffd84a', big = false) {
    const W0 = words[wNext]; wNext = (wNext + 1) % words.length;
    const g = W0.g; g.clearRect(0, 0, 256, 96);
    g.font = 'bold 60px "Segoe Print","Bradley Hand","Comic Sans MS",cursive'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = '#3a2f25'; g.strokeText(String(text), 128, 50, 240);
    g.fillStyle = color; g.fillText(String(text), 128, 50, 240);
    W0.tex.needsUpdate = true; W0.on = true; W0.age = 0; W0.life = 1.2; W0.x = x; W0.y = y; W0.z = 0.5; W0.big = big;
    W0.sp.visible = true;
  }
  const camPos = new THREE.Vector3();
  function stepWords(dt, camera) {
    if (camera) camera.getWorldPosition(camPos);
    for (const W0 of words) {
      if (!W0.on) continue;
      W0.age += dt; const k = W0.age / W0.life;
      if (k >= 1) { W0.on = false; W0.sp.visible = false; continue; }
      W0.sp.position.set(W0.x, W0.y + W0.age * 2.4, W0.z);
      const dist = camera ? Math.max(6, camPos.distanceTo(W0.sp.position)) : 30;
      const pop = k < 0.15 ? 0.6 + k / 0.15 * 0.5 : 1.1 - Math.min(0.1, k - 0.15);
      const h = dist * (W0.big ? 0.1 : 0.075) * pop;
      W0.sp.scale.set(h * 256 / 96, h, 1);
      W0.sp.material.opacity = Math.min(1, (1 - k) * 3);
    }
  }

  // ================= thermals =================
  const thGeo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true); thGeo.translate(0, 0.5, 0);
  const thTime = { value: 0 };
  const thPool = [];
  for (let k = 0; k < MAX_TH; k++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: TVERT, fragmentShader: TFRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uTime: thTime, uH: { value: 60 }, uStr: { value: 1 }, uCol: { value: new THREE.Color('#ffe9b0') }, uPh: { value: k * 1.7 } }
    });
    const m = new THREE.Mesh(thGeo, mat); m.visible = false; m.renderOrder = 5; m.frustumCulled = false; root.add(m);
    thPool.push(m);
  }

  // ================= clouds =================
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  const clouds = instanced(puffGeo, lambert('#ffffff', 0.35), MAX_CLOUD * PUFFS);
  clouds.setColorAt(0, tmpCol.set('#ffffff')); root.add(clouds);
  const layouts = new Map();
  function cloudLayout(id) {
    let L = layouts.get(id); if (L) return L;
    if (layouts.size > 60) layouts.clear();
    const r = rng(hash(id)); L = [];
    for (let k = 0; k < PUFFS; k++) {
      const top = k >= 6, u = top ? (k - 6) / (PUFFS - 7) - 0.5 : k / 5 - 0.5;
      L.push({ x: u * (top ? 1.0 : 1.7) + R2(r, -0.08, 0.08), y: top ? R2(r, 0.2, 0.65) : R2(r, -0.3, -0.1), z: R2(r, -0.3, 0.3),
        s: top ? R2(r, 0.95, 1.3) : R2(r, 0.75, 1.0), top });
    }
    layouts.set(id, L); return L;
  }
  function R2(r, a, b) { return a + (b - a) * r(); }

  // ================= items =================
  const stars = instanced(starGeometry(), lambert('#ffd84a', 0.4), MAX_STAR); root.add(stars);
  const birdBody = instanced(new THREE.ConeGeometry(0.32, 1.5, 5).rotateZ(-Math.PI / 2), lambert('#f4f1ea', 0.3), MAX_BIRD);
  const birdHead = instanced(new THREE.IcosahedronGeometry(0.3, 0), lambert('#f4f1ea', 0.3), MAX_BIRD);
  const birdBeak = instanced(new THREE.ConeGeometry(0.1, 0.35, 4).rotateZ(-Math.PI / 2), lambert('#f2a03d', 0.3), MAX_BIRD);
  const wingMat = lambert('#e6e1d6', 0.3, { side: THREE.DoubleSide });
  const birdWL = instanced(wingGeometry(1), wingMat, MAX_BIRD), birdWR = instanced(wingGeometry(-1), wingMat, MAX_BIRD);
  [birdBody, birdHead, birdBeak, birdWL, birdWR].forEach(m => root.add(m));
  const balloons = instanced(new THREE.IcosahedronGeometry(1, 1), lambert('#ffffff', 0.3), MAX_BAL);
  balloons.setColorAt(0, tmpCol.set('#ffffff'));
  const knots = instanced(new THREE.ConeGeometry(0.18, 0.3, 4), lambert('#ffffff', 0.3), MAX_BAL);
  knots.setColorAt(0, tmpCol.set('#ffffff'));
  const strings = instanced(new THREE.CylinderGeometry(0.03, 0.03, 1, 3).translate(0, -0.5, 0), lambert('#6b5a48', 0.2), MAX_BAL + MAX_KITE);
  const kites = instanced(kiteGeometry(), lambert('#ffffff', 0.3, { side: THREE.DoubleSide }), MAX_KITE);
  kites.setColorAt(0, tmpCol.set('#ffffff'));
  const bows = instanced(new THREE.TetrahedronGeometry(0.45, 0), lambert('#ffffff', 0.3), MAX_KITE * 3);
  bows.setColorAt(0, tmpCol.set('#ffffff'));
  [balloons, knots, strings, kites, bows].forEach(m => root.add(m));
  // kite lines down to the ground: one LineSegments, 2 points per kite
  const klPos = new Float32Array(MAX_KITE * 6);
  const klGeo = new THREE.BufferGeometry(); const klAttr = new THREE.BufferAttribute(klPos, 3); klAttr.setUsage(THREE.DynamicDrawUsage);
  klGeo.setAttribute('position', klAttr); klGeo.setDrawRange(0, 0);
  const kLines = new THREE.LineSegments(klGeo, new THREE.LineBasicMaterial({ color: 0x5b4a3a, transparent: true, opacity: 0.6 }));
  kLines.frustumCulled = false; root.add(kLines);

  function put(im, i, x, y, z, rx, ry, rz, sx, sy, sz) {
    dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz); dummy.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
    dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
  }
  function done(im, c) { im.count = c; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }

  function drawItems(list, t, dt, x0, x1) {
    let ns = 0, nb = 0, nl = 0, nk = 0, nst = 0, nbw = 0, nc = 0;
    for (const it of list) {
      if (gone.has(it.id) && !flee.has(it.id)) continue;
      const x = it.x, y = it.y, h = hash(it.id) % 1000 / 159;
      switch (it.kind) {
        case 'star':
          if (ns >= MAX_STAR) break;
          put(stars, ns++, x, y + Math.sin(t * 2.2 + h) * 0.18, 0, 0, t * 2.6 + h, 0, (it.r || 1.6) * 0.85);
          break;
        case 'bird': {
          if (nb >= MAX_BIRD) break;
          let bx = x, by = y, face = (it.vx || 0) >= 0 ? 0 : Math.PI, flap = Math.sin(t * 11 + h * 3) * 0.75;
          const fl = flee.get(it.id);
          if (fl) {
            const a = t - fl.t0; if (a > 2.2) { flee.delete(it.id); break; }
            bx = fl.x + fl.dir * a * 9; by = fl.y + a * a * 3 + a * 3; face = fl.dir > 0 ? 0 : Math.PI; flap = Math.sin(t * 22) * 0.9;
          } else if (Math.abs(it.vx || 0) < 0.8) flap *= 0.35;              // gliding at the turn
          const c = Math.cos(face), bank = Math.sin(t * 1.3 + h) * 0.12;
          put(birdBody, nb, bx, by, 0, bank, face, 0, 1);
          put(birdHead, nb, bx + c * 0.75, by + 0.2, 0, 0, face, 0, 1);
          put(birdBeak, nb, bx + c * 1.05, by + 0.17, 0, 0, face, 0, 1);
          put(birdWL, nb, bx, by + 0.05, 0, flap + bank, face, 0, 1);
          put(birdWR, nb, bx, by + 0.05, 0, -flap + bank, face, 0, 1);
          nb++;
          break; }
        case 'balloon': {
          if (nl >= MAX_BAL) break;
          const r = (it.r || 2.4) * 0.8, sway = Math.sin(t * 1.4 + h) * 0.08;
          tmpCol.set(BAL_COL[(it.color || 0) % 4]);
          put(balloons, nl, x, y, 0, 0, t * 0.3 + h, sway, r, r * 1.2, r); balloons.setColorAt(nl, tmpCol);
          put(knots, nl, x + sway * r * 1.2, y - r * 1.2, 0, 0, 0, sway, 1); knots.setColorAt(nl, tmpCol);
          if (nst < MAX_BAL + MAX_KITE) put(strings, nst++, x + sway * r * 1.2, y - r * 1.3, 0, 0, 0, sway * 2, 1, 5, 1);
          nl++;
          break; }
        case 'kite': {
          if (nk >= MAX_KITE) break;
          const s = (it.r || 2) * 0.9, tilt = 0.35 + Math.sin(t * 2.1 + h) * 0.12, yaw = Math.sin(t * 0.7 + h) * 0.25;
          tmpCol.set(KITE_COL[(it.color || 0) % 4]);
          put(kites, nk, x, y, 0, 0, yaw, tilt, s); kites.setColorAt(nk, tmpCol);
          for (let b = 0; b < 3 && nbw < MAX_KITE * 3; b++) {
            const d = (b + 1) * 1.1 * s;
            put(bows, nbw, x + Math.sin(tilt) * d * 0.6 + Math.sin(t * 4 + b + h) * 0.4, y - 1.3 * s - d * 0.8, 0, t * 3 + b, 0, 0, 1);
            bows.setColorAt(nbw++, tmpCol.set(b % 2 ? '#ffffff' : KITE_COL[((it.color || 0) + 1) % 4]));
          }
          const gy = groundY(x - 28), j = nk * 6;
          klPos[j] = x; klPos[j + 1] = y - 1.3 * s; klPos[j + 2] = 0; klPos[j + 3] = x - 28; klPos[j + 4] = gy; klPos[j + 5] = 4;
          nk++;
          break; }
        case 'cloud': {
          if (nc >= MAX_CLOUD) break;
          const L = cloudLayout(it.id), rx = it.rx || 30, ry = it.ry || 9;
          for (let k = 0; k < PUFFS; k++) {
            const P = L[k], i = nc * PUFFS + k, sz = ry * 1.05 * P.s;
            put(clouds, i, x + P.x * rx, y + P.y * ry + Math.sin(t * 0.5 + k + h) * 0.3, P.z * rx, 0, k, 0, sz * 1.3, sz * (P.top ? 1 : 0.7), sz * 1.2);
            clouds.setColorAt(i, tmpCol.set(P.top ? '#ffffff' : (it.heavy || 0.8) > 0.8 ? '#a9b3c0' : '#c4ccd6'));
          }
          nc++;
          rainFrom(it, dt);
          break; }
      }
    }
    done(stars, ns); [birdBody, birdHead, birdBeak, birdWL, birdWR].forEach(m => done(m, nb));
    done(balloons, nl); done(knots, nl); done(strings, nst); done(kites, nk); done(bows, nbw); done(clouds, nc * PUFFS);
    klGeo.setDrawRange(0, nk * 2); klAttr.needsUpdate = true;
  }

  function groundY(x) { const w = W(); try { return w && w.groundAt ? w.groundAt(x) : 0; } catch (e) { return 0; } }

  // ================= ambient emitters =================
  function rainFrom(cl, dt) {
    const rx = cl.rx || 30, base = (cl.y || 50) - (cl.ry || 9) * 0.45, g = groundY(cl.x), fall = Math.max(4, base - g);
    let c = rx * (cl.heavy || 0.8) * 2.4 * quality * dt;
    c = Math.floor(c) + (Math.random() < c % 1 ? 1 : 0);
    for (let k = 0; k < c; k++) {
      const vy = -R(20, 26);
      emit(cl.x + R(-0.8, 0.8) * rx, base - R(0, 2), R(-0.4, 0.4) * rx, -1.2, vy, 0, Math.min(4, fall / -vy), 3.4, 3.4, '#7d9cc0', SH.streak, 0, 0, 0, 0.85, 1);
    }
  }
  function rate(perSec, dt) { const c = perSec * quality * dt; return Math.floor(c) + (Math.random() < c % 1 ? 1 : 0); }

  function ambient(f, t, dt, x0, x1) {
    const w = W();
    // thermal columns + rising sparkles
    let th = [];
    try { th = w && w.thermalsIn ? w.thermalsIn(x0, x1, f && typeof f.t === 'number' ? f.t : undefined) || [] : []; } catch (e) { th = []; }
    let k = 0;
    for (; k < th.length && k < MAX_TH; k++) {
      const T = th[k], m = thPool[k], base = T.base != null ? T.base : 0, top = T.top != null ? T.top : base + 80, hgt = Math.max(10, top - base);
      const rad = (T.w || 12) * 0.6;
      m.visible = true; m.position.set(T.x, base, 0); m.scale.set(rad, hgt, rad);
      m.material.uniforms.uH.value = hgt; m.material.uniforms.uStr.value = Math.min(1.3, 0.55 + (T.strength || 2) * 0.17);
      const c = rate(rad * 0.35 * Math.min(2, (T.strength || 2) / 2), dt);
      for (let j = 0; j < c; j++) {
        const a = R(0, 6.283), rr = Math.sqrt(Math.random()) * rad * 0.9;
        const i = emit(T.x + Math.cos(a) * rr, base + R(1, hgt * 0.5), Math.sin(a) * rr, 0, R(3.5, 7), 0, R(2.2, 3.4), R(0.8, 1.3), 0.3,
          j & 1 ? '#fff4c8' : '#ffffff', j % 3 ? SH.glow : SH.star, 0, 0, R(-2, 2), 0.85);
        fadeIn[i] = 1;
      }
    }
    for (; k < MAX_TH; k++) thPool[k].visible = false;
    // gust streaks
    let gs = [];
    try { gs = w && w.gustsIn ? w.gustsIn(x0, x1, f && typeof f.t === 'number' ? f.t : undefined) || [] : []; } catch (e) { gs = []; }
    const yMid = f ? f.y : 30;
    for (const G of gs) {
      const sp = Math.hypot(G.wx || 0, G.wy || 0); if (sp < 0.6) continue;
      const c = rate(Math.min(18, sp * 3) * Math.min(1.6, (G.w || 80) / 80), dt);
      for (let j = 0; j < c; j++) {
        const gx = G.x + R(-1, 1) * (G.w || 80), gy = Math.max(groundY(gx) + 2, yMid + R(-25, 30));
        const i = emit(gx, gy, R(-30, 12), (G.wx || 0) * 3 + Math.sign(G.wx || 1) * 4, (G.wy || 0) * 3, 0, R(0.8, 1.4), R(3, 5), R(4, 6),
          '#ffffff', SH.streak, 0, 0, 0, 0.55, 1);
        fadeIn[i] = 1;
      }
    }
    if (!f || f.state && f.state !== 'flying') return;
    // around the plane: speed streaks, drips when soggy, motor puffs
    const v = Math.hypot(f.vx || 0, f.vy || 0);
    if (v > 13) {
      const c = rate(Math.min(40, (v - 13) * 4), dt);
      for (let j = 0; j < c; j++) {
        emit(f.x - (f.vx || 0) * R(0.03, 0.09), f.y + R(-1.4, 1.4) - (f.vy || 0) * 0.05, R(-1.6, 1.6), (f.vx || 0) * 0.15, (f.vy || 0) * 0.15, 0,
          R(0.18, 0.32), Math.min(4, v * 0.14), Math.min(5, v * 0.18), '#ffffff', SH.streak, 0, 0, 0, 0.7, 1);
      }
    }
    const sog = f.soggy || 0;
    if (sog > 0.15) {
      const c = rate(sog * 14, dt);
      for (let j = 0; j < c; j++)
        emit(f.x + R(-0.5, 0.5), f.y - 0.2, R(-0.6, 0.6), (f.vx || 0) * 0.5, (f.vy || 0) * 0.5 - 1, 0, R(0.5, 0.9), 0.35, 0.3, '#8fc3ee', SH.dot, -18, 0.5);
    }
    if (f.boosting) {
      const c = rate(16, dt);
      for (let j = 0; j < c; j++)
        emit(f.x - (f.vx || 0) * 0.06, f.y, R(-0.2, 0.2), -(f.vx || 0) * 0.1 + R(-0.5, 0.5), R(0, 0.8), R(-0.5, 0.5), R(0.35, 0.6), 0.6, 2.2, '#e9e4da', SH.soft, 0, 2, 0, 0.6);
    }
  }

  // ================= events -> effects =================
  function burstStars(x, y, z, count, cols, sp = 7) {
    for (let a = 0; a < count; a++) {
      const d = sphere(R(sp * 0.5, sp), 0.2);
      emit(x, y, z, d[0], d[1], d[2], R(0.45, 0.85), R(0.7, 1.2), 0.1, cols[a % cols.length], a % 3 ? SH.star : SH.glow, -2, 2.5, R(-6, 6));
    }
  }
  function handleEvents(events, f) {
    if (!events || !events.length) return;
    const now = lastT || 0;
    for (const e of events) {
      if (!e) continue;
      const type = typeof e === 'string' ? e : (e.type || e.kind || e.name);
      const x = e.x != null ? e.x : f ? f.x : 0, y = e.y != null ? e.y : f ? f.y : 0;
      const vx = f ? f.vx || 0 : 0, vy = f ? f.vy || 0 : 0;
      switch (type) {
        case 'star':
          if (e.id) gone.add(e.id);
          burstStars(x, y, 0, n(14), ['#ffd84a', '#ffffff', '#ffb52e']);
          ring(x, y, 0, 0.4, 2.6, 0.35, '#ffd84a', false);
          popup('+' + (e.text || e.value || 1), x, y + 2, '#ffd84a');
          break;
        case 'coin':
          for (let a = 0; a < n(6); a++) emit(x, y, 0, R(-4, 4), R(3, 8), R(-2, 2), R(0.5, 0.8), 0.5, 0.3, '#f7b267', SH.dot, -16);
          popup(e.text || ('+' + (e.value || 5)), x, y + 1.5, '#f7b267');
          break;
        case 'bird':
          if (e.id) { gone.add(e.id); flee.set(e.id, { t0: now, x, y, dir: vx >= 0 ? 1 : -1 }); }
          for (let a = 0; a < n(9); a++)
            emit(x + R(-0.5, 0.5), y + R(-0.5, 0.5), R(-0.5, 0.5), R(-5, 5) + vx * 0.2, R(0, 5), R(-3, 3), R(1.6, 2.6), R(0.8, 1.1), 0.8,
              a & 1 ? '#ffffff' : '#ddd6c8', SH.feather, -2.5, 1.6, R(-3, 3));
          for (let a = 0; a < n(4); a++) { const d = sphere(2); emit(x, y, 0, d[0], d[1], d[2], 0.35, 0.8, 2.5, '#ffffff', SH.soft, 0, 3, 0, 0.6); }
          break;
        case 'balloon': case 'kite': {
          if (e.id) gone.add(e.id);
          const it = lastItems.find(q => q.id === e.id);
          const c1 = type === 'balloon' ? BAL_COL[((it && it.color) || 0) % 4] : KITE_COL[((it && it.color) || 0) % 4];
          burstStars(x, y, 0, n(10), ['#ffffff', '#ffe27a', c1], 8);
          for (let a = 0; a < n(type === 'balloon' ? 10 : 6); a++) {
            const d = sphere(R(3, 7), 0.3);
            emit(x, y, 0, d[0], d[1], d[2], R(0.8, 1.4), 0.6, 0.5, c1, SH.scrap, -6, 1.2, R(-8, 8));
          }
          ring(x, y, 0, 1, 6, 0.35, '#ffffff', false);
          break; }
        case 'thermal': case 'thermal-enter':
          for (let a = 0; a < n(8); a++) {
            const i = emit(x + R(-3, 3), y - R(0, 3), R(-3, 3), 0, R(3, 6), 0, R(1.2, 2), 0.7, 0.3, '#fff4c8', SH.ring, 0, 0, 0, 0.8);
            fadeIn[i] = 1;
          }
          popup('Rising air!', x, y + 3, '#ffffff');
          break;
        case 'splash':
          for (let a = 0; a < n(24); a++)
            emit(x + R(-0.6, 0.6), y + 0.1, R(-0.6, 0.6), R(-4, 4) + vx * 0.15, R(5, 12), R(-4, 4), R(0.6, 1.1), R(0.4, 0.7), 0.25, a % 3 ? '#e8f4ff' : '#8fc3ee', SH.dot, -22);
          for (let a = 0; a < 3; a++) ring(x, Math.max(0.05, y) + 0.05, 0, 0.5, 4 + a * 2.5, 0.9 + a * 0.3, '#ffffff', true, a * 0.08);
          break;
        case 'skip':
          for (let a = 0; a < n(9); a++) emit(x, y + 0.1, R(-0.4, 0.4), R(-2, 2) + vx * 0.3, R(3, 7), R(-2, 2), R(0.4, 0.7), 0.4, 0.2, '#e8f4ff', SH.dot, -20);
          ring(x, Math.max(0.05, y) + 0.05, 0, 0.4, 5, 1.0, '#ffffff', true);
          break;
        case 'land': case 'landed':
          for (let a = 0; a < n(11); a++)
            emit(x + R(-0.5, 0.5), y + 0.2, R(-0.5, 0.5), R(-4, 4) + vx * 0.2, R(2, 7), R(-3, 3), R(1.0, 1.8), R(0.5, 0.8), 0.5,
              a % 3 === 0 ? '#ffd84a' : '#fffdf5', SH.scrap, -9, 1.2, R(-8, 8));
          for (let a = 0; a < n(8); a++)
            emit(x + R(-1, 1), y + 0.3, R(-1, 1), R(-3, 3) + vx * 0.1, R(0.5, 2), R(-1, 1), R(0.5, 0.9), 0.8, 3, e.grass ? '#b8d77a' : '#d8c3a0', SH.soft, 0, 2.5, 0, 0.6);
          break;
        case 'launch':
          for (let a = 0; a < n(14); a++) {
            const ang = R(0, 6.283), s = R(2, 7);
            emit(x, y, 0, Math.cos(ang) * s - vx * 0.08, Math.sin(ang) * s * 0.6, R(-3, 3), R(0.4, 0.8), 0.8, 3.2, a & 1 ? '#d8c3a0' : '#f4efe4', SH.soft, 0, 3, 0, 0.7);
          }
          for (let a = 0; a < n(5); a++) emit(x, y, 0, R(-6, 6) + vx * 0.3, R(-2, 6) + vy * 0.3, R(-2, 2), R(0.3, 0.6), 0.7, 0.2, '#ffd84a', SH.star, 0, 2, R(-6, 6));
          break;
        case 'cloud': case 'soggy':
          for (let a = 0; a < n(type === 'cloud' ? 8 : 5); a++)
            emit(x + R(-0.5, 0.5), y, R(-0.5, 0.5), vx * 0.4 + R(-1, 1), R(-1, 1), R(-1, 1), R(0.5, 0.9), 0.4, 0.3, '#8fc3ee', SH.dot, -18, 0.5);
          break;
        case 'gust': case 'wind':
          for (let a = 0; a < n(8); a++)
            emit(x + 8 + R(-12, 12), y + R(-6, 6), R(-6, 6), (e.wx || 10) * 1.8 + 6, (e.wy || 0) * 1.8, 0, R(0.5, 1), 3, 5, '#ffffff', SH.streak, 0, 0, 0, 0.6, 1);
          break;
      }
    }
  }

  // ================= frame =================
  let lastItems = [];
  function update(t, f, camera) {
    t = +t || 0;
    let dt = lastT == null ? 0.016 : t - lastT; lastT = t;
    if (!(dt > 0)) dt = 0; if (dt > 0.1) dt = 0.1;
    const w = W();
    // a new round or a new flight: show everything again
    let rd = null; try { rd = w && w.round ? w.round() : null; } catch (e) { rd = null; }
    if (rd !== lastRound) { lastRound = rd; gone.clear(); flee.clear(); }
    if (f && typeof f.t === 'number') { if (f.t + 0.5 < lastFT) { gone.clear(); flee.clear(); } lastFT = f.t; }
    thTime.value = t;
    const cx = camera ? camera.position.x : f ? f.x : 0;
    const x0 = cx - VIEW_BACK, x1 = cx + VIEW_AHEAD;
    let list = [];
    try { list = w && w.items ? w.items(x0, x1) || [] : []; } catch (e) { list = []; }
    lastItems = list;
    drawItems(list, t, dt, x0, x1);
    ambient(f, t, dt, x0, x1);
    stepParticles(dt);
    stepRings(dt, camera);
    stepWords(dt, camera);
  }

  function clear() {
    alpha.fill(0); aAlpha.needsUpdate = true;
    for (const g of rings) { g.on = false; g.m.visible = false; }
    for (const W0 of words) { W0.on = false; W0.sp.visible = false; }
    gone.clear(); flee.clear(); lastFT = 0;
  }

  return {
    update, handleEvents, clear, popup,
    setQuality(q) { quality = Math.max(0.2, Math.min(1, +q || 1)); },
    group: root
  };
}
