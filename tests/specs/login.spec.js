const { test, expect } = require('../support/fixtures');
const { newStudent } = require('../support/test-data');

test.describe('Login', () => {
  test(
    'TC-LOGIN-01 valid credentials open the dashboard',
    { tag: ['@demo', '@smoke'] },
    async ({ student, loginPage, dashboardPage, page }) => {
      await loginPage.open();
      await loginPage.signIn(student.email, student.password);

      await expect(page).toHaveURL('/dashboard.html');
      await expect(dashboardPage.welcome).toHaveText(`Welcome, ${student.name}`);
    }
  );

  test('TC-LOGIN-02 wrong password is rejected', async ({ student, loginPage, page }) => {
    await loginPage.open();
    await loginPage.signIn(student.email, 'WrongPassword1');

    await expect(loginPage.error).toHaveText('Incorrect email or password.');
    await expect(page).toHaveURL('/');
  });

  test('TC-LOGIN-03 unknown email gets the same message as a wrong password', async ({ loginPage }) => {
    const stranger = newStudent();
    await loginPage.open();
    await loginPage.signIn(stranger.email, stranger.password);

    await expect(loginPage.error).toHaveText('Incorrect email or password.');
  });

  const missingFields = [
    { id: 'TC-LOGIN-04', name: 'empty email', email: '', password: 'Passw0rd!' },
    { id: 'TC-LOGIN-05', name: 'empty password', email: 'someone@quiz.test', password: '' },
  ];
  for (const { id, name, email, password } of missingFields) {
    test(`${id} ${name} shows a required message`, async ({ loginPage }) => {
      await loginPage.open();
      await loginPage.signIn(email, password);

      await expect(loginPage.error).toHaveText('Enter your email and password.');
    });
  }

  test('TC-LOGIN-06 signing out ends the session', async ({ signedIn, dashboardPage, loginPage, page }) => {
    await dashboardPage.open();
    await dashboardPage.signOutButton.click();
    await expect(loginPage.signInButton).toBeVisible();

    await page.goto('/dashboard.html');
    await expect(page).toHaveURL('/');
  });

  test('TC-LOGIN-07 /dashboard.html redirects a signed-out visitor to login', async ({ loginPage, page }) => {
    await page.goto('/dashboard.html');

    await expect(page).toHaveURL('/');
    await expect(loginPage.signInButton).toBeVisible();
  });

  test('TC-LOGIN-08 a shared exam link leads to login and back to the exam after signing in', async ({
    student,
    loginPage,
    examPage,
    page,
  }) => {
    await page.goto('/exam.html?quiz=testing-basics');
    await expect(page).toHaveURL('/?next=%2Fexam.html%3Fquiz%3Dtesting-basics');

    await loginPage.signIn(student.email, student.password);
    await expect(page).toHaveURL('/exam.html?quiz=testing-basics');
    await expect(examPage.startButton).toHaveText('Start now');
  });

  test('TC-LOGIN-19 a new student who follows a shared link and registers first still gets to the exam', async ({
    registerPage,
    loginPage,
    page,
  }) => {
    const student = newStudent();
    await page.goto('/exam.html?quiz=testing-basics');
    await page.getByRole('link', { name: 'Create an account' }).click();
    await registerPage.register(student);
    await expect(loginPage.notice).toHaveText('Account created. Please sign in.');

    await loginPage.signIn(student.email, student.password);
    await expect(page).toHaveURL('/exam.html?quiz=testing-basics');
  });

  test('TC-LOGIN-09 /result.html keeps its address in "next" for after the login', async ({
    loginPage,
    page,
  }) => {
    await page.goto('/result.html?attempt=abc');

    await expect(page).toHaveURL('/?next=%2Fresult.html%3Fattempt%3Dabc');
    await expect(loginPage.signInButton).toBeVisible();
  });

  test('TC-LOGIN-10 the password stays out of the URL even if the page script fails', async ({
    loginPage,
    page,
  }) => {
    await page.route('**/js/login.js', (route) => route.abort());
    await loginPage.open();
    const formRequest = page.waitForRequest((request) => request.isNavigationRequest());
    await loginPage.signIn('someone@quiz.test', 'SecretPass1');

    expect((await formRequest).url()).not.toContain('SecretPass1');
  });

  test('TC-LOGIN-11 signed-in visitors skip the login and registration pages', async ({ signedIn, page }) => {
    for (const path of ['/', '/register.html']) {
      await page.goto(path);
      await expect(page).toHaveURL('/dashboard.html');
    }
  });

  test('TC-LOGIN-12 the demo student button opens the dashboard', async ({ loginPage, dashboardPage }) => {
    await loginPage.open();
    await loginPage.demoStudentButton.click();

    await expect(dashboardPage.welcome).toHaveText('Welcome, Quick Tester');
  });

  test('TC-LOGIN-13 the demo teacher button opens the teacher panel', async ({ loginPage, teacherPage }) => {
    await loginPage.open();
    await loginPage.demoTeacherButton.click();

    await expect(teacherPage.heading).toBeVisible();
  });

  test('TC-LOGIN-14 the password can be shown and hidden', async ({ loginPage, page }) => {
    await loginPage.open();
    await loginPage.password.fill('Passw0rd!');
    await expect(loginPage.password).toHaveAttribute('type', 'password');

    await page.getByRole('button', { name: 'Show characters' }).click();
    await expect(loginPage.password).toHaveAttribute('type', 'text');

    await page.getByRole('button', { name: 'Hide characters' }).click();
    await expect(loginPage.password).toHaveAttribute('type', 'password');
  });

  test('TC-LOGIN-15 a double click sends only one request', async ({ student, loginPage, page }) => {
    let requests = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/api/login')) requests += 1;
    });
    await loginPage.open();
    await loginPage.fill(student.email, student.password);
    await loginPage.signInButton.dblclick();

    await expect(page).toHaveURL('/dashboard.html');
    expect(requests).toBe(1);
  });

  test(
    'TC-LOGIN-16 a lost connection shows a clear message',
    { tag: '@demo' },
    async ({ student, loginPage, page }) => {
      await page.route('**/api/login', (route) => route.abort());
      await loginPage.open();
      await loginPage.signIn(student.email, student.password);

      await expect(loginPage.error).toHaveText(
        'Could not reach the server. Check your connection and try again.'
      );
      await expect(loginPage.signInButton).toBeEnabled();
    }
  );

  test('TC-LOGIN-17 a reply that is not JSON shows a clear message', async ({ student, loginPage, page }) => {
    await page.route('**/api/login', (route) =>
      route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Bad Gateway</h1>' })
    );
    await loginPage.open();
    await loginPage.signIn(student.email, student.password);

    await expect(loginPage.error).toHaveText('The server sent an unexpected reply (502). Please try again.');
  });

  test('TC-LOGIN-18 the login page says what to do about a forgotten password', async ({
    loginPage,
    page,
  }) => {
    await loginPage.open();

    await expect(page.getByText('Forgot your password? Ask your teacher.')).toBeVisible();
  });
});
