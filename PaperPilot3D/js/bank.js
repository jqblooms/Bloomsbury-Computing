// Paper Pilot 3D: the start screen, the question that banks a flight's coins, and the lesson result. The question card is
// BridgeBuilder3D's exam round (BridgeBuilder3D/js/rounds.js) for ONE question, with the party server's pay rule
// (LobbyPaperPilot.cs): the flight's coins wait as pending (at most 1500); try 1 pays pending x marks / max, a second try
// pays half of what was missed, skipping loses them. Learn mode as Data Bridge 3D: worked example, free AI help, Try a new
// question (it pays what is left). Same ExamGame client, answer spaces and help as the site. DOM in the panel (#screen).
// G is the shared object from main.js:
//   G.S (the save), G.setId, G.setTitle, G.learn, G.GOAL, G.save(), G.load(k, d), G.store(k, v), G.gameKey(),
//   G.panel(on), G.updateHud(), G.coinPop(n), G.newGame(), G.resume(), G.toShop(note)
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const api = () => window.ExamGame;
const call = fn => { try { return Promise.resolve(fn()); } catch (e) { return Promise.reject(e); } };
const errText = e => (e && e.message) || 'Something went wrong. Try again.';
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

export function createBank(G) {
  let sets = [];
  const screen = () => $('screen');

  // ---------------------------------------------------------------- results for the lesson slide
  function postResult() {
    const S = G.S;
    if (window.parent === window || !S || G.learn) return;   // Learn mode never counts as finishing the slide
    const done = (S.stats.answered || 0) >= G.GOAL;
    if (done) G.store('done:' + G.setId, true);
    const before = !!G.load('done:' + G.setId, false);
    const head = done ? 'Finished.' : before ? 'Finished on an earlier visit.' : 'Not finished yet.';
    const line = ' Banked ' + (S.stats.answered || 0) + ' of ' + G.GOAL + ' flights. Best flight ' + Math.round(S.best || 0) + ' m. Marks ' + S.stats.marks + ' of ' + S.stats.max + '.';
    try {
      window.parent.postMessage({ type: 'BC_APP_RESULT', questionId: 'paper-pilot-3d-' + G.setId.replace(/:/g, '-'), label: 'Paper Pilot 3D: ' + (G.setTitle || G.setId),
        summary: head + line + (S.stats.log.length ? ' ' + S.stats.log.slice(-10).join(' ') : ''), complete: done || before }, '*');
    } catch (e) { }
  }

  // ---------------------------------------------------------------- start screen
  function showStart() {
    G.S = null; G.panel(true); G.updateHud();
    screen().innerHTML = '<div class="bb-card bb-start"><p class="bb-lead">Loading...</p></div>';
    call(() => api().sets()).then(list => {
      sets = (list || []).filter(s => s && s.setId);
      if (!sets.length) throw new Error('No question topics yet.');
      if (!G.setId || !sets.some(s => s.setId === G.setId)) G.setId = sets[0].setId;
      drawStart();
    }).catch(e => {
      screen().innerHTML = '<div class="bb-card bb-start"><h1>Paper Pilot 3D</h1><p class="bb-lead">' + esc(errText(e)) + '</p><button class="bc-btn" id="retry">Try again</button></div>';
      $('retry').onclick = showStart;
    });
  }
  const validSave = s => s && s.v === 1 && /^(shop|flight|question)$/.test(s.phase) && s.stats;
  function drawStart() {
    if (api().warm) api().warm(G.setId);
    const cur = sets.filter(s => s.setId === G.setId)[0];
    G.setTitle = cur ? (cur.title || cur.setId) : G.setId;
    let saved = G.load(G.gameKey(), null);
    if (!validSave(saved)) saved = null;
    const L = G.learn;
    let h = '<div class="bb-card bb-start"><h1>Paper Pilot 3D</h1>' +
      '<p class="bb-lead">Launch a paper plane from the school roof. Fly over the town, the river and the fields to the lighthouse island. ' +
      'After each flight, answer an exam question to bank your coins. Then buy upgrades in the pencil case.</p>' +
      '<p class="bb-label">Pick a topic</p>' + (api().topicPicker ? api().topicPicker(sets, G.setId, { pillClass: 'bb-pill' }) :
        '<div class="bb-choice-row">' + sets.map(s => '<button class="bb-pill' + (s.setId === G.setId ? ' is-on' : '') + '" data-set="' + esc(s.setId) + '">' + esc(s.title || s.setId) + '</button>').join('') + '</div>') +
      '<p class="bb-label">Pick a mode</p><div class="bb-choice-row bb-modes" role="group" aria-label="Mode">' +
      '<button class="bb-pill' + (L ? '' : ' is-on') + '" data-mode="play" aria-pressed="' + !L + '">Play</button>' +
      '<button class="bb-pill' + (L ? ' is-on' : '') + '" data-mode="learn" aria-pressed="' + L + '">Learn</button></div>' +
      '<p class="bb-mode-note">' + (L
        ? 'Learn mode: see a worked example and ask the AI for help at any time. Help is free. A wrong answer? Try again or get a new question. Learn mode does not finish the game for your lesson.'
        : 'Play mode: answer exam questions on your own to bank your coins. This counts for your lesson.') + '</p>' +
      (saved && saved.best ? '<p class="bb-label">Your best flight: ' + Math.round(saved.best) + ' m</p>' : '');
    if (saved) {
      h += '<div class="bb-start-go"><button class="bc-btn bb-big" id="cont">' + (L ? 'Continue Learn: flight ' : 'Continue: flight ') + ((saved.round || 0) + 1) + '</button>' +
        '<button class="bc-btn is-outline" id="fresh">New game</button></div>';
    } else h += '<div class="bb-start-go"><button class="bc-btn bb-big" id="go">' + (L ? 'Start Learn mode' : 'Start') + '</button></div>';
    h += '<p class="bb-label p3-keys">Hold Space or the mouse to pull the catapult, let go to fly. W and S: tilt. Esc: pause.</p>';
    screen().innerHTML = h + '</div>';
    screen().querySelectorAll('[data-set]').forEach(b => { b.onclick = () => { G.setId = b.getAttribute('data-set'); drawStart(); }; });
    screen().querySelectorAll('[data-mode]').forEach(b => { b.onclick = () => { G.learn = b.getAttribute('data-mode') === 'learn'; G.store('mode', G.learn ? 'learn' : 'play'); drawStart(); }; });
    if ($('go')) $('go').onclick = () => { G.newGame(); G.resume(); };
    if ($('cont')) $('cont').onclick = () => { G.S = saved; G.resume(); };
    if ($('fresh')) $('fresh').onclick = function () {
      if (this.getAttribute('data-sure')) { G.store(G.gameKey(), null); drawStart(); return; }
      this.setAttribute('data-sure', '1'); this.textContent = 'Click again to start over';
    };
    const first = $('cont') || $('go'); if (first) { try { first.focus({ preventScroll: true }); } catch (e) { } }
  }

  // ---------------------------------------------------------------- the question (S.q)
  // S.q = { pool, base, rate, paid, qs: [{ qid, text, marks, blocks }], items: [{ answer, doc, attempt, first, fb, open, err, rid }] }
  const blankItem = () => ({ answer: '', doc: null, attempt: 1, first: null, fb: null, open: false, err: '' });
  let ansBox = null, ansSaveT = 0, sending = false, sendFailed = '', skipSure = false;

  function open() {
    const S = G.S;
    if (!S.q) S.q = { pool: S.pending, base: 0, rate: 0, paid: 0, qs: null, items: null };
    G.save(); G.panel(true); G.updateHud();
    const r = S.q;
    if (r.qs) { show(); return; }
    screen().innerHTML = '<div class="bb-card bb-q"><p class="bb-lead">Loading a question...</p></div>';
    call(() => api().next(G.setId, { count: 1, maxMarks: 99 })).then(list => {
      list = (list || []).filter(q => q && q.qid).slice(0, 1);
      if (!list.length) throw new Error('No questions right now.');
      r.qs = list.map(q => ({ qid: q.qid, text: q.text, marks: Number(q.marks) || 1, blocks: q.blocks || null }));
      r.items = [blankItem()];
      r.rate = Math.max(0, r.pool - (r.base || 0)) / r.qs[0].marks;
      G.save();
      if (G.S && G.S.q === r) show();
    }).catch(e => {
      screen().innerHTML = '<div class="bb-card bb-q"><p class="bb-lead">' + esc(errText(e)) + '</p>' +
        '<div class="bb-start-go"><button class="bc-btn" id="retry">Try again</button></div></div>';
      $('retry').onclick = open;
    });
  }
  const canSend = it => !it.fb || it.open;
  function mountAnswer(q, it, ro) {
    const opts = { doc: it.doc, text: it.bs ? '' : it.answer || '', state: it.bs || null, readOnly: ro, rows: 3, maxLength: 800,
      label: 'Your answer', labelEl: $('ansLabel'),
      placeholder: 'Type your final answer here. You can type working here too.',
      onChange: (text, doc, st) => {
        it.answer = text; it.doc = doc; if (st) it.bs = st;
        clearTimeout(ansSaveT); ansSaveT = setTimeout(G.save, 400);
        updateActs();
      } };
    const blocks = q.blocks || (api().blocksFor ? api().blocksFor(q.qid) : null);
    if (window.BCExamQuestion && window.BCExamQuestion.answerUI) return window.BCExamQuestion.answerUI($('qText'), $('ans'), { text: q.text, blocks }, opts);
    if (window.BCExamQuestion) window.BCExamQuestion.render($('qText'), { text: q.text, blocks }); else $('qText').textContent = q.text;
    return window.BCAnswerBox.mount($('ans'), opts);
  }
  const left = () => { const r = G.S.q; return Math.max(0, r.pool - (r.paid || 0)); };

  function show() {
    const S = G.S, r = S.q, L = G.learn, q = r.qs[0], it = r.items[0], edit = canSend(it);
    const pane = $('panel'), scrollY = pane ? pane.scrollTop : 0, firstShow = !$('bankForm');
    const head = it.fb
      ? '<div class="p3-bank"><span class="num">+' + (r.paid || 0) + '</span><div><h2>' + (it.fb.marks >= it.fb.max ? 'Full marks!' : it.fb.marks ? 'Some marks' : 'No marks this time') + '</h2>' +
        '<p class="bb-lead">You banked ' + plural(r.paid || 0, 'coin') + '.' + (edit ? ' A second try pays half of what you missed.' : '') + '</p></div></div>'
      : '<div class="p3-bank"><span class="num">' + r.pool + '</span><div><h2>Bank your ' + plural(r.pool, 'coin') + '</h2>' +
        '<p class="bb-lead">Answer this question. Full marks bank them all. Part marks bank part of them.</p></div></div>';
    let h = '<div class="bb-card bb-q" id="bankForm">' + head + '<div class="bb-round-head">' +
      '<span class="bb-pill">' + plural(q.marks, 'mark') + '</span>' +
      (it.attempt === 2 && it.open ? '<span class="bb-pill is-warn">Second try: half coins</span>' : '') +
      (L ? '<span class="bb-pill bb-learn-tag">Learn mode</span>' : '') + '</div>' +
      '<section class="bb-qblock" id="qb"><div class="bb-q-text" id="qText"></div>' +
      (L ? '<div class="bb-ex" id="ex"></div>' : '') +
      '<p class="bb-label" id="ansLabel">Your answer' + (edit ? ' (you must type it)' : '') + ':</p><div id="ans" class="bb-ans"></div>' +
      '<div class="bb-fb" id="fb" hidden></div><div id="help"></div><p class="bb-q-err" id="err" hidden></p></section>' +
      '<div class="bb-round-foot"><p class="bb-q-err" id="sendErr" hidden></p><div class="bb-q-actions" id="bankActs"></div></div></div>';
    screen().innerHTML = h;
    ansBox = mountAnswer(q, it, !edit || sending);
    if (!edit || sending) ansBox.setReadOnly(true);
    if (it.fb) showFeedback();
    if (L) { drawExample(); mountHelp(); }
    if (it.err) { $('err').hidden = false; $('err').textContent = it.err; }
    updateActs();
    if (firstShow && edit) setTimeout(() => { try { ansBox.focus(); } catch (e) { } }, 30);
    else if (pane) pane.scrollTop = scrollY;
  }

  function showFeedback() {
    const it = G.S.q.items[0], fb = it.fb, box = $('fb');
    box.hidden = false;
    box.className = 'bb-fb ' + (it.open ? 'is-old ' : '') + (fb.marks === fb.max ? 'is-good' : fb.marks ? 'is-part' : 'is-bad');
    box.innerHTML = '<div class="bb-fb-head"><b>' + (it.open ? 'First try: ' : '') + fb.marks + ' of ' + plural(fb.max, 'mark') + '</b>' +
      (fb.pay ? '<span class="bb-coin-pop">+' + fb.pay + ' coins</span>' : '') + '</div>' +
      (fb.feedback ? '<p class="bb-fb-text"></p>' : '');
    if (fb.feedback) box.querySelector('.bb-fb-text').textContent = fb.feedback;
    if (fb.marks < fb.max) mountHelp();
  }
  // The AI help. Play: after a mistake. Learn: at any time, free.
  function mountHelp() {
    const it = G.S.q.items[0];
    if (!window.BCExamHelp || !$('help')) return;
    window.BCExamHelp.mount($('help'), { qid: G.S.q.qs[0].qid, label: G.learn ? 'Ask the AI for help (free)' : 'I need help',
      answer: () => it.marked || it.answer || '',
      api: G.learn && window.ExamGame ? { helpGet: q => window.ExamGame.helpGet(q, true), help: (q, s, a) => window.ExamGame.help(q, s, a, true) } : undefined });
  }

  // ---------------------------------------------------------------- Learn mode: worked examples (op similar)
  const exState = {};
  function drawExample() {
    const box = $('ex'), q = G.S.q.qs[0]; if (!box) return;
    const e = exState[q.qid] || (exState[q.qid] = { open: false, loading: false, err: '', data: null, shown: [] });
    if (!e.open) {
      box.innerHTML = '<button type="button" class="bc-btn is-outline bb-ex-btn" id="exGo">See a worked example</button>' + (e.err ? '<p class="bb-q-err">' + esc(e.err) + '</p>' : '');
      $('exGo').onclick = () => { e.open = true; if (!e.data) loadExample(); else drawExample(); };
      return;
    }
    if (e.loading || !e.data) { box.innerHTML = '<div class="bb-ex-card"><p class="bb-ex-note">Finding a worked example...</p></div>'; return; }
    const d = e.data;
    box.innerHTML = '<div class="bb-ex-card" role="region" aria-label="Worked example">' +
      '<div class="bb-ex-head"><b>Worked example</b><span class="bb-ex-note">A different question, with its answer. Use it to see how to answer yours.</span></div>' +
      '<p class="bb-ex-label">Example question (' + plural(d.marks, 'mark') + ')</p><div class="bb-ex-q" id="exQ"></div>' +
      '<p class="bb-ex-label">Model answer</p><div class="bb-ex-model" id="exM"></div>' +
      (d.fallback ? '<p class="bb-ex-label">How to work it out</p><div class="bb-ex-model" id="exF"></div>' : '') +
      '<div class="bb-q-actions">' + (d.count > 1 ? '<button type="button" class="bc-btn is-outline" id="exMore">Show another example</button>' : '') +
      '<button type="button" class="bc-btn is-text" id="exHide">Hide example</button></div></div>';
    if (window.BCExamQuestion) window.BCExamQuestion.render($('exQ'), { text: d.text, blocks: d.blocks || null }); else $('exQ').textContent = d.text;
    $('exM').textContent = d.model;
    if (d.fallback) $('exF').textContent = d.fallback;
    if ($('exMore')) $('exMore').onclick = loadExample;
    $('exHide').onclick = () => { e.open = false; drawExample(); };
  }
  function loadExample() {
    const q = G.S.q.qs[0], e = exState[q.qid], r = G.S.q;
    if (e.loading) return;
    if (!api().similar) { e.open = false; e.err = 'Worked examples are not ready yet. Reload the page.'; drawExample(); return; }
    e.loading = true; e.err = '';
    drawExample();
    call(() => api().similar(G.setId, q.qid, e.shown)).then(d => {
      e.loading = false;
      if (d && d.qid && d.model) { e.data = d; if (e.shown.indexOf(d.qid) < 0) e.shown.push(d.qid); else e.shown = [d.qid]; }
      else { e.open = false; e.err = 'There is no worked example for this question yet. Ask the AI for help instead.'; }
      if (G.S && G.S.q === r) drawExample();
    }, err => {
      e.loading = false; e.open = !!e.data; e.err = errText(err);
      if (G.S && G.S.q === r) drawExample();
    });
  }
  // Learn mode: swap a question that did not get full marks for a new one; it pays what is left.
  function newQuestion() {
    const r = G.S.q;
    if (sending || !G.learn) return;
    r.base = r.paid || 0; r.qs = null; r.items = null;
    G.save(); open();
  }
  function openRetry() {
    const it = G.S.q.items[0];
    if (it.fb && it.fb.canRetry && !it.open) { it.open = true; it.attempt = 2; it.err = ''; }
    G.save(); show();
    setTimeout(() => { try { ansBox.focus(); } catch (e) { } }, 30);
  }

  function updateActs() {
    const r = G.S.q, acts = $('bankActs'); if (!acts) return;
    const it = r.items[0], open = canSend(it), retry = it.fb && it.fb.canRetry && !it.open;
    const text = ansBox ? ansBox.text() : it.answer;
    const ready = open && String(text || '').trim();
    let h = '';
    if (open) h += '<button class="bc-btn bb-big" id="submitBtn"' + (ready && !sending ? '' : ' disabled') + '>' + (sending ? 'Marking...' : sendFailed ? 'Send again' : 'Submit') + '</button>';
    if (!open && retry) h += '<button class="bc-btn bb-big" id="againBtn">Try again: up to ' + plural(Math.round(left() / 2), 'coin') + '</button>';
    if (G.learn && !sending && !open && !retry && it.fb && it.fb.marks < it.fb.max && left() > 0) h += '<button class="bc-btn is-outline" id="newQ">Try a new question</button>';
    if (!sending && it.fb && !(open && it.attempt === 1)) h += '<button class="bc-btn' + (open || retry ? ' is-outline' : ' bb-big') + '" id="toShop">' + (open || retry ? 'Stop here and keep ' + plural(r.paid || 0, 'coin') : 'Go to the shop') + '</button>';
    else if (!sending && !it.fb) h += '<button class="bc-btn is-text bb-skip" id="skipBtn">' + (skipSure ? 'Click again to lose ' + plural(left(), 'coin') : 'Skip (lose the coins)') + '</button>';
    acts.innerHTML = h;
    const se = $('sendErr');
    if (se) { se.hidden = !sendFailed || sending; se.textContent = sendFailed; }
    if ($('submitBtn')) $('submitBtn').onclick = submit;
    if ($('againBtn')) $('againBtn').onclick = openRetry;
    if ($('newQ')) $('newQ').onclick = newQuestion;
    if ($('toShop')) $('toShop').onclick = finish;
    if ($('skipBtn')) $('skipBtn').onclick = () => { if (skipSure) { skipSure = false; finish(); } else { skipSure = true; updateActs(); } };
  }

  function sendAnswer(item) {
    const a = api();
    if (a.submitMany) return call(() => a.submitMany([item])).then(list => list && list[0]);
    return call(() => a.submit(item.qid, item.answer, item.attempt, '', item.rid));
  }
  function submit() {
    const S = G.S, r = S.q, it = r.items[0], q = r.qs[0];
    if (sending || !canSend(it)) return;
    if (!String(ansBox ? ansBox.text() : '').trim()) { try { ansBox.focus(); } catch (e) { } return; }
    it.answer = ansBox.text(); it.doc = ansBox.doc(); if (ansBox.state) it.bs = ansBox.state(); it.err = '';
    if (!it.rid) it.rid = api().newRid ? api().newRid() : 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    const payload = { qid: q.qid, answer: it.answer, attempt: it.attempt, image: '', rid: it.rid };
    G.save();
    sending = true; sendFailed = ''; skipSure = false;
    ansBox.setReadOnly(true); if ($('err')) $('err').hidden = true;
    updateActs();
    sendAnswer(payload).then(res => {
      sending = false; sendFailed = '';
      if (!G.S || G.S.q !== r) return;
      if (!res || res.error) {
        it.err = (res && res.error) || 'No mark came back for this question. Submit it again.';
        if (it.attempt === 2 && /no second try/i.test(it.err)) { it.open = false; it.rid = ''; if (it.fb) it.fb.canRetry = false; }
      } else {
        const max = Number(res.max) || q.marks, marks = Math.max(0, Math.min(max, Number(res.marks) || 0));
        let pay;
        if (it.attempt === 1) { it.first = marks; pay = Math.round(marks * r.rate); }
        else pay = Math.round(Math.max(0, marks - (it.first || 0)) * r.rate * 0.5);   // a second try: half of what was missed
        pay = Math.min(pay, left());
        const before = it.attempt === 2 && it.fb ? it.fb.pay || 0 : 0;
        it.fb = { marks, max, feedback: res.feedback || '', canRetry: !!res.canRetry && it.attempt === 1 && marks < max, pay: before + pay };
        it.open = false; it.rid = ''; it.marked = it.answer;
        if (pay) { S.coins += pay; r.paid += pay; }
        G.save(); G.updateHud(); G.coinPop(pay);
      }
      G.save();
      if ($('bankForm')) show();
    }, e => {
      sending = false;
      sendFailed = e && e.message === 'Sign in to play.' ? errText(e) + ' Your answer is saved.' : 'Could not reach the marker. Your answer is saved.';
      G.save();
      if (G.S && G.S.q === r && $('bankForm')) show();
    });
  }
  // The question is over: what is banked stays, the rest of the pending coins are lost.
  function finish() {
    const S = G.S, r = S.q;
    if (sending) return;
    sendFailed = ''; skipSure = false;
    if (r && r.qs) {
      const it = r.items[0], q = r.qs[0];
      const best = it.fb && it.fb.marks != null ? Math.max(it.first || 0, it.fb.marks) : 0;
      S.stats.max += q.marks; S.stats.marks += best;
      if (it.fb) S.stats.answered = (S.stats.answered || 0) + 1;
      S.stats.log.push('Flight ' + S.round + ': ' + (it.fb ? best + ' of ' + q.marks + ' marks, banked ' + (r.paid || 0) + ' of ' + r.pool + ' coins.' : 'skipped the question.'));
    }
    const paid = r ? r.paid || 0 : 0, lost = r ? Math.max(0, r.pool - paid) : 0;
    S.q = null; S.pending = 0; S.phase = 'shop';
    G.save(); postResult();
    G.toShop(paid ? 'You banked ' + plural(paid, 'coin') + '.' : lost ? 'No coins banked this time.' : '');
  }

  return { showStart, drawStart, open, postResult, get sending() { return sending; } };
}
