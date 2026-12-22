class PracticePage {
  constructor(page) {
    this.page = page;
    this.progress = page.getByText(/^Question \d+ of \d+$/);
    this.textAnswer = page.getByLabel('Your answer');
    this.checkButton = page.getByRole('button', { name: 'Check answer' });
    this.nextButton = page.getByRole('button', { name: /^(Next question|Finish)$/ });
    this.feedback = page.getByRole('status');
    this.error = page.getByRole('alert');
    this.backLink = page.getByRole('link', { name: 'Back to result' });
  }

  question(text) {
    return this.page.getByRole('group', { name: text });
  }

  async answer(optionText) {
    await this.page.getByRole('group').getByLabel(optionText, { exact: true }).check();
    await this.checkButton.click();
  }

  finished(text) {
    return this.page.getByRole('heading', { name: text });
  }
}

module.exports = { PracticePage };
