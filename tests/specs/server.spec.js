// These tests run their own copy of the portal, to restart it or change its settings.
const { DatabaseSync } = require('node:sqlite');
const { test, expect, registerByApi, loginByApi, loginAsTeacher } = require('../support/fixtures');
const { newStudent, testingQuiz } = require('../support/test-data');
const { spawnPortal } = require('../support/spawn-portal');
const { buildOldDatabase, student: oldStudent, quiz: oldQuiz } = require('../support/old-database');

const PORT = Number(process.env.TEST_PORT ?? 3100) + 10; // next to the main test portal

test('TC-SRV-01 accounts, sessions and answers survive a restart', async ({ playwright }, testInfo) => {
  const settings = { port: PORT, dbFile: testInfo.outputPath('restart.db') };
  let portal = await spawnPortal(settings);
  const client = await playwright.request.newContext({ baseURL: portal.url });
  try {
    const student = newStudent();
    const [question] = testingQuiz.questions;
    const start = () => client.post(`/api/quizzes/${testingQuiz.id}/start`, { data: {} });
    await registerByApi(client, student);
    await loginByApi(client, student);
    const { attemptId } = await (await start()).json();
    const data = { questionId: question.id, answer: question.answer };
    await client.put(`/api/attempts/${attemptId}/answers`, { data });

    await portal.stop();
    portal = await spawnPortal(settings);

    const resumed = await (await start()).json();
    expect(resumed.attemptId).toBe(attemptId);
    expect(resumed.answers).toEqual({ [question.id]: question.answer });
  } finally {
    await client.dispose();
    await portal.stop();
  }
});

test('TC-SRV-02 production has secure cookies, its own teacher and no demo accounts', async ({
  playwright,
}, testInfo) => {
  const teacher = { email: 'head@school.test', password: 'Teacher-Pass-1' };
  const portal = await spawnPortal({
    port: PORT + 1,
    dbFile: testInfo.outputPath('production.db'),
    env: {
      NODE_ENV: 'production',
      TEACHER_EMAIL: teacher.email,
      TEACHER_PASSWORD: teacher.password,
    },
  });
  const client = await playwright.request.newContext({ baseURL: portal.url });
  try {
    expect(await (await client.get('/api/config')).json()).toEqual({ demo: false });
    const demo = await client.post('/api/demo-login', { data: { role: 'teacher' } });
    expect(demo.status()).toBe(404);

    const login = await client.post('/api/login', { data: teacher });
    expect((await login.json()).role).toBe('teacher');
    const cookie = login.headers()['set-cookie'];
    // The "Run tests" page starts programs, so it does not exist on a live server.
    expect((await client.get('/api/test-runs/types')).status()).toBe(404);
    for (const flag of ['Secure', 'HttpOnly', 'SameSite=Lax']) expect(cookie).toContain(flag);
  } finally {
    await client.dispose();
    await portal.stop();
  }
});

test('TC-SRV-03 the sign-in limit of an address counts only wrong passwords', async ({
  playwright,
}, testInfo) => {
  const portal = await spawnPortal({
    port: PORT + 2,
    dbFile: testInfo.outputPath('limit.db'),
    env: { RATE_LIMIT_MAX: '3' },
  });
  const client = await playwright.request.newContext({ baseURL: portal.url });
  try {
    const student = newStudent();
    await registerByApi(client, student);
    const login = async (email, password) =>
      (await client.post('/api/login', { data: { email, password } })).status();
    // A school signs in from one address.
    for (let i = 0; i < 5; i += 1) expect(await login(student.email, student.password)).toBe(200);
    for (let i = 0; i < 3; i += 1) expect(await login(`nobody${i}@quiz.test`, 'Wrong-Passw0rd')).toBe(401);

    expect(await login(student.email, student.password)).toBe(429);
  } finally {
    await client.dispose();
    await portal.stop();
  }
});

test('TC-SRV-04 an old database is upgraded without losing anything', async ({ playwright }, testInfo) => {
  const dbFile = testInfo.outputPath('old.db');
  const freshFile = testInfo.outputPath('fresh.db');
  buildOldDatabase(dbFile);
  const settings = { port: PORT + 3, dbFile };
  let portal = await spawnPortal(settings);
  const client = await playwright.request.newContext({ baseURL: portal.url });
  try {
    await loginByApi(client, oldStudent);
    const history = await (await client.get('/api/attempts')).json();
    expect(history.map((a) => a.attemptId).toSorted()).toEqual(['deleted-quiz-attempt', 'old-attempt']);
    const result = await (await client.get('/api/attempts/old-attempt/result')).json();
    expect(result).toMatchObject({
      score: 2,
      percent: 100,
      quizId: oldQuiz.id,
      studentName: oldStudent.name,
    });
    const cards = await (await client.get('/api/quizzes')).json();
    expect(cards).toEqual([expect.objectContaining({ id: oldQuiz.id, status: 'completed', closesAt: null })]);

    await loginAsTeacher(client);
    const quiz = await (await client.get(`/api/teacher/quizzes/${oldQuiz.id}`)).json();
    expect(quiz).toMatchObject({
      title: oldQuiz.title,
      version: 1,
      opensAt: null,
      questions: oldQuiz.questions,
    });
    const saved = await client.put(`/api/teacher/quizzes/${oldQuiz.id}`, { data: quiz });
    expect((await saved.json()).version).toBe(2);

    // A second start must not upgrade again, and a new database ends up with the same tables.
    await portal.stop();
    portal = await spawnPortal(settings);
    await portal.stop();
    portal = await spawnPortal({ port: PORT + 3, dbFile: freshFile });
    expect(schema(dbFile)).toEqual(schema(freshFile));
  } finally {
    await client.dispose();
    await portal.stop();
  }
});

// Tables, columns, indexes and the upgrade number of a database file.
function schema(file) {
  const db = new DatabaseSync(file);
  const columns = db
    .prepare(
      `SELECT m.name AS tableName, p.name, p.type, p."notnull", p.dflt_value, p.pk FROM sqlite_master m
       JOIN pragma_table_info(m.name) p WHERE m.type = 'table' ORDER BY m.name, p.cid`
    )
    .all();
  const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' ORDER BY name").all();
  const version = db.prepare('PRAGMA user_version').get();
  db.close();
  return { columns, indexes, version };
}
