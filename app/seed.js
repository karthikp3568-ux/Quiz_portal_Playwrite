// Fills a new database with sample quizzes and creates the accounts the portal needs.
const crypto = require('node:crypto');
const db = require('./db');
const { createUser } = require('./auth');
const sampleQuizzes = require('./data/quizzes.json');

// One-click demo sign-in is for trying the portal. It never exists in production.
const DEMO_ENABLED = process.env.NODE_ENV !== 'production';
const NO_PASSWORD = { error: 'Demo accounts have no password.' };

const demoAccounts = {
  student: { name: 'Quick Tester', email: 'demo.student@quiz.test', role: 'student' },
  teacher: { name: 'Demo Teacher', email: 'demo.teacher@quiz.test', role: 'teacher' },
};

async function seed() {
  if (db.isNew) sampleQuizzes.forEach(db.quizzes.create);

  if (DEMO_ENABLED) {
    for (const account of Object.values(demoAccounts)) {
      if (db.users.byEmail(account.email)) continue;
      // The password is random and not kept: demo accounts open only with the demo buttons.
      await createUser({ ...account, password: crypto.randomUUID() });
    }
  }

  // A real teacher account, set with environment variables.
  const { TEACHER_EMAIL, TEACHER_PASSWORD, TEACHER_NAME = 'Teacher' } = process.env;
  if (TEACHER_EMAIL && TEACHER_PASSWORD) {
    const email = TEACHER_EMAIL.trim().toLowerCase();
    if (!db.users.byEmail(email)) {
      await createUser({ name: TEACHER_NAME, email, password: TEACHER_PASSWORD, role: 'teacher' });
    }
  }
}

const demoUser = (role) =>
  DEMO_ENABLED && Object.hasOwn(demoAccounts, role) ? db.users.byEmail(demoAccounts[role].email) : null;

const isDemo = (user) => DEMO_ENABLED && Object.values(demoAccounts).some((a) => a.email === user.email);

module.exports = { seed, demoUser, isDemo, DEMO_ENABLED, NO_PASSWORD };
