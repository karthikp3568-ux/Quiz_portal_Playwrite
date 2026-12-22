// The page "How this portal is tested" and the reporter that saves its data.
const fs = require('node:fs');
const { AxeBuilder } = require('@axe-core/playwright');
const { test, expect } = require('../support/fixtures');
const SummaryReporter = require('../support/summary-reporter');

// The same data is used in both directions: the reporter must write it, and the page must show it.
const summary = {
  startedAt: '2026-01-15T10:30:00.000Z',
  seconds: 185,
  features: [
    {
      name: 'Login',
      cases: [
        {
          title: 'TC-LOGIN-01 valid credentials open the dashboard',
          results: { chromium: 'passed', firefox: 'passed' },
        },
        {
          title: 'TC-LOGIN-02 wrong password is rejected',
          results: { chromium: 'passed', firefox: 'failed' },
        },
      ],
    },
    { name: 'API rules', cases: [{ title: 'TC-API-01 <b>signed out</b>', results: { chromium: 'passed' } }] },
  ],
};

const showSummary = (page, reply) => page.route('**/test-summary.json', (route) => route.fulfill(reply));

test.describe('Test report page', () => {
  test('TC-REPORT-01 a visitor can open it from the login page', async ({ loginPage, page }) => {
    await loginPage.open();
    await page.getByRole('link', { name: 'How this portal is tested' }).click();

    await expect(page).toHaveURL('/testing.html');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('How this portal is tested');
  });

  test('TC-REPORT-02 it shows the totals and the results by browser', async ({ page }) => {
    await showSummary(page, { json: summary });
    await page.goto('/testing.html');

    await expect.soft(page.getByTestId('cases')).toHaveText('3');
    await expect.soft(page.getByTestId('runs')).toHaveText('5');
    await expect.soft(page.getByTestId('passed')).toHaveText('4');
    await expect.soft(page.getByTestId('failed')).toHaveText('1');
    await expect.soft(page.getByTestId('time')).toHaveText('3 min 5 s');
    // An aria snapshot compares a part of the page the way a screen reader reads it.
    await expect(page.getByRole('table', { name: 'Results by browser' })).toMatchAriaSnapshot(`
      - table "Results by browser":
        - rowgroup:
          - row "Browser Tests Passed Failed"
        - rowgroup:
          - row "Chromium 3 3 0"
          - row "Firefox 2 1 1"
    `);
  });

  test('TC-REPORT-03 each feature lists its test cases, and failures are open', async ({ page }) => {
    await showSummary(page, { json: summary });
    await page.goto('/testing.html');

    const login = page.getByRole('table', { name: 'Test cases: Login' });
    await expect(login.getByRole('row', { name: 'TC-LOGIN-01' })).toContainText('Passed');
    await expect(login.getByRole('row', { name: 'TC-LOGIN-02' })).toContainText('Failed (Firefox)');

    const api = page.getByRole('table', { name: 'Test cases: API rules' });
    await expect(api).toBeHidden();
    await page.getByText('API rules: 1 test case, 1 of 1 test passed').click();
    // HTML in a title is shown as text.
    await expect(api).toContainText('TC-API-01 <b>signed out</b>');
  });

  test('TC-REPORT-04 before the first full run it says so', async ({ page }) => {
    await showSummary(page, { status: 404 });
    await page.goto('/testing.html');

    await expect(page.getByRole('status')).toContainText('No full test run yet.');
    await expect(page.getByTestId('runs')).toBeHidden();
    await expect(page.getByRole('heading', { name: 'What Playwright does here' })).toBeVisible();
  });

  const screens = [
    { id: 'TC-REPORT-05', width: 1280, colorScheme: 'light' },
    { id: 'TC-REPORT-06', width: 360, colorScheme: 'dark' },
  ];
  for (const { id, width, colorScheme } of screens) {
    test(`${id} it fits ${width} pixels in ${colorScheme} mode and is accessible`, async ({ page }) => {
      await showSummary(page, { json: summary });
      await page.setViewportSize({ width, height: 740 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/testing.html');
      await expect(page.getByTestId('runs')).toHaveText('5');

      const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(pageWidth).toBeLessThanOrEqual(width);
      const rules = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
      const { violations } = await new AxeBuilder({ page }).withTags(rules).analyze();
      expect(violations.map(({ id: rule, nodes }) => `${rule}: ${nodes.map((n) => n.target)}`)).toEqual([]);
    });
  }
});

test.describe('Summary reporter', () => {
  const FULL_RUN = ['test', '--add-reporter=./tests/support/summary-reporter.js'];
  const OUTCOMES = { passed: 'expected', failed: 'unexpected' };

  // Stand-ins for Playwright's own test objects, with only the parts the reporter reads.
  const specFiles = { Login: 'login.spec.js', 'API rules': 'api.spec.js' };
  const finishedTests = summary.features.flatMap(({ name, cases }) =>
    cases.flatMap(({ title, results }) =>
      Object.entries(results).map(([browser, result]) => ({
        title,
        location: { file: `/tests/specs/${specFiles[name]}` },
        parent: { project: () => ({ name: browser }) },
        outcome: () => OUTCOMES[result],
        results: [{}],
      }))
    )
  );

  function report({ file, args = FULL_RUN, tests = finishedTests }) {
    const reporter = new SummaryReporter({ file, args });
    reporter.onBegin({}, { allTests: () => tests });
    reporter.onEnd({ startTime: new Date(summary.startedAt), duration: summary.seconds * 1000 });
  }

  test('TC-REPORT-07 a full run is saved for the page', () => {
    const file = test.info().outputPath('summary.json');
    report({ file });

    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(summary);
  });

  const unfinished = { ...finishedTests[0], results: [], outcome: () => 'skipped' };
  const incompleteRuns = [
    { id: 'TC-REPORT-08', name: 'a run of only some tests', run: { args: [...FULL_RUN, 'login'] } },
    { id: 'TC-REPORT-09', name: 'a run that stopped early', run: { tests: [...finishedTests, unfinished] } },
  ];
  for (const { id, name, run } of incompleteRuns) {
    test(`${id} ${name} does not replace the last full result`, () => {
      const file = test.info().outputPath('summary.json');
      fs.writeFileSync(file, 'last full result');
      report({ file, ...run });

      expect(fs.readFileSync(file, 'utf8')).toBe('last full result');
    });
  }
});
