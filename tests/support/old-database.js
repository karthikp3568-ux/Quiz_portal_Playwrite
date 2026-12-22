// Builds a database the way version 2.0 of the portal left it, with real rows in it.
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const OLD_SCHEMA = `
  CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('student', 'teacher')), salt BLOB NOT NULL, hash BLOB NOT NULL);
  CREATE TABLE sessions (token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
  CREATE TABLE quizzes (id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL, pass_percent INTEGER NOT NULL, max_attempts INTEGER NOT NULL,
    shuffle INTEGER NOT NULL, published INTEGER NOT NULL, questions TEXT NOT NULL);
  CREATE TABLE attempts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    quiz_id TEXT NOT NULL, started_at INTEGER NOT NULL, deadline INTEGER NOT NULL, submitted_at INTEGER,
    auto_submitted INTEGER NOT NULL DEFAULT 0, paper TEXT NOT NULL, answers TEXT NOT NULL DEFAULT '{}',
    marked TEXT NOT NULL DEFAULT '[]');
  CREATE INDEX attempts_by_user ON attempts (user_id, quiz_id);
  CREATE INDEX attempts_by_quiz ON attempts (quiz_id);
  CREATE INDEX open_attempts ON attempts (deadline) WHERE submitted_at IS NULL;
  PRAGMA user_version = 1;
`;

const student = { name: 'Old Student', email: 'old.student@quiz.test', password: 'Old-Passw0rd' };
const questions = [
  { id: 'q1', type: 'single', text: 'Pick b', options: ['a', 'b'], answer: 1, explanation: '' },
  { id: 'q2', type: 'text', text: 'Say yes', answer: ['yes'], explanation: '' },
];
const quiz = { id: 'old-quiz', title: 'Old quiz', questions };

// A submitted exam of the quiz, and one of a quiz that was deleted when that was still allowed.
function buildOldDatabase(file) {
  const db = new DatabaseSync(file);
  db.exec(OLD_SCHEMA);
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(student.password, salt, 32);
  db.prepare("INSERT INTO users VALUES ('old-student', ?, ?, 'student', ?, ?)").run(
    student.name,
    student.email,
    salt,
    hash
  );
  db.prepare("INSERT INTO quizzes VALUES (?, ?, 'From 2.0', 10, 50, 1, 0, 1, ?)").run(
    quiz.id,
    quiz.title,
    JSON.stringify(questions)
  );
  const paper = JSON.stringify({ title: quiz.title, passPercent: 50, questions });
  const addAttempt = db.prepare(
    "INSERT INTO attempts (id, user_id, quiz_id, started_at, deadline, submitted_at, paper, answers) VALUES (?, 'old-student', ?, 1, 2, 2, ?, ?)"
  );
  addAttempt.run('old-attempt', quiz.id, paper, JSON.stringify({ q1: 1, q2: 'Yes' }));
  addAttempt.run('deleted-quiz-attempt', 'deleted-quiz', paper, '{}');
  db.close();
}

module.exports = { buildOldDatabase, student, quiz };
