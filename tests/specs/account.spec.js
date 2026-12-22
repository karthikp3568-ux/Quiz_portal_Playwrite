// The account page, where everyone who signed in can change the password.
const { test, expect, loginAsTeacher, loginByApi } = require('../support/fixtures');

const NEW_PASSWORD = 'NewPassw0rd!';

async function changePassword(page, current, next) {
  await page.getByLabel('Current password').fill(current);
  await page.getByLabel('New password', { exact: true }).fill(next);
  await page.getByLabel('Confirm new password').fill(next);
  await page.getByRole('button', { name: 'Change password' }).click();
}

test.describe('Account', () => {
  test('TC-ACC-01 a student changes the password, and other sessions end', async ({
    signedIn,
    newClient,
    request,
    page,
  }) => {
    const otherDevice = await newClient((client) => loginByApi(client, signedIn));
    await page.goto('/dashboard.html');
    await page.getByTitle('Your account').click();
    await changePassword(page, signedIn.password, NEW_PASSWORD);

    await expect(page.getByRole('status')).toHaveText(
      'Password changed. You are signed out on every other device.'
    );
    expect((await otherDevice.get('/api/me')).status()).toBe(401);
    const signIn = (password) => request.post('/api/login', { data: { email: signedIn.email, password } });
    expect((await signIn(signedIn.password)).status()).toBe(401);
    expect((await signIn(NEW_PASSWORD)).status()).toBe(200);
  });

  test('TC-ACC-02 a wrong current password is refused', async ({ signedIn, page }) => {
    await page.goto('/account.html');
    await changePassword(page, 'NotMyPassw0rd', NEW_PASSWORD);

    await expect(page.getByRole('alert')).toHaveText('Your current password is not correct.');
  });

  test('TC-ACC-03 a demo account explains why it has no password', async ({ page }) => {
    await loginAsTeacher(page.request);
    await page.goto('/account.html');

    await expect(page.getByText('This is a demo account. It has no password')).toBeVisible();
    await expect(page.getByLabel('Current password')).toBeHidden();
    await expect(page.getByRole('link', { name: 'Back to teacher panel' })).toBeVisible();
  });
});
