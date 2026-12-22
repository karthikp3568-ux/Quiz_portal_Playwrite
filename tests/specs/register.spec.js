const { test, expect } = require('../support/fixtures');
const { newStudent } = require('../support/test-data');

test.describe('Registration', () => {
  test(
    'TC-REG-01 a new student can register and sign in',
    { tag: '@smoke' },
    async ({ registerPage, loginPage, dashboardPage }) => {
      const student = newStudent({ name: 'Asha Rao' });
      await registerPage.open();
      await registerPage.register(student);
      await expect(loginPage.notice).toHaveText('Account created. Please sign in.');

      await loginPage.signIn(student.email, student.password);
      await expect(dashboardPage.welcome).toHaveText('Welcome, Asha Rao');
    }
  );

  test('TC-REG-02 an email can be registered only once', async ({ registerPage, student }) => {
    await registerPage.open();
    await registerPage.register(student);

    await expect(registerPage.error).toHaveText('An account with this email already exists.');
  });

  // Equivalence partitioning: one test for each kind of invalid input.
  // Boundary value analysis: a password needs 8 to 128 characters.
  const nameError = 'Enter your full name.';
  const emailError = 'Enter a valid email address.';
  const invalidInputs = [
    { id: 'TC-REG-03', name: 'empty name', input: { name: '' }, error: nameError },
    { id: 'TC-REG-04', name: 'name with only spaces', input: { name: '   ' }, error: nameError },
    { id: 'TC-REG-05', name: 'email without @', input: { email: 'student.quiz.test' }, error: emailError },
    { id: 'TC-REG-06', name: 'email without a domain', input: { email: 'student@' }, error: emailError },
    {
      id: 'TC-REG-07',
      name: 'second password that differs',
      input: { confirmPassword: 'Different1!' },
      error: 'Passwords do not match.',
    },
    {
      id: 'TC-REG-08',
      name: '7-character password',
      input: { password: 'Abcd12!' },
      error: 'Password must be at least 8 characters.',
    },
    {
      id: 'TC-REG-10',
      name: '129-character password',
      input: { password: 'A'.repeat(129) },
      error: 'Password must be at most 128 characters.',
    },
  ];
  for (const { id, name, input, error } of invalidInputs) {
    test(`${id} ${name} is rejected`, async ({ registerPage, page }) => {
      await registerPage.open();
      await registerPage.register(newStudent(input));

      await expect(registerPage.error).toHaveText(error);
      await expect(page).toHaveURL('/register.html');
    });
  }

  const validPasswords = [
    { id: 'TC-REG-09', length: 8 },
    { id: 'TC-REG-12', length: 128 },
  ];
  for (const { id, length } of validPasswords) {
    test(`${id} ${length}-character password is accepted`, async ({ registerPage, loginPage }) => {
      await registerPage.open();
      await registerPage.register(newStudent({ password: 'Abcd123!'.padEnd(length, 'x') }));

      await expect(loginPage.notice).toHaveText('Account created. Please sign in.');
    });
  }

  test('TC-REG-11 the password stays out of the URL even if the page script fails', async ({
    registerPage,
    page,
  }) => {
    await page.route('**/js/register.js', (route) => route.abort());
    await registerPage.open();
    const formRequest = page.waitForRequest((request) => request.isNavigationRequest());
    await registerPage.register(newStudent({ password: 'SecretPass1' }));

    expect((await formRequest).url()).not.toContain('SecretPass1');
  });

  test('TC-REG-13 a double click creates only one account', async ({ registerPage, loginPage, page }) => {
    let requests = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/api/register')) requests += 1;
    });
    await registerPage.open();
    await registerPage.fill(newStudent());
    await registerPage.createButton.dblclick();

    await expect(loginPage.notice).toHaveText('Account created. Please sign in.');
    expect(requests).toBe(1);
  });
});
