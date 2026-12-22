class LoginPage {
  constructor(page) {
    this.page = page;
    this.email = page.getByLabel('Email');
    this.password = page.getByLabel('Password');
    this.signInButton = page.getByRole('button', { name: 'Sign in' });
    this.demoStudentButton = page.getByRole('button', { name: 'Continue as Quick Tester' });
    this.demoTeacherButton = page.getByRole('button', { name: 'Continue as Demo Teacher' });
    this.error = page.getByRole('alert');
    this.notice = page.getByRole('status');
  }

  async open() {
    await this.page.goto('/');
  }

  async fill(email, password) {
    await this.email.fill(email);
    await this.password.fill(password);
  }

  async signIn(email, password) {
    await this.fill(email, password);
    await this.signInButton.click();
  }
}

module.exports = { LoginPage };
