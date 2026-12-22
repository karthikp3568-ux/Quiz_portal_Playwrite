class QuizEditorPage {
  constructor(page) {
    this.page = page;
    this.title = page.getByLabel('Title');
    this.description = page.getByLabel('Description');
    this.published = page.getByLabel('Published (students can see it)');
    this.opens = page.getByLabel('Opens');
    this.closes = page.getByLabel('Closes');
    this.shuffle = page.getByLabel('Random question and option order');
    this.questions = page.getByRole('group', { name: /^Question \d+$/ });
    this.addQuestionButton = page.getByRole('button', { name: 'Add question' });
    this.bankButton = page.getByRole('button', { name: 'Add from question bank' });
    this.bank = page.getByRole('dialog', { name: 'Question bank' });
    this.saveButton = page.getByRole('button', { name: 'Save quiz' });
    this.error = page.getByRole('alert');
  }

  async open(quizId) {
    await this.page.goto(quizId ? `/quiz-editor.html?quiz=${quizId}` : '/quiz-editor.html');
  }

  question(number) {
    return this.page.getByRole('group', { name: `Question ${number}`, exact: true });
  }

  // Fills one question card. "answer" has the same form as in the quiz data.
  async fillQuestion(number, { type, text, options, answer }) {
    const card = this.question(number);
    await card.getByLabel('Question type').selectOption(type);
    await card.getByLabel('Question text').fill(text);
    if (type === 'text') {
      await card.getByLabel('Accepted answers').fill(answer.join('\n'));
      return;
    }
    for (const [i, option] of options.entries()) {
      await card.getByLabel(`Option ${i + 1}`, { exact: true }).fill(option);
    }
    for (const i of [answer].flat()) {
      await card.getByLabel(`Option ${i + 1} is correct`).check();
    }
  }
}

module.exports = { QuizEditorPage };
