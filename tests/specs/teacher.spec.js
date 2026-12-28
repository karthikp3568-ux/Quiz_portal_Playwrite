const fs = require('node:fs');
const { test, expect, loginAsTeacher, registerByApi, loginByApi } = require('../support/fixtures');
const { newQuiz, newStudent, testingQuiz } = require('../support/test-data');
const { QuizEditorPage } = require('../pages/quiz-editor.page');

const questions = [
  { type: 'single', text: 'Capital of France?', options: ['Rome', 'Paris', 'Madrid', 'Berlin'], answer: 1 },
  { type: 'multiple', text: 'Which are even?', options: ['1', '2', '3', '4'], answer: [1, 3] },
  { type: 'text', text: 'What is H2O?', answer: ['water'] },
];

async function studentSees(client, title) {
  const quizzes = await (await client.get('/api/quizzes')).json();
  return quizzes.some((quiz) => quiz.title === title);
}

// Takes a whole exam through the API. "answers" are in the order of the questions.
async function takeQuiz(client, quiz, answers) {
  const { attemptId } = await (await client.post(`/api/quizzes/${quiz.id}/start`, { data: {} })).json();
  for (const [i, answer] of answers.entries()) {
    const data = { questionId: quiz.questions[i].id, answer };
    expect((await client.put(`/api/attempts/${attemptId}/answers`, { data })).status()).toBe(204);
  }
  expect((await client.post(`/api/attempts/${attemptId}/submit`)).status()).toBe(204);
  return attemptId;
}

test.describe('Teacher panel', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsTeacher(page.request);
  });

  test(
    'TC-TEACH-01 a teacher creates a quiz with every question type',
    { tag: '@smoke' },
    async ({ teacherPage, editorPage, teacherClient, newStudentClient }) => {
      test.slow(); // three question cards take long on a busy computer
      const { title } = newQuiz();
      await teacherPage.open();
      await teacherPage.newQuizLink.click();
      await editorPage.title.fill(title);
      await editorPage.published.check();
      await editorPage.shuffle.uncheck(); // the answers below follow this order
      await editorPage.addQuestionButton.click();
      await editorPage.addQuestionButton.click();
      for (const [i, question] of questions.entries()) await editorPage.fillQuestion(i + 1, question);
      await editorPage.saveButton.click();

      await expect(teacherPage.notice).toHaveText('Quiz saved.');
      await expect(teacherPage.row(title)).toContainText('Published');

      // A student can take it, and the answers chosen in the editor are the correct ones.
      const all = await (await teacherClient.get('/api/teacher/quizzes')).json();
      const { id } = all.find((quiz) => quiz.title === title);
      const quiz = await (await teacherClient.get(`/api/teacher/quizzes/${id}`)).json();
      const student = await newStudentClient();
      const attemptId = await takeQuiz(student, quiz, [1, [3, 1], 'Water']);
      const result = await (await student.get(`/api/attempts/${attemptId}/result`)).json();
      expect(result).toMatchObject({ score: 3, total: 3, passed: true });

      await teacherClient.delete(`/api/teacher/quizzes/${id}`);
    }
  );

  test('TC-TEACH-02 an unfinished question blocks publishing, but the draft can be saved', async ({
    teacherPage,
    editorPage,
    page,
  }) => {
    const { title } = newQuiz();
    await editorPage.open();
    await expect(editorPage.shuffle).toBeChecked(); // on unless switched off
    await editorPage.title.fill(title);
    await editorPage.fillQuestion(1, { ...questions[0], answer: [] });
    await editorPage.published.check();
    await editorPage.saveButton.click();
    await expect(editorPage.error).toHaveText('Not ready to publish. Question 1: Mark the correct option.');
    await expect(editorPage.question(1).getByLabel('Question text')).toBeFocused();
    await expect(page).toHaveURL('/quiz-editor.html');

    await editorPage.published.uncheck();
    await editorPage.saveButton.click();
    await expect(teacherPage.notice).toHaveText('Quiz saved.');
    await expect(teacherPage.row(title)).toContainText('Draft');
    await teacherPage.action('Delete', title).click();
    await teacherPage.dialog.getByRole('button', { name: 'Yes, delete' }).click();
  });

  test('TC-TEACH-03 editing a quiz keeps its questions', async ({ teacherPage, editorPage, createQuiz }) => {
    const quiz = await createQuiz({ questions });
    await teacherPage.open();
    await teacherPage.action('Edit', quiz.title).click();
    await expect(editorPage.questions).toHaveCount(3);
    await expect(editorPage.question(1).getByLabel('Option 2 is correct')).toBeChecked();
    await expect(editorPage.question(2).getByLabel('Option 4 is correct')).toBeChecked();
    await expect(editorPage.question(3).getByLabel('Accepted answers')).toHaveValue('water');

    await editorPage.title.fill(`${quiz.title} v2`);
    await editorPage.question(2).getByRole('button', { name: 'Remove question' }).click();
    await editorPage.saveButton.click();
    await expect(teacherPage.notice).toHaveText('Quiz saved.');
    await teacherPage.action('Edit', `${quiz.title} v2`).click();
    await expect(editorPage.questions).toHaveCount(2);
    await expect(editorPage.question(2).getByLabel('Question text')).toHaveValue('What is H2O?');
  });

  test('TC-TEACH-04 a draft stays hidden from students until it is published', async ({
    teacherPage,
    editorPage,
    createQuiz,
    newStudentClient,
  }) => {
    const quiz = await createQuiz({ published: false });
    const student = await newStudentClient();
    expect(await studentSees(student, quiz.title)).toBe(false);
    expect((await student.post(`/api/quizzes/${quiz.id}/start`, { data: {} })).status()).toBe(404);

    await editorPage.open(quiz.id);
    await editorPage.published.check();
    await editorPage.saveButton.click();
    await expect(teacherPage.notice).toHaveText('Quiz saved.');
    expect(await studentSees(student, quiz.title)).toBe(true);
  });

  test('TC-TEACH-05 deleting asks first, and a quiz students have taken is unpublished instead', async ({
    teacherPage,
    createQuiz,
    newStudentClient,
  }) => {
    const unused = await createQuiz();
    const taken = await createQuiz();
    const student = await newStudentClient();
    const attemptId = await takeQuiz(student, taken, [1, 1]);

    await teacherPage.open();
    await teacherPage.action('Delete', unused.title).click();
    await teacherPage.dialog.getByRole('button', { name: 'Keep quiz' }).click();
    await expect(teacherPage.row(unused.title)).toBeVisible();
    await teacherPage.action('Delete', unused.title).click();
    await teacherPage.dialog.getByRole('button', { name: 'Yes, delete' }).click();
    await expect(teacherPage.row(unused.title)).toHaveCount(0);

    await teacherPage.action('Delete', taken.title).click();
    await teacherPage.dialog.getByRole('button', { name: 'Yes, delete' }).click();
    await expect(teacherPage.error).toHaveText(
      'Students have taken this quiz, so it cannot be deleted. Unpublish it instead.'
    );
    await teacherPage.action('Unpublish', taken.title).click();
    await expect(teacherPage.row(taken.title)).toContainText('Draft');
    expect(await studentSees(student, taken.title)).toBe(false);
    const result = await student.get(`/api/attempts/${attemptId}/result`);
    expect((await result.json()).score).toBe(2);
  });

  test("TC-TEACH-06 the results page shows statistics and opens a student's answers", async ({
    teacherPage,
    resultPage,
    createQuiz,
    newStudentClient,
    page,
  }) => {
    const quiz = await createQuiz({ passPercent: 60 });
    await takeQuiz(await newStudentClient(), quiz, [1, 1]); // 100%, pass
    await takeQuiz(await newStudentClient(), quiz, [1, 0]); // 50%, fail

    await teacherPage.open();
    await teacherPage.action('Results', quiz.title).click();
    await expect(page.getByTestId('submissions')).toHaveText('2');
    await expect(page.getByTestId('average')).toHaveText('75%');
    await expect(page.getByTestId('pass-rate')).toHaveText('50%');
    const analysis = page.getByRole('table', { name: 'Question analysis' });
    await expect(analysis.getByRole('row', { name: quiz.questions[0].text })).toContainText('100%');
    await expect(analysis.getByRole('row', { name: quiz.questions[1].text })).toContainText('50%');

    const attempts = page.getByRole('table', { name: 'Student attempts' });
    await attempts.getByRole('row').filter({ hasText: 'Fail' }).getByRole('link').click();
    await expect(resultPage.score).toHaveText('1 / 2');
    await expect(resultPage.reviewItems.nth(1)).toContainText('Your answer: 3 (wrong)');
  });

  test('TC-TEACH-07 a question can be copied from the question bank', async ({
    teacherPage,
    editorPage,
    createQuiz,
  }) => {
    const quiz = await createQuiz();
    const wanted = testingQuiz.questions[2];
    await editorPage.open(quiz.id);
    await expect(editorPage.questions).toHaveCount(2);
    await editorPage.bankButton.click();
    await editorPage.bank.getByLabel('Search questions').fill('without looking at the internal code');
    await editorPage.bank.getByRole('button', { name: `Add: ${wanted.text}` }).click();
    await editorPage.bank.getByRole('button', { name: 'Done', exact: true }).click();

    await expect(editorPage.question(3).getByLabel('Question text')).toHaveValue(wanted.text);
    await expect(editorPage.question(3).getByLabel('Option 1 is correct')).toBeChecked();
    await editorPage.saveButton.click();
    await expect(teacherPage.row(quiz.title).getByRole('cell').nth(2)).toHaveText('3');
  });

  test('TC-TEACH-11 a draft is published from the list', async ({
    teacherPage,
    createQuiz,
    newStudentClient,
  }) => {
    const quiz = await createQuiz({ published: false });
    const student = await newStudentClient();
    await teacherPage.open();
    await teacherPage.action('Publish', quiz.title).click();

    await expect(teacherPage.notice).toHaveText(`"${quiz.title}" is published.`);
    await expect(teacherPage.row(quiz.title)).toContainText('Published');
    expect(await studentSees(student, quiz.title)).toBe(true);
  });

  test('TC-TEACH-12 Duplicate makes a draft copy on the server and opens it', async ({
    teacherPage,
    editorPage,
    createQuiz,
    teacherClient,
    page,
  }) => {
    const quiz = await createQuiz({ opensAt: Date.now() + 60 * 60_000 });
    await teacherPage.open();
    await teacherPage.action('Duplicate', quiz.title).click();

    await expect(editorPage.title).toHaveValue(`${quiz.title} (copy)`);
    await expect(editorPage.published).not.toBeChecked();
    await expect(editorPage.opens).toHaveValue('');
    await expect(editorPage.questions).toHaveCount(2);
    const copyId = new URL(page.url()).searchParams.get('quiz');
    await teacherClient.delete(`/api/teacher/quizzes/${copyId}`);
  });

  test('TC-TEACH-13 a teacher previews a draft, and it does not count in the results', async ({
    teacherPage,
    examPage,
    resultPage,
    createQuiz,
    page,
  }) => {
    const quiz = await createQuiz({ published: false });
    await teacherPage.open();
    await teacherPage.action('Preview', quiz.title).click();
    await expect(page.getByText('Preview as a student.')).toBeVisible();
    await examPage.start();
    await examPage.choose('2');
    await examPage.submit();

    await expect(resultPage.notice).toHaveText('This was a preview. It is not counted in any results.');
    await page.goto(`/quiz-results.html?quiz=${quiz.id}`);
    await expect(page.getByTestId('submissions')).toHaveText('0');
  });

  test('TC-TEACH-14 opening and closing times are saved', async ({ teacherPage, editorPage, createQuiz }) => {
    const quiz = await createQuiz();
    await editorPage.open(quiz.id);
    await editorPage.opens.fill('2031-05-04T09:30');
    await editorPage.closes.fill('2031-05-04T10:30');
    await editorPage.saveButton.click();
    await expect(teacherPage.row(quiz.title)).toContainText('Opens');

    await editorPage.open(quiz.id);
    await expect(editorPage.opens).toHaveValue('2031-05-04T09:30');
    await expect(editorPage.closes).toHaveValue('2031-05-04T10:30');
  });

  test('TC-TEACH-15 a save from an outdated window is refused with a clear message', async ({
    editorPage,
    createQuiz,
    context,
  }) => {
    const quiz = await createQuiz();
    const other = new QuizEditorPage(await context.newPage());
    await other.open(quiz.id);
    await expect(other.title).toHaveValue(quiz.title);
    await editorPage.open(quiz.id);
    await editorPage.title.fill(`${quiz.title} A`);
    await editorPage.saveButton.click();
    await expect(editorPage.page).toHaveURL(/\/teacher\.html/);

    await other.title.fill(`${quiz.title} B`);
    await other.saveButton.click();
    await expect(other.error).toHaveText(
      'This quiz was changed in another window. Reload the page to get the latest version.'
    );
  });

  test('TC-TEACH-16 after the answer key is fixed, the editor marks the old results again', async ({
    editorPage,
    createQuiz,
    newStudentClient,
    page,
  }) => {
    const quiz = await createQuiz();
    const student = await newStudentClient();
    const attemptId = await takeQuiz(student, quiz, [1, 0]); // "3" for 2 + 2, wrong with the old key
    await editorPage.open(quiz.id);
    await editorPage.question(2).getByLabel('Option 1 is correct').check();
    await editorPage.saveButton.click();
    await page.getByRole('button', { name: 'Mark 1 result again' }).click();

    await expect(page.getByText('1 result marked again.')).toBeVisible();
    const result = await (await student.get(`/api/attempts/${attemptId}/result`)).json();
    expect(result.percent).toBe(100);
  });

  test('TC-TEACH-17 when the session ends, the editor keeps the work and says what to do', async ({
    editorPage,
    page,
  }) => {
    await editorPage.open();
    await editorPage.title.fill('Unsaved work');
    await page.context().clearCookies();
    await editorPage.saveButton.click();

    await expect(editorPage.error).toHaveText(
      'Your session ended. Sign in again in a new tab, then save again here.'
    );
    await expect(page).toHaveURL('/quiz-editor.html');
    await expect(editorPage.title).toHaveValue('Unsaved work');
  });

  test('TC-TEACH-18 an error from the server goes to the question it names', async ({
    editorPage,
    createQuiz,
    page,
  }) => {
    const quiz = await createQuiz({ questions });
    // The server's reply is replaced, so any error can be tested without breaking the data.
    await page.route(`**/api/teacher/quizzes/${quiz.id}`, (route) =>
      route.request().method() === 'PUT'
        ? route.fulfill({ status: 400, json: { error: 'Question 3: keep it shorter.', question: 3 } })
        : route.continue()
    );
    await editorPage.open(quiz.id);
    await editorPage.saveButton.click();

    await expect(editorPage.error).toHaveText('Question 3: keep it shorter.');
    await expect(editorPage.question(3).getByLabel('Question text')).toBeFocused();
  });

  test('TC-TEACH-19 the results list every student with a status, and filter them', async ({
    createQuiz,
    newStudentClient,
    page,
  }) => {
    const quiz = await createQuiz({ passPercent: 60 });
    await takeQuiz(await newStudentClient(), quiz, [1, 1]);
    await takeQuiz(await newStudentClient(), quiz, [0, 0]);
    await (await newStudentClient()).post(`/api/quizzes/${quiz.id}/start`, { data: {} });
    await page.goto(`/quiz-results.html?quiz=${quiz.id}`);

    const rows = page.getByRole('table', { name: 'Students' }).getByRole('row');
    for (const [status, text] of [
      ['passed', 'Passed'],
      ['failed', 'Failed'],
      ['writing', 'Writing'],
    ]) {
      await page.getByLabel('Show').selectOption(status);
      await expect(rows).toHaveCount(2); // the heading and one student
      await expect(rows.nth(1)).toContainText(text);
    }
    await page.getByLabel('Show').selectOption('not-taken');
    await expect(rows.nth(1)).toContainText('Not taken');
  });

  test('TC-TEACH-20 one student gets another try, and only that student can retake', async ({
    createQuiz,
    newStudentClient,
    page,
  }) => {
    const quiz = await createQuiz();
    const students = [await newStudentClient(), await newStudentClient()];
    for (const student of students) await takeQuiz(student, quiz, [0, 0]);
    await page.goto(`/quiz-results.html?quiz=${quiz.id}`);
    await page.getByLabel('Show').selectOption('failed');
    await page.getByRole('button', { name: 'Allow another try: Test Student' }).first().click();

    await expect(page.getByRole('status')).toHaveText('Test Student can take the quiz once more.');
    const canRetake = async (client) =>
      (await (await client.get(`/api/quizzes/${quiz.id}`)).json()).canRetake;
    const results = [await canRetake(students[0]), await canRetake(students[1])];
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  test('TC-TEACH-21 the analysis counts each choice and says when to check the answer key', async ({
    createQuiz,
    newStudentClient,
    page,
  }) => {
    const quiz = await createQuiz();
    for (let i = 0; i < 3; i += 1) await takeQuiz(await newStudentClient(), quiz, [2, 1]); // "3" for 1 + 1
    await page.goto(`/quiz-results.html?quiz=${quiz.id}`);

    const row = page.getByRole('table', { name: 'Question analysis' }).getByRole('row', {
      name: quiz.questions[0].text,
    });
    await expect(row.getByRole('list', { name: 'Choices for question 1' })).toContainText('3: 3');
    await expect(row).toContainText('Check the answer key');
  });

  test('TC-TEACH-22 the CSV has the student names, starts with a UTF-8 mark and is safe for Excel', async ({
    createQuiz,
    newClient,
    page,
  }) => {
    const quiz = await createQuiz();
    const tricky = newStudent({ name: '=1+1' });
    const client = await newClient(async (c) => {
      await registerByApi(c, tricky);
      await loginByApi(c, tricky);
    });
    await takeQuiz(client, quiz, [1, 1]);
    await page.goto(`/quiz-results.html?quiz=${quiz.id}`);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download as CSV' }).click();
    const text = fs.readFileSync(await (await download).path(), 'utf8');

    expect(text.startsWith('\uFEFF"Student"')).toBe(true);
    expect(text).toContain(`"'=1+1","${tricky.email}"`);
  });

  test('TC-TEACH-23 the results page marks old results again after the key was fixed', async ({
    createQuiz,
    newStudentClient,
    teacherClient,
    page,
  }) => {
    const quiz = await createQuiz();
    await takeQuiz(await newStudentClient(), quiz, [1, 0]);
    const saved = await (await teacherClient.get(`/api/teacher/quizzes/${quiz.id}`)).json();
    saved.questions[1].answer = 0;
    expect((await teacherClient.put(`/api/teacher/quizzes/${quiz.id}`, { data: saved })).status()).toBe(200);
    await page.goto('/teacher.html');
    // Other tests run at the same time, so look only at this quiz.
    const warning = page.getByRole('listitem').filter({ hasText: quiz.title });
    await expect(warning).toContainText('1 result used an older answer key.');
    await page.getByRole('link', { name: `Mark again: ${quiz.title}` }).click();
    await expect(page.getByText('1 submitted result used an older answer key.')).toBeVisible();
    await page.getByRole('button', { name: 'Mark again' }).click();

    await expect(page.getByRole('status')).toHaveText('1 result marked again with the current answer key.');
    await expect(page.getByTestId('average')).toHaveText('100%');
  });

  test('TC-TEACH-24 the exam link is copied, or shown when the browser blocks copying', async ({
    teacherPage,
    createQuiz,
    page,
    baseURL,
  }) => {
    const quiz = await createQuiz();
    const draft = await createQuiz({ published: false });
    const link = `${baseURL}/exam.html?quiz=${quiz.id}`;
    // Only Chromium lets a test read the real clipboard, so a stand-in keeps the text.
    await page.addInitScript(() => {
      const writeText = async (text) => {
        if (window.blocked) throw new Error('blocked');
        window.copied = text;
      };
      Object.defineProperty(navigator, 'clipboard', { value: { writeText } });
    });
    await teacherPage.open();
    await teacherPage.action('Copy link to', quiz.title).click();
    await expect(teacherPage.notice).toContainText('is copied');
    expect(await page.evaluate(() => window.copied)).toBe(link);

    await page.evaluate(() => {
      window.blocked = true;
    });
    await teacherPage.action('Copy link to', quiz.title).click();
    await expect(teacherPage.notice).toHaveText(`Copy this link for your students: ${link}`);
    await expect(teacherPage.action('Copy link to', draft.title)).toHaveCount(0);
  });

  test('TC-TEACH-25 the results show how often each student left the exam', async ({
    createQuiz,
    newStudentClient,
    page,
  }) => {
    const quiz = await createQuiz();
    const client = await newStudentClient();
    const { attemptId } = await (await client.post(`/api/quizzes/${quiz.id}/start`, { data: {} })).json();
    for (let i = 0; i < 2; i += 1) await client.post(`/api/attempts/${attemptId}/left`);
    await client.post(`/api/attempts/${attemptId}/submit`);
    await page.goto(`/quiz-results.html?quiz=${quiz.id}`);

    const row = page.locator('#attempts').getByRole('row');
    await expect(row.getByRole('cell').nth(4)).toHaveText('2 times');
  });

  test('TC-TEACH-26 on a slow connection the editor appears only after the quiz has loaded', async ({
    teacherPage,
    editorPage,
    createQuiz,
    page,
  }) => {
    const quiz = await createQuiz({ published: false });
    let finishLoading;
    const loading = new Promise((resolve) => {
      finishLoading = resolve;
    });
    await page.route(`**/api/teacher/quizzes/${quiz.id}`, async (route) => {
      await loading;
      await route.continue();
    });
    await editorPage.open(quiz.id);
    await expect(editorPage.title).toBeHidden();

    finishLoading();
    await editorPage.published.check();
    await editorPage.saveButton.click();
    await expect(teacherPage.row(quiz.title)).toContainText('Published');
  });

  test('TC-TEACH-27 a student who passed still counts as passed during another try', async ({
    createQuiz,
    newStudentClient,
    page,
  }) => {
    const quiz = await createQuiz({ maxAttempts: 2 });
    const client = await newStudentClient();
    await takeQuiz(client, quiz, [1, 1]);
    const again = await client.post(`/api/quizzes/${quiz.id}/start`, { data: { retake: true } });
    expect(again.status()).toBe(200);
    await page.goto(`/quiz-results.html?quiz=${quiz.id}`);

    await expect(page.getByText('1 of 1 student passed (100%).')).toBeVisible();
  });

  test('TC-TEACH-28 pasted questions are checked first, then added to the quiz', async ({
    editorPage,
    page,
  }) => {
    await editorPage.open();
    await page.getByRole('button', { name: 'Paste many at once' }).click();
    const dialog = page.getByRole('dialog', { name: 'Paste many questions at once' });
    await dialog
      .getByLabel('Your questions')
      .fill(
        'Capital of France?\nA) Rome\nB) Paris\nAnswer: Paris\n\nA pet?\nA) A dog\nB) A cat\nAnswer: a pet'
      );
    await expect(dialog.getByRole('status')).toHaveText('2 questions found, 1 to finish later');
    await expect(dialog.getByRole('listitem').filter({ hasText: 'France' })).toContainText('Answer: Paris');
    await expect(dialog.getByRole('listitem').filter({ hasText: 'A pet?' })).toContainText(
      'Mark the correct option.'
    );
    await dialog.getByRole('button', { name: 'Add to quiz' }).click();

    await expect(editorPage.questions).toHaveCount(2);
    await expect(editorPage.question(1).getByLabel('Option 2 is correct')).toBeChecked();
    await expect(editorPage.question(2).getByRole('radio', { checked: true })).toHaveCount(0);
  });

  test('TC-TEACH-29 the results page follows a running exam without a refresh', async ({
    createQuiz,
    newStudentClient,
    page,
  }) => {
    const quiz = await createQuiz();
    await takeQuiz(await newStudentClient(), quiz, [0, 0]);
    const client = await newStudentClient();
    const { attemptId } = await (await client.post(`/api/quizzes/${quiz.id}/start`, { data: {} })).json();
    await page.clock.install();
    await page.goto(`/quiz-results.html?quiz=${quiz.id}`);
    const writing = page.getByRole('region', { name: 'Writing now: 1 student' });
    await expect(writing).toContainText('0 of 2 answered, ends');

    // The list is updated every 5 seconds, and the button the teacher is at keeps the focus.
    const button = page.getByRole('button', { name: 'Allow another try: Test Student' }).first();
    await button.focus();
    const data = { questionId: quiz.questions[0].id, answer: 1 };
    await client.put(`/api/attempts/${attemptId}/answers`, { data });
    await page.clock.fastForward(5000);
    await expect(writing).toContainText('1 of 2 answered, ends');
    await expect(button).toBeFocused();

    await client.post(`/api/attempts/${attemptId}/submit`);
    await page.clock.fastForward(5000);
    await page.getByRole('link', { name: '1 new result. Show' }).click();
    await expect(page.getByTestId('submissions')).toHaveText('2');
  });

  test('TC-TEACH-31 a teacher gives everyone who is writing 5 more minutes', async ({
    createQuiz,
    newStudentClient,
    page,
  }) => {
    const quiz = await createQuiz();
    const client = await newStudentClient();
    await client.post(`/api/quizzes/${quiz.id}/start`, { data: {} });
    await page.goto(`/quiz-results.html?quiz=${quiz.id}`);
    await page.getByRole('button', { name: 'Give everyone 5 more minutes' }).click();

    await expect(page.locator('#notice')).toHaveText('1 student got 5 more minutes.');
    const { remainingSeconds } = await (await client.get(`/api/quizzes/${quiz.id}`)).json();
    expect(remainingSeconds).toBeGreaterThan(14 * 60);
  });

  test('TC-TEACH-32 after saving, the teacher gets the link for the students, but not for a draft', async ({
    teacherPage,
    editorPage,
    createQuiz,
    page,
  }) => {
    // The clipboard of the computer is not touched: the page gets one of its own.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async (text) => (window.copied = text) },
      });
    });
    const shareButton = page.getByRole('button', { name: 'Copy link for students' });
    const quiz = await createQuiz({ published: false });
    await editorPage.open(quiz.id);
    await editorPage.saveButton.click();
    await expect(teacherPage.row(quiz.title)).toContainText('Draft');
    await expect(shareButton).toBeHidden();

    await editorPage.open(quiz.id);
    await editorPage.published.check();
    await editorPage.saveButton.click();
    await shareButton.click();
    await expect(teacherPage.notice).toContainText(`The link to "${quiz.title}" is copied.`);
    expect(await page.evaluate(() => window.copied)).toContain(`/exam.html?quiz=${quiz.id}`);
  });

  test('TC-TEACH-33 a preview stays open when the quiz is edited in another tab', async ({
    examPage,
    createQuiz,
    teacherClient,
  }) => {
    const quiz = await createQuiz();
    await examPage.open(quiz.id);
    const url = `/api/teacher/quizzes/${quiz.id}`;
    const saved = await (await teacherClient.get(url)).json();
    await teacherClient.put(url, { data: { ...saved, title: `${quiz.title} v2` } });

    await examPage.leaveAndComeBack();
    await examPage.choose('2');
    await expect(examPage.progress).toHaveText('Question 1 of 2');
  });

  test('TC-TEACH-30 the editor checks the times, and a closed quiz can still be corrected', async ({
    teacherPage,
    editorPage,
    createQuiz,
    page,
  }) => {
    const quiz = await createQuiz();
    await editorPage.open(quiz.id);
    await editorPage.opens.fill('2031-05-04T10:30');
    await editorPage.closes.fill('2031-05-04T09:30');
    await expect(page.getByRole('button', { name: 'Let the quiz close after it opens' })).toBeVisible();

    await editorPage.opens.fill('');
    await editorPage.closes.fill('2026-01-05T09:30');
    await expect(page.getByText('The closing time has passed, so nobody can start.')).toBeVisible();
    await editorPage.question(1).getByLabel('Option 3 is correct').check();
    await editorPage.saveButton.click();
    await expect(teacherPage.notice).toHaveText('Quiz saved.');
  });
});

const teacherPages = [
  { id: 'TC-TEACH-08', path: '/teacher.html' },
  { id: 'TC-TEACH-09', path: '/quiz-editor.html' },
  { id: 'TC-TEACH-10', path: '/quiz-results.html' },
];
for (const { id, path } of teacherPages) {
  test(`${id} a student who opens ${path} is sent to the dashboard`, async ({ signedIn, page }) => {
    await page.goto(path);

    await expect(page).toHaveURL('/dashboard.html');
  });
}
