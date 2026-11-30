// Builds LessonData/y11-term1b-test.json: the Year 11 Term 1b Test lesson (2026-11-30). 20 minutes of Data Bridge on
// the combined Exam Game set y11-term1b-revision (shell ExamGameSetY11Term1bRevision.gs: the Year 11 Number Systems
// sets and NOT, AND and OR), then the 30-minute test y11-term1b-test (shell ExamPapers.gs, an exam: hidden until the
// teacher sets the class start time, opened from the Tests page). Registers it as the last lesson of the Year 11
// "Exam Practice" unit (a small text edit). Shape of tools/build_y8_term1b_test.mjs and tools/build_y8_term1b_revision.mjs.
// A teacher-only Think, Pair, Share under every heading never gives an answer.
//   node tools/build_y11_term1b_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, assert, facts, tps } from './y8_unit2_kit.mjs';

const ID = 'y11-term1b-test';
const P = 'y11t1b';
const SET = 'y11-term1b-revision';
const mins = (n) => `<strong>${n} minute${n === 1 ? '' : 's'}.</strong> `;
const why = (q, a) => tps(q, `<p>${a}</p>`);

const steps = [
  { id: 'title', label: 'Term 1b Test',
    content: '<div class="lesson-title-slide"><p class="lesson-title-kicker">Number Systems and Logic Gates</p><h2 class="lesson-h2">Term 1b Test</h2><p>Year 11</p></div>' +
      why('Which topic will you practise most today, and why?', 'Each person names their own topic and gives a reason. There is no single right answer.') +
      `<p class="lesson-lead">${mins(1)}</p>` +
      facts(['<strong>First:</strong> 20 minutes of exam questions in Data Bridge.', '<strong>Then:</strong> a 30-minute test on this website.',
        '<strong>Topics:</strong> binary, denary and hexadecimal, binary addition and overflow, logical shifts, two\'s complement, NOT, AND and OR.']) },
  { id: 'how-to-play', label: 'Data Bridge: Use Your Notes',
    content: '<h2 class="lesson-h2">Data Bridge: Use Your Notes</h2>' +
      why('Why answer from your notes, and not from memory alone?', 'Checking your notes while you answer fixes a gap before the test.') +
      `<p class="lesson-lead">${mins(1)}</p>` +
      '<ol class="lesson-facts" style="font-size:22px;line-height:1.6">' +
      '<li><strong>Open your notes</strong> with the pen icon at the top.</li>' +
      '<li><strong>Answer the exam questions</strong> on number systems and logic gates to earn coins, then build a bridge to get the truck across.</li>' +
      '<li><strong>If the bridge breaks</strong>, answer new questions to earn coins, then try the same level again.</li></ol>' },
  { id: 'game', label: 'Play: Data Bridge', type: 'embedded-app', appId: 'bridge-builder', embedContainerId: `${P}-game`,
    content: '<h2 class="lesson-h2">Play: Data Bridge</h2>' +
      why('Why write the place values on paper first, even in a game?', 'Each step on paper can be checked. A step done only in your head is easy to slip on.') +
      `<p class="lesson-lead">${mins(20)}Earn coins with exam questions on every topic, then build. Stop when your teacher starts the test.</p><div id="${P}-game"></div>`,
    embedQuery: `set=${SET}&goal=3` },
  { id: 'how-it-works', label: 'How the Test Works',
    content: '<h2 class="lesson-h2">How the Test Works</h2>' +
      why('Why show your working, even when you know the answer?', 'Some marks are for the working. A wrong answer with good working can still earn marks.') +
      `<p class="lesson-lead">${mins(3)}</p>` +
      facts(['You have <strong>30 minutes</strong>. The time left is shown at the top of the paper.', 'Your answers <strong>save as you type</strong>.',
        'Where a question says <strong>show your working</strong>, write it in the working space. The working earns marks.',
        'You hand in <strong>once</strong>. Press <strong>Submit paper</strong> when you finish. When the time is up, your answers are handed in for you.',
        'Your teacher checks the marking, then gives you all of your marks at once.']) },
  { id: 'test', label: 'The Test', type: 'app-link', appId: 'tests', buttonId: `${P}-open-test`,
    content: '<h2 class="lesson-h2">The Test</h2>' +
      why('You finish early. What should you do, and why?', 'Check every answer again, one step at a time. A slip found now still earns the mark.') +
      `<p class="lesson-lead">${mins(30)}Wait until your teacher says the test is open. Then press the button and open Year 11 Term 1b Test.</p>` +
      `<p><button type="button" class="donow-btn" id="${P}-open-test">Open the test</button></p>` }
];

// ---------------------------------------------------------------- checks
const total = steps.reduce((t, s) => { const m = /<strong>(\d+) minutes?\.<\/strong>/.exec(s.content); return t + (m ? Number(m[1]) : 0); }, 0);
assert(total === 55, 'minutes add to ' + total);
steps.forEach((s) => assert(/class="lesson-tps"/.test(s.content), s.id + ' has no Think, Pair, Share'));
const all = JSON.stringify(steps);
assert(!/[–—]|&mdash;|&ndash;|mario|\bdecimal|\bweak|\bbehind/i.test(all), 'dash, game mention or banned word');
assert(new Set(steps.map((s) => s.id)).size === steps.length, 'step ids unique');

fs.writeFileSync(path.join(ROOT, 'LessonData', ID + '.json'), JSON.stringify({ id: ID, label: 'Term 1b Test', steps, validators: {}, pseudocodeValidators: {} }, null, 1) + '\n');

// Register: the last lesson of the Year 11 "Exam Practice" unit (a small text edit; lessons.json is read at write time).
{
  const lp = path.join(ROOT, 'LessonData', 'lessons.json');
  const raw = fs.readFileSync(lp, 'utf8');
  if (!raw.includes(`"${ID}"`)) {
    const y11 = raw.indexOf('"id": "year11"');
    assert(y11 > 0, 'year11');
    const at = raw.indexOf('"title": "Exam Practice"', y11);
    const next = raw.indexOf('"id": ', y11 + 10);
    assert(at > 0 && (next < 0 || at < next), 'Year 11 Exam Practice unit');
    const m = /"lessons": \[([^\]]*?)(\r?\n[ \t]*)\]/.exec(raw.slice(at));
    assert(m, 'Exam Practice lessons list');
    const last = /\r?\n([ \t]*)"[^"]+"\s*$/.exec(m[1]);
    assert(last, 'Exam Practice last lesson');
    const nl = raw.includes('\r\n') ? '\r\n' : '\n';
    const insertAt = at + m.index + '"lessons": ['.length + m[1].length;
    fs.writeFileSync(lp, raw.slice(0, insertAt) + `,${nl}${last[1]}"${ID}"` + raw.slice(insertAt));
    JSON.parse(fs.readFileSync(lp, 'utf8'));
  }
}
console.log(`${ID}: ${steps.length} steps, ${total} minutes`);
