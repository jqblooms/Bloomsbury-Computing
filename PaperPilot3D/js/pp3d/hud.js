/* Paper Pilot 3D: flight HUD, launch gauge, results card, toasts (owner: HUD). Styles: /css/pp3d.css.

   export function hud(root) -> { flight(f, world, stats), launch(pull, angle), hide(), toast(text), results(lines, total) }

   flight(f, world, stats)  call every frame while flying. f = PP.physics flight (x, y, vx, vy, stars, fuel, soggy,
       inThermal, t). world = PP.world (ISLAND_X, ZONES). stats (all optional):
         motorFuel   seconds of motor (from PP.data.statsFor(owned)); falls back to f.stats.motorFuel. Fuel bar shows if > 0.
         best        my best distance in m (number or {dist}).
         players     [{id, name, color, x, s|phase}] everyone from pp3d_state; shown as small dots on the progress bar.
         me          my id (my own entry in players is skipped).
       Shows the flight layer and hides launch/results. Controls hint for the first 6 s of flight time.
   launch(pull, angle)  pull 0..1, angle in radians (about -0.1..0.9). Call every frame on the catapult.
   results(lines, total) lines = [{label, detail, coins}]; shows "This run earned N coins", the lines, then
       "Answer a question to bank them!". Stays until hide() (the QUESTION card follows).
   toast(text)          short note at the top that fades after about 2.6 s. Works in any state.
   hide()               hides flight, launch and results (toasts finish on their own). */

const IC = {
  plane: '<path d="M4 18 L30 6 L18 30 L15 20 Z"/><path d="M15 20 L30 6"/>',
  star: '<path d="M17 4 L21 13 L30 14 L23 20 L25 29 L17 24 L9 29 L11 20 L4 14 L13 13 Z"/>'
};
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function fmt(n) { n = Math.round(+n || 0); return n.toLocaleString('en-US'); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

const ISLE_SVG = '<svg class="tisle" viewBox="0 0 52 56"><path d="M2 50 Q26 36 50 50 Z" fill="#7cc47a" stroke="#2b3550" stroke-width="2.5"/>' +
  '<path d="M22 44 L24 14 L30 14 L32 44 Z" fill="#fff" stroke="#2b3550" stroke-width="2.5"/><path d="M23 30 H31" stroke="#e2557a" stroke-width="5"/>' +
  '<path d="M21 14 H33 L27 6 Z" fill="#e2557a" stroke="#2b3550" stroke-width="2.5" stroke-linejoin="round"/></svg>';
const MINI_PLANE = '<svg viewBox="0 0 34 28" class="tplane"><path d="M2 16 L32 4 L17 24 Z" fill="#fff" stroke="#2b3550" stroke-width="2.5" stroke-linejoin="round"/>' +
  '<path d="M17 24 L32 4 L14 17 Z" fill="#cfe0f3" stroke="#2b3550" stroke-width="2.5" stroke-linejoin="round"/></svg>';
/* aim dial: pivot (14,106), 0 rad = flat to the right, arc shows the usable range */
const DIAL_SVG = '<svg class="dial" viewBox="0 0 120 120">' +
  '<path d="M14 106 L114 106 A100 100 0 0 0 76.2 27.7 Z" fill="#fff8d6" stroke="#2b3550" stroke-width="2.5" stroke-linejoin="round"/>' +
  '<path d="M44 106 A30 30 0 0 0 32.7 82.5" fill="none" stroke="#9aa3bb" stroke-width="2" stroke-dasharray="3 4"/>' +
  '<g class="needle"><path d="M14 106 L104 106" stroke="#e2557a" stroke-width="5" stroke-linecap="round"/>' +
  '<path d="M104 106 L92 99 L94 106 L92 113 Z" fill="#e2557a"/></g>' +
  '<circle cx="14" cy="106" r="6" fill="#2b3550"/></svg>';

function ensureCss() {
  if ([...document.styleSheets].some(s => s.href && /pp3d\.css/.test(s.href)) || document.getElementById('pp3d-css')) return;
  const l = document.createElement('link'); l.id = 'pp3d-css'; l.rel = 'stylesheet'; l.href = '/css/pp3d.css'; document.head.appendChild(l);
}

function zonesFor(world) {
  const X = world.ISLAND_X || 5000, out = [];
  if (world.ZONES && world.ZONES.length) world.ZONES.forEach(z => out.push({ x: z.x0 != null ? z.x0 : z.x, name: z.name }));
  else if (world.zoneAt) {
    let prev = null;
    for (let i = 0; i <= 240; i++) {
      const x = X * i / 240; let z = null; try { z = world.zoneAt(x); } catch (e) { }
      const id = z && (z.id || z.name);
      if (id && id !== prev) { out.push({ x: x, name: z.name || z.id }); prev = id; }
    }
  }
  return out.filter(z => z.x != null && z.x > 0 && z.x < X);
}

export function hud(root) {
  ensureCss();
  root = root || document.body;
  const ui = el('div', 'pp-ui');
  const fl = el('div', 'pp-layer'), la = el('div', 'pp-layer'), re = el('div', 'pp-scr pp-dim');
  re.hidden = true;
  const toasts = el('div', 'pp-toasts');
  ui.append(fl, la);
  root.append(ui, re, toasts);

  /* ---------- flight layer ---------- */
  const L = el('div', 'pp-note pp-hl');
  L.innerHTML = '<div class="pp-tape l"></div><div class="lab">Distance</div><div class="pp-num pp-big"><span class="hd">0</span><small>m</small></div>' +
    '<div class="sub"><span><span class="lab">Height </span><b class="pp-num ha">0</b> m</span><span><span class="lab">Speed </span><b class="pp-num hs">0</b> m/s</span></div>' +
    '<div class="sub"><span><span class="lab">Stars </span><b class="pp-num hst">0</b></span></div>';
  const R = el('div', 'pp-note pp-hr');
  R.innerHTML = '<div class="pp-tape r"></div>' +
    '<div class="pp-meter fuel"><div class="ml"><span>Motor</span><span class="pp-num hfp"></span></div><div class="bar"><i></i></div></div>' +
    '<div class="pp-meter sog"><div class="ml"><span>Soggy</span><span class="pp-num hsp">dry</span></div><div class="bar"><i></i></div></div>';
  const T = el('div', 'pp-note pp-track');
  T.innerHTML = '<div class="pp-tape m"></div><div class="tin"><div class="tline"></div><div class="tfill"></div><div class="zones"></div>' +
    '<div class="tbest"></div><div class="dots"></div>' + MINI_PLANE + '</div>' + ISLE_SVG;
  const TH = el('div', 'pp-therm', 'Warm air! Going up');
  const HINT = el('div', 'pp-note pp-hint gone');
  fl.append(L, R, T, TH, HINT);
  const H = {
    d: L.querySelector('.hd'), a: L.querySelector('.ha'), s: L.querySelector('.hs'), st: L.querySelector('.hst'),
    fuel: R.querySelector('.fuel'), fuelFill: R.querySelector('.fuel i'), fuelP: R.querySelector('.hfp'),
    sogFill: R.querySelector('.sog i'), sogP: R.querySelector('.hsp'),
    zones: T.querySelector('.zones'), fill: T.querySelector('.tfill'), plane: T.querySelector('.tplane'),
    best: T.querySelector('.tbest'), dots: T.querySelector('.dots'), last: {}, world: null, dotEls: new Map()
  };
  function setTxt(k, node, v) { if (H.last[k] !== v) { H.last[k] = v; node.textContent = v; } }
  const pct = k => (clamp(k, 0, 1) * 100).toFixed(2) + '%';

  /* ---------- launch layer ---------- */
  const LA = el('div', 'pp-note pp-launch');
  LA.innerHTML = '<div class="pp-tape m"></div><h3>Catapult</h3><div class="gwrap"><div class="gauge"><i></i></div>' + DIAL_SVG + '</div>' +
    '<div class="vals"><span><span class="pp-hand pp-muted">Pull </span><b class="pp-num lp">0</b>%</span>' +
    '<span><span class="pp-hand pp-muted">Aim </span><b class="pp-num la">0</b>&deg;</span></div>' +
    '<div class="lhint">Hold <kbd>Space</kbd> or the mouse to pull back. Let go to fly!<br><kbd>W</kbd> <kbd>S</kbd> to aim.</div>';
  la.append(LA);
  const G = { fill: LA.querySelector('.gauge i'), needle: LA.querySelector('.needle'), p: LA.querySelector('.lp'), a: LA.querySelector('.la'), last: {} };

  let mode = null;
  function show(m) {
    if (mode === m) return; mode = m;
    fl.classList.toggle('on', m === 'flight');
    la.classList.toggle('on', m === 'launch');
    re.hidden = m !== 'results';
    if (m !== 'results') re.innerHTML = '';
  }

  function flight(f, world, stats) {
    if (!f) { if (mode === 'flight') show(null); return; }
    show('flight');
    world = world || (window.PP && window.PP.world) || {}; stats = stats || {};
    const X = world.ISLAND_X || 5000;
    if (H.world !== world || H.X !== X) {
      H.world = world; H.X = X; H.zones.innerHTML = '';
      const zs = zonesFor(world); let lastEnd = -1;
      zs.forEach((z, i) => {
        const k = z.x / X, nxt = zs[i + 1], room = (nxt ? Math.min(1, nxt.x / X) : 1) - k;
        const show = k > lastEnd && (String(z.name).length * 0.0095 + 0.012 <= room || !nxt);
        const e = el('div', 'tzone', show ? esc(z.name) : '');
        if (show) lastEnd = k + String(z.name).length * 0.0095;
        e.style.left = pct(k); H.zones.appendChild(e);
      });
    }
    const dist = Math.max(0, f.x || 0), alt = Math.max(0, f.y || 0), sp = Math.hypot(f.vx || 0, f.vy || 0);
    setTxt('d', H.d, fmt(dist)); setTxt('a', H.a, fmt(alt)); setTxt('s', H.s, fmt(sp)); setTxt('st', H.st, fmt(f.stars || 0));
    const k = clamp(dist / X, 0, 1), kp = Math.round(k * 1000);
    if (H.last.kp !== kp) { H.last.kp = kp; H.plane.style.left = pct(k); H.fill.style.width = pct(k); }
    let bd = stats.best; if (bd && typeof bd === 'object') bd = bd.dist;
    if (bd > 0) { H.best.style.display = 'block'; H.best.style.left = pct(bd / X); } else H.best.style.display = 'none';
    /* other players */
    const seen = new Set();
    (stats.players || []).forEach(p => {
      if (!p || p.id === stats.me || p.x == null) return;
      const id = p.id != null ? p.id : p.name; seen.add(id);
      let d = H.dotEls.get(id);
      if (!d) { d = el('div', 'tdot'); H.dots.appendChild(d); H.dotEls.set(id, d); }
      d.style.left = pct((+p.x || 0) / X); d.style.background = p.color || '#999'; d.title = p.name || '';
      d.classList.toggle('down', !!(p.s && p.s !== 'fly') || (p.phase && p.phase !== 'flight'));
    });
    H.dotEls.forEach((d, id) => { if (!seen.has(id)) { d.remove(); H.dotEls.delete(id); } });
    /* motor and soggy */
    const mf = stats.motorFuel != null ? stats.motorFuel : (f.stats && f.stats.motorThrust > 0 ? f.stats.motorFuel : 0);
    const motor = mf > 0;
    if (H.last.motor !== motor) { H.last.motor = motor; H.fuel.style.display = motor ? '' : 'none'; }
    if (motor) {
      const fp = clamp((f.fuel || 0) / mf, 0, 1), v = Math.round(fp * 100);
      if (H.last.fp !== v) { H.last.fp = v; H.fuelFill.style.width = v + '%'; H.fuelP.textContent = v + '%'; H.fuel.classList.toggle('low', fp < 0.2); }
    }
    const sg = Math.round(clamp(f.soggy || 0, 0, 1) * 100);
    if (H.last.sg !== sg) { H.last.sg = sg; H.sogFill.style.width = sg + '%'; H.sogP.textContent = sg ? sg + '%' : 'dry'; }
    const inT = !!f.inThermal;
    if (H.last.th !== inT) { H.last.th = inT; TH.classList.toggle('on', inT); }
    /* controls hint at the start */
    const t = f.t != null ? f.t : 99, wantHint = t < 6;
    if (H.last.hintMotor !== motor) {
      H.last.hintMotor = motor;
      HINT.innerHTML = '<kbd>W</kbd> <kbd>S</kbd> to tilt up and down.' + (motor ? ' Hold <kbd>Space</kbd> or the mouse for the motor.' : ' Find warm air to climb.');
    }
    if (H.last.hint !== wantHint) { H.last.hint = wantHint; HINT.classList.toggle('gone', !wantHint); }
  }

  function launch(pull, angle) {
    show('launch');
    pull = clamp(+pull || 0, 0, 1); angle = +angle || 0;
    const p = Math.round(pull * 100), deg = Math.round(angle * 180 / Math.PI);
    if (G.last.p !== p) { G.last.p = p; G.fill.style.height = p + '%'; G.p.textContent = p; LA.classList.toggle('full', p >= 100); }
    if (G.last.a !== deg) { G.last.a = deg; G.needle.setAttribute('transform', 'rotate(' + (-angle * 180 / Math.PI) + ' 14 106)'); G.a.textContent = deg; }
  }

  function results(lines, total) {
    lines = Array.isArray(lines) ? lines : [];
    if (total == null) total = lines.reduce((a, l) => a + (+l.coins || 0), 0);
    show(null); show('results');
    const c = el('div', 'pp-card pp-res');
    c.innerHTML = '<div class="pp-tape l"></div><div class="pp-tape r"></div>' +
      '<h2>Flight over!</h2><div class="earn">This run earned <b class="pp-num tv">0</b><span class="pp-coin"></span> coins</div>';
    const sc = el('div', 'pp-scroll'), box = el('div', 'pp-lines');
    lines.forEach(l => {
      const r = el('div', 'pp-ln');
      r.innerHTML = '<div class="k">' + esc(l.label) + '</div><div class="d">' + esc(l.detail) + '</div>' +
        '<div class="c">' + (l.coins == null ? '' : '+' + fmt(l.coins) + '<span class="pp-coin"></span>') + '</div>';
      box.appendChild(r);
    });
    const tr = el('div', 'pp-ln tot');
    tr.innerHTML = '<div class="k">Total</div><div class="d"></div><div class="c">' + fmt(total) + '<span class="pp-coin"></span></div>';
    box.appendChild(tr); sc.appendChild(box); c.appendChild(sc);
    c.appendChild(el('div', 'bank', 'Answer a question to bank them!'));
    re.appendChild(c);
    /* count up on a timer (not rAF, so it never stalls in a hidden tab) */
    const tv = c.querySelector('.tv'), t0 = Date.now(), iv = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / 900);
      tv.textContent = fmt(total * (1 - Math.pow(1 - k, 3)));
      if (k >= 1 || mode !== 'results' || !c.isConnected) { tv.textContent = fmt(total); clearInterval(iv); }
    }, 30);
  }

  function toast(text) {
    const t = el('div', 'pp-toast'); t.textContent = String(text == null ? '' : text);
    toasts.appendChild(t);
    while (toasts.children.length > 3) toasts.firstChild.remove();
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3100);
  }

  function hide() { show(null); }

  return { flight, launch, hide, toast, results };
}
