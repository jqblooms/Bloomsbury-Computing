// Builds the Year 9 Term 1b Test: the test itself (written into the shell repo's TestBank.gs, between the y9-term1b
// markers) and the lesson y9-term1b-test (Data Bridge on the combined set y9-term1b-revision for 20 minutes, then a
// link to the Tests page). Registers the lesson in a "Term 1b Test" unit after Pseudocode and Software Development.
//   node tools/build_y9_term1b_test.mjs          (--dry: checks only, writes nothing)
// Same format as tools/build_y8_term1b_test.mjs: choices are hinge questions (four options, each wrong one the answer a
// common mistake gives), most marks are typed answers found by tracing, and no question gives away another. Content
// as taught: 2.4 Binary Search (linear search comparisons, Middle = (Low + High) / 2 rounded down, the middle item thrown
// away too, in words, never as code), 2.5 String Manipulation (LENGTH, UCASE, LCASE, = compares capital letters, LENGTH
// in an IF), 3.1 Following and Correcting Pseudocode, 3.2 Algorithms with Loops. Aimed at the easier questions of the
// Data Bridge set the class revises with first (shell ExamGameSetY9SearchStrings.gs, ExamGameSetY9Pseudocode.gs,
// ExamGameSetY9Loops.gs): similar questions with new programs and values, never the same (checked below). Text answers
// are marked without case (Tests.gs testCanon_), so every question about capital letters is a choice.
// Every answer comes from running the program in shared/pseudocode-engine.js, or the search as 2.4 teaches it.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHELL = process.env.BC_SHELL_DIR || path.resolve(ROOT, '..', '..', 'Apps Script', 'bloomsbury-computing-main');
const { runPseudocode } = createRequire(import.meta.url)(path.join(ROOT, 'shared', 'pseudocode-engine.js'));
const DRY = process.argv.includes('--dry');
function assert(ok, msg) { if (!ok) throw new Error('Check failed: ' + msg); }

function run(lines, inputs = []) {
  const r = runPseudocode(lines.join('\n'), {}, 5000, inputs.map(String));
  if (r.error) throw new Error(r.error.message + '\n' + lines.join('\n'));
  return r.outputs.map((v) => (typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v)));
}
const out = (lines, inputs) => run(lines, inputs).join(',');
const choice = (q) => Object.assign({ type: 'choice', marks: 1 }, q);
const ifElse = (cond, a, b) => ['IF ' + cond + ' THEN', '    OUTPUT "' + a + '"', 'ELSE', '    OUTPUT "' + b + '"', 'ENDIF'];

// ---------------------------------------------------------------- searches, exactly as taught in 2.4
function binary(list, target) {
  let low = 1, high = list.length; const steps = [];
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    steps.push({ low, high, mid, value: list[mid - 1] });
    if (list[mid - 1] === target) return steps;
    if (target < list[mid - 1]) high = mid - 1; else low = mid + 1;
  }
  return steps;
}
const linear = (list, target) => { const i = list.indexOf(target); return i === -1 ? list.length : i + 1; };
const ordered = (l) => l.every((v, i) => i === 0 || v > l[i - 1]);
// The list drawn as two rows, Index above Value, lined up in the code box.
const listRows = (values) => {
  const w = Math.max(...values.map((v) => String(v).length), String(values.length).length) + 2;
  return ['Index ' + values.map((v, i) => String(i + 1).padStart(w)).join(''), 'Value ' + values.map((v) => String(v).padStart(w)).join('')];
};

// ---------------------------------------------------------------- 2.4 binary search
const LIN = [27, 6, 41, 13, 35, 19, 50, 8, 22];
assert(linear(LIN, 19) === 6, 'LIN');
const MID = [4, 13];
const midAns = Math.floor((MID[0] + MID[1]) / 2);
assert(midAns === 8, 'MID');
const B11 = [5, 9, 14, 21, 26, 33, 38, 47, 52, 64, 79];
const b11 = binary(B11, 21);
assert(ordered(B11) && b11.map((s) => s.value).join() === '33,14,21', 'B11 ' + b11.map((s) => s.value));
const B15 = [6, 12, 18, 25, 31, 37, 44, 50, 57, 63, 70, 76, 82, 89, 95];
const b15 = binary(B15, 82);
assert(ordered(B15) && b15.length === 4 && b15.map((s) => s.value).join() === '50,76,89,82' && linear(B15, 82) === 13, 'B15');
const B7 = [8, 15, 23, 31, 40, 52, 66];
const b7 = binary(B7, 40);
assert(b7[0].value === 31 && b7[1].low === 5 && b7[1].high === 7, 'B7');
const LEFT = B7.slice(b7[1].low - 1, b7[1].high).join(', ');
const LEFT_OPTS = [LEFT, B7.slice(3).join(', '), B7.slice(0, 3).join(', '), B7.slice(0, 4).join(', ')];
assert(LEFT === '40, 52, 66' && new Set(LEFT_OPTS).size === 4, 'LEFT');

// ---------------------------------------------------------------- 2.5 string manipulation
const LEN = ['DECLARE Town : STRING', 'Town ← "Pak Chong"', 'OUTPUT LENGTH(Town)'];
assert(out(LEN) === '9', 'LEN');
const LC = ['DECLARE Team : STRING', 'Team ← "Blue 5A"', 'OUTPUT LCASE(Team)'];
const LC_OPTS = ['BLUE 5A', 'Blue 5a', 'blue5a', 'blue 5a'];
assert(out(LC) === 'blue 5a' && LC_OPTS[3] === out(LC), 'LC');
const STORE = ['DECLARE Pet : STRING', 'Pet ← "Max"', 'Pet ← UCASE(Pet)', 'OUTPUT LCASE(Pet)', 'OUTPUT Pet'];
const STORE_OPTS = ['Max', 'MAX', 'max', 'max MAX'];
assert(run(STORE)[1] === 'MAX' && run(STORE)[0] === 'max', 'STORE');
const QUIZ = ['DECLARE Answer : STRING', 'INPUT Answer'].concat(ifElse('Answer = "Bangkok"', 'Right', 'Wrong'));
assert(out(QUIZ, ['BANGKOK']) === 'Wrong' && out(QUIZ, ['Bangkok']) === 'Right', 'QUIZ');
const PASS = ['DECLARE Password : STRING', 'INPUT Password'].concat(ifElse('LENGTH(Password) > 8', 'Strong', 'Weak'));
assert(out(PASS, ['sunny day']) === 'Strong' && 'sunny day'.replace(' ', '').length === 8, 'PASS');
const YES_OPTS = ['IF UCASE(Reply) = "Yes" THEN', 'IF Reply = "YES" THEN', 'IF UCASE(Reply) = "YES" THEN', 'IF LCASE(Reply) = "Yes" THEN'];
{ const accepts = (line) => ['yes', 'Yes', 'YES'].every((t) => out(['DECLARE Reply : STRING', 'INPUT Reply', line, '    OUTPUT "In"', 'ELSE', '    OUTPUT "Out"', 'ENDIF'], [t]) === 'In');
  YES_OPTS.forEach((l, i) => assert(accepts(l) === (i === 2), 'YES option ' + l)); }
const SHORT_ACCEPT = ['IF LENGTH(Username) < 5 THEN', 'IF LENGTH(Username) <= 4 THEN', 'IF 5 > LENGTH(Username) THEN', 'IF 4 >= LENGTH(Username) THEN'];
{ const tooShort = (line) => [3, 4, 5, 6].map((n) => out(['DECLARE Username : STRING', 'INPUT Username', line, '    OUTPUT "Short"', 'ELSE', '    OUTPUT "OK"', 'ENDIF'], ['b'.repeat(n)])).join();
  SHORT_ACCEPT.forEach((l) => assert(tooShort(l) === 'Short,Short,OK,OK', 'SHORT ' + l));
  assert(tooShort('IF LENGTH(Username) <= 5 THEN') !== 'Short,Short,OK,OK', 'SHORT <= 5 is wrong'); }

// ---------------------------------------------------------------- 3.1 following and correcting pseudocode
const SEQ = ['DECLARE X : INTEGER', 'DECLARE Y : INTEGER', 'X ← 5', 'Y ← X + 4', 'X ← Y * 2', 'Y ← X - Y', 'OUTPUT Y'];
assert(out(SEQ) === '9', 'SEQ');
const RESET = ['DECLARE Total : INTEGER', 'DECLARE Count : INTEGER', 'FOR Count ← 1 TO 3', '    Total ← 0', '    Total ← Total + 4', 'NEXT Count', 'OUTPUT Total'];
assert(out(RESET) === '4', 'RESET');
const PRICES = ['DECLARE Price : INTEGER', 'DECLARE Total : INTEGER', 'DECLARE Count : INTEGER', 'Total ← 0', 'FOR Count ← 1 TO 4', '    OUTPUT Price',
  '    Total ← Total + Price', 'NEXT Count', 'OUTPUT Total'];
{ const fixed = PRICES.slice(); fixed[5] = '    INPUT Price'; assert(out(fixed, [10, 20, 30, 45]) === '105', 'PRICES fix'); }
const AGES = ['DECLARE Age : INTEGER', 'DECLARE Count : INTEGER', 'DECLARE Teens : INTEGER', 'Teens ← 0', 'FOR Count ← 1 TO 4', '    INPUT Age',
  '    IF Age > 13 THEN', '        Teens ← Teens + 1', '    ENDIF', 'NEXT Count', 'OUTPUT Teens'];
const AGES_IN = [13, 15, 12, 13];
assert(out(AGES, AGES_IN) === '1', 'AGES');
const AGES_ACCEPT = ['IF Age >= 13 THEN', 'IF Age > 12 THEN', 'IF 13 <= Age THEN', 'IF 12 < Age THEN'];
AGES_ACCEPT.forEach((l) => { const f = AGES.slice(); f[6] = '    ' + l; assert(out(f, AGES_IN) === '3', 'AGES fix ' + l); });

// ---------------------------------------------------------------- 3.2 algorithms with loops
const HI = ['DECLARE Count : INTEGER', 'FOR Count ← 4 TO 11', '    OUTPUT "Hi"', 'NEXT Count'];
assert(run(HI).length === 8, 'HI');
const FLOW = ['Start', 'Count ← 2', 'Decision: Count < 7?', '    Yes: OUTPUT Count, then Count ← Count + 1,', '         then back to the decision', '    No: Stop'];
const flowOut = (() => { const o = []; for (let c = 2; c < 7; c++) o.push(String(c)); return o.join(); })();
const FOR_OPTS = ['FOR Count ← 2 TO 7', 'FOR Count ← 1 TO 6', 'FOR Count ← 2 TO 6', 'FOR Count ← 3 TO 7'];
FOR_OPTS.forEach((l, i) => assert((out(['DECLARE Count : INTEGER', l, '    OUTPUT Count', 'NEXT Count']) === flowOut) === (i === 2), 'FOR option ' + l));
const TRACE = ['DECLARE Total : INTEGER', 'DECLARE Count : INTEGER', 'Total ← 10', 'FOR Count ← 1 TO 3', '    Total ← Total - Count', 'NEXT Count', 'OUTPUT Total'];
{ const t = TRACE.slice(); t.splice(5, 0, '    OUTPUT Total'); assert(out(t) === '9,7,4,4', 'TRACE values ' + out(t)); }
const IFSUM = ['DECLARE Total : INTEGER', 'DECLARE Count : INTEGER', 'Total ← 0', 'FOR Count ← 1 TO 7', '    IF Count >= 5 THEN', '        Total ← Total + Count',
  '    ENDIF', 'NEXT Count', 'OUTPUT Total'];
assert(out(IFSUM) === '18', 'IFSUM');
const COLD = ['DECLARE Temp : INTEGER', 'DECLARE Count : INTEGER', 'DECLARE Cold : INTEGER', 'Cold ← 0', 'FOR Count ← 1 TO 6', '    INPUT Temp',
  '    IF Temp < 20 THEN', '        Cold ← Cold + 1', '    ENDIF', 'NEXT Count', 'OUTPUT Cold'];
const COLD_IN = [18, 20, 25, 19, 20, 12];
assert(out(COLD, COLD_IN) === '3', 'COLD');

// ---------------------------------------------------------------- the test
const test = {
  id: 'y9-term1b', title: 'Year 9 Term 1b Test', subtitle: 'Binary search, string manipulation, following and correcting pseudocode, algorithms with loops',
  year: 'year9', minutes: 30,
  sections: [
    { title: 'Binary Search', questions: [
      { id: 'a1', type: 'short', input: 'number', marks: 1, prompt: 'A linear search looks for the target 19 in this list. How many comparisons does it make?',
        code: listRows(LIN), accept: [String(linear(LIN, 19))], scheme: 'It checks 27, 6, 41, 13, 35, then 19: 6 comparisons. It stops when it finds 19.' },
      { id: 'a2', type: 'short', input: 'number', marks: 1, prompt: `A binary search has Low = ${MID[0]} and High = ${MID[1]}. What is the middle index?`,
        accept: [String(midAns)], scheme: '(4 + 13) / 2 = 8.5. There is no index 8.5, so round down: 8.' },
      { id: 'a3', type: 'short', input: 'number', marks: 1, prompt: 'A binary search looks for the target 21 in this ordered list. What is the value of the second item it checks?',
        code: listRows(B11), accept: [String(b11[1].value)], scheme: 'Middle (1 + 11) / 2 = 6: 33. 21 is smaller, so High = 5. Middle (1 + 5) / 2 = 3: 14.' },
      { id: 'a4', type: 'short', input: 'number', marks: 1, prompt: 'A binary search looks for the target 82 in this ordered list. How many comparisons does it make?',
        code: listRows(B15), accept: [String(b15.length)], scheme: 'It checks 50, 76, 89, then 82: 4 comparisons. (13 is a linear search.)' },
      choice({ id: 'a5', prompt: 'A binary search looks for the target 40 in this ordered list. It checks the middle item first. Which items are left to search after that comparison?',
        code: listRows(B7), options: LEFT_OPTS, answer: LEFT, scheme: 'Index 4 holds 31. 40 is bigger, so the right part is kept. 31 has been checked, so it is thrown away too.' })
    ] },
    { title: 'String Manipulation', questions: [
      { id: 'b1', type: 'short', input: 'number', marks: 1, prompt: 'What does this program output?', code: LEN, accept: [out(LEN)],
        scheme: 'Pak Chong has 9 characters: the space is a character too.' },
      choice({ id: 'b2', prompt: 'What does this program output?', code: LC, options: LC_OPTS, answer: out(LC),
        scheme: 'LCASE changes every letter to a small letter. The 5 and the space stay.' }),
      choice({ id: 'b3', prompt: 'What does line 5 output?', code: STORE, numbered: true, options: STORE_OPTS, answer: 'MAX',
        scheme: 'Line 3 stores MAX in Pet. Line 4 only outputs a small letter copy; it does not store it.' }),
      { id: 'b4', type: 'short', input: 'text', marks: 1, prompt: 'The user types BANGKOK. What does this program output?', code: QUIZ, numbered: true, accept: ['Wrong'],
        scheme: '= compares every character. BANGKOK is not the same as Bangkok, so the ELSE branch runs.' },
      { id: 'b5', type: 'short', input: 'text', marks: 1, prompt: 'The user types sunny day. What does this program output?', code: PASS, numbered: true, accept: ['Strong'],
        scheme: 'sunny day has 9 characters, the space too. 9 > 8 is TRUE.' },
      choice({ id: 'b6', prompt: 'A program must accept yes, Yes and YES. Which IF line accepts all three?', options: YES_OPTS, answer: YES_OPTS[2],
        scheme: 'UCASE changes every input to YES, so it must be compared with "YES" in capital letters.' }),
      { id: 'b7', type: 'short', input: 'code', marks: 1,
        prompt: 'A username must have at least 5 characters. It is stored in the variable Username. Write an IF line that is TRUE when the username is too short.',
        accept: SHORT_ACCEPT.concat(SHORT_ACCEPT.map((l) => l.replace(/ THEN$/, ''))), placeholder: 'IF ...',
        scheme: 'IF LENGTH(Username) < 5 THEN (or <= 4). At least 5 means 5 is allowed.' }
    ] },
    { title: 'Following and Correcting Pseudocode', questions: [
      { id: 'c1', type: 'short', input: 'number', marks: 1, prompt: 'What does this program output?', code: SEQ, numbered: true, accept: [out(SEQ)],
        scheme: 'X = 5, Y = 9, X = 18, then Y = 18 - 9 = 9.' },
      { id: 'c2', type: 'short', input: 'number', marks: 1, prompt: 'This program should output 4 + 4 + 4. What does it output, exactly as it is written?', code: RESET, numbered: true,
        accept: [out(RESET)], scheme: 'Line 4 is inside the loop, so Total goes back to 0 on every pass. It outputs 4.' },
      { id: 'c3', type: 'short', input: 'number', marks: 1, prompt: 'This program should let the user enter 4 prices and output their total. It has one error. Which line has the error?',
        code: PRICES, numbered: true, accept: ['6'], scheme: 'Line 6 outputs Price, but the price must be input.' },
      { id: 'c4', type: 'short', input: 'code', marks: 1, prompt: 'Look at the same program. Write the correct line.', code: PRICES, numbered: true,
        accept: ['INPUT Price'], placeholder: 'Write the line', scheme: 'INPUT Price' },
      { id: 'c5', type: 'short', input: 'number', marks: 1,
        prompt: 'This program should count the ages that are 13 or more. The user types 13, 15, 12 and 13. What does it output, exactly as it is written?',
        code: AGES, numbered: true, accept: [out(AGES, AGES_IN)], scheme: 'Only 15 is more than 13. 13 > 13 is FALSE, so the two 13s are not counted.' },
      { id: 'c6', type: 'short', input: 'code', marks: 1, prompt: 'Look at the same program. Write a correct line 7, so it counts the ages that are 13 or more.', code: AGES, numbered: true,
        accept: AGES_ACCEPT.concat(AGES_ACCEPT.map((l) => l.replace(/ THEN$/, ''))), placeholder: 'IF ...', scheme: 'IF Age >= 13 THEN (or IF Age > 12 THEN)' }
    ] },
    { title: 'Algorithms with Loops', questions: [
      { id: 'd1', type: 'short', input: 'number', marks: 1, prompt: 'How many times does this program output Hi?', code: HI, accept: [String(run(HI).length)],
        scheme: 'Count takes 4, 5, 6, 7, 8, 9, 10 and 11: 8 values, both ends count.' },
      choice({ id: 'd2', prompt: 'A flowchart has these boxes. Which FOR line makes a loop with the same passes?', code: FLOW, options: FOR_OPTS, answer: FOR_OPTS[2],
        scheme: 'Count starts at 2. 7 < 7 is FALSE, so the last value with a Yes is 6.' }),
      { id: 'd3', type: 'table', marks: 4, prompt: 'Complete the trace table. Write Total after each pass. Write the output in the last row.', code: TRACE, numbered: true,
        columns: ['Count', 'Total', 'OUTPUT'], rows: 5, given: { '0,1': '10', '1,0': '1', '2,0': '2', '3,0': '3' },
        key: [['', '10', ''], ['1', '9', ''], ['2', '7', ''], ['3', '4', ''], ['', '', '4']],
        points: [
          { text: 'Count 1: Total 9', cells: [[1, 1]] },
          { text: 'Count 2: Total 7', cells: [[2, 1]] },
          { text: 'Count 3: Total 4', cells: [[3, 1]] },
          { text: 'OUTPUT 4, once, at the end', cells: [[4, 2]] }
        ] },
      { id: 'd4', type: 'short', input: 'number', marks: 1, prompt: 'What does this program output?', code: IFSUM, numbered: true, accept: [out(IFSUM)],
        scheme: 'Count >= 5 is TRUE for 5, 6 and 7. 5 + 6 + 7 = 18.' },
      { id: 'd5', type: 'short', input: 'number', marks: 1, prompt: 'The user types 18, 20, 25, 19, 20 and 12. What does this program output?', code: COLD, numbered: true,
        accept: [out(COLD, COLD_IN)], scheme: '18, 19 and 12 are less than 20. 20 < 20 is FALSE.' }
    ] }
  ]
};
const qs = test.sections.flatMap((s) => s.questions);

const TOPIC = {
  a1: 'Linear search', a2: 'Binary search', a3: 'Binary search', a4: 'Binary search', a5: 'Binary search',
  b1: 'LENGTH', b2: 'UCASE and LCASE', b3: 'UCASE and LCASE', b4: 'Comparing strings', b5: 'LENGTH', b6: 'Comparing strings', b7: 'Writing string code',
  c1: 'Following code', c2: 'Following code', c3: 'Finding errors', c4: 'Finding errors', c5: 'Comparing with > and >=', c6: 'Comparing with > and >=',
  d1: 'FOR loops', d2: 'FOR loops', d3: 'Trace tables', d4: 'Loops with IF', d5: 'Loops with IF'
};
qs.forEach((q) => { assert(TOPIC[q.id], 'topic for ' + q.id); q.topic = TOPIC[q.id]; });
test.topicDrills = {
  'Linear search': 'y9-2-4-binary-search', 'Binary search': 'y9-2-4-binary-search', 'LENGTH': 'y9-2-5-strings', 'UCASE and LCASE': 'y9-2-5-strings',
  'Comparing strings': 'y9-2-5-strings', 'Writing string code': 'y9-2-5-code', 'Following code': 'y9-3-1-pseudocode', 'Finding errors': 'y9-3-1-pseudocode',
  'Comparing with > and >=': 'y9-3-1-pseudocode', 'FOR loops': 'y9-3-2-loops', 'Trace tables': 'y9-3-2-loops', 'Loops with IF': 'y9-3-2-loops',
  '*': 'y9-3-2-db-drill'
};
Object.values(test.topicDrills).forEach((d) => assert(fs.existsSync(path.join(ROOT, 'Drills', 'data', d + '.js')), 'drill file ' + d));
assert(new Set(qs.map((q) => q.id)).size === qs.length, 'unique ids');
qs.filter((q) => q.type === 'choice').forEach((q) => assert(q.options.length === 4 && new Set(q.options).size === 4 && q.options.includes(q.answer), 'hinge has 4 options ' + q.id));
assert(new Set(qs.filter((q) => q.type === 'choice').map((q) => q.options.indexOf(q.answer))).size > 2, 'choice answers in different places');
const total = qs.reduce((t, q) => t + q.marks, 0);
const testText = JSON.stringify(test);
assert(!/[–—]/.test(testText), 'dash in test');
assert(!/\b(WHILE|ENDWHILE|REPEAT|UNTIL|STEP|MOD|DIV|SUBSTRING|AND|OR|NOT|CONSTANT)\b/.test(testText), 'a construct not taught in Year 9');
qs.forEach((q) => (q.code || []).forEach((l) => { const m = /^\s*(?:INPUT\s+)?([A-Za-z]+)\s*(←|$)/.exec(l);
  if (/^\s*(\w+ ←|INPUT )/.test(l) && !/^(Count|Start)/.test(l)) assert(m && q.code.some((x) => x.startsWith('DECLARE ' + m[1] + ' :')), q.id + ' no DECLARE for ' + l); }));

// Never the Data Bridge set's own programs or values: no test program may match a set program, and no list may match.
{
  const ctx = vm.createContext({});
  for (const f of ['ExamGameSetY9SearchStrings.gs', 'ExamGameSetY9Pseudocode.gs', 'ExamGameSetY9Loops.gs']) vm.runInContext(fs.readFileSync(path.join(SHELL, f), 'utf8'), ctx);
  const sets = vm.runInContext('[EXAM_GAME_SET_Y9_SEARCH_STRINGS, EXAM_GAME_SET_Y9_PSEUDOCODE, EXAM_GAME_SET_Y9_LOOPS]', ctx);
  const norm = (lines) => lines.map((l) => l.trim()).join('\n');
  const setCode = new Set(), setText = [];
  sets.forEach((s) => s.questions.forEach((q) => q.blocks.forEach((b) => { if (b.type === 'code') setCode.add(norm(b.lines)); if (b.type === 'para') setText.push(b.text); })));
  qs.forEach((q) => { if (q.code) assert(!setCode.has(norm(q.code)), q.id + ' reuses a Data Bridge program'); });
  [LIN, B11, B15, B7].forEach((l) => assert(!setText.some((t) => t.includes(l.join(', '))), 'list reused ' + l));
  assert(!setText.some((t) => t.includes('Low = 4 and High = 13')), 'middle reused');
  ['Pak Chong', 'Blue 5A', 'Bangkok', 'sunny day', 'Username'].forEach((w) => assert(!sets.some((s) => JSON.stringify(s.questions).includes(w)), 'value reused ' + w));
}

// ---------------------------------------------------------------- write it into TestBank.gs (read right before writing)
const bankPath = path.join(SHELL, 'TestBank.gs');
let bank = fs.readFileSync(bankPath, 'utf8');
const crlf = bank.includes('\r\n'); bank = bank.replace(/\r\n/g, '\n');
const BEGIN = '  // BEGIN y9-term1b (generated by the pages repo tools/build_y9_term1b_test.mjs; edit that, not this)';
const END = '  // END y9-term1b';
const block = BEGIN + '\n  ' + JSON.stringify(test) + ',\n' + END;
if (bank.includes(BEGIN)) bank = bank.replace(new RegExp(BEGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]*?' + END), () => block);
else { assert(bank.includes('  // END y7-term1b\n'), 'END y7-term1b marker'); bank = bank.replace('  // END y7-term1b\n', () => '  // END y7-term1b\n' + block + '\n'); }
assert(bank.includes(BEGIN), 'placed in TestBank.gs');
if (!DRY) fs.writeFileSync(bankPath, crlf ? bank.replace(/\n/g, '\r\n') : bank);

// ---------------------------------------------------------------- the lesson
function tps(question, answer) {
  return `<details class="lesson-tps"><summary><span class="lesson-tps-steps">Think <b>&rarr;</b> Pair <b>&rarr;</b> Share</span>` +
    `<span class="lesson-tps-q">${question}</span><span class="lesson-tps-reveal">Show the answer</span></summary><div class="lesson-tps-a"><p>${answer}</p></div></details>`;
}
const facts = (items) => '<ul class="lesson-facts">' + items.map((i) => `<li>${i}</li>`).join('') + '</ul>';
const mins = (n) => `<strong>${n} minute${n > 1 ? 's' : ''}.</strong> `;
const LID = 'y9-term1b-test';
const P = 'y9t1b';
const steps = [
  { id: 'title', label: 'Term 1b Test',
    content: '<div class="lesson-title-slide"><p class="lesson-title-kicker">Pseudocode and Software Development</p><h2 class="lesson-h2">Term 1b Test</h2><p>Year 9</p></div>' +
      tps('Which of the four topics do you find hardest?', 'Each person names their own. Practise that topic most in the next 20 minutes.') +
      `<p class="lesson-lead">${mins(1)}</p>` +
      facts(['<strong>First:</strong> 20 minutes of revision with Data Bridge.', '<strong>Then:</strong> a 30-minute test on this website.',
        '<strong>Topics:</strong> binary search, string manipulation, following and correcting pseudocode, algorithms with loops.']) },
  { id: 'how-to-play', label: 'Data Bridge: Use Your Notes',
    content: '<h2 class="lesson-h2">Data Bridge: Use Your Notes</h2>' +
      tps('Why answer from your notes, and not from memory alone?', 'Checking your notes while you answer fixes a gap before the test.') +
      `<p class="lesson-lead">${mins(1)}</p>` +
      '<ol class="lesson-facts" style="font-size:22px;line-height:1.6">' +
      '<li><strong>Open your notes</strong> with the pen icon at the top.</li>' +
      '<li><strong>Answer the exam questions</strong> on searching, strings, following code and loops to earn coins, then build a bridge to get the truck across.</li>' +
      '<li><strong>If the bridge breaks</strong>, answer new questions to earn coins, then try the same level again.</li></ol>' },
  { id: 'game', label: 'Play: Data Bridge', type: 'embedded-app', appId: 'bridge-builder', embedContainerId: `${P}-game`,
    content: '<h2 class="lesson-h2">Play: Data Bridge</h2>' +
      tps('Why trace each program on paper, even in a game?', 'Each step on paper can be checked. A step done only in your head is easy to slip on.') +
      `<p class="lesson-lead">${mins(20)}Earn coins with exam questions on every topic, then build. Stop when your teacher says the test is open.</p><div id="${P}-game"></div>`,
    embedQuery: 'set=y9-term1b-revision&goal=3' },
  { id: 'how-it-works', label: 'How the Test Works',
    content: '<h2 class="lesson-h2">How the Test Works</h2>' +
      tps('A question asks how many comparisons a search makes. How can you check your answer?', 'Write down each item the search checks, in order, then count them.') +
      `<p class="lesson-lead">${mins(3)}</p>` +
      facts(['You have <strong>30 minutes</strong> from when you press <strong>Start</strong>.', 'Your answers <strong>save as you type</strong>.',
        'During the test you <strong>cannot open the rest of the website</strong>.', 'The notepad works, but it starts <strong>empty</strong>. Use it to trace the programs.',
        'Press <strong>Hand in</strong> when you finish. When time runs out, it hands in for you.']) },
  { id: 'test', label: 'The Test', type: 'app-link', appId: 'tests', buttonId: `${P}-open-test`,
    content: '<h2 class="lesson-h2">The Test</h2>' + tps('You finish early. What should you do?', 'Trace every program again. Check each answer one line at a time.') +
      `<p class="lesson-lead">${mins(30)}Wait until your teacher says the test is open. Then press the button, and press Start.</p>` +
      `<p><button type="button" class="donow-btn" id="${P}-open-test">Open the test</button></p>` }
];
const lessonMinutes = steps.reduce((t, s) => { const m = /<strong>(\d+) minutes?\.<\/strong>/.exec(s.content); return t + (m ? Number(m[1]) : 0); }, 0);
assert(lessonMinutes === 55, 'lesson minutes ' + lessonMinutes);
steps.forEach((s) => assert(s.content.includes('lesson-tps'), 'Think, Pair, Share on ' + s.id));
assert(!/[–—]|&mdash;|&ndash;|mario/i.test(JSON.stringify(steps)), 'dash or game mention in lesson');
if (!DRY) fs.writeFileSync(path.join(ROOT, 'LessonData', LID + '.json'), JSON.stringify({ id: LID, label: 'Term 1b Test', steps, validators: {}, pseudocodeValidators: {} }, null, 1) + '\n');

// Register: a "Term 1b Test" unit straight after Pseudocode and Software Development (a small text edit, read at write time).
{
  const lp = path.join(ROOT, 'LessonData', 'lessons.json');
  const raw = fs.readFileSync(lp, 'utf8');
  if (!raw.includes(`"${LID}"`)) {
    const at = raw.indexOf('"title": "Pseudocode and Software Development"');
    assert(at > 0 && raw.indexOf('"title": "Pseudocode and Software Development"', at + 1) < 0, 'one Pseudocode and Software Development unit');
    const m = /\n([ \t]*)\},/.exec(raw.slice(at));
    const ind = m[1];
    const nl = raw.includes('\r\n') ? '\r\n' : '\n';
    const insertAt = at + m.index + m[0].length;
    const unit = `${nl}${ind}{${nl}${ind}  "code": "",${nl}${ind}  "title": "Term 1b Test",${nl}${ind}  "lessons": [${nl}${ind}    "${LID}"${nl}${ind}  ]${nl}${ind}},`;
    if (!DRY) {
      fs.writeFileSync(lp, raw.slice(0, insertAt) + unit + raw.slice(insertAt));
      const y9 = JSON.parse(fs.readFileSync(lp, 'utf8')).years.find((y) => y.id === 'year9');
      const i = y9.units.findIndex((u) => u.title === 'Pseudocode and Software Development');
      assert(y9.units[i + 1].title === 'Term 1b Test' && y9.units[i + 1].lessons.join() === LID, 'registered after Pseudocode and Software Development');
    }
  }
}
const choices = qs.filter((q) => q.type === 'choice').length;
console.log(`y9-term1b: ${qs.length} questions (${choices} choices), ${total} marks; lesson ${LID}, ${steps.length} steps, ${lessonMinutes} minutes${DRY ? ' (dry run)' : ''}`);
