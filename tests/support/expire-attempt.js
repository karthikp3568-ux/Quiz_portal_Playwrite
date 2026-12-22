// Moves an exam's deadline into the past, as if its time had run out on the server.
// Done in the test database, so the portal needs no special "test mode".
const { DatabaseSync } = require('node:sqlite');
const { TEST_DB } = require('./test-db-path');

function expireAttempt(attemptId) {
  const db = new DatabaseSync(TEST_DB);
  db.exec('PRAGMA busy_timeout = 5000');
  const { changes } = db
    .prepare('UPDATE attempts SET deadline = ? WHERE id = ?')
    .run(Date.now() - 1000, attemptId);
  db.close();
  if (changes !== 1) throw new Error(`Attempt ${attemptId} was not found in the test database`);
}

module.exports = { expireAttempt };
