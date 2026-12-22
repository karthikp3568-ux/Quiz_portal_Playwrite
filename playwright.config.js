const { defineConfig, devices } = require('@playwright/test');

// Node 22 and 24 print a warning for their built-in SQLite. The tests do not need to repeat it.
process.env.NODE_OPTIONS = '--disable-warning=ExperimentalWarning';

const PORT = Number(process.env.TEST_PORT ?? 3100); // separate from "npm start" (3000), so both can run together

// These do not depend on the browser, so they run once, in Chromium.
const ONCE = /(api|server|accessibility|runner)\.spec\.js/;

// The "Run tests" page sets this when the teacher wants to watch: every action waits a moment.
const SLOW_MO = Number(process.env.SLOW_MO) || 0;

module.exports = defineConfig({
  testDir: './tests/specs',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 3, // more browsers at once run out of memory on a 16 GB computer and time out
  // On GitHub, "github" writes the name of a failed test on the page of the run.
  reporter: [['list'], ['html', { open: 'never' }], ...(process.env.CI ? [['github']] : [])],
  use: {
    baseURL: `http://localhost:${PORT}`,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions: { slowMo: SLOW_MO },
  },
  projects: [
    // Unit tests call the portal's code directly, with no browser (tests/unit).
    { name: 'unit', testDir: './tests/unit' },
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testIgnore: ONCE },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testIgnore: ONCE },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testIgnore: ONCE },
  ],
  // Starts a fresh portal with its own empty database, and stops it afterwards.
  webServer: {
    command: 'node tests/support/start-test-server.js',
    env: { PORT: String(PORT) },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
});
