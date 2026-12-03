// Paper Pilot 3D: scenery.js (SCENERY)
// The course in low-poly flat colour, built once per round from PP.world:
// school (flat roof at ROOF_Y), town (shophouses, gold-roofed temples, tuk-tuks), river (long-tail boats),
// rice fields (palms, huts), karst hills matching HILLS, beach (umbrellas), sea (gentle waves), lighthouse island
// (rotating beam, finish flag at ISLAND_X), open sea. Warm afternoon sky turning to sunset towards the island,
// distant karst silhouettes, soft clouds, fog.
// three.js axes: x = course x, y = up, z = across (flight line z = 0, camera expected on +z looking towards -z).
//
// export function buildScenery(scene, world) -> { update(t, camera), dispose(), root, lights }
// Adds its own hemisphere + sun light unless the scene already has a HemisphereLight. Sets scene.fog.
import * as THREE from 'three';

// ---------- small helpers ----------
function rng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = e => { e = clamp(e, 0, 1); return e * e * (3 - 2 * e); };
const COL = {};
const col = h => COL[h] || (COL[h] = new THREE.Color(h));
const mixc = (a, b, e) => col(a).clone().lerp(col(b), e);
export const wave = (x, z, t) => Math.sin(x * 0.09 + t * 1.3) * 0.22 + Math.sin(z * 0.13 - t * 1.1 + x * 0.03) * 0.18;

// templates: non-indexed position arrays, bottom at y = 0 where it matters
function tpl(g) { const n = g.index ? g.toNonIndexed() : g; return n.attributes.position.array; }
const T = {
  box: tpl(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)),
  boxc: tpl(new THREE.BoxGeometry(1, 1, 1)),
  cyl5: tpl(new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0)),
  cyl8: tpl(new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0)),
  taper8: tpl(new THREE.CylinderGeometry(0.72, 1, 1, 8).translate(0, 0.5, 0)),
  cone4: tpl(new THREE.CylinderGeometry(0, 1, 1, 4).translate(0, 0.5, 0)),
  cone6: tpl(new THREE.CylinderGeometry(0, 1, 1, 6).translate(0, 0.5, 0)),
  cone8: tpl(new THREE.CylinderGeometry(0, 1, 1, 8).translate(0, 0.5, 0)),
  ico: tpl(new THREE.IcosahedronGeometry(1, 0)),
  ball: tpl(new THREE.SphereGeometry(1, 7, 5)),
  gable: (() => {   // ridge along x, x -0.5..0.5, z -0.5..0.5, y 0..1
    const p = [], a = [-0.5, 0, 0.5], b = [0.5, 0, 0.5], c = [0.5, 1, 0], d = [-0.5, 1, 0],
      e = [-0.5, 0, -0.5], f = [0.5, 0, -0.5];
    const q = (A, B, C, D) => p.push(...A, ...B, ...C, ...A, ...C, ...D);
    q(a, b, c, d); q(f, e, d, c); p.push(...a, ...d, ...e, ...b, ...f, ...c);
    return new Float32Array(p);
  })(),
  frond: (() => {   // a drooping palm leaf along +x, length 1
    const p = [], pts = [[0, 0, 0], [0.35, 0.12, 0], [0.7, 0.02, 0], [1, -0.3, 0]], w = [0.08, 0.16, 0.12, 0];
    for (let i = 0; i < 3; i++) {
      const A = pts[i], B = pts[i + 1];
      const a1 = [A[0], A[1], -w[i]], a2 = [A[0], A[1], w[i]], b1 = [B[0], B[1], -w[i + 1]], b2 = [B[0], B[1], w[i + 1]];
      p.push(...a1, ...a2, ...b2, ...a1, ...b2, ...b1);
    }
    return new Float32Array(p);
  })()
};

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function M(x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return _m.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz));
}

// merged flat-coloured triangles, split into x chunks so far chunks can be hidden
const CHUNK = 400;
class Geo {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, k) { this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (let i = 0; i < 3; i++) this.c.push(k.r, k.g, k.b); }
  quad(a, b, c, d, k, k2) { this.tri(a, b, c, k); this.tri(a, c, d, k2 || k); }
  add(t, m, k, jit = 0, r = null) {
    const e = m.elements, P = this.p, Cc = this.c;
    for (let i = 0; i < t.length; i += 9) {
      const f = r ? 1 + (r() - 0.5) * 2 * jit : 1, cr = k.r * f, cg = k.g * f, cb = k.b * f;
      for (let j = i; j < i + 9; j += 3) {
        const x = t[j], y = t[j + 1], z = t[j + 2];
        P.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
        Cc.push(cr, cg, cb);
      }
    }
  }
  geometry() {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}
class Chunks {
  constructor() { this.m = new Map(); }
  at(x) { const i = Math.floor(x / CHUNK); let g = this.m.get(i); if (!g) this.m.set(i, g = new Geo()); return g; }
}

// ---------- main ----------
export function buildScenery(scene, world) {
  const W = world || (window.PP && window.PP.world) || {};
  const ISLAND_X = W.ISLAND_X ?? 5000, COURSE_END = W.COURSE_END ?? 9000;
  const ROOF_Y = W.ROOF_Y ?? 12, RX0 = W.ROOF_X0 ?? -30, RX1 = W.ROOF_X1 ?? 14;
  const ZONES = W.ZONES || [];
  const HILLS = W.HILLS || [];
  const zx = (id, k, d) => { const z = ZONES.find(o => o.id === id); return z ? z[k] : d; };
  const TOWN0 = zx('town', 'x0', 40), TOWN1 = zx('town', 'x1', 900), RIV0 = zx('river', 'x0', 900), RIV1 = zx('river', 'x1', 1040);
  const FLD1 = zx('fields', 'x1', 2000), HIL1 = zx('hills', 'x1', 3000), BCH1 = zx('beach', 'x1', 3200);
  const ISL0 = zx('island', 'x0', 4880), ISL1 = zx('island', 'x1', 5160);
  const ISL_C = (ISL0 + ISL1) / 2, ISL_R = (ISL1 - ISL0) / 2;
  const groundAt = W.groundAt ? x => W.groundAt(x) : () => 0;
  const waterAt = W.waterAt ? x => !!W.waterAt(x) : () => false;

  const root = new THREE.Group(); root.name = 'pp3d-scenery';
  const anim = [];          // per-frame callbacks (t, cam)
  const disposables = [];
  const R = rng(20261203);
  const rr = (a, b) => a + (b - a) * R();
  const pick = a => a[Math.floor(R() * a.length)];

  const matSolid = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  disposables.push(matSolid);
  const S = new Chunks();          // all static land things

  // ---- terrain height field (bumps of HILLS and the island are separate meshes that match groundAt on z = 0) ----
  function landBase(x) {
    if (x <= 40 && x >= -60) return 0;                               // school ground (the roof is the building)
    if (waterAt(x)) return -2.5;
    if (x > 2000 && x < 3000) return 0.4 + 6 * smooth((x - 2000) / 120) * smooth((3000 - x) / 160);
    return groundAt(x);
  }
  function H(x, z) {
    let y = landBase(x);
    const az = Math.abs(z);
    if (x > 2000 && x < 3000 && az > 50) {                            // rolling jungle off the line
      const k = smooth((az - 50) / 80) * smooth((x - 2000) / 120) * smooth((3000 - x) / 160);
      y += k * Math.max(0, 6 + 4 * Math.sin(x * 0.021 + z * 0.017) + 3 * Math.sin(x * 0.051 - z * 0.033));
    }
    if (x < 1040 && x > -400 && !waterAt(x) && z < -160) y += smooth((-z - 160) / 120) * (2 + 2 * Math.sin(x * 0.013));
    return y;
  }
  function groundCol(x, z, y) {
    const az = Math.abs(z);
    if (y < -0.5) return col('#c9b48a');
    if (x < 40) return az < 30 && x > -60 ? col('#d9cfb8') : col('#8fbf5a');
    if (x < RIV0) return (z > 6 && z < 22) ? col('#9a9aa0') : (z > -14 && z <= 6) || (z >= 22 && z < 26) ? col('#d8cfbd') : col('#93c25e');
    if (x < RIV1) return col('#a48a5c');
    if (x < FLD1) return col('#7cb84e');
    if (x < HIL1) return mixc('#5f9e45', '#4b8a3a', clamp((y - 1) / 8, 0, 1));
    if (x < BCH1) return col('#f1dca2');
    return col('#e8d29a');
  }
  {
    const zs = [-480, -360, -260, -190, -140, -100, -70, -45, -26, -14, -6, 0, 6, 12, 22, 26, 40, 70, 110, 170, 260];
    const x0 = -480, x1 = BCH1 + 60;
    let xs = [];
    for (let x = x0; x <= x1; x += 4) xs.push(x);
    // add exact break points (river banks, beach end) so edges are sharp
    [RIV0, RIV0 + 5, RIV1 - 5, RIV1, BCH1].forEach(v => xs.push(v));
    xs = [...new Set(xs)].sort((a, b) => a - b);
    for (let i = 0; i < xs.length - 1; i++) {
      const xa = xs[i], xb = xs[i + 1], g = S.at((xa + xb) / 2);
      for (let j = 0; j < zs.length - 1; j++) {
        const za = zs[j], zb = zs[j + 1];
        const A = [xa, H(xa, za), za], B = [xa, H(xa, zb), zb], Cc = [xb, H(xb, zb), zb], D = [xb, H(xb, za), za];
        const k = groundCol((xa + xb) / 2, (za + zb) / 2, (A[1] + Cc[1]) / 2);
        const f = 1 + (((i * 7 + j * 13) % 5) - 2) * 0.018;
        g.quad(A, B, Cc, D, new THREE.Color(k.r * f, k.g * f, k.b * f));
      }
    }
  }

  // ---- reusable little builders ----
  function tree(g, x, z, s = 1, kind = 0) {
    const y = H(x, z);
    g.add(T.cyl5, M(x, y, z, 0.35 * s, 3 * s, 0.35 * s), col('#7a5a3a'));
    const greens = ['#3f8f3a', '#4ea446', '#2f7d43', '#5aa84a'];
    const n = kind ? 2 : 3;
    for (let i = 0; i < n; i++) g.add(T.ico, M(x + rr(-1, 1) * s, y + (3.2 + i * 0.9 + rr(0, 0.8)) * s, z + rr(-1, 1) * s, (2.2 - i * 0.3) * s, (1.7 - i * 0.2) * s, (2.2 - i * 0.3) * s, rr(0, 6)), col(pick(greens)), 0.08, R);
  }
  function palm(g, x, z, s = 1) {
    const y = H(x, z), h = rr(7, 11) * s, lean = rr(-0.25, 0.25), dir = rr(0, 6.283);
    let px = x, pz = z, py = y;
    const segs = 4;
    for (let i = 0; i < segs; i++) {
      const sh = h / segs, nx = px + Math.cos(dir) * lean * sh * (i + 1) * 0.35, nz = pz + Math.sin(dir) * lean * sh * (i + 1) * 0.35;
      g.add(T.cyl5, M(px, py, pz, 0.28 * s, sh * 1.05, 0.28 * s, 0, (nz - pz) / sh, -(nx - px) / sh), col(i % 2 ? '#8a6a45' : '#9a7650'));
      px = nx; pz = nz; py += sh;
    }
    const fr = ['#2f8a3e', '#3fa34a', '#4cb555'];
    const nf = 7;
    for (let i = 0; i < nf; i++) g.add(T.frond, M(px, py, pz, rr(4, 5.5) * s, 1.6 * s, 3.5 * s, i / nf * 6.283 + rr(-0.2, 0.2), 0, rr(-0.1, 0.25)), col(pick(fr)), 0.08, R);
    g.add(T.ball, M(px + 0.3, py - 0.4, pz, 0.32, 0.32, 0.32), col('#6b4a2a'));
    g.add(T.ball, M(px - 0.2, py - 0.45, pz + 0.3, 0.3, 0.3, 0.3), col('#7a5631'));
  }
  function gableRoof(g, x, y, z, w, h, d, k, ry = 0) { g.add(T.gable, M(x, y, z, w, h, d, ry), k); }
  function hut(g, x, z, s = 1, ry = 0) {      // stilt hut with thatched roof
    const y = H(x, z), c = Math.cos(ry), sn = Math.sin(ry);
    const P = (dx, dz) => [x + dx * c + dz * sn, z - dx * sn + dz * c];
    for (const [dx, dz] of [[-2, -1.6], [2, -1.6], [-2, 1.6], [2, 1.6]]) { const [px, pz] = P(dx * s, dz * s); g.add(T.box, M(px, y - 0.5, pz, 0.3, 2.6 * s + 0.5, 0.3, ry), col('#6e4c2e')); }
    g.add(T.box, M(x, y + 2.1 * s, z, 4.6 * s, 0.25, 3.8 * s, ry), col('#94683d'));
    g.add(T.box, M(x, y + 2.35 * s, z, 4 * s, 2 * s, 3.2 * s, ry), col('#c9905a'), 0.05, R);
    g.add(T.box, M(x + 0.01, y + 2.9 * s, z, 1 * s, 1 * s, 3.25 * s, ry), col('#4a3524'));
    gableRoof(g, x, y + 4.3 * s, z, 5.6 * s, 2.4 * s, 5 * s, col('#d4ae62'), ry);
  }

  // ================= SCHOOL =================
  {
    const g = S.at(0), x0 = RX0, x1 = RX1, zb = -16, zf = 8, w = x1 - x0, cx = (x0 + x1) / 2, d = zf - zb, cz = (zb + zf) / 2;
    g.add(T.box, M(cx, 0, cz, w, ROOF_Y - 0.3, d), col('#f3e6c8'));                     // main block
    g.add(T.box, M(cx, 0, cz, w + 0.2, 1.1, d + 0.2), col('#c46b4a'));                  // red plinth band
    g.add(T.box, M(cx, ROOF_Y - 0.3, cz, w + 0.6, 0.3, d + 0.6), col('#e8dcc0'));       // roof slab top exactly at ROOF_Y
    g.add(T.box, M(cx, ROOF_Y - 0.05, cz, w - 0.4, 0.06, d - 0.4), col('#cfc6b4'));     // roof surface
    for (const [fy, by] of [[3.9, 4.1], [7.8, 8.0]]) g.add(T.box, M(cx, fy, zf + 0.15, w + 0.4, by - fy + 0.25, 0.4), col('#e0cfa8'));   // floor ledges
    for (let fl = 0; fl < 3; fl++) for (let x = x0 + 2.5; x < x1 - 1.5; x += 3.6) {
      const y = 1.4 + fl * 3.9;
      if (fl === 0 && Math.abs(x - cx) < 2) continue;
      g.add(T.box, M(x, y - 0.15, zf + 0.05, 2.3, 2.3, 0.2), col('#ffffff'));
      g.add(T.box, M(x, y, zf + 0.12, 2, 2, 0.2), col('#6fa8d0'));
    }
    g.add(T.box, M(cx, 0, zf + 0.1, 3, 3.2, 0.3), col('#8a4f2e'));                       // door
    g.add(T.box, M(cx, 3.4, zf + 0.3, 8, 0.6, 1.6), col('#2f6fb3'));                     // canopy
    g.add(T.box, M(x0 + 6, ROOF_Y - 2.6, zf + 0.2, 9, 1.6, 0.2), col('#2f6fb3'));        // name board
    g.add(T.box, M(x0 + 6, ROOF_Y - 2.3, zf + 0.32, 8.2, 1, 0.1), col('#f6d35a'));
    // parapets on the back and front edges only (launch edge at x1 stays clear)
    g.add(T.box, M(cx, ROOF_Y, zb + 0.3, w, 0.9, 0.5), col('#e8dcc0'));
    g.add(T.box, M(cx, ROOF_Y, zf - 0.3, w, 0.45, 0.4), col('#e8dcc0'));
    // roof clutter kept away from the catapult (x > -12)
    g.add(T.cyl8, M(x0 + 5, ROOF_Y, zb + 4, 1.5, 2.6, 1.5), col('#3d7fc0'));             // water tank
    g.add(T.box, M(x0 + 5, ROOF_Y, zb + 4, 3.6, 0.5, 3.6), col('#8d8f96'));
    g.add(T.box, M(x0 + 12, ROOF_Y, zb + 3, 4, 2.6, 3.4), col('#e3d6b8'));                // stair hut
    gableRoof(g, x0 + 12, ROOF_Y + 2.6, zb + 3, 4.4, 1.2, 3.8, col('#c9452e'));
    // back wing and hall
    g.add(T.box, M(-48, 0, -30, 26, 8, 16), col('#efe0c0'));
    gableRoof(g, -48, 8, -30, 27, 3.5, 17, col('#c9452e'));
    for (let x = -59; x < -37; x += 3.4) g.add(T.box, M(x, 3.5, -21.9, 1.8, 2.2, 0.2), col('#6fa8d0'));
    // schoolyard: flag pole, fence, trees, goal
    const fx = x0 - 6;
    g.add(T.cyl5, M(fx, 0, 6, 0.12, 13, 0.12), col('#d8d8dc'));
    ['#d8392c', '#ffffff', '#2d3f8f', '#ffffff', '#d8392c'].forEach((c, i) => g.add(T.box, M(fx + 1.8, 12.4 - (i + 1) * 0.42, 6, 3.4, 0.42, 0.05), col(c)));
    for (let x = -60; x < 40; x += 2.5) g.add(T.box, M(x, 0, 24, 0.15, 1.2, 0.15), col('#5a7d4a'));
    g.add(T.box, M(-10, 0.9, 24, 100, 0.1, 0.08), col('#5a7d4a'));
    for (const [x, z] of [[-55, 14], [-44, 18], [20, -22], [30, -40], [-15, -36], [-62, -8]]) tree(g, x, z, 1.1);
    g.add(T.box, M(-48, 0, 14, 0.2, 2.2, 0.2), col('#ffffff')); g.add(T.box, M(-48, 0, 19, 0.2, 2.2, 0.2), col('#ffffff'));
    g.add(T.box, M(-48, 2.2, 16.5, 0.2, 0.2, 5.2), col('#ffffff'));
  }

  // ================= TOWN =================
  const SHOP_COLS = ['#f4c7a1', '#a8d8c8', '#f6e3a3', '#eaa9a3', '#c4d6f0', '#f3efe2', '#d6c3ea', '#bfe3a8'];
  const AWN_COLS = ['#d9473a', '#2f8f83', '#e59b2f', '#3d6fb6', '#c2417a'];
  function shophouse(x, zFront, w, floors, depth) {
    const g = S.at(x), wall = col(pick(SHOP_COLS)), h = floors * 3.4 + 0.8, cz = zFront - depth / 2;
    g.add(T.box, M(x, 0, cz, w, h, depth), wall, 0.04, R);
    g.add(T.box, M(x, h, zFront - 0.3, w, 0.8, 0.6), wall.clone().multiplyScalar(0.86));        // parapet
    g.add(T.box, M(x, 0, zFront + 0.05, w - 0.8, 2.8, 0.2), col('#8d8f96'));                  // shutter
    g.add(T.box, M(x, 0.2, zFront + 0.12, w - 1.8, 2.4, 0.2), col('#3b3f4a'));
    const awn = col(pick(AWN_COLS));
    g.add(T.box, M(x, 3.1, zFront + 0.9, w - 0.2, 0.12, 1.8, 0, -0.25), awn);
    for (let f = 1; f < floors; f++) {
      const y = f * 3.4 + 0.6;
      const nw = Math.max(1, Math.floor(w / 2.4));
      for (let i = 0; i < nw; i++) g.add(T.box, M(x - w / 2 + (i + 0.5) * w / nw, y, zFront + 0.05, w / nw - 0.8, 1.9, 0.2), col('#7fb6d8'));
      g.add(T.box, M(x, y - 0.25, zFront + 0.5, w - 0.2, 0.12, 1, 0), col('#5a5d66'));         // balcony
      g.add(T.box, M(x, y + 0.6, zFront + 0.98, w - 0.2, 0.08, 0.06), col('#5a5d66'));
    }
    if (R() < 0.35) g.add(T.cyl8, M(x + rr(-1, 1), h, cz - 1, 0.8, 1.4, 0.8), col('#3d7fc0'));
    if (R() < 0.25) g.add(T.box, M(x, h, cz, 1.6, 1.6, 0.1, 0, 0, 0), col('#d8d8dc'));
  }
  function temple(x, z) {
    const g = S.at(x), gold = col('#e8b23a'), red = col('#c9452e'), white = col('#fbf6ec');
    g.add(T.box, M(x, 0, z, 30, 1.6, 20), col('#efe7d6'));
    for (let s = 0; s < 4; s++) g.add(T.box, M(x, 0, z + 10 + s * 0.6, 6, 1.6 - s * 0.4, 0.6), col('#e2d8c2'));
    g.add(T.box, M(x, 1.6, z, 22, 7, 12), white);
    for (let i = 0; i < 7; i++) g.add(T.box, M(x - 10.6 + i * 3.53, 1.6, z + 6.2, 0.8, 7, 0.8), col('#f0e6d2'));
    for (let i = 0; i < 3; i++) { g.add(T.box, M(x - 6 + i * 6, 3.4, z + 6.05, 2, 3.6, 0.2), gold); g.add(T.box, M(x - 6 + i * 6, 3.6, z + 6.12, 1.4, 3.1, 0.2), col('#9c3b2b')); }
    const tiers = [[8.4, 28, 4.6, 18, red], [11.2, 22, 4.8, 15, col('#d9562f')], [14.4, 16, 5.6, 12, gold]];
    for (const [y, w, h, d, k] of tiers) {
      gableRoof(g, x, y, z, w, h, d, k);
      g.add(T.box, M(x, y - 0.1, z + d / 2 - 0.1, w, 0.35, 0.35), gold);                      // gold eave trims
      g.add(T.box, M(x, y - 0.1, z - d / 2 + 0.1, w, 0.35, 0.35), gold);
      for (const sx of [-1, 1]) g.add(T.cone6, M(x + sx * w / 2, y + h - 0.2, z, 0.35, 2.4, 0.35, 0, 0, -sx * 0.7), gold);   // chofa horns
    }
    g.add(T.box, M(x, 1.6, z + 6.6, 22.5, 0.4, 1.2), col('#d8cfbd'));
    // chedi beside
    const cx = x + 22, cz = z - 4;
    g.add(T.box, M(cx, 0, cz, 9, 1.2, 9), white);
    g.add(T.box, M(cx, 1.2, cz, 7, 1.2, 7), white);
    g.add(T.taper8, M(cx, 2.4, cz, 3.2, 1.4, 3.2), gold);
    g.add(T.ball, M(cx, 5.2, cz, 3.1, 3.2, 3.1), gold);
    for (let i = 0; i < 5; i++) g.add(T.cyl8, M(cx, 7.8 + i * 0.7, cz, 1.4 - i * 0.2, 0.6, 1.4 - i * 0.2), gold);
    g.add(T.cone8, M(cx, 11.3, cz, 0.6, 7, 0.6), col('#f7d774'));
    for (const dx of [-12, 12]) tree(g, x + dx, z + 14, 1.2);
  }
  {
    const temples = [310, 655];
    const skip = x => temples.some(t => x > t - 22 && x < t + 38);
    let x = TOWN0 + 8;
    while (x < TOWN1 - 12) {
      const w = rr(4.8, 7);
      if (skip(x) || R() < 0.07) { x += w + rr(2, 8); continue; }
      shophouse(x + w / 2, -9, w, 2 + Math.floor(R() * 3), 12);
      x += w + (R() < 0.12 ? rr(5, 9) : 0.05);
    }
    x = TOWN0 + 4;
    while (x < TOWN1 + 30) {                        // second row, taller and further back
      const w = rr(6, 10);
      if (R() < 0.15) { x += w; continue; }
      shophouse(x + w / 2, -48 - rr(0, 6), w, 3 + Math.floor(R() * 3), 14);
      x += w + rr(0.1, 3);
    }
    temples.forEach(t => temple(t, -40));
    // road furniture: power poles with sagging wires, street trees, food carts on the near side
    for (let px = TOWN0 + 6; px < TOWN1; px += 28) {
      const g = S.at(px);
      g.add(T.box, M(px, 0, -6.5, 0.35, 9, 0.35), col('#a7a49c'));
      g.add(T.box, M(px, 8.2, -6.5, 0.2, 0.2, 2.4), col('#a7a49c'));
      for (const dz of [-0.9, 0, 0.9]) g.add(T.box, M(px + 14, 7.6 + Math.abs(dz) * 0.2, -6.5 + dz, 28, 0.06, 0.06), col('#2b2b30'));
      if ((px / 28 | 0) % 3 === 0) tree(g, px + 10, 25, 0.9, 1);
    }
    for (let i = 0; i < 9; i++) {                   // food carts with umbrellas on the far pavement
      const cx = rr(TOWN0 + 30, TOWN1 - 30), g = S.at(cx);
      g.add(T.box, M(cx, 0.4, -4, 2.2, 1.2, 1.2), col(pick(['#e8553b', '#3d6fb6', '#2f8f83'])));
      g.add(T.cyl5, M(cx, 0, -4, 0.06, 3, 0.06), col('#5a5d66'));
      g.add(T.cone8, M(cx, 2.6, -4, 1.8, 0.8, 1.8), col(pick(['#f2b630', '#d9473a', '#ffffff'])));
    }
    // white road markings
    for (let mx = TOWN0 + 4; mx < TOWN1; mx += 8) S.at(mx).add(T.box, M(mx, 0, 14, 3.5, 0.03, 0.3), col('#f2f2ee'));
  }

  // ================= RIVER =================
  {
    const g = S.at(RIV0 + 70);
    // road bridge across the river behind the flight line
    const bz = -70;
    g.add(T.box, M((RIV0 + RIV1) / 2, 3.4, bz, RIV1 - RIV0 + 30, 0.8, 9), col('#c9c1ae'));
    g.add(T.box, M((RIV0 + RIV1) / 2, 4.2, bz + 4.3, RIV1 - RIV0 + 30, 0.9, 0.3), col('#e2dccb'));
    g.add(T.box, M((RIV0 + RIV1) / 2, 4.2, bz - 4.3, RIV1 - RIV0 + 30, 0.9, 0.3), col('#e2dccb'));
    for (let x = RIV0 + 20; x < RIV1 - 10; x += 32) g.add(T.box, M(x, -2.5, bz, 2, 6, 7), col('#b3ab98'));
    // stilt houses on both banks
    for (let i = 0; i < 6; i++) {
      const left = i % 2 === 0, x = left ? RIV0 + rr(-14, -4) : RIV1 + rr(4, 14), z = -110 - i * 45 + rr(-8, 8);
      hut(S.at(x), x, z, 1.15, left ? Math.PI / 2 : -Math.PI / 2);
    }
    for (let i = 0; i < 14; i++) { const left = R() < 0.5; palm(S.at(left ? RIV0 : RIV1), left ? RIV0 - rr(2, 18) : RIV1 + rr(2, 18), rr(-300, 60) + (R() < 0.3 ? 0 : -40), 0.95); }
    // little wooden pier
    g.add(T.box, M(RIV1 - 10, 0.5, 30, 14, 0.3, 3), col('#94683d'));
    for (let x = RIV1 - 16; x < RIV1; x += 3) g.add(T.box, M(x, -2, 31.4, 0.25, 2.8, 0.25), col('#6e4c2e'));
  }

  // ================= RICE FIELDS =================
  {
    const X0 = RIV1 + 20, X1 = FLD1 - 10;
    const pad = ['#9fd35a', '#86c548', '#b5dd6a', '#6fb544', '#a7cf66'], flooded = ['#7fb8a8', '#93c7b0'];
    for (let x = X0; x < X1; x += 32) for (let z = -360; z < 140; z += 26) {
      if (z < 6 && z + 26 > -6 && R() < 0.0) continue;
      const g = S.at(x), wet = R() < 0.18, k = col(wet ? pick(flooded) : pick(pad));
      const y = 0.46, xa = x + 1.2, xb = x + 30.8, za = z + 1.2, zb = z + 24.8;
      g.quad([xa, y, za], [xa, y, zb], [xb, y, zb], [xb, y, za], k);
      if (!wet && R() < 0.5) for (let r = 0; r < 4; r++) { const rz = za + 3 + r * 5.5; g.quad([xa + 0.5, y + 0.03, rz], [xa + 0.5, y + 0.03, rz + 0.9], [xb - 0.5, y + 0.03, rz + 0.9], [xb - 0.5, y + 0.03, rz], k.clone().multiplyScalar(0.88)); }
    }
    for (let i = 0; i < 55; i++) { const x = rr(X0, X1); let z = rr(-340, 120); if (Math.abs(z) < 14) z += z < 0 ? -16 : 16; palm(S.at(x), x, z, rr(0.85, 1.15)); }
    for (let i = 0; i < 9; i++) { const x = rr(X0 + 30, X1 - 30); let z = rr(-300, 60); if (Math.abs(z) < 18) z = -30; hut(S.at(x), x, z, rr(0.9, 1.2), rr(-0.4, 0.4)); }
    for (let i = 0; i < 18; i++) { const x = rr(X0, X1), z = pick([-1, 1]) * rr(30, 300); tree(S.at(x), x, z > 130 ? 120 : z, rr(0.9, 1.3)); }
    // farmers' hats in the paddies (tiny cones), a scarecrow line of flags
    for (let i = 0; i < 16; i++) { const x = rr(X0, X1), z = rr(-200, 80); if (Math.abs(z) < 10) continue; const g = S.at(x); g.add(T.box, M(x, 0.4, z, 0.4, 1.2, 0.3), col(pick(['#3d6fb6', '#d8392c', '#e8b04a']))); g.add(T.cone8, M(x, 1.6, z, 0.75, 0.45, 0.75), col('#e9cf8a')); }
  }

  // ================= HILLS (karst bumps matching HILLS on the flight line) =================
  function karst(g, cx, cz, h, w, opts = {}) {
    const ang = opts.ang || 10, rings = opts.rings || 9, exact = !!opts.exact, steep = opts.steep || 0, rmax = (opts.rmax || 1.6) * w;
    const prof = r => exact ? h * Math.exp(-2.2 * (r / w) * (r / w)) : h * Math.max(0, 1 - Math.pow(r / rmax, 2.6 + steep));
    const jit = [];
    for (let j = 0; j < ang; j++) jit.push(exact && (j === 0 || j === ang / 2) ? 1 : rr(0.78, 1.25));
    const pt = (i, j) => {
      const r = rmax * i / rings, a = j / ang * Math.PI * 2, f = jit[j % ang];
      return [cx + Math.cos(a) * r * f, prof(r) - (i === rings ? 3 : 0), cz + Math.sin(a) * r * f];
    };
    const rock = ['#cfc6b0', '#bdb39b', '#d8cdb3', '#b9a98a'], green = ['#4f8f3e', '#3f7f36', '#5f9e45'];
    for (let i = 0; i < rings; i++) for (let j = 0; j < ang; j++) {
      const a = pt(i, j), b = pt(i, j + 1), c = pt(i + 1, j + 1), d = pt(i + 1, j);
      const yAvg = (a[1] + c[1]) / 2, slope = Math.abs(a[1] - d[1]) / (rmax / rings);
      const k = col(yAvg > h * 0.78 || slope < 0.55 || yAvg < h * 0.12 ? pick(green) : pick(rock));
      const f = 1 + (R() - 0.5) * 0.1;
      if (i === 0) g.tri(a, c, d, new THREE.Color(k.r * f, k.g * f, k.b * f));
      else g.quad(a, b, c, d, new THREE.Color(k.r * f, k.g * f, k.b * f));
    }
    if (opts.trees) for (let i = 0; i < opts.trees; i++) {
      const r = rr(0.1, 0.5) * w, a = rr(0, 6.283), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (exact && Math.abs(z) < 6) continue;
      g.add(T.ico, M(x, prof(r) - 0.5, z, rr(2, 3.4), rr(1.6, 2.6), rr(2, 3.4), rr(0, 6)), col(pick(green)), 0.1, R);
    }
  }
  {
    for (const hl of HILLS) karst(S.at(hl.x), hl.x, 0, hl.h, hl.w, { exact: true, ang: 12, rings: 12, trees: 6 });
    for (let i = 0; i < 26; i++) {               // towers behind the line and a few low ones in front
      const x = rr(2030, 2980), back = R() < 0.82, z = back ? -rr(110, 420) : rr(90, 160);
      const h = back ? rr(35, 110) : rr(18, 34), w = back ? rr(28, 60) : rr(18, 28);
      karst(S.at(x), x, z, h, w, { ang: 9, rings: 6, rmax: 1, steep: rr(0, 3), trees: 5 });
    }
    for (let i = 0; i < 60; i++) { const x = rr(2010, 2990); let z = rr(-100, 80); if (Math.abs(z) < 25) z += z < 0 ? -25 : 25; tree(S.at(x), x, z, rr(1, 1.6)); }
  }

  // ================= BEACH =================
  {
    const X0 = HIL1 + 5, X1 = BCH1 - 20;
    const umb = ['#e34a6f', '#f2b630', '#3fb0d9', '#e8553b', '#ffffff', '#2fae8f'];
    for (let i = 0; i < 26; i++) {
      const x = rr(X0 + 10, X1), z = R() < 0.75 ? -rr(10, 120) : rr(12, 40), y = H(x, z), g = S.at(x);
      g.add(T.cyl5, M(x, y, z, 0.07, 3, 0.07), col('#f6f2ea'));
      g.add(T.cone8, M(x, y + 2.4, z, 2.2, 0.9, 2.2, rr(0, 1)), col(pick(umb)), 0.06, R);
      if (R() < 0.6) g.add(T.box, M(x + 1.6, y + 0.2, z + 0.4, 1.9, 0.25, 0.7, rr(-0.3, 0.3)), col(pick(['#ffffff', '#f2b630', '#3fb0d9'])));
      if (R() < 0.4) g.add(T.box, M(x - 1.4, y, z + 1, 1.6, 0.05, 0.9, rr(0, 3)), col(pick(['#d8392c', '#3d6fb6', '#f2c230'])));   // towel
    }
    for (let i = 0; i < 22; i++) { const x = rr(HIL1 - 20, X1 - 30); let z = rr(-200, 60); if (Math.abs(z) < 14) z = -20; palm(S.at(x), x, z, rr(0.9, 1.15)); }
    // beach shack
    const sx = X0 + 40, sz = -60, sy = H(sx, sz), g = S.at(sx);
    g.add(T.box, M(sx, sy, sz, 8, 3.2, 6), col('#c9905a'));
    gableRoof(g, sx, sy + 3.2, sz, 9.5, 2.2, 7.5, col('#d4ae62'));
    g.add(T.box, M(sx, sy + 1, sz + 3.05, 6, 1.4, 0.2), col('#3fb0d9'));
    // foam line along the shore
    for (let z = -470; z < 250; z += 10) S.at(BCH1).add(T.box, M(BCH1 - 2 + Math.sin(z * 0.1) * 2, -0.05, z + 5, 4, 0.18, 10.2), col('#f6fbff'));
  }

  // ================= ISLAND =================
  const islandY = r => r > ISL_R ? 2 - (r - ISL_R) * 0.6 : 2 + 20 * Math.cos(Math.PI * r / (2 * ISL_R)) ** 2;
  const LH = { x: ISLAND_X + 40, z: -32 };
  {
    const g = S.at(ISL_C), ang = 16, rings = 16, rmax = ISL_R + 8;
    const jit = []; for (let j = 0; j < ang; j++) jit.push(j === 0 || j === ang / 2 ? 1 : rr(0.85, 1.15));
    const pt = (i, j) => { const r = rmax * i / rings, a = j / ang * Math.PI * 2, f = jit[j % ang]; return [ISL_C + Math.cos(a) * r, (i === rings ? -2.5 : islandY(r)), Math.sin(a) * r * f]; };
    for (let i = 0; i < rings; i++) for (let j = 0; j < ang; j++) {
      const a = pt(i, j), b = pt(i, j + 1), c = pt(i + 1, j + 1), d = pt(i + 1, j);
      const r = rmax * (i + 0.5) / rings;
      const k = col(r > ISL_R - 6 ? '#ecd59a' : r > ISL_R * 0.72 ? pick(['#bdb39b', '#cfc6b0']) : pick(['#5f9e45', '#4f8f3e', '#6aab4c']));
      if (i === 0) g.tri(a, c, d, k); else g.quad(a, b, c, d, k);
    }
    for (let i = 0; i < 16; i++) { const a = rr(0, 6.283), r = rr(20, ISL_R * 0.7), x = ISL_C + Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(z) < 10 || Math.hypot(x - LH.x, z - LH.z) < 14) continue; palmAtY(g, x, islandY(Math.hypot(x - ISL_C, z)), z); }
    function palmAtY(gg, x, y, z) {
      const s = rr(0.9, 1.1), h = rr(7, 10) * s;
      gg.add(T.cyl5, M(x, y - 0.5, z, 0.28, h + 0.5, 0.28, 0, rr(-0.1, 0.1), rr(-0.1, 0.1)), col('#8a6a45'));
      for (let i = 0; i < 7; i++) gg.add(T.frond, M(x, y + h, z, rr(4, 5.2), 1.5, 3.4, i / 7 * 6.283, 0, rr(-0.1, 0.25)), col(pick(['#2f8a3e', '#3fa34a', '#4cb555'])), 0.08, R);
    }
    // lighthouse (static parts)
    const by = islandY(Math.hypot(LH.x - ISL_C, LH.z)) - 1;
    LH.y = by;
    g.add(T.cyl8, M(LH.x, by, LH.z, 4.2, 1.6, 4.2), col('#d8cfbd'));
    for (let i = 0; i < 6; i++) g.add(T.taper8, M(LH.x, by + 1.6 + i * 3, LH.z, 2.6 - i * 0.22, 3, 2.6 - i * 0.22), col(i % 2 ? '#d8392c' : '#f6f2ea'));
    LH.top = by + 19.6;
    g.add(T.cyl8, M(LH.x, LH.top, LH.z, 2.3, 0.4, 2.3), col('#2b2b30'));                 // gallery
    g.add(T.cyl8, M(LH.x, LH.top + 0.4, LH.z, 1.3, 2.2, 1.3), col('#fff1a8'));           // lamp room
    g.add(T.cone8, M(LH.x, LH.top + 2.6, LH.z, 1.7, 1.8, 1.7), col('#d8392c'));
    g.add(T.box, M(LH.x + 7, by, LH.z + 3, 6, 3, 5), col('#f6f2ea'));                    // keeper's hut
    gableRoof(g, LH.x + 7, by + 3, LH.z + 3, 7, 1.8, 6, col('#d8392c'));
    // finish post base
    const fy = groundAt(ISLAND_X);
    g.add(T.cyl5, M(ISLAND_X, fy - 1, -7, 0.2, 13, 0.2), col('#f6f2ea'));
    g.add(T.ball, M(ISLAND_X, fy + 12, -7, 0.45, 0.45, 0.45), col('#f2c230'));
    g.add(T.box, M(ISLAND_X, fy - 0.5, -7, 2.5, 0.8, 2.5), col('#8d8f96'));
  }

  // ================= SEA ROCKS (small karst islets off the line) =================
  for (let i = 0; i < 16; i++) {
    const x = rr(BCH1 + 150, COURSE_END - 200), z = R() < 0.85 ? -rr(180, 520) : rr(130, 200);
    if (x > ISL0 - 60 && x < ISL1 + 60 && z > -200) continue;
    karst(S.at(x), x, z, rr(18, 70), rr(14, 34), { ang: 8, rings: 5, rmax: 1, steep: rr(1, 4), trees: 3 });
  }

  // ---- build static meshes ----
  const chunkMeshes = [];
  for (const [i, g] of S.m) {
    const geo = g.geometry(); if (!geo) continue;
    const mesh = new THREE.Mesh(geo, matSolid);
    mesh.userData.x0 = i * CHUNK - 150; mesh.userData.x1 = (i + 1) * CHUNK + 150;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    root.add(mesh); chunkMeshes.push(mesh); disposables.push(geo);
  }

  // ================= WATER =================
  const uTime = { value: 0 };
  const waterMat = new THREE.MeshLambertMaterial({ color: col('#2fa3c4'), flatShading: true });
  waterMat.onBeforeCompile = s => {
    s.uniforms.uTime = uTime;
    s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
      vec4 wpW = modelMatrix * vec4(transformed, 1.0);
      transformed.y += sin(wpW.x * 0.09 + uTime * 1.3) * 0.22 + sin(wpW.z * 0.13 - uTime * 1.1 + wpW.x * 0.03) * 0.18;`);
  };
  const riverMat = waterMat.clone(); riverMat.color = col('#4f9e8f'); riverMat.onBeforeCompile = waterMat.onBeforeCompile;
  const farSeaMat = new THREE.MeshLambertMaterial({ color: col('#2a95b8') });
  disposables.push(waterMat, riverMat, farSeaMat);
  function grid(w, d, cw) { const g = new THREE.PlaneGeometry(w, d, Math.max(1, Math.round(w / cw)), Math.max(1, Math.round(d / cw))); g.rotateX(-Math.PI / 2); disposables.push(g); return g; }
  const river = new THREE.Mesh(grid(RIV1 - RIV0, 760, 8), riverMat);
  river.position.set((RIV0 + RIV1) / 2, 0, -110); root.add(river);
  // the wave patch follows the camera over the sea; a flat far sea sits just below it
  const seaPatch = new THREE.Mesh(grid(900, 520, 9), waterMat);
  seaPatch.position.set(BCH1 + 450, 0, -110); root.add(seaPatch);
  const farSea = new THREE.Mesh(new THREE.PlaneGeometry(COURSE_END - BCH1 + 8000, 6000).rotateX(-Math.PI / 2), farSeaMat);
  farSea.position.set((BCH1 + COURSE_END + 8000) / 2 - 10, -0.35, -1500); root.add(farSea); disposables.push(farSea.geometry);
  // sea floor shade near the shore so the beach edge does not look cut
  const shelf = new THREE.Mesh(new THREE.PlaneGeometry(60, 1400).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: col('#7cd0d0') }));
  shelf.position.set(BCH1 + 20, -0.3, -300); root.add(shelf); disposables.push(shelf.geometry, shelf.material);

  // ================= MOVING THINGS (instanced) =================
  function geoFrom(build) { const g = new Geo(); build(g); const geo = g.geometry(); disposables.push(geo); return geo; }
  // tuk-tuk, facing +x, length ~3.2
  const tukGeo = geoFrom(g => {
    g.add(T.box, M(0, 0.45, 0, 3.2, 1.1, 1.5), col('#ffffff'));
    g.add(T.box, M(-0.4, 1.55, 0, 2.6, 0.12, 1.6), col('#f2c230'));
    for (const [x, z] of [[-1.5, 0.7], [-1.5, -0.7], [0.8, 0.7], [0.8, -0.7]]) g.add(T.box, M(x, 1.55, z, 0.1, -1, 0.1), col('#2b2b30'));
    g.add(T.box, M(1.1, 0.9, 0, 0.1, 0.8, 1.2), col('#bfe3f3'));
    g.add(T.box, M(-0.8, 0.9, 0, 1, 0.5, 1.2), col('#1b1b22'));
    for (const [x, z] of [[-1.1, 0.75], [-1.1, -0.75], [1.3, 0]]) g.add(T.cyl8, M(x, 0.35, z, 0.35, 0.25, 0.35, 0, Math.PI / 2), col('#222226'));
    g.add(T.ball, M(1.6, 0.75, 0, 0.14, 0.14, 0.14), col('#fff4a8'));
  });
  const boatGeo = geoFrom(g => {      // long-tail boat, facing +x, length ~9
    g.add(T.box, M(0, 0, 0, 8, 0.9, 1.6), col('#ffffff'));
    g.add(T.box, M(-0.3, 0.9, 0, 8.4, 0.15, 1.7), col('#c9905a'));
    g.add(T.cone4, M(4.6, 0.1, 0, 1.4, 1.6, 0.8, 0, 0, -Math.PI / 2 + 0.25), col('#8a5a34'));
    g.add(T.box, M(-3.8, 1, 0, 0.9, 0.7, 0.8), col('#55575c'));
    g.add(T.box, M(-5.6, 0.7, 0, 3.4, 0.08, 0.08, 0, 0, 0.2), col('#3a3a3a'));
    g.add(T.box, M(0.4, 1.05, 0, 3.4, 0.1, 1.6), col('#e8553b'));
    for (const x of [-1.1, 1.9]) g.add(T.box, M(x, 1, 0, 0.1, 0.8, 0.1), col('#d9a441'));
    g.add(T.box, M(-3.2, 1, 0.2, 0.5, 1, 0.5), col('#2f4f7a'));
    g.add(T.ball, M(-3.2, 2.2, 0.2, 0.28, 0.28, 0.28), col('#4a3426'));
    // ribbon at the bow
    g.add(T.box, M(4.9, 1.6, 0, 0.12, 0.8, 0.12), col('#e34a6f'));
  });
  const instMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  disposables.push(instMat);
  const TUK_COLS = ['#2d6fc4', '#d8392c', '#1f9a7a', '#7b4cc2'];
  const tuks = [];
  const tukMesh = new THREE.InstancedMesh(tukGeo, instMat, 14);
  for (let i = 0; i < 14; i++) {
    tuks.push({ x: rr(TOWN0, TOWN1), dir: i % 2 ? -1 : 1, v: rr(6, 11), ph: rr(0, 6) });
    tukMesh.setColorAt(i, col(TUK_COLS[i % 4]));
  }
  tukMesh.frustumCulled = false; root.add(tukMesh);
  const BOAT_COLS = ['#ffffff', '#f6d35a', '#9fd3e8', '#f2a3a3'];
  const boats = [];
  for (let i = 0; i < 5; i++) boats.push({ river: true, x: RIV0 + 30 + (i % 3) * 32, z: rr(-400, 120), dir: i % 2 ? -1 : 1, v: rr(4, 8), ph: rr(0, 6) });
  for (let i = 0; i < 10; i++) boats.push({ river: false, x: rr(BCH1 + 40, ISL0 - 80), z: -rr(30, 320), dir: 0, v: 0, ph: rr(0, 6), ry: rr(0, 6.283) });
  for (let i = 0; i < 3; i++) boats.push({ river: false, x: ISL_C + rr(-60, 60), z: rr(-ISL_R - 40, -ISL_R - 10), dir: 0, v: 0, ph: rr(0, 6), ry: rr(0, 6.283) });
  const boatMesh = new THREE.InstancedMesh(boatGeo, instMat, boats.length);
  boats.forEach((b, i) => boatMesh.setColorAt(i, col(BOAT_COLS[i % 4])));
  boatMesh.frustumCulled = false; root.add(boatMesh);
  const _o = new THREE.Object3D();
  anim.push((t, dt) => {
    for (let i = 0; i < tuks.length; i++) {
      const k = tuks[i];
      k.x += k.dir * k.v * dt;
      if (k.x > TOWN1 - 5) k.x = TOWN0 + 5; if (k.x < TOWN0 + 5) k.x = TOWN1 - 5;
      _o.position.set(k.x, 0.02 + Math.abs(Math.sin(t * 9 + k.ph)) * 0.05, k.dir > 0 ? 17.5 : 10.5);
      _o.rotation.set(0, k.dir > 0 ? 0 : Math.PI, 0); _o.scale.setScalar(1.1); _o.updateMatrix();
      tukMesh.setMatrixAt(i, _o.matrix);
    }
    tukMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      if (b.river) {
        b.z += b.dir * b.v * dt;
        if (b.z > 150) b.z = -420; if (b.z < -420) b.z = 150;
        _o.position.set(b.x, wave(b.x, b.z, t) - 0.35, b.z);
        _o.rotation.set(Math.sin(t * 1.7 + b.ph) * 0.04, b.dir > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
      } else {
        _o.position.set(b.x, wave(b.x, b.z, t) - 0.4, b.z);
        _o.rotation.set(Math.sin(t * 1.3 + b.ph) * 0.06, b.ry + Math.sin(t * 0.2 + b.ph) * 0.1, Math.sin(t * 1.1 + b.ph) * 0.05);
      }
      _o.scale.setScalar(1); _o.updateMatrix();
      boatMesh.setMatrixAt(i, _o.matrix);
    }
    boatMesh.instanceMatrix.needsUpdate = true;
  });

  // ---- lighthouse beam (rotates) ----
  const beamMat = new THREE.MeshBasicMaterial({ color: col('#fff3b0'), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const beamGeo = new THREE.ConeGeometry(9, 90, 10, 1, true); beamGeo.translate(0, -45, 0); beamGeo.rotateZ(Math.PI / 2);   // apex at origin, opens along +x
  disposables.push(beamMat, beamGeo);
  const beam = new THREE.Group();
  const b1 = new THREE.Mesh(beamGeo, beamMat), b2 = new THREE.Mesh(beamGeo, beamMat); b2.rotation.y = Math.PI;
  beam.add(b1, b2); beam.position.set(LH.x, LH.top + 1.5, LH.z); root.add(beam);
  const lampMat = new THREE.MeshBasicMaterial({ color: col('#fff6c8'), fog: false }); disposables.push(lampMat);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), lampMat); lamp.position.copy(beam.position); root.add(lamp); disposables.push(lamp.geometry);
  anim.push(t => { beam.rotation.y = t * 0.9; beamMat.opacity = 0.15 + 0.05 * Math.sin(t * 3); });

  // ---- finish flag (waves on the CPU, few vertices) ----
  const flagTex = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 80; const x = c.getContext('2d');
    x.fillStyle = '#f6f2ea'; x.fillRect(0, 0, 128, 80);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) if ((i + j) % 2) { x.fillStyle = '#2b2b30'; x.fillRect(i * 16, j * 16, 16, 16); }
    x.fillStyle = '#f2c230'; x.beginPath();
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 11 : 26, a = -Math.PI / 2 + k * Math.PI / 5; x.lineTo(64 + Math.cos(a) * r, 40 + Math.sin(a) * r); }
    x.closePath(); x.fill(); x.strokeStyle = '#b3801c'; x.lineWidth = 3; x.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const flagGeo = new THREE.PlaneGeometry(6, 3.75, 10, 1);
  const flagMat = new THREE.MeshLambertMaterial({ map: flagTex, side: THREE.DoubleSide });
  disposables.push(flagTex, flagGeo, flagMat);
  const flag = new THREE.Mesh(flagGeo, flagMat);
  const fBase = groundAt(ISLAND_X);
  flag.position.set(ISLAND_X + 3.1, fBase + 9.9, -7); root.add(flag);
  const fpos = flagGeo.attributes.position, fx0 = Float32Array.from(fpos.array);
  anim.push((t, dt, cam, near) => {
    if (!near(ISLAND_X)) return;
    for (let i = 0; i < fpos.count; i++) {
      const x = fx0[i * 3] + 3;
      fpos.array[i * 3 + 2] = Math.sin(x * 1.1 - t * 5) * 0.35 * (x / 6);
    }
    fpos.needsUpdate = true; flagGeo.computeVertexNormals();
  });

  // ================= SKY, SUN, FOG, LIGHTS =================
  const SKY = [
    { p: 0.00, top: '#4fa9e6', mid: '#93d0f0', hor: '#fbe8b8', sun: '#fff6cf' },
    { p: 0.40, top: '#4596dc', mid: '#9ccbe9', hor: '#fdd9a0', sun: '#fff0b8' },
    { p: 0.75, top: '#4a74c2', mid: '#c8a9c4', hor: '#ffc48a', sun: '#ffd98a' },
    { p: 1.00, top: '#3f4f9e', mid: '#d98a8f', hor: '#ffb469', sun: '#ffc070' }
  ];
  const skyU = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, hor: { value: new THREE.Color() },
    sunCol: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0.4, 0.5, -0.8).normalize() } };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 sunCol; uniform vec3 sunDir; varying vec3 vP;
      void main(){ vec3 d = normalize(vP); float h = d.y;
        vec3 c = mix(hor, mid, smoothstep(0.0, 0.22, h)); c = mix(c, top, smoothstep(0.22, 0.75, h));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        c += sunCol * (pow(s, 6.0) * 0.22 + pow(s, 60.0) * 0.5);
        c = mix(c, sunCol * 1.15, smoothstep(0.9985, 0.9992, s));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), skyMat);
  sky.renderOrder = -10; sky.frustumCulled = false; root.add(sky); disposables.push(sky.geometry, skyMat);

  // soft clouds (merged puffs), drift slowly
  const cloudGroup = new THREE.Group(); root.add(cloudGroup);
  {
    const cg = new Geo();
    for (let i = 0; i < 70; i++) {
      const x = rr(-500, COURSE_END + 600), z = -rr(150, 900), y = rr(110, 230), n = 4 + Math.floor(R() * 5), s = rr(8, 18);
      for (let k = 0; k < n; k++) cg.add(T.ico, M(x + (k - n / 2) * s * 0.9 + rr(-3, 3), y + rr(-2, 4) - Math.abs(k - n / 2) * s * 0.15, z + rr(-6, 6), s * rr(0.8, 1.3), s * rr(0.5, 0.75), s * rr(0.7, 1)), col(R() < 0.5 ? '#ffffff' : '#f6f1ea'), 0.05, R);
    }
    const geo = cg.geometry(); disposables.push(geo);
    const cm = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: col('#ffffff'), emissiveIntensity: 0.6 }); disposables.push(cm);
    cloudGroup.add(new THREE.Mesh(geo, cm)); cloudGroup.userData.mat = cm;
  }

  // distant karst silhouettes: unlit, follow the camera with a little parallax
  const silMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: true });
  const sil = new THREE.Group(); root.add(sil); disposables.push(silMat);
  {
    const g = new Geo();
    const layer = (zOff, hs, k) => {
      for (let x = -1800; x < 3200; x += rr(40, 120)) {
        const h = rr(40, 140) * hs, w = rr(30, 80), ang = 7, rr0 = [];
        for (let j = 0; j < ang; j++) rr0.push(rr(0.7, 1.3));
        const pt = (i, j) => { const r = w * i / 3, a = j / ang * 6.283; return [x + Math.cos(a) * r * rr0[j % ang], i === 3 ? -40 : h * (1 - Math.pow(i / 3, 2.4)), zOff + Math.sin(a) * r * 0.5 * rr0[j % ang]]; };
        for (let i = 0; i < 3; i++) for (let j = 0; j < ang; j++) {
          const a = pt(i, j), b = pt(i, j + 1), c = pt(i + 1, j + 1), d = pt(i + 1, j);
          const kk = k.clone().multiplyScalar(0.92 + 0.08 * (1 - i / 3));
          if (i === 0) g.tri(a, c, d, kk); else g.quad(a, b, c, d, kk);
        }
      }
    };
    layer(-60, 0.8, new THREE.Color(0.86, 0.86, 0.9));
    layer(0, 1.15, new THREE.Color(0.74, 0.74, 0.82));
    const geo = g.geometry(); disposables.push(geo);
    sil.add(new THREE.Mesh(geo, silMat));
  }

  const fog = new THREE.Fog(0xfbe8b8, 260, 1350);
  const prevFog = scene.fog, prevBg = scene.background;
  scene.fog = fog; scene.background = new THREE.Color(0xfbe8b8);
  let hemi = null, sun = null;
  const hasLights = (() => { let f = false; scene.traverse(o => { if (o.isHemisphereLight) f = true; }); return f; })();
  if (!hasLights) {
    hemi = new THREE.HemisphereLight(0xe4f1ff, 0x8a6f52, 1.75);
    sun = new THREE.DirectionalLight(0xfff0d8, 1.9);
    sun.position.set(300, 600, 500); sun.target.position.set(0, 0, 0);
    root.add(hemi, sun, sun.target);
  }

  scene.add(root);

  // ---- per frame ----
  const tmpA = new THREE.Color(), tmpB = new THREE.Color();
  function skyAt(p, out) {
    for (let i = 1; i < SKY.length; i++) {
      if (p <= SKY[i].p || i === SKY.length - 1) {
        const a = SKY[i - 1], b = SKY[i], e = smooth((p - a.p) / (b.p - a.p));
        out.top.copy(col(a.top)).lerp(col(b.top), e); out.mid.copy(col(a.mid)).lerp(col(b.mid), e);
        out.hor.copy(col(a.hor)).lerp(col(b.hor), e); out.sun.copy(col(a.sun)).lerp(col(b.sun), e);
        return out;
      }
    }
  }
  const skyNow = { top: skyU.top.value, mid: skyU.mid.value, hor: skyU.hor.value, sun: skyU.sunCol.value };
  let lastT = null, lastP = -1;
  const camPos = new THREE.Vector3();
  function update(t, camera) {
    t = +t || 0;
    const dt = lastT === null ? 0 : clamp(t - lastT, 0, 0.1); lastT = t;
    uTime.value = t;
    if (camera) camera.getWorldPosition(camPos); else camPos.set(0, 20, 60);
    const cx = camPos.x;
    const far = camera && camera.far ? camera.far : 2000;
    const near = x => x > cx - 500 && x < cx + 1600;
    // chunk culling by x
    for (const m of chunkMeshes) m.visible = m.userData.x1 > cx - 700 && m.userData.x0 < cx + fog.far + 300;
    // sky follows the camera and fills most of the far plane
    sky.position.copy(camPos); sky.scale.setScalar(far * 0.9);
    const p = clamp(cx / ISLAND_X, 0, 1);
    if (Math.abs(p - lastP) > 0.002) {
      lastP = p;
      skyAt(p, skyNow);
      fog.color.copy(skyNow.hor); scene.background.copy(skyNow.hor);
      const el = 0.62 - 0.5 * p;                               // sun sinks towards the island
      skyU.sunDir.value.set(0.55, Math.sin(el), -0.8).normalize();
      silMat.color.copy(tmpA.copy(skyNow.hor).lerp(tmpB.set(0x7b84c4), 0.5 + 0.08 * p));
      cloudGroup.userData.mat.emissive.copy(skyNow.sun).lerp(skyNow.hor, 0.4);
      if (hemi) { hemi.color.copy(tmpA.set(0xe4f1ff).lerp(skyNow.hor, 0.35 * p)); hemi.intensity = 1.75 - 0.25 * p; }
      if (sun) { sun.color.copy(tmpA.set(0xfff0d8).lerp(skyNow.sun, 0.4 + 0.4 * p)); sun.intensity = 1.9 - 0.2 * p; }
    }
    // far scenery
    const silDist = Math.min(far * 0.82, 1150);
    sil.position.set(cx * 0.88, -8, camPos.z - silDist);
    sil.scale.set(1, silDist / 1150 + 0.1, 1);
    cloudGroup.position.x = (t * 1.2) % 400;
    // wave patch follows the camera over the sea (snapped to its cells so the waves do not slide)
    const sx = Math.max(BCH1 + 450, Math.round(cx / 9) * 9);
    seaPatch.position.x = sx; seaPatch.visible = cx > BCH1 - 900;
    river.visible = near(RIV0);
    tukMesh.visible = near(TOWN0) || near(TOWN1);
    beam.visible = lamp.visible = flag.visible = near(ISLAND_X);
    for (const f of anim) f(t, dt, camera, near);
  }

  function dispose() {
    scene.remove(root);
    if (scene.fog === fog) scene.fog = prevFog || null;
    scene.background = prevBg || null;
    disposables.forEach(d => { try { d.dispose(); } catch (e) { } });
    tukMesh.dispose(); boatMesh.dispose();
  }

  update(0, null);
  return { update, dispose, root, lights: { hemi, sun }, fog };
}
