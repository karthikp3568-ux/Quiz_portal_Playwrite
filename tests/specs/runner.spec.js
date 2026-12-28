// The "Run tests" page: a teacher starts Playwright from the portal and watches each result arrive.
// TC-RUN-03 really runs the unit tests: Playwright inside Playwright, with its own test portal.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { test, expect, loginAsTeacher } = require('../support/fixtures');

// The portal runs one set of tests at a time, so these tests take turns.
test.describe.configure({ mode: 'serial' });

const runPanel = (page, name) => page.getByRole('region', { name });
const card = (page, name) =>
  page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });

test('TC-RUN-01 only a teacher can open the page and start tests', async ({ signedIn, page, playwright }) => {
  await page.goto('/test-runner.html');
  await expect(page).toHaveURL(/dashboard\.html/);
  expect((await page.request.get('/api/test-runs/types')).status()).toBe(403);
  expect((await page.request.post('/api/test-runs', { data: { type: 'unit' } })).status()).toBe(403);

  const report = await page.request.get('/playwright-report/', { maxRedirects: 0 });
  expect(report.status()).toBe(302);

  const signedOut = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  expect((await signedOut.post('/api/test-runs', { data: { type: 'unit' } })).status()).toBe(401);
  await signedOut.dispose();
});

test('TC-RUN-02 every kind of testing shows its Playwright command and its number of tests', async ({
  page,
}) => {
  await loginAsTeacher(page.request);
  await page.goto('/test-runner.html');
  // The page asks Playwright for the list of tests first, which takes a few seconds.
  await expect(page.getByRole('heading', { name: 'Levels of testing' })).toBeVisible({ timeout: 30_000 });
  for (const group of ['Types of testing', 'White-box and black-box techniques']) {
    await expect(page.getByRole('heading', { name: group })).toBeVisible();
  }
  const smoke = card(page, 'Smoke testing');
  await expect(smoke).toContainText('8 tests · Chromium');
  await expect(smoke.getByRole('code')).toHaveText('npx playwright test --project=chromium --grep "@smoke"');
  await expect(card(page, 'Cross-browser testing')).toContainText('Chromium, Firefox, WebKit, Phone screen');
  // Exploratory testing needs a person: there is nothing to run.
  await expect(card(page, 'Exploratory testing').getByRole('button', { name: /^Run/ })).toHaveCount(0);
  // Each card says what kind of test it is, when it is used and gives an example.
  await expect(smoke).toContainText('Black-box');
  await smoke.getByText('About this test').click();
  await expect(smoke.getByText('First, after every new build.')).toBeVisible();
  await expect(smoke).toContainText('TC-LOGIN-01');
});

test('TC-RUN-03 a teacher runs the unit tests and sees every result and the code coverage', async ({
  page,
}) => {
  test.slow();
  await loginAsTeacher(page.request);
  await page.goto('/test-runner.html');
  await page.getByRole('button', { name: 'Run Unit testing' }).click();

  const panel = runPanel(page, 'Unit testing');
  await expect(panel.getByTestId('run-status')).toHaveText('Running');
  await expect(panel.getByRole('code')).toHaveText('npx playwright test --project=unit');
  await expect(panel).toContainText('White-box');
  await expect(panel).toContainText('Example in this portal');
  await expect(page.getByRole('button', { name: 'Run Smoke testing' })).toBeDisabled();
  await expect(panel.getByTestId('run-status')).toHaveText('All passed', { timeout: 60_000 });

  const finished = (await panel.getByRole('status').textContent()).match(/^(\d+) of (\d+) tests finished/);
  expect(finished[1]).toBe(finished[2]);
  await expect(panel.getByRole('list', { name: 'Test results' }).getByRole('listitem')).toHaveCount(
    Number(finished[1])
  );
  await expect(panel.getByRole('heading', { name: 'Code coverage of app/quiz.js' })).toBeVisible();
  await expect(panel).toContainText(/Lines run: \d+ of \d+ \(\d+%\)/);
  await expect(panel.getByRole('link', { name: 'Open the Playwright report' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Run Smoke testing' })).toBeEnabled();
});

test('TC-RUN-04 one run at a time, a run can be stopped, and unknown kinds are refused', async ({ page }) => {
  await loginAsTeacher(page.request);
  const start = (type) => page.request.post('/api/test-runs', { data: { type } });
  expect((await start('no-such-kind')).status()).toBe(400);
  expect((await start('exploratory')).status()).toBe(400); // done by people
  expect((await start('unit')).status()).toBe(201);
  expect((await start('smoke')).status()).toBe(409);

  await page.goto('/test-runner.html');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(runPanel(page, 'Unit testing').getByTestId('run-status')).toHaveText('Stopped', {
    timeout: 20_000,
  });
  expect((await (await page.request.get('/api/test-runs/current')).json()).status).toBe('stopped');
});

test('TC-RUN-05 a run that fails is shown as failed, with the reason', async ({ page }) => {
  // Another program holds the port that the run needs for its own portal, so Playwright stops with an error.
  const port = Number(new URL(test.info().project.use.baseURL).port) + 200;
  const other = http.createServer((req, res) => res.end()).listen(port);
  try {
    await loginAsTeacher(page.request);
    await page.goto('/test-runner.html');
    await page.getByRole('button', { name: 'Run Unit testing' }).click();
    const panel = runPanel(page, 'Unit testing');
    await expect(panel.getByTestId('run-status')).toHaveText('Some failed', { timeout: 30_000 });
    await expect(panel).toContainText('is already used');
  } finally {
    other.close();
  }
});

// The technique buttons choose their tests from docs/TEST_CASES.md, so a missing row would hide a test.
test('TC-RUN-06 every test is listed in docs/TEST_CASES.md, and every row there has a test', async () => {
  const root = path.join(__dirname, '../..');
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  const files = ['tests/specs', 'tests/unit'].flatMap((folder) =>
    fs.readdirSync(path.join(root, folder)).map((file) => `${folder}/${file}`)
  );
  const inTests = files.flatMap((file) => read(file).match(/(?<=['"`])TC-[A-Z0-9]+-\d+/g) ?? []);
  const inDocument = read('docs/TEST_CASES.md').match(/(?<=^\| )TC-[A-Z0-9]+-\d+/gm);
  expect(inDocument.toSorted()).toEqual([...new Set(inTests)].toSorted());
});
