// Checks every page against the WCAG 2.2 AA rules that axe can test, in light and dark mode.
const { AxeBuilder } = require('@axe-core/playwright');
const { test, expect, loginAsTeacher } = require('../support/fixtures');
const { testingQuiz, mixedQuiz, correctOption } = require('../support/test-data');

const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectAccessible(page) {
  for (const theme of ['light', 'dark']) {
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
    const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze();
    const problems = violations.map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target).join(' | ')}`);
    expect(problems, `${theme} mode`).toEqual([]);
  }
}

test.describe('Accessibility', () => {
  // A scan reads the whole page, and some tests need up to eight of them.
  test.describe.configure({ timeout: 90_000 });

  test('TC-A11Y-01 login page', async ({ loginPage, page }) => {
    await loginPage.open();
    await loginPage.signIn('', '');
    await expect(loginPage.error).toBeVisible();
    await expect(loginPage.demoStudentButton).toBeVisible();
    await expectAccessible(page);
  });

  test('TC-A11Y-02 registration page', async ({ registerPage, page }) => {
    await registerPage.open();
    await expectAccessible(page);
  });

  test('TC-A11Y-03 dashboard with every quiz status', async ({
    signedIn,
    dashboardPage,
    examPage,
    resultPage,
    page,
  }) => {
    await examPage.open(testingQuiz.id);
    await examPage.submit();
    await expect(resultPage.score).toBeVisible();
    await examPage.open(mixedQuiz.id);
    await dashboardPage.open();
    await expect(dashboardPage.historyRows).toHaveCount(1);
    await expectAccessible(page);
  });

  test('TC-A11Y-04 exam page with every question type and the submit dialog', async ({
    signedIn,
    examPage,
    page,
  }) => {
    await page.goto(`/exam.html?quiz=${mixedQuiz.id}`);
    await expect(examPage.startButton).toBeVisible();
    await expectAccessible(page); // the start screen
    await examPage.start();
    await examPage.leaveFullScreen();
    await expect(examPage.backToExamButton).toBeVisible();
    await expectAccessible(page); // outside full screen
    await examPage.backToExamButton.click();
    await examPage.choose(correctOption(mixedQuiz.questions[0]));
    await examPage.andSave(() => examPage.reviewButton.click(), 'review');
    for (const number of [1, 2, 4]) {
      await examPage.paletteButton(number).click();
      await expectAccessible(page);
    }
    await examPage.submitButton.click();
    await expect(examPage.dialog).toBeVisible();
    await expectAccessible(page);
  });

  test('TC-A11Y-05 result page', async ({ signedIn, examPage, resultPage, page }) => {
    await examPage.open(testingQuiz.id);
    await examPage.choose(correctOption(testingQuiz.questions[0]));
    await examPage.submit();
    await expect(resultPage.reviewItems.first()).toBeVisible();
    await expectAccessible(page);
  });

  test('TC-A11Y-06 teacher panel', async ({ createQuiz, teacherPage, page }) => {
    const draft = await createQuiz({ published: false });
    await loginAsTeacher(page.request);
    await teacherPage.open();
    await expect(teacherPage.row(draft.title)).toBeVisible();
    await expectAccessible(page);

    // On a tablet too, every name in the menu stays on one line and nothing is wider than the screen.
    const menu = page.getByRole('navigation', { name: 'Teacher pages' });
    for (const width of [768, 900, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      const lines = await menu.getByRole('link').evaluateAll((links) =>
        links.map((link) => {
          const text = document.createRange();
          text.selectNodeContents(link);
          return `${link.textContent}: ${text.getClientRects().length} line`;
        })
      );
      const names = ['Quizzes', 'Students', 'Run tests'];
      expect(lines, `${width} pixels`).toEqual(names.map((name) => `${name}: 1 line`));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }

    // Linux has wider letters than Windows. The table must fit with them too.
    await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
    for (const width of [1001, 1024, 1200, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(pageWidth, `wide letters, ${width} pixels`).toBeLessThanOrEqual(width);
    }
  });

  test('TC-A11Y-07 quiz editor with every question type and the question bank', async ({
    editorPage,
    page,
  }) => {
    await loginAsTeacher(page.request);
    await editorPage.open(mixedQuiz.id);
    await expect(editorPage.questions).toHaveCount(mixedQuiz.questions.length);
    await expectAccessible(page);

    await editorPage.bankButton.click();
    await expect(editorPage.bank).toBeVisible();
    await expectAccessible(page);
  });

  test('TC-A11Y-08 quiz results page', async ({ page }) => {
    await loginAsTeacher(page.request);
    await page.goto(`/quiz-results.html?quiz=${testingQuiz.id}`);
    await expect(page.getByTestId('submissions')).toBeVisible();
    await expectAccessible(page);
  });

  test('TC-A11Y-09 students page with the reset dialog', async ({ student, page }) => {
    await loginAsTeacher(page.request);
    await page.goto('/students.html');
    await page.getByLabel('Find a student').fill(student.email);
    await expectAccessible(page);
    await page.getByRole('button', { name: `Reset password of ${student.name}` }).click();
    await expectAccessible(page);
  });

  test('TC-A11Y-10 account page with an error', async ({ signedIn, page }) => {
    await page.goto('/account.html');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expectAccessible(page);
  });

  test('TC-A11Y-11 test report page', async ({ page }) => {
    await page.goto('/testing.html');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectAccessible(page);
  });

  test('TC-A11Y-13 run tests page with every kind of testing', async ({ page }) => {
    await loginAsTeacher(page.request);
    await page.goto('/test-runner.html');
    await expect(page.getByRole('button', { name: 'Run Smoke testing' })).toBeVisible({ timeout: 30_000 });
    await expectAccessible(page);
  });

  test('TC-A11Y-14 practice page before and after an answer', async ({ signedIn, page, practicePage }) => {
    const { attemptId } = await (
      await page.request.post(`/api/quizzes/${testingQuiz.id}/start`, { data: {} })
    ).json();
    await page.request.post(`/api/attempts/${attemptId}/submit`);
    await page.goto(`/practice.html?attempt=${attemptId}`);
    await expect(practicePage.progress).toBeVisible();
    await expectAccessible(page);
    await practicePage.answer(testingQuiz.questions[0].options[0]);
    await expect(practicePage.nextButton).toBeVisible();
    await expectAccessible(page);
  });

  test('TC-A11Y-12 page not found', async ({ page }) => {
    const response = await page.goto('/no-such-page.html');
    expect(response.status()).toBe(404);
    await expectAccessible(page);
  });
});
