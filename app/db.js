// Database access. Everything is stored in one SQLite file, so data survives a restart.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'data', 'portal.db');
const db = new DatabaseSync(DB_FILE);

// Runs "run" as one transaction: all of its changes are saved, or none.
function transaction(run) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// The tables as the first version of the portal made them. Later columns are added below.
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('student', 'teacher')),
    salt BLOB NOT NULL,
    hash BLOB NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS quizzes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL,
    pass_percent INTEGER NOT NULL,
    max_attempts INTEGER NOT NULL,
    shuffle INTEGER NOT NULL,
    published INTEGER NOT NULL,
    questions TEXT NOT NULL
  );

  -- "paper" is a copy of the quiz as this student got it. Editing or deleting
  -- the quiz later never changes an exam that has already started.
  CREATE TABLE IF NOT EXISTS attempts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    quiz_id TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    deadline INTEGER NOT NULL,
    submitted_at INTEGER,
    auto_submitted INTEGER NOT NULL DEFAULT 0,
    paper TEXT NOT NULL,
    answers TEXT NOT NULL DEFAULT '{}',
    marked TEXT NOT NULL DEFAULT '[]'
  );
  CREATE INDEX IF NOT EXISTS attempts_by_user ON attempts (user_id, quiz_id);
  CREATE INDEX IF NOT EXISTS attempts_by_quiz ON attempts (quiz_id);
  CREATE INDEX IF NOT EXISTS open_attempts ON attempts (deadline) WHERE submitted_at IS NULL;

  -- Tries a teacher gave one student on top of the quiz's limit.
  CREATE TABLE IF NOT EXISTS extra_attempts (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    count INTEGER NOT NULL,
    PRIMARY KEY (user_id, quiz_id)
  );
`);

// PRAGMA user_version counts the upgrades a database has had. A new database gets the
// same upgrades as an old one, so both end up with the same tables.
const isNew = transaction(() => {
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (version < 2) {
    db.exec(`
      ALTER TABLE quizzes ADD COLUMN opens_at INTEGER;
      ALTER TABLE quizzes ADD COLUMN closes_at INTEGER;
      ALTER TABLE quizzes ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
      PRAGMA user_version = 2;
    `);
  }
  if (version < 3) {
    // How often the student left the exam page and came back.
    db.exec(`
      ALTER TABLE attempts ADD COLUMN times_left INTEGER NOT NULL DEFAULT 0;
      PRAGMA user_version = 3;
    `);
  }
  return version === 0;
});

// Prepares a statement once and reuses it.
const statements = new Map();
function sql(text) {
  if (!statements.has(text)) statements.set(text, db.prepare(text));
  return statements.get(text);
}

const toQuiz = (row) =>
  row && {
    id: row.id,
    title: row.title,
    description: row.description,
    durationMinutes: row.duration_minutes,
    passPercent: row.pass_percent,
    maxAttempts: row.max_attempts,
    shuffle: Boolean(row.shuffle),
    published: Boolean(row.published),
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    version: row.version,
    questions: JSON.parse(row.questions),
  };

const fromQuiz = (quiz) => ({
  id: quiz.id,
  title: quiz.title,
  description: quiz.description,
  duration: quiz.durationMinutes,
  pass: quiz.passPercent,
  max: quiz.maxAttempts,
  shuffle: Number(quiz.shuffle),
  published: Number(quiz.published),
  opens: quiz.opensAt ?? null,
  closes: quiz.closesAt ?? null,
  questions: JSON.stringify(quiz.questions),
});

// A teacher's attempt is a preview: it never counts as a student's result.
const toAttempt = (row) =>
  row && {
    id: row.id,
    userId: row.user_id,
    quizId: row.quiz_id,
    startedAt: row.started_at,
    deadline: row.deadline,
    submittedAt: row.submitted_at,
    autoSubmitted: Boolean(row.auto_submitted),
    paper: JSON.parse(row.paper),
    answers: JSON.parse(row.answers),
    marked: JSON.parse(row.marked),
    timesLeft: row.times_left,
    studentName: row.student_name,
    studentEmail: row.student_email,
    preview: row.student_role === 'teacher',
  };

const ATTEMPTS = `SELECT attempts.*, users.name AS student_name, users.email AS student_email,
  users.role AS student_role FROM attempts JOIN users ON users.id = attempts.user_id`;

const users = {
  create: ({ id, name, email, role, salt, hash }) =>
    sql('INSERT INTO users (id, name, email, role, salt, hash) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      name,
      email,
      role,
      salt,
      hash
    ),
  byEmail: (email) => sql('SELECT * FROM users WHERE email = ?').get(email),
  student: (id) => sql("SELECT * FROM users WHERE id = ? AND role = 'student'").get(id),
  students: () => sql("SELECT * FROM users WHERE role = 'student' ORDER BY name COLLATE NOCASE, email").all(),
  setPassword: (id, salt, hash) =>
    sql('UPDATE users SET salt = ?, hash = ? WHERE id = ?').run(salt, hash, id),
};

const sessions = {
  create: (tokenHash, userId, expiresAt) =>
    sql('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
      tokenHash,
      userId,
      expiresAt
    ),
  user: (tokenHash) =>
    sql(
      `SELECT users.id, users.name, users.email, users.role, sessions.expires_at AS expiresAt
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE token_hash = ? AND expires_at > ?`
    ).get(tokenHash, Date.now()) ?? null,
  extend: (tokenHash, expiresAt) =>
    sql('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(expiresAt, tokenHash),
  remove: (tokenHash) => sql('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash),
  // Signs a user out everywhere, except in the session with the hash "keep".
  removeOthers: (userId, keep) =>
    sql('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(userId, keep),
  removeExpired: () => sql('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now()),
};

const quizzes = {
  all: () => sql('SELECT * FROM quizzes ORDER BY rowid').all().map(toQuiz),
  byId: (id) => toQuiz(sql('SELECT * FROM quizzes WHERE id = ?').get(id)),
  // Both return the quiz as saved. Every change raises its version by one.
  create: (quiz) =>
    toQuiz(
      sql(
        `INSERT INTO quizzes (id, title, description, duration_minutes, pass_percent, max_attempts,
         shuffle, published, opens_at, closes_at, questions) VALUES
         (:id, :title, :description, :duration, :pass, :max, :shuffle, :published, :opens, :closes, :questions)
         RETURNING *`
      ).get(fromQuiz(quiz))
    ),
  update: (quiz) =>
    toQuiz(
      sql(
        `UPDATE quizzes SET title = :title, description = :description, duration_minutes = :duration,
         pass_percent = :pass, max_attempts = :max, shuffle = :shuffle, published = :published,
         opens_at = :opens, closes_at = :closes, questions = :questions, version = version + 1
         WHERE id = :id RETURNING *`
      ).get(fromQuiz(quiz))
    ),
  // Removes the quiz with the teachers' previews of it. Students' attempts are never removed.
  remove: (id) =>
    transaction(() => {
      sql(
        `DELETE FROM attempts WHERE quiz_id = ? AND user_id IN (SELECT id FROM users WHERE role = 'teacher')`
      ).run(id);
      sql('DELETE FROM quizzes WHERE id = ?').run(id);
    }),
};

const attempts = {
  create: ({ id, userId, quizId, startedAt, deadline, paper }) =>
    sql(
      'INSERT INTO attempts (id, user_id, quiz_id, started_at, deadline, paper) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, userId, quizId, startedAt, deadline, JSON.stringify(paper)),
  byId: (id) => toAttempt(sql(`${ATTEMPTS} WHERE attempts.id = ?`).get(id)),
  // Oldest first.
  ofUser: (userId) =>
    sql(`${ATTEMPTS} WHERE user_id = ? ORDER BY started_at, attempts.rowid`).all(userId).map(toAttempt),
  // Every student's attempts at one quiz, running ones too. Newest submission first.
  ofQuiz: (quizId) =>
    sql(
      `${ATTEMPTS} WHERE quiz_id = ? AND users.role = 'student'
       ORDER BY submitted_at IS NULL, submitted_at DESC, started_at DESC`
    )
      .all(quizId)
      .map(toAttempt),
  submittedByStudents: () =>
    sql(`${ATTEMPTS} WHERE submitted_at IS NOT NULL AND users.role = 'student'`).all().map(toAttempt),
  // True while the user is in the middle of an exam.
  isWriting: (userId) =>
    Boolean(
      sql('SELECT 1 FROM attempts WHERE user_id = ? AND submitted_at IS NULL AND deadline > ? LIMIT 1').get(
        userId,
        Date.now()
      )
    ),
  studentsTook: (quizId) =>
    Boolean(
      sql(
        `SELECT 1 FROM attempts JOIN users ON users.id = attempts.user_id
         WHERE quiz_id = ? AND users.role = 'student' LIMIT 1`
      ).get(quizId)
    ),
  removeOfUser: (userId, quizId) =>
    sql('DELETE FROM attempts WHERE user_id = ? AND quiz_id = ?').run(userId, quizId),
  saveAnswers: (id, answers) =>
    sql('UPDATE attempts SET answers = ? WHERE id = ?').run(JSON.stringify(answers), id),
  saveMarked: (id, marked) =>
    sql('UPDATE attempts SET marked = ? WHERE id = ?').run(JSON.stringify(marked), id),
  // Counts one more return to the exam page, and gives the new number.
  addTimeLeft: (id) =>
    sql('UPDATE attempts SET times_left = times_left + 1 WHERE id = ? RETURNING times_left').get(id)
      .times_left,
  // Moves the end of every running exam of a student. Returns how many there were.
  addTime: (quizId, ms) =>
    sql(
      `UPDATE attempts SET deadline = deadline + ?
       WHERE quiz_id = ? AND submitted_at IS NULL AND user_id IN (SELECT id FROM users WHERE role = 'student')`
    ).run(ms, quizId).changes,
  savePapers: (list) =>
    transaction(() => {
      for (const { id, paper } of list) {
        sql('UPDATE attempts SET paper = ? WHERE id = ?').run(JSON.stringify(paper), id);
      }
    }),
  submit: (id, timeRanOut) =>
    sql('UPDATE attempts SET submitted_at = ?, auto_submitted = ? WHERE id = ?').run(
      Date.now(),
      Number(timeRanOut),
      id
    ),
  // Closes every exam past its deadline, with the answers saved so far.
  closeExpired: () =>
    sql(
      `UPDATE attempts SET submitted_at = deadline, auto_submitted = 1
       WHERE submitted_at IS NULL AND deadline <= ?`
    ).run(Date.now()),
};

const extraAttempts = {
  count: (userId, quizId) =>
    sql('SELECT count FROM extra_attempts WHERE user_id = ? AND quiz_id = ?').get(userId, quizId)?.count ?? 0,
  set: (userId, quizId, count) =>
    sql(
      `INSERT INTO extra_attempts (user_id, quiz_id, count) VALUES (?, ?, ?)
       ON CONFLICT (user_id, quiz_id) DO UPDATE SET count = excluded.count`
    ).run(userId, quizId, count),
};

module.exports = { isNew, users, sessions, quizzes, attempts, extraAttempts };
