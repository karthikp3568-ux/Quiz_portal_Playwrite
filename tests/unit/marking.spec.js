// Unit tests: the quiz rules in app/quiz.js, called directly. No browser, no server, no database.
// They are also the structural (white-box) tests: written by reading the code's branches, and they
// measure which lines of app/quiz.js they run (tests/support/coverage.js).
const { test, expect } = require('@playwright/test');
const coverage = require('../support/coverage');

let quiz; // app/quiz.js, loaded once the coverage count has started

test.beforeAll(async () => {
  await coverage.start();
  quiz = require('../../app/quiz');
});

// eslint-disable-next-line no-empty-pattern -- Playwright passes testInfo second
test.afterAll(async ({}, testInfo) => {
  await coverage.save(testInfo.project.outputDir);
});

const single = { id: 'q1', type: 'single', text: 'Pick one', options: ['A', 'B', 'C'], answer: 1 };
const multiple = { id: 'q2', type: 'multiple', text: 'Pick two', options: ['A', 'B', 'C'], answer: [0, 2] };
const typed = { id: 'q3', type: 'text', text: 'Type it', answer: ["Don't know", 'Café'] };

// An exam paper with `total` questions, of which the student got `right` correct.
function attemptWith(right, total, passPercent) {
  const questions = Array.from({ length: total }, (_, i) => ({ ...single, id: `q${i}` }));
  const answers = Object.fromEntries(questions.map((q, i) => [q.id, i < right ? 1 : 0]));
  return { paper: { questions, passPercent }, answers };
}

const validQuiz = (changes = {}) => ({
  title: 'Unit quiz',
  description: '',
  durationMinutes: 10,
  passPercent: 50,
  maxAttempts: 1,
  questions: [{ type: 'single', text: 'Pick one', options: ['A', 'B'], answer: 0 }],
  ...changes,
});

test.describe('Marking', () => {
  test('TC-UNIT-01 every answer right gives 100% and a pass', () => {
    expect(quiz.grade(attemptWith(5, 5, 60))).toEqual({ score: 5, total: 5, percent: 100, passed: true });
    expect(quiz.grade(attemptWith(0, 5, 60))).toEqual({ score: 0, total: 5, percent: 0, passed: false });
  });

  test('TC-UNIT-02 exactly the pass mark passes, just below it fails', () => {
    expect(quiz.grade(attemptWith(3, 4, 75))).toMatchObject({ percent: 75, passed: true });
    // 2 of 3 is 66.67%: rounded it looks like 67%, but it is below a 67% pass mark.
    expect(quiz.grade(attemptWith(2, 3, 67))).toMatchObject({ percent: 66.7, passed: false });
  });

  test('TC-UNIT-03 a failed exam never shows the pass mark itself', () => {
    // 17 of 21 is 80.95%, which rounds to 81%: the pass mark. It must not say "81%, Fail".
    expect(quiz.grade(attemptWith(17, 21, 81))).toMatchObject({ percent: 80.9, passed: false });
  });

  test('TC-UNIT-04 typed answers ignore capitals, spaces, curly quotes and accent forms', () => {
    const correct = (answer) =>
      quiz.review({ paper: { questions: [typed] }, answers: { q3: answer } }, false);
    for (const answer of ["don't know", '  DON’T   know ', 'cafe\u0301', 'CAFÉ']) {
      expect(correct(answer)[0].correct, answer).toBe(true);
    }
    expect(correct('dont know')[0].correct).toBe(false);
  });

  test('TC-UNIT-05 a "choose many" answer must have all the right options and no others', () => {
    const correct = (answer) =>
      quiz.review({ paper: { questions: [multiple] }, answers: { q2: answer } }, false)[0].correct;
    expect(correct([2, 0])).toBe(true);
    expect(correct([0])).toBe(false);
    expect(correct([0, 1, 2])).toBe(false);
    expect(correct(undefined)).toBe(false);
  });

  test('TC-UNIT-06 correct answers and explanations are shown only when allowed', () => {
    const attempt = { paper: { questions: [{ ...single, explanation: 'Because.' }] }, answers: { q1: 0 } };
    expect(quiz.review(attempt, false)[0]).toMatchObject({ yourAnswer: 'A', correctAnswer: null });
    expect(quiz.review(attempt, true)[0]).toMatchObject({ correctAnswer: 'B', explanation: 'Because.' });
  });
});

test.describe('Practising and marking again', () => {
  test('TC-UNIT-17 practice asks the wrong and the open questions, and marks each answer', () => {
    const third = { ...single, id: 'q4', explanation: 'Because.' };
    const attempt = { paper: { questions: [single, multiple, third] }, answers: { q1: 1, q2: [0] } };
    expect(quiz.missedQuestions(attempt).map(({ id }) => id)).toEqual(['q2', 'q4']);
    expect(quiz.checkPractice(multiple, [2, 0])).toEqual({
      correct: true,
      correctAnswer: 'A, C',
      explanation: null,
    });
    expect(quiz.checkPractice(third, 0)).toEqual({
      correct: false,
      correctAnswer: 'B',
      explanation: 'Because.',
    });
  });

  test('TC-UNIT-18 marking again accepts a short answer that was added to the key later', () => {
    const paper = { passPercent: 50, questions: [typed] };
    const attempt = { paper, answers: { q3: 'no idea' } };
    const current = { questions: [{ ...typed, answer: [...typed.answer, 'No idea'] }] };
    expect(quiz.grade(attempt).score).toBe(0);
    expect(quiz.isOutdated(attempt, current)).toBe(true);
    expect(quiz.grade({ ...attempt, paper: quiz.markAgain(paper, current) }).score).toBe(1);
  });
});

test.describe('Answers a student sends', () => {
  const cases = [
    { name: 'no answer', question: single, answer: null, expected: null },
    { name: 'a real option', question: single, answer: 2, expected: 2 },
    { name: 'an option that does not exist', question: single, answer: 3, expected: undefined },
    { name: 'a fraction', question: single, answer: 0.5, expected: undefined },
    { name: 'the same option twice', question: multiple, answer: [1, 1], expected: undefined },
    { name: 'no options ticked', question: multiple, answer: [], expected: null },
    { name: 'only spaces', question: typed, answer: '   ', expected: null },
    { name: 'text over 200 characters', question: typed, answer: 'x'.repeat(201), expected: undefined },
    {
      name: 'text of exactly 200 characters',
      question: typed,
      answer: 'x'.repeat(200),
      expected: 'x'.repeat(200),
    },
  ];
  // Data-driven: one test, many rows of input and expected output.
  test('TC-UNIT-07 impossible answers are refused, empty ones count as no answer', () => {
    for (const { name, question, answer, expected } of cases) {
      expect(quiz.cleanAnswer(question, answer), name).toEqual(expected);
    }
  });
});

test.describe('Quiz rules', () => {
  test('TC-UNIT-08 a quiz is open from its opening time until just before its closing time', () => {
    const times = { opensAt: 1000, closesAt: 2000 };
    expect(quiz.availability(times, 999)).toBe('upcoming');
    expect(quiz.availability(times, 1000)).toBe('open');
    expect(quiz.availability(times, 1999)).toBe('open');
    expect(quiz.availability(times, 2000)).toBe('closed');
    expect(quiz.availability({ opensAt: null, closesAt: null }, 0)).toBe('open');
  });

  test('TC-UNIT-16 an exam gets less than the full time when the quiz closes before that', () => {
    const minutes = (closesAt, now = 0, opensAt = null) =>
      quiz.examMinutes({ durationMinutes: 10, opensAt, closesAt: closesAt * 60_000 }, now * 60_000);
    expect(minutes(11)).toBe(10);
    expect(minutes(10)).toBe(10);
    expect(minutes(9.99)).toBe(9);
    expect(minutes(0.5)).toBe(0);
    // Counted from the opening time while the quiz is not open yet.
    expect(minutes(10, 0, 6 * 60_000)).toBe(4);
    expect(quiz.examMinutes({ durationMinutes: 10, opensAt: null, closesAt: null })).toBe(10);
  });

  // Data-driven: one test, with its own ID, for each value at the edges of 1 to 180 minutes.
  for (const [id, minutes, valid] of [
    ['TC-UNIT-09', 0, false],
    ['TC-UNIT-10', 1, true],
    ['TC-UNIT-11', 180, true],
    ['TC-UNIT-12', 181, false],
  ]) {
    test(`${id} a duration of ${minutes} minutes is ${valid ? 'accepted' : 'refused'}`, () => {
      const result = quiz.parseQuiz(validQuiz({ durationMinutes: minutes }));
      if (valid) expect(result.quiz.durationMinutes).toBe(minutes);
      else expect(result.error).toBe('Duration must be 1 to 180 minutes.');
    });
  }

  test('TC-UNIT-13 a quiz cannot be published without finished questions', () => {
    expect(quiz.parseQuiz(validQuiz({ published: true, questions: [] })).error).toBe(
      'Add at least one question before publishing.'
    );
    const unfinished = { type: 'single', text: '', options: ['A', 'B'], answer: 0 };
    const result = quiz.parseQuiz(
      validQuiz({ published: true, questions: [validQuiz().questions[0], unfinished] })
    );
    expect(result).toMatchObject({ question: 2 });
    // A draft may stay unfinished.
    expect(quiz.parseQuiz(validQuiz({ questions: [unfinished] })).quiz.published).toBe(false);
  });

  test('TC-UNIT-19 one passed exam is enough, also when a later one has a higher pass mark', () => {
    const first = { ...attemptWith(3, 5, 60), id: 'first', submittedAt: 1 };
    const later = { ...attemptWith(4, 5, 90), id: 'later', submittedAt: 2 };
    expect(quiz.bestResult([first, later])).toMatchObject({ attemptId: 'later', percent: 80, passed: true });
    expect(quiz.bestResult([later])).toMatchObject({ percent: 80, passed: false });
    expect(quiz.bestResult([])).toBeNull();
  });

  test('TC-UNIT-14 shuffling moves the options but keeps the right answer', () => {
    const original = {
      title: 'T',
      version: 1,
      passPercent: 50,
      shuffle: true,
      questions: [single, multiple],
    };
    for (let i = 0; i < 20; i += 1) {
      const paper = quiz.buildPaper(original);
      for (const question of paper.questions) {
        const before = original.questions.find((q) => q.id === question.id);
        const right = [question.answer].flat().map((index) => question.options[index]);
        expect(right.toSorted()).toEqual([before.answer].flat().map((index) => before.options[index]));
      }
    }
  });

  test('TC-UNIT-15 a copy is an unpublished draft with new ids and a title that fits', () => {
    const { quiz: original } = quiz.parseQuiz(
      validQuiz({ title: 'x'.repeat(100), published: true, opensAt: 5 })
    );
    const copy = quiz.copyQuiz(original);
    expect(copy).toMatchObject({ published: false, opensAt: null, closesAt: null });
    expect(copy.title).toHaveLength(100);
    expect(copy.title.endsWith(' (copy)')).toBe(true);
    expect(copy.id).not.toBe(original.id);
    expect(copy.questions[0].id).not.toBe(original.questions[0].id);
  });
});
