const path = require('node:path');

// One database per test port, so a run started from the "Run tests" page and "npm test" do not share one.
const port = process.env.TEST_PORT ?? '3100';

module.exports = { TEST_DB: path.join(__dirname, `../../app/data/test-${port}.db`) };
