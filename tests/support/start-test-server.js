// Starts the portal for the tests with a new, empty database.
const fs = require('node:fs');
const { TEST_DB } = require('./test-db-path');

for (const suffix of ['', '-wal', '-shm']) fs.rmSync(TEST_DB + suffix, { force: true });

process.env.DB_FILE = TEST_DB;
// Every test registers its own student from the same address, which the normal limit would block.
process.env.RATE_LIMIT_MAX = '100000';

require('../../app/server');
