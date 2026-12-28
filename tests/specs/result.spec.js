const { test, expect } = require('../support/fixtures');
const { testingQuiz, mixedQuiz, correctOption, wrongOption } = require('../support/test-data');

test.describe('Results', () => {
  // Boundary value analysis: the pass mark is 60%, which is 3 of 5.
  const scores = [
    { id: 'TC-RES-01', correct: 0, percent: '0%', outcome: 'Fail' },
    { id: 'TC-RES-02', correct: 2, percent: '40%', outcome: 'Fail' },
    { id: 'TC-RES-03', correct: 3, percent: '60%', outcome: 'Pass', tag: ['@demo', '@smoke'] },
    { id: 'TC-RES-04', correct: 5, percent: '100%', outcome: 'Pass' },
  ];
  for (const { id, correct, percent, outcome, tag } of scores) {
    test(
      `${id} ${correct} of 5 correct gives ${percent} and ${outcome}`,
      { tag },
      async ({ signedIn, examPage, resultPage }) => {
        await examPage.open(testingQuiz.id);
        await examPage.answerInOrder(
          testingQuiz.questions.map((q, i) => (i < correct ? correctOption(q) : wrongOption(q)))
        );
        await examPage.submit();

        await expect(resultPage.score).toHaveText(`${correct} / 5`);
        await expect(resultPage.percent).toHaveText(percent);
        await expect(resultPage.outcome).toHaveText(outcome);
        await expect(resultPage.notice).toBeHidden();
      }
    );
  }

  test('TC-RES-05 the review shows correct, wrong and unanswered questions with explanations', async ({
    signedIn,
    examPage,
    resultPage,
  }) => {
    const [first, second, third] = testingQuiz.questions;
    await examPage.open(testingQuiz.id);
    await examPage.answerInOrder([correctOption(first), wrongOption(second)]);
    await examPage.submit();

    const [item1, item2, item3] = [0, 1, 2].map((i) => resultPage.reviewItems.nth(i));
    await expect(resultPage.reviewItems).toHaveCount(testingQuiz.questions.length);
    await expect(item1).toContainText(`Your answer: ${correctOption(first)} (correct)`);
    await expect(item2).toContainText(`Your answer: ${wrongOption(second)} (wrong)`);
    await expect(item2).toContainText(`Correct answer: ${correctOption(second)}`);
    await expect(item2).toContainText(`Why: ${second.explanation}`);
    await expect(item3).toContainText('Your answer: Not answered (wrong)');
    await expect(item3).toContainText(`Correct answer: ${correctOption(third)}`);
  });

  test('TC-RES-06 an unknown attempt shows an error and no empty review', async ({
    signedIn,
    resultPage,
    page,
  }) => {
    await page.goto('/result.html?attempt=missing');

    await expect(resultPage.error).toHaveText('Attempt not found.');
    await expect(resultPage.reviewHeading).toBeHidden();
    await expect(resultPage.score).toBeHidden();
  });

  test('TC-RES-07 "choose many" needs every correct option and no wrong one', async ({
    signedIn,
    examPage,
    resultPage,
  }) => {
    const [, second, third] = mixedQuiz.questions;
    await examPage.open(mixedQuiz.id);
    await examPage.paletteButton(2).click();
    for (const i of second.answer) await examPage.choose(second.options[i]);
    await examPage.paletteButton(3).click();
    await examPage.choose(third.options[third.answer[0]]); // only one of three
    await examPage.submit();

    await expect(resultPage.reviewItems.nth(1)).toContainText(
      'Your answer: Equivalence partitioning, Boundary value analysis (correct)'
    );
    await expect(resultPage.reviewItems.nth(2)).toContainText('(wrong)');
    await expect(resultPage.score).toHaveText('1 / 4');
  });

  test('TC-RES-08 correct answers stay hidden until the last attempt is used', async ({
    signedIn,
    examPage,
    resultPage,
  }) => {
    await examPage.open(mixedQuiz.id);
    await examPage.submit();
    await expect(resultPage.answersHidden).toContainText('Attempts left: 1.');
    await expect(resultPage.reviewItems.first()).not.toContainText('Correct answer');

    await examPage.open(mixedQuiz.id);
    await examPage.submit();
    await expect(resultPage.reviewItems.first()).toContainText('Correct answer: 101');
    await expect(resultPage.answersHidden).toBeHidden();
  });

  test('TC-RES-09 the print button opens the print window for saving as PDF', async ({
    signedIn,
    examPage,
    resultPage,
    page,
  }) => {
    await page.addInitScript(() => {
      window.print = () => {
        document.body.dataset.printed = 'yes';
      };
    });
    await examPage.open(testingQuiz.id);
    await examPage.submit();
    await resultPage.printButton.click();
    await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');

    await page.emulateMedia({ media: 'print' });
    await expect(resultPage.score).toBeVisible();
    await expect(resultPage.printButton).toBeHidden();
  });

  test('TC-RES-10 one decimal, the student name, and when the answers appear', async ({
    signedIn,
    examPage,
    resultPage,
    createQuiz,
    page,
  }) => {
    const question = (text) => ({ type: 'single', text, options: ['yes', 'no'], answer: 0 });
    const quiz = await createQuiz({
      passPercent: 67,
      closesAt: Date.now() + 60 * 60_000,
      questions: [question('One?'), question('Two?'), question('Three?')],
    });
    await examPage.open(quiz.id);
    await examPage.answerInOrder(['yes', 'yes', 'no']);
    await examPage.submit();

    await expect(resultPage.percent).toHaveText('66.7%');
    await expect(resultPage.outcome).toHaveText('Fail');
    await expect(page.getByRole('definition').filter({ hasText: signedIn.name })).toBeVisible();
    await expect(
      page.getByText(/^Correct answers appear on .+, when everyone has finished\.$/)
    ).toBeVisible();
  });
});
