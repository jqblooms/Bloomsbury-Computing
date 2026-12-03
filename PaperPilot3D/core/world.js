/* Paper Pilot: world.js (WORLD)
 * The course (school -> town -> river -> rice fields -> hills -> beach -> sea -> lighthouse island),
 * the living air (thermals, wind gusts, rain clouds) and the items in the air.
 * Classic script, adds PP.world. Units: metres, seconds. Ground y=0 under the school.
 *
 * PP.world.newRound(seed)        new air + items for one break (deterministic per seed)
 * PP.world.groundAt(x) -> y      top of ground or water surface (water surface is y=0)
 * PP.world.waterAt(x) -> bool    true over the river and the sea
 * PP.world.zoneAt(x) -> {id, name, x0, x1}
 * PP.world.air(x, y, t) -> {wx, wy, rain, thermal}   wind in m/s, rain 0..1, thermal = id or -1
 * PP.world.items(x0, x1) -> [{id, kind, x, y, r, ...}]  kinds: star, bird, cloud, balloon, kite
 * PP.world.thermalsIn(x0, x1, t) -> [{id, x, w, top, strength, src}]  for shimmer drawing
 * PP.world.collect(f) -> events (each thing once per flight). Does not change f.
 *   {type:'star', id, x, y, value}
 *   {type:'bird', id, x, y, dvx, dvy, spin}       a bump: add dvx/dvy to velocity, spin to angVel
 *   {type:'balloon'|'kite', id, x, y, dvx, dvy}   a bounce upwards
 *   {type:'cloud', id, x, y}                      flew into a rain cloud (soggy comes from air().rain)
 *   {type:'thermal', id, x}                       first time inside this thermal column
 *   {type:'zone', id, name, x}                    crossed into a new zone
 *   {type:'island', x}                            first time past ISLAND_X
 * PP.world.resetFlight()         forget what was collected (newRound does this too)
 */
(function () {
  'use strict';
  var PP = window.PP = window.PP || {};

  var ISLAND_X = 5000;
  var COURSE_END = 9000;      // free play continues past the island over open sea
  var CELL = 50;              // bucket size for x range queries
  var PLANE_R = 1.2;          // collision radius of the plane

  // ---- fixed course layout (same every round) ----
  var ZONES = [
    { id: 'school', name: 'School',          x0: -60,  x1: 40 },
    { id: 'town',   name: 'Town',            x0: 40,   x1: 900 },
    { id: 'river',  name: 'River',           x0: 900,  x1: 1040 },
    { id: 'fields', name: 'Rice Fields',     x0: 1040, x1: 2000 },
    { id: 'hills',  name: 'Hills',           x0: 2000, x1: 3000 },
    { id: 'beach',  name: 'Beach',           x0: 3000, x1: 3200 },
    { id: 'sea',    name: 'Sea',             x0: 3200, x1: 4880 },
    { id: 'island', name: 'Lighthouse Island', x0: 4880, x1: 5160 },
    { id: 'open',   name: 'Open Sea',        x0: 5160, x1: Infinity }
  ];
  var ROOF_Y = 12, ROOF_X0 = -30, ROOF_X1 = 14;

  // seeded RNG (mulberry32)
  function rng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rr(r, a, b) { return a + (b - a) * r(); }
  function smooth(e) { e = e < 0 ? 0 : e > 1 ? 1 : e; return e * e * (3 - 2 * e); }

  // limestone hills: fixed bumps (course never changes, only the air does)
  var HILLS = [];
  (function () {
    var r = rng(7331), x = 2060;
    while (x < 2940) {
      var w = rr(r, 45, 110), h = rr(r, 18, 58);
      HILLS.push({ x: x + w, w: w, h: h });
      x += w * rr(r, 1.2, 2.0);
    }
  })();

  function zoneIndex(x) {
    for (var i = 0; i < ZONES.length; i++) if (x < ZONES[i].x1) return i;
    return ZONES.length - 1;
  }
  function zoneAt(x) { return ZONES[Math.max(0, zoneIndex(x))]; }

  function waterAt(x) {
    return (x > 905 && x < 1035) || (x > 3200 && x < 4880) || x >= 5160;
  }

  function groundAt(x) {
    if (x >= ROOF_X0 && x <= ROOF_X1) return ROOF_Y;          // the school roof
    if (x > 900 && x < 1040) {                                // river banks dip to the water
      if (waterAt(x)) return 0;
      return 0.6 * (x < 905 ? (905 - x) / 5 : (x - 1035) / 5);
    }
    if (x < 1040) return 0;
    if (x < 2000) return 0.4;                                 // rice paddies, a little raised
    if (x < 3000) {
      var y = 0.4 + 6 * smooth((x - 2000) / 120) * smooth((3000 - x) / 160);
      for (var i = 0; i < HILLS.length; i++) {
        var hh = HILLS[i], d = (x - hh.x) / hh.w;
        if (d > -1.6 && d < 1.6) {
          var b = Math.exp(-d * d * 2.2) * hh.h;
          if (b > y) y = b;                                   // steep karst bumps, not added together
        }
      }
      return y;
    }
    if (x < 3200) return Math.max(0, 1.5 * (3200 - x) / 200);  // beach slopes into the sea
    if (x < 4880) return 0;
    if (x < 5160) {                                           // island: a rounded rock with the lighthouse
      var u = (x - 4880) / 280;
      return 2 + 20 * Math.sin(Math.PI * u) * Math.sin(Math.PI * u);
    }
    return 0;
  }

  // thermal sources per zone: how often, how strong, how wide
  var SOURCES = {
    school: { every: 0,   s: [0, 0],     w: [0, 0],   top: [0, 0],    label: '' },
    town:   { every: 110, s: [2.2, 4.2], w: [8, 16],  top: [55, 110], label: 'roof' },
    river:  { every: 0,   s: [0, 0],     w: [0, 0],   top: [0, 0],    label: '' },
    fields: { every: 170, s: [1.6, 3.0], w: [16, 30], top: [70, 130], label: 'field' },
    hills:  { every: 200, s: [2.4, 4.6], w: [12, 22], top: [100, 170], label: 'rock' },
    beach:  { every: 90,  s: [1.8, 2.8], w: [10, 18], top: [50, 90],  label: 'sand' },
    sea:    { every: 380, s: [0.9, 1.7], w: [18, 34], top: [40, 80],  label: 'sea' },
    island: { every: 140, s: [2.0, 3.0], w: [10, 16], top: [60, 100], label: 'rock' },
    open:   { every: 0,   s: [0, 0],     w: [0, 0],   top: [0, 0],    label: '' }
  };

  // ---- per-round state ----
  var R = null;          // { seed, wind, thermals, gusts, clouds, items, buckets... }
  var got = {};          // collected / entered ids for this flight
  var lastZone = -1, simT = 0;

  function bucketize(list, getX0, getX1) {
    var b = {};
    for (var i = 0; i < list.length; i++) {
      var c0 = Math.floor(getX0(list[i]) / CELL), c1 = Math.floor(getX1(list[i]) / CELL);
      for (var c = c0; c <= c1; c++) (b[c] || (b[c] = [])).push(list[i]);
    }
    return b;
  }
  function fromBuckets(b, x0, x1) {
    var out = [], seen = {}, c0 = Math.floor(x0 / CELL), c1 = Math.floor(x1 / CELL);
    for (var c = c0; c <= c1; c++) {
      var arr = b[c]; if (!arr) continue;
      for (var i = 0; i < arr.length; i++) if (!seen[arr[i].id]) { seen[arr[i].id] = 1; out.push(arr[i]); }
    }
    return out;
  }

  function newRound(seed) {
    seed = (seed === undefined ? (Date.now() & 0x7fffffff) : seed) >>> 0;
    var r = rng(seed * 2654435761 + 12345);
    var nid = 0;
    R = { seed: seed, thermals: [], gusts: [], clouds: [], items: [] };
    R.wind = rr(r, -0.6, 2.2);                     // steady breeze, mostly a gentle tailwind

    // thermals: walk each zone, place columns with jittered spacing
    for (var z = 0; z < ZONES.length; z++) {
      var Z = ZONES[z], S = SOURCES[Z.id];
      if (!S.every) continue;
      var x = Z.x0 + rr(r, 0.2, 0.8) * S.every;
      while (x < Math.min(Z.x1, COURSE_END) - 10) {
        if (!waterAt(x) || Z.id === 'sea') {
          var w = rr(r, S.w[0], S.w[1]);
          R.thermals.push({
            id: 'th' + (nid++), zone: Z.id, src: S.label, x: x, w: w,
            s: rr(r, S.s[0], S.s[1]), top: rr(r, S.top[0], S.top[1]),
            drift: rr(r, 4, 14), per: rr(r, 9, 22), ph: rr(r, 0, 6.283),
            pulse: rr(r, 0.15, 0.35), pper: rr(r, 5, 11)
          });
        }
        x += S.every * rr(r, 0.6, 1.5);
      }
    }
    // gusts: patches of moving air that come and go
    for (var gx = rr(r, 150, 300); gx < COURSE_END; gx += rr(r, 260, 520)) {
      var over = waterAt(gx);
      R.gusts.push({
        id: 'g' + (nid++), x: gx, w: rr(r, 50, 140),
        wx: rr(r, -3, 5) * (over ? 1.3 : 1), wy: rr(r, -1.6, 1.4),
        per: rr(r, 6, 14), ph: rr(r, 0, 6.283), duty: rr(r, 0.35, 0.6)
      });
    }
    // rain clouds
    for (var cx = rr(r, 500, 900); cx < COURSE_END; cx += rr(r, 420, 900)) {
      var cl = { id: 'c' + (nid++), kind: 'cloud', x0: cx, x: cx, y: rr(r, 28, 95), rx: rr(r, 22, 45), ry: rr(r, 7, 12),
                 r: 0, heavy: rr(r, 0.6, 1) };
      cl.r = cl.rx;
      R.clouds.push(cl); R.items.push(cl);
    }

    // stars: along good lines. 1) a glide line from the roof, 2) stacks inside thermals, 3) arcs at random heights
    function star(x, y) { if (y > groundAt(x) + 2.5) R.items.push({ id: 's' + (nid++), kind: 'star', x: x, y: y, r: 1.6, value: 1 }); }
    var glide = rr(r, 6.5, 8);                     // a decent plane loses 1 m per ~7 m early on
    for (var sx = 30; sx < 230; sx += 14) star(sx, ROOF_Y + 6 - (sx - 30) / glide);
    for (var i = 0; i < R.thermals.length; i++) {
      var th = R.thermals[i];
      if (r() < 0.55) {                            // climb the column, collect the stack
        var base = rr(r, 12, 30), n = 3 + Math.floor(r() * 4);
        for (var k = 0; k < n; k++) star(th.x + rr(r, -2, 2), base + k * 7);
      }
    }
    for (var ax = rr(r, 250, 400); ax < COURSE_END; ax += rr(r, 140, 300)) {
      var ay = groundAt(ax) + rr(r, 10, 55) + Math.min(60, ax / 80), n2 = 4 + Math.floor(r() * 4), up = rr(r, -1, 1) * 3;
      for (var j = 0; j < n2; j++) star(ax + j * 8, ay + up * Math.sin(j / (n2 - 1) * Math.PI) * 2 - j * 0.6);
    }
    // birds (bump), balloons and kites (bounce up)
    for (var bx = rr(r, 200, 400); bx < COURSE_END; bx += rr(r, 160, 380)) {
      R.items.push({ id: 'b' + (nid++), kind: 'bird', x0: bx, y0: groundAt(bx) + rr(r, 8, 60), x: bx, y: 0, r: 1.4,
                     amp: rr(r, 6, 16), per: rr(r, 4, 9), ph: rr(r, 0, 6.283), dir: r() < 0.5 ? -1 : 1 });
    }
    for (var kx = rr(r, 300, 600); kx < 3300; kx += rr(r, 350, 700)) {
      var kite = !waterAt(kx) && r() < 0.5;
      R.items.push({ id: 'k' + (nid++), kind: kite ? 'kite' : 'balloon', x0: kx, y0: groundAt(kx) + rr(r, kite ? 15 : 10, kite ? 35 : 45),
                     x: kx, y: 0, r: kite ? 2 : 2.4, amp: rr(r, 1, 3), per: rr(r, 3, 6), ph: rr(r, 0, 6.283),
                     color: Math.floor(r() * 4) });
    }
    for (var q = 0; q < R.items.length; q++) if (R.items[q].y0 === undefined) { R.items[q].x0 = R.items[q].x; R.items[q].y0 = R.items[q].y; }

    var maxW = 0;
    for (var m = 0; m < R.thermals.length; m++) maxW = Math.max(maxW, R.thermals[m].w * 2.5 + R.thermals[m].drift);
    R.thBuckets = bucketize(R.thermals, function (t) { return t.x - maxW; }, function (t) { return t.x + maxW; });
    R.gBuckets = bucketize(R.gusts, function (g) { return g.x - g.w * 1.5; }, function (g) { return g.x + g.w * 1.5; });
    // movers (birds, kites, balloons, clouds) get a wide reach so x-range queries still find them
    R.itBuckets = bucketize(R.items, function (it) { return it.x0 - (it.kind === 'cloud' ? 400 : (it.amp || 0) + 20); },
                                     function (it) { return it.x0 + (it.kind === 'cloud' ? 400 : (it.amp || 0) + 20); });
    resetFlight();
    return R;
  }

  function resetFlight() { got = {}; lastZone = -1; simT = 0; }

  function moveItem(it, t) {
    if (it.kind === 'bird') {
      var a = t * 6.283 / it.per + it.ph;
      it.x = it.x0 + Math.sin(a) * it.amp * it.dir; it.y = it.y0 + Math.sin(a * 2) * 2.5;
      it.vx = Math.cos(a) * it.amp * it.dir * 6.283 / it.per;
    } else if (it.kind === 'cloud') {
      it.x = it.x0 + R.wind * 0.4 * t; it.y = it.y0;
    } else if (it.kind === 'kite' || it.kind === 'balloon') {
      var b = t * 6.283 / it.per + it.ph;
      it.x = it.x0 + Math.sin(b) * it.amp; it.y = it.y0 + Math.sin(b * 0.7) * it.amp * 0.6;
    }
  }

  function thermalCenter(th, t) { return th.x + Math.sin(t * 6.283 / th.per + th.ph) * th.drift; }

  // vertical air from one thermal at (x, y): bell across the column, fades out near the top
  function thermalLift(th, x, y, t) {
    var d = (x - thermalCenter(th, t)) / th.w;
    if (d > 2.5 || d < -2.5) return 0;
    var g = Math.exp(-d * d * 1.4);
    var sink = d * d > 1.3 ? -0.25 : 0;                       // a little sink around the edge
    var h = y - groundAt(th.x);
    var fade = h < 0 ? 0 : h < 6 ? h / 6 : h > th.top ? Math.max(0, 1 - (h - th.top) / 25) : 1;
    var pulse = 1 + th.pulse * Math.sin(t * 6.283 / th.pper + th.ph * 1.7);
    return (g * th.s * pulse + sink * th.s * 0.3) * fade;
  }

  var AIR = { wx: 0, wy: 0, rain: 0, thermal: -1 };
  function air(x, y, t) {
    if (!R) newRound(1);
    t = t || 0; simT = t;
    var wx = R.wind, wy = 0, rain = 0, best = 0.6, thid = -1;
    var th = R.thBuckets[Math.floor(x / CELL)];
    if (th) for (var i = 0; i < th.length; i++) {
      var l = thermalLift(th[i], x, y, t);
      wy += l;
      if (l > best) { best = l; thid = th[i].id; }
    }
    var gs = R.gBuckets[Math.floor(x / CELL)];
    if (gs) for (var j = 0; j < gs.length; j++) {
      var g = gs[j], e = gustEnv(g, t);
      if (e <= 0) continue;
      var d = (x - g.x) / g.w, k = Math.exp(-d * d * 2) * e;
      wx += g.wx * k; wy += g.wy * k;
    }
    // hills: breeze over a slope lifts on the windward side
    if (x > 2000 && x < 3000) {
      var slope = (groundAt(x + 2) - groundAt(x - 2)) / 4, hy = y - groundAt(x);
      if (hy < 40) wy += R.wind * slope * 1.6 * (1 - hy / 40);
    }
    // over the sea a gentle sea breeze lifts a little (James 2026-12-03: the island must be reachable when fully upgraded)
    if (waterAt(x) && x > 3200) wy += 0.12;
    // rain: inside a cloud or in the rain shaft below it
    var cs = R.itBuckets[Math.floor(x / CELL)];
    if (cs) for (var c = 0; c < cs.length; c++) {
      var cl = cs[c]; if (cl.kind !== 'cloud') continue;
      var cx = cl.x0 + R.wind * 0.4 * t, dx = Math.abs(x - cx) / cl.rx;
      if (dx >= 1) continue;
      var dy = (y - cl.y0) / cl.ry, v;
      if (dy * dy + dx * dx < 1) v = 1;                                  // in the cloud
      else if (y < cl.y0) v = 0.65 * (1 - dx * dx);                       // under it, in the rain
      else v = 0;
      v *= cl.heavy;
      if (v > rain) rain = v;
    }
    AIR.wx = wx; AIR.wy = wy; AIR.rain = rain; AIR.thermal = thid;
    return { wx: wx, wy: wy, rain: rain, thermal: thid };
  }

  function gustEnv(g, t) {
    var p = ((t / g.per + g.ph / 6.283) % 1 + 1) % 1;                    // 0..1 through the cycle
    if (p > g.duty) return 0;
    return Math.sin(p / g.duty * Math.PI);                                // swells in, fades out
  }

  function items(x0, x1) {
    if (!R) newRound(1);
    var list = fromBuckets(R.itBuckets, x0, x1), out = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (it.kind === 'star' && got[it.id]) continue;
      moveItem(it, simT);
      if (it.x + it.r >= x0 && it.x - it.r <= x1) out.push(it);
    }
    return out;
  }

  function thermalsIn(x0, x1, t) {
    if (!R) newRound(1);
    t = t === undefined ? simT : t;
    var list = fromBuckets(R.thBuckets, x0, x1), out = [];
    for (var i = 0; i < list.length; i++) {
      var th = list[i], cx = thermalCenter(th, t);
      if (cx + th.w * 2 < x0 || cx - th.w * 2 > x1) continue;
      out.push({ id: th.id, x: cx, w: th.w, base: groundAt(th.x), top: groundAt(th.x) + th.top, strength: th.s, src: th.src });
    }
    return out;
  }

  function gustsIn(x0, x1, t) {
    if (!R) newRound(1);
    t = t === undefined ? simT : t;
    var list = fromBuckets(R.gBuckets, x0, x1), out = [];
    for (var i = 0; i < list.length; i++) {
      var e = gustEnv(list[i], t);
      if (e > 0) out.push({ id: list[i].id, x: list[i].x, w: list[i].w, wx: list[i].wx * e, wy: list[i].wy * e });
    }
    return out;
  }

  function collect(f) {
    if (!R) newRound(1);
    var ev = [];
    if (typeof f.t === "number") simT = f.t;
    var zi = zoneIndex(f.x);
    if (zi !== lastZone) {
      if (lastZone !== -1 && zi > lastZone) ev.push({ type: 'zone', id: ZONES[zi].id, name: ZONES[zi].name, x: f.x });
      lastZone = Math.max(lastZone, zi);
    }
    if (f.x >= ISLAND_X && !got.island) { got.island = 1; ev.push({ type: 'island', x: f.x }); }
    // star magnet (Gadgets upgrade): stars within this many metres are caught too
    var mag = Math.max(0, +(f.magnet || (f.stats && f.stats.magnet) || 0) || 0);
    var near = fromBuckets(R.itBuckets, f.x - 3 - mag, f.x + 3 + mag);
    for (var i = 0; i < near.length; i++) {
      var it = near[i];
      if (got[it.id]) continue;
      moveItem(it, simT);
      var dx = f.x - it.x, dy = f.y - it.y;
      if (it.kind === 'cloud') {
        if (Math.abs(dx) < it.rx && (dx * dx) / (it.rx * it.rx) + (dy * dy) / (it.ry * it.ry) < 1) {
          got[it.id] = 1; ev.push({ type: 'cloud', id: it.id, x: f.x, y: f.y });
        }
        continue;
      }
      var rad = it.r + PLANE_R + (it.kind === 'star' ? mag : 0);
      if (dx * dx + dy * dy > rad * rad) continue;
      got[it.id] = 1;
      if (it.kind === 'star') ev.push({ type: 'star', id: it.id, x: it.x, y: it.y, value: it.value });
      else if (it.kind === 'bird') ev.push({ type: 'bird', id: it.id, x: it.x, y: it.y,
        dvx: -Math.max(2, Math.abs(f.vx || 0) * 0.25), dvy: (dy >= 0 ? 1.5 : -3), spin: dy >= 0 ? 1.2 : -1.8 });
      else ev.push({ type: it.kind, id: it.id, x: it.x, y: it.y, dvx: 0.5, dvy: it.kind === 'balloon' ? 7 : 5 });
    }
    var a = air(f.x, f.y, simT);
    if (a.thermal !== -1 && !got[a.thermal]) { got[a.thermal] = 1; ev.push({ type: 'thermal', id: a.thermal, x: f.x }); }
    return ev;
  }

  PP.world = {
    ISLAND_X: ISLAND_X, COURSE_END: COURSE_END, ROOF_Y: ROOF_Y, ROOF_X0: ROOF_X0, ROOF_X1: ROOF_X1,
    ZONES: ZONES, HILLS: HILLS,
    newRound: newRound, resetFlight: resetFlight,
    groundAt: groundAt, waterAt: waterAt, zoneAt: zoneAt,
    air: air, items: items, thermalsIn: thermalsIn, gustsIn: gustsIn, collect: collect,
    round: function () { return R; },
    setTime: function (t) { simT = t; }
  };
})();
