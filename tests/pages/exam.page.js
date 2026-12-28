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
    // The exam can be submitted beside the questions at any time, and on the last question in place of Next.
    const submit = { name: 'Submit exam' };
    this.submitButton = page.getByRole('complementary').getByRole('button', submit);
    this.submitHereButton = page
      .getByRole('region', { name: 'Current question' })
      .getByRole('button', submit);
    this.saveStatus = page.getByRole('status');
    this.error = page.getByRole('alert');
    this.dialog = page.getByRole('dialog', { name: 'Submit exam?' });
    this.confirmButton = this.dialog.getByRole('button', { name: 'Yes, submit' });
    // The start screen: "Start now" for a new attempt, "Resume, 04:12 left" for a running one.
    this.note = page.locator('#exam-note');
    this.backToExamButton = page.getByRole('button', { name: 'Back to the exam' });
    this.leftNote = page.getByText(/^You left the exam page/);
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

  // Makes the browser behave like Safari on an iPhone, which has no full screen for pages.
  async switchFullScreenOff() {
    await this.page.addInitScript(() => {
      Object.defineProperty(document, 'fullscreenEnabled', { value: false });
      Element.prototype.requestFullscreen = undefined;
    });
  }

  // Full screen takes a moment, and on a fast computer the exam is ready before it.
  async waitForFullScreen() {
    await this.page.waitForFunction(() => Boolean(document.fullscreenElement));
  }

  // What Esc or F11 does.
  async leaveFullScreen() {
    await this.waitForFullScreen();
    await this.page.evaluate(() => document.exitFullscreen());
    await this.backToExamButton.waitFor(); // the page notices it a moment later
  }

  // Tries to copy, paste and so on, and returns what the page did not stop. The events are made here,
  // because real key presses would use the clipboard of the computer that runs the tests.
  allowedActions(names) {
    return this.page.evaluate(
      (types) =>
        types.filter((type) =>
          document
            .querySelector('#question')
            .dispatchEvent(new Event(type, { bubbles: true, cancelable: true }))
        ),
      names
    );
  }

  // A refresh ends full screen, so the student has to go back to it.
  async refresh() {
    await this.page.reload();
    await this.backToExamButton.click();
  }

  // Playwright keeps every page visible, so the browser's signal for another tab or app is made here.
  async leaveAndComeBack() {
    await this.page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden; // the browser's own value again
      document.dispatchEvent(new Event('visibilitychange'));
    });
  }

  async secondsLeft() {
    const [minutes, seconds] = (await this.timer.innerText()).split(':').map(Number);
    return minutes * 60 + seconds;
  }
}

module.exports = { ExamPage };
