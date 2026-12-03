/* Paper Pilot: missions (CORE).
   PP.missions = { LIST, ZONES, check(summary, state) -> [newly completed], next(state, n), progress(state), rewardOf(list) }

   check() marks each newly completed mission in state.missions[id] = true and returns those mission objects
   ({id, name, desc, reward, zone}). It does NOT add coins: MAIN adds rewardOf(list) to state.coins and saves.
   check() is safe to call twice for the same flight (already completed missions are never returned again).

   SUMMARY FIELDS (MAIN builds this after each flight from physics/world events; missing fields count as 0/false):
     dist        number  metres flown from the roof edge to where the plane stopped
     maxAlt      number  highest y (metres) during the flight
     stars       number  paper stars collected this flight
     time        number  seconds in the air
     thermals    number  separate thermals entered this flight (count each column once per entry)
     gusts       number  wind gusts that hit the plane
     birds       number  birds bumped
     rainTime    number  seconds spent inside rain
     maxSoggy    number  highest f.soggy (0..1) reached
     soggyAtEnd  number  f.soggy when the flight ended
     skips       number  times the plane skipped (bounced) off water
     glideTime   number  seconds in the air with the motor OFF (all of the flight if no motor)
     motorTime   number  seconds with the motor running
     power       number  catapult launch power 0..1 (from the launch)
     endState    string  'landed' | 'splash' (f.state at the end)
     zoneIndex   number  furthest zone reached, index into PP.missions.ZONES (0 = school)
                         MAIN can instead pass zones: [zone ids reached]; ids are matched to ZONES below
     landZone    number  zone index where the plane stopped (defaults to zoneIndex)
   Missions may also read state: owned (upgrades), reachedIsland, round. */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var PP = root.PP = root.PP || {};

  // Zone order along the flight. Ids should match PP.world.zoneAt(x).id; MAIN may pass zoneIndex directly.
  var ZONES = ['school', 'town', 'river', 'fields', 'hills', 'sea', 'island'];

  function n(v) { return (typeof v === 'number' && isFinite(v)) ? v : 0; }

  function zoneIndexOf(s) {
    var zi = n(s.zoneIndex);
    if (s.zones && s.zones.length) {
      for (var i = 0; i < s.zones.length; i++) {
        var idx = ZONES.indexOf(String(s.zones[i]).toLowerCase());
        if (idx > zi) zi = idx;
      }
    }
    return zi;
  }
  function landZoneOf(s) {
    if (typeof s.landZone === 'number') return s.landZone;
    if (typeof s.landZone === 'string') { var i = ZONES.indexOf(s.landZone.toLowerCase()); if (i >= 0) return i; }
    return zoneIndexOf(s);
  }
  function landed(s) { return s.endState === 'landed'; }
  function ownedCount(state) {
    var c = 0, o = (state && state.owned) || {};
    for (var k in o) if (o[k] > 0) c++;
    return c;
  }

  // reward: coins. Ordered roughly from easy to hard; next() shows them in this order.
  var LIST = [
    { id: 'first_flight', name: 'First Flight', desc: 'Launch your plane from the roof.', reward: 20,
      test: function (s) { return n(s.time) > 0 || n(s.dist) > 0; } },
    { id: 'dist_100', name: 'Over the Wall', desc: 'Fly 100 m.', reward: 30,
      test: function (s) { return n(s.dist) >= 100; } },
    { id: 'thermal_1', name: 'Warm Air', desc: 'Ride a thermal. Look for the shimmer.', reward: 40,
      test: function (s) { return n(s.thermals) >= 1; } },
    { id: 'stars_3', name: 'Star Catcher', desc: 'Collect 3 stars in one flight.', reward: 40,
      test: function (s) { return n(s.stars) >= 3; } },
    { id: 'zone_town', name: 'Hello Town', desc: 'Reach the town.', reward: 40, zone: 1,
      test: function (s) { return zoneIndexOf(s) >= 1; } },
    { id: 'air_20', name: 'Still Flying', desc: 'Stay in the air for 20 seconds.', reward: 50,
      test: function (s) { return n(s.time) >= 20; } },
    { id: 'alt_50', name: 'Sky High', desc: 'Climb to 50 m high.', reward: 60,
      test: function (s) { return n(s.maxAlt) >= 50; } },
    { id: 'zone_river', name: 'Water Below', desc: 'Reach the river.', reward: 60, zone: 2,
      test: function (s) { return zoneIndexOf(s) >= 2; } },
    { id: 'thermal_3', name: 'Lift Hopper', desc: 'Ride 3 thermals in one flight.', reward: 80,
      test: function (s) { return n(s.thermals) >= 3; } },
    { id: 'skip_2', name: 'Stone Skipper', desc: 'Skip on the water 2 times in one flight.', reward: 80,
      test: function (s) { return n(s.skips) >= 2; } },
    { id: 'stars_10', name: 'Star Bag', desc: 'Collect 10 stars in one flight.', reward: 90,
      test: function (s) { return n(s.stars) >= 10; } },
    { id: 'rain_river', name: 'Wet but Brave', desc: 'Fly through rain and still land past the river.', reward: 100,
      test: function (s) { return n(s.rainTime) > 0 && landed(s) && landZoneOf(s) >= 3; } },
    { id: 'zone_fields', name: 'Green Fields', desc: 'Reach the rice fields.', reward: 80, zone: 3,
      test: function (s) { return zoneIndexOf(s) >= 3; } },
    { id: 'birds_0_long', name: 'Bird Dodger', desc: 'Fly 300 m without bumping a bird.', reward: 90,
      test: function (s) { return n(s.dist) >= 300 && n(s.birds) === 0; } },
    { id: 'glide_30', name: 'Quiet Wings', desc: 'Fly 30 seconds without the motor.', reward: 100,
      test: function (s) { return n(s.glideTime) >= 30; } },
    { id: 'soft_push', name: 'Gentle Throw', desc: 'Launch at half power or less and fly 150 m.', reward: 100,
      test: function (s) { return n(s.power) > 0 && n(s.power) <= 0.5 && n(s.dist) >= 150; } },
    { id: 'dry_out', name: 'Sun Dried', desc: 'Get soggy in the rain, then dry out before you land.', reward: 110,
      test: function (s) { return n(s.maxSoggy) >= 0.5 && n(s.soggyAtEnd) <= 0.1 && landed(s); } },
    { id: 'zone_hills', name: 'Hill Climber', desc: 'Reach the hills.', reward: 120, zone: 4,
      test: function (s) { return zoneIndexOf(s) >= 4; } },
    { id: 'shopper', name: 'Full Pencil Case', desc: 'Own 5 different upgrades.', reward: 120,
      test: function (s, st) { return ownedCount(st) >= 5; } },
    { id: 'thermal_6', name: 'Thermal Master', desc: 'Ride 6 thermals in one flight.', reward: 150,
      test: function (s) { return n(s.thermals) >= 6; } },
    { id: 'alt_150', name: 'Cloud Touch', desc: 'Climb to 150 m high.', reward: 150,
      test: function (s) { return n(s.maxAlt) >= 150; } },
    { id: 'zone_sea', name: 'Sea Breeze', desc: 'Reach the sea.', reward: 150, zone: 5,
      test: function (s) { return zoneIndexOf(s) >= 5; } },
    { id: 'stars_25', name: 'Star Shower', desc: 'Collect 25 stars in one flight.', reward: 180,
      test: function (s) { return n(s.stars) >= 25; } },
    { id: 'zone_island', name: 'Island Ahoy', desc: 'Reach the lighthouse island.', reward: 300, zone: 6,
      test: function (s, st) { return zoneIndexOf(s) >= 6 || !!(st && st.reachedIsland); } }
  ];

  function done(state, id) { return !!(state && state.missions && state.missions[id]); }

  function publicCopy(m) { return { id: m.id, name: m.name, desc: m.desc, reward: m.reward, zone: m.zone }; }

  var missions = {
    LIST: LIST,
    ZONES: ZONES,
    check: function (summary, state) {
      var s = summary || {};
      var st = state || {};
      if (!st.missions || typeof st.missions !== 'object') st.missions = {};
      var out = [];
      for (var i = 0; i < LIST.length; i++) {
        var m = LIST[i];
        if (st.missions[m.id]) continue;
        var ok = false;
        try { ok = !!m.test(s, st); } catch (e) { ok = false; }
        if (ok) { st.missions[m.id] = true; out.push(publicCopy(m)); }
      }
      return out;
    },
    // First n missions not yet done (for the HUD or results card).
    next: function (state, n) {
      var out = [];
      for (var i = 0; i < LIST.length && out.length < (n || 3); i++)
        if (!done(state, LIST[i].id)) out.push(publicCopy(LIST[i]));
      return out;
    },
    // Every mission with a done flag (for the missions screen).
    all: function (state) {
      return LIST.map(function (m) { var c = publicCopy(m); c.done = done(state, m.id); return c; });
    },
    progress: function (state) {
      var d = 0;
      for (var i = 0; i < LIST.length; i++) if (done(state, LIST[i].id)) d++;
      return { done: d, total: LIST.length };
    },
    rewardOf: function (list) {
      var t = 0;
      for (var i = 0; i < (list || []).length; i++) t += n(list[i].reward);
      return t;
    }
  };

  // James 2026-12-03: missions paid out over half of all upgrade costs; rewards are a third of their listed value
  LIST.forEach(function (m) { if (typeof m.reward === 'number') m.reward = Math.max(5, Math.round(m.reward * 0.35 / 5) * 5); });
  PP.missions = missions;
})();
