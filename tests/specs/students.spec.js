// The teacher's list of students, and resetting a forgotten password.
const fs = require('node:fs');
const { test, expect, loginAsTeacher, loginByApi, registerByApi } = require('../support/fixtures');
const { newStudent } = require('../support/test-data');

test.describe('Students', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsTeacher(page.request);
  });

  test('TC-STU-01 the teacher opens Students from the panel and finds a student', async ({
    teacherPage,
    student,
    page,
  }) => {
    await teacherPage.open();
    await page
      .getByRole('navigation', { name: 'Teacher pages' })
      .getByRole('link', { name: 'Students' })
      .click();
    await page.getByLabel('Find a student').fill(student.email);

    const row = page.getByRole('row').filter({ hasText: student.email });
    await expect(row.getByRole('cell').nth(1)).toHaveText('0');
    await expect(row.getByRole('button', { name: `Reset password of ${student.name}` })).toBeVisible();
    await page.getByLabel('Find a student').fill('Quick Tester');
    await expect(page.getByRole('row').filter({ hasText: 'Quick Tester' })).toContainText(
      'Demo account, no password'
    );
  });

  test('TC-STU-02 a reset shows a temporary password once, and the old password stops working', async ({
    student,
    page,
    request,
  }) => {
    await page.goto('/students.html');
    await page.getByLabel('Find a student').fill(student.email);
    await page.getByRole('button', { name: `Reset password of ${student.name}` }).click();
    await page.getByRole('button', { name: 'Yes, reset' }).click();
    await expect(page.getByTestId('temporary-password')).not.toBeEmpty();
    const temporary = await page.getByTestId('temporary-password').innerText();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByTestId('temporary-password')).toBeHidden();

    const signIn = (password) => request.post('/api/login', { data: { email: student.email, password } });
    expect((await signIn(student.password)).status()).toBe(401);
    expect((await signIn(temporary)).status()).toBe(200);
  });

  test('TC-STU-04 the reset dialog starts fresh for the next student', async ({ student, page, request }) => {
    const second = newStudent({ name: 'Second Student' });
    await registerByApi(request, second);
    await page.goto('/students.html');
    const askFor = async ({ name, email }) => {
      await page.getByLabel('Find a student').fill(email);
      await page.getByRole('button', { name: `Reset password of ${name}` }).click();
    };
    await askFor(student);
    await page.getByRole('button', { name: 'Yes, reset' }).click();
    await expect(page.getByRole('dialog')).toHaveAccessibleName(`New password for ${student.name}`);
    await page.getByRole('button', { name: 'Done' }).click();

    await askFor(second);
    await expect(page.getByRole('dialog')).toHaveAccessibleName('Reset password?');
    await expect(page.getByRole('dialog')).toContainText('Second Student gets a new temporary password');
  });

  test('TC-STU-03 all marks are downloaded as one file: a row per student, a column per quiz', async ({
    student,
    createQuiz,
    newClient,
    page,
  }) => {
    const [taken, open] = [await createQuiz(), await createQuiz()];
    const client = await newClient((c) => loginByApi(c, student));
    const exam = await (await client.post(`/api/quizzes/${taken.id}/start`, { data: {} })).json();
    const data = { questionId: taken.questions[0].id, answer: 1 };
    await client.put(`/api/attempts/${exam.attemptId}/answers`, { data });
    await client.post(`/api/attempts/${exam.attemptId}/submit`);

    await page.goto('/students.html');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download all marks' }).click();
    expect((await download).suggestedFilename()).toBe('All-marks.csv');
    const text = fs.readFileSync(await (await download).path(), 'utf8');
    const rows = text.split('\r\n').map((line) => line.replace('\uFEFF', '').slice(1, -1).split('","'));

    const row = rows.find((cells) => cells[1] === student.email);
    const markOf = (quiz) => row[rows[0].indexOf(`${quiz.title} (%)`)];
    expect([markOf(taken), markOf(open), row.at(-1)]).toEqual(['50', 'Not taken', '50']);
  });
});
