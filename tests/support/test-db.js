// Reads or changes the test database directly, for states a test cannot wait for, such as an
// old session. Done in the database, so the portal needs no special "test mode".
const { DatabaseSync } = require('node:sqlite');
const { TEST_DB } = require('./test-db-path');

function sql(text, ...params) {
  const db = new DatabaseSync(TEST_DB);
  db.exec('PRAGMA busy_timeout = 5000');
  try {
    return db.prepare(text).all(...params);
  } finally {
    db.close();
  }
}

module.exports = { sql };
