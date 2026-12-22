// The teacher's list of students, and resetting a forgotten password.
const { test, expect, loginAsTeacher } = require('../support/fixtures');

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
});
