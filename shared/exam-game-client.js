// Exam Game client: exam questions and AI marking for any embedded game (first used by TowerDefence/).
// The game never sees answers or mark schemes: every call goes to the shell by postMessage
// (BC_EXAM_GAME_REQUEST -> BC_EXAM_GAME_RESULT), which runs ExamGame.gs as the signed-in student.
//   ExamGame.sets()                           -> Promise [{ setId, title, year, unit, count }]
//   ExamGame.next(setId, { count, maxMarks }) -> Promise [{ qid, text, marks, blocks? }]  (picked here from the questions file;
//     blocks: the question drawn as in the exam, by shared/exam-question.js; text stays the plain version)
//   ExamGame.warm(setId)                      -> starts the one history read for the set (also warms the relay)
//   ExamGame.submit(qid, answer, attempt, image) -> Promise { marks, max, feedback, canRetry, attempt, full }
//     image: optional pen working, a base64 PNG without the data: prefix ('' for none). AI marking only.
//   ExamGame.submitMany([{ qid, answer, attempt, image, rid }]) -> Promise [result | { qid, error }]
//     a whole round in ONE request, marked in parallel on the server; each item is a submit result (plus qid) or
//     its own error. A shell without the op gets the answers one request each instead.
//   ExamGame.similar(setId, qid, skip) -> Promise { qid, text, blocks?, marks, model, fallback?, count } | null
//     a worked example (Data Bridge Learn mode): a similar but different question from the set, with its model answer
//   Both submits retry by themselves after about 2 s and 5 s; rid (ExamGame.newRid()) makes a resend safe: the
//   server answers a send it already marked with the stored result, not a new attempt.
// Stub mode (no shell): ?examStub=1, ExamGame.useStub(true), or automatically when the page is not in a frame.
// Three practice questions, marked by checking the final number only.
(function () {
  'use strict';
  var params = new URLSearchParams(location.search);
  var stub = params.get('examStub') === '1' || window.parent === window;
  var pending = {}, seq = 0;

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.type !== 'BC_EXAM_GAME_RESULT' || e.source !== window.parent || !pending[d.reqId]) return;
    var p = pending[d.reqId];
    delete pending[d.reqId];
    clearTimeout(p.timer);
    if (d.ok) p.resolve(d.result); else p.reject(new Error(d.error || 'Something went wrong.'));
  });

  // A submit that fails to arrive (network error, relay timeout, server exception) is sent again by itself after
  // about 2 s, then 5 s, with the same rid, so the server answers a send it already marked with that stored result.
  var RETRY_MS = [2000, 5000];
  function noRetry(e) { var m = e && e.message; return m === 'Unknown request.' || m === 'Sign in to play.'; }
  function request(op, payload) {
    if (op !== 'submit' && op !== 'submitMany' && op !== 'masterySubmit' && op !== 'masterySave') return requestOnce(op, payload);
    var n = 0;
    var go = function () {
      return requestOnce(op, payload).catch(function (e) {
        if (noRetry(e) || n >= RETRY_MS.length) throw e;
        var wait = RETRY_MS[n++];
        return new Promise(function (res) { setTimeout(res, wait); }).then(go);
      });
    };
    return go();
  }
  function requestOnce(op, payload) {
    if (stub) return Promise.resolve().then(function () {
      if ((op === 'submit' || op === 'submitMany') && stubFails > 0) { stubFails--; stubFailed++; throw new Error('No answer from the site. Check you are signed in, then try again.'); }
      return STUB[op](payload || {});
    });
    return new Promise(function (resolve, reject) {
      var reqId = 'eg' + (++seq) + '-' + Date.now();
      pending[reqId] = { resolve: resolve, reject: reject, timer: setTimeout(function () {
        delete pending[reqId];
        reject(new Error('No answer from the site. Check you are signed in, then try again.'));
      }, op === 'submitMany' || op === 'help' ? 60000 : op === 'submit' || op === 'masterySubmit' ? 45000 : op === 'masterySave' || op === 'masteryLoad' ? 30000 : 20000) };
      try { window.parent.postMessage({ type: 'BC_EXAM_GAME_REQUEST', reqId: reqId, op: op, payload: payload || {} }, '*'); }
      catch (err) { delete pending[reqId]; reject(err); }
    });
  }

  // ---------------------------------------------------------------- stub (local testing only)
  var STUB_QS = [
    { qid: 'stub-1', marks: 2, text: 'Practice question\nGive the two\'s complement 8-bit binary integer for the denary number -6.\nShow all your working.', bin: '11111010',
      model: '6 = 00000110, flip: 11111001, add 1: 11111010' },
    { qid: 'stub-2', marks: 2, text: 'Practice question\nConvert the two\'s complement 8-bit binary integer 11110000 to denary.\nShow all your working.', den: -16,
      model: '-128 + 64 + 32 + 16 = -16' },
    { qid: 'stub-3', marks: 1, text: 'Practice question\nGive the two\'s complement 8-bit binary integer for the denary number 9.', bin: '00001001',
      model: '00001001' }
  ];
  var stubOpen = {}, stubTurn = 0, stubLast = null;
  function lastBits(t) { var m = String(t).replace(/([01]{4})\s([01]{4})/g, '$1$2').match(/[01]{8}/g); return m ? m[m.length - 1] : ''; }
  function lastInt(t) { var m = String(t).replace(/−/g, '-').match(/-?\d+/g); return m ? Number(m[m.length - 1]) : NaN; }
  // Stub resends: the same rid gets the stored result. ?examStubFail=N (or ExamGame.stubFail(N)) makes the next
  // N submit requests fail as a network error would.
  var stubHelp = {};
  var stubSent = {}, stubFails = Math.max(0, Number(params.get('examStubFail')) || 0), stubFailed = 0;
  var STUB = {
    submitMany: function (p) {
      var items = Array.isArray(p.items) ? p.items : [];
      if (!items.length) throw new Error('Write your working and answer first.');
      return items.map(function (it) {
        try { var res = STUB.submit(it || {}); res.qid = String((it || {}).qid || ''); return res; }
        catch (e) { return { qid: String((it || {}).qid || ''), error: e.message }; }
      });
    },
    sets: function () { return [{ setId: 'twos-complement', title: 'Two\'s Complement (practice)', year: 'Year 11', unit: '1 Data Representation', count: STUB_QS.length }]; },
    history: function () { return { seen: {}, score: {}, tries: {} }; },
    // "I need help" (shared/exam-help.js): a practice conversation, three questions per question.
    helpGet: function (p) { var t = stubHelp[p.qid] || []; return { ok: true, available: true, perSlide: 3, left: 3 - t.length, turns: t }; },
    help: function (p) {
      var t = stubHelp[p.qid] || (stubHelp[p.qid] = []);
      if (t.length >= 3) return { ok: false, reason: 'slide', message: 'You have used your 3 questions on this question. Ask your teacher.', left: 0 };
      if (!String(p.question || '').trim()) return { ok: false, reason: 'empty', message: 'Type your question first.', left: 3 - t.length };
      t.push({ q: String(p.question), a: 'Practice help: read the question again and find its command word. Then look at your notes for this topic.' });
      return { ok: true, reply: t[t.length - 1].a, left: 3 - t.length, turns: t.slice() };
    },
    // A worked example (Data Bridge Learn mode): another practice question with its model answer, never the asked one.
    similar: function (p) {
      var skip = Array.isArray(p.skip) ? p.skip : [];
      var list = STUB_QS.filter(function (q) { return q.qid !== p.qid; });
      var q = list.filter(function (x) { return skip.indexOf(x.qid) < 0; })[0] || list[0];
      return q ? { qid: q.qid, text: q.text, marks: q.marks, model: q.model, count: list.length,
        fallback: 'Practice worked answer:\n' + q.model + '\nAnswer: ' + (q.bin || q.den) } : null;
    },
    next: function (p) {
      var n = Math.max(1, Math.min(10, Number(p.count) || 1)), out = [];
      var pool = STUB_QS.filter(function (q) { return q.marks <= (Number(p.maxMarks) || 99); });
      if (!pool.length) pool = STUB_QS;
      for (var i = 0; i < n; i++) { var q = pool[stubTurn++ % pool.length]; out.push({ qid: q.qid, text: q.text, marks: q.marks }); }
      return out;
    },
    submit: function (p) {
      var sentKey = p.rid ? p.qid + '|' + (Number(p.attempt) === 2 ? 2 : 1) : '';
      if (sentKey && stubSent[sentKey] && stubSent[sentKey].rid === p.rid) return JSON.parse(stubSent[sentKey].res);
      var out = STUB.markOne(p);
      if (sentKey) stubSent[sentKey] = { rid: p.rid, res: JSON.stringify(out) };
      return out;
    },
    markOne: function (p) {
      var q = STUB_QS.filter(function (x) { return x.qid === p.qid; })[0];
      // With ?examFile=1 the questions come from the file; the stub cannot mark those, so it gives 0 and says so.
      if (!q) { stubLast = { qid: p.qid, answer: String(p.answer || ''), answerChars: String(p.answer || '').length, imageChars: 0 }; return { marks: 0, max: fileMarks[p.qid] || 1, attempt: Number(p.attempt) === 2 ? 2 : 1, full: false, canRetry: Number(p.attempt) !== 2, feedback: 'Practice marking only marks the three practice questions. The answer sent was: ' + String(p.answer || '') }; }
      stubLast = { qid: p.qid, answerChars: String(p.answer || '').length, imageChars: p.image ? String(p.image).length : 0 };
      var attempt = Number(p.attempt) === 2 ? 2 : 1;
      if (attempt === 2 && !stubOpen[q.qid]) throw new Error('There is no second try on this question.');
      var right = q.bin ? lastBits(p.answer) === q.bin : lastInt(p.answer) === q.den;
      var work = /\+|flip|add\s*1/i.test(String(p.answer));
      var marks = right ? (q.marks === 2 && !work ? 1 : q.marks) : (q.marks === 2 && work ? 1 : 0);
      var full = marks >= q.marks, canRetry = attempt === 1 && !full;
      if (canRetry) stubOpen[q.qid] = 1; else delete stubOpen[q.qid];
      return { marks: marks, max: q.marks, attempt: attempt, full: full, canRetry: canRetry,
        feedback: full ? 'Correct. Full marks. (practice marking)' : 'You earned ' + marks + ' of ' + q.marks + '. Show your working (flip and add 1, or the place values with -128) and give the final answer. (practice marking)' + (canRetry ? ' Try again: a second try earns half.' : '') };
    }
  };

  // ---------------------------------------------------------------- questions from the file, rounds picked here
  // shared/exam-game-questions.json (built by tools/build_exam_game_questions.mjs: qid, text and marks only) gives the
  // sets and texts at once, so a round needs no server call. The student's history comes ONCE per set from the server
  // ('history'), with a copy kept in localStorage per set as the fallback; each submit result updates it. The pick
  // follows the server's rules (examGameNext_ in ExamGame.gs): no repeats until the pool is used up, then weakest first.
  var QFILE_G = 'da34b3d0';
  var base = (function () {
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/[^\/]*$/, '') : '../shared/';
  })();
  var useFile = !stub || params.get('examFile') === '1';
  var filePromise = null, hist = {}, histPromise = {}, histAt = {};

  function loadFile() {
    if (!filePromise) {
      var url = base + 'exam-game-questions.json?v=' + encodeURIComponent(params.get('bcv') || '') + '&g=' + QFILE_G;
      filePromise = fetch(url, { cache: 'default' }).then(function (r) {
        if (!r.ok) throw new Error('questions file ' + r.status);
        return r.json();
      }).then(function (d) {
        if (!d || !Array.isArray(d.sets) || !d.sets.length) throw new Error('questions file empty');
        // A combined set (e.g. y10-unit3-1-practice) lists only qids: its questions are the other sets' own.
        var byQid = {};
        d.sets.forEach(function (s) { if (!s.qids) s.questions.forEach(function (q) { byQid[q.qid] = q; }); });
        d.sets.forEach(function (s) { if (Array.isArray(s.qids)) s.questions = s.qids.map(function (id) { return byQid[id]; }).filter(Boolean); });
        return noteBlocks(d);
      });
      filePromise.catch(function () { filePromise = null; });
    }
    return filePromise;
  }
  function fileSet(d, setId) { return d.sets.filter(function (s) { return s.setId === setId; })[0] || null; }

  function histKey(setId) { return 'bc-eg-hist:' + setId; }
  function cleanHist(h) {
    h = h && typeof h === 'object' ? h : {};
    return { seen: h.seen && typeof h.seen === 'object' ? h.seen : {}, score: h.score && typeof h.score === 'object' ? h.score : {},
      tries: h.tries && typeof h.tries === 'object' ? h.tries : {} };
  }
  function saveHist(setId) { try { localStorage.setItem(histKey(setId), JSON.stringify(hist[setId])); } catch (e) {} }
  // Starts the history read for a set (once); it also warms the shell relay and Apps Script before the first submit.
  function loadHist(setId) {
    if (!histPromise[setId]) {
      var local = null;
      try { local = JSON.parse(localStorage.getItem(histKey(setId)) || 'null'); } catch (e) {}
      if (!hist[setId]) hist[setId] = cleanHist(local);
      histPromise[setId] = request('history', { setId: setId }).then(function (h) {
        hist[setId] = cleanHist(h);
        saveHist(setId);
        return hist[setId];
      }, function () { histPromise[setId] = null; return hist[setId]; });
    }
    return histPromise[setId];
  }
  // Waits for the server history at most `ms`; after that the local copy is used.
  function histWithin(setId, ms) {
    return Promise.race([loadHist(setId), new Promise(function (res) { setTimeout(function () { res(hist[setId]); }, ms); })]);
  }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pick(set, h, count, maxMarks) {
    var pool = set.questions.filter(function (q) { return q.marks <= maxMarks; });
    if (!pool.length) pool = set.questions.slice();
    var weakFirst = function (list) {
      return shuffle(list.slice()).sort(function (a, b) {
        var sa = h.score[a.qid] == null ? -1 : h.score[a.qid], sb = h.score[b.qid] == null ? -1 : h.score[b.qid];
        return sa - sb;
      });
    };
    var unseen = pool.filter(function (q) { return !h.seen[q.qid]; });
    var everSeen = pool.every(function (q) { return h.score[q.qid] != null || h.tries[q.qid]; });
    // An ordered set (the Year 11 Paths) teaches step by step: its unseen questions always come in the set's order.
    var picked = (set.ordered ? unseen : everSeen ? weakFirst(unseen) : shuffle(unseen)).slice(0, count);
    if (picked.length < count) {
      h.seen = {};
      var ids = picked.map(function (q) { return q.qid; });
      picked = picked.concat(weakFirst(pool.filter(function (q) { return ids.indexOf(q.qid) < 0; })).slice(0, count - picked.length));
    }
    picked.forEach(function (q) { h.seen[q.qid] = 1; });
    return picked.map(function (q) {
      var o = { qid: q.qid, text: q.text, marks: q.marks };
      if (q.blocks) o.blocks = q.blocks;
      return o;
    });
  }
  // The exam-style blocks of a question in the loaded file (shared/exam-question.js draws them), or null.
  var fileBlocks = {};
  function noteBlocks(d) { d.sets.forEach(function (s) { s.questions.forEach(function (q) { fileMarks[q.qid] = Number(q.marks) || 1; if (q.blocks) fileBlocks[q.qid] = q.blocks; }); }); return d; }
  var fileMarks = {};

  var qidSet = {};
  // A mark updates the history copy here, so the next round's pick follows it.
  function noteResult(p, res) {
    var setId = qidSet[p.qid], h = setId && hist[setId];
    if (!h || !res) return;
    h.seen[p.qid] = 1;
    if (p.attempt === 1) {
      var max = Number(res.max) || 1;
      h.score[p.qid] = Math.round((Number(res.marks) || 0) / max * 100) / 100;
      h.tries[p.qid] = (Number(h.tries[p.qid]) || 0) + 1;
    }
    saveHist(setId);
  }

  if (useFile) loadFile();   // starts at once, so the set list and the first round need no wait

  // ---------------------------------------------------------------- topic picker (shared by every game)
  // Sets grouped by year (Year 6 to Year 11, then any set without a year) and, inside a year, by unit.
  function groupSets(list) {
    var years = {}, order = [];
    (list || []).forEach(function (s) {
      if (!s || !s.setId) return;
      var y = String(s.year || '') || 'Other topics', u = String(s.unit || '');
      if (!years[y]) { years[y] = { year: y, units: [], byUnit: {}, count: 0 }; order.push(y); }
      var g = years[y];
      if (!g.byUnit[u]) { g.byUnit[u] = { unit: u, sets: [] }; g.units.push(g.byUnit[u]); }
      g.byUnit[u].sets.push(s); g.count++;
    });
    var num = function (y) { var m = /^Year (\d+)$/.exec(y); return m ? Number(m[1]) : 99; };
    return order.sort(function (a, b) { return num(a) - num(b); }).map(function (y) {
      return { year: y, count: years[y].count, units: years[y].units };
    });
  }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  var PICKER_COLLAPSE_OVER = 8;     // more topics than this: only the chosen topic's year starts open
  var pickerOpen = {};              // years the student opened or closed by hand (this page load)
  function pickerStyle() {
    if (document.getElementById('egTopicStyle')) return;
    var st = document.createElement('style');
    st.id = 'egTopicStyle';
    st.textContent =
      '.eg-topics { display: grid; gap: 8px; max-width: 560px; margin: 0 auto; text-align: left; }' +
      '.eg-year { border: 1px solid var(--line-strong); border-radius: var(--radius, 10px); background: var(--surface-2); }' +
      '.eg-year > summary { display: flex; align-items: baseline; gap: 8px; padding: 8px 12px; cursor: pointer; list-style: none;' +
      ' font: 700 15px var(--font-display, inherit); color: var(--ink); }' +
      '.eg-year > summary::-webkit-details-marker { display: none; }' +
      '.eg-year > summary::before { content: ""; width: 7px; height: 7px; border-right: 2px solid var(--muted); border-bottom: 2px solid var(--muted);' +
      ' transform: rotate(-45deg); align-self: center; transition: transform .15s; }' +
      '.eg-year[open] > summary::before { transform: rotate(45deg); }' +
      '.eg-year-count { font: 400 13px var(--font-body, inherit); color: var(--muted); }' +
      '.eg-year-body { padding: 0 12px 10px; display: grid; gap: 6px; }' +
      '.eg-unit-name { margin: 2px 0 4px; font-size: 12px; color: var(--muted); }' +
      '.eg-year-body .eg-row { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-start; }';
    document.head.appendChild(st);
    // A click on a year's heading (the toggle event also fires when a group is drawn open, so it cannot tell).
    document.addEventListener('click', function (e) {
      var sum = e.target && e.target.closest && e.target.closest('.eg-year > summary');
      if (sum) pickerOpen[sum.parentNode.getAttribute('data-year')] = !sum.parentNode.open;
    }, true);
  }
  // HTML for the grouped picker. Each topic is <button class="{pillClass}" data-set="..."> (is-on when chosen), so a
  // game wires its clicks exactly as for a flat list. opts: { pillClass, rowClass }.
  function topicPicker(list, chosen, opts) {
    opts = opts || {};
    pickerStyle();
    var pill = opts.pillClass || 'bc-pill', row = (opts.rowClass ? opts.rowClass + ' ' : '') + 'eg-row';
    var groups = groupSets(list), total = (list || []).length;
    return '<div class="eg-topics">' + groups.map(function (g) {
      var has = g.units.some(function (u) { return u.sets.some(function (s) { return s.setId === chosen; }); });
      var open = has || total <= PICKER_COLLAPSE_OVER;
      if (pickerOpen[g.year] != null && !has) open = pickerOpen[g.year];
      return '<details class="eg-year" data-year="' + escHtml(g.year) + '"' + (open ? ' open' : '') + '>' +
        '<summary>' + escHtml(g.year) + ' <span class="eg-year-count">' + g.count + (g.count === 1 ? ' topic' : ' topics') + '</span></summary>' +
        '<div class="eg-year-body">' + g.units.map(function (u) {
          return '<div class="eg-unit">' + (u.unit ? '<p class="eg-unit-name">' + escHtml(u.unit) + '</p>' : '') +
            '<div class="' + row + '">' + u.sets.map(function (s) {
              return '<button class="' + pill + (s.setId === chosen ? ' is-on' : '') + '" data-set="' + escHtml(s.setId) + '">' + escHtml(s.title || s.setId) + '</button>';
            }).join('') + '</div></div>';
        }).join('') + '</div></details>';
    }).join('') + '</div>';
  }

  window.ExamGame = {
    groupSets: groupSets,
    topicPicker: topicPicker,
    sets: function () {
      if (!useFile) return request('sets');
      return loadFile().then(function (d) {
        return d.sets.map(function (s) { if (!s.qids) s.questions.forEach(function (q) { if (!qidSet[q.qid]) qidSet[q.qid] = s.setId; }); return { setId: s.setId, title: s.title, year: s.year || '', unit: s.unit || '', count: s.questions.length }; });
      }, function () { return request('sets'); });
    },
    // Fetches the student's history for the set and warms the relay; call it at game start and while a wave runs.
    // Again while a wave runs (at most once a minute) so Apps Script is warm before the round's first submit.
    warm: function (setId) {
      if (!useFile || !setId) return;
      setId = String(setId);
      if (histPromise[setId] && Date.now() - (histAt[setId] || 0) > 60000) histPromise[setId] = null;
      if (!histPromise[setId]) histAt[setId] = Date.now();
      loadHist(setId);
    },
    next: function (setId, opts) {
      opts = opts || {};
      setId = String(setId || '');
      var count = Math.max(1, Math.min(10, Math.floor(Number(opts.count) || 1)));
      var maxMarks = Number(opts.maxMarks) > 0 ? Number(opts.maxMarks) : 99;
      var server = function () { return request('next', { setId: setId, count: opts.count, maxMarks: opts.maxMarks }); };
      if (!useFile) return server();
      return loadFile().then(function (d) {
        var set = fileSet(d, setId);
        if (!set) return server();
        set.questions.forEach(function (q) { qidSet[q.qid] = setId; });
        return histWithin(setId, 1500).then(function () {
          var h = hist[setId] || (hist[setId] = cleanHist(null));
          var out = pick(set, h, count, maxMarks);
          saveHist(setId);
          return out;
        });
      }, server);
    },
    // image: the pen working as a base64 PNG without the data: prefix, or '' for none.
    // rid: an id for this send (any short string); a resend of the same answer passes the same rid.
    submit: function (qid, answer, attempt, image, rid) {
      var p = { qid: String(qid || ''), answer: String(answer == null ? '' : answer), attempt: attempt === 2 ? 2 : 1 };
      if (rid) p.rid = String(rid);
      if (typeof image === 'string' && image) { p.image = image; p.imageType = 'image/png'; }
      return request('submit', p).then(function (res) { noteResult(p, res); return res; });
    },
    // items: [{ qid, answer, attempt, image }]. One request for the whole round; each result is in the same order.
    submitMany: function (items) {
      var ps = (items || []).map(function (it) {
        it = it || {};
        var p = { qid: String(it.qid || ''), answer: String(it.answer == null ? '' : it.answer), attempt: it.attempt === 2 ? 2 : 1 };
        if (it.rid) p.rid = String(it.rid);
        if (typeof it.image === 'string' && it.image) { p.image = it.image; p.imageType = 'image/png'; }
        return p;
      });
      if (!ps.length) return Promise.resolve([]);
      var one = function (p) {
        return request('submit', p).then(function (res) { noteResult(p, res); res.qid = p.qid; return res; },
          function (e) { return { qid: p.qid, error: (e && e.message) || 'Something went wrong.' }; });
      };
      return request('submitMany', { items: ps }).then(function (list) {
        list = Array.isArray(list) ? list : [];
        return ps.map(function (p, i) {
          var res = list[i] || { qid: p.qid, error: 'No mark came back for this question.' };
          if (!res.error) noteResult(p, res);
          return res;
        });
      }, function (e) {
        // An older shell does not know the op: send the answers as single requests instead.
        if (e && e.message === 'Unknown request.') return Promise.all(ps.map(one));
        throw e;
      });
    },
    // "I need help" on one question (the shell's slide help: Haiku, three questions per question, never the answer).
    // helpGet -> { ok, available, perSlide, left, turns: [{ q, a }] }; help -> { ok, reply, left, turns } | { ok: false, message, left? }
    // learn: Data Bridge Learn mode, where the help teaches and may give the answer (ten questions per question).
    helpGet: function (qid, learn) { return request('helpGet', { qid: String(qid || ''), learn: !!learn }); },
    help: function (qid, question, answer, learn) {
      return request('help', { qid: String(qid || ''), question: String(question || '').slice(0, 300), answer: String(answer == null ? '' : answer).slice(0, 300), learn: !!learn });
    },
    // A worked example for Learn mode: a similar but different question from the set with its model answer.
    // -> { qid, text, blocks?, marks, model, fallback?, count } | null (nothing safe to show). skip: qids already shown.
    similar: function (setId, qid, skip) {
      return request('similar', { setId: String(setId || ''), qid: String(qid || ''), skip: Array.isArray(skip) ? skip.slice(0, 50).map(String) : [] });
    },
    // Stub only: what the last submit sent ({ qid, answerChars, imageChars }).
    lastStubSubmit: function () { return stubLast; },
    // Stub only: the next n submit requests fail like a network error; stubFailed() counts the failures so far.
    stubFail: function (n) { stubFails = Math.max(0, Number(n) || 0); },
    stubFailed: function () { return stubFailed; },
    // A saved round from before blocks were kept: its questions' blocks from the questions file, once it has loaded.
    blocksFor: function (qid) { return fileBlocks[qid] || null; },
    // Practice Sets (MasterySets/): any mastery op straight to the server (masterySubmit and masterySave retry like a
    // submit), and the questions file itself (combined sets already filled in).
    call: function (op, payload) {
      if (!/^mastery[A-Z]/.test(String(op))) return Promise.reject(new Error('Unknown request.'));
      return request(op, payload);
    },
    file: function () { return loadFile(); },
    newRid: function () { return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); },
    useStub: function (on) { stub = on !== false; },
    isStub: function () { return stub; },
    usesFile: function () { return useFile; }
  };
})();
