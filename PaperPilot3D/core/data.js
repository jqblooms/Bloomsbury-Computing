/* Paper Pilot: upgrade table, base stats and coin balance (owner: SHOP).
 *
 * Stats (read by js/physics.js unless noted; names and meanings follow its TUNING NOTES):
 *   mass        multiplier, 1 = plain paper.
 *   lift        multiplier on lift, 1 = base.
 *   drag        multiplier on drag, lower is better (0.5 = very clean).
 *   launchPower launch speed in m/s at full pull.
 *   turn        multiplier on pitch control (W/S).
 *   motorThrust m/s^2 along the nose while Space is held (0 = no motor).
 *   motorFuel   seconds of motor per flight.
 *   toughness   0..1: rain soaks up to 60% slower, birds bump up to 50% less, one extra water skip at 0.5+.
 *   dryRate     soggy lost per second out of the rain.
 *   magnet      metres: stars this close count as caught. NOT in physics/world yet: MAIN (or WORLD collect) must use it.
 *   coinBonus   multiplier on the coins for a flight (used here in coinsFor).
 *
 * Balance (tools/shop-balance.js flies the real physics.js + world.js with a skilled bot and buys greedily):
 *   ISLAND at x = 5000 (PP.world.ISLAND_X). Roof 12 m. Max upgrades match the physics test "max" plane.
 *   Coins = flight coins (coinsFor) + mission rewards (missions.js, MAIN adds them).
 *   Results (node tools/shop-balance.js 1, all levels cost 4440):
 *     fresh plane 45 to 85 m; max upgrades about 4900 to 5800 m, so the island needs (nearly) every level.
 *     careful shopper (motor, band, fold, paper first; SMART=1): island after 12 to 13 flights.
 *     cheapest-first shopper: 15 to 21 flights. First flight pays about 20 to 30 coins + missions.
 */
window.PP = window.PP || {};
(function () {
  'use strict';

  var BASE = {
    mass: 1.0, lift: 1.0, drag: 1.0,
    launchPower: 13, turn: 1.0,
    motorThrust: 0, motorFuel: 0,
    toughness: 0, dryRate: 0.05,
    magnet: 0, coinBonus: 1.0
  };

  // Each level lists only what it changes. Values are the stat at that level (not added on top of the
  // level before). mass from the motor multiplies the paper's mass; dryRate keeps the best of paper and tape.
  var UPGRADES = [
    { id: 'paper', name: 'Paper', icon: 'paper',
      desc: 'Lighter, smoother paper glides further.',
      levels: [
        { cost: 20,  title: 'Exam paper',  text: 'Lift +10%. A little lighter.',  lift: 1.10, mass: 0.98 },
        { cost: 55,  title: 'Art card',    text: 'Lift +20%. Dries faster.',      lift: 1.20, mass: 0.96, dryRate: 0.07 },
        { cost: 120, title: 'Rice paper',  text: 'Lift +32%. Lighter.',           lift: 1.32, mass: 0.93, dryRate: 0.08 },
        { cost: 225, title: 'Kite paper',  text: 'Lift +45%. Lighter.',           lift: 1.45, mass: 0.89, dryRate: 0.09 },
        { cost: 390, title: 'Golden foil', text: 'Lift +60%. Lightest paper.',    lift: 1.60, mass: 0.85, dryRate: 0.10 }
      ] },
    { id: 'fold', name: 'Fold', icon: 'fold',
      desc: 'Sharper folds cut through the air.',
      levels: [
        { cost: 20,  title: 'Neat creases', text: 'Air drag -10%.',                  drag: 0.90 },
        { cost: 50,  title: 'Dart nose',    text: 'Air drag -20%. Steers better.',   drag: 0.80, turn: 1.10 },
        { cost: 105, title: 'Wing tips',    text: 'Air drag -30%.',                  drag: 0.70, turn: 1.10 },
        { cost: 205, title: 'Glider wings', text: 'Air drag -40%. Steers better.',   drag: 0.60, turn: 1.20 },
        { cost: 350, title: 'Swallow fold', text: 'Air drag -50%. Best steering.',   drag: 0.50, turn: 1.30 }
      ] },
    { id: 'band', name: 'Rubber band', icon: 'band',
      desc: 'A stronger band throws the plane faster.',
      levels: [
        { cost: 15,  title: 'Two bands',  text: 'Launch speed 17 m/s.', launchPower: 17 },
        { cost: 40,  title: 'Hair tie',   text: 'Launch speed 20 m/s.', launchPower: 20 },
        { cost: 90, title: 'Bike tube',  text: 'Launch speed 24 m/s.', launchPower: 24 },
        { cost: 175, title: 'Gym band',   text: 'Launch speed 28 m/s.', launchPower: 28 },
        { cost: 310, title: 'Super band', text: 'Launch speed 32 m/s.', launchPower: 32 }
      ] },
    { id: 'motor', name: 'Propeller', icon: 'motor',
      desc: 'Hold Space to push the plane along.',
      levels: [
        { cost: 65,  title: 'Toy propeller', text: 'Hold Space: 4 s of push.',  motorThrust: 4, motorFuel: 4,  mass: 1.03 },
        { cost: 110, title: 'Twisted band',  text: '8 s of push.',              motorThrust: 4, motorFuel: 8,  mass: 1.03 },
        { cost: 180, title: 'Watch battery', text: '12 s of stronger push.',    motorThrust: 5, motorFuel: 12, mass: 1.04 },
        { cost: 280, title: 'Phone battery', text: '18 s of stronger push.',    motorThrust: 6, motorFuel: 18, mass: 1.04 },
        { cost: 420, title: 'Solar cell',    text: '25 s of strong push.',      motorThrust: 7, motorFuel: 25, mass: 1.05 }
      ] },
    { id: 'tape', name: 'Tape', icon: 'tape',
      desc: 'Tape keeps the plane strong in birds and rain.',
      levels: [
        { cost: 15,  title: 'Sticky tape', text: 'Rain soaks in 12% slower. Birds bump less.',  toughness: 0.2 },
        { cost: 40,  title: 'Clear tape',  text: 'Rain soaks in 24% slower. Birds bump less.',  toughness: 0.4 },
        { cost: 75, title: 'Washi tape',  text: 'Rain 36% slower. One more skip on water.',    toughness: 0.6 },
        { cost: 140, title: 'Duct tape',   text: 'Rain 48% slower. Dries faster.',              toughness: 0.8, dryRate: 0.09 },
        { cost: 240, title: 'Wax coat',    text: 'Rain 60% slower. Birds bump half as much.',   toughness: 1.0, dryRate: 0.12 }
      ] },
    { id: 'gadget', name: 'Gadgets', icon: 'gadget',
      desc: 'Clever extras from the pencil case.',
      levels: [
        { cost: 30,  title: 'Fridge magnet', text: 'Catch stars from 4 m away.',  magnet: 4 },
        { cost: 65,  title: 'Lucky coin',    text: '+10% coins every flight.',    magnet: 4,  coinBonus: 1.10 },
        { cost: 120, title: 'Bar magnet',    text: 'Catch stars from 8 m away.',  magnet: 8,  coinBonus: 1.10 },
        { cost: 195, title: 'Lucky charm',   text: '+25% coins every flight.',    magnet: 8,  coinBonus: 1.25 },
        { cost: 295, title: 'Big magnet',    text: 'Catch stars from 14 m away.', magnet: 14, coinBonus: 1.25 }
      ] }
  ];
  // James 2026-12-03: progress was far too fast; every upgrade costs COST_SCALE times its listed price
  var COST_SCALE = 1.25;
  UPGRADES.forEach(function (u) { (u.levels || []).forEach(function (l) { if (typeof l.cost === 'number') l.cost = Math.round(l.cost * COST_SCALE / 5) * 5; }); });


  // Coin formula for one flight. All numbers live here.
  var CONST = {
    ROOF_Y: 12,                 // fallback; PP.world.ROOF_Y wins (height coins count above the roof)
    COIN_PER_M: 0.10,           // 1 coin per 10 m flown
    COIN_PER_HEIGHT_M: 0.1,     // per metre of best height above the roof (James 2026-12-03: money came far too fast)
    HEIGHT_COIN_CAP: 40,        // height pays at most this per flight
    COIN_PER_STAR: 2,
    COIN_PER_THERMAL: 1,        // each thermal ridden
    BEST_BONUS: 20,             // beat your best distance
    SPLASH_BONUS: 0,            // landing in water gives nothing extra
    ISLAND_BONUS: 250,          // reach the island
    FLIGHT_COINS: 10,           // every break pays a little, so the first flights can buy something
    MIN_COINS: 5
  };

  function statsFor(owned) {
    owned = owned || {};
    var s = {}, k;
    for (k in BASE) s[k] = BASE[k];
    // Apply lines in table order; for mass the motor multiplies on top of paper.
    var massMul = 1;
    for (var i = 0; i < UPGRADES.length; i++) {
      var u = UPGRADES[i], lv = Math.max(0, Math.min(u.levels.length, owned[u.id] | 0));
      if (!lv) continue;
      var L = u.levels[lv - 1];
      for (k in L) {
        if (k === 'cost' || k === 'title' || k === 'text') continue;
        if (k === 'mass' && u.id === 'motor') { massMul *= L[k]; continue; }
        if ((k === 'dryRate') && s[k] > L[k]) continue;       // keep the best of paper / tape
        s[k] = L[k];
      }
    }
    s.mass *= massMul;
    return s;
  }

  function upgrade(id) { for (var i = 0; i < UPGRADES.length; i++) if (UPGRADES[i].id === id) return UPGRADES[i]; return null; }
  // Next level for a line, or null when maxed. Returns { level (1-based), cost, title, text }.
  function nextLevel(id, owned) {
    var u = upgrade(id); if (!u) return null;
    var lv = (owned && owned[id]) | 0;
    if (lv >= u.levels.length) return null;
    var L = u.levels[lv];
    return { level: lv + 1, cost: L.cost, title: L.title, text: L.text };
  }
  function totalCost() { var t = 0; UPGRADES.forEach(function (u) { u.levels.forEach(function (l) { t += l.cost; }); }); return t; }

  // summary = { dist, maxAlt, stars, thermals, reachedIsland, newBest } (missing fields count as 0/false).
  // Returns { items: [{label, amount}], total }.
  function coinsFor(summary, stats) {
    summary = summary || {};
    var C = CONST, items = [];
    var dist = Math.max(0, summary.dist || 0);
    var roof = (PP.world && PP.world.ROOF_Y) || C.ROOF_Y;
    var h = Math.max(0, (summary.maxAlt || 0) - roof);
    var add = function (label, n) { n = Math.round(n); if (n > 0) items.push({ label: label, amount: n }); };
    add('Flight', C.FLIGHT_COINS);
    add('Distance ' + Math.round(dist) + ' m', dist * C.COIN_PER_M);
    add('Height ' + Math.round(summary.maxAlt || 0) + ' m', Math.min(C.HEIGHT_COIN_CAP || 1e9, h * C.COIN_PER_HEIGHT_M));
    if (summary.stars) add('Stars x' + summary.stars, summary.stars * C.COIN_PER_STAR);
    if (summary.thermals) add('Thermals x' + summary.thermals, summary.thermals * C.COIN_PER_THERMAL);
    if (summary.newBest) add('New best!', C.BEST_BONUS);
    if (summary.reachedIsland) add('Island!', C.ISLAND_BONUS);
    var sub = 0; items.forEach(function (it) { sub += it.amount; });
    var mul = (stats && stats.coinBonus) || 1;
    if (mul > 1 && sub > 0) add('Lucky charm', sub * (mul - 1));
    var total = 0; items.forEach(function (it) { total += it.amount; });
    if (total < C.MIN_COINS) { items.push({ label: 'Try again bonus', amount: C.MIN_COINS - total }); total = C.MIN_COINS; }
    return { items: items, total: total };
  }

  PP.data = {
    BASE: BASE, UPGRADES: UPGRADES, CONST: CONST,
    statsFor: statsFor, upgrade: upgrade, nextLevel: nextLevel, totalCost: totalCost, coinsFor: coinsFor
  };
})();
