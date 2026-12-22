class DashboardPage {
  constructor(page) {
    this.page = page;
    this.welcome = page.getByRole('heading', { level: 1 });
    this.quizCards = page.getByRole('list', { name: 'Quizzes' }).getByRole('listitem');
    this.search = page.getByLabel('Search');
    this.status = page.getByLabel('Status');
    this.noMatch = page.getByText('No quizzes match your search.');
    this.historyRows = page.getByRole('table', { name: 'Attempt history' }).locator('tbody tr');
    this.signOutButton = page.getByRole('button', { name: 'Sign out' });
  }

  async open() {
    await this.page.goto('/dashboard.html');
  }

  quizCard(title) {
    return this.quizCards.filter({ has: this.page.getByRole('heading', { name: title }) });
  }

  quizLink(title, linkText) {
    return this.quizCard(title).getByRole('link', { name: linkText });
  }
}

module.exports = { DashboardPage };
