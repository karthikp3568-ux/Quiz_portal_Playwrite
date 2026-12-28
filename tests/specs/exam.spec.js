const { test, expect, loginByApi } = require('../support/fixtures');
const { testingQuiz, mixedQuiz, correctOption, wrongOption } = require('../support/test-data');
const { expireAttempt } = require('../support/expire-attempt');
const { ExamPage } = require('../pages/exam.page');

const [first, second, third] = testingQuiz.questions;

test.describe('Taking an exam', () => {
  test.beforeEach(async ({ signedIn, examPage }) => {
    await examPage.open(testingQuiz.id);
  });

  test(
    'TC-EXAM-01 the exam opens on question 1 with nothing selected',
    { tag: '@smoke' },
    async ({ examPage }) => {
      await expect(examPage.progress).toHaveText(`Question 1 of ${testingQuiz.questions.length}`);
      await expect(examPage.question(first.text)).toBeVisible();
      await expect(examPage.options).toHaveCount(first.options.length);
      for (const option of first.options) {
        await expect(examPage.option(option)).not.toBeChecked();
      }
    }
  );

  test('TC-EXAM-02 Previous is off on the first question, and Next becomes Submit exam on the last', async ({
    examPage,
  }) => {
    await expect(examPage.previousButton).toBeDisabled();
    await expect(examPage.nextButton).toBeEnabled();
    await expect(examPage.submitHereButton).toBeHidden();

    await examPage.paletteButton(testingQuiz.questions.length).click();
    await expect(examPage.previousButton).toBeEnabled();
    await expect(examPage.nextButton).toBeHidden();
    await examPage.submitHereButton.click();
    await expect(examPage.dialog).toBeVisible();
  });

  test('TC-EXAM-03 an answer is kept when moving between questions', async ({ examPage }) => {
    await examPage.choose(first.options[0]);
    await examPage.nextButton.click();
    await expect(examPage.question(second.text)).toBeVisible();

    await examPage.previousButton.click();
    await expect(examPage.option(first.options[0])).toBeChecked();
  });

  test('TC-EXAM-04 a student can change an answer', async ({ examPage }) => {
    await examPage.choose(first.options[0]);
    await examPage.choose(first.options[1]);

    await expect(examPage.option(first.options[0])).not.toBeChecked();
    await expect(examPage.option(first.options[1])).toBeChecked();
  });

  test('TC-EXAM-05 the palette jumps to a question and shows its status', async ({ examPage }) => {
    await examPage.paletteButton(3).click();
    await expect(examPage.question(third.text)).toBeVisible();
    await expect(examPage.paletteButton(3)).toHaveAccessibleName('Question 3: not answered');

    await examPage.choose(third.options[0]);
    await expect(examPage.paletteButton(3)).toHaveAccessibleName('Question 3: answered');
  });

  test('TC-EXAM-06 a question can be marked and unmarked for review', async ({ examPage }) => {
    await examPage.reviewButton.click();
    await expect(examPage.paletteButton(1)).toHaveAccessibleName(
      'Question 1: not answered, marked for review'
    );

    await examPage.reviewButton.click();
    await expect(examPage.paletteButton(1)).toHaveAccessibleName('Question 1: not answered');
  });

  test('TC-EXAM-07 answers survive a page refresh', async ({ examPage }) => {
    await examPage.choose(correctOption(first));
    await examPage.refresh();

    await expect(examPage.option(correctOption(first))).toBeChecked();
    await expect(examPage.paletteButton(1)).toHaveAccessibleName('Question 1: answered');
  });

  test('TC-EXAM-08 the submit dialog shows the counts and can be cancelled', async ({ examPage }) => {
    await examPage.answerInOrder([correctOption(first), correctOption(second)]);
    await examPage.andSave(() => examPage.reviewButton.click(), 'review');
    await examPage.submitButton.click();
    await expect(examPage.dialog).toContainText('You have answered 2 of 5 questions.');
    await expect(examPage.dialog).toContainText('Unanswered: 3. Marked for review: 1.');

    await examPage.dialog.getByRole('button', { name: 'Keep working' }).click();
    await expect(examPage.dialog).toBeHidden();
    await expect(examPage.question(second.text)).toBeVisible();
  });

  test('TC-EXAM-09 a submitted exam cannot be taken again', async ({ examPage, resultPage, page }) => {
    await examPage.submit();
    await expect(resultPage.score).toBeVisible();

    await page.goto(`/exam.html?quiz=${testingQuiz.id}`);
    await expect(page).toHaveURL(/\/result\.html\?attempt=/);
  });

  test('TC-EXAM-11 a review mark survives a page refresh', async ({ examPage }) => {
    await examPage.andSave(() => examPage.reviewButton.click(), 'review');
    await examPage.refresh();

    await expect(examPage.reviewButton).toHaveAttribute('aria-pressed', 'true');
    await expect(examPage.paletteButton(1)).toHaveAccessibleName(
      'Question 1: not answered, marked for review'
    );
  });

  test('TC-EXAM-12 an answer can be cleared', async ({ examPage }) => {
    await expect(examPage.clearButton).toBeDisabled();
    await examPage.choose(correctOption(first));
    await examPage.andSave(() => examPage.clearButton.click());
    await expect(examPage.option(correctOption(first))).not.toBeChecked();

    await examPage.refresh();
    await expect(examPage.option(correctOption(first))).not.toBeChecked();
    await expect(examPage.paletteButton(1)).toHaveAccessibleName('Question 1: not answered');
  });

  test('TC-EXAM-13 a choice made offline is kept, named and sent again when the connection is back', async ({
    examPage,
    page,
  }) => {
    await page.context().setOffline(true);
    await examPage.option(first.options[1]).click();
    await expect(examPage.error).toContainText('Not saved yet: question 1.');
    await expect(examPage.saveStatus).toHaveText('Save failed');
    await expect(examPage.option(first.options[1])).toBeChecked();

    await examPage.andSave(() => page.context().setOffline(false));
    await expect(examPage.saveStatus).toHaveText('All changes saved');
    await expect(examPage.error).toBeHidden();
    await expect(examPage.paletteButton(1)).toHaveAccessibleName('Question 1: answered');
  });

  test('TC-EXAM-14 a failed submit keeps the exam open and can be repeated', async ({
    examPage,
    resultPage,
    page,
  }) => {
    await examPage.choose(correctOption(first));
    await page.route('**/api/attempts/*/submit', (route) => route.abort());
    await examPage.submit();
    await expect(examPage.error).toContainText('Your exam was not submitted.');
    await expect(examPage.option(correctOption(first))).toBeEnabled();

    await page.unroute('**/api/attempts/*/submit');
    await examPage.submit();
    await expect(resultPage.score).toHaveText('1 / 5');
  });

  test('TC-EXAM-15 everything is off while the exam is being submitted, and only one request is sent', async ({
    examPage,
    resultPage,
    page,
  }) => {
    let requests = 0;
    let finishSubmit;
    const submitting = new Promise((resolve) => {
      finishSubmit = resolve;
    });
    await page.route('**/api/attempts/*/submit', async (route) => {
      requests += 1;
      await submitting;
      await route.continue();
    });
    await examPage.submitButton.click();
    await examPage.confirmButton.dblclick();

    await expect(examPage.confirmButton).toBeDisabled();
    await expect(page.locator('#options input').first()).toBeDisabled();
    await expect(page.locator('#next')).toBeDisabled();
    await expect(page.locator('#palette button').first()).toBeDisabled();

    finishSubmit();
    await expect(resultPage.score).toBeVisible();
    expect(requests).toBe(1);
  });

  test('TC-EXAM-16 a second tab opens the result after the first tab submits', async ({
    examPage,
    resultPage,
    context,
  }) => {
    const secondTab = new ExamPage(await context.newPage());
    await secondTab.open(testingQuiz.id);

    await examPage.choose(correctOption(first));
    await examPage.submit();
    await expect(resultPage.score).toHaveText('1 / 5');

    await secondTab.option(first.options[0]).click();
    await expect(secondTab.page).toHaveURL(/\/result\.html\?attempt=/);
    await expect(secondTab.page.getByTestId('score')).toHaveText('1 / 5');
  });
});

test('TC-EXAM-10 the exam buttons stay off until the exam has loaded', async ({
  signedIn,
  examPage,
  page,
}) => {
  let finishLoading;
  const loading = new Promise((resolve) => {
    finishLoading = resolve;
  });
  await page.route('**/api/quizzes/*/start', async (route) => {
    await loading;
    await route.continue();
  });
  await page.goto(`/exam.html?quiz=${testingQuiz.id}`);
  await examPage.startButton.click();
  const buttons = [examPage.submitButton, examPage.reviewButton, examPage.nextButton];
  for (const button of buttons) await expect(button).toBeDisabled();

  finishLoading();
  for (const button of buttons) await expect(button).toBeEnabled();
});

test.describe('Question types', () => {
  const [, multiple, , text] = mixedQuiz.questions;

  test.beforeEach(async ({ signedIn, examPage }) => {
    await examPage.open(mixedQuiz.id);
  });

  test('TC-EXAM-17 several options can be chosen and are kept', async ({ examPage }) => {
    await examPage.paletteButton(2).click();
    await examPage.choose(multiple.options[0]);
    await examPage.choose(multiple.options[1]);
    await examPage.andSave(() => examPage.option(multiple.options[1]).uncheck());
    await examPage.choose(multiple.options[2]);
    await examPage.refresh();

    await examPage.paletteButton(2).click();
    await expect(examPage.option(multiple.options[0])).toBeChecked();
    await expect(examPage.option(multiple.options[1])).not.toBeChecked();
    await expect(examPage.option(multiple.options[2])).toBeChecked();
  });

  test('TC-EXAM-18 a typed answer is kept, and blank text counts as unanswered', async ({ examPage }) => {
    await examPage.paletteButton(4).click();
    await examPage.typeAnswer(text.answer[0]);
    await examPage.refresh();
    await examPage.paletteButton(4).click();
    await expect(examPage.textAnswer).toHaveValue(text.answer[0]);
    await expect(examPage.paletteButton(4)).toHaveAccessibleName('Question 4: answered');

    await examPage.typeAnswer('   ');
    await expect(examPage.paletteButton(4)).toHaveAccessibleName('Question 4: not answered');
  });

  test('TC-EXAM-19 a typed answer that failed to save is kept and sent again', async ({
    examPage,
    resultPage,
    page,
  }) => {
    await examPage.paletteButton(4).click();
    await page.route('**/api/attempts/*/answers', (route) => route.abort());
    await examPage.textAnswer.fill(text.answer[0]);
    await expect(examPage.saveStatus).toHaveText('Save failed');
    await expect(examPage.textAnswer).toHaveValue(text.answer[0]);
    await expect(examPage.paletteButton(4)).toHaveAccessibleName('Question 4: not answered');

    // The connection comes back only after the dialog has opened, so submitting itself must send it.
    await examPage.submitButton.click();
    await expect(examPage.dialog).toContainText('You have answered 0 of 4 questions.');
    await page.unroute('**/api/attempts/*/answers');
    await examPage.confirmButton.click();
    await expect(resultPage.score).toHaveText('1 / 4');
  });

  test('TC-EXAM-20 an answer typed just before submitting is not lost', async ({ examPage, resultPage }) => {
    await examPage.paletteButton(4).click();
    await examPage.textAnswer.fill('  SMOKE   Testing ');
    await examPage.submitButton.click();
    await expect(examPage.dialog).toContainText('You have answered 1 of 4 questions.');
    await examPage.confirmButton.click();

    await expect(resultPage.score).toHaveText('1 / 4');
  });
});

test.describe('Start screen and safe saving', () => {
  test('TC-EXAM-21 a shared link shows the start screen and uses no attempt before Start now', async ({
    signedIn,
    examPage,
    page,
  }) => {
    await page.goto(`/exam.html?quiz=${testingQuiz.id}`);
    await expect(page.getByRole('heading', { name: 'Before you start' })).toBeVisible();
    await expect(page.getByText('This is attempt 1 of 1.')).toBeVisible();
    await expect(examPage.timer).toBeHidden();
    const card = await (await page.request.get(`/api/quizzes/${testingQuiz.id}`)).json();
    expect(card.attemptsUsed).toBe(0);

    await examPage.start();
    await expect(examPage.timer).toHaveText(/^0[45]:\d\d$/);
  });

  test('TC-EXAM-22 a running exam shows the time left before it is resumed', async ({
    signedIn,
    examPage,
    page,
  }) => {
    await examPage.open(testingQuiz.id);
    await page.goto('/dashboard.html');
    await page.goto(`/exam.html?quiz=${testingQuiz.id}`);

    await expect(page.getByRole('heading', { name: 'Your exam is running' })).toBeVisible();
    await expect(examPage.startButton).toHaveText(/^Resume, 0[45]:\d\d left$/);
    // The time goes on while the student looks at it.
    const first = await examPage.startButton.innerText();
    await expect(examPage.startButton).not.toHaveText(first);
  });

  test('TC-EXAM-23 moving the computer clock does not change the time left', async ({
    signedIn,
    examPage,
    page,
  }) => {
    await page.clock.install();
    await examPage.open(testingQuiz.id);
    await page.clock.pauseAt(Date.now() + 10_000);
    const before = await examPage.secondsLeft();

    await page.clock.setSystemTime(Date.now() + 60 * 60_000); // one hour forward
    await page.clock.runFor(1000);
    expect(await examPage.secondsLeft()).toBe(before - 1);
    await expect(page).toHaveURL(/\/exam\.html/);
  });

  test('TC-EXAM-24 a refresh keeps the current question', async ({ signedIn, examPage }) => {
    await examPage.open(testingQuiz.id);
    await examPage.paletteButton(3).click();
    await examPage.refresh();

    await expect(examPage.progress).toHaveText('Question 3 of 5');
  });

  test('TC-EXAM-25 typing without a pause is saved at least once a second', async ({
    signedIn,
    examPage,
    page,
  }) => {
    await examPage.open(mixedQuiz.id);
    await examPage.paletteButton(4).click();
    let saves = 0;
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/answers')) saves += 1;
    });
    await examPage.textAnswer.pressSequentially('smoke testing', { delay: 250 }); // over 3 seconds

    expect(saves).toBeGreaterThanOrEqual(2);
  });

  test('TC-EXAM-26 when the session ends, the exam stays open and says what to do', async ({
    signedIn,
    examPage,
    page,
  }) => {
    await examPage.open(testingQuiz.id);
    await page.context().clearCookies();
    await examPage.option(first.options[1]).click();

    await expect(examPage.error).toContainText('Not saved yet: question 1. Your session ended.');
    await expect(page).toHaveURL(/\/exam\.html/);
    await expect(examPage.option(first.options[1])).toBeChecked();
  });

  test('TC-EXAM-27 the submit dialog counts answers saved in another tab', async ({
    signedIn,
    examPage,
    context,
    browserName,
  }) => {
    // Two exam tabs in WebKit are slow on a busy computer, so this test gets three times the time there.
    test.slow(browserName === 'webkit');
    await examPage.open(testingQuiz.id);
    const secondTab = new ExamPage(await context.newPage());
    await secondTab.open(testingQuiz.id);
    await secondTab.answerInOrder([correctOption(first), correctOption(second)]);

    // The student goes back to the first tab. WebKit slows down a tab that is not in front.
    await examPage.page.bringToFront();
    await examPage.submitButton.click();
    await expect(examPage.dialog).toContainText('You have answered 2 of 5 questions.');
  });

  test('TC-EXAM-28 line breaks stay, long words wrap on a phone, and short answers get no autocorrect', async ({
    signedIn,
    examPage,
    createQuiz,
    page,
  }) => {
    const quiz = await createQuiz({
      questions: [
        { type: 'single', text: `Line one\nLine two ${'x'.repeat(300)}`, options: ['a', 'b'], answer: 0 },
        { type: 'text', text: 'Name the test type.', answer: ['smoke'] },
      ],
    });
    await page.setViewportSize({ width: 375, height: 700 });
    await examPage.switchFullScreenOff(); // full screen would change the size of the page
    await examPage.open(quiz.id);

    await expect(page.locator('#question-text')).toHaveCSS('white-space', 'pre-wrap');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await examPage.paletteButton(2).click();
    await expect(examPage.textAnswer).toHaveAttribute('spellcheck', 'false');
    await expect(examPage.textAnswer).toHaveAttribute('autocorrect', 'off');
  });

  test('TC-EXAM-29 leaving the exam page is counted and shown, a refresh is not', async ({
    signedIn,
    examPage,
    page,
  }) => {
    await examPage.open(testingQuiz.id);
    await examPage.leaveAndComeBack();
    await expect(examPage.leftNote).toHaveText('You left the exam page 1 time. Your teacher can see this.');

    await examPage.refresh();
    await expect(examPage.progress).toBeVisible();
    await expect(examPage.leftNote).toBeHidden();
    // Coming back through the start screen counts too.
    await page.goto(`/exam.html?quiz=${testingQuiz.id}`);
    await examPage.start();
    await expect(examPage.leftNote).toContainText('2 times');
  });

  test('TC-EXAM-30 the student is told about an answer that did not arrive before the time ran out', async ({
    signedIn,
    examPage,
    resultPage,
    page,
  }) => {
    const attemptId = await examPage.open(testingQuiz.id);
    await examPage.choose(correctOption(first));
    await examPage.paletteButton(2).click();
    await page.context().setOffline(true);
    await examPage.option(correctOption(second)).click();
    await expect(examPage.error).toContainText('Not saved yet: question 2.');
    expireAttempt(attemptId);
    await page.context().setOffline(false);

    await expect(resultPage.score).toHaveText('1 / 5');
    await expect(resultPage.notice).toHaveText(
      'Time is up. The exam was submitted automatically. 1 answer did not reach the server in time and is not counted.'
    );
  });

  test('TC-EXAM-31 the exam runs in full screen, and the questions are hidden outside it', async ({
    signedIn,
    examPage,
  }) => {
    await examPage.open(testingQuiz.id);
    await examPage.waitForFullScreen();
    await examPage.choose(correctOption(first));

    await examPage.leaveFullScreen();
    await expect(examPage.backToExamButton).toBeVisible();
    await expect(examPage.question(first.text)).toBeHidden();
    await expect(examPage.timer).toBeVisible(); // the time keeps running
    await examPage.backToExamButton.click();

    await examPage.waitForFullScreen();
    await expect(examPage.option(correctOption(first))).toBeChecked();
    await expect(examPage.leftNote).toContainText('1 time.');
  });

  test('TC-EXAM-32 copying, pasting, dragging, right-clicking and printing are off, typing works', async ({
    signedIn,
    examPage,
    page,
  }) => {
    await examPage.open(mixedQuiz.id);
    const actions = ['copy', 'cut', 'paste', 'dragstart', 'drop', 'contextmenu'];
    expect(await examPage.allowedActions(actions)).toEqual([]);
    await expect(examPage.note).toHaveText('Copying and pasting are off during the exam.');
    // Ctrl+A does not select the question.
    await page.keyboard.press('ControlOrMeta+a');
    expect(await page.evaluate(() => getSelection().toString())).not.toContain(mixedQuiz.questions[0].text);

    await examPage.paletteButton(4).click();
    await examPage.typeAnswer('my own words');
    await expect(examPage.textAnswer).toHaveValue('my own words');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#question-text')).toBeHidden();
  });

  test('TC-EXAM-33 a window beside the exam is noticed too, and one absence counts once', async ({
    signedIn,
    examPage,
    page,
  }) => {
    await examPage.open(testingQuiz.id);
    // The exam page stays visible, it only loses the focus.
    await page.evaluate(() => {
      dispatchEvent(new Event('blur'));
      dispatchEvent(new Event('focus'));
    });
    await expect(examPage.leftNote).toContainText('1 time.');
    // Leaving full screen for another app sends several signals.
    await examPage.leaveFullScreen();
    await examPage.leaveAndComeBack();
    await examPage.backToExamButton.click();
    await expect(examPage.leftNote).toContainText('2 times.');
  });

  test('TC-EXAM-35 a refresh does not lose an answer that could not be saved yet', async ({
    signedIn,
    examPage,
    resultPage,
    page,
  }) => {
    await examPage.open(testingQuiz.id);
    await page.route('**/answers', (route) => route.abort());
    await examPage.option(correctOption(first)).click();
    await expect(examPage.error).toContainText('Not saved yet: question 1.');

    await page.unroute('**/answers');
    await examPage.refresh();
    await expect(examPage.option(correctOption(first))).toBeChecked();
    await expect(examPage.saveStatus).toHaveText('All changes saved');
    await examPage.submit();
    await expect(resultPage.score).toHaveText('1 / 5');
  });

  test('TC-EXAM-36 an old unsaved answer never replaces a newer one from another computer', async ({
    signedIn,
    examPage,
    newClient,
    page,
  }) => {
    const attemptId = await examPage.open(testingQuiz.id);
    await page.route('**/answers', (route) => route.abort());
    await examPage.option(wrongOption(first)).click();
    await expect(examPage.error).toContainText('Not saved yet: question 1.');

    // The student goes on at another computer, and later comes back to this one.
    const other = await newClient((client) => loginByApi(client, signedIn));
    const data = { questionId: first.id, answer: first.answer };
    expect((await other.put(`/api/attempts/${attemptId}/answers`, { data })).status()).toBe(204);
    await loginByApi(page.request, signedIn);
    await page.unroute('**/answers');
    await examPage.refresh();
    await expect(examPage.option(correctOption(first))).toBeChecked();
  });

  // The student waits on the start page. The quiz opens at 00:00, or earlier if the teacher changes the time.
  const openings = [
    { id: 'TC-EXAM-37', name: 'at 00:00', opensIn: 20_000, wait: 21_000, shown: /^Opens in 00:[12]\d\./ },
    {
      id: 'TC-EXAM-38',
      name: 'when the teacher opens it early',
      opensIn: 600_000,
      wait: 31_000,
      shown: /^Opens in (10:00|09:\d\d)\./,
    },
  ];
  for (const { id, name, opensIn, wait, shown } of openings) {
    test(`${id} the Start button appears on the waiting start page ${name}`, async ({
      signedIn,
      examPage,
      createQuiz,
      teacherClient,
      page,
    }) => {
      const quiz = await createQuiz({ opensAt: Date.now() + opensIn });
      await page.clock.install();
      await page.goto(`/exam.html?quiz=${quiz.id}`);
      await expect(examPage.timer).toHaveText(shown);
      await expect(examPage.startButton).toBeHidden();

      // The server has its own clock, so the teacher opens the quiz there.
      const url = `/api/teacher/quizzes/${quiz.id}`;
      const now = await (await teacherClient.get(url)).json();
      expect((await teacherClient.put(url, { data: { ...now, opensAt: null } })).status()).toBe(200);
      await page.clock.fastForward(wait);
      await expect(examPage.startButton).toBeFocused();
      await examPage.start();
      await expect(examPage.progress).toHaveText('Question 1 of 2');
    });
  }

  test('TC-EXAM-39 with only the keyboard: Enter starts, a letter chooses, Enter goes on', async ({
    signedIn,
    examPage,
    page,
  }) => {
    await page.goto(`/exam.html?quiz=${testingQuiz.id}`);
    await examPage.startButton.press('Enter');
    await expect(examPage.question(first.text)).toBeFocused();
    await page.keyboard.press('b');
    await expect(examPage.option(first.options[1])).toBeChecked();
    await page.keyboard.press('Enter');
    await expect(examPage.progress).toHaveText('Question 2 of 5');
  });

  test('TC-EXAM-40 on a slow connection a refresh keeps the newest of two quick choices', async ({
    signedIn,
    examPage,
    page,
  }) => {
    await examPage.open(testingQuiz.id);
    // The first choice reaches the server, but the page never gets the reply. The second one waits for it.
    let arrived;
    const firstArrived = new Promise((resolve) => {
      arrived = resolve;
    });
    let slow = true;
    await page.route('**/answers', async (route) => {
      if (!slow) return route.continue();
      await route.fetch();
      arrived();
    });
    await examPage.option(first.options[0]).click();
    await firstArrived;
    await examPage.option(first.options[1]).click();

    slow = false;
    await examPage.refresh();
    await expect(examPage.option(first.options[1])).toBeChecked();
    await expect(examPage.saveStatus).toHaveText('All changes saved');
  });

  test('TC-EXAM-41 the start page says so when the quiz is unpublished while a student waits', async ({
    signedIn,
    examPage,
    createQuiz,
    teacherClient,
    page,
  }) => {
    const quiz = await createQuiz({ opensAt: Date.now() + 10 * 60_000 });
    await page.clock.install();
    await page.goto(`/exam.html?quiz=${quiz.id}`);
    await expect(examPage.timer).toBeVisible();

    await teacherClient.put(`/api/teacher/quizzes/${quiz.id}/published`, { data: { published: false } });
    await page.clock.fastForward('00:31');
    await expect(examPage.error).toHaveText('This quiz is not available any more. Ask your teacher.');
    await expect(examPage.timer).toBeHidden();
  });

  test('TC-EXAM-42 when the time runs out on the start page, the result opens and not another try', async ({
    signedIn,
    examPage,
    createQuiz,
    page,
  }) => {
    const quiz = await createQuiz({ maxAttempts: 2 });
    const attemptId = await examPage.open(quiz.id);
    await page.clock.install();
    await page.goto(`/exam.html?quiz=${quiz.id}`);
    await expect(examPage.startButton).toHaveText(/^Resume/);

    expireAttempt(attemptId);
    await page.clock.fastForward('00:31');
    await expect(page).toHaveURL(new RegExp(`/result\\.html\\?attempt=${attemptId}`));
  });

  test('TC-EXAM-43 leaving in the same tab is counted, also when the student refreshes after coming back', async ({
    signedIn,
    examPage,
    page,
  }) => {
    await examPage.open(testingQuiz.id);
    await page.goto('/dashboard.html');
    await page.goBack();
    await expect(examPage.startButton).toHaveText(/^Resume/);
    await page.reload();
    await examPage.start();
    await expect(examPage.leftNote).toHaveText('You left the exam page 1 time. Your teacher can see this.');
  });

  test('TC-EXAM-44 the clock follows when the teacher gives 5 more minutes', async ({
    signedIn,
    examPage,
    createQuiz,
    teacherClient,
    page,
  }) => {
    const quiz = await createQuiz();
    await page.clock.install();
    await examPage.open(quiz.id);
    await expect(examPage.timer).toHaveText(/^(10:00|09:\d\d)$/);

    await teacherClient.post(`/api/teacher/quizzes/${quiz.id}/extra-time`);
    await page.clock.fastForward('00:10'); // the page asks every 10 seconds
    await expect(examPage.note).toHaveText('Your teacher gave you 5 more minutes.');
    await expect(examPage.timer).toHaveText(/^14:\d\d$/);
  });

  // The page has not heard of the extra time when it reaches 00:00, so it asks once more before it submits.
  for (const { id, name, offline } of [
    { id: 'TC-EXAM-45', name: 'in the last seconds', offline: false },
    { id: 'TC-EXAM-46', name: 'while the student has no connection', offline: true },
  ]) {
    test(`${id} the exam goes on when the teacher gives more time ${name}`, async ({
      signedIn,
      examPage,
      createQuiz,
      teacherClient,
      page,
    }) => {
      const quiz = await createQuiz();
      await page.clock.install();
      await examPage.open(quiz.id);
      await page.context().setOffline(offline);
      await teacherClient.post(`/api/teacher/quizzes/${quiz.id}/extra-time`);
      await page.clock.fastForward('10:00');
      if (offline) {
        await expect(examPage.error).toContainText('Time is up.');
        await page.context().setOffline(false);
        await page.clock.fastForward('00:05'); // the page tries again every 5 seconds
      }
      await expect(examPage.note).toHaveText('Your teacher gave you 5 more minutes.');
      await expect(examPage.timer).toHaveText(/^14:\d\d$/);
      await expect(examPage.error).toBeHidden();
      await examPage.choose('2');
    });
  }

  test('TC-EXAM-34 a browser without full screen, such as Safari on an iPhone, can still take the exam', async ({
    signedIn,
    examPage,
    resultPage,
    page,
  }) => {
    await examPage.switchFullScreenOff();
    await examPage.open(testingQuiz.id);
    await page.reload();
    await examPage.choose(correctOption(first));
    await examPage.submit();
    await expect(resultPage.score).toHaveText('1 / 5');
  });
});
