// Unit tests: pasted text becomes questions (app/public/js/paste-questions.js), with no browser.
// Data-driven: each table row is one way a teacher may write the answer.
const { test, expect } = require('@playwright/test');

let parseQuestions; // the file is an ES module, so it is loaded with import()

test.beforeAll(async () => {
  ({ parseQuestions } = await import('../../app/public/js/paste-questions.js'));
});

const OPTIONS = ['A) Vitamin C', 'B) a cat', 'C) Rome, Italy', 'D) Zinc'];
const answerOf = (line) => parseQuestions(['Which one?', ...OPTIONS, `Answer: ${line}`].join('\n'))[0].answer;

test.describe('Pasting questions', () => {
  test('TC-UNIT-20 letters, letters with words, and words alone all give the right key', () => {
    const cases = [
      ['B', 1],
      ['b)', 1],
      ['(B)', 1],
      ['A) Vitamin C', 0],
      ['vitamin c', 0],
      ['a cat', 1],
      ['Rome, Italy', 2],
      ['C) Rome, Italy', 2],
      ['A, D', [0, 3]],
      ['A and D', [0, 3]],
      ['A) Vitamin C, D) Zinc', [0, 3]],
      ['D, D', 3],
    ];
    expect(cases.map(([line]) => [line, answerOf(line)])).toEqual(cases);
  });

  test('TC-UNIT-21 an unclear answer marks nothing, so the teacher is asked', () => {
    const unclear = ['a dog', 'A dog, a cat', 'B C', 'Both A and B', 'A) Zinc', 'F', 'A, F', ''];
    expect(unclear.map((line) => [line, answerOf(line)])).toEqual(unclear.map((line) => [line, null]));
  });

  test('TC-UNIT-23 nothing after the answer lands in the question, where students would read it', () => {
    const text = '7) Pi?\nA) 3.14\nB) 4\nCorrect answer: A\nExplanation: It never ends.\nSee chapter 2.';
    expect(parseQuestions(text)[0]).toMatchObject({
      text: 'Pi?',
      answer: 0,
      explanation: 'It never ends. See chapter 2.',
    });
    expect(parseQuestions('Pi?\nWhy:\nIt never ends.\nAnswer: pi')[0]).toMatchObject({
      text: 'Pi?',
      explanation: 'It never ends.',
    });
    expect(parseQuestions('3.14 is what?\nAns: pi')[0]).toMatchObject({
      text: '3.14 is what?',
      answer: ['pi'],
    });
  });

  test('TC-UNIT-22 empty lines inside a question and a question that starts with "E." do no harm', () => {
    const text =
      '1. Capital of France?\n\nA) Rome\nB) Paris\n\nAnswer: B\n\nWhy: Since 987.\n\n' +
      'E. coli is what?\nA) A virus\nB) A bacterium\nAnswer: B\n\nWhat is H2O?\nAnswer: water; ice';
    expect(parseQuestions(text)).toEqual([
      {
        type: 'single',
        text: 'Capital of France?',
        options: ['Rome', 'Paris'],
        answer: 1,
        explanation: 'Since 987.',
      },
      {
        type: 'single',
        text: 'E. coli is what?',
        options: ['A virus', 'A bacterium'],
        answer: 1,
        explanation: '',
      },
      { type: 'text', text: 'What is H2O?', answer: ['water', 'ice'], explanation: '' },
    ]);
  });
});
