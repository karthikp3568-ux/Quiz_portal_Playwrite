// The live demo: a few tests in a visible, slowed-down browser, one after another. Run "npm run demo".
const { defineConfig } = require('@playwright/test');
const config = require('./playwright.config');

module.exports = defineConfig({
  ...config,
  grep: /@demo/,
  workers: 1,
  reporter: 'list',
  use: { ...config.use, pauseAtEnd: 2500, launchOptions: { slowMo: 600 } },
  projects: config.projects.filter((project) => project.name === 'chromium'),
});
