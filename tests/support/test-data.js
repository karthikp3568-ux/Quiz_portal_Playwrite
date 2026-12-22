const { randomUUID } = require('node:crypto');
const quizzes = require('../../app/data/quizzes.json');

// A student nobody else uses, so tests never affect each other.
function newStudent(overrides = {}) {
  return {
    name: 'Test Student',
    email: `student-${randomUUID()}@quiz.test`,
    password: 'Passw0rd!',
    ...overrides,
  };
}

// A valid quiz with two questions and a title nobody else uses.
function newQuiz(overrides = {}) {
  return {
    title: `Quiz ${randomUUID()}`,
    description: 'Made by a test.',
    durationMinutes: 10,
    passPercent: 50,
    maxAttempts: 1,
    shuffle: false,
    published: true,
    questions: [
      { type: 'single', text: 'What is 1 + 1?', options: ['1', '2', '3'], answer: 1, explanation: '' },
      { type: 'single', text: 'What is 2 + 2?', options: ['3', '4', '5'], answer: 1, explanation: '' },
    ],
    ...overrides,
  };
}

const byId = (id) => quizzes.find((quiz) => quiz.id === id);

module.exports = {
  quizzes,
  testingQuiz: byId('testing-basics'), // five "choose one" questions, one attempt
  mixedQuiz: byId('test-design'), // all question types, two attempts
  newStudent,
  newQuiz,
  correctOption: (question) => question.options[question.answer],
  wrongOption: (question) => question.options[(question.answer + 1) % question.options.length],
};
