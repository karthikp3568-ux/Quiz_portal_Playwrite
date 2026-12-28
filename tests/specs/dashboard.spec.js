const { test, expect, registerByApi, loginByApi } = require('../support/fixtures');
const { quizzes, newQuiz, newStudent, testingQuiz, mixedQuiz } = require('../support/test-data');

test.describe('Dashboard', () => {
  test(
    'TC-DASH-01 every quiz is listed with its details',
    { tag: '@smoke' },
    async ({ signedIn, dashboardPage }) => {
      await dashboardPage.open();

      for (const quiz of quizzes) {
        const card = dashboardPage.quizCard(quiz.title);
        await expect(card).toContainText(`${quiz.questions.length} questions`);
        await expect(card).toContainText(`${quiz.durationMinutes} minutes`);
        await expect(card).toContainText(`Pass mark ${quiz.passPercent}%`);
        await expect(card).toContainText(`Attempts used: 0 of ${quiz.maxAttempts}`);
      }
    }
  );

  test('TC-DASH-02 the link changes from start to resume to view result', async ({
    signedIn,
    dashboardPage,
    examPage,
    resultPage,
  }) => {
    await dashboardPage.open();
    await dashboardPage.quizLink(testingQuiz.title, 'Start exam').click();
    await examPage.start();

    await dashboardPage.open();
    await dashboardPage.quizLink(testingQuiz.title, 'Resume exam').click();
    await examPage.start();
    await examPage.submit();
    await expect(resultPage.score).toBeVisible();

    await dashboardPage.open();
    await expect(dashboardPage.quizLink(testingQuiz.title, 'View result')).toBeVisible();
    await expect(dashboardPage.quizLink(testingQuiz.title, 'Retake exam')).toHaveCount(0);
  });

  test('TC-DASH-03 HTML in a student name is shown as plain text', async ({
    page,
    request,
    dashboardPage,
  }) => {
    const student = newStudent({ name: '<img src=x onerror=alert(1)>' });
    await registerByApi(request, student);
    await loginByApi(page.request, student);
    await dashboardPage.open();

    await expect(dashboardPage.welcome).toHaveText(`Welcome, ${student.name}`);
    await expect(dashboardPage.welcome.locator('img')).toHaveCount(0);
  });

  test('TC-DASH-04 search finds quizzes by title', async ({ signedIn, dashboardPage }) => {
    await dashboardPage.open();
    await dashboardPage.search.fill('TESTING BASICS');
    await expect(dashboardPage.quizCards).toHaveCount(1);
    await expect(dashboardPage.quizCard(testingQuiz.title)).toBeVisible();

    await dashboardPage.search.fill('no such quiz');
    await expect(dashboardPage.quizCards).toHaveCount(0);
    await expect(dashboardPage.noMatch).toBeVisible();
  });

  test('TC-DASH-05 the status filter shows only matching quizzes', async ({
    signedIn,
    dashboardPage,
    examPage,
  }) => {
    await examPage.open(testingQuiz.id);
    await dashboardPage.open();

    await dashboardPage.status.selectOption('In progress');
    await expect(dashboardPage.quizCards).toHaveCount(1);
    await expect(dashboardPage.quizCard(testingQuiz.title)).toBeVisible();

    await dashboardPage.status.selectOption('Not started');
    await expect(dashboardPage.quizCard(mixedQuiz.title)).toBeVisible();
    await expect(dashboardPage.quizCard(testingQuiz.title)).toHaveCount(0);
  });

  test('TC-DASH-06 a quiz can be retaken until its attempts are used up', async ({
    signedIn,
    dashboardPage,
    examPage,
    resultPage,
  }) => {
    await examPage.open(mixedQuiz.id);
    await examPage.submit();
    await expect(resultPage.score).toBeVisible();

    await dashboardPage.open();
    await expect(dashboardPage.quizCard(mixedQuiz.title)).toContainText('Attempts used: 1 of 2');
    await dashboardPage.quizLink(mixedQuiz.title, 'Retake exam').click();
    await examPage.start();
    await examPage.submit();
    await expect(resultPage.score).toBeVisible();

    await dashboardPage.open();
    await expect(dashboardPage.quizCard(mixedQuiz.title)).toContainText('Attempts used: 2 of 2');
    await expect(dashboardPage.quizLink(mixedQuiz.title, 'Retake exam')).toHaveCount(0);
    await expect(dashboardPage.historyRows).toHaveCount(2);
  });

  test('TC-DASH-07 the attempt history opens an old result', async ({
    signedIn,
    dashboardPage,
    examPage,
    resultPage,
  }) => {
    await dashboardPage.open();
    await expect(dashboardPage.historyRows).toHaveCount(0);

    await examPage.open(testingQuiz.id);
    await examPage.submit();
    await expect(resultPage.score).toBeVisible();
    await dashboardPage.open();
    await expect(dashboardPage.historyRows).toHaveCount(1);
    await expect(dashboardPage.historyRows).toContainText('0 / 5 (0%)');

    await dashboardPage.historyRows.getByRole('link').click();
    await expect(resultPage.score).toHaveText('0 / 5');
  });

  test('TC-DASH-08 cards show when a quiz opens or closed, and the time left of a running exam', async ({
    signedIn,
    dashboardPage,
    examPage,
    createQuiz,
  }) => {
    const day = 24 * 60 * 60_000;
    const later = await createQuiz({ opensAt: Date.now() + day });
    const over = await createQuiz({ opensAt: Date.now() - 2 * day, closesAt: Date.now() - day });
    await examPage.open(testingQuiz.id);
    await dashboardPage.open();

    await expect(dashboardPage.quizCard(later.title)).toContainText('Opens');
    await expect(dashboardPage.quizLink(later.title, 'Start exam')).toHaveCount(0);
    await expect(dashboardPage.quizCard(over.title)).toContainText('Closed');
    await expect(dashboardPage.quizLink(over.title, 'Start exam')).toHaveCount(0);
    await expect(dashboardPage.quizCard(testingQuiz.title)).toContainText(/[45] minutes left/);
  });

  test('TC-DASH-09 a quiz that closes soon says how much time is really left', async ({
    signedIn,
    dashboardPage,
    examPage,
    createQuiz,
    page,
  }) => {
    // A 10-minute quiz that closes in 5 and a half minutes.
    const quiz = await createQuiz({ closesAt: Date.now() + 5.5 * 60_000 });
    await dashboardPage.open();
    await expect(dashboardPage.quizCard(quiz.title)).toContainText('Closes soon: you would get 5 minutes');
    await dashboardPage.quizLink(quiz.title, 'Start exam').click();

    await expect(page.getByText(/^You get only 5 minutes, not 10 minutes/)).toBeVisible();
    await examPage.start();
    expect(await examPage.secondsLeft()).toBeLessThanOrEqual(5.5 * 60);
  });

  test('TC-DASH-10 a failed quiz stays failed when the teacher removes a question later', async ({
    signedIn,
    dashboardPage,
    createQuiz,
    teacherClient,
    page,
  }) => {
    const [question] = newQuiz().questions;
    const quiz = await createQuiz({ questions: [question, question, question] });
    const { attemptId } = await (
      await page.request.post(`/api/quizzes/${quiz.id}/start`, { data: {} })
    ).json();
    const data = { questionId: quiz.questions[0].id, answer: 1 };
    await page.request.put(`/api/attempts/${attemptId}/answers`, { data });
    await page.request.post(`/api/attempts/${attemptId}/submit`);
    // 1 of 3 is below the pass mark of 50%. With 2 questions left it would look like 1 of 2.
    const url = `/api/teacher/quizzes/${quiz.id}`;
    const saved = await (await teacherClient.get(url)).json();
    const reply = await teacherClient.put(url, { data: { ...saved, questions: saved.questions.slice(1) } });
    expect(reply.status()).toBe(200);
    await dashboardPage.open();

    await expect(dashboardPage.quizCard(quiz.title)).toContainText('Not passed');
    await expect(dashboardPage.quizCard(quiz.title)).toContainText('Best score 33.3%');
  });

  test('TC-DASH-11 with nothing else to do, the dashboard shows the exam that opens next', async ({
    signedIn,
    dashboardPage,
    createQuiz,
    page,
  }) => {
    const hour = 60 * 60_000;
    const later = await createQuiz({ opensAt: Date.now() + 48 * hour });
    const next = await createQuiz({ opensAt: Date.now() + 24 * hour });
    // Other quizzes are left out of the server's reply, as if they were all done.
    await page.route('**/api/quizzes', async (route) => {
      const response = await route.fetch();
      const quizzes = await response.json();
      await route.fulfill({ response, json: quizzes.filter(({ id }) => [later.id, next.id].includes(id)) });
    });
    await dashboardPage.open();

    const section = page.getByRole('region', { name: next.title });
    await expect(section).toContainText('Opens');
    await expect(page.getByText('You are all caught up')).toBeHidden();
  });
});
