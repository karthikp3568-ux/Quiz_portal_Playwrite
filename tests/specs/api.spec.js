// These tests call the server directly, the way a student trying to cheat could.
const { createHash } = require('node:crypto');
const { test, expect, loginByApi, registerByApi } = require('../support/fixtures');
const { testingQuiz, mixedQuiz, newQuiz, newStudent } = require('../support/test-data');
const { expireAttempt } = require('../support/expire-attempt');
const { sql } = require('../support/test-db');

const [firstQuestion] = testingQuiz.questions;

async function start(request, quizId = testingQuiz.id, data = {}) {
  const response = await request.post(`/api/quizzes/${quizId}/start`, { data });
  expect(response.status()).toBe(200);
  return response.json();
}

const answer = (request, attemptId, questionId, value) =>
  request.put(`/api/attempts/${attemptId}/answers`, { data: { questionId, answer: value } });

const submit = (request, attemptId, data = {}) => request.post(`/api/attempts/${attemptId}/submit`, { data });

const result = async (request, attemptId) => (await request.get(`/api/attempts/${attemptId}/result`)).json();

test.describe('Exam rules', () => {
  test.beforeEach(async ({ request, student }) => {
    await loginByApi(request, student);
  });

  test('TC-API-02 the correct answers are not sent during the exam', async ({ request }) => {
    const exam = await start(request, mixedQuiz.id);

    expect(exam.questions).toHaveLength(mixedQuiz.questions.length);
    for (const question of exam.questions) {
      expect(['id', 'type', 'text', 'options']).toEqual(expect.arrayContaining(Object.keys(question)));
    }
  });

  test('TC-API-03 a result is not available before the exam is submitted', async ({ request }) => {
    const { attemptId } = await start(request);

    const response = await request.get(`/api/attempts/${attemptId}/result`);
    expect(response.status()).toBe(409);
  });

  test("TC-API-04 a student cannot open another student's result", async ({ request, newStudentClient }) => {
    const { attemptId } = await start(request);
    await submit(request, attemptId);
    const url = `/api/attempts/${attemptId}/result`;
    expect((await request.get(url)).status()).toBe(200);

    const other = await newStudentClient();
    expect((await other.get(url)).status()).toBe(404);
  });

  test('TC-API-05 answers cannot be changed after submitting', async ({ request }) => {
    const { attemptId } = await start(request);
    await submit(request, attemptId);

    const change = await answer(request, attemptId, firstQuestion.id, firstQuestion.answer);
    expect(change.status()).toBe(409);
    expect((await submit(request, attemptId)).status()).toBe(409);
    expect((await result(request, attemptId)).score).toBe(0);
  });

  const [single, multiple, , text] = mixedQuiz.questions;
  const invalidAnswers = [
    { id: 'TC-API-06', name: 'an option below the range', question: single, value: -1 },
    { id: 'TC-API-07', name: 'an option above the range', question: single, value: single.options.length },
    { id: 'TC-API-08', name: 'an answer to an unknown question', question: { id: 'nope' }, value: 0 },
    { id: 'TC-API-09', name: 'a number sent as text', question: single, value: '1' },
    { id: 'TC-API-13', name: 'a decimal number', question: single, value: 1.5 },
    { id: 'TC-API-14', name: 'a list for a "choose one" question', question: single, value: [1] },
    { id: 'TC-API-15', name: 'the same option twice', question: multiple, value: [0, 0] },
    { id: 'TC-API-16', name: 'a typed answer of 201 characters', question: text, value: 'x'.repeat(201) },
  ];
  for (const { id, name, question, value } of invalidAnswers) {
    test(`${id} ${name} is rejected`, async ({ request }) => {
      const { attemptId } = await start(request, mixedQuiz.id);

      expect((await answer(request, attemptId, question.id, value)).status()).toBe(400);
    });
  }

  test('TC-API-10 clearing an answer removes it from the score', async ({ request }) => {
    const { attemptId } = await start(request);
    expect((await answer(request, attemptId, firstQuestion.id, firstQuestion.answer)).status()).toBe(204);
    expect((await answer(request, attemptId, firstQuestion.id, null)).status()).toBe(204);

    await submit(request, attemptId);
    expect((await result(request, attemptId)).score).toBe(0);
  });

  test('TC-API-11 invalid review marks are rejected', async ({ request }) => {
    const { attemptId } = await start(request);
    const url = `/api/attempts/${attemptId}/review`;

    const unknown = await request.put(url, { data: { questionId: 'nope', marked: true } });
    expect(unknown.status()).toBe(400);
    const notBoolean = await request.put(url, { data: { questionId: firstQuestion.id, marked: 'yes' } });
    expect(notBoolean.status()).toBe(400);
  });

  test('TC-API-17 a student cannot pretend that time ran out', async ({ request }) => {
    const { attemptId } = await start(request);
    await submit(request, attemptId, { auto: true });

    expect((await result(request, attemptId)).autoSubmitted).toBe(false);
  });

  test('TC-API-18 after the deadline answers are rejected and the exam is closed', async ({ request }) => {
    const { attemptId } = await start(request);
    const [first, second] = testingQuiz.questions;
    expect((await answer(request, attemptId, first.id, first.answer)).status()).toBe(204);
    expireAttempt(attemptId);

    expect((await answer(request, attemptId, second.id, second.answer)).status()).toBe(409);
    expect((await submit(request, attemptId)).status()).toBe(409);
    expect(await result(request, attemptId)).toMatchObject({ autoSubmitted: true, score: 1 });
  });

  test('TC-API-19 only the allowed number of attempts can be started', async ({ request }) => {
    const retake = { retake: true };
    const first = await start(request, mixedQuiz.id);
    expect((await start(request, mixedQuiz.id, retake)).attemptId).toBe(first.attemptId); // still open
    await submit(request, first.attemptId);

    // Opening the exam again without asking for a retake does not use up an attempt.
    const reopened = await request.post(`/api/quizzes/${mixedQuiz.id}/start`, { data: {} });
    expect(reopened.status()).toBe(409);

    const second = await start(request, mixedQuiz.id, retake);
    expect(second.attemptId).not.toBe(first.attemptId);
    await submit(request, second.attemptId);
    const third = await request.post(`/api/quizzes/${mixedQuiz.id}/start`, { data: retake });
    expect(third.status()).toBe(409);
  });

  test('TC-API-20 answers of an old attempt stay hidden during a retake', async ({ request }) => {
    const first = await start(request, mixedQuiz.id);
    await submit(request, first.attemptId);
    const second = await start(request, mixedQuiz.id, { retake: true });

    const during = await result(request, first.attemptId);
    expect(during.review.every((item) => item.correctAnswer === null && item.explanation === null)).toBe(
      true
    );
    await submit(request, second.attemptId);
    const after = await result(request, first.attemptId);
    expect(after.review[0].correctAnswer).toBe('101');
  });

  test('TC-API-21 shuffling changes the order, keeps it on resume and still grades correctly', async ({
    request,
    createQuiz,
    newStudentClient,
  }) => {
    // 20 questions in the same order for two students would be a 1 in 20! chance.
    const quiz = await createQuiz({
      shuffle: true,
      questions: Array.from({ length: 20 }, (_, i) => ({
        type: 'single',
        text: `Question ${i}`,
        options: ['right', 'wrong a', 'wrong b', 'wrong c'],
        answer: 0,
      })),
    });
    const order = (exam) => exam.questions.map((q) => q.text);
    const exam = await start(request, quiz.id);
    expect(order(exam)).not.toEqual(order(await start(await newStudentClient(), quiz.id)));
    expect((await start(request, quiz.id)).questions).toEqual(exam.questions);
    expect(new Set(exam.questions.map((q) => q.options.indexOf('right'))).size).toBeGreaterThan(1);

    for (const question of exam.questions) {
      await answer(request, exam.attemptId, question.id, question.options.indexOf('right'));
    }
    await submit(request, exam.attemptId);
    expect((await result(request, exam.attemptId)).score).toBe(20);
  });

  test('TC-API-22 editing a quiz does not change an exam that has started', async ({
    request,
    createQuiz,
    teacherClient,
  }) => {
    const quiz = await createQuiz();
    const { attemptId } = await start(request, quiz.id);
    await answer(request, attemptId, quiz.questions[0].id, 1);
    const edited = { ...quiz, questions: [{ ...quiz.questions[0], answer: 2 }] };
    expect((await teacherClient.put(`/api/teacher/quizzes/${quiz.id}`, { data: edited })).status()).toBe(200);

    await submit(request, attemptId);
    expect(await result(request, attemptId)).toMatchObject({ score: 1, total: 2 });
  });

  test('TC-API-23 the pass mark is compared before rounding', async ({ request, createQuiz }) => {
    const question = { type: 'single', text: 'Pick a', options: ['a', 'b'], answer: 0 };
    const quiz = await createQuiz({ passPercent: 67, questions: [question, question, question] });
    const { attemptId, questions } = await start(request, quiz.id);
    await answer(request, attemptId, questions[0].id, 0);
    await answer(request, attemptId, questions[1].id, 0);
    await submit(request, attemptId);

    // 2 of 3 is 66.67%: shown as 66.7%, below the pass mark.
    expect(await result(request, attemptId)).toMatchObject({ percent: 66.7, passed: false });
  });
});

test.describe('Access and request rules', () => {
  test('TC-API-01 quizzes cannot be read without signing in', { tag: '@smoke' }, async ({ request }) => {
    expect((await request.get('/api/quizzes')).status()).toBe(401);
  });

  test('TC-API-12 malformed JSON and unknown addresses get JSON errors', async ({ request, student }) => {
    const badJson = await request.post('/api/login', {
      headers: { 'Content-Type': 'application/json' },
      data: Buffer.from('{broken'),
    });
    expect(badJson.status()).toBe(400);
    expect(await badJson.json()).toEqual({ error: 'Invalid JSON.' });

    await loginByApi(request, student);
    const unknown = await request.get('/api/does-not-exist');
    expect(unknown.status()).toBe(404);
    expect(await unknown.json()).toEqual({ error: 'Not found.' });
  });

  test('TC-API-24 changes sent from another website are blocked', async ({ request, student }) => {
    const data = { email: student.email, password: student.password };
    for (const headers of [{ Origin: 'https://evil.example' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
      const response = await request.post('/api/login', { headers, data });
      expect(response.status()).toBe(403);
    }
  });

  test('TC-API-25 ten wrong passwords lock the account for a while', async ({ request, student }) => {
    const tryLogin = async (password) =>
      (await request.post('/api/login', { data: { email: student.email, password } })).status();
    for (let i = 0; i < 10; i += 1) expect(await tryLogin('WrongPassword1')).toBe(401);

    expect(await tryLogin(student.password)).toBe(429);
  });

  test('TC-API-26 a student cannot use the teacher API', async ({ request, student }) => {
    await loginByApi(request, student);

    expect((await request.get('/api/teacher/quizzes')).status()).toBe(403);
    expect((await request.get(`/api/teacher/quizzes/${testingQuiz.id}`)).status()).toBe(403);
    expect((await request.post('/api/teacher/quizzes', { data: newQuiz() })).status()).toBe(403);
    expect((await request.delete(`/api/teacher/quizzes/${testingQuiz.id}`)).status()).toBe(403);
  });

  test('TC-API-27 nobody can register as a teacher', async ({ request }) => {
    const student = newStudent();
    const response = await request.post('/api/register', {
      data: { ...student, confirmPassword: student.password, role: 'teacher' },
    });

    expect(response.status()).toBe(201);
    expect((await response.json()).role).toBe('student');
  });

  test('TC-API-28 a session stops working after signing out', async ({ request, student }) => {
    await loginByApi(request, student);
    const { cookies } = await request.storageState();
    const headers = { Cookie: `sid=${cookies.find((c) => c.name === 'sid').value}` };
    await request.post('/api/logout');

    expect((await request.get('/api/me', { headers })).status()).toBe(401);
  });

  const wrongBodies = [
    { id: 'TC-API-29', name: 'no body', options: {}, status: 400 },
    { id: 'TC-API-30', name: 'a list', options: { data: [1, 2] }, status: 400 },
    {
      id: 'TC-API-31',
      name: 'values of the wrong type',
      options: { data: { name: {}, email: [] } },
      status: 400,
    },
    {
      id: 'TC-API-32',
      name: 'a body over 300 KB',
      options: { data: { name: 'x'.repeat(310_000) } },
      status: 413,
    },
  ];
  for (const { id, name, options, status } of wrongBodies) {
    test(`${id} registration with ${name} gets a JSON error`, async ({ request }) => {
      const response = await request.post('/api/register', options);

      expect(response.status()).toBe(status);
      expect(await response.json()).toEqual({ error: expect.any(String) });
    });
  }
});

test.describe('Quiz rules for teachers', () => {
  const [question] = newQuiz().questions;
  const withQuestion = (changes) => ({ questions: [{ ...question, ...changes }] });
  const invalidQuizzes = [
    { id: 'TC-API-33', name: 'an empty title', changes: { title: ' ' } },
    { id: 'TC-API-34', name: 'a duration of 0 minutes', changes: { durationMinutes: 0 } },
    { id: 'TC-API-35', name: 'a duration of 181 minutes', changes: { durationMinutes: 181 } },
    { id: 'TC-API-36', name: 'a pass mark of 101%', changes: { passPercent: 101 } },
    { id: 'TC-API-37', name: 'no attempts allowed', changes: { maxAttempts: 0 } },
    { id: 'TC-API-38', name: 'published without questions', changes: { questions: [] } },
    { id: 'TC-API-39', name: 'only one option', changes: withQuestion({ options: ['2'], answer: 0 }) },
    {
      id: 'TC-API-40',
      name: 'two equal options',
      changes: withQuestion({ options: ['a', ' A '], answer: 0 }),
    },
    { id: 'TC-API-41', name: 'a correct option that does not exist', changes: withQuestion({ answer: 3 }) },
    { id: 'TC-API-42', name: 'an unknown question type', changes: withQuestion({ type: 'essay' }) },
  ];
  for (const { id, name, changes } of invalidQuizzes) {
    test(`${id} a quiz with ${name} is rejected`, async ({ teacherClient }) => {
      const response = await teacherClient.post('/api/teacher/quizzes', { data: newQuiz(changes) });

      expect(response.status()).toBe(400);
    });
  }
});

// ---------- version 3 of the server ----------

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const quizUrl = (quiz, part = '') => `/api/teacher/quizzes/${quiz.id}${part}`;
const json = async (response) => response.json();
const card = async (client, quiz) => json(await client.get(`/api/quizzes/${quiz.id}`));
const results = async (teacher, quiz) => json(await teacher.get(quizUrl(quiz, '/results')));
const single = (text, options, answer) => ({ type: 'single', text, options, answer, explanation: '' });

// A new signed-in student: the API client and the student's details.
async function newSignedIn(newClient) {
  const student = newStudent();
  const client = await newClient(async (c) => {
    await registerByApi(c, student);
    await loginByApi(c, student);
  });
  return { client, ...student };
}

// Takes a whole exam. "answers" follow the order of the paper's questions.
async function takeQuiz(client, quiz, answers, data = {}) {
  const exam = await start(client, quiz.id, data);
  for (const [i, value] of answers.entries()) {
    expect((await answer(client, exam.attemptId, exam.questions[i].id, value)).status()).toBe(204);
  }
  expect((await submit(client, exam.attemptId)).status()).toBe(204);
  return exam.attemptId;
}

const studentId = async (teacher, email) =>
  (await json(await teacher.get('/api/teacher/students'))).find((s) => s.email === email).id;

test.describe('Version 3: everywhere and accounts', () => {
  test('TC-API-43 API replies and pages are never cached', async ({ request, student }) => {
    expect((await request.get('/api/quizzes')).headers()['cache-control']).toBe('no-store');
    await loginByApi(request, student);
    for (const url of ['/api/quizzes', '/api/nope', '/dashboard.html']) {
      expect((await request.get(url)).headers()['cache-control']).toBe('no-store');
    }
  });

  test('TC-API-44 a session in use is extended, but saved at most once an hour', async ({
    request,
    student,
  }) => {
    await loginByApi(request, student);
    const { cookies } = await request.storageState();
    const hash = createHash('sha256')
      .update(cookies.find((c) => c.name === 'sid').value)
      .digest('hex');
    // Last saved 23 hours ago: one hour is left.
    sql('UPDATE sessions SET expires_at = ? WHERE token_hash = ?', Date.now() + 60 * MINUTE, hash);

    expect((await request.get('/api/me')).headers()['set-cookie']).toContain('sid=');
    const [{ expires_at: expiresAt }] = sql('SELECT expires_at FROM sessions WHERE token_hash = ?', hash);
    expect(expiresAt).toBeGreaterThan(Date.now() + DAY - MINUTE);
    expect((await request.get('/api/me')).headers()['set-cookie']).toBeUndefined();
  });

  test('TC-API-45 a name needs at least one visible character', async ({ request }) => {
    for (const name of ['\u200B', '\u3164', ' \u0301 ']) {
      const student = newStudent({ name });
      const data = { ...student, confirmPassword: student.password };
      expect(await json(await request.post('/api/register', { data }))).toEqual({
        error: 'Enter your full name.',
      });
    }
  });

  test('TC-API-46 changing the password ends the other sessions', async ({ request, student, newClient }) => {
    await loginByApi(request, student);
    const other = await newClient((client) => loginByApi(client, student));
    const change = (currentPassword, newPassword) =>
      request.put('/api/me/password', {
        data: { currentPassword, newPassword, confirmPassword: newPassword },
      });

    const wrong = await change('Wrong-Passw0rd', 'N3w-Passw0rd');
    expect([wrong.status(), await wrong.json()]).toEqual([
      400,
      { error: 'Your current password is not correct.' },
    ]);
    expect(await json(await change(student.password, 'short'))).toEqual({
      error: 'Password must be at least 8 characters.',
    });
    expect((await change(student.password, 'N3w-Passw0rd')).status()).toBe(204);

    expect((await other.get('/api/me')).status()).toBe(401);
    expect((await request.get('/api/me')).status()).toBe(200);
    const login = (password) => other.post('/api/login', { data: { email: student.email, password } });
    expect((await login(student.password)).status()).toBe(401);
    expect((await login('N3w-Passw0rd')).status()).toBe(200);
  });

  test('TC-API-47 wrong current passwords count as failed sign-ins; demo accounts have none', async ({
    request,
    student,
    newClient,
  }) => {
    await loginByApi(request, student);
    expect(await json(await request.get('/api/me'))).toMatchObject({ demo: false });
    const data = {
      currentPassword: 'Wrong-Passw0rd',
      newPassword: 'N3w-Passw0rd',
      confirmPassword: 'N3w-Passw0rd',
    };
    for (let i = 0; i < 10; i += 1)
      expect((await request.put('/api/me/password', { data })).status()).toBe(400);
    expect((await request.put('/api/me/password', { data })).status()).toBe(429);
    const login = await request.post('/api/login', {
      data: { email: student.email, password: student.password },
    });
    expect(login.status()).toBe(429);

    const demo = await newClient((client) => client.post('/api/demo-login', { data: { role: 'student' } }));
    expect(await json(await demo.get('/api/me'))).toMatchObject({ demo: true });
    const refused = await demo.put('/api/me/password', { data });
    expect([refused.status(), await refused.json()]).toEqual([
      403,
      { error: 'Demo accounts have no password.' },
    ]);
  });
});

test.describe('Version 3: students', () => {
  test.beforeEach(async ({ request, student }) => {
    await loginByApi(request, student);
  });

  test('TC-API-48 one decimal, and a failed result never shows the pass mark', async ({
    request,
    createQuiz,
  }) => {
    const pick = single('Pick a', ['a', 'b'], 0);
    const third = await createQuiz({ questions: [pick, pick, pick] });
    expect((await result(request, await takeQuiz(request, third, [0]))).percent).toBe(33.3);

    // 17 of 21 is 80.95%: rounded it would be the pass mark of 81%.
    const quiz = await createQuiz({ passPercent: 81, questions: Array(21).fill(pick) });
    const attemptId = await takeQuiz(request, quiz, Array(17).fill(0));
    expect(await result(request, attemptId)).toMatchObject({ score: 17, percent: 80.9, passed: false });
  });

  test('TC-API-49 typed answers ignore curly quotes and Unicode forms', async ({
    request,
    createQuiz,
    teacherClient,
  }) => {
    const text = (accepted) => ({
      type: 'text',
      text: `Type ${accepted}`,
      answer: [accepted],
      explanation: '',
    });
    const quiz = await createQuiz({ questions: [text("don't"), text('caf\u00e9')] });
    expect((await result(request, await takeQuiz(request, quiz, ['DON\u2019T', 'cafe\u0301']))).score).toBe(
      2
    );

    const same = newQuiz({ questions: [single('Pick', ['caf\u00e9', 'cafe\u0301'], 0)] });
    expect((await teacherClient.post('/api/teacher/quizzes', { data: same })).status()).toBe(400);
  });

  test('TC-API-50 one quiz card, and the new fields of start, history and result', async ({
    request,
    student,
    createQuiz,
  }) => {
    const quiz = await createQuiz({ maxAttempts: 2 });
    expect(await card(request, quiz)).toEqual({
      id: quiz.id,
      title: quiz.title,
      description: quiz.description,
      durationMinutes: 10,
      minutesIfStarted: 10,
      passPercent: 50,
      questionCount: 2,
      maxAttempts: 2,
      attemptsUsed: 0,
      bestPercent: null,
      passed: false,
      status: 'not-started',
      canStart: true,
      canRetake: false,
      attemptId: null,
      opensAt: null,
      closesAt: null,
      availability: 'open',
      opensInSeconds: null,
      remainingSeconds: null,
      deadline: null,
      preview: false,
    });
    const exam = await start(request, quiz.id);
    expect(exam).toMatchObject({ quizId: quiz.id, preview: false });
    const running = await card(request, quiz);
    expect(running).toMatchObject({ status: 'in-progress', canStart: false, attemptId: exam.attemptId });
    expect(running.remainingSeconds).toBeGreaterThan(590);
    await submit(request, exam.attemptId);
    expect(await card(request, quiz)).toMatchObject({
      status: 'completed',
      canRetake: true,
      remainingSeconds: null,
    });

    expect((await json(await request.get('/api/attempts')))[0]).toMatchObject({ quizId: quiz.id });
    expect(await result(request, exam.attemptId)).toMatchObject({
      quizId: quiz.id,
      studentName: student.name,
      preview: false,
      attemptsLeft: 1,
      answersFrom: null,
    });
    const draft = await createQuiz({ published: false });
    for (const id of [draft.id, 'no-such-quiz']) {
      const response = await request.get(`/api/quizzes/${id}`);
      expect([response.status(), await response.json()]).toEqual([
        404,
        { error: 'This quiz is not available.' },
      ]);
    }
  });

  test('TC-API-51 a quiz opens and closes at its times', async ({ request, createQuiz, teacherClient }) => {
    const now = Date.now();
    const cases = [
      { times: { opensAt: now - MINUTE }, availability: 'open' },
      { times: { opensAt: now + DAY }, availability: 'upcoming', error: 'This quiz is not open yet.' },
      { times: { closesAt: now - DAY }, availability: 'closed', error: 'This quiz is closed.' },
    ];
    for (const { times, availability, error } of cases) {
      const quiz = await createQuiz(times);
      expect(await card(request, quiz)).toMatchObject({ availability, canStart: !error });
      const started = await request.post(`/api/quizzes/${quiz.id}/start`, { data: {} });
      expect(started.status()).toBe(error ? 403 : 200);
      if (error) expect(await started.json()).toEqual({ error });
    }
    // A 10-minute exam that starts 2 minutes before closing ends at the closing time.
    const late = await createQuiz({ closesAt: now + 2 * MINUTE });
    expect((await start(request, late.id)).remainingSeconds).toBeLessThanOrEqual(120);

    const backwards = await teacherClient.post('/api/teacher/quizzes', {
      data: newQuiz({ opensAt: now, closesAt: now }),
    });
    expect(await backwards.json()).toEqual({ error: 'The closing time must be after the opening time.' });
  });

  test('TC-API-52 correct answers appear only after the closing time', async ({
    request,
    createQuiz,
    teacherClient,
  }) => {
    const quiz = await createQuiz({ closesAt: Date.now() + 10 * MINUTE });
    const attemptId = await takeQuiz(request, quiz, [1, 1]);
    const before = await result(request, attemptId);
    expect(before).toMatchObject({ attemptsLeft: 0, answersShown: false, answersFrom: quiz.closesAt });
    expect(before.review[0].correctAnswer).toBeNull();

    const closed = { ...quiz, closesAt: Date.now() - 1000 };
    expect((await teacherClient.put(quizUrl(quiz), { data: closed })).status()).toBe(200);
    const after = await result(request, attemptId);
    expect(after).toMatchObject({ attemptsLeft: 0, answersShown: true, answersFrom: null });
    expect(after.review[0].correctAnswer).toBe('2');
  });

  test('TC-API-79 answers stay hidden while others write, also when the closing time is moved forward', async ({
    request,
    createQuiz,
    teacherClient,
    newStudentClient,
  }) => {
    const quiz = await createQuiz({ closesAt: Date.now() + 10 * MINUTE });
    const attemptId = await takeQuiz(request, quiz, [1, 1]);
    const other = await newStudentClient();
    const running = await start(other, quiz.id);
    const closed = { ...quiz, closesAt: Date.now() - 1000 };
    expect((await teacherClient.put(quizUrl(quiz), { data: closed })).status()).toBe(200);

    expect(await result(request, attemptId)).toMatchObject({
      answersShown: false,
      answersFrom: running.deadline,
    });
    await submit(other, running.attemptId);
    expect(await result(request, attemptId)).toMatchObject({ answersShown: true, answersFrom: null });
  });

  test('TC-API-80 extra time is only for students who are writing this quiz now', async ({
    request,
    createQuiz,
    teacherClient,
    newStudentClient,
  }) => {
    const quiz = await createQuiz();
    const otherQuiz = await createQuiz();
    const giveTime = (client) => client.post(quizUrl(quiz, '/extra-time'));
    const deadline = async (client, { id }) => (await card(client, { id })).deadline;

    await takeQuiz(request, quiz, [1, 1]); // submitted
    await start(teacherClient, quiz.id); // a preview
    const nobody = await giveTime(teacherClient);
    expect([nobody.status(), await nobody.json()]).toEqual([
      409,
      { error: 'Nobody is writing this quiz now.' },
    ]);

    const writer = await newStudentClient();
    const here = await start(writer, quiz.id);
    const elsewhere = await start(await newStudentClient(), otherQuiz.id);
    expect((await giveTime(writer)).status()).toBe(403);
    expect(await (await giveTime(teacherClient)).json()).toEqual({ students: 1 });
    expect(await deadline(writer, quiz)).toBe(here.deadline + 5 * MINUTE);
    const [{ deadline: unchanged }] = sql('SELECT deadline FROM attempts WHERE id = ?', elsewhere.attemptId);
    expect(unchanged).toBe(elsewhere.deadline);
  });

  test('TC-API-53 unpublishing does not show the answers to a student with a try left', async ({
    request,
    createQuiz,
    teacherClient,
  }) => {
    const quiz = await createQuiz({ maxAttempts: 2 });
    const attemptId = await takeQuiz(request, quiz, [1, 1]);
    await teacherClient.put(quizUrl(quiz, '/published'), { data: { published: false } });

    expect(await result(request, attemptId)).toMatchObject({ attemptsLeft: 1, answersShown: false });
  });

  test('TC-API-54 a teacher gives one student another try', async ({
    request,
    student,
    createQuiz,
    teacherClient,
    newClient,
  }) => {
    const quiz = await createQuiz();
    const attemptId = await takeQuiz(request, quiz, [1, 1]);
    expect(await card(request, quiz)).toMatchObject({ maxAttempts: 1, canRetake: false });
    const other = await newSignedIn(newClient);
    await takeQuiz(other.client, quiz, [1, 1]);

    const extra = (id) => teacherClient.post(quizUrl(quiz, '/extra-attempts'), { data: { studentId: id } });
    const given = await extra(await studentId(teacherClient, student.email));
    expect([given.status(), await given.json()]).toEqual([201, { maxAttempts: 2 }]);
    expect(await card(request, quiz)).toMatchObject({ maxAttempts: 2, canRetake: true });
    expect((await result(request, attemptId)).attemptsLeft).toBe(1);
    await start(request, quiz.id, { retake: true });
    expect(await card(other.client, quiz)).toMatchObject({ maxAttempts: 1, canRetake: false });
    expect((await extra('no-such-student')).status()).toBe(404);
  });

  test('TC-API-55 tries never show less than used, and at most 10 extra tries', async ({
    request,
    student,
    createQuiz,
    teacherClient,
  }) => {
    const quiz = await createQuiz({ maxAttempts: 3 });
    for (let i = 0; i < 3; i += 1) await takeQuiz(request, quiz, [], { retake: true });
    await teacherClient.put(quizUrl(quiz), { data: { ...quiz, maxAttempts: 1 } });
    expect(await card(request, quiz)).toMatchObject({ attemptsUsed: 3, maxAttempts: 3, canRetake: false });

    const give = async () =>
      teacherClient.post(quizUrl(quiz, '/extra-attempts'), {
        data: { studentId: await studentId(teacherClient, student.email) },
      });
    expect(await json(await give())).toEqual({ maxAttempts: 4 });
    expect(await card(request, quiz)).toMatchObject({ maxAttempts: 4, canRetake: true });
    // 1 allowed and 10 extra tries make 11.
    let response;
    do response = await give();
    while (response.status() === 201);
    expect([response.status(), (await card(request, quiz)).maxAttempts]).toEqual([409, 11]);
  });
});

test.describe('Version 3: teachers', () => {
  test('TC-API-56 a student cannot use any of the new teacher routes', async ({
    request,
    student,
    createQuiz,
  }) => {
    const quiz = await createQuiz();
    await loginByApi(request, student);
    const routes = [
      ['get', '/api/teacher/students'],
      ['get', '/api/teacher/marks'],
      ['post', '/api/teacher/students/x/reset-password'],
      ['get', quizUrl(quiz, '/results')],
      ['put', quizUrl(quiz, '/published')],
      ['post', quizUrl(quiz, '/copy')],
      ['post', quizUrl(quiz, '/regrade')],
      ['post', quizUrl(quiz, '/extra-attempts')],
    ];
    for (const [method, url] of routes) expect((await request[method](url, { data: {} })).status()).toBe(403);
  });

  test("TC-API-57 a teacher can read a student's result but not change the exam", async ({
    request,
    student,
    createQuiz,
    teacherClient,
  }) => {
    const quiz = await createQuiz();
    await loginByApi(request, student);
    const exam = await start(request, quiz.id);
    const url = `/api/attempts/${exam.attemptId}`;
    const data = { questionId: exam.questions[0].id, answer: 1, marked: true };
    for (const [method, path] of [
      ['put', '/answers'],
      ['put', '/review'],
      ['post', '/submit'],
    ]) {
      expect((await teacherClient[method](url + path, { data })).status()).toBe(403);
    }
    await submit(request, exam.attemptId);
    expect(await json(await teacherClient.get(`${url}/result`))).toMatchObject({
      score: 0,
      answersShown: true,
    });
  });

  test('TC-API-58 a preview of a draft never counts as a result', async ({ createQuiz, teacherClient }) => {
    const quiz = await createQuiz({ published: false });
    expect(await card(teacherClient, quiz)).toMatchObject({
      preview: true,
      canStart: true,
      availability: 'open',
    });
    const exam = await start(teacherClient, quiz.id);
    expect(exam.preview).toBe(true);
    expect((await start(teacherClient, quiz.id)).attemptId).toBe(exam.attemptId); // resumed
    await answer(teacherClient, exam.attemptId, exam.questions[0].id, 1);
    expect((await submit(teacherClient, exam.attemptId)).status()).toBe(204);
    const own = await json(await teacherClient.get(`/api/attempts/${exam.attemptId}/result`));
    expect(own).toMatchObject({ preview: true, score: 1 });

    // A new preview replaces the old one, also when the quiz changes during a preview.
    const second = await start(teacherClient, quiz.id);
    expect((await teacherClient.get(`/api/attempts/${exam.attemptId}/result`)).status()).toBe(404);
    await teacherClient.put(quizUrl(quiz), { data: { ...quiz, title: `${quiz.title} v2` } });
    expect((await start(teacherClient, quiz.id)).attemptId).not.toBe(second.attemptId);

    const report = await results(teacherClient, quiz);
    expect(report).toMatchObject({ submissions: 0, averagePercent: null, attempts: [] });
    expect(report.students.some((s) => s.email === 'demo.teacher@quiz.test')).toBe(false);
    expect((await teacherClient.get('/api/attempts')).status()).toBe(403);
    expect((await teacherClient.delete(quizUrl(quiz))).status()).toBe(204);
  });

  test('TC-API-59 drafts can be unfinished, but not published or previewed', async ({ teacherClient }) => {
    const draft = newQuiz({
      published: false,
      questions: [{ type: 'single' }, { type: 'text', text: 'Why?' }],
    });
    const created = await teacherClient.post('/api/teacher/quizzes', { data: draft });
    expect(created.status()).toBe(201);
    const quiz = await created.json();
    expect(quiz.questions[0]).toMatchObject({ text: '', options: [], answer: null });

    const expected = { error: 'Question 1: enter the question text (up to 500 characters).', question: 1 };
    expect(await json(await teacherClient.post(`/api/quizzes/${quiz.id}/start`, { data: {} }))).toEqual(
      expected
    );
    const publish = await teacherClient.put(quizUrl(quiz), { data: { ...quiz, published: true } });
    expect([publish.status(), await publish.json()]).toEqual([400, expected]);
    const tooMany = { ...quiz, questions: [{ type: 'single', options: Array(7).fill('') }] };
    expect(await json(await teacherClient.put(quizUrl(quiz), { data: tooMany }))).toEqual({
      error: 'Question 1: add 2 to 6 options.',
      question: 1,
    });
    await teacherClient.delete(quizUrl(quiz));
  });

  test('TC-API-60 saving an old version of a quiz is refused', async ({ createQuiz, teacherClient }) => {
    const quiz = await createQuiz();
    const first = await teacherClient.put(quizUrl(quiz), { data: { ...quiz, title: `${quiz.title} A` } });
    expect((await first.json()).version).toBe(quiz.version + 1);

    const error = 'This quiz was changed in another window. Reload the page to get the latest version.';
    for (const version of [quiz.version, undefined]) {
      const late = await teacherClient.put(quizUrl(quiz), { data: { ...quiz, title: 'B', version } });
      expect([late.status(), await late.json()]).toEqual([409, { error }]);
    }
    expect((await json(await teacherClient.get(quizUrl(quiz)))).title).toBe(`${quiz.title} A`);
  });

  test('TC-API-61 marking again after the answer key is corrected', async ({
    createQuiz,
    teacherClient,
    newClient,
  }) => {
    const wrongKey = single('Capital of France?', ['Paris', 'Rome', 'Lyon'], 1);
    const quiz = await createQuiz({ questions: [wrongKey, newQuiz().questions[0]] });
    const right = await newSignedIn(newClient);
    const wrong = await newSignedIn(newClient);
    const rightAttempt = await takeQuiz(right.client, quiz, [0, 1]);
    const wrongAttempt = await takeQuiz(wrong.client, quiz, [2, 1]);
    expect((await result(right.client, rightAttempt)).percent).toBe(50);

    const [first, second] = quiz.questions;
    const fixed = { ...quiz, questions: [{ ...first, answer: 0, explanation: 'It is Paris.' }, second] };
    // Both change: one mark goes up, and the other result shows "Rome" as the correct answer.
    expect((await json(await teacherClient.put(quizUrl(quiz), { data: fixed }))).outdatedResults).toBe(2);
    expect(await json(await teacherClient.post(quizUrl(quiz, '/regrade')))).toEqual({ changed: 2 });

    expect((await result(right.client, rightAttempt)).percent).toBe(100);
    const { percent, review: items } = await result(wrong.client, wrongAttempt);
    expect([percent, items[0].correctAnswer, items[0].explanation]).toEqual([50, 'Paris', 'It is Paris.']);
    expect((await results(teacherClient, quiz)).outdatedResults).toBe(0);
  });

  test('TC-API-62 marking again matches shuffled options by their text', async ({
    createQuiz,
    teacherClient,
    newClient,
  }) => {
    const options = ['right', 'wrong a', 'wrong b', 'wrong c', 'wrong d', 'wrong e'];
    const quiz = await createQuiz({ shuffle: true, questions: [single('Pick right', options, 1)] });
    const exams = [];
    for (let i = 0; i < 3; i += 1) {
      const { client } = await newSignedIn(newClient);
      const exam = await start(client, quiz.id);
      await answer(client, exam.attemptId, exam.questions[0].id, exam.questions[0].options.indexOf('right'));
      await submit(client, exam.attemptId);
      exams.push({ client, attemptId: exam.attemptId });
    }
    await teacherClient.put(quizUrl(quiz), {
      data: { ...quiz, questions: [{ ...quiz.questions[0], answer: 0 }] },
    });
    expect(await json(await teacherClient.post(quizUrl(quiz, '/regrade')))).toEqual({ changed: 3 });
    for (const { client, attemptId } of exams) expect((await result(client, attemptId)).score).toBe(1);
  });

  test('TC-API-63 marking again leaves a question alone if its type or correct option is new', async ({
    request,
    student,
    createQuiz,
    teacherClient,
  }) => {
    const quiz = await createQuiz();
    await loginByApi(request, student);
    const attemptId = await takeQuiz(request, quiz, [0, 0]);
    const [first, second] = quiz.questions;
    const changed = {
      ...quiz,
      questions: [
        { ...first, type: 'multiple', answer: [0] },
        { ...second, options: ['3', '4', 'five'], answer: 2 },
      ],
    };
    expect((await json(await teacherClient.put(quizUrl(quiz), { data: changed }))).outdatedResults).toBe(0);
    expect(await json(await teacherClient.post(quizUrl(quiz, '/regrade')))).toEqual({ changed: 0 });
    expect((await result(request, attemptId)).score).toBe(0);
  });

  test('TC-API-64 publish, unpublish and copy without the editor', async ({ createQuiz, teacherClient }) => {
    const unfinished = await createQuiz({ published: false, questions: [{ type: 'text', text: 'Why?' }] });
    const publish = (quiz, published) =>
      teacherClient.put(quizUrl(quiz, '/published'), { data: { published } });
    expect(await json(await publish(unfinished, true))).toEqual({
      error: 'Question 1: enter 1 to 10 accepted answers.',
      question: 1,
    });
    expect((await publish(unfinished, 'yes')).status()).toBe(400);

    const title = `${'T'.repeat(60)} ${newQuiz().title}`.slice(0, 100);
    const quiz = await createQuiz({ published: false, title, opensAt: Date.now() });
    expect(await json(await publish(quiz, true))).toMatchObject({
      published: true,
      version: quiz.version + 1,
    });
    expect(await json(await publish(quiz, false))).toMatchObject({ published: false });

    const copied = await teacherClient.post(quizUrl(quiz, '/copy'));
    const copy = await copied.json();
    expect(copied.status()).toBe(201);
    expect(copy).toMatchObject({ published: false, opensAt: null, closesAt: null, version: 1 });
    expect(copy.title).toBe(`${title.slice(0, 93).trim()} (copy)`);
    expect(copy.questions.map((q) => q.text)).toEqual(quiz.questions.map((q) => q.text));
    expect(copy.questions[0].id).not.toBe(quiz.questions[0].id);
    await teacherClient.delete(quizUrl(copy));
  });

  test('TC-API-65 a quiz that a student has started cannot be deleted', async ({
    request,
    student,
    createQuiz,
    teacherClient,
  }) => {
    const quiz = await createQuiz();
    await loginByApi(request, student);
    await start(request, quiz.id);

    const response = await teacherClient.delete(quizUrl(quiz));
    expect([response.status(), await response.json()]).toEqual([
      409,
      { error: 'Students have taken this quiz, so it cannot be deleted. Unpublish it instead.' },
    ]);
  });

  test("TC-API-66 statistics use each student's best result", async ({
    createQuiz,
    teacherClient,
    newClient,
  }) => {
    const quiz = await createQuiz({ maxAttempts: 2, passPercent: 50 });
    const first = await newSignedIn(newClient);
    await takeQuiz(first.client, quiz, [0, 0]); // 0%
    await takeQuiz(first.client, quiz, [1, 1], { retake: true }); // 100%
    await takeQuiz((await newSignedIn(newClient)).client, quiz, [1, 0]); // 50%

    // In the results reply "students" is the list of students, so the count is only in the quiz list.
    const stats = { submissions: 3, averagePercent: 75, passRate: 100 };
    expect(await results(teacherClient, quiz)).toMatchObject(stats);
    const listed = (await json(await teacherClient.get('/api/teacher/quizzes'))).find(
      (q) => q.id === quiz.id
    );
    expect(listed).toMatchObject({
      ...stats,
      students: 2,
      version: 1,
      opensAt: null,
      closesAt: null,
      durationMinutes: 10,
    });
  });

  test('TC-API-67 the question bank leaves out unfinished questions', async ({
    createQuiz,
    teacherClient,
  }) => {
    const text = `Finished ${newQuiz().title}`;
    const questions = [single(text, ['a', 'b'], 0), { type: 'single', text: `Un${text}` }];
    const quiz = await createQuiz({ published: false, questions });
    const bank = (await json(await teacherClient.get('/api/teacher/questions'))).filter(
      (q) => q.quizId === quiz.id
    );
    expect(bank.map((entry) => entry.question.text)).toEqual([text]);
  });

  test('TC-API-68 results count every choice and list every student', async ({
    createQuiz,
    teacherClient,
    newClient,
  }) => {
    const typed = { type: 'text', text: 'H2O?', answer: ['water'], explanation: '' };
    const quiz = await createQuiz({
      passPercent: 60,
      questions: [single('Pick A', ['A', 'B', 'C'], 0), typed],
    });
    const papers = [
      [1, 'Water'],
      [1, 'water '],
      [1, 'ice'],
      [0, 'ICE'],
      [0, 'water'],
      [2, 'fog'],
    ];
    const students = [];
    for (const paper of papers) {
      const student = await newSignedIn(newClient);
      await takeQuiz(student.client, quiz, paper);
      students.push(student);
    }
    const writing = await newSignedIn(newClient);
    await start(writing.client, quiz.id);
    const notTaken = await newSignedIn(newClient);

    const report = await results(teacherClient, quiz);
    expect(report).toMatchObject({ title: quiz.title, published: true, passPercent: 60, outdatedResults: 0 });
    expect(report.questions[0]).toMatchObject({ asked: 6, correct: 2, checkKey: true });
    expect(report.questions[0].choices).toEqual([
      { text: 'A', count: 2, correct: true },
      { text: 'B', count: 3, correct: false },
      { text: 'C', count: 1, correct: false },
    ]);
    // "ice" was typed twice, which is not more often than "water".
    expect(report.questions[1]).toMatchObject({ checkKey: false });
    // Answers that differ only in capitals count as one, shown in one of the spellings.
    const typedChoices = report.questions[1].choices.map((c) => ({ ...c, text: c.text.toLowerCase() }));
    expect(typedChoices).toEqual([
      { text: 'water', count: 3, correct: true },
      { text: 'ice', count: 2, correct: false },
      { text: 'fog', count: 1, correct: false },
    ]);
    const row = (email) => report.students.find((s) => s.email === email);
    expect(row(students[4].email)).toMatchObject({
      status: 'passed',
      bestPercent: 100,
      attemptsUsed: 1,
      maxAttempts: 1,
    });
    expect(row(students[0].email)).toMatchObject({ status: 'failed', bestPercent: 50 });
    expect(row(writing.email)).toMatchObject({ status: 'writing', attemptId: null });
    expect(row(notTaken.email)).toMatchObject({ status: 'not-taken', attemptsUsed: 0, bestPercent: null });
    expect(report.attempts[0].studentId).toBe(row(students[5].email).studentId);
  });

  test('TC-API-69 the students list, and a password reset that ends sessions', async ({
    request,
    student,
    createQuiz,
    teacherClient,
  }) => {
    const quiz = await createQuiz();
    await loginByApi(request, student);
    await takeQuiz(request, quiz, [1, 0]);
    const list = await json(await teacherClient.get('/api/teacher/students'));
    const row = list.find((s) => s.email === student.email);
    expect(row).toMatchObject({ name: student.name, demo: false, quizzesTaken: 1, averagePercent: 50 });

    const { password } = await json(
      await teacherClient.post(`/api/teacher/students/${row.id}/reset-password`)
    );
    expect(password).toMatch(/^[a-z]{4}-[a-z]{4}-[a-z]{4}-\d\d$/);
    expect((await request.get('/api/me')).status()).toBe(401);
    const login = (pass) => request.post('/api/login', { data: { email: student.email, password: pass } });
    expect((await login(student.password)).status()).toBe(401);
    expect((await login(password)).status()).toBe(200);

    const demo = list.find((s) => s.demo);
    expect((await teacherClient.post(`/api/teacher/students/${demo.id}/reset-password`)).status()).toBe(403);
    expect((await teacherClient.post('/api/teacher/students/nobody/reset-password')).status()).toBe(404);
  });
});

test.describe('Version 4: practice, leaving the exam and all marks', () => {
  test('TC-API-72 practice opens together with the correct answers, and saves nothing', async ({
    request,
    student,
    createQuiz,
    teacherClient,
    newStudentClient,
  }) => {
    await loginByApi(request, student);
    const quiz = await createQuiz({ closesAt: Date.now() + 10 * MINUTE });
    const [right, wrong] = quiz.questions;
    const attemptId = await takeQuiz(request, quiz, [right.answer, 0]);
    const url = `/api/attempts/${attemptId}/practice`;
    const check = (value, questionId = wrong.id) =>
      request.post(url, { data: { questionId, answer: value } });
    // Until the quiz closes, practising would tell others the correct answers.
    expect([(await request.get(url)).status(), (await check(1)).status()]).toEqual([403, 403]);

    const closed = { ...quiz, closesAt: Date.now() - 1000 };
    expect((await teacherClient.put(quizUrl(quiz), { data: closed })).status()).toBe(200);
    const { id, type, text, options } = wrong;
    expect(await json(await request.get(url))).toEqual({
      quizTitle: quiz.title,
      questions: [{ id, type, text, options }],
    });
    expect(await json(await check(0))).toEqual({ correct: false, correctAnswer: '4', explanation: null });
    expect(await json(await check(1))).toMatchObject({ correct: true });
    for (const bad of [await check(null), await check(9), await check(0, 'nope')]) {
      expect(bad.status()).toBe(400);
    }
    expect((await result(request, attemptId)).score).toBe(1);
    expect((await (await newStudentClient()).get(url)).status()).toBe(404);
  });

  test('TC-API-73 only the student can report leaving the exam, and only while it is running', async ({
    request,
    student,
    createQuiz,
    teacherClient,
  }) => {
    await loginByApi(request, student);
    const quiz = await createQuiz();
    const { attemptId } = await start(request, quiz.id);
    const url = `/api/attempts/${attemptId}/left`;
    expect(await json(await request.post(url))).toEqual({ timesLeft: 1 });
    expect(await json(await request.post(url))).toEqual({ timesLeft: 2 });
    expect((await teacherClient.post(url)).status()).toBe(403);
    await submit(request, attemptId);
    expect((await request.post(url)).status()).toBe(409);

    expect((await results(teacherClient, quiz)).attempts[0].timesLeft).toBe(2);
  });

  test('TC-API-76 during an exam a student is signed in on one computer only, the newest', async ({
    student,
    createQuiz,
    newClient,
  }) => {
    const quiz = await createQuiz();
    const signIn = () => newClient((client) => loginByApi(client, student));
    const works = async (client) => (await client.get('/api/me')).status() === 200;
    const [first, second] = [await signIn(), await signIn()];
    expect([await works(first), await works(second)]).toEqual([true, true]);

    // Starting the exam ends the other sign-in, for example of a friend who helps.
    const { attemptId } = await start(first, quiz.id);
    expect([await works(first), await works(second)]).toEqual([true, false]);
    // After a crash the student goes on at another computer, with the same answers.
    const third = await signIn();
    expect([await works(first), await works(third)]).toEqual([false, true]);
    expect((await start(third, quiz.id)).attemptId).toBe(attemptId);

    await submit(third, attemptId);
    await signIn();
    expect(await works(third)).toBe(true);
  });

  test('TC-API-74 the marks of all quizzes: the best mark of each student, and no drafts', async ({
    request,
    student,
    createQuiz,
    teacherClient,
  }) => {
    await loginByApi(request, student);
    const quiz = await createQuiz({ maxAttempts: 2 });
    const open = await createQuiz();
    const draft = await createQuiz({ published: false });
    await takeQuiz(request, quiz, [1, 1]);
    await takeQuiz(request, quiz, [1, 0], { retake: true });

    const { quizzes, students } = await json(await teacherClient.get('/api/teacher/marks'));
    const row = students.find((s) => s.email === student.email);
    expect(row.marks[quizzes.indexOf(quiz.title)]).toBe(100);
    expect(row.marks[quizzes.indexOf(open.title)]).toBeNull();
    expect(row).toMatchObject({ name: student.name, averagePercent: 100 });
    expect(quizzes).not.toContain(draft.title);
  });

  test('TC-API-77 twenty wrong passwords sent at the same moment do not get around the limit of ten', async ({
    request,
    student,
  }) => {
    const data = { email: student.email, password: 'WrongPassword1' };
    const replies = await Promise.all(Array.from({ length: 20 }, () => request.post('/api/login', { data })));
    const statuses = replies.map((reply) => reply.status());

    expect(statuses.filter((status) => status === 401)).toHaveLength(10);
    expect(statuses.filter((status) => status === 429)).toHaveLength(10);
  });

  test('TC-API-78 the same email registered twice at the same moment gives one account', async ({
    request,
  }) => {
    const student = newStudent();
    const data = { ...student, confirmPassword: student.password };
    const replies = await Promise.all([1, 2].map(() => request.post('/api/register', { data })));

    expect(replies.map((reply) => reply.status()).toSorted()).toEqual([201, 409]);
  });

  test('TC-API-75 another try is refused for a closed or unpublished quiz, because nobody could use it', async ({
    request,
    student,
    createQuiz,
    teacherClient,
  }) => {
    await loginByApi(request, student);
    const quiz = await createQuiz();
    await takeQuiz(request, quiz, [1, 1]);
    const times = async (closesAt) => {
      const saved = await json(await teacherClient.get(quizUrl(quiz)));
      const reply = await teacherClient.put(quizUrl(quiz), { data: { ...saved, closesAt } });
      expect(reply.status()).toBe(200);
    };
    const data = { studentId: await studentId(teacherClient, student.email) };
    const extra = () => teacherClient.post(quizUrl(quiz, '/extra-attempts'), { data });

    await times(Date.now() - 1000);
    const refused = await extra();
    expect([refused.status(), (await json(refused)).error]).toEqual([
      409,
      'This quiz is closed. Give it a later closing time first, then allow another try.',
    ]);
    await times(Date.now() + 10 * MINUTE);
    const publish = (published) => teacherClient.put(quizUrl(quiz, '/published'), { data: { published } });
    await publish(false);
    const hidden = await extra();
    expect([hidden.status(), (await json(hidden)).error]).toEqual([
      409,
      'This quiz is not published. Publish it first, then allow another try.',
    ]);
    await publish(true);
    expect((await extra()).status()).toBe(201);
    expect(await card(request, quiz)).toMatchObject({ canRetake: true, maxAttempts: 2 });
  });
});

test.describe('Version 3: pages', () => {
  test('TC-API-70 after signing in a visitor returns to the page asked for, only on this site', async ({
    request,
    student,
  }) => {
    const target = async (url) => (await request.get(url, { maxRedirects: 0 })).headers().location;
    expect(await target('/dashboard.html')).toBe('/');
    expect(await target('/exam.html?quiz=a&retake=1')).toBe('/?next=%2Fexam.html%3Fquiz%3Da%26retake%3D1');

    await loginByApi(request, student);
    expect(await target('/?next=%2Fexam.html%3Fquiz%3Da')).toBe('/exam.html?quiz=a');
    for (const next of ['//evil.example', '/\\evil.example', '/\t/evil.example', 'https://evil.example']) {
      expect(await target(`/?next=${encodeURIComponent(next)}`)).toBe('/dashboard.html');
    }
    expect(await target('/students.html')).toBe('/dashboard.html');
  });

  test('TC-API-71 a teacher may open the exam page, and a wrong address gives the 404 page', async ({
    teacherClient,
  }) => {
    expect((await teacherClient.get('/exam.html?quiz=x', { maxRedirects: 0 })).status()).toBe(200);
    const missing = await teacherClient.get('/dashbord.html');
    expect(missing.status()).toBe(404);
    expect(await missing.text()).toContain('Page not found');
  });
});
