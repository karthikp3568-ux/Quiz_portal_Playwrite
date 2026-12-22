class ExamPage {
  constructor(page) {
    this.page = page;
    this.timer = page.getByRole('timer');
    this.progress = page.getByText(/^Question \d+ of \d+$/);
    this.options = page.getByRole('radio');
    this.textAnswer = page.getByLabel('Your answer');
    this.previousButton = page.getByRole('button', { name: 'Previous' });
    this.nextButton = page.getByRole('button', { name: 'Next' });
    this.clearButton = page.getByRole('button', { name: 'Clear answer' });
    this.reviewButton = page.getByRole('button', { name: 'Mark for review' });
    this.submitButton = page.getByRole('button', { name: 'Submit exam' });
    this.saveStatus = page.getByRole('status');
    this.error = page.getByRole('alert');
    this.dialog = page.getByRole('dialog', { name: 'Submit exam?' });
    this.confirmButton = this.dialog.getByRole('button', { name: 'Yes, submit' });
    // The start screen: "Start now" for a new attempt, "Resume, 04:12 left" for a running one.
    this.startButton = page.getByRole('button', { name: /^(Start now|Resume)/ });
  }

  // Opens the start screen, starts the exam and returns the attempt's id.
  async open(quizId) {
    await this.page.goto(`/exam.html?quiz=${quizId}`);
    return this.start();
  }

  async start() {
    const started = this.page.waitForResponse((response) => response.url().endsWith('/start'));
    await this.startButton.click();
    const { attemptId } = await (await started).json();
    await this.progress.waitFor();
    return attemptId;
  }

  question(text) {
    return this.page.getByRole('group', { name: text });
  }

  // A radio button or a checkbox.
  option(text) {
    return this.page.getByRole('group').getByLabel(text, { exact: true });
  }

  paletteButton(number) {
    return this.page
      .getByRole('navigation', { name: 'Question palette' })
      .getByRole('button', { name: `Question ${number}:` });
  }

  // Does something that saves, and waits for the server's reply.
  async andSave(action, path = 'answers') {
    const saved = this.page.waitForResponse(
      (response) => response.request().method() === 'PUT' && response.url().endsWith(`/${path}`)
    );
    await action();
    await saved;
  }

  async choose(optionText) {
    await this.andSave(() => this.option(optionText).check());
  }

  async typeAnswer(text) {
    await this.andSave(() => this.textAnswer.fill(text));
  }

  // Answers questions 1, 2, 3... with the given option texts.
  async answerInOrder(optionTexts) {
    for (const [index, optionText] of optionTexts.entries()) {
      await this.paletteButton(index + 1).click();
      await this.choose(optionText);
    }
  }

  async submit() {
    await this.submitButton.click();
    await this.confirmButton.click();
  }

  async secondsLeft() {
    const [minutes, seconds] = (await this.timer.innerText()).split(':').map(Number);
    return minutes * 60 + seconds;
  }
}

module.exports = { ExamPage };
