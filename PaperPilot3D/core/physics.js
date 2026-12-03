/* Paper Pilot: flight model (PHYSICS).
 *
 * TUNING NOTES (metres, seconds; test: node tools/physics-test.js)
 * ---------------------------------------------------------------
 * Model: a 2D glider. The plane has a nose angle (f.angle) that turns with angular velocity
 * (f.angVel). Angle of attack = nose angle minus the direction of the airflow (velocity minus
 * wind, so thermals and gusts act through the airflow and a little directly).
 *   lift  accel = KL * lift * v^2 * CL(aoa) / massEff, at right angles to the airflow
 *   drag  accel = KL * v^2 * (CD0*drag + KI*sqrt(drag)*CL^2 + stall drag) / massEff
 *   CL rises with aoa up to STALL_AOA (17 deg), then falls away (stall: nose drops, drag jumps).
 * Pitch: the plane weathervanes back to TRIM_AOA (a stable glide). W/S add a pitch torque; held W
 *   settles past the stall angle, so holding W too long stalls; held S dives and builds speed.
 *   Torque and stability grow with airspeed squared, so control is soft when slow, crisp when fast.
 * Base glide ratio about 4.4 at 12 m/s; max upgrades (lift 1.6, drag 0.5, mass 0.85) about 12 at 9 m/s.
 * Fast planes trim to a small angle of attack (fly flat and far), lift is capped at 3.5 g so a pull-up
 * is a smooth arc; speed turns into height with W (zoom climb), height into speed with S.

 * Stats read (missing ones fall back to DEFAULTS below):
 *   mass        multiplier, 1 = plain paper. Heavier keeps speed but glides faster and sinks faster.
 *   lift        multiplier on lift (wing area / better folds), 1 = base.
 *   drag        multiplier on drag, 1 = base, lower is better (0.5 = very clean).
 *   launchPower launch speed in m/s at full pull (base 13). Pull 0..1 maps to 35%..100% of it.
 *   motorThrust motor acceleration in m/s^2 along the nose while Space is held (0 = no motor).
 *   motorFuel   seconds of motor.
 *   toughness   0..1: paper soaks slower, skips on water better, birds bump it less.
 *   dryRate     soggy lost per second when out of rain (0.05 = 20 s to dry fully).
 *   turn        optional multiplier on pitch control (1 = base).
 * Soggy (0..1): rain adds it; it adds up to 60% mass and cuts lift by up to 35%.
 * Launch: from (launch.x, launch.y) if given, else PP.world.LAUNCH {x,y}, else (10, PP.world.ROOF_Y + 1.5).
 *
 * Measured with the real js/world.js (node tools/physics-test.js, seeds 1-5, best launch angle, full pull):
 *   stats used: start {mass 1, lift 1, drag 1, launch 13}, mid {0.95, 1.2, 0.8, 20},
 *   good {0.9, 1.4, 0.65, 26, motor 5 m/s^2 x 10 s}, max {0.85, 1.6, 0.5, 32, motor 7 x 25 s, tough 0.6}
 *                 hands-off     hold W (stalls)   skilled (zoom, best glide, slow in thermals, motor)
 *   start          61 m           55-77 m           82-102 m
 *   mid           135-201 m       63-100 m         209-327 m
 *   good          210-432 m       92-160 m        1280-1615 m
 *   max           338-565 m      148-323 m        4915-6079 m (island reached on 4 of 5 seeds, about 10 min)
 * The sea crossing (3200-4880) needs height banked over the hills plus motor; thermals are the skill.

 * Events pushed to f.events as strings: 'stall', 'thermal-enter', 'skip', 'land', 'splash',
 * 'motor-start', 'motor-out', 'soggy'. The caller reads and clears them (PP.physics.takeEvents(f)).
 * The list is capped so it never grows without limit if nobody reads it.
 *
 * Extra helpers: PP.physics.impulse(f, dvx, dvy, spin) for bird bumps (scaled by toughness),
 * PP.physics.DEFAULTS, PP.physics.CONST.
 */
(function (root) {
  'use strict';
  var PP = root.PP = root.PP || {};

  var G = 9.81;
  var CONST = {
    G: G,
    ROOF_Y: 12,          // roof height if the world gives none (PP.world.ROOF_Y)
    LAUNCH_X: 10,        // catapult near the roof edge
    HAND_Y: 1.5,         // catapult height above the roof
    KL: 0.13,            // lift/drag acceleration per (m/s)^2 per unit coefficient
    CLA: 4.6,            // lift slope per radian
    STALL_AOA: 0.30,     // about 17 degrees
    TRIM_AOA: 0.12,      // hands-off glide angle of attack (at glide speed and below)
    MIN_TRIM: 0.015,     // hands-off angle of attack when fast
    MAX_G: 3.5,          // lift is capped at this many g (paper bends)
    CD0: 0.07,           // base parasite drag coefficient
    KI: 0.18,            // induced drag factor
    STALL_DRAG: 1.6,     // extra drag per radian^2 past the stall
    PITCH_STAB: 30,      // weathervane stiffness (per s^2 at reference speed)
    PITCH_CTRL: 9.5,     // W/S torque (rad/s^2 at reference speed)
    PITCH_DAMP: 5.5,     // angular damping (per s)
    STALL_DROP: 14,      // extra nose-down torque per radian past the stall
    V_REF: 9,            // reference airspeed for control strength
    THERMAL_PUSH: 0.35,  // direct upward push per m/s of rising air (paper is light)
    THERMAL_ON: 1.0,     // rising air above this (m/s) counts as a thermal
    CEIL: 350,           // air thins above this height: lift fades to half by CEIL+200
    SOAK: 0.45,          // soggy per second in full rain (before toughness)
    SOG_MASS: 0.6,
    SOG_LIFT: 0.35,
    SKIP_MIN_SPEED: 8,
    SKIP_MAX_ANGLE: 0.35, // radians below horizontal
    SKIP_MAX: 3,
    MAX_SPEED: 60,
    SUBSTEP: 1 / 120,
    EVENT_CAP: 40
  };

  var DEFAULTS = {
    mass: 1, lift: 1, drag: 1, launchPower: 13, motorThrust: 0, motorFuel: 0,
    toughness: 0, dryRate: 0.05, turn: 1
  };

  function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }

  function readStats(stats) {
    var s = {}, k;
    stats = stats || {};
    for (k in DEFAULTS) s[k] = num(stats[k], DEFAULTS[k]);
    s.mass = Math.max(0.2, s.mass);
    s.lift = Math.max(0.1, s.lift);
    s.drag = Math.max(0.1, s.drag);
    s.toughness = clamp(s.toughness, 0, 1);
    s.dryRate = Math.max(0, s.dryRate);
    return s;
  }

  // Lift coefficient: linear to the stall, then it falls away (keeps sign for negative aoa).
  function liftCoef(a) {
    var s = a < 0 ? -1 : 1, m = Math.abs(a), st = CONST.STALL_AOA;
    if (m <= st) return CONST.CLA * a;
    var peak = CONST.CLA * st;
    var past = m - st;
    var cl = peak * Math.max(0.4, 1 - past * 2.2);
    if (m > Math.PI / 2) cl *= Math.max(0, (Math.PI - m) / (Math.PI / 2));
    return s * cl;
  }

  function push(f, ev) {
    if (f.events.length < CONST.EVENT_CAP) f.events.push(ev);
  }

  function worldLaunch(world) {
    var w = world || PP.world;
    if (w && w.LAUNCH && typeof w.LAUNCH.y === 'number') return { x: num(w.LAUNCH.x, 0), y: w.LAUNCH.y };
    var roof = (w && typeof w.ROOF_Y === 'number') ? w.ROOF_Y : CONST.ROOF_Y;
    return { x: CONST.LAUNCH_X, y: roof + CONST.HAND_Y };
  }

  function createFlight(stats, launch, world) {
    var s = readStats(stats);
    launch = launch || {};
    var start = worldLaunch(world);
    var x0 = num(launch.x, start.x), y0 = num(launch.y, start.y);
    var ang = num(launch.angle, 0.25);
    if (Math.abs(ang) > 1.6) ang = ang * Math.PI / 180;  // accept degrees too
    var power = clamp(num(launch.power, 1), 0, 1);
    var speed = s.launchPower * (0.35 + 0.65 * power);
    return {
      x: x0, y: y0, x0: x0, y0: y0,
      vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
      angle: ang, angVel: 0,
      fuel: s.motorThrust > 0 ? s.motorFuel : 0,
      soggy: 0,
      state: 'flying',
      stars: 0,
      maxY: y0,
      events: [],
      // extras for HUD, missions and results
      stats: s, t: 0, dist: 0, speed: speed, aoa: 0, stalled: false, inThermal: false,
      thermals: 0, thermalTime: 0, skips: 0, stalls: 0, boosting: false, motorTime: 0,
      airTime: 0, maxSpeed: speed, raining: 0
    };
  }

  function step(f, controls, dt, world) {
    if (!f || f.state !== 'flying') return f;
    dt = num(dt, 1 / 60);
    if (dt <= 0) return f;
    dt = Math.min(dt, 0.1);
    var n = Math.max(1, Math.ceil(dt / CONST.SUBSTEP - 1e-9));
    var h = dt / n;
    for (var i = 0; i < n && f.state === 'flying'; i++) sub(f, controls || {}, h, world || PP.world);
    return f;
  }

  function sub(f, c, dt, world) {
    var s = f.stats;
    var t = f.t;

    // Air at the plane.
    var wx = 0, wy = 0, rain = 0, thermalFlag = null;
    if (world && typeof world.air === 'function') {
      var a = world.air(f.x, f.y, t) || {};
      wx = num(a.wx, 0); wy = num(a.wy, 0); rain = clamp(num(a.rain, 0), 0, 1);
      if (typeof a.thermal === 'number') thermalFlag = a.thermal >= 0;   // world gives an id or -1
      else if (typeof a.thermal === 'boolean') thermalFlag = a.thermal;
    }
    f.raining = rain;

    // Soggy paper.
    if (rain > 0.02) {
      var wasDry = f.soggy < 0.3;
      f.soggy = Math.min(1, f.soggy + rain * CONST.SOAK * (1 - 0.6 * s.toughness) * dt);
      if (wasDry && f.soggy >= 0.3) push(f, 'soggy');
    } else {
      f.soggy = Math.max(0, f.soggy - s.dryRate * dt);
    }
    var massEff = s.mass * (1 + CONST.SOG_MASS * f.soggy);
    var liftMul = s.lift * (1 - CONST.SOG_LIFT * f.soggy);
    if (f.y > CONST.CEIL) liftMul *= 1 - 0.5 * clamp((f.y - CONST.CEIL) / 200, 0, 1);

    // Thermal detection.
    var inTh = thermalFlag !== null ? (thermalFlag && wy > 0.2) : (wy > CONST.THERMAL_ON);
    if (inTh && !f.inThermal) { f.thermals++; push(f, 'thermal-enter'); }
    f.inThermal = inTh;
    if (inTh) f.thermalTime += dt;

    // Airflow.
    var ax = f.vx - wx, ay = f.vy - wy;
    var V = Math.sqrt(ax * ax + ay * ay) || 0.001;
    var gamma = Math.atan2(ay, ax);
    var aoa = wrap(f.angle - gamma);
    f.aoa = aoa;
    f.gamma = gamma;

    // Stall state with hysteresis.
    var st = CONST.STALL_AOA;
    if (!f.stalled && aoa > st) { f.stalled = true; f.stalls++; push(f, 'stall'); }
    else if (f.stalled && aoa < st - 0.08) f.stalled = false;

    // Forces (as accelerations).
    var cl = liftCoef(aoa);
    var past = Math.max(0, Math.abs(aoa) - st);
    var cd = CONST.CD0 * s.drag + CONST.KI * Math.sqrt(s.drag) * cl * cl + CONST.STALL_DRAG * past * past;
    var q = CONST.KL * V * V;
    var L = q * cl * liftMul / massEff;
    // Paper bends: cap the load so fast pull-ups are big smooth arcs, not snap loops.
    var lmax = CONST.MAX_G * G;
    if (Math.abs(L) > lmax) {
      var k = lmax / Math.abs(L);
      L *= k; cl *= k;
      cd = CONST.CD0 * s.drag + CONST.KI * Math.sqrt(s.drag) * cl * cl + CONST.STALL_DRAG * past * past;
    }
    var D = q * cd / massEff;
    var ux = ax / V, uy = ay / V;          // along airflow
    var nx = -uy, ny = ux;                 // 90 deg left of airflow (up for level flight)
    var accX = -D * ux + L * nx;
    var accY = -D * uy + L * ny - G;
    accY += CONST.THERMAL_PUSH * Math.max(0, wy) / massEff;

    // Motor.
    var boosting = !!c.boost && f.fuel > 0 && s.motorThrust > 0;
    if (boosting) {
      if (!f.boosting) push(f, 'motor-start');
      accX += Math.cos(f.angle) * s.motorThrust / massEff;
      accY += Math.sin(f.angle) * s.motorThrust / massEff;
      f.fuel = Math.max(0, f.fuel - dt);
      f.motorTime += dt;
      if (f.fuel <= 0) push(f, 'motor-out');
    }
    f.boosting = boosting;

    // Pitch dynamics: weathervane to trim, control torque, damping, stall nose drop.
    var u = (c.up ? 1 : 0) - (c.down ? 1 : 0);
    var qf = clamp((V * V) / (CONST.V_REF * CONST.V_REF), 0.12, 3);
    var ctrl = CONST.PITCH_CTRL * s.turn * Math.max(Math.sqrt(qf), 0.35);
    // Hands-off trim: the angle of attack that just holds the plane up at this speed (never more than
    // TRIM_AOA), so a fast plane flies flat and far instead of looping, and a slow one glides.
    var clLevel = G * massEff * Math.max(0.2, Math.cos(gamma)) / (CONST.KL * liftMul * V * V);
    var trim = clamp(clLevel / CONST.CLA, CONST.MIN_TRIM, CONST.TRIM_AOA);
    f.trim = trim;
    var angAcc = u * ctrl
      - CONST.PITCH_STAB * qf * (aoa - trim)
      - CONST.PITCH_DAMP * f.angVel
      - CONST.STALL_DROP * past * (aoa > 0 ? 1 : -1) * Math.max(qf, 0.5);
    f.angVel += angAcc * dt;
    f.angVel = clamp(f.angVel, -6, 6);
    f.angle = wrap(f.angle + f.angVel * dt);

    // Integrate (semi-implicit Euler).
    f.vx += accX * dt;
    f.vy += accY * dt;
    var sp = Math.sqrt(f.vx * f.vx + f.vy * f.vy);
    if (sp > CONST.MAX_SPEED) { f.vx *= CONST.MAX_SPEED / sp; f.vy *= CONST.MAX_SPEED / sp; sp = CONST.MAX_SPEED; }
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.t = t + dt;
    f.airTime = f.t;
    f.speed = sp;
    if (sp > f.maxSpeed) f.maxSpeed = sp;
    if (f.y > f.maxY) f.maxY = f.y;
    f.dist = f.x - f.x0;

    // Ground and water.
    var gy = (world && typeof world.groundAt === 'function') ? num(world.groundAt(f.x), 0) : 0;
    if (f.y <= gy) {
      var wet = world && typeof world.waterAt === 'function' && !!world.waterAt(f.x);
      f.y = gy;
      if (wet) {
        var down = Math.atan2(-f.vy, Math.max(0.001, f.vx));   // descent angle below horizontal
        var maxSkips = CONST.SKIP_MAX + (s.toughness >= 0.5 ? 1 : 0);
        if (sp >= CONST.SKIP_MIN_SPEED && f.vx > 0 && down <= CONST.SKIP_MAX_ANGLE && f.skips < maxSkips) {
          f.skips++;
          var keep = 0.72 + 0.1 * s.toughness;
          f.vx *= keep;
          f.vy = Math.abs(f.vy) * 0.5 + 1.2;
          f.y = gy + 0.05;
          f.angle = Math.max(f.angle, 0.1);
          f.angVel = 0;
          f.soggy = Math.min(1, f.soggy + 0.2 * (1 - 0.5 * s.toughness));
          push(f, 'skip');
        } else {
          f.state = 'splash';
          f.vx = 0; f.vy = 0; f.angVel = 0;
          push(f, 'splash');
        }
      } else {
        // A short slide on touchdown, longer when flat and fast.
        var flat = clamp(1 - Math.abs(Math.atan2(f.vy, f.vx)) / 0.8, 0, 1);
        var slide = Math.min(4, Math.max(0, f.vx) * 0.25 * flat);
        var gy2 = (world && typeof world.groundAt === 'function') ? num(world.groundAt(f.x + slide), 0) : 0;
        if (gy2 <= gy + 0.5) f.x += slide;
        f.y = Math.max(gy, gy2 <= gy + 0.5 ? gy2 : gy);
        f.state = 'landed';
        f.vx = 0; f.vy = 0; f.angVel = 0;
        f.angle = 0;
        push(f, 'land');
      }
      f.dist = f.x - f.x0;
    }
  }

  function takeEvents(f) {
    if (!f || !f.events) return [];
    var e = f.events.slice();
    f.events.length = 0;
    return e;
  }

  // Bird bumps and other knocks: velocity change and a spin, softened by toughness.
  function impulse(f, dvx, dvy, spin) {
    if (!f || f.state !== 'flying') return;
    var k = 1 - 0.5 * (f.stats ? f.stats.toughness : 0);
    f.vx += num(dvx, 0) * k;
    f.vy += num(dvy, 0) * k;
    f.angVel += num(spin, 0) * k;
  }

  PP.physics = {
    createFlight: createFlight,
    step: step,
    takeEvents: takeEvents,
    impulse: impulse,
    liftCoef: liftCoef,
    DEFAULTS: DEFAULTS,
    CONST: CONST
  };
})(typeof window !== 'undefined' ? window : this);
