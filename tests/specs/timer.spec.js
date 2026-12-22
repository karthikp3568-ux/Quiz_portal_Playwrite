const { test, expect } = require('../support/fixtures');
const { testingQuiz, correctOption } = require('../support/test-data');
const { expireAttempt } = require('../support/expire-attempt');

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
