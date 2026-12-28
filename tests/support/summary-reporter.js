// A small Playwright reporter. "npm test" adds it to the normal ones, and it saves the results for the
// portal's page "How this portal is tested" (app/public/testing.html).
const fs = require('node:fs');
const path = require('node:path');

const SUMMARY_FILE = path.join(__dirname, '../../app/public/test-summary.json');

// Spec files whose name is not a good title. The others use their own name: "login.spec.js" is "Login".
const FEATURES = {
  api: 'API rules',
  marking: 'Unit tests: marking rules',
  pasting: 'Unit tests: pasted questions',
  runner: 'Run tests page',
  exam: 'Taking an exam',
  register: 'Registration',
  report: 'Test report page',
  result: 'Results',
  teacher: 'Teacher panel',
  theme: 'Dark mode',
  timer: 'Exam timer',
  workflow: 'Teacher and student together',
};

const RESULTS = { expected: 'passed', unexpected: 'failed', flaky: 'flaky', skipped: 'skipped' };

function featureOf(test) {
  const name = path.basename(test.location.file, '.spec.js');
  return FEATURES[name] ?? name[0].toUpperCase() + name.slice(1);
}

class SummaryReporter {
  // "npm test -- login" has an extra argument and runs only a part of the tests. The "Run tests" page
  // runs everything with other arguments, so it says so with FULL_TEST_RUN. Tests pass their own args.
  constructor({ file = SUMMARY_FILE, args } = {}) {
    this.file = file;
    this.isFullRun = args
      ? args.length === 2 // "test" and "--add-reporter=..."
      : process.env.FULL_TEST_RUN === '1' || process.argv.slice(2).length === 2;
  }

  onBegin(config, suite) {
    this.suite = suite;
  }

  onEnd({ startTime, duration }) {
    const tests = this.suite.allTests();
    const stoppedEarly = tests.length === 0 || tests.some((test) => test.results.length === 0);
    if (!this.isFullRun || stoppedEarly) return;

    const features = {}; // feature -> test title -> browser -> result
    for (const test of tests) {
      const cases = (features[featureOf(test)] ??= {});
      const results = (cases[test.title] ??= {});
      results[test.parent.project().name] = RESULTS[test.outcome()];
    }
    const summary = {
      startedAt: startTime.toISOString(),
      seconds: Math.round(duration / 1000),
      features: Object.entries(features).map(([name, cases]) => ({
        name,
        cases: Object.entries(cases).map(([title, results]) => ({ title, results })),
      })),
    };
    fs.writeFileSync(this.file, JSON.stringify(summary, null, 2));
  }
}

module.exports = SummaryReporter;
