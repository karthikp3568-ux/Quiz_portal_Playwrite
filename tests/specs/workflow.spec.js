// The portal's main purpose from start to end: a teacher and a student at the same time, each with their
// own browser window and session.
const { test, expect } = require('../support/fixtures');
const { newQuiz, correctOption, wrongOption } = require('../support/test-data');
const { LoginPage } = require('../pages/login.page');
const { DashboardPage } = require('../pages/dashboard.page');
const { ExamPage } = require('../pages/exam.page');
const { ResultPage } = require('../pages/result.page');

const questions = [
  {
    type: 'single',
    text: 'Which planet is closest to the Sun?',
    options: ['Venus', 'Mercury', 'Earth', 'Mars'],
    answer: 1,
  },
  { type: 'single', text: 'What is 7 x 8?', options: ['54', '56', '58', '64'], answer: 1 },
];

test(
  'TC-FLOW-01 a quiz goes from the teacher to a student and the result comes back',
  { tag: '@demo' },
  async ({ browser, student, loginPage, teacherPage, editorPage, teacherClient, page }) => {
    // The longest test: two users and a whole quiz. It gets three times the normal time.
    test.slow();

    const { title } = newQuiz();

    await test.step('The teacher creates and publishes a quiz', async () => {
      await loginPage.open();
      await loginPage.demoTeacherButton.click();
      await teacherPage.newQuizLink.click();
      await editorPage.title.fill(title);
      await editorPage.published.check();
      await editorPage.shuffle.uncheck(); // the student answers in this order
      await editorPage.fillQuestion(1, questions[0]);
      await editorPage.addQuestionButton.click();
      await editorPage.fillQuestion(2, questions[1]);
      await editorPage.saveButton.click();
      await expect(teacherPage.row(title)).toContainText('Published');
    });

    await test.step('A student takes it and gets one of two answers right', async () => {
      const studentWindow = await browser.newContext();
      const studentPage = await studentWindow.newPage();
      // WebKit pauses a window that is not in front, as a real browser does.
      await studentPage.bringToFront();
      const studentLogin = new LoginPage(studentPage);
      await studentLogin.open();
      await studentLogin.signIn(student.email, student.password);
      await new DashboardPage(studentPage).quizLink(title, 'Start exam').click();

      const exam = new ExamPage(studentPage);
      await exam.start();
      await exam.answerInOrder([correctOption(questions[0]), wrongOption(questions[1])]);
      await exam.submit();
      await expect(new ResultPage(studentPage).score).toHaveText('1 / 2');
      await studentWindow.close();
    });

    await test.step("The teacher sees the student's result", async () => {
      await teacherPage.action('Results', title).click();
      // Soft checks do not stop the test, so one run shows every wrong number.
      await expect.soft(page.getByTestId('submissions')).toHaveText('1');
      await expect.soft(page.getByTestId('average')).toHaveText('50%');
      await expect.soft(page.getByTestId('pass-rate')).toHaveText('100%');
      await expect(page.getByRole('table', { name: 'Student attempts' })).toContainText(student.email);
    });

    // A quiz that a student has taken cannot be deleted, so it is hidden from students instead.
    const quizzes = await (await teacherClient.get('/api/teacher/quizzes')).json();
    const { id } = quizzes.find((quiz) => quiz.title === title);
    await teacherClient.put(`/api/teacher/quizzes/${id}/published`, { data: { published: false } });
  }
);
