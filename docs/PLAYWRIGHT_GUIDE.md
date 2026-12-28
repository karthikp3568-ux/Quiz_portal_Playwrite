# Playwright Study Guide

This guide helps you explain the test suite to your teacher. Read parts 1 and 2 first, then try every
command in part 5 once. Parts 3 and 4 are for learning the details.

1. [Playwright in five sentences](#1-playwright-in-five-sentences)
2. [What happens when you run `npm test`](#2-what-happens-when-you-run-npm-test)
3. [The Playwright features used here](#3-the-playwright-features-used-here)
4. [Questions your teacher may ask](#4-questions-your-teacher-may-ask)
5. [Five-minute demo script](#5-five-minute-demo-script)

Every test has an ID, such as TC-TIME-03. To run one test by its ID:

```powershell
npx playwright test --project=chromium --grep TC-TIME-03
```

## 1. Playwright in five sentences

Say these out loud until they feel natural.

1. Playwright is a free tool from Microsoft that controls a real web browser from code.
2. In this project it opens my quiz portal, clicks and types like a student or a teacher, and checks that the
   page shows the right thing.
3. It waits for the page by itself, so my tests have no fixed pauses.
4. It can also control the browser's clock and break the connection, so I can test a five-minute exam timer in
   seconds and see what happens when the internet is lost.
5. The same tests run in Chromium, Firefox, WebKit and on a mobile screen, and every run ends with a report.

**How big is the suite?** 288 test cases. 161 of them run four times, once in each browser setup, 104 run once
in Chromium, and 23 unit tests run without a browser, so a full run has 771 tests. The page "How this portal is
tested" (a link on the login page) shows the exact numbers of your last `npm test`.

## 2. What happens when you run `npm test`

```
npm test
   |
   v
Playwright's test runner reads playwright.config.js
   |
   v
It starts a separate portal on port 3100 with an empty test database
   |
   v
It finds the tests in tests/specs and plans each one for every browser
   |
   v
Three workers run tests at the same time
   |
   |   for each browser test:
   |     1. a new, empty browser window (no cookies, nobody signed in)
   |     2. fixtures prepare what the test needs, such as a new student
   |     3. the test clicks, types and checks
   |     4. fixtures clean up, and the window closes
   |     5. if the test failed: the screenshot and the trace are kept
   v
It stops the test portal and writes the results:
   - the list in the terminal
   - the HTML report            (npm run report)
   - the page "How this portal is tested"
```

Words used in this picture:

- **Test runner:** the program that finds the tests, runs them and counts the results.
- **Worker:** a separate process that runs tests. Three workers run three tests at once.
- **Fixture:** something prepared before a test and cleaned up after it.
- **Trace:** a recording of a test, step by step.

The test portal uses its own port and its own database (`app/data/test-3100.db`). The portal you start with
`npm start` uses port 3000 and `app/data/portal.db`, so tests never touch its data.

## 3. The Playwright features used here

### 3.1 Auto-waiting

**What it is.** Before Playwright clicks or types, it waits until the element exists, is visible, has stopped
moving, is enabled and is not covered by something else.

**Why here.** The exam page loads its questions from the server. The buttons stay off until that is done.

`tests/pages/exam.page.js`, used by TC-EXAM-09 and others:

```js
async submit() {
  await this.submitButton.click();
  await this.confirmButton.click();
}
```

There is no "wait 2 seconds" between the two clicks, although a dialog has to open first.

**Without it.** You would add fixed pauses. Short pauses fail on a slow computer, long ones waste time.

### 3.2 Web-first assertions

**What it is.** An assertion is a check. A web-first assertion repeats the check until it is true or until time
runs out. The limit is 5 seconds unless you change it.

**Why here.** After signing in, the dashboard needs a moment to load the student's name.

`tests/specs/login.spec.js`, TC-LOGIN-01:

```js
await expect(page).toHaveURL('/dashboard.html');
await expect(dashboardPage.welcome).toHaveText(`Welcome, ${student.name}`);
```

**Without it.** The test would look once, too early, and fail although the portal works.

### 3.3 Locators by role and label

**What it is.** A locator describes how to find an element. A role says what the element is for the user:
button, link, heading, table. The name is the text the user sees or a screen reader says.

**Why here.** The tests find things the way a person does. They keep working when the design changes.

`tests/pages/login.page.js`, used by all login tests:

```js
this.email = page.getByLabel('Email');
this.password = page.getByLabel('Password');
this.signInButton = page.getByRole('button', { name: 'Sign in' });
```

**Without it.** Tests would depend on CSS classes and would break with every new design. Locators are also
strict: if two buttons match, the click fails instead of choosing one by chance.

### 3.4 Page objects

**What it is.** A class that holds the locators and actions of one page. This is a common design pattern in test
automation, not a feature of Playwright.

**Why here.** Many tests use the exam page. If a button is renamed, only `exam.page.js` changes. This really
happened: when the exam got a start screen, the timer no longer started on opening the page. Only `open()` in
`exam.page.js` had to press **Start now**. The tests that use `open()` kept working unchanged. Only the tests that
reach the exam through a link or a slow start (TC-DASH-02, TC-DASH-06, TC-EXAM-10) got one extra line.

`tests/pages/exam.page.js`, used by TC-RES-01 to TC-RES-05:

```js
// Answers questions 1, 2, 3... with the given option texts.
async answerInOrder(optionTexts) {
  for (const [index, optionText] of optionTexts.entries()) {
    await this.paletteButton(index + 1).click();
    await this.choose(optionText);
  }
}
```

**Without it.** The same clicks would be copied into every test, and one change would mean many corrections.

### 3.5 Fixtures

**What it is.** A fixture prepares something for a test. A test asks for it by name. The code after `use` runs
when the test ends, so a fixture can also clean up.

**Why here.** Every test that needs a student gets a new one, already signed in if it wants.

`tests/support/fixtures.js`, used by every test that names `student` or `signedIn`:

```js
// A registered student who has not signed in yet.
student: async ({ request }, use) => {
  const student = newStudent();
  await registerByApi(request, student);
  await use(student);
},

// The same student, already signed in. page.request shares cookies with the page.
signedIn: async ({ page, student }, use) => {
  await loginByApi(page.request, student);
  await use(student);
},
```

**Without it.** Every test would repeat the registration, or all tests would share one student and disturb each
other.

### 3.6 Controlled clock: `page.clock`

**What it is.** Playwright replaces the browser's clock with one that the test controls.

**Why here.** The shortest sample exam takes five minutes. Nobody wants to wait that long in every browser.

`tests/specs/timer.spec.js`, TC-TIME-02:

```js
await page.clock.runFor((untilWarning - 1) * 1000);
await expect(examPage.timer).toHaveText('01:01');
await expect(examPage.timer).not.toHaveClass(/warning/);

await page.clock.runFor(1000);
await expect(examPage.timer).toHaveText('01:00');
await expect(examPage.timer).toHaveClass(/warning/);
```

`runFor` lets every second pass, only faster. `fastForward` (TC-TIME-03) jumps ahead, like a laptop that was
closed and opened again.

**Without it.** The test would take minutes and could not stop exactly at 01:01 and 01:00.

`setSystemTime` moves only the computer's clock, the way a student could change it. TC-EXAM-23 moves it one
hour forward and checks that the timer still moves only one second, because the page counts with
`performance.now()`, which ignores the computer's clock.

**Remember.** This changes only the browser's clock. The server has its own, and the server decides when an exam
ends. So `tests/support/expire-attempt.js` also moves the deadline in the test database into the past.

### 3.7 Network interception: `page.route`

**What it is.** The test catches a request before it leaves the browser. It can stop it (`abort`), answer it
itself (`fulfill`) or let it go on (`continue`).

**Why here.** Students lose their connection during exams. No answer may be lost without a message.

`tests/specs/exam.spec.js`, TC-EXAM-19:

```js
await page.route('**/api/attempts/*/answers', (route) => route.abort());
await examPage.textAnswer.fill(text.answer[0]);
await expect(examPage.saveStatus).toHaveText('Save failed');
await expect(examPage.textAnswer).toHaveValue(text.answer[0]);
```

`tests/specs/teacher.spec.js`, TC-TEACH-18, answers in place of the server, to test an error that the real
server gives only for broken data:

```js
route.request().method() === 'PUT'
  ? route.fulfill({ status: 400, json: { error: 'Question 3: keep it shorter.', question: 3 } })
  : route.continue()
```

TC-EXAM-13 switches the whole browser offline with `context.setOffline(true)`. The choice must stay on the page,
the message must name question 1, and the answer must be sent by itself when the connection is back.
TC-LOGIN-17 also uses `fulfill`, to answer with a "Bad Gateway" page.

**Without it.** You would have to unplug the network by hand at the right moment.

### 3.8 Waiting for a server reply: `waitForResponse`

**What it is.** The test waits until a certain request has been answered.

**Why here.** Every answer is saved at once. A test that reloads the page must know that the answer has arrived.

`tests/pages/exam.page.js`, used by TC-EXAM-07 through `choose`:

```js
const saved = this.page.waitForResponse(
  (response) => response.request().method() === 'PUT' && response.url().endsWith(`/${path}`)
);
await action();
await saved;
```

The waiting starts **before** the click, so a very fast reply is not missed.

**Without it.** The page could reload before the answer is saved. The test would fail only sometimes.

### 3.9 API testing: `request`

**What it is.** An API is the set of addresses the page uses to talk to the server. `request` calls them
directly, without opening a page.

**Why here.** A student who wants to cheat does not need my page. The server itself must refuse.

`tests/specs/api.spec.js`, TC-API-05:

```js
const { attemptId } = await start(request);
await submit(request, attemptId);

const change = await answer(request, attemptId, firstQuestion.id, firstQuestion.answer);
expect(change.status()).toBe(409);
```

409 means "conflict": the exam is already submitted.

**Without it.** You would test only what the buttons allow, and miss what an attacker can do.

### 3.10 Several tabs and several users

**What it is.** A browser context is like a separate private window with its own cookies. Two contexts are two
different users. Two pages in one context are two tabs of the same user.

**Why here.** A student may open the exam in two tabs. A teacher and a student use the portal at the same time.

`tests/specs/exam.spec.js`, TC-EXAM-16 (two tabs, one student):

```js
const secondTab = new ExamPage(await context.newPage());
await secondTab.open(testingQuiz.id);
```

`tests/specs/workflow.spec.js`, TC-FLOW-01 (two users):

```js
const studentWindow = await browser.newContext();
const studentPage = await studentWindow.newPage();
```

**Without it.** You could not test two people at once. The second sign-in would replace the first.

### 3.11 Projects: browsers and mobile

**What it is.** A project is a named setup. Playwright runs the same tests once in each project.

**Why here.** Students use different browsers and phones.

`playwright.config.js`:

```js
projects: [
  { name: 'unit', testDir: './tests/unit' },
  { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testIgnore: ONCE },
  { name: 'webkit', use: { ...devices['Desktop Safari'] }, testIgnore: ONCE },
  { name: 'mobile', use: { ...devices['Pixel 7'] }, testIgnore: ONCE },
],
```

Chromium is the base of Chrome and Edge. WebKit is the engine of Safari. "mobile" is Chromium with the screen
size and touch input of a Pixel 7 phone. `ONCE` names the API, server, accessibility and "Run tests" page tests.
They do not depend on the browser, so they run only in Chromium. "unit" opens no browser at all.

**Without it.** You would copy the tests for each browser, or test only one.

### 3.12 Starting the portal: `webServer`

**What it is.** Playwright starts the application before the tests and stops it afterwards.

**Why here.** One command is enough. Nobody can forget to start the portal.

`playwright.config.js`:

```js
webServer: {
  command: 'node tests/support/start-test-server.js',
  env: { PORT: String(PORT) },
  url: `http://localhost:${PORT}`,
  reuseExistingServer: false,
},
```

Playwright waits until the `url` answers. `reuseExistingServer: false` means: if something already runs on that
port, stop with an error. So the tests never run against the wrong portal.

**Without it.** You would start a portal by hand, and old data in it could change the results.

### 3.13 Screenshots, traces and the HTML report

**What it is.** A screenshot shows the page when a test failed. A trace is a recording with every click, the page
before and after it, and the network requests.

**Why here.** You can see why a test failed without running it again.

`playwright.config.js`:

```js
screenshot: 'only-on-failure',
trace: 'retain-on-failure',
```

`npm run report` opens the HTML report. Click a failed test to find its screenshot and trace.

**Without it.** You would see only an error text and would have to guess what the page looked like.

### 3.14 Device settings: dark mode and print

**What it is.** Playwright can pretend that the device prefers dark colours, or that the page is being printed.

**Why here.** The portal follows the device's dark mode, and results can be printed.

`tests/specs/theme.spec.js`, TC-THEME-02:

```js
test.use({ colorScheme: 'dark' });
```

`tests/specs/result.spec.js`, TC-RES-09:

```js
await page.emulateMedia({ media: 'print' });
await expect(resultPage.score).toBeVisible();
await expect(resultPage.printButton).toBeHidden();
```

**Without it.** You would change the settings of Windows by hand.

### 3.15 Accessibility with axe

**What it is.** axe is a separate library that plugs into Playwright. It looks for problems that make a page hard
to use for people with a disability, such as weak contrast or a field without a label. It checks against WCAG,
the international rules for this.

**Why here.** Every student must be able to take the exam.

`tests/specs/accessibility.spec.js`, used by TC-A11Y-01 to TC-A11Y-14:

```js
const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze();
```

**Without it.** You would need to measure every colour by hand, in light and in dark mode.

### 3.16 Steps and soft assertions

**What it is.** `test.step` gives a part of a long test a name, which the report shows. `expect.soft` notes a
wrong value but lets the test go on. The test still fails at the end.

**Why here.** TC-FLOW-01 is the longest test: the teacher creates a quiz, a student takes it, and the teacher sees
the result.

`tests/specs/workflow.spec.js`, TC-FLOW-01:

```js
// Soft checks do not stop the test, so one run shows every wrong number.
await expect.soft(page.getByTestId('submissions')).toHaveText('1');
await expect.soft(page.getByTestId('average')).toHaveText('50%');
await expect.soft(page.getByTestId('pass-rate')).toHaveText('100%');
```

**Without it.** The report would be one long list of clicks, and the test would stop at the first wrong number.

### 3.17 Aria snapshot

**What it is.** It compares a part of the page with a short text that describes it as a screen reader sees it.

**Why here.** It checks a whole table at once and does not depend on colours or layout.

`tests/specs/report.spec.js`, TC-REPORT-02:

```js
await expect(page.getByRole('table', { name: 'Results by browser' })).toMatchAriaSnapshot(`
  - table "Results by browser":
    - rowgroup:
      - row "Browser Tests Passed Failed"
    - rowgroup:
      - row "Chromium 3 3 0"
      - row "Firefox 2 1 1"
`);
```

**Without it.** You would need a separate check for every cell.

### 3.18 Tags and slow motion

**What it is.** A tag is a label on a test. `slowMo` makes Playwright pause after each action.

**Why here.** `npm run demo` runs only the tests tagged `@demo`, slowly and in a visible browser.

`tests/specs/timer.spec.js`, TC-TIME-03:

```js
test(
  'TC-TIME-03 the exam is submitted automatically when time runs out',
  { tag: ['@demo', '@smoke'] },
```

**Without it.** Playwright is too fast to follow with your eyes.

### 3.19 Own reporter

**What it is.** A reporter is a class that Playwright tells about the results. The list in the terminal and the
HTML report are reporters too.

**Why here.** The portal's page "How this portal is tested" needs the results. `npm test` adds the reporter
`tests/support/summary-reporter.js`. It saves the results as a JSON file, and the page reads that file.

`tests/support/summary-reporter.js`, tested by TC-REPORT-07 to TC-REPORT-09:

```js
onBegin(config, suite) {
  this.suite = suite;
}
```

A run of only some tests, or a run that stopped early, does not replace the last full result.

**Without it.** You would type the numbers into the page by hand, and they would soon be wrong.

### 3.20 The Run tests page: every kind of testing in the browser

**What it is.** A teacher page in the portal (**Run tests**, in the teacher's menu) with a button for each kind of
testing. It shows the Playwright command behind the button, starts it, and shows each result the moment its test
finishes.

**How it works.** `app/test-runner.js` starts `playwright test` as a separate program with the right filter. Playwright
starts its own test portal and database, so the real data is safe. A small reporter,
`tests/support/live-reporter.js`, prints one line of JSON for each result. The portal reads these lines and sends
them to the page as server-sent events.

`tests/support/live-reporter.js`:

```js
onTestEnd(test, result) {
  send({
    type: 'end',
```

Each kind of testing is only a Playwright filter, set in `tests/support/test-types.js`:

| Kind of testing | What runs | Playwright filter |
|---|---|---|
| Unit | `tests/unit/marking.spec.js`, no browser | `--project=unit` |
| Integration and API | `api.spec.js` | `api --project=chromium` |
| System | every test file in one browser | `--project=chromium` |
| Acceptance | the 5 demo user stories | `--grep @demo` |
| Smoke | 8 tests, one for each main part | `--grep @smoke` |
| Sanity | the timer and marking area | `timer result` |
| Regression | everything, in every project | no filter |
| Functional | the feature files | `login register dashboard ...` |
| Cross-browser | the smoke tests in 4 browser setups | 4 `--project` options |
| Mobile | dashboard and teacher panel on a phone | `--project=mobile` |
| Security | every case marked SEC | `--grep` with their IDs |
| Accessibility | axe scans of every page | `accessibility` |
| Performance (load) | 50 students at once | `node load/load-test.js 50` (not Playwright) |
| Parallel | 31 tests on 4 workers | `--workers=4` |
| Thread | one quiz from teacher to student and back | `--grep TC-FLOW-01` |
| Structural (white-box) | the unit tests with code coverage | `--project=unit` |
| BVA, EP, state transition, use case, negative | every case marked with that technique | `--grep` with their IDs |

Exploratory and usability testing need people. The page explains them, without a button.

**Show the browser while it tests** adds `--headed --workers=1` and a pause after every action (`slowMo`).

**Without it.** Every kind of testing would be a command to remember and type in a terminal.

## 4. Questions your teacher may ask

### Easy

**1. What is test automation?**
A program does the testing steps and checks the results instead of a person. Here Playwright opens the quiz
portal, takes exams and checks the score. I write a test once and can repeat it after every change.

**2. What exactly did you test?**
An online quiz portal. The tests cover login, registration, the dashboard, the start screen and taking an exam,
the timer, the result, the teacher panel, the quiz editor and results, the students and account pages, dark mode,
the server's rules and accessibility. The list with every test case is in
`docs/TEST_CASES.md`.

**3. What is a test case?**
A test case says what to do and what should happen. Example: TC-RES-03 answers 3 of 5 questions correctly and
expects 60% and "Pass". Each one has an ID, so I can find it in the document, in the code and in the report.

**4. What is a locator?**
It tells Playwright how to find something on the page. I mostly use the role and the visible name, such as the
button "Sign in". That is how a user finds it too, so a new design does not break the test.

**5. What is an assertion?**
It is the check in a test. `await expect(resultPage.score).toHaveText('3 / 5')` says that the score must be 3 of 5.
Playwright repeats this check for up to 5 seconds, because the page may still be loading.

**6. Which browsers do you test?**
Chromium, which is the base of Chrome and Edge, Firefox, and WebKit, which is the engine of Safari. A fourth setup
uses Chromium with the screen of a Pixel 7 phone. The tests are the same; only the configuration changes.

**7. What happens when a test fails?**
Playwright shows the expected and the real value, and the line in the test. It also keeps a screenshot and a
trace. With `npm run report` I can open the trace and look at each step.

### Medium

**8. Why did you choose Playwright and not Selenium?**
This project needs waiting, clock control, API calls, several browsers and reports. Playwright has all of them in
one package. Selenium controls the browser, but the test runner, the API calls and the reports come from other
tools, and I would set up the waiting myself. Selenium is still a good choice for other languages and for teams
that already use it.

**9. Why not Cypress?**
Cypress can also control the clock and the network. But it is built around one browser tab, and I need two: in
TC-EXAM-16 one student has the exam open twice, and in TC-FLOW-01 a teacher and a student work at the same time.
I also wanted the same tests in Safari's engine, which Playwright supports directly.

**10. Your exam takes five minutes. Does the test wait five minutes?**
No. `page.clock` controls the browser's time, so TC-TIME-03 jumps five minutes ahead. The server has its own
clock, so the test also moves the deadline in the test database into the past. Then the exam must submit itself
and keep the three saved answers.

**11. What is a flaky test, and how do you avoid it?**
A flaky test sometimes passes and sometimes fails, although nothing changed. The usual causes are fixed pauses,
shared data and real time. My tests have no fixed pauses, each gets its own student, and the timer tests control
the clock. Only TC-TIME-05 uses real seconds, because it checks the last second on the page and on the server
together. On my computer failed tests are not repeated automatically, so a flaky test cannot hide.

**12. How do the tests stay independent of each other?**
Every test gets a new browser context, so nobody is signed in from before. A fixture registers a new student with
a random email. Tests that need a special quiz create one with a unique title and delete it afterwards. That is
why three tests can run at the same time, in any order.

**13. Why do some tests use the API and others the browser?**
Browser tests check what the user sees. API tests check rules that the page would never let you break, such as
saving option number -1 (TC-API-06) or changing an answer after submitting (TC-API-05). They are also much faster
and do not depend on the browser, so they run only once.

**14. What is the Page Object Model?**
Each page has a class with its locators and actions, in `tests/pages`. The tests call `examPage.submit()` and do
not know which buttons are clicked. If the page changes, I correct one file and not every test.

**15. What is a fixture?**
It prepares something for a test and cleans up afterwards. If a test asks for `signedIn`, it gets a new student
who is already signed in. `createQuiz` creates a quiz and deletes it when the test ends, even if the test fails.

**16. Which test design techniques did you use, and where?**
Equivalence partitioning: one test for each kind of wrong input, such as TC-REG-03 to TC-REG-07. Boundary value
analysis: passwords of 7, 8, 128 and 129 characters (TC-REG-08, 09, 12 and 10), and 2 or 3 correct answers around
the pass mark (TC-RES-02 and 03). State transition: not started, in progress, completed (TC-DASH-02). Use case:
the complete way from teacher to student and back (TC-FLOW-01).

**17. What is the difference between black-box and white-box testing?**
Black-box testing looks only at inputs and outputs. White-box testing uses knowledge of the code. Most of my tests
are black-box: they use the page or the API. A few are in between, called grey-box, because they change the test
database, such as TC-API-18. Reading the code to find defects was white-box work.

**18. What is the difference between verification and validation?**
Verification asks: did we build the product right, as specified? Validation asks: did we build the right product
for its users? TC-RES-03 is verification: the rule says 60% passes, and the test proves it. Validation means
letting real students and teachers try the portal. Some textbooks use the words differently: reviews without
running the program are verification, and running it is validation. By that definition my code review is
verification and the Playwright tests are validation.

### Hard

**19. How do you know that your tests can find bugs?**
I put bugs into the code on purpose and checked that a test failed. This idea is called mutation testing. The table
below this list shows the results. A test that never fails proves nothing, so this is worth showing live.

**20. Tell me about a real defect you found.**
DEF-01: in the first full run TC-DASH-02 failed. The test clicked **Submit exam** before the exam had loaded, and
the page had a script error. A fast student could do the same. Now the buttons stay off until the exam is loaded,
and TC-EXAM-10 checks that. Most of the other defects in the log were found by reading the code, and then got a
test so that they cannot come back.

**21. Show me a defect that is hard to see.**
DEF-11: two of three correct answers are 66.67%. The portal rounded that to 67%, so a student passed a quiz with a
67% pass mark. Now the score is compared before rounding, and it is shown with one decimal. TC-API-23 checks it:
the result shows 66.7% and "Fail". Before the decimal, the page said "67%, pass mark 67%, Fail", which was right
but looked wrong (DEF-23).

**22. What does your suite not cover?**
It uses Safari's engine, not Safari itself, and a phone-sized screen, not a real phone. axe finds only a part of all
accessibility problems, so a check with a keyboard and a screen reader is still needed. The tests do not compare
how pages look. Many users at once are not part of `npm test`; `npm run load` does that separately, and it fails if
95% of the requests during an exam do not take less than one second. And passing
tests show that these cases work, not that there are no bugs.

**23. You change the database in a test. Is that not cheating?**
It replaces only the waiting. The sample exams take five minutes or more, and the server does not trust the
browser's clock. The alternative would be a special test mode inside the portal, and that would be a security risk.
The test still uses the real code that closes the exam and counts the answers.

**24. If you replace the server's reply with `page.route`, do you still test the real portal?**
I test the page, not the server, and only in cases the real server cannot produce when I need them, such as a lost
connection, or an error with a question number (TC-TEACH-18). All normal cases use the real server and a real
database. TC-FLOW-01 replaces nothing at all.

**25. Why are the buttons not enough to stop cheating? Why test the server too?**
Anyone can send requests without my page. So the server decides the deadline, the score and who may see a result.
TC-API-02 checks that the correct answers are not sent to the browser, TC-API-04 that nobody can open another
student's result, and TC-API-17 that a student cannot pretend that time ran out.

**26. Why only three workers?**
Each worker uses its own browser, and browsers need a lot of memory. With more workers the 16 GB computer ran out of
memory, and tests failed because of the computer and not because of the portal. Three is the balance between speed
and reliable results. It is one number in `playwright.config.js`.

**27. Why do you not test everything through the browser?**
Browser tests are the slowest and have the most parts that can fail. The common advice is the test pyramid: many
small, fast tests at the bottom and few long ones at the top. Here the rules are checked through the API, each page
has its own browser tests, and one long test covers the whole way. At the bottom are 23 unit tests that call the
functions for marking and for pasted questions directly.

**28. What is regression testing, and where do you do it?**
It means running the existing tests again after a change, to see that nothing broke. I use `npm run test:quick`
(Chromium only) after a small change and `npm test` before I hand something in. Every fixed defect has a test, so
it would be noticed if it came back.

### Kinds of testing

**29. Is Playwright only for browser tests? Where are your unit tests?**
Playwright Test is a normal test runner too. The project `unit` in `playwright.config.js` has no browser. Its tests
in `tests/unit/marking.spec.js` call the grading functions of `app/quiz.js` directly and check what they return.
`tests/unit/pasting.spec.js` does the same for pasted questions, with tables of good and unclear answers.

**30. What is the difference between smoke and sanity testing?**
Smoke testing is wide and shallow: one quick test for each main part, to see if the build works at all. Mine are
the 8 tests tagged `@smoke`. Sanity testing is narrow: after a small change, a quick check of only the changed area,
here the timer and the marking.

**31. What is structural (white-box) testing, and how do you measure it?**
Tests written from the code, so that its branches run. V8, the JavaScript engine of Node, counts how often each
block of code runs. `tests/support/coverage.js` switches that on for the unit tests, and the Run tests page shows
how many lines and functions of `app/quiz.js` ran, and which lines no unit test reached.

**32. How does the Run tests page run Playwright?**
The portal starts `playwright test` with a filter, such as `--grep @smoke`. A reporter of my own prints each result
as one line of JSON. The portal reads the lines and sends them to the page with server-sent events. Only a teacher
can start it, only one run goes at a time, and it is switched off on a live server (`NODE_ENV=production`). TC-RUN-05
makes a run fail on purpose and checks that the page says so, because a page that is always green proves nothing.

**33. What is thread testing?**
Following one thread of work through every part of the system. TC-FLOW-01 does it: a teacher publishes a quiz, a
student takes it, and the result comes back to the teacher.

### Questions from the review agents

Three AI agents discussed this project: one asked like a teacher, one like a student and a teacher who use the
portal, and one answered from the code. These are their best questions, with short answers.

**34. Does Playwright wait for the text, or look only once?**
`await expect(locator).toHaveText('3 / 5')` looks again and again for up to 5 seconds. But
`expect(await locator.textContent())` reads the text once and can be too early. So I use the first form. A few tests
read once on purpose, for example when the clock is paused and nothing can change.

**35. A test fails, is repeated and passes. Is that a pass?**
Playwright calls it "flaky", and the run still counts as successful. On my computer tests are never repeated, so I see
every failure. On GitHub each failed test is repeated once, because those computers can be slow.

**36. What does `page.clock` change, and what does it not change?**
Only the browser's clock. The server has its own. That is why the timer tests also move the deadline in the test
database. If the page's timer is broken, TC-TIME-01 to 03 should fail. If the server's check is missing, TC-API-18
should fail.

**37. A student chooses two of three right options. How many marks?**
None. "Choose many" needs all the right options and no wrong one (TC-RES-07). Every question counts one mark, and there
are no negative marks. This is simple and fair to explain. Marks for each question would be a next step.

**38. The internet stops in the last minute. What happens?**
Answers that were saved before count. The page keeps trying to send the others. If the time runs out first, the
server does not take them any more, and the result says how many did not arrive (TC-EXAM-30). Before this review the
student was not told (DEF-34).

**39. How do you stop students from cheating?**
Six simple rules, and each has a test:

- The exam runs in full screen. Outside it the questions are hidden, and the time keeps running (TC-EXAM-31).
- Copying, pasting, right-clicking and printing are off (TC-EXAM-32).
- Leaving the exam is counted, also for a window beside it. The student and the teacher see the number (TC-EXAM-33,
  TC-TEACH-25).
- Opening another page in the same tab is counted too, also after a refresh (TC-EXAM-43).
- During an exam a student is signed in on one computer only, so a friend cannot write along (TC-API-76).
- The correct answers are never sent to the browser during the exam (TC-API-02).

**What can it not stop?** A second phone, a photo of the screen, or a person in the room. No web page can. The count is
a hint and no proof, because a phone call also counts. So the exam is not ended automatically: the teacher decides.

**40. How do the marks get into the college's list?**
**Download all marks** on the Students page makes one file for Excel: a row for each student, a column for each quiz,
with the best mark or "Not taken" (TC-STU-03). Each quiz also has its own file with every attempt.

**41. The computer with the portal restarts during an exam. What is lost?**
Nothing that was saved. Accounts, sessions and answers are in a database file, and TC-SRV-01 restarts the portal to
prove it. The time keeps running. There is no automatic backup, so copy `app/data/portal.db` while the portal is
stopped.

**42. A student says: "I did not choose that answer."**
The teacher can open the exam and see the saved answer to every question (TC-TEACH-06). The portal does not store when
each answer was saved or what it was before. That is a known limit.

**43. How does a student learn from the mistakes?**
The result has a button **Practise 2 missed questions**. It asks only those, without a timer, and shows the right
answer and the reason. The result does not change (TC-PRAC-01). It opens only when the correct answers are shown, so
nobody can use it to find the answers early (TC-API-72).

**44. A quiz takes 10 minutes and closes in 5. What does a late student see?**
"You get only 5 minutes, not 10 minutes, because the quiz closes soon", on the start screen, before the timer starts
(TC-DASH-09). TC-UNIT-16 checks the calculation at its limits.

**45. One student has finished, others are still writing. Can the first one pass on the answers?**
Not if the quiz has a closing time: the correct answers then stay hidden until it closes (TC-API-52), and until the
last running exam has ended (TC-API-79). Without a closing time the student sees them after the last attempt. So for
a real exam, set a closing time.

**46. What did you leave out on purpose?**
Marks for each question, extra time for one student, a history of every answer, and separate classes. Each needs more
rules and more tests. I wanted a portal that I can explain and test completely.

**47. There is a fire alarm during the exam. What can the teacher do?**
**Give everyone 5 more minutes**, on the results page. The server moves the end of every running exam. Each exam page
asks the server every 10 seconds, and once more at 00:00 before it submits. That last question matters: without it,
time given in the last seconds would be lost. TC-EXAM-44 checks the normal case, TC-EXAM-45 the last seconds and
TC-EXAM-46 a lost connection.

**48. How do you keep the list of test cases and the code in step?**
A test does it: TC-RUN-06 compares the IDs in `docs/TEST_CASES.md` with the IDs in the test files. If I add a test and
forget its row, or delete a row, it fails and shows the missing ID.

### Bugs put in on purpose

Each change was made alone, and then removed. The tests named here were run in Chromium.

| Change in the code | Test that failed |
|---|---|
| Pass mark compared with `>` instead of `>=` | TC-RES-03: expected "Pass", got "Fail" |
| Pass mark compared after rounding | TC-API-23: expected `passed: false`, got `true` |
| Correct answers sent to the browser | TC-API-02: found the field `answer` in the exam data |
| Answers can be changed after submitting | TC-API-05: expected status 409, got 204 |
| 7-character passwords accepted | TC-REG-08: the error message did not appear |
| Wrong passwords counted after the check, not before | TC-API-77: all 20 guesses sent at once were checked, not only 10 |
| No answer for two registrations at the same moment | TC-API-78: expected status 409, got 500 |
| The exam page does not ask for more time at 00:00 | TC-EXAM-45: the exam was submitted, although there were 5 more minutes |
| The Run tests page calls every run "passed" | TC-RUN-05: expected "Some failed", got "All passed" |

Each time only this one test of its group failed, and the neighbouring tests still passed. So the failed test also
tells you where to look.

## 5. Five-minute demo script

**Before the lesson**

1. Run `npm test` once and wait for the end. Then the report page has fresh numbers.
2. Open a terminal in the project folder and run `npm start`. Leave it open.
3. Open http://localhost:3000 in your browser.
4. Open a second terminal in the same folder for the commands below.
5. Open `app/quiz.js` and `tests/specs/timer.spec.js` in your editor.

**Minute 1: what is tested**

Do: on the login page, click **How this portal is tested**. Open one feature in the list.

The teacher sees: the number of tests, the results in each browser, and every test case.

Say: "This is my quiz portal, and this page shows its last complete test run. Every test case has an ID. Most run in
four browser setups, so one test case counts up to four times. Playwright writes these results by itself."

**Minutes 2 and 3: watch Playwright work**

Do:

```powershell
npm run demo
```

The teacher sees a browser that works by itself, for about 80 seconds. The terminal shows each test's name when
it is done.

| What runs | Say |
|---|---|
| TC-LOGIN-01: a student signs in | "Nobody touches the mouse. The student was created a moment ago, only for this test." |
| TC-LOGIN-16: the connection is lost | "Playwright stops the request. The portal must explain the problem, not just do nothing." |
| TC-RES-03: an exam with 3 of 5 correct | "60% is exactly the pass mark. This is boundary value analysis." |
| TC-TIME-03: time runs out | "The exam takes five minutes. Playwright moves the clock, and the exam submits itself." |
| TC-FLOW-01: teacher and student | "Two windows, two users. The teacher makes a quiz, the student takes it, the teacher sees 50%." |

**Minute 4: prove that the tests find bugs**

Do: in `app/quiz.js`, search for `passed:`. Change `>=` to `>` and save. Then run:

```powershell
npx playwright test --project=chromium --grep TC-RES-03
```

The teacher sees: the test fails with **Expected: "Pass"** and **Received: "Fail"**.

Say: "I changed one character. Now exactly 60% no longer passes. The boundary test finds it at once."

Do: run `npm run report`, click the failed test and open its trace. Click through a few steps.

Say: "Playwright recorded every step, so I can see what the page looked like."

Do: press Ctrl+C in the terminal to close the report. **Change `>` back to `>=` and save.** Run the same test again.
It passes.

**Minute 5: one test in the code**

Do: show TC-TIME-03 in `tests/specs/timer.spec.js`.

Say: "Before the test, a fixture registers a new student and signs them in. The test answers three questions, moves
the deadline and the clock, and checks two things: the message that time is up, and the score 3 of 5. The page
object hides the clicks, so the test reads almost like a sentence."

End with: "The suite covers the normal way, wrong input, the limits, lost connections, cheating and accessibility.
It does not replace real users, so the next step would be to let students try it."

**If something goes wrong**

- "ExperimentalWarning: SQLite" in the terminal is not an error. Node.js says that its built-in database is new.
- "http://localhost:3100 is already used": another test run is still open. Close it and start again.
- "Executable doesn't exist": the browsers are missing. Run `npx playwright install chromium firefox webkit`.
- A Firefox test fails with "Browser.removeBrowserContext" and "_maybeDontRestoreTabs": this is an error inside
  Firefox while it closes its window, after all steps of the test have passed. It is rare. Run that test again.
- Several tests fail with "Test timeout": the computer is short of memory. Close other programs, such as Chrome with
  many tabs, and run them again. Keep the lid open: a sleeping computer also stops the tests.
- The report page says "No full test run yet": run `npm test`. A run of only some tests does not count.
- The demo does not start: show `npm run report` instead. It opens the report of your last run.
