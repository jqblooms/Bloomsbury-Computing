// Builds the Year 6 Term 1b Test: the test itself (written into the shell repo's TestBank.gs, between the y6-term1b
// markers) and the lesson y6-term1b-test (25 minutes of Data Bridge 3D on the shell set y6-term1b-test-revision, then
// a link to the Tests page), listed after y6-3-r in the 6.3 Computer Networks unit.
//   node tools/build_y6_term1b_test.mjs [--dry]
// Content is Unit 3 Computer Networks only, in the lessons' own words: 6.3.1 networks, communicate and share, one
// network socket and the switch, counting cables; 6.3.2 routers, routes, packets, their numbers and another route;
// 6.3.3 addresses, IP address, ipconfig, web servers, the World Wide Web and traces; 6.3.4 search engines, ranking
// (more search terms first, then a term in the title) and clear search terms. Same format as the Y7 Term 1b Test:
// every choice is a hinge question (four options, each wrong one a misconception the lessons name), most marks are
// typed answers worked out from a scenario, and no question gives away another. The revision set
// (ExamGameSetY6Term1bTestRevision.gs) has one question per skill from y6-networks and y6-search; this script checks
// that no test question repeats any question of those two sets.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHELL = process.env.BC_SHELL_DIR || path.resolve(ROOT, '..', '..', 'Apps Script', 'bloomsbury-computing-main');
const DRY = process.argv.includes('--dry');
function assert(ok, msg) { if (!ok) throw new Error('Check failed: ' + msg); }

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
// A count typed as a number or a word, with or without its unit ("9", "nine", "9 cables", "nine cables").
const count = (n, units) => [String(n), WORDS[n]].concat(...units.map((u) => [n + ' ' + u, WORDS[n] + ' ' + u]));
const choice = (q) => Object.assign({ type: 'choice', marks: 1 }, q);

// ---------------------------------------------------------------- the search question (ranked as Search Engine Lab does)
const RANK_PAGES = [
  ['A', 'Greenhill Zoo: Opening Times', 'The zoo opens at 9 am. You can see the panda at 10 am.'],
  ['B', 'Panda Facts for Kids', 'A panda eats bamboo for 12 hours a day. Its food is mostly bamboo.'],
  ['C', 'Food for Your Pet Rabbit', 'A rabbit eats hay, grass and green vegetables.']
];
const RANK_TERMS = ['panda', 'food'];
const ranked = RANK_PAGES.map(([id, title, text]) => {
  const w = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/);
  const inTitle = RANK_TERMS.filter((t) => w(title).includes(t)).length;
  const inText = RANK_TERMS.filter((t) => !w(title).includes(t) && w(text).includes(t)).length;
  return { id, matched: inTitle + inText, inTitle };
}).sort((a, b) => b.matched - a.matched || b.inTitle - a.inTitle);
assert(ranked.map((r) => r.id).join('') === 'BCA' && ranked[1].matched === ranked[2].matched, 'ranking ' + ranked.map((r) => r.id).join(''));

// ---------------------------------------------------------------- addresses
const C2_TAKEN = [2, 5, 8];
const c2Accept = [];
for (let n = 0; n <= 255; n++) if (!C2_TAKEN.includes(n)) c2Accept.push('192.168.1.' + n);
const TRACE = ['Trace route to www.kites.example', '1.  Home router   192.168.1.1', '2.  Router A      81.2.3.1', '3.  Router D      81.2.3.4',
  '4.  Router B      81.2.3.2', '5.  Router G      81.2.3.7', '6.  Web server    198.51.100.12'];

// ---------------------------------------------------------------- the test
const test = {
  id: 'y6-term1b', title: 'Year 6 Term 1b Test', subtitle: 'Computer networks: networks and switches, routers and packets, addresses and the web, searching the web', year: 'year6', minutes: 30,
  sections: [
    { title: 'Networks and Switches', questions: [
      choice({ id: 'a1', prompt: 'Kim\'s computer is in the library. Leo\'s computer is in the art room. A long cable joins the two computers. Are they a network?',
        options: ['Yes. A cable joins them, so data can travel.', 'No. They must be in the same room.', 'No. A network must use Wi-Fi.', 'No. A network needs a printer.'],
        answer: 'Yes. A cable joins them, so data can travel.',
        scheme: 'A network is two or more computers that are joined together, by cables or Wi-Fi. Being close does not matter; being joined does.' }),
      { id: 'a2', type: 'short', input: 'text', marks: 1,
        prompt: 'A class has 25 laptops on a network. Pupils send messages and make video calls. They also use one printer and send files to each other. Networks let people communicate and ______. Write the missing word.',
        accept: ['share', 'sharing', 'shares', 'to share', 'share things', 'share files', 'they share'], placeholder: 'One word',
        scheme: 'share: files, photos and devices such as a printer. (Communicate is messages and video calls.)' },
      choice({ id: 'a3', prompt: 'Mai, Leo and Kim make one network. They plug their three laptops into a switch. Why do they need the switch?',
        options: ['Each laptop has one network socket. A switch has many.', 'A switch makes the data travel faster.', 'A switch joins the home network to the school network.', 'A switch keeps the pages of a website.'],
        answer: 'Each laptop has one network socket. A switch has many.',
        scheme: 'A laptop has one network socket, so a third laptop cannot plug into a pair. A switch has many sockets, so every device plugs into it. (Joining networks is a router; keeping a website is a web server.)' }),
      { id: 'a4', type: 'short', input: 'number', marks: 1, allowWords: true,
        prompt: 'Every device is plugged into one switch. Each laptop and printer has one network socket. 7 laptops and 2 printers are joined by the switch. How many cables are there?',
        accept: count(9, ['cables', 'cable']), scheme: 'One cable for each device: 7 + 2 = 9. (The switch has no cable of its own to count.)' }
    ] },
    { title: 'Routers, the Internet and Packets', questions: [
      choice({ id: 'b1', prompt: 'Ploy\'s home has a network. Her school has a network. Ploy\'s message to her teacher passes through a router. What does a router do?',
        options: ['It joins two or more networks together.', 'It joins the devices inside one network.', 'It keeps the pages of a website.', 'It finds web pages for you.'],
        answer: 'It joins two or more networks together.',
        scheme: 'A router joins two or more networks together. A switch joins the devices inside one network; a web server keeps a website; a search engine finds web pages.' }),
      { id: 'b2', type: 'short', input: 'number', marks: 1, allowWords: true,
        prompt: 'Ana\'s message goes: Ana, Home router, Router A, Router D, Router F, Router B, School router, Ben. How many routers does it pass through?',
        accept: count(6, ['routers', 'router']), scheme: 'Home router, A, D, F, B and School router: 6. Ana and Ben are laptops, not routers.' },
      { id: 'b3', type: 'short', input: 'text', marks: 1,
        prompt: 'A message is split into packets. They arrive at Ben\'s laptop in this order. What is the message? Type it.',
        grid: { header: ['Packet number', 'Word'], rows: [['3', 'mango'], ['1', 'Mai'], ['4', 'rice'], ['2', 'likes']] },
        accept: ['Mai likes mango rice'], placeholder: 'The message',
        scheme: 'Sort the packets by their numbers: 1 Mai, 2 likes, 3 mango, 4 rice. (The order they arrive in is mixed up.)' },
      { id: 'b4', type: 'short', input: 'list', marks: 1,
        prompt: 'A photo is split into packets numbered 1 to 9. These packets arrive: 1, 2, 4, 5, 6, 8 and 9. Which two packets are missing?',
        accept: ['3, 7', '7, 3'], placeholder: 'Two numbers', scheme: '3 and 7: the gaps in the numbers.' },
      choice({ id: 'b5', prompt: 'Ana sends Ben a photo in packets. On the way, one router stops working. There is another route to Ben. What happens to the packets?',
        options: ['Routers send them to Ben another way.', 'They are all lost. The photo never arrives.', 'They wait until the router is mended.', 'Ana must send the whole photo again.'],
        answer: 'Routers send them to Ben another way.',
        scheme: 'If a link breaks, routers send the packets another way, if there is one. Only a lost packet is ever sent again.' })
    ] },
    { title: 'Addresses and the Web', questions: [
      { id: 'c1', type: 'short', input: 'text', marks: 1,
        prompt: 'Ben sends a message to 10.0.0.6. Which device gets it?',
        grid: { header: ['Device', 'Address'], rows: [['Ana', '10.0.0.4'], ['Ben', '10.0.0.9'], ['Chi', '10.0.0.6'], ['Printer', '10.0.0.3']] },
        accept: ['Chi', 'Chi\'s laptop', 'Chis laptop', 'Chi laptop', 'Chi\'s computer', 'Chi computer'], placeholder: 'The device',
        scheme: 'Chi: data carries the address of the device it is going to, and 10.0.0.6 is Chi\'s. (Ben is the one sending it.)' },
      { id: 'c2', type: 'short', input: 'code', marks: 1,
        prompt: 'Ben and Chi both have the address 192.168.1.5. Ana has 192.168.1.2. The printer has 192.168.1.8. Type a new address for Chi. Keep 192.168.1. at the start.',
        accept: c2Accept, placeholder: '192.168.1.',
        scheme: 'Any 192.168.1. address that no device has: not .2, .5 or .8, and the last number from 0 to 255 (for example 192.168.1.6).' },
      { id: 'c3', type: 'short', input: 'text', marks: 1,
        prompt: 'Ben types a command in the terminal and presses Enter. His computer shows: IPv4 Address 192.168.1.40. Which command did he type?',
        accept: ['ipconfig', 'ip config', 'ipconfig.exe'], placeholder: 'The command', scheme: 'ipconfig shows the computer\'s own IP address on the IPv4 Address line.' },
      choice({ id: 'c4', prompt: 'Kim opens the website www.birds.example. The pages are not saved on her laptop. Where do they come from?',
        options: ['A web server on the internet', 'Kim\'s own laptop', 'The router in Kim\'s home', 'The search engine\'s list'], answer: 'A web server on the internet',
        scheme: 'A website is kept on a web server, a computer on the internet. It sends the pages back in packets, router to router.' }),
      choice({ id: 'c5', prompt: 'Kim says: "The internet and the World Wide Web are the same thing." Which answer is right?',
        options: ['No. The web is the web pages on web servers. The internet carries them.', 'Yes. They are two names for the same thing.',
          'No. The internet is the web pages. The web is the networks and routers.', 'No. The web is one very big computer in another country.'],
        answer: 'No. The web is the web pages on web servers. The internet carries them.',
        scheme: 'The World Wide Web is all the web pages kept on web servers. The internet is the networks joined by routers that carry them.' }),
      { id: 'c6', type: 'short', input: 'code', marks: 1, prompt: 'Read the trace. Type the address of the web server that keeps www.kites.example.', code: TRACE,
        accept: ['198.51.100.12'], placeholder: 'The address', scheme: 'The last hop is the web server: 198.51.100.12. (81.2.3.7 is Router G, the last router.)' }
    ] },
    { title: 'Searching the Web', questions: [
      choice({ id: 'd1', prompt: 'Ana searches for tiger. The results come in less than a second. How can the search engine be so fast?',
        options: ['It looks in its list of web pages and their words.', 'It reads every web page in the world, right then.', 'It only looks at websites about animals.', 'It looks on Ana\'s own laptop.'],
        answer: 'It looks in its list of web pages and their words.',
        scheme: 'It visits web pages all the time and keeps a list of the pages and the words on them. When you search, it looks in its list.' }),
      { id: 'd2', type: 'short', input: 'number', marks: 1, allowWords: true,
        prompt: 'Lin\'s search terms are ' + RANK_TERMS.join(' and ') + '. Only these three pages have her search terms. They are not in rank order. What rank is page A?',
        grid: { header: ['Page', 'Title', 'Text'], rows: RANK_PAGES },
        accept: ['3', '3rd', 'third', 'three', 'rank 3', 'ranked 3rd', 'ranked third'], placeholder: '1, 2 or 3',
        scheme: 'B has both search terms, so it is 1st. A and C have one each; C has its search term in the title, so C is 2nd and A is 3rd.' },
      { id: 'd3', type: 'short', input: 'text', marks: 1,
        prompt: 'Jay types the search in the box below. One word is spelt wrong, so the search engine cannot find it in its list. Write that word, spelt right.',
        code: ['elefant facts'], accept: ['elephant', 'elephants', 'elephant facts'], placeholder: 'The word', scheme: 'elephant. No page has the word elefant.' },
      choice({ id: 'd4', prompt: 'Lin types the search in the box below. Which words does the search engine leave out?', code: ['how is a kite made'],
        options: ['how, is, a', 'kite, made', 'kite', 'how, made'], answer: 'how, is, a',
        scheme: 'Small words like how, is and a are on almost every page, so they do not help. kite and made are the key words.' }),
      choice({ id: 'd5', prompt: 'Nok wants facts about the fruit called an apple. Which search terms are best?',
        options: ['apple fruit facts', 'apple', 'the apple please', 'aple fruit facts'], answer: 'apple fruit facts',
        scheme: 'apple has two meanings (a fruit and a phone company), so it needs one more word. Leave out small words, and spell the words right.' }),
      { id: 'd6', type: 'long', marks: 2,
        prompt: 'Ton wants the page in the table. Write 2 to 4 clear search terms that will find it. Then say why you did not type a small word like the or is.',
        grid: { header: ['Title', 'Text'], rows: [['Greenhill Swimming Pool: Opening Times', 'The pool is open from 7 am to 7 pm every day.']] },
        scheme: 'One mark each:\n- 2 to 4 key words from the page, spelt right, with no small words, that pick out this page (for example: swimming pool opening times, pool open times)\n- small words are on almost every page, so they do not help find the page you want' }
    ] }
  ]
};
const qs = test.sections.flatMap((s) => s.questions);
const TOPIC = { a1: 'Networks and switches', a2: 'Networks and switches', a3: 'Networks and switches', a4: 'Networks and switches',
  b1: 'Routers and the internet', b2: 'Routers and the internet', b3: 'Packets', b4: 'Packets', b5: 'Packets',
  c1: 'Addresses', c2: 'Addresses', c3: 'Addresses', c4: 'Web servers and traces', c5: 'Web servers and traces', c6: 'Web servers and traces',
  d1: 'Search engines and ranking', d2: 'Search engines and ranking', d3: 'Clear search terms', d4: 'Clear search terms', d5: 'Clear search terms', d6: 'Clear search terms' };
qs.forEach((q) => { assert(TOPIC[q.id], 'topic for ' + q.id); q.topic = TOPIC[q.id]; });
test.topicDrills = {
  'Networks and switches': 'y6-3-1-iconnect', 'Routers and the internet': 'y6-3-2-iroute', 'Packets': 'y6-3-2-iroute', 'Addresses': 'y6-3-3-itrace',
  'Web servers and traces': 'y6-3-3-itrace', 'Search engines and ranking': 'y6-3-4-isearch', 'Clear search terms': 'y6-3-4-isearch', '*': 'y6-3-3-itrace'
};
Object.values(test.topicDrills).forEach((d) => assert(fs.existsSync(path.join(ROOT, 'Drills', 'data', d + '.js')), 'drill ' + d));
assert(new Set(qs.map((q) => q.id)).size === qs.length, 'unique ids');
qs.filter((q) => q.type === 'choice').forEach((q) => assert(q.options.length === 4 && new Set(q.options).size === 4 && q.options.includes(q.answer), 'hinge has 4 options ' + q.id));
const total = qs.reduce((t, q) => t + q.marks, 0);
const typedMarks = qs.filter((q) => q.type !== 'choice').reduce((t, q) => t + q.marks, 0);
assert(typedMarks > total / 2, 'most marks typed: ' + typedMarks + ' of ' + total);
assert(total >= 20 && total <= 24 && qs.length >= 19 && qs.length <= 23, 'size ' + qs.length + ' questions, ' + total + ' marks');
const testText = JSON.stringify(test);
assert(!/[–—]|&mdash;|&ndash;/.test(testText), 'dash in test');
qs.forEach((q) => assert(!/\n/.test(q.prompt), q.id + ' prompt has a line break (the Tests page shows one paragraph)'));
assert(!/\bURL\b|\bLAN\b|\bWAN\b|\bDNS\b|\bhub\b|\bmodem\b|\bmario\b/i.test(testText), 'a term the unit does not teach');
// No question gives away another question's typed answer.
[['a2', /\bshar/i, []], ['c1', /\bChi\b/, ['a3', 'c2']], ['c3', /ipconfig/i, []], ['c6', /198\.51\.100\.12/, []], ['b3', /Mai likes mango rice/i, []]].forEach(([id, re, allowed]) =>
  qs.filter((q) => q.id !== id && !allowed.includes(q.id)).forEach((q) => assert(!re.test(JSON.stringify(q)), id + ' answer shown in ' + q.id)));

// No test question repeats a question of y6-networks or y6-search (the revision set draws from them).
{
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(SHELL, 'ExamGame.gs'), 'utf8'), ctx);
  ['ExamGameSetY6Networks.gs', 'ExamGameSetY6Search.gs', 'ExamGameSetY6Term1bTestRevision.gs'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(SHELL, f), 'utf8'), ctx));
  const sets = vm.runInContext('examGameAllSets_()', ctx);
  const rev = sets['y6-term1b-test-revision'];
  assert(rev && rev.questions.length === rev.pick.length && rev.pick.length === qs.length, 'revision set: one question per test question');
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9.]+/g, ' ').trim();
  const pool = sets['y6-networks'].questions.concat(sets['y6-search'].questions).map((q) => norm(q.text));
  qs.forEach((q) => {
    const p = norm(q.prompt);
    // the first sentence (the scenario) of a test question is in no set question; a4 opens with the lesson's own rule
    // ("Every device is plugged into one switch."), and its numbers (7 laptops, 2 printers) are in no set question
    const first = norm(q.prompt.split(/[.?:\n]/)[0]);
    const shared = q.id === 'a4';
    assert(!pool.some((t) => t.includes(p) || (!shared && first.length > 25 && t.includes(first))), q.id + ' repeats a set question');
    if (shared) assert(!pool.some((t) => t.includes('7 laptops and 2 printers')), 'a4 numbers');
  });
  ['192.168.1.5', '198.51.100.12', 'elefant', 'kites.example', 'birds.example', 'mango rice'].forEach((v) => assert(!pool.some((t) => t.includes(v)), v + ' is in a set question'));
}

// ---------------------------------------------------------------- write the test into TestBank.gs
const bankPath = path.join(SHELL, 'TestBank.gs');
let bank = fs.readFileSync(bankPath, 'utf8');
const crlf = bank.includes('\r\n'); bank = bank.replace(/\r\n/g, '\n');
const BEGIN = '  // BEGIN y6-term1b (generated by the pages repo tools/build_y6_term1b_test.mjs; edit that, not this)';
const END = '  // END y6-term1b';
const block = BEGIN + '\n  ' + JSON.stringify(test) + ',\n' + END;
if (bank.includes(BEGIN)) bank = bank.replace(new RegExp(BEGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]*?' + END), () => block);
else bank = bank.replace('  // END y6-term1\n', () => '  // END y6-term1\n' + block + '\n');
assert(bank.includes(BEGIN), 'placed in TestBank.gs');
if (!DRY) fs.writeFileSync(bankPath, crlf ? bank.replace(/\n/g, '\r\n') : bank);

// ---------------------------------------------------------------- the lesson
function tps(question, answer) {
  return `<details class="lesson-tps"><summary><span class="lesson-tps-steps">Think <b>&rarr;</b> Pair <b>&rarr;</b> Share</span>` +
    `<span class="lesson-tps-q">${question}</span><span class="lesson-tps-reveal">Show the answer</span></summary><div class="lesson-tps-a"><p>${answer}</p></div></details>`;
}
const facts = (items) => '<ul class="lesson-facts">' + items.map((i) => `<li>${i}</li>`).join('') + '</ul>';
const LID = 'y6-term1b-test';
const AFTER = 'y6-3-r';
const steps = [
  { id: 'title', label: 'Term 1b Test',
    content: '<div class="lesson-title-slide"><p class="lesson-title-kicker">6.3 Computer Networks</p><h2 class="lesson-h2">Term 1b Test</h2><p>Year 6</p></div>' +
      facts(['<strong>First:</strong> 25 minutes of revision with Data Bridge 3D.', '<strong>Then:</strong> a 30-minute test on this website.',
        '<strong>Topics:</strong> networks and switches, routers and packets, addresses and the web, searching the web.']) +
      tps('Which topic do you find hardest?', 'Practise that topic most in the next 25 minutes.') },
  { id: 'how-to-play', label: 'Data Bridge 3D: Learn Mode',
    content: '<h2 class="lesson-h2">Data Bridge 3D: Learn Mode</h2>' +
      tps('Why use Learn mode today, and not Play?', 'Learn mode shows a worked example and gives free help, so you fix a gap before the test.') +
      '<ol class="lesson-facts" style="font-size:21px;line-height:1.55">' +
      '<li>On the start screen, press <strong>Learn mode</strong>.</li>' +
      '<li><strong>Answer the question</strong> in the side panel. Right answers earn coins. Stuck? Press <strong>See a worked example</strong>.</li>' +
      '<li><strong>Walk</strong> with W A S D. Press <strong>B</strong> to build the bridge with your coins. Press <strong>E</strong> to use things.</li>' +
      '<li><strong>Ride the cart</strong> across. When the light is <strong>RED</strong>, hold <strong>Space</strong> to stay in the cart.</li>' +
      '<li><strong>Open your notes</strong> with the pen icon at the top, and check them when you are not sure.</li></ol>' },
  { id: 'game', label: 'Play: Data Bridge 3D', type: 'embedded-app', appId: 'bridge-builder-3d', embedContainerId: 'y6t1b-game',
    content: '<h2 class="lesson-h2">Play: Data Bridge 3D</h2>' +
      tps('Why read the whole question before you answer, even when you want to build?', 'A quick wrong answer earns fewer coins. Reading it all first earns more.') +
      '<p class="lesson-lead"><strong>25 minutes.</strong> One question on every skill in the test. Press Learn mode first. Stop when your teacher says the test is open.</p><div id="y6t1b-game"></div>',
    embedQuery: 'set=y6-term1b-test-revision&goal=3' },
  { id: 'how-it-works', label: 'How the Test Works',
    content: '<h2 class="lesson-h2">How the Test Works</h2>' +
      tps('A question shows a table or a list. What should you do before you answer?', 'Read every row of it. The answer comes from what is in the table, so check each line.') +
      facts(['You have <strong>30 minutes</strong> from when you press <strong>Start</strong>.', 'Your answers <strong>save as you type</strong>.',
        'During the test you <strong>cannot open the rest of the website</strong>.', 'The notepad works, but it starts <strong>empty</strong>.',
        'Press <strong>Hand in</strong> when you finish. When time runs out, it hands in for you.']) },
  { id: 'test', label: 'The Test', type: 'app-link', appId: 'tests', buttonId: 'y6t1b-open-test',
    content: '<h2 class="lesson-h2">The Test</h2>' + tps('You finish early. What should you do?', 'Read every question again. Check each answer against the table or list in the question.') +
      '<p class="lesson-lead">30 minutes. Wait until your teacher says the test is open. Then press the button, and press Start.</p>' +
      '<p><button type="button" class="donow-btn" id="y6t1b-open-test">Open the test</button></p>' }
];
const lessonText = JSON.stringify(steps);
assert(!/[–—]|&mdash;|&ndash;|mario/i.test(lessonText), 'dash or game mention in lesson');
assert(steps.every((s) => /class="lesson-tps"/.test(s.content)), 'every slide has a Think, Pair, Share');
if (!DRY) fs.writeFileSync(path.join(ROOT, 'LessonData', LID + '.json'), JSON.stringify({ id: LID, label: 'Term 1b Test', steps, validators: {}, pseudocodeValidators: {} }, null, 1) + '\n');

// listed straight after y6-3-r (a small text edit, so a parallel edit elsewhere in lessons.json is kept)
const lp = path.join(ROOT, 'LessonData', 'lessons.json');
const raw = fs.readFileSync(lp, 'utf8');
if (!raw.includes(`"${LID}"`)) {
  const m = new RegExp(`"${AFTER}"(\\r?\\n)([ \\t]*)\\]`).exec(raw);
  assert(m, AFTER + ' is not the last lesson of its unit');
  const at = m.index + `"${AFTER}"`.length;
  const ind = /\n([ \t]*)"[^"\n]*"\s*$/.exec(raw.slice(0, at))[1];
  if (!DRY) fs.writeFileSync(lp, raw.slice(0, at) + `,${m[1]}${ind}"${LID}"` + raw.slice(at));
}
if (!DRY) {
  const u = JSON.parse(fs.readFileSync(lp, 'utf8')).years.find((y) => y.id === 'year6').units.find((x) => x.lessons.includes(AFTER));
  assert(u.lessons.indexOf(LID) === u.lessons.indexOf(AFTER) + 1, '6.3 unit order ' + u.lessons);
}
console.log(`y6-term1b: ${qs.length} questions, ${total} marks, ${typedMarks} typed (${test.sections.map((s) => s.title + ' ' + s.questions.reduce((t, q) => t + q.marks, 0)).join(', ')}); lesson ${LID}`);
