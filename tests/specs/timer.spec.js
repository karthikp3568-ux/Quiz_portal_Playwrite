const { test, expect } = require('../support/fixtures');
const { testingQuiz, correctOption } = require('../support/test-data');
const { expireAttempt, setDeadline } = require('../support/expire-attempt');

const TIME_IS_UP = 'Time is up. The exam was submitted automatically.';

// page.clock controls the browser's time, so a 5-minute exam is tested in seconds.
test.describe('Exam timer', () => {
  let attemptId;

  test.beforeEach(async ({ signedIn, page, examPage }) => {
    const start = new Date();
    await page.clock.install({ time: start });
    attemptId = await examPage.open(testingQuiz.id);
    await expect(examPage.timer).toHaveText(/^0[45]:\d\d$/);
    // Stop the clock, so time moves only when a test moves it.
    await page.clock.pauseAt(new Date(start.getTime() + 20_000));
  });

  test('TC-TIME-01 the timer counts down in real seconds', async ({ examPage, page }) => {
    const before = await examPage.secondsLeft();
    await page.clock.runFor(30_000);

    expect(await examPage.secondsLeft()).toBe(before - 30);
  });

  test('TC-TIME-02 the timer turns into a warning for the last minute', async ({ examPage, page }) => {
    const untilWarning = (await examPage.secondsLeft()) - 60;

    await page.clock.runFor((untilWarning - 1) * 1000);
    await expect(examPage.timer).toHaveText('01:01');
    await expect(examPage.timer).not.toHaveClass(/warning/);

    await page.clock.runFor(1000);
    await expect(examPage.timer).toHaveText('01:00');
    await expect(examPage.timer).toHaveClass(/warning/);
  });

  test(
    'TC-TIME-03 the exam is submitted automatically when time runs out',
    { tag: ['@demo', '@smoke'] },
    async ({ examPage, resultPage, page }) => {
      await examPage.answerInOrder(testingQuiz.questions.slice(0, 3).map(correctOption));
      expireAttempt(attemptId);
      await page.clock.fastForward('05:00');

      await expect(resultPage.notice).toHaveText(TIME_IS_UP);
      await expect(resultPage.score).toHaveText('3 / 5');
    }
  );

  test('TC-TIME-06 without a connection at 00:00 the page says so calmly, and opens the result later', async ({
    examPage,
    resultPage,
    page,
  }) => {
    await examPage.choose(correctOption(testingQuiz.questions[0]));
    await page.context().setOffline(true);
    expireAttempt(attemptId);
    await page.clock.fastForward('05:00');
    await expect(examPage.error).toContainText('Time is up. Your saved answers are handed in for you');
    await expect(examPage.options.first()).toBeDisabled();

    await page.context().setOffline(false);
    await page.clock.fastForward('00:05'); // the page tries again every 5 seconds
    await expect(resultPage.notice).toHaveText(TIME_IS_UP);
    await expect(resultPage.score).toHaveText('1 / 5');
  });

  test('TC-TIME-07 a student who is signed out at 00:00 gets the result after signing in', async ({
    student,
    examPage,
    loginPage,
    resultPage,
    page,
  }) => {
    await examPage.choose(correctOption(testingQuiz.questions[0]));
    await page.context().clearCookies();
    expireAttempt(attemptId);
    await page.clock.fastForward('05:00');

    await loginPage.signIn(student.email, student.password);
    await expect(resultPage.notice).toHaveText(TIME_IS_UP);
    await expect(resultPage.score).toHaveText('1 / 5');
  });
});

test('TC-TIME-05 an answer typed in the last second still counts', async ({
  signedIn,
  createQuiz,
  examPage,
  resultPage,
  page,
}) => {
  const question = { type: 'text', text: 'What is H2O?', answer: ['water'], explanation: '' };
  const quiz = await createQuiz({ questions: [question] });
  const attemptId = await examPage.open(quiz.id);
  // The last second is short, so the page itself types as soon as it shows 00:01.
  await page.evaluate(() => {
    const timer = setInterval(() => {
      if (document.querySelector('#timer').textContent !== '00:01') return;
      clearInterval(timer);
      const field = document.querySelector('#options input');
      field.value = 'water';
      field.dispatchEvent(new Event('input'));
    }, 20);
  });
  setDeadline(attemptId, Date.now() + 5000);
  // The page asks for the real time left when the student looks at it again.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  await expect(resultPage.notice).toHaveText(TIME_IS_UP, { timeout: 15_000 });
  await expect(resultPage.score).toHaveText('1 / 1');
});

test('TC-TIME-04 an exam left open in a closed browser is submitted by the server', async ({
  signedIn,
  examPage,
  context,
}) => {
  const attemptId = await examPage.open(testingQuiz.id);
  await examPage.choose(correctOption(testingQuiz.questions[0]));
  await examPage.page.close();
  expireAttempt(attemptId);

  const page = await context.newPage();
  await page.goto('/dashboard.html');
  await page.getByRole('link', { name: `View result of ${testingQuiz.title}` }).click();
  await expect(page.getByRole('status')).toHaveText(TIME_IS_UP);
  await expect(page.getByTestId('score')).toHaveText('1 / 5');
});
