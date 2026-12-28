// The kinds of testing on the portal's "Run tests" page, and which Playwright tests each one runs.
// Every kind is a normal Playwright command: a project (browser), test files, a tag or test IDs.
// "box" says how much the tester knows of the code, "when" when the kind is used, and "example" a
// test of this project that shows it.
const fs = require('node:fs');
const path = require('node:path');

const CASES_FILE = path.join(__dirname, '../../docs/TEST_CASES.md');
const BROWSERS = ['chromium', 'firefox', 'webkit', 'mobile'];
const ALL = ['unit', ...BROWSERS];
const FEATURES = [
  'login',
  'register',
  'dashboard',
  'exam',
  'timer',
  'result',
  'practice',
  'teacher',
  'students',
  'account',
  'workflow',
];
const spec = (...names) => names.map((name) => `${name}.spec.js`);

const GROUPS = [
  {
    id: 'levels',
    name: 'Levels of testing',
    text: 'From one function up to the whole system, as a user sees it.',
  },
  { id: 'types', name: 'Types of testing', text: 'Why a set of tests is run, and what it looks at.' },
  { id: 'design', name: 'White-box and black-box techniques', text: 'How the test cases were chosen.' },
  { id: 'manual', name: 'Done by people', text: 'These need a person, so they are not automated.' },
];

const TYPES = [
  {
    id: 'unit',
    group: 'levels',
    name: 'Unit testing',
    what: 'Tests one small piece of code on its own. Here: the marking rules in app/quiz.js, called directly, with no browser and no server.',
    box: 'White-box',
    when: 'Every time the code changes. They take under a second.',
    example:
      'TC-UNIT-03: 17 of 21 correct with an 81% pass mark must show 80.9% and Fail, never "81%, Fail".',
    playwright:
      'Playwright Test is also a plain test runner. The "unit" project opens no browser; expect() checks what each function returns.',
    projects: ['unit'],
  },
  {
    id: 'integration',
    group: 'levels',
    name: 'Integration and API testing',
    what: 'Tests that the parts work together: the server, the database and sign-in, through the same HTTP requests the pages send, and ones a cheating student could send.',
    box: 'Grey-box',
    when: 'Once the parts are built, before the whole system is tested.',
    example: 'TC-API-02: the exam data sent to the browser must not contain the correct answers.',
    playwright:
      'The request fixture sends HTTP requests without a page. expect() checks the status code and the JSON reply.',
    projects: ['chromium'],
    files: spec('api'),
  },
  {
    id: 'system',
    group: 'levels',
    name: 'System testing',
    what: 'Tests the complete portal from end to end as one system: every feature, the server and accessibility, in one browser.',
    box: 'Black-box',
    when: 'When the whole portal is ready, before it goes to users.',
    example: "Every Chromium test, from signing in to the teacher's statistics.",
    playwright: '--project=chromium runs every test file in Desktop Chrome.',
    projects: ['chromium'],
  },
  {
    id: 'acceptance',
    group: 'levels',
    name: 'Acceptance testing',
    what: 'Checks the main user stories as a student or teacher would accept them: sign in, take an exam, get a fair result, and a teacher and a student together.',
    box: 'Black-box',
    when: 'At the end, to decide if the portal is ready for students and teachers.',
    example: 'TC-FLOW-01: a quiz goes from the teacher to a student, and the result comes back.',
    playwright: 'These tests are tagged @demo. "npm run demo" shows them slowly in a visible browser.',
    projects: ['chromium'],
    grep: '@demo',
  },
  {
    id: 'smoke',
    group: 'types',
    name: 'Smoke testing',
    what: 'A quick first check of each main part. If one of these fails, the build is not worth testing further.',
    box: 'Black-box',
    when: 'First, after every new build. If a smoke test fails, stop and fix it.',
    example: 'TC-LOGIN-01: a student signs in and sees the dashboard.',
    playwright: "Each of these tests has { tag: '@smoke' }, and --grep @smoke picks them.",
    projects: ['chromium'],
    grep: '@smoke',
  },
  {
    id: 'sanity',
    group: 'types',
    name: 'Sanity testing',
    what: 'A narrow check of one area after a small change, before testing everything. Here: the exam timer and the marking of results.',
    box: 'Black-box',
    when: 'After a small fix, to check that area before running everything.',
    example: 'TC-TIME-03: when the time runs out, the exam submits itself.',
    playwright: 'File names on the command line pick the area to test.',
    projects: ['chromium'],
    files: spec('timer', 'result'),
  },
  {
    id: 'regression',
    group: 'types',
    name: 'Regression testing',
    what: 'Runs every test again after a change, so that a fix in one place has not broken another. It also updates the page "How this portal is tested".',
    box: 'Black-box',
    when: 'After every change and before every release. GitHub runs it after each push.',
    example: 'DEF-31 was fixed in the page styles. Regression testing checks that nothing else broke.',
    playwright: 'No filter: every project in playwright.config.js, from unit tests to the phone screen.',
    projects: ALL,
    fullRun: true,
  },
  {
    id: 'functional',
    group: 'types',
    name: 'Functional testing',
    what: 'Checks that each feature does what it should: sign-in, registration, dashboard, exam, timer, results, teacher pages and accounts.',
    box: 'Black-box',
    when: 'While features are built, to check each one against what it should do.',
    example: 'TC-REG-02: an email address can be registered only once.',
    playwright: 'Page objects (tests/pages) give the tests readable steps, such as loginPage.signIn().',
    projects: ['chromium'],
    files: spec(...FEATURES),
  },
  {
    id: 'cross-browser',
    group: 'types',
    name: 'Cross-browser testing',
    what: "The same tests in different browsers, because each engine behaves a little differently: Chromium, Firefox, WebKit (Safari's engine) and a phone.",
    box: 'Black-box',
    when: 'Before a release, because students use different browsers and phones.',
    example: 'TC-EXAM-01 runs four times: in Chromium, Firefox, WebKit and on a phone.',
    playwright:
      'One "projects" list in playwright.config.js. Playwright installs and drives all three engines.',
    projects: BROWSERS,
    grep: '@smoke',
  },
  {
    id: 'mobile',
    group: 'types',
    name: 'Mobile (responsive) testing',
    what: 'Checks the dashboard and the teacher panel on a phone-sized touch screen. This found DEF-31: buttons a teacher could not tap.',
    box: 'Black-box',
    when: 'When a layout changes, and before a release.',
    example: 'DEF-31: on a phone, the teacher could not tap Edit or Delete. These tests found it.',
    playwright: "devices['Pixel 7'] sets the screen size, touch and a phone browser.",
    projects: ['mobile'],
    files: spec('dashboard', 'teacher'),
  },
  {
    id: 'security',
    group: 'types',
    name: 'Security testing',
    what: "Tries what an attacker or a cheating student would try: reading answers early, other students' results, HTML in a name, sign-in tricks, guessing passwords.",
    box: 'Black-box',
    when: 'Before a release, and whenever sign-in, answers or results change.',
    example:
      'TC-LOGIN-03: an unknown email gets the same message as a wrong password, so nobody can find out who has an account.',
    playwright:
      'API requests and page.route send what the page never would. The test cases marked SEC in docs/TEST_CASES.md are picked by their IDs.',
    projects: ['unit', 'chromium'],
    technique: 'SEC',
  },
  {
    id: 'accessibility',
    group: 'types',
    name: 'Accessibility testing',
    what: 'Checks that people who use a keyboard or a screen reader can use every page: labels, contrast and focus.',
    box: 'Black-box',
    when: 'Whenever a page changes. In many countries the law requires it.',
    example: 'TC-A11Y-04: the exam page has no contrast or label problems, in light and dark mode.',
    playwright:
      '@axe-core/playwright scans each page. getByRole() finds elements the way a screen reader does.',
    projects: ['chromium'],
    files: spec('accessibility'),
  },
  {
    id: 'performance',
    group: 'types',
    name: 'Performance (load) testing',
    what: 'Fifty students take a whole exam at the same moment, and the response times are measured.',
    box: 'Black-box',
    when: 'Before an exam day, when many students start at the same minute.',
    example: '50 students sign in, answer and submit together, and the response times are measured.',
    playwright:
      'Not Playwright: a browser for each student would be too heavy, so load/load-test.js sends the requests. It starts its own portal with a temporary database.',
    kind: 'load',
  },
  {
    id: 'parallel',
    group: 'types',
    name: 'Parallel testing',
    what: 'Runs several tests at the same time, each in its own worker: a separate process with its own browser. Compare the time taken with the time of all tests added up.',
    box: 'Way of running',
    when: 'Always, to keep a big test suite fast. It works only if tests do not depend on each other.',
    example: 'Every test registers its own new student, so four tests can run at once safely.',
    playwright: 'fullyParallel: true and --workers=4. Each result shows the worker that ran it.',
    projects: ['chromium'],
    files: spec('login', 'register'),
    workers: 4,
  },
  {
    id: 'thread',
    group: 'types',
    name: 'Thread testing',
    what: 'Follows one thread of work through every part: a teacher writes and publishes a quiz, a student takes it, and the result comes back to the teacher.',
    box: 'Black-box',
    when: 'Early in integration, as soon as one task works across all parts.',
    example: "TC-FLOW-01 follows one quiz through the teacher's pages, the server and the student's exam.",
    playwright:
      'Two browser contexts in one test, so the teacher and the student each have their own sign-in.',
    projects: ['chromium'],
    grep: 'TC-FLOW-01',
  },
  {
    id: 'structural',
    group: 'design',
    name: 'Structural (white-box) testing',
    what: 'Tests written by reading the code, so that its branches run. Code coverage then counts the lines and functions of app/quiz.js the tests ran, and lists the lines no test reached.',
    box: 'White-box',
    when: 'Together with unit tests, to find code that no test runs yet.',
    example:
      'Coverage shows that no unit test runs the question analysis, analyse(): the API test TC-API-68 checks it instead.',
    playwright:
      'The unit tests, with V8 code coverage switched on through node:inspector (tests/support/coverage.js).',
    projects: ['unit'],
  },
  {
    id: 'bva',
    group: 'design',
    name: 'Boundary value analysis',
    what: 'Tests at the edges of a range, where mistakes hide: a pass mark of exactly 67%, a duration of 0, 1, 180 or 181 minutes, the last second of the timer.',
    box: 'Black-box',
    when: 'Whenever an input has a range or a limit.',
    example: 'TC-UNIT-09 to TC-UNIT-12: a quiz of 0, 1, 180 and 181 minutes.',
    playwright:
      'Data-driven tests: a loop creates one test for each value. The cases marked BVA are picked by their IDs.',
    projects: ['unit', 'chromium'],
    technique: 'BVA',
  },
  {
    id: 'ep',
    group: 'design',
    name: 'Equivalence partitioning',
    what: 'Splits the inputs into groups that should behave the same, and tests one value from each group: a valid email, a wrong one, an empty one.',
    box: 'Black-box',
    when: 'Whenever an input can take many values: one value stands for each group.',
    example: 'TC-LOGIN-02: one wrong password stands for every wrong password.',
    playwright: 'The cases marked EP in docs/TEST_CASES.md, picked by their IDs with --grep.',
    projects: ['unit', 'chromium'],
    technique: 'EP',
  },
  {
    id: 'state',
    group: 'design',
    name: 'State transition testing',
    what: 'Checks the moves between states, and that wrong moves are blocked: not started, in progress, submitted; signed in, signed out.',
    box: 'Black-box',
    when: 'Whenever something moves through steps, such as an exam or a sign-in.',
    example: 'TC-LOGIN-06: after signing out, the dashboard can no longer be opened.',
    playwright:
      'page.clock moves time forward, and a second tab or the Back button tries a move that is not allowed.',
    projects: ['unit', 'chromium'],
    technique: 'ST',
  },
  {
    id: 'use-case',
    group: 'design',
    name: 'Use case testing',
    what: "Follows a whole task from the user's side, step by step, such as signing in with a shared exam link.",
    box: 'Black-box',
    when: 'To check complete tasks the way real users do them.',
    example: 'TC-LOGIN-08: open a shared exam link while signed out, sign in, and land on that exam.',
    playwright: 'The cases marked UC in docs/TEST_CASES.md, picked by their IDs with --grep.',
    projects: ['unit', 'chromium'],
    technique: 'UC',
  },
  {
    id: 'negative',
    group: 'design',
    name: 'Negative testing',
    what: 'Wrong input and broken connections on purpose: no network, a double click, a server error. The portal must show a clear message and lose nothing.',
    box: 'Black-box',
    when: 'For every input and every request that can go wrong.',
    example: 'TC-LOGIN-16: without a connection, signing in shows a clear message.',
    playwright:
      'page.route() aborts requests and context.setOffline() cuts the network. The cases marked ERR are picked by their IDs.',
    projects: ['unit', 'chromium'],
    technique: 'ERR',
  },
  {
    id: 'exploratory',
    group: 'manual',
    name: 'Exploratory testing',
    what: 'A person uses the portal freely, looking for problems no test case expected. This found bugs B1 to B19, and each one then got an automated test.',
    box: 'Manual',
    when: 'After the automated tests pass, to find what nobody thought of.',
    example: "Bug B1: moving the computer's clock submitted the exam. TC-EXAM-23 now tests it.",
    kind: 'manual',
  },
  {
    id: 'usability',
    group: 'manual',
    name: 'Usability testing',
    what: 'Real students and teachers try tasks while someone watches where they get stuck. Only people can tell if something is confusing.',
    box: 'Manual',
    when: 'Before a release, with a few real students and teachers.',
    example: 'Watching whether a student finds the Submit button and understands the result page.',
    kind: 'manual',
  },
];

// Test IDs by technique, from the last column of the tables in docs/TEST_CASES.md.
function idsByTechnique() {
  const ids = {};
  if (!fs.existsSync(CASES_FILE)) return ids;
  for (const line of fs.readFileSync(CASES_FILE, 'utf8').split('\n')) {
    const match = line.match(/^\| (TC-[A-Z0-9]+-\d+) \|.*\| ([A-Z, ]+) \|\s*$/);
    if (!match) continue;
    for (const technique of match[2].split(',').map((t) => t.trim())) (ids[technique] ??= []).push(match[1]);
  }
  return ids;
}

// The pattern for --grep: a tag, an ID, or any of the IDs of a technique.
function grepOf(type, ids = idsByTechnique()) {
  if (!type.technique) return type.grep;
  const list = ids[type.technique] ?? [];
  return list.length > 0 ? `(${list.join('|')})\\b` : 'no test has this technique';
}

// The arguments after "playwright test".
function argsOf(type) {
  const grep = grepOf(type);
  return [
    ...(type.files ?? []),
    ...(type.projects ?? []).map((project) => `--project=${project}`),
    ...(grep ? [`--grep=${grep}`] : []),
    ...(type.workers ? [`--workers=${type.workers}`] : []),
  ];
}

// The command a person would type, shown on the page. Long ID lists are shortened.
function commandOf(type) {
  if (type.kind === 'load') return 'node load/load-test.js 50';
  const grep = grepOf(type);
  const shown = type.technique ? `${grep.split('|').length} test IDs marked ${type.technique}` : grep;
  const projects = type.fullRun ? [] : (type.projects ?? []).map((project) => `--project=${project}`);
  return [
    'npx playwright test',
    ...(type.files ?? []).map((file) => file.replace('.spec.js', '')),
    ...projects,
    ...(grep ? [`--grep "${shown}"`] : []),
    ...(type.workers ? [`--workers=${type.workers}`] : []),
  ].join(' ');
}

// True if Playwright would run this test for this kind of testing. "test" comes from
// "playwright test --list --reporter=json": { file, title, tags, project }.
function includes(type, test, ids) {
  if (type.kind) return false;
  if (!type.projects.includes(test.project)) return false;
  if (type.files && !type.files.some((file) => test.file.endsWith(file))) return false;
  const grep = grepOf(type, ids);
  return !grep || new RegExp(grep).test(`${test.title} ${test.tags.map((tag) => `@${tag}`).join(' ')}`);
}

module.exports = { GROUPS, TYPES, BROWSERS, argsOf, commandOf, includes, idsByTechnique };
