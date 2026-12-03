// Paper Pilot 3D (single player): the party server's Paper Pilot 3D (mp4party pp3d.html + js/pp3d.js +
// LobbyPaperPilot.cs) in the browser, the way BridgeBuilder3D is Data Bridge 3D. No server, no ghosts, no host.
// This file is the glue: three.js setup, the game loop (fixed 60 Hz steps, flight physics at 2x game speed, interpolated
// drawing), input, the chase camera and the state machine start -> shop -> launch -> flight -> results -> question -> shop.
// The party server's rules run here on the save (G.S): buy checks costs from core/data.js, a run's coins are capped at
// 1500 and wait as pending, missions are ticked by core/missions.js, and bank.js asks the question that banks them.
// Game logic runs on a timer when animation frames stop (the site preloads apps in a hidden iframe where
// requestAnimationFrame never fires); nothing is saved on a timer.
import * as THREE from 'three';
import { createBank } from './bank.js';

const P = new URLSearchParams(location.search);
const PP = window.PP = window.PP || {};
const $ = id => document.getElementById(id);
const KEY = 'bc-paperpilot3d-v1:';
const STEP = 1 / 60, MAX_STEPS = 15, SIM_SPEED = 2, RUN_CAP = 1500;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, k) => a + (b - a) * k;
const hiddenNow = () => document.hidden || innerWidth === 0 || innerHeight === 0;

function load(k, d) { try { const v = localStorage.getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
function store(k, v) { try { if (v == null) localStorage.removeItem(KEY + k); else localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { } }

// ---------------------------------------------------------------- safe calls into window.PP (core/*.js)
const warned = {};
function warnOnce(key, err) { if (warned[key]) return; warned[key] = true; console.warn('[pp3d] ' + key, err || ''); }
function safe(key, fn, fallback) { try { return fn(); } catch (e) { warnOnce(key, e); return fallback; } }
function has(mod, fn) { return !!(PP[mod] && typeof PP[mod][fn] === 'function'); }
function call(mod, fn, args, fallback) { if (!has(mod, fn)) return fallback; try { return PP[mod][fn].apply(PP[mod], args || []); } catch (e) { warnOnce(mod + '.' + fn, e); return fallback; } }
const world = () => PP.world;
const ROOF_Y = () => (PP.world && typeof PP.world.ROOF_Y === 'number') ? PP.world.ROOF_Y : 12;
const ISLAND_X = () => (PP.world && typeof PP.world.ISLAND_X === 'number') ? PP.world.ISLAND_X : 5000;
function launchPoint() {
  const w = PP.world, c = PP.physics && PP.physics.CONST;
  if (w && w.LAUNCH && typeof w.LAUNCH.y === 'number') return { x: w.LAUNCH.x || 0, y: w.LAUNCH.y };
  return { x: (c && c.LAUNCH_X) || 10, y: ROOF_Y() + ((c && c.HAND_Y) || 1.5) };
}
function launchAt(pull, angle) {   // where the plane sits in the pouch (plane.js launcher.launchPoint), else the roof catapult
  if (launcher && typeof launcher.launchPoint === 'function') { const p = launcher.launchPoint(pull, angle); if (p && isFinite(p.x) && isFinite(p.y)) return p; }
  const lp = launchPoint(); return { x: lp.x - pull * 1.4 * Math.cos(angle), y: lp.y - pull * 1.4 * Math.sin(angle) };
}
const groundAt = x => { const g = call('world', 'groundAt', [x], 0); return typeof g === 'number' && isFinite(g) ? g : 0; };
function sound(name, opts) { call('audio', 'play', [name, opts || {}]); }
function music(name) { call('audio', 'music', [name]); }
call('audio', 'init', []);

// ---------------------------------------------------------------- three.js
const view = $('view');
const lowDpr = (window.devicePixelRatio || 1) <= 1.25;
const renderer = new THREE.WebGLRenderer({ antialias: lowDpr, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.shadowMap.enabled = false;
view.appendChild(renderer.domElement);
renderer.domElement.tabIndex = 0;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd3f4);
scene.fog = new THREE.Fog(0xcdeaf5, 500, 3200);
const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.3, 1800);
camera.position.set(0, 18, 20);
let sizeW = 0, sizeH = 0;
function fitSize() {   // also checked every frame: a hidden iframe reads 0x0 until it is shown
  const w = innerWidth, h = innerHeight;
  if (!w || !h || (w === sizeW && h === sizeH)) return;
  sizeW = w; sizeH = h; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', fitSize); fitSize();
const shellLights = [new THREE.HemisphereLight(0xdff3ff, 0x8a7a50, 1.0), new THREE.DirectionalLight(0xfff1d6, 1.6)];
shellLights[1].position.set(-200, 300, 150);

let hintTimer = 0;
function hint(text, ms) {
  const el = $('pp3dHint'); clearTimeout(hintTimer);
  el.hidden = !text; el.textContent = text || '';
  if (text && ms) hintTimer = setTimeout(() => { el.hidden = true; }, ms);
}
function shellCard(html, buttons) {
  const d = document.createElement('div'); d.className = 'pp3d-shell'; d.innerHTML = html;
  const row = document.createElement('div'); row.className = 'row';
  (buttons || []).forEach(([label, fn], i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'bc-btn' + (i ? ' is-outline' : ''); b.textContent = label; b.onclick = () => { sound('click'); fn(); }; row.appendChild(b); });
  d.appendChild(row); document.body.appendChild(d);
  ['mousedown', 'pointerdown'].forEach(t => d.addEventListener(t, e => e.stopPropagation()));
  const first = row.querySelector('button'); if (first) first.focus();
  return d;
}

// ---------------------------------------------------------------- modules (js/pp3d/*.js, each guarded)
const M = {};
function guard(name, o) {
  const out = {};
  for (const k of Object.keys(o || {})) out[k] = typeof o[k] === 'function' ? (...a) => { try { return o[k](...a); } catch (e) { warnOnce(name + '.' + k, e); } } : o[k];
  return out;
}
const noop = () => { };

// ---------------------------------------------------------------- the save and the shared object (bank.js uses it too)
const G = {
  S: null, setId: P.get('set') || '', setTitle: '',
  learn: load('mode', 'play') === 'learn', GOAL: Math.max(1, parseInt(P.get('goal'), 10) || 3),
  load, store,
  gameKey: () => (G.learn ? 'learn:' : 'game:') + G.setId,
  save() { if (G.S) store(G.gameKey(), G.S); },
  newGame() {
    G.S = { v: 1, coins: 0, owned: {}, best: 0, round: 0, missions: {}, phase: 'shop', pending: 0, q: null, reachedIsland: false,
      seed: 1 + Math.floor(Math.random() * 1e6), stats: { marks: 0, max: 0, answered: 0, log: [] } };
    G.save();
  },
  panel(on) { $('panel').hidden = !on; },
  updateHud,
  coinPop(n) {
    const wrap = $('hudCoinsWrap'); if (!wrap || !n) return;
    const s = document.createElement('span'); s.className = 'p3-pop' + (n < 0 ? ' is-bad' : ''); s.textContent = (n > 0 ? '+' : '') + n + ' coins';
    wrap.appendChild(s); setTimeout(() => s.remove(), 1500);
  },
  resume() {
    const S = G.S;
    updateHud();
    if (S.phase === 'question') goQuestion();
    else if (S.phase === 'flight') goLaunch();   // closed during a flight: fly it again
    else goShop();
  },
  toShop(note) { goShop(); if (note) { hud.toast(note); sound('buy'); } },
};
function updateHud() {
  const S = G.S;
  $('topHud').hidden = !S;
  $('menuBtn').hidden = !S || game.mode !== 'shop';
  if (!S) return;
  $('hudFlight').textContent = (S.round || 0) + 1; $('hudBest').textContent = Math.round(S.best || 0); $('hudCoins').textContent = S.coins;
  const wait = S.phase === 'question' ? Math.max(0, S.pending - (S.q ? S.q.paid || 0 : 0)) : 0;
  $('hudPendingWrap').hidden = !wait; $('hudPending').textContent = wait;
  $('hudMode').hidden = !G.learn;
}
const bank = createBank(G);

// The party server's rules (LobbyPaperPilot.cs), run on the save.
const rules = {
  buy(id) {
    const S = G.S, u = ((PP.data && PP.data.UPGRADES) || []).find(x => x.id === id);
    if (!S || S.phase !== 'shop') return 'You can only buy in the shop.';
    if (!u) return 'Unknown upgrade.';
    const lv = S.owned[id] || 0, next = u.levels && u.levels[lv];
    if (!next) return 'Already at the top level.';
    if (S.coins < next.cost) return 'Not enough coins.';
    S.coins -= next.cost; S.owned[id] = lv + 1; G.save(); return '';
  },
  launch() { const S = G.S; if (S && S.phase === 'shop') { S.phase = 'flight'; S.q = null; G.save(); } },
  // the flight ended: coins (capped) become pending, missions are ticked, then the question
  run(summary, coins) {
    const S = G.S; if (!S || S.phase !== 'flight') return;
    coins = clamp(Math.round(+coins || 0), 0, RUN_CAP);
    const dist = clamp(+summary.dist || 0, 0, 100000);
    if (dist > S.best) S.best = Math.round(dist * 10) / 10;
    if (summary.reachedIsland || summary.zoneIndex >= 6) S.reachedIsland = true;
    S.round++;
    (summary.missions || []).forEach(id => { S.missions[id] = true; });
    S.pending = coins; S.q = null;
    if (coins > 0) S.phase = 'question';
    else { S.phase = 'shop'; S.stats.log.push('Flight ' + S.round + ': no coins.'); }
    G.save();
  },
};
function send(o) {
  if (!G.S) return;
  if (o.type === 'buy') { const why = rules.buy(o.id); if (why) hud.toast(why); }
  else if (o.type === 'launch') rules.launch();
  else if (o.type === 'run') rules.run(o.summary || {}, o.coins);
  onState();
}
function meView() { return JSON.parse(JSON.stringify(G.S || {})); }

// ---------------------------------------------------------------- input
const KEYMAP = { KeyW: ['up'], ArrowUp: ['up'], KeyS: ['down'], ArrowDown: ['down'], Space: ['pull', 'boost', 'confirm'], Enter: ['confirm'], Escape: ['pause'], KeyP: ['pause'] };
const keys = {}, pressed = {}; let mouseDown = false;
const typing = e => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
window.addEventListener('keydown', e => {
  const acts = KEYMAP[e.code]; if (!acts || typing(e)) return;
  if (game.mode === 'launch' || game.mode === 'flight' || game.mode === 'results') {
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.code === 'Space' && document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur();
  }
  if (!keys[e.code]) acts.forEach(a => pressed[a] = true);
  keys[e.code] = true;
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouseDown = false; });
renderer.domElement.addEventListener('mousedown', e => { if (e.button === 0) { mouseDown = true; pressed.confirmClick = true; } });
window.addEventListener('mouseup', () => { mouseDown = false; });
renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
const held = a => (a === 'pull' || a === 'boost') && mouseDown || Object.keys(KEYMAP).some(k => keys[k] && KEYMAP[k].includes(a));
const clearInput = () => { for (const k in keys) keys[k] = false; for (const k in pressed) delete pressed[k]; mouseDown = false; };
const endFrameInput = () => { for (const k in pressed) delete pressed[k]; };

// ---------------------------------------------------------------- game state
const game = {
  mode: 'boot', paused: false, t: 0,
  stats: null, pull: 0, pullHeld: false, launchAngle: 0.3, launchArmed: false,
  f: null, prev: null, flightTime: 0, endTimer: 0, startX: 0, power: 0,
  thermals: 0, birds: 0, gusts: 0, gustIds: {}, rainTime: 0, maxSoggy: 0, motorTime: 0,
  zoneIdx: 0, islandThisFlight: false, landedHandled: false,
  results: null, resultsAt: 0, resultsDone: false,
};
let shopView = null, pauseCard = null;
let scenery, plane, launcher, air, hud = { toast: noop, hide: noop, flight: noop, launch: noop, results: noop };

function statsFor(owned) { return call('data', 'statsFor', [owned || {}], null) || Object.assign({}, (PP.data && PP.data.BASE) || { launchPower: 13 }); }
const owned = () => (G.S && G.S.owned) || {};

// ---------------------------------------------------------------- screens
function closeScreens() {
  if (shopView) { safe('shop.close', () => shopView.close()); shopView = null; $('shop').hidden = true; }
  if (pauseCard) { pauseCard.remove(); pauseCard = null; game.paused = false; }
  G.panel(false);
}
function goShop() {
  closeScreens(); hud.hide(); hint('');
  game.mode = 'shop'; game.f = null; game.paused = false;
  game.stats = statsFor(owned()); plane.setOwned(owned()); if (launcher.setOwned) launcher.setOwned(owned());
  launcher.mood('idle'); launcher.setPull(0, game.launchAngle);
  music('shop');
  $('shop').hidden = false;
  if (M.shop && M.shop.openShop) shopView = guard('shop', M.shop.openShop($('shop'), meView(), { upgrades: (PP.data && PP.data.UPGRADES) || [] }, send, onFly));
  updateHud();
}
function onFly() { if (game.mode === 'shop') goLaunch(); }
const LAUNCH_HINT = 'Hold the mouse or Space to pull back. Let go to fly! W and S to aim.';
function goLaunch(sameRound) {
  closeScreens(); hud.hide();
  if (G.S.phase === 'shop') rules.launch();
  game.mode = 'launch'; game.paused = false; game.pull = 0; game.pullHeld = false; game.launchArmed = false;
  game.stats = statsFor(owned()); plane.setOwned(owned()); if (launcher.setOwned) launcher.setOwned(owned());
  if (sameRound !== true) { call('world', 'newRound', [(G.S.seed || 1) + (G.S.round || 0)]); air.clear(); }   // new air each flight
  call('world', 'resetFlight', []);
  game.f = null; clearInput();
  camSnapNext = false;
  music('flight'); hint(LAUNCH_HINT);
  game.results = null;
  updateHud();
}
function launch() {
  const power = clamp(game.pull, 0, 1), angle = game.launchAngle;
  const at = launchAt(power, angle);
  let f = has('physics', 'createFlight') ? call('physics', 'createFlight', [game.stats, { angle, power, x: at.x, y: at.y }, world()], null) : null;
  if (!f) { const lp = launchPoint(), sp = 13 * (0.35 + 0.65 * power); f = { x: lp.x, y: lp.y, x0: lp.x, vx: Math.cos(angle) * sp, vy: Math.sin(angle) * sp, angle, state: 'flying', stars: 0, maxY: lp.y, events: [], t: 0 }; }
  if (!f.events) f.events = [];
  f.magnet = (game.stats && +game.stats.magnet) || 0;
  if (f.t === undefined) f.t = 0;
  game.f = f; game.prev = { x: f.x, y: f.y, angle: f.angle };
  Object.assign(game, { mode: 'flight', flightTime: 0, endTimer: 0, startX: f.x, power, thermals: 0, birds: 0, gusts: 0, gustIds: {}, rainTime: 0, maxSoggy: 0, motorTime: 0, zoneIdx: 0, islandThisFlight: false, landedHandled: false });
  hint(''); launcher.mood('watch'); launcher.setPull(0, angle);
  sound('launch', { power });
  air.handleEvents([{ type: 'launch', x: f.x, y: f.y }], f);
}
const ZONE_TO_MISSION = { school: 0, town: 1, river: 2, fields: 3, hills: 4, beach: 5, sea: 5, island: 6, open: 6 };
function zoneIndexAt(x) { const z = call('world', 'zoneAt', [x], null), i = z && ZONE_TO_MISSION[z.id]; return i === undefined ? 0 : i; }

function endFlight() {
  const f = game.f; if (!f || game.mode !== 'flight') return;
  const me = G.S, dist = Math.max(0, f.x - (game.startX || 0)), maxAlt = f.maxY || 0, best = me.best || 0;
  const summary = {
    dist, maxAlt, stars: f.stars || 0, time: game.flightTime,
    thermals: game.thermals, gusts: game.gusts, birds: game.birds, skips: f.skips || 0,
    rainTime: game.rainTime, maxSoggy: game.maxSoggy, soggyAtEnd: f.soggy || 0,
    glideTime: Math.max(0, game.flightTime - game.motorTime), motorTime: game.motorTime, power: game.power,
    endState: f.state === 'splash' ? 'splash' : 'landed', state: f.state,
    zoneIndex: game.zoneIdx, landZone: zoneIndexAt(f.x),
    reachedIsland: game.islandThisFlight, round: (me.round || 0) + 1,
  };
  summary.newBest = dist > best + 0.5 && (me.round || 0) > 0;
  const coins = call('data', 'coinsFor', [summary, game.stats, me], null);
  const lines = [];
  if (coins && coins.items) coins.items.forEach(it => lines.push({ label: it.label, detail: it.detail || '', coins: it.amount !== undefined ? it.amount : it.coins }));
  else lines.push({ label: 'Distance', detail: Math.round(dist) + ' m', coins: Math.round(dist * 0.5) });
  // missions: checked on a copy (rules.run ticks them on the save); their rewards join the run's coins
  const mstate = { missions: Object.assign({}, me.missions || {}), owned: me.owned || {}, round: (me.round || 0) + 1, reachedIsland: !!me.reachedIsland || best >= ISLAND_X(), coins: me.coins };
  const done = call('missions', 'check', [summary, mstate], []) || [];
  done.forEach(m => lines.push({ label: 'Mission', detail: m.name || m.desc || m.id, coins: +m.reward || 0 }));
  let total = 0; lines.forEach(l => total += +l.coins || 0);
  total = Math.max(0, Math.round(total));
  if (total > RUN_CAP) { lines.push({ label: 'Top limit', detail: 'At most ' + RUN_CAP + ' coins a flight', coins: RUN_CAP - total }); total = RUN_CAP; }
  summary.missions = done.map(m => m.id);
  game.results = { summary, lines, total };
  game.mode = 'results'; game.resultsAt = performance.now(); game.resultsDone = false;
  send({ type: 'run', summary, coins: total });
  launcher.mood(f.state === 'splash' ? 'facepalm' : (summary.newBest || summary.stars > 2 ? 'cheer' : 'watch'));
  hud.hide(); hud.results(lines, total);
  hint(total ? 'Press Enter for your question' : 'Press Enter to go to the shop');
  updateHud();
}
function goQuestion() {
  closeScreens(); hud.hide(); hint('');
  game.mode = 'question'; game.f = null;
  music('shop');
  updateHud();
  bank.open();
}
function pause() {
  if (game.paused || (game.mode !== 'flight' && game.mode !== 'launch')) return;
  game.paused = true; clearInput();
  pauseCard = shellCard('<h2>Paused</h2>', [['Resume', resume], ['Restart flight', () => { resume(); goLaunch(true); }]]);
}
function resume() { if (!game.paused) return; game.paused = false; if (pauseCard) { pauseCard.remove(); pauseCard = null; } clearInput(); if (game.mode === 'launch') { game.launchArmed = false; hint(LAUNCH_HINT); } }

// The save changed: move between screens.
function onState() {
  const S = G.S; if (!S) return;
  updateHud();
  if (game.mode === 'shop') {
    if (S.phase === 'flight') goLaunch();
    else if (shopView) { shopView.refresh(meView()); game.stats = statsFor(owned()); plane.setOwned(owned()); }
  }
}
function resultsContinue() {
  if (game.mode !== 'results' || game.resultsDone) return;
  game.resultsDone = true; hint('');
  if (G.S.phase === 'question') goQuestion(); else goShop();
}

// ---------------------------------------------------------------- simulation
function simStep(dt) {
  if (game.paused) return;
  game.t += dt;
  if (game.mode === 'launch') {
    if (held('up')) game.launchAngle = clamp(game.launchAngle + 0.8 * dt, 0, 0.9);
    if (held('down')) game.launchAngle = clamp(game.launchAngle - 0.8 * dt, -0.1, 0.9);
    const holding = held('pull');
    if (!game.launchArmed) { if (!holding) game.launchArmed = true; }
    else if (holding) { game.pullHeld = true; game.pull = clamp(game.pull + dt / 1.1, 0, 1); sound('stretch', { level: game.pull }); }
    else if (game.pullHeld) { game.pullHeld = false; if (game.pull > 0.05) { launch(); return; } game.pull = 0; }
    launcher.mood(game.pullHeld ? 'pull' : 'idle');
    return;
  }
  if (game.mode === 'flight') flightStep(dt);
}
function flightStep(dt) {
  const f = game.f, w = world();
  game.prev.x = f.x; game.prev.y = f.y; game.prev.angle = f.angle;
  const evs = [];
  if (f.state === 'flying') {
    const sdt = dt * SIM_SPEED;
    game.flightTime += sdt;
    const controls = { up: held('up'), down: held('down'), boost: held('boost') };
    if (has('physics', 'step')) call('physics', 'step', [f, controls, sdt, w]);
    else { f.vy -= 9.81 * sdt; f.x += f.vx * sdt; f.y += f.vy * sdt; f.t += sdt; if (f.y > f.maxY) f.maxY = f.y; if (f.y <= groundAt(f.x)) { f.y = groundAt(f.x); f.state = 'landed'; } }
    if (!(f.x === f.x) || !(f.y === f.y)) { f.state = 'landed'; f.x = game.prev.x; f.y = game.prev.y; warnOnce('flight NaN'); }
    // world items: the glue applies the effects (world.collect never changes f), as the 2D game's main.js does
    const wev = call('world', 'collect', [f], []) || [];
    for (const e of wev) {
      if (!e) continue;
      if (e.type === 'bird') {
        game.birds++;
        if (has('physics', 'impulse')) call('physics', 'impulse', [f, e.dvx || 0, e.dvy || 0, e.spin || 0]);
        else { f.vx += e.dvx || 0; f.vy += e.dvy || 0; }
        sound('bird'); shake(0.4);
      } else if (e.type === 'balloon' || e.type === 'kite') {
        f.vx += e.dvx || 0; f.vy += e.dvy || 0; sound('bird', { soft: true });
      } else if (e.type === 'star') {
        f.stars = (f.stars || 0) + (e.value || 1); sound('star'); launcher.mood('cheer');
      } else if (e.type === 'thermal') {
        game.thermals++;
      } else if (e.type === 'zone') {
        const zi = ZONE_TO_MISSION[e.id]; if (zi !== undefined && zi > game.zoneIdx) game.zoneIdx = zi;
        if (e.name) hud.toast(e.name);
      } else if (e.type === 'island') {
        game.islandThisFlight = true; hud.toast('You reached the island!');
      }
      evs.push(e);
    }
    const gs = call('world', 'gustsIn', [f.x - 1, f.x + 1, f.t], null);
    if (gs) for (const g of gs) if (!game.gustIds[g.id] && Math.abs(g.wx || 0) + Math.abs(g.wy || 0) > 2) { game.gustIds[g.id] = 1; game.gusts++; evs.push({ type: 'gust', x: f.x, y: f.y, wx: g.wx, wy: g.wy }); }
    const a = call('world', 'air', [f.x, f.y, f.t], null), rain = a ? (a.rain || 0) : 0;
    if (rain > 0.2) game.rainTime += sdt;
    if ((f.soggy || 0) > game.maxSoggy) game.maxSoggy = f.soggy;
    if (f.boosting) game.motorTime += sdt;
    const zNow = zoneIndexAt(f.x); if (zNow > game.zoneIdx) game.zoneIdx = zNow;
    if (!game.islandThisFlight && f.x >= ISLAND_X()) game.islandThisFlight = true;
    const sp = Math.hypot(f.vx, f.vy);
    sound('wind', { level: clamp(sp / 22, 0, 1) });
    if (f.inThermal) sound('thermal', { level: a ? clamp((a.wy || 0) / 4, 0.2, 1) : 0.6 });
    if (rain > 0.05) sound('rain', { level: clamp(rain, 0, 1) });
    if (f.boosting) sound('motor', { level: 1 });
  } else {
    game.endTimer += dt;
    if (game.endTimer > 1.8) { endFlight(); return; }
  }
  const pev = has('physics', 'takeEvents') ? call('physics', 'takeEvents', [f], []) : (f.events ? f.events.splice(0) : []);
  for (const pe of pev) {
    const type = typeof pe === 'string' ? pe : pe && pe.type;
    if (type === 'skip') sound('splash', { small: true });
    else if (type === 'thermal-enter') sound('thermal', { level: 0.8 });
    evs.push(typeof pe === 'string' ? { type: pe, x: f.x, y: f.y } : pe);
  }
  if (f.state !== 'flying' && !game.landedHandled) {
    game.landedHandled = true;
    const spl = f.state === 'splash';
    if (spl) sound('splash'); else sound('land', { speed: Math.hypot(f.vx, f.vy) });
    if (!evs.some(x => x && (x.type === 'land' || x.type === 'splash'))) evs.push({ type: spl ? 'splash' : 'land', x: f.x, y: f.y });
    launcher.mood(spl ? 'facepalm' : 'watch'); shake(spl ? 0.3 : 0.2);
  }
  if (evs.length) air.handleEvents(evs, f);
}

// ---------------------------------------------------------------- the camera
const camPos = new THREE.Vector3(30, 22, 26), camVel = new THREE.Vector3(), look = new THREE.Vector3(10, 13, 0), lookVel = new THREE.Vector3();
const tPos = new THREE.Vector3(), tLook = new THREE.Vector3();
// the springs work relative to an anchor (the flying plane), so a fast plane never runs away from a lagging spring
const anchor = new THREE.Vector3(), anchorPrev = new THREE.Vector3(); let anchorKind = '';
let camSnapNext = true, shakeAmt = 0, camDir = 0.2;
function shake(a) { shakeAmt = Math.max(shakeAmt, a); }
function springTo(p, v, target, w, dt) {   // critically damped spring
  const n = Math.max(1, Math.ceil(dt / (1 / 60))), h = dt / n;
  for (let i = 0; i < n; i++) {
    v.x += (-2 * w * v.x - w * w * (p.x - target.x)) * h; v.y += (-2 * w * v.y - w * w * (p.y - target.y)) * h; v.z += (-2 * w * v.z - w * w * (p.z - target.z)) * h;
    p.addScaledVector(v, h);
  }
}
function updateCamera(dt, fi) {
  const lp = launchPoint(), t = performance.now() / 1000;
  let w = 3.2, wl = 4.5;
  if (game.mode === 'launch') {
    // over the shoulder on the school roof, looking down the course at the town
    const a = game.launchAngle, p = game.pull;
    tPos.set(lp.x - 4.4 - p * 1.0, lp.y + 0.45 + a * 0.6, 1.7 + p * 0.3);
    tLook.set(lp.x + 12, lp.y + 0.6 + a * 6, -1.5);
    w = 2.4; wl = 2.4;
  } else if (fi) {
    // chase: behind and a little above, pulls back with speed and height
    const sp = Math.hypot(fi.vx || 0, fi.vy || 0), flying = fi.state === 'flying';
    const dirT = flying && sp > 0.5 ? clamp(Math.atan2(fi.vy, fi.vx), -0.7, 0.6) : camDir * 0.98;
    camDir = lerp(camDir, dirT, 1 - Math.exp(-dt * 2));
    const h = Math.max(0, fi.y - ROOF_Y());
    const dist = clamp(3.4 + sp * 0.22 + h * 0.06, 3.4, 40);
    const c = Math.cos(camDir), s = Math.sin(camDir);
    tPos.set(fi.x - dist * c * 0.92, fi.y - dist * s * 0.55 + 0.6 + dist * 0.13, dist * 0.36);
    tLook.set(fi.x + (flying ? (fi.vx || 0) * 0.35 : 0), fi.y + (flying ? clamp(fi.vy || 0, -15, 15) * 0.15 : 0.5), 0);
    if (!flying) { tPos.x = fi.x - 5; tPos.z = 9; tPos.y = fi.y + 3.5; }
    w = flying ? 3.6 : 1.6; wl = 6;
  } else {
    // start, shop and question: a slow drift beside the roof, the town behind
    tPos.set(lp.x + 16 + Math.sin(t * 0.12) * 4, lp.y + 7 + Math.sin(t * 0.17), 18 + Math.cos(t * 0.12) * 3);
    tLook.set(lp.x - 2, lp.y + 1, -2);
    w = 1.2; wl = 1.2;
  }
  const kind = fi && game.mode === 'flight' ? 'plane' : 'none';
  if (kind === 'plane') anchor.set(fi.x, fi.y, 0); else anchor.set(0, 0, 0);
  if (kind !== anchorKind) { anchorKind = kind; anchorPrev.copy(anchor); }
  const da = anchor.clone().sub(anchorPrev); anchorPrev.copy(anchor);
  camPos.add(da); look.add(da);
  if (camSnapNext) { camPos.copy(tPos); look.copy(tLook); camVel.set(0, 0, 0); lookVel.set(0, 0, 0); camSnapNext = false; }
  springTo(camPos, camVel, tPos, w, dt);
  springTo(look, lookVel, tLook, wl, dt);
  const gmin = groundAt(camPos.x) + 1.2; if (camPos.y < gmin) { camPos.y = gmin; if (camVel.y < 0) camVel.y = 0; }
  camera.position.copy(camPos);
  if (shakeAmt > 0.001) { camera.position.x += (Math.random() - 0.5) * shakeAmt; camera.position.y += (Math.random() - 0.5) * shakeAmt; shakeAmt *= Math.exp(-dt * 6); }
  camera.lookAt(look);
}

// ---------------------------------------------------------------- drawing
function render(alpha, dt) {
  fitSize();
  const f = game.f, mode = game.mode, t = game.t;
  let fi = null;
  if (f && mode === 'flight') {
    fi = Object.assign({}, f);
    fi.x = lerp(game.prev.x, f.x, alpha); fi.y = lerp(game.prev.y, f.y, alpha); fi.angle = lerp(game.prev.angle, f.angle, alpha);
  } else if (mode === 'results' && f) fi = f;
  const o = plane.obj;
  if (fi) {
    o.visible = true; o.position.set(fi.x, fi.y, 0); o.rotation.set(0, 0, fi.angle || 0);
    o.scale.setScalar(lerp(o.scale.x, 1.5, 1 - Math.exp(-dt * 3)));   // the plane grows a little once it flies, so it reads in the chase view
    plane.update(fi, dt, t);
    if (fi.state === 'splash' && M.scenery && typeof M.scenery.wave === 'function') { const wv = safe('scenery.wave', () => M.scenery.wave(fi.x, 0, performance.now() / 1000), 0); if (isFinite(wv)) o.position.y = fi.y + wv; }
  } else if (mode !== 'question') {
    const a = game.launchAngle, p = mode === 'launch' ? game.pull : 0, at = launchAt(p, a);
    o.visible = true; o.position.set(at.x, at.y, 0); o.rotation.set(0, 0, a); o.scale.setScalar(1);
    plane.update({ x: at.x, y: at.y, angle: a, vx: 0, vy: 0, state: 'flying', t: 0, onLauncher: true, pull: p }, dt, t);
  } else o.visible = false;
  launcher.setPull(mode === 'launch' ? game.pull : 0, game.launchAngle);
  if (launcher.look) { if (fi) launcher.look(fi.x, fi.y); else launcher.look(null); }
  launcher.update(t);
  updateCamera(dt, fi);
  scenery.update(t, camera);
  air.update(fi ? fi.t || t : t, fi, camera);
  if (!game.paused) {
    if (mode === 'launch') hud.launch(game.pull, game.launchAngle);
    else if (fi && mode === 'flight') hud.flight(fi, world(), Object.assign({}, game.stats, { best: G.S ? G.S.best : 0, players: [] }));
  }
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------- the loop: fixed 60 Hz steps, interpolated drawing, timer fallback
let acc = 0, last = 0, lastFrameAt = 0, ready = false;
function frameInput() {
  if (pressed.pause) { if (game.paused) resume(); else pause(); }
  if (game.mode === 'results' && (pressed.confirm || pressed.confirmClick)) resultsContinue();
  if (game.mode === 'results' && performance.now() - game.resultsAt > 4500) resultsContinue();
}
function frame(now, fromTimer) {
  if (!ready) return;
  if (!last) last = now;
  let dt = (now - last) / 1000; last = now;
  if (dt > 0.25) dt = 0.25; if (dt < 0) dt = 0;
  lastFrameAt = performance.now();
  if (hiddenNow()) { acc = 0; endFrameInput(); return; }   // nothing moves while the page is hidden
  acc += dt;
  safe('input', frameInput);
  let n = 0;
  while (acc >= STEP && n < MAX_STEPS) { safe('simStep', () => simStep(STEP)); acc -= STEP; n++; }
  if (n === MAX_STEPS) acc = 0;
  endFrameInput();
  safe('render', () => render(acc / STEP, dt));
}
function rafLoop() { requestAnimationFrame(rafLoop); frame(performance.now(), false); }
setInterval(() => { if (performance.now() - lastFrameAt > 100) frame(performance.now(), true); }, 50);

// ---------------------------------------------------------------- full screen (the site's way: never the browser's own)
let full = false;
function setFull(on) { full = !!on; document.documentElement.classList.toggle('p3-fs', full); $('fsBtn').textContent = full ? 'Exit full screen' : 'Full screen'; }
$('fsBtn').onclick = () => {
  const want = !full;
  if (window.parent !== window) { try { window.parent.postMessage({ type: 'BC_APP_FULLSCREEN', on: want }, '*'); } catch (e) { } }
  setFull(want);
};
addEventListener('message', e => { const m = e.data; if (e.source === window.parent && m && m.type === 'BC_APP_FULLSCREEN_STATE') setFull(!!m.on); });
$('hud').addEventListener('mousedown', e => { if (game.mode === 'results' && e.button === 0) resultsContinue(); });
$('menuBtn').onclick = () => { if (game.mode !== 'shop') return; closeScreens(); game.mode = 'start'; bank.showStart(); updateHud(); };

// ---------------------------------------------------------------- start
(async function boot() {
  const names = ['scenery', 'plane', 'air', 'hud', 'shop'];
  const mods = await Promise.all(names.map(n => import('./pp3d/' + n + '.js').catch(e => { warnOnce('import ' + n, e); return {}; })));
  names.forEach((n, i) => M[n] = mods[i] || {});
  const w = world();
  scenery = guard('scenery', safe('scenery', () => M.scenery.buildScenery(scene, w), null) || { update: noop });
  let own = 0; scene.traverse(o => { if (o.isLight) own++; });
  if (!own) shellLights.forEach(l => scene.add(l));
  air = guard('air', safe('air', () => M.air.buildAir(scene, w), null) || { update: noop, handleEvents: noop, clear: noop });
  hud = guard('hud', safe('hud', () => M.hud.hud($('hud')), null) || hud);
  plane = guard('plane', safe('plane', () => M.plane.makePlane({}), null) || { obj: new THREE.Group(), setOwned: noop, update: noop });
  plane.obj = plane.obj || new THREE.Group();
  scene.add(plane.obj);
  launcher = guard('launcher', safe('launcher', () => M.plane.makeLauncher(scene, w), null) || { setPull: noop, mood: noop, update: noop });
  window.addEventListener('pointerdown', () => call('audio', 'init', []), { once: true });
  ready = true;
  requestAnimationFrame(rafLoop);
  $('loading').remove();
  game.mode = 'start';
  if (!window.ExamGame || !PP.physics) $('screen').innerHTML = '<div class="bb-card bb-start"><h1>Paper Pilot 3D</h1><p class="bb-lead">The game did not load. Reload the page.</p></div>', G.panel(true);
  else bank.showStart();
})();

// ---------------------------------------------------------------- testing hooks
window.__paperPilot3d = {
  game, G, scene, camera, renderer,
  get mode() { return game.mode; },
  launchNow(power = 1, angle) { if (game.mode !== 'launch') goLaunch(); if (angle !== undefined) game.launchAngle = angle; game.pull = power; launch(); },
  endFlight() { if (game.mode === 'flight') { game.f.state = 'landed'; endFlight(); } },
  continueResults: resultsContinue, goShop, goLaunch,
};
