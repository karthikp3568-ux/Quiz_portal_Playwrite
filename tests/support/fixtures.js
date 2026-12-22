// Extends Playwright's "test" with page objects and ready-made users.
const base = require('@playwright/test');
const { newStudent, newQuiz } = require('./test-data');
const { LoginPage } = require('../pages/login.page');
const { RegisterPage } = require('../pages/register.page');
const { DashboardPage } = require('../pages/dashboard.page');
const { ExamPage } = require('../pages/exam.page');
const { ResultPage } = require('../pages/result.page');
const { PracticePage } = require('../pages/practice.page');
const { TeacherPage } = require('../pages/teacher.page');
const { QuizEditorPage } = require('../pages/quiz-editor.page');

const { expect } = base;

async function registerByApi(request, student) {
  const response = await request.post('/api/register', {
    data: { ...student, confirmPassword: student.password },
  });
  expect(response.status()).toBe(201);
}

async function loginByApi(request, { email, password }) {
  const response = await request.post('/api/login', { data: { email, password } });
  expect(response.status()).toBe(200);
}

async function loginAsTeacher(request) {
  const response = await request.post('/api/demo-login', { data: { role: 'teacher' } });
  expect(response.status()).toBe(200);
}

const test = base.test.extend({
  // The live demo keeps the last page of each test on screen for a moment (playwright.demo.config.js).
  pauseAtEnd: [0, { option: true }],
  page: async ({ page, pauseAtEnd }, use) => {
    await use(page);
    if (pauseAtEnd > 0) await page.waitForTimeout(pauseAtEnd);
  },

  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  registerPage: async ({ page }, use) => use(new RegisterPage(page)),
  dashboardPage: async ({ page }, use) => use(new DashboardPage(page)),
  examPage: async ({ page }, use) => use(new ExamPage(page)),
  resultPage: async ({ page }, use) => use(new ResultPage(page)),
  practicePage: async ({ page }, use) => use(new PracticePage(page)),
  teacherPage: async ({ page }, use) => use(new TeacherPage(page)),
  editorPage: async ({ page }, use) => use(new QuizEditorPage(page)),

  // A registered student who has not signed in yet.
  student: async ({ request }, use) => {
    const student = newStudent();
    await registerByApi(request, student);
    await use(student);
  },

  // The same student, already signed in. page.request shares cookies with the page.
  signedIn: async ({ page, student }, use) => {
    await loginByApi(page.request, student);
    await use(student);
  },

  // Makes signed-in API clients, each with its own cookies.
  newClient: async ({ playwright, baseURL }, use) => {
    const clients = [];
    await use(async (signIn) => {
      const client = await playwright.request.newContext({ baseURL });
      clients.push(client);
      await signIn(client);
      return client;
    });
    for (const client of clients) await client.dispose();
  },

  // API client of another new student.
  newStudentClient: async ({ newClient }, use) => {
    await use(() =>
      newClient(async (client) => {
        const student = newStudent();
        await registerByApi(client, student);
        await loginByApi(client, student);
      })
    );
  },

  // API client of the demo teacher.
  teacherClient: async ({ newClient }, use) => use(await newClient(loginAsTeacher)),

  // Creates quizzes as the teacher and removes them when the test ends.
  createQuiz: async ({ teacherClient }, use) => {
    const ids = [];
    await use(async (overrides) => {
      const response = await teacherClient.post('/api/teacher/quizzes', { data: newQuiz(overrides) });
      expect(response.status()).toBe(201);
      const quiz = await response.json();
      ids.push(quiz.id);
      return quiz;
    });
    for (const id of ids) {
      const removed = await teacherClient.delete(`/api/teacher/quizzes/${id}`);
      // A quiz that students have taken cannot be deleted, so it is hidden from them instead.
      if (removed.status() === 409) {
        await teacherClient.put(`/api/teacher/quizzes/${id}/published`, { data: { published: false } });
      }
    }
  },
});

module.exports = { test, expect, registerByApi, loginByApi, loginAsTeacher };
