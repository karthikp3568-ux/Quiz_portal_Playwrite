// Practising the questions a student missed, after the exam.
const { test, expect } = require('../support/fixtures');
const { mixedQuiz, testingQuiz, correctOption, wrongOption } = require('../support/test-data');

test.describe('Practice', () => {
  test('TC-PRAC-01 a student practises only the missed questions, and the result stays the same', async ({
    signedIn,
    examPage,
    resultPage,
    practicePage,
  }) => {
    const [first, second, ...others] = testingQuiz.questions;
    await examPage.open(testingQuiz.id);
    await examPage.answerInOrder([wrongOption(first), wrongOption(second), ...others.map(correctOption)]);
    await examPage.submit();
    await resultPage.practiceLink.click();

    await expect(practicePage.progress).toHaveText('Question 1 of 2');
    await expect(practicePage.question(first.text)).toBeVisible();
    await practicePage.answer(wrongOption(first));
    await expect(practicePage.feedback).toContainText(`Correct answer: ${correctOption(first)}`);
    await expect(practicePage.feedback).toContainText(`Why: ${first.explanation}`);
    await practicePage.nextButton.click();
    await practicePage.answer(correctOption(second));
    await expect(practicePage.feedback).toContainText('Right!');
    await practicePage.nextButton.click();
    await expect(practicePage.finished('1 of 2 right this time')).toBeVisible();

    await practicePage.backLink.last().click();
    await expect(resultPage.score).toHaveText('3 / 5');
  });

  test('TC-PRAC-02 practice is offered only when the correct answers are shown and something was missed', async ({
    signedIn,
    examPage,
    resultPage,
    practicePage,
    page,
  }) => {
    // One of two attempts used: the correct answers are still hidden.
    const attemptId = await examPage.open(mixedQuiz.id);
    await examPage.submit();
    await expect(resultPage.answersHidden).toBeVisible();
    await expect(resultPage.practiceLink).toBeHidden();
    await page.goto(`/practice.html?attempt=${attemptId}`);
    await expect(practicePage.error).toHaveText('You can practise once the correct answers are shown.');

    await examPage.open(testingQuiz.id);
    await examPage.answerInOrder(testingQuiz.questions.map(correctOption));
    await examPage.submit();
    await expect(resultPage.percent).toHaveText('100%');
    await expect(resultPage.practiceLink).toBeHidden();
  });

  test('TC-PRAC-03 a short answer works with the keyboard, and an empty one is not marked', async ({
    signedIn,
    examPage,
    resultPage,
    practicePage,
    createQuiz,
  }) => {
    const quiz = await createQuiz({ questions: [{ type: 'text', text: 'What is H2O?', answer: ['water'] }] });
    await examPage.open(quiz.id);
    await examPage.submit();
    await resultPage.practiceLink.click();

    await practicePage.checkButton.click();
    await expect(practicePage.error).toHaveText('Give an answer first.');
    await practicePage.textAnswer.fill(' WATER ');
    await practicePage.textAnswer.press('Enter');
    await expect(practicePage.feedback).toContainText('Right!');
    await expect(practicePage.error).toBeHidden();
  });
});
