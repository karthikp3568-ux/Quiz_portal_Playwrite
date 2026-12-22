// Deletes the local database, so the next start begins with the sample quizzes again.
// Stop the portal before running this.
const fs = require('node:fs');
const path = require('node:path');

const file = process.env.DB_FILE || path.join(__dirname, 'data', 'portal.db');
try {
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(file + suffix, { force: true });
  console.log('Database deleted. Run "npm start" to create a new one.');
} catch (err) {
  if (err.code !== 'EBUSY' && err.code !== 'EPERM') throw err;
  console.error('The database is in use. Stop the portal first, then try again.');
  process.exitCode = 1;
}
