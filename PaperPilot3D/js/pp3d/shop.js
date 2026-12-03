// Paper Pilot 3D: the pencil-case shop (owner: SHOP).
//
// export function openShop(root, me, data, send, onFly) -> { refresh(me), close() }
//   root  : element the shop draws into (it fills it).
//   me    : server state for this player { coins, owned, best, round, missions, phase, ... }.
//   data  : pp3d_init data { upgrades } (server costs win over the copy in window.PP.data).
//   send  : function(msg) to the server. Buying sends {type:'buy', id}; Fly! sends {type:'launch'}.
//   onFly : called once after {type:'launch'} is sent.
// Coins and levels are NEVER changed here: a buy shows "Buying..." until the next refresh(me) shows the new level
// (or 4 s pass). Keys: 1-6 buy, arrows / WASD move, Enter or Space press the selected card or Fly!, F flies.
// The screen is laid out at 1280x720 and scaled to fit root.

const HEAD = '"Segoe Print", "Bradley Hand", cursive', NUM = 'system-ui, "Segoe UI", sans-serif';
const CSS = `
.pps3{position:absolute;inset:0;overflow:hidden;z-index:20;font-family:var(--font-body);color:var(--ink);user-select:none;}
.pps3-dim{position:absolute;inset:0;background:var(--scrim);}
.pps3-box{position:absolute;left:0;top:0;width:1280px;height:720px;transform-origin:0 0;}
.pps3-case{position:absolute;left:24px;top:22px;width:1232px;height:676px;border-radius:46px;background:#2f5f8c;
 background-image:radial-gradient(rgba(255,255,255,.08) 2px,transparent 2.5px);background-size:14px 14px;
 box-shadow:0 10px 0 #1f4266,0 18px 40px rgba(0,0,0,.45);}
.pps3-zip{position:absolute;left:60px;right:60px;top:14px;height:16px;border-radius:8px;
 background:repeating-linear-gradient(90deg,#c9cdd4 0 6px,#6b7280 6px 9px);box-shadow:inset 0 2px 0 rgba(0,0,0,.25);}
.pps3-pull{position:absolute;right:46px;top:4px;width:30px;height:46px;border-radius:8px 8px 14px 14px;background:#e9c443;box-shadow:inset -4px -4px 0 #c79f22;}
.pps3-page{position:absolute;left:58px;top:58px;width:850px;height:610px;background:var(--surface);border:1px solid var(--line-strong);border-radius:16px;box-shadow:var(--shadow-3);}
.pps3-holes{display:none;}
.pps3-title{position:absolute;left:32px;top:16px;font:800 34px var(--font-display);color:var(--ink);}
.pps3-hint{position:absolute;right:28px;top:28px;font:500 16px var(--font-body);color:var(--muted);}
.pps3-grid{position:absolute;left:32px;top:84px;width:786px;display:grid;grid-template-columns:repeat(3,250px);gap:18px;}
.pps3-card{position:relative;height:244px;background:var(--surface-2);border:1px solid var(--line-strong);border-radius:16px;
 padding:12px 14px 10px;box-sizing:border-box;cursor:pointer;transition:transform .08s,border-color .08s;}
.pps3-card:hover,.pps3-card.sel{transform:translateY(-3px);border-color:var(--brand);background:var(--surface-3);}
.pps3-card.sel{outline:2px solid var(--brand);outline-offset:3px;}
.pps3-tape{display:none;}
.pps3-row{display:flex;align-items:center;gap:10px;}
.pps3-icon{width:46px;height:46px;flex:none;background:#f4f1e6;border-radius:10px;padding:3px;box-sizing:border-box;}
.pps3-icon svg{width:100%;height:100%;display:block;}
.pps3-name{font:800 22px var(--font-display);line-height:1.05;color:var(--ink);}
.pps3-key{position:absolute;right:10px;top:8px;font:700 13px var(--font-body);color:var(--muted);border:1px solid var(--line-strong);border-radius:6px;padding:0 6px;}
.pps3-pips{display:flex;gap:6px;margin:8px 0 4px;}
.pps3-pip{width:24px;height:12px;border:1px solid var(--line-strong);border-radius:4px;background:var(--surface-4);}
.pps3-pip.on{background:var(--c);border-color:var(--c);}
.pps3-next{font:500 14px var(--font-body);color:var(--muted);}
.pps3-lvl{font:700 18px var(--font-display);color:var(--brand-dark);margin-top:2px;}
.pps3-txt{font:500 16px var(--font-body);line-height:1.25;margin-top:2px;color:var(--ink-soft);}
.pps3-buy{position:absolute;left:14px;right:14px;bottom:12px;height:44px;border-radius:999px;border:1px solid var(--brand-solid);
 background:var(--brand-solid);color:#fff;font:800 20px var(--font-display);display:flex;align-items:center;justify-content:center;gap:8px;}
.pps3-card:hover .pps3-buy,.pps3-card.sel .pps3-buy{filter:brightness(1.12);}
.pps3-card.poor .pps3-buy{background:var(--surface-4);color:var(--muted);border-color:var(--line-strong);}
.pps3-card.max .pps3-buy{background:var(--good-soft);color:var(--good);border-color:var(--good-line);}
.pps3-card.wait .pps3-buy{background:var(--brand-soft-strong);color:var(--ink);}
.pps3-card.wait .pps3-buy span{display:inline-block;width:16px;height:16px;border:3px solid var(--ink);border-right-color:transparent;border-radius:50%;animation:pps3Spin .7s linear infinite;}
@keyframes pps3Spin{to{transform:rotate(360deg)}}
.pps3-card.flash{animation:pps3Flash .5s;}
@keyframes pps3Flash{0%{transform:scale(1.05);border-color:var(--accent)}100%{transform:none}}
.pps3-card.shake{animation:pps3Shake .3s;}
@keyframes pps3Shake{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
.pps3-side{position:absolute;left:934px;top:58px;width:290px;height:610px;}
.pps3-coins{position:relative;background:var(--surface);border:1px solid var(--line-strong);border-radius:16px;padding:10px 16px;box-shadow:var(--shadow-2);}
.pps3-coins .lab{font:700 17px var(--font-display);color:var(--muted);}
.pps3-coins .val{display:flex;align-items:center;gap:10px;font:800 50px var(--font-display);color:var(--accent);line-height:1;}
.pps3-coins .val.bump{animation:pps3Bump .35s;}
@keyframes pps3Bump{40%{transform:scale(.88);color:var(--bad)}}
.pps3-prev{margin-top:14px;height:132px;background:#bfe3ff;border:1px solid var(--line-strong);border-radius:16px;position:relative;overflow:hidden;}
.pps3-prev canvas{width:100%;height:100%;display:block;}
.pps3-round{margin-top:8px;font:700 18px var(--font-display);color:#fff;text-align:center;}
.pps3-mis{margin-top:8px;background:var(--surface);border:1px solid var(--line-strong);border-radius:16px;padding:8px 12px;}
.pps3-mis .h{font:800 17px var(--font-display);color:var(--ink);}
.pps3-mis .m{display:flex;gap:6px;align-items:baseline;font:500 14px var(--font-body);line-height:1.25;margin-top:3px;color:var(--ink-soft);}
.pps3-mis .m b{flex:none;font-weight:800;color:var(--accent);}
.pps3-mis .m i{font-style:normal;flex:1;}
.pps3-fly{display:flex;align-items:center;justify-content:center;width:100%;box-sizing:border-box;border:1px solid var(--brand-solid);border-radius:999px;
 cursor:pointer;margin-top:12px;height:80px;background:var(--brand-solid);color:#fff;font:800 40px var(--font-display);box-shadow:var(--shadow-2);transition:transform .08s;}
.pps3-fly:hover,.pps3-fly.sel{transform:translateY(-3px);filter:brightness(1.12);}
.pps3-fly.sel{outline:2px solid var(--brand);outline-offset:4px;}
.pps3-fly.going{background:var(--surface-4);border-color:var(--line-strong);color:var(--muted);cursor:default;}
.pps3-flyk{font:700 15px var(--font-body);opacity:.8;margin-left:10px;}
`;

const TAPE = [['#ffb3c7', '#ffd6e2'], ['#a8e6cf', '#d5f5e7'], ['#ffd59e', '#ffe9c7'], ['#b9c8ff', '#dce4ff'], ['#e0b3ff', '#f0d9ff'], ['#9fe3f0', '#d1f3f9']];
const PIP = ['#4fa3e0', '#58c27d', '#f0a020', '#ff7a59', '#9b6ae0', '#e0559b'];
const S = 'fill="none" stroke="#2b2b3a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"';
const ICONS = {
  paper: `<svg viewBox="0 0 64 64"><path d="M14 8 L42 8 L52 18 L52 56 L14 56 Z" fill="#fffdf5" ${S}/><path d="M42 8 L42 18 L52 18" ${S}/><path d="M20 28 H46 M20 36 H46 M20 44 H38" stroke="#7fb3e0" stroke-width="2.5" stroke-linecap="round"/></svg>`,
  fold: `<svg viewBox="0 0 64 64"><path d="M6 36 L58 14 L30 40 Z" fill="#fff" ${S}/><path d="M30 40 L34 54 L58 14" fill="#dceeff" ${S}/><path d="M8 50 q6 -4 12 0" stroke="#f0a020" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>`,
  band: `<svg viewBox="0 0 64 64"><path d="M14 10 V46 M50 10 V46" ${S}/><path d="M14 46 Q14 58 32 58 Q50 58 50 46" ${S}/><path d="M14 16 Q32 38 50 16" stroke="#e0559b" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="32" cy="27" r="4" fill="#2b2b3a"/></svg>`,
  motor: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="6" fill="#ffd84a" ${S}/><path d="M32 26 C24 6 40 6 32 26 M32 38 C40 58 24 58 32 38 M26 32 C6 40 6 24 26 32 M38 32 C58 24 58 40 38 32" fill="#b9e3ff" ${S}/></svg>`,
  tape: `<svg viewBox="0 0 64 64"><circle cx="30" cy="34" r="20" fill="#ffd6e2" ${S}/><circle cx="30" cy="34" r="9" fill="#fff" ${S}/><path d="M44 48 L60 54 L58 44 L48 40" fill="#ffd6e2" ${S}/></svg>`,
  gadget: `<svg viewBox="0 0 64 64"><path d="M14 14 V36 A18 18 0 0 0 50 36 V14 H40 V36 A8 8 0 0 1 24 36 V14 Z" fill="#ff7a59" ${S}/><path d="M14 14 H24 V22 H14 Z M40 14 H50 V22 H40 Z" fill="#e8e8ee" ${S}/><path d="M54 6 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" fill="#ffd84a" stroke="#2b2b3a" stroke-width="1.5"/></svg>`
};
const coin = w => `<svg viewBox="0 0 40 40" width="${w}" height="${w}"><circle cx="20" cy="20" r="17" fill="#ffd84a" stroke="#2b2b3a" stroke-width="3"/><circle cx="20" cy="20" r="11" fill="none" stroke="#c79f22" stroke-width="2.5"/><path d="M20 13 l2 5 5 .5 -4 3.5 1.3 5 -4.3 -2.8 -4.3 2.8 1.3 -5 -4 -3.5 5 -.5z" fill="#c79f22"/></svg>`;
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PP = () => (typeof window !== 'undefined' && window.PP) || {};
function snd(n) { try { const a = PP().audio; if (a && a.play) a.play(n); } catch (e) { } }

function ensureCss() {
  if (document.getElementById('pps3-css')) return;
  const s = document.createElement('style'); s.id = 'pps3-css'; s.textContent = CSS; document.head.appendChild(s);
}

// Server costs from pp3d_init data.upgrades, in any of these shapes:
//   [{id, costs:[..]}] | [{id, levels:[{cost}|n]}] | {id:[..]} | {id:{costs|levels}}
function serverCosts(data) {
  const out = {}, ups = data && data.upgrades;
  const costsOf = u => Array.isArray(u) ? u.map(l => (l && typeof l === 'object') ? l.cost : l)
    : u ? (u.costs || (u.levels || []).map(l => (l && typeof l === 'object') ? l.cost : l)) : null;
  if (Array.isArray(ups)) ups.forEach(u => { if (u && u.id) out[u.id] = costsOf(u); });
  else if (ups && typeof ups === 'object') for (const k in ups) out[k] = costsOf(ups[k]);
  return out;
}

// One list for the cards: wording from the 2D game's data.js, costs from the server when it sent them.
function buildLines(data) {
  const sc = serverCosts(data), local = (PP().data && PP().data.UPGRADES) || [], lines = [];
  const ids = local.length ? local.map(u => u.id) : Object.keys(sc);
  ids.forEach(id => {
    const u = local.find(x => x.id === id) || { id, name: id, icon: id, desc: '', levels: [] };
    const costs = sc[id] && sc[id].length ? sc[id] : u.levels.map(l => l.cost);
    const levels = costs.map((c, i) => {
      const L = u.levels[i] || {};
      return { cost: Number(c) || 0, title: L.title || ('Level ' + (i + 1)), text: L.text || '' };
    });
    lines.push({ id, name: u.name || id, icon: u.icon || id, desc: u.desc || '', levels });
  });
  return lines;
}

function bestDist(b) { return typeof b === 'number' ? b : (b && typeof b === 'object' ? (b.dist || b.distance || 0) : 0); }
function missionState(m) {
  if (Array.isArray(m)) { const o = {}; m.forEach(id => { o[id] = true; }); return o; }
  return (m && typeof m === 'object') ? m : {};
}

export function openShop(root, me, data, send, onFly) {
  ensureCss();
  let st = me || {}, lines = buildLines(data), sel = 0, closed = false;
  let pending = null;          // { idx, id, level, coins, at }
  let flown = false, sawLeave = false, lastCoins = null;
  const el = document.createElement('div'); el.className = 'pps3';
  if (root === document.body) el.style.position = 'fixed';
  root.appendChild(el);
  const N = () => lines.length, FLY = () => lines.length;

  // ---------- markup ----------
  const h = [];
  h.push('<div class="pps3-dim"></div><div class="pps3-box"><div class="pps3-case"><div class="pps3-zip"></div><div class="pps3-pull"></div></div>');
  h.push('<div class="pps3-page"><div class="pps3-holes"></div><div class="pps3-title">Pencil Case</div>');
  h.push(`<div class="pps3-hint">Click a card or press 1 to ${N()} to buy</div><div class="pps3-grid">`);
  lines.forEach((u, i) => {
    h.push(`<div class="pps3-card" data-i="${i}" style="--t1:${TAPE[i % 6][0]};--t2:${TAPE[i % 6][1]};--c:${PIP[i % 6]}">` +
      `<div class="pps3-tape"></div><div class="pps3-key">${i + 1}</div>` +
      `<div class="pps3-row"><div class="pps3-icon">${ICONS[u.icon] || ICONS.gadget}</div><div class="pps3-name">${esc(u.name)}</div></div>` +
      '<div class="pps3-pips"></div><div class="pps3-next"></div><div class="pps3-lvl"></div><div class="pps3-txt"></div><div class="pps3-buy"></div></div>');
  });
  h.push('</div></div><div class="pps3-side">');
  h.push(`<div class="pps3-coins"><div class="lab">My coins</div><div class="val">${coin(46)}<span class="n">0</span></div></div>`);
  h.push('<div class="pps3-prev"><canvas width="290" height="132"></canvas></div><div class="pps3-round"></div>');
  h.push('<div class="pps3-mis"></div>');
  h.push('<div class="pps3-fly" data-i="fly">Fly!<span class="pps3-flyk">F</span></div></div></div>');
  el.innerHTML = h.join('');
  const box = el.querySelector('.pps3-box'), cards = [...el.querySelectorAll('.pps3-card')], flyBtn = el.querySelector('.pps3-fly');

  // ---------- painting ----------
  function nextOf(u) { const lv = (st.owned && st.owned[u.id]) | 0; return lv >= u.levels.length ? null : Object.assign({ level: lv + 1 }, u.levels[lv]); }
  function paint() {
    if (closed) return;
    const coins = st.coins | 0, owned = st.owned || {};
    el.querySelector('.pps3-coins .n').textContent = coins;
    if (lastCoins !== null && coins < lastCoins) bump(el.querySelector('.pps3-coins .val'), 'bump');
    lastCoins = coins;
    lines.forEach((u, i) => {
      const c = cards[i], lv = owned[u.id] | 0, nx = nextOf(u), wait = pending && pending.idx === i;
      let pips = ''; for (let k = 0; k < u.levels.length; k++) pips += `<div class="pps3-pip${k < lv ? ' on' : ''}"></div>`;
      c.querySelector('.pps3-pips').innerHTML = pips;
      c.classList.toggle('max', !nx);
      c.classList.toggle('poor', !!nx && nx.cost > coins && !wait);
      c.classList.toggle('wait', !!wait);
      const q = s => c.querySelector(s);
      if (!nx) {
        q('.pps3-next').textContent = `Level ${lv} of ${u.levels.length}`;
        q('.pps3-lvl').textContent = (u.levels[lv - 1] || {}).title || '';
        q('.pps3-txt').textContent = 'The best there is!';
        q('.pps3-buy').textContent = 'All done';
      } else {
        q('.pps3-next').textContent = lv ? `Next: level ${nx.level}` : 'Level 1';
        q('.pps3-lvl').textContent = nx.title;
        q('.pps3-txt').textContent = nx.text;
        q('.pps3-buy').innerHTML = wait ? '<span></span>Buying...'
          : nx.cost > coins ? `${coin(26)}${nx.cost}<span style="font-size:15px;font-weight:700">&nbsp;need ${nx.cost - coins} more</span>`
          : `Buy ${coin(26)}${nx.cost}`;
      }
      c.title = u.desc;
    });
    const bd = bestDist(st.best);
    el.querySelector('.pps3-round').textContent = 'Flight ' + ((st.round | 0) + 1) + (bd ? '  |  Best: ' + Math.round(bd) + ' m' : '');
    paintMissions();
    flyBtn.classList.toggle('going', flown);
    flyBtn.firstChild.textContent = flown ? 'Off you go' : 'Fly!';
    paintSel();
  }
  function paintMissions() {
    const M = PP().missions, box = el.querySelector('.pps3-mis');
    let list = [];
    try { if (M && M.next) list = M.next({ missions: missionState(st.missions), owned: st.owned || {} }, 3); } catch (e) { list = []; }
    if (!list.length) { box.style.display = 'none'; return; }
    box.style.display = '';
    box.innerHTML = '<div class="h">Next missions</div>' + list.map(m =>
      `<div class="m"><i>${esc(m.desc || m.name)}</i><b>+${m.reward | 0}</b></div>`).join('');
  }
  function paintSel() {
    cards.forEach((c, i) => c.classList.toggle('sel', i === sel));
    flyBtn.classList.toggle('sel', sel === FLY());
  }
  function bump(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }

  // ---------- actions ----------
  function buy(i) {
    const u = lines[i]; if (!u || flown) return;
    sel = i;
    const nx = nextOf(u), c = cards[i];
    if (pending) { paintSel(); return; }             // one buy at a time: wait for the server
    if (!nx || nx.cost > (st.coins | 0)) { bump(c, 'shake'); snd('click'); paintSel(); return; }
    pending = { idx: i, id: u.id, level: nx.level - 1, coins: st.coins | 0, at: Date.now() };
    try { send({ type: 'buy', id: u.id }); } catch (e) { pending = null; }
    paint();
  }
  function fly() {
    if (flown) return;
    flown = true; sawLeave = false; snd('click');
    try { send({ type: 'launch' }); } catch (e) { }
    paint();
    try { if (onFly) onFly(); } catch (e) { console.error(e); }
  }
  // A buy is settled when the server shows a new level, or the coins moved, or 4 s went by (refused).
  function settle() {
    if (!pending) return;
    const lv = (st.owned && st.owned[pending.id]) | 0, i = pending.idx;
    if (lv > pending.level) { pending = null; snd('buy'); bump(cards[i], 'flash'); }
    else if (Date.now() - pending.at > 4000) { pending = null; bump(cards[i], 'shake'); }
  }

  // ---------- input ----------
  function move(dx, dy) {
    const n = N(), cols = 3, f = FLY();
    if (sel < n) {
      const col = sel % cols;
      if (dx > 0 && (col === cols - 1 || sel + 1 >= n)) { sel = f; return; }
      if (dx) { sel = Math.max(0, Math.min(n - 1, sel + dx)); return; }
      const ns = sel + dy * cols; if (ns >= 0 && ns < n) sel = ns;
      return;
    }
    if (dx < 0) sel = Math.min(n - 1, cols - 1);
  }
  function onKey(e) {
    if (closed || !el.isConnected || el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return;
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    const k = e.key; let used = true;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') move(-1, 0);
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') move(1, 0);
    else if (k === 'ArrowUp' || k === 'w' || k === 'W') move(0, -1);
    else if (k === 'ArrowDown' || k === 's' || k === 'S') move(0, 1);
    else if (k === 'Enter' || k === ' ') { if (!e.repeat) { if (sel === FLY()) fly(); else buy(sel); } }
    else if (k === 'f' || k === 'F') { if (!e.repeat) fly(); }
    else if (/^[1-9]$/.test(k) && +k <= N()) { if (!e.repeat) buy(+k - 1); }
    else used = false;
    if (used) { e.preventDefault(); e.stopPropagation(); if (!closed) paintSel(); }
  }
  el.addEventListener('mousemove', e => {
    const t = e.target.closest && e.target.closest('[data-i]'); if (!t) return;
    const i = t.getAttribute('data-i'), n = i === 'fly' ? FLY() : +i;
    if (n !== sel) { sel = n; paintSel(); }
  });
  el.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('[data-i]'); if (!t) return;
    const i = t.getAttribute('data-i'); if (i === 'fly') fly(); else buy(+i);
  });
  // Stop mouse presses reaching the game (hold mouse = catapult pull).
  ['mousedown', 'pointerdown', 'mouseup', 'pointerup'].forEach(ev => el.addEventListener(ev, e => e.stopPropagation()));
  window.addEventListener('keydown', onKey, true);
  function fit() {
    if (closed) return;
    const w = el.clientWidth || window.innerWidth, hh = el.clientHeight || window.innerHeight, s = Math.min(w / 1280, hh / 720);
    box.style.transform = `translate(${(w - 1280 * s) / 2}px,${(hh - 720 * s) / 2}px) scale(${s})`;
  }
  window.addEventListener('resize', fit);
  const timer = setInterval(() => { if (pending && Date.now() - pending.at > 4000) { settle(); paint(); } fit(); }, 500);

  // ---------- preview: PLANE's 3D plane if it loads, else a 2D sketch. Timer driven (works in hidden tabs). ----------
  const cv = el.querySelector('.pps3-prev canvas');
  let prevT = 0, prevTimer = null, p3 = null;
  function sketch() {
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, t = prevT, owned = st.owned || {};
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#9fd6ff'); g.addColorStop(1, '#e8f6ff');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    for (let c = 0; c < 3; c++) {
      const cx = ((c * 130 - t * 30) % (W + 120) + W + 120) % (W + 120) - 60, cy = 26 + c * 38;
      ctx.beginPath(); ctx.arc(cx, cy, 12, 0, 7); ctx.arc(cx + 14, cy - 5, 15, 0, 7); ctx.arc(cx + 29, cy, 11, 0, 7); ctx.fill();
    }
    const a = Math.sin(t * 1.3) * 0.12, fl = owned.fold | 0, len = 110 + fl * 6;
    const cols = ['#ffffff', '#fdf6e3', '#ffe4ec', '#fffbe0', '#e8f7ff', '#ffe08a'];
    ctx.save(); ctx.translate(W / 2, H / 2 - Math.sin(t * 2) * 6); ctx.rotate(-a);
    ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = '#2b2b3a';
    ctx.fillStyle = cols[Math.min(5, owned.paper | 0)];
    ctx.beginPath(); ctx.moveTo(len / 2, 0); ctx.lineTo(-len / 2, -34 - fl * 2); ctx.lineTo(-len / 2 + 22, 3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#dceeff';
    ctx.beginPath(); ctx.moveTo(len / 2, 0); ctx.lineTo(-len / 2 + 22, 3); ctx.lineTo(-len / 2 + 8, 20); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (owned.tape | 0) { ctx.fillStyle = 'rgba(255,150,190,.75)'; ctx.fillRect(-14, -10, 13, 16); }
    if ((owned.motor | 0) > 0) {
      ctx.save(); ctx.translate(len / 2 + 3, 0); ctx.scale(1, Math.cos(t * 30)); ctx.fillStyle = '#b9e3ff';
      ctx.beginPath(); ctx.ellipse(0, 0, 4, 19, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    ctx.restore();
  }
  function tick() {
    if (closed) return;
    prevT += 0.05;
    if (p3) {
      try {
        const f = { x: 0, y: 0, vx: 12, vy: 0, angle: Math.sin(prevT * 1.3) * 0.12, angVel: 0, fuel: 1, soggy: 0, state: 'flying', boosting: ((st.owned || {}).motor | 0) > 0, preview: true };
        p3.plane.update(f, 0.05, prevT);
        p3.pivot.rotation.y = prevT * 0.6;
        p3.pivot.position.y = Math.sin(prevT * 2) * p3.bob;
        p3.renderer.render(p3.scene, p3.camera);
        return;
      } catch (e) { stop3d(); }
    }
    sketch();
  }
  function stop3d() { if (!p3) return; try { p3.renderer.dispose(); p3.renderer.domElement.remove(); } catch (e) { } p3 = null; cv.style.display = ''; }
  async function try3d() {
    try {
      const [THREE, PL] = await Promise.all([import('three'), import('./plane.js')]);
      if (closed || !PL.makePlane) return;
      const plane = PL.makePlane(Object.assign({}, st.owned || {}));
      if (!plane || !plane.obj) return;
      const scene = new THREE.Scene(); scene.background = new THREE.Color(0xbfe3ff);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x88aa77, 1.6));
      const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(3, 5, 4); scene.add(sun);
      const pivot = new THREE.Group(); pivot.add(plane.obj); scene.add(pivot);
      const bb = new THREE.Box3().setFromObject(plane.obj), size = bb.getSize(new THREE.Vector3()), mid = bb.getCenter(new THREE.Vector3());
      plane.obj.position.sub(mid);
      const r = Math.max(size.x, size.y, size.z, 0.01);
      const camera = new THREE.PerspectiveCamera(35, 290 / 132, r / 50, r * 50);
      camera.position.set(r * 0.9, r * 0.55, r * 1.5); camera.lookAt(0, 0, 0);
      const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'low-power' });
      renderer.setPixelRatio(1); renderer.setSize(290, 132, false);
      renderer.domElement.style.cssText = 'width:100%;height:100%;display:block;';
      if (closed) { renderer.dispose(); return; }
      cv.parentNode.appendChild(renderer.domElement); cv.style.display = 'none';
      p3 = { plane, scene, camera, renderer, pivot, bob: r * 0.04 };
    } catch (e) { p3 = null; }
  }
  prevTimer = setInterval(tick, 50);
  tick(); try3d();

  // ---------- start ----------
  sel = FLY();
  for (let i = 0; i < lines.length; i++) { const nx = nextOf(lines[i]); if (nx && nx.cost <= (st.coins | 0)) { sel = i; break; } }
  paint(); fit();

  return {
    refresh(next) {
      if (closed || !next) return;
      st = next;
      if (st.phase && st.phase !== 'shop') sawLeave = true;
      else if (flown && sawLeave && st.phase === 'shop') { flown = false; sawLeave = false; }
      settle();
      if (p3) { try { p3.plane.setOwned(Object.assign({}, st.owned || {})); } catch (e) { } }
      paint();
    },
    close() {
      if (closed) return;
      closed = true;
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', fit);
      clearInterval(timer); clearInterval(prevTimer);
      stop3d();
      el.remove();
    }
  };
}
