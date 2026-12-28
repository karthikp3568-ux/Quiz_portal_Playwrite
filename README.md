# Test Automation for an Online Examination/Quiz Portal

Automated tests for an online quiz portal, written with **Playwright** and JavaScript.
The project has two parts:

- `app/`: the quiz portal, which is the application being tested
- `tests/`: the automated test suite

## Why Playwright and not Selenium

| | Playwright | Selenium |
|---|---|---|
| Waiting for elements | Automatic before every action | Written by hand with explicit waits |
| Testing the exam timer | Built-in clock control, so a 5-minute exam takes seconds | Needs custom JavaScript |
| API testing | Built in | Needs another library |
| Reports, screenshots, traces | Built in | Needs other tools |
| Test runner | Built in | Needs JUnit, TestNG or pytest |

Selenium supports more languages and older browsers. This project needs neither.

## Setup

Needs Node.js 22.13 or newer, because the portal uses Node's built-in SQLite database.
On a new computer, run these once in the project folder:

```powershell
npm install
npx playwright install chromium firefox webkit
```

## Commands

| Command | What it does |
|---|---|
| `npm start` | Starts the portal at http://localhost:3000 |
| `npm test` | Runs all tests in Chromium, Firefox, WebKit (Safari's engine) and a mobile screen |
| `npm run test:quick` | Runs all tests in Chromium only |
| `npm run test:headed` | Runs the tests in a visible browser, one at a time |
| `npm run test:ui` | Opens Playwright's UI, good for a live demo |
| `npm run demo` | Live demo: five tests in a visible browser, slowed down (about 80 seconds) |
| `npx playwright test --config=playwright.demo.config.js` | The same five tests without a visible browser, to check the demo before class |
| `npm run report` | Opens the HTML report of the last run |
| `npm run load` | Load test: 50 students take an exam at once (`npm run load -- 200` for 200). Fails if the exam is slower than 1 second. |
| `npm run lint` | Checks the code with ESLint and Prettier |
| `npm run format` | Formats the code with Prettier |
| `npm run reset` | Deletes the portal's data. Stop the portal first. |

Tests start and stop their own portal with a separate database. They never touch your data.

**Run tests from the browser:** sign in as a teacher and open **Run tests**. Every kind of testing has a button:
unit, integration, system, acceptance, smoke, sanity, regression, cross-browser, mobile, security, accessibility,
load, parallel, thread, white-box with code coverage, and the black-box techniques. The page shows the Playwright
command, each result as it finishes, and a link to the Playwright report.

Run one test by its ID:

```powershell
npx playwright test --project=chromium --grep TC-TIME-03
```

After a full `npm test`, the portal's page **How this portal is tested** (a link on the login page) shows the
results by browser and by feature.

To prepare for questions about the tests, read [docs/PLAYWRIGHT_GUIDE.md](docs/PLAYWRIGHT_GUIDE.md).

## Trying the portal

The login page has two demo buttons: **Continue as Quick Tester** (student) and
**Continue as Demo Teacher**. No password is needed, and none is stored in the code.

Anyone who registers becomes a student. To create a real teacher account, set these before the
first start:

```powershell
$env:TEACHER_EMAIL = "you@example.com"; $env:TEACHER_PASSWORD = "choose-a-password"; npm start
```

### Students

- Register, sign in, show or hide the password. A forgotten password is reset by a teacher.
- Dashboard with the next step, search, filter and the attempt history. Cards show "Opens ...", "Closed"
  and the time left of a running exam.
- Every exam starts on a start screen with the rules, the number of attempts and who is signed in. The timer
  starts only with **Start now**. A running exam shows "Resume, 04:12 left". Before an exam opens, the screen
  counts down, and the button appears by itself.
- Timed exam with three question types: choose one, choose many, short answer
- Every answer and review mark is saved at once, with a "Saving / Saved / Save failed" status. Typing is saved
  at least once a second. An answer that could not be saved is kept, named in the message and sent again
  when the connection is back.
- The timer does not depend on the computer's clock, and asks the server again when the page comes back
- A refresh keeps the current question and answers that were not saved yet. If the session ends, the exam stays
  open and says what to do.
- Clear an answer, mark for review, jump with the question palette, keyboard keys A to F and Enter
- **Against cheating:** the exam runs in full screen and hides the questions outside it. Copying, pasting,
  right-clicking and printing are off. Leaving is counted, also for a window beside the exam or another page in
  the same tab. During an exam a student is signed in on one computer only.
- Automatic submission when time runs out or the quiz closes, even if the browser is closed. An answer given in
  the last second still counts.
- Result with explanations, the student's name and a one-decimal percentage (66.7%), printable or saved as PDF
- **Practise the missed questions** from the result: no timer, and the result does not change
- A quiz that closes before the full time says how many minutes are really left, before the timer starts
- The result says so when an answer did not reach the server before the time ran out
- Retakes, if the teacher allows them. Correct answers stay hidden until the last attempt and until everyone has
  finished: the closing time, or the end of the last running exam.
- Account page to change the password
- Light and dark mode, and a phone layout

### Teachers

- Create, edit, duplicate and delete quizzes. Publish and unpublish from the list.
- Unfinished drafts can be saved. Publishing needs every question to be complete, and the editor jumps to
  the question that needs work.
- Set duration, pass mark, attempts allowed, random order (on for new quizzes), and an optional opening and closing time
- Preview a quiz as a student, drafts too. Previews never count in the results.
- Paste many questions at once, or copy them from other quizzes with the question bank. Each pasted answer is
  shown before it is added, and an unclear one is left for the teacher to mark.
- After fixing a wrong answer key, **Mark again** corrects the results that were already submitted
- Results with the average and pass rate per student, how many chose each option, a "Check the answer key"
  hint, every student with Passed, Failed, Writing or Not taken, and **Download as CSV**
- **Writing now** on the results page follows a running exam: how many questions each student has answered
- **Give everyone 5 more minutes** during an exam, for example after a fire alarm. The students' clocks follow.
- **Allow another try** for one student, for example after a computer failure
- See how often each student left the exam page. The student is told about this. It is a hint, not a proof.
- **Copy link** puts the address of a quiz on the clipboard, ready for a message to the students. It is offered
  right after publishing.
- **Download all marks**: one file for Excel with every student and the best mark in every quiz
- Students page: find a student and reset a forgotten password. The temporary password is shown once.
- A quiz that students have taken cannot be deleted, so no result is lost. It can be unpublished.
- Two windows cannot overwrite each other's changes: the second save gets a clear message

All teachers share the same quizzes.

### Pages

| Page | Who | What it is for |
|---|---|---|
| `/` | everyone | Sign in, demo buttons, link to the test report |
| `/register.html` | everyone | Create a student account |
| `/dashboard.html` | students | Quizzes, progress and attempt history |
| `/exam.html?quiz=...` | students, teachers | Start screen and the exam (a teacher's exam is a preview) |
| `/result.html?attempt=...` | students, teachers | Score and answer review |
| `/practice.html?attempt=...` | students | Practise the questions missed in one exam |
| `/account.html` | everyone signed in | Change the password |
| `/teacher.html` | teachers | Quiz list and what needs attention |
| `/quiz-editor.html` | teachers | Create or edit a quiz |
| `/quiz-results.html?quiz=...` | teachers | Statistics, students and question analysis |
| `/students.html` | teachers | Every student, all marks as one file, and password resets |
| `/testing.html` | everyone | Results of the last full test run |
| `/test-runner.html` | teachers | Run any kind of testing and watch the results arrive |

A wrong address shows a "Page not found" page with status 404.

## Security

- Passwords are hashed with scrypt, and session tokens are stored only as hashes
- A session ends 24 hours after it was last used
- Ten wrong passwords lock an account for that address for 15 minutes. Only failed sign-ins count, so a
  school that shares one address is not locked out.
- Changing or resetting a password signs the user out everywhere else
- Changes sent from another website are blocked (CSRF)
- The server decides the deadline, the score and whether time ran out. The browser is never trusted.
- A student can change only their own exam. A teacher can read results, but not write to a student's exam.
- After signing in, the portal returns only to an address of its own site (`?next=`)
- API replies are never cached, so the Back button cannot show an old state
- Names are shown as text, never as HTML. CSV cells that start with `=`, `+`, `-` or `@` get a `'` in
  front, so Excel does not run them as formulas.
- With `NODE_ENV=production`, cookies need HTTPS and the demo accounts do not exist

## Project structure

```
app/
  server.js            pages and API
  quiz.js              quiz rules: question types, shuffling, grading
  auth.js              passwords, sessions, rate limits, CSRF protection
  test-runner.js       the Run tests page: starts Playwright and streams its results
  db.js                SQLite database
  seed.js              sample quizzes and demo accounts
  data/quizzes.json    the sample quizzes
  public/              web pages
tests/
  specs/               the test cases, one file per feature
  unit/                unit tests of app/quiz.js, with code coverage
  pages/               page objects: locators and actions for each page
  support/             fixtures, test data, reporters and the kinds of testing
load/load-test.js      load test
docs/TEST_CASES.md     test case list and defect log
docs/PLAYWRIGHT_GUIDE.md  study guide and demo script
.github/workflows/     runs lint and tests on GitHub after every push
playwright.config.js   Playwright settings
playwright.demo.config.js  settings of the live demo
```

## How the tests are designed

- **Unit and white-box tests:** `tests/unit` calls the grading code directly; V8 code coverage shows the lines
  no test ran.
- **Page Object Model:** locators live in `tests/pages`, so a page change is fixed in one place.
- **Fixtures:** tests that need a student get their own newly registered one, so tests can run in parallel.
- **Data-driven tests:** similar cases share one test body, such as the invalid registration inputs.
- **Boundary value analysis:** for example password length (7, 8, 128, 129) and pass mark (2 and 3 correct of 5).
- **Equivalence partitioning:** one test for each kind of invalid input.
- **Failure testing:** lost connection, server errors, an ended session, double clicks and two open tabs.
- **Mocking:** `page.route` replaces server replies, and `page.clock` moves time and the computer's clock.
- **Accessibility:** every page is scanned with axe against WCAG 2.2 AA rules, in light and dark mode.

API, server and accessibility tests do not depend on the browser, so they run once, in Chromium.

## Known limits

- The automatic accessibility scan finds many problems, but not all. It does not replace a manual check
  with a keyboard and a screen reader.
- WebKit is Safari's engine, but it is not the Safari app itself.
- No web page can stop a second phone or a photo of the screen, and a student with technical skills can switch off
  the full screen and copy rules in the browser. The server's rules (time, score, answers) cannot be switched off.
- Anyone can register, so a student could make a second account to see the questions. Set a closing time: it keeps
  the correct answers hidden until everyone has finished.
- Rate limits are kept in memory, so they start again when the portal restarts.
- The GitHub workflow runs on every push. It uses Linux, so small differences to Windows can appear there first.
