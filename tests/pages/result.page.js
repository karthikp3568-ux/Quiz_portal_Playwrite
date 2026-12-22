class ResultPage {
  constructor(page) {
    this.page = page;
    this.score = page.getByTestId('score');
    this.percent = page.getByTestId('percent');
    this.outcome = page.getByTestId('outcome');
    this.notice = page.getByRole('status');
    this.error = page.getByRole('alert');
    this.answersHidden = page.getByText(/^Correct answers appear after your last attempt/);
    this.reviewHeading = page.getByRole('heading', { name: 'Answer review' });
    this.reviewItems = page.getByRole('list', { name: 'Answer review' }).getByRole('listitem');
    this.practiceLink = page.getByRole('link', { name: /^Practise \d+ missed questions?$/ });
    this.printButton = page.getByRole('button', { name: 'Print or save as PDF' });
  }
}

module.exports = { ResultPage };
