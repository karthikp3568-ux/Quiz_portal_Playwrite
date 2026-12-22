class RegisterPage {
  constructor(page) {
    this.page = page;
    this.name = page.getByLabel('Full name');
    this.email = page.getByLabel('Email');
    this.password = page.getByLabel('Password', { exact: true });
    this.confirmPassword = page.getByLabel('Confirm password');
    this.createButton = page.getByRole('button', { name: 'Create account' });
    this.error = page.getByRole('alert');
  }

  async open() {
    await this.page.goto('/register.html');
  }

  async fill({ name, email, password, confirmPassword = password }) {
    await this.name.fill(name);
    await this.email.fill(email);
    await this.password.fill(password);
    await this.confirmPassword.fill(confirmPassword);
  }

  async register(student) {
    await this.fill(student);
    await this.createButton.click();
  }
}

module.exports = { RegisterPage };
