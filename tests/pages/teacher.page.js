class TeacherPage {
  constructor(page) {
    this.page = page;
    this.heading = page.getByRole('heading', { name: 'Teacher panel' });
    this.newQuizLink = page.getByRole('link', { name: 'New quiz' });
    this.notice = page.getByRole('status');
    this.error = page.getByRole('alert');
    this.dialog = page.getByRole('dialog', { name: 'Delete quiz?' });
  }

  async open() {
    await this.page.goto('/teacher.html');
  }

  row(title) {
    return this.page.getByRole('row').filter({ hasText: title });
  }

  action(name, title) {
    return this.row(title).getByLabel(`${name} ${title}`);
  }
}

module.exports = { TeacherPage };
