// Quiz rules: checking a quiz, building an exam paper, checking answers, grading and analysis.
// Nothing here touches the database or the network.
//
// Question types and their "answer":
//   single    index of the correct option, or null while nothing is chosen
//   multiple  indexes of all correct options
//   text      accepted answers; capitals and extra spaces are ignored
const crypto = require('node:crypto');

const TYPES = ['single', 'multiple', 'text'];
const MAX_TITLE = 100;
const MAX_TEXT_ANSWER = 200;
const MAX_DATE = 8.64e15; // the last moment a JavaScript date can hold

const isEmpty = (value) => value.trim() === '';
const fits = (value, max) => typeof value === 'string' && value.trim().length <= max;
const isWhole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const isTime = (value) => value === null || isWhole(value, 0, MAX_DATE);
const isUnique = (list) => new Set(list).size === list.length;

// Texts are compared in this form. NFKC makes the two ways to store "é" equal, and phones
// type curly quotes where a teacher typed straight ones.
const simplify = (value) =>
  value
    .normalize('NFKC')
    .replace(/[\u2018-\u201B]/g, "'")
    .replace(/[\u201C-\u201F]/g, '"')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

// ---------- checking a quiz sent by a teacher ----------

// Gives an unfinished question the same form as a finished one.
function withDefaults({ id, type, text, options, answer, explanation }) {
  const question = {
    id,
    type,
    text: text ?? '',
    answer: answer ?? (type === 'single' ? null : []),
    explanation: explanation ?? '',
  };
  if (type !== 'text') question.options = options ?? [];
  return question;
}

// Wrong types and broken limits. These are refused in a draft too.
function limitError({ type, text, options, answer, explanation }) {
  if (!TYPES.includes(type)) return 'choose a question type.';
  if (!fits(text, 500)) return 'enter the question text (up to 500 characters).';
  if (!fits(explanation, 500)) return 'the explanation must be text of up to 500 characters.';
  if (type === 'text') {
    if (!Array.isArray(answer) || answer.length > 10) return 'enter 1 to 10 accepted answers.';
    if (!answer.every((a) => fits(a, MAX_TEXT_ANSWER))) {
      return `accepted answers can have up to ${MAX_TEXT_ANSWER} characters.`;
    }
    return null;
  }
  if (!Array.isArray(options) || options.length > 6) return 'add 2 to 6 options.';
  if (!options.every((o) => fits(o, 200))) return 'options can have up to 200 characters.';
  const isOption = (i) => isWhole(i, 0, options.length - 1);
  if (type === 'single' && answer !== null && !isOption(answer)) return 'choose the correct option.';
  if (type === 'multiple' && !(Array.isArray(answer) && answer.every(isOption) && isUnique(answer))) {
    return 'choose at least one correct option.';
  }
  return null;
}

// What is still missing before students can get the question.
function unfinishedError({ type, text, options, answer }) {
  if (isEmpty(text)) return 'enter the question text (up to 500 characters).';
  if (type === 'text') {
    if (answer.length === 0) return 'enter 1 to 10 accepted answers.';
    return answer.some(isEmpty) ? 'accepted answers cannot be empty.' : null;
  }
  if (options.length < 2) return 'add 2 to 6 options.';
  if (options.some(isEmpty)) return 'fill in every option.';
  if (!isUnique(options.map(simplify))) return 'options must be different from each other.';
  if (answer === null) return 'choose the correct option.';
  if (type === 'multiple' && answer.length === 0) return 'choose at least one correct option.';
  return null;
}

const isFinished = (question) => unfinishedError(question) === null;

// The first question with a mistake, as { error, question: its number }, or null.
function firstMistake(questions, check) {
  for (const [i, question] of questions.entries()) {
    const mistake = check(question, i);
    if (mistake) return { error: `Question ${i + 1}: ${mistake}`, question: i + 1 };
  }
  return null;
}

// Why a quiz cannot be given to students yet, or null.
function publishError({ questions }) {
  if (questions.length === 0) return { error: 'Add at least one question before publishing.' };
  return firstMistake(questions, unfinishedError);
}

function settingsError({ title, description, durationMinutes, passPercent, maxAttempts, opensAt, closesAt }) {
  if (!fits(title, MAX_TITLE) || isEmpty(title)) return `Enter a title (up to ${MAX_TITLE} characters).`;
  if (!fits(description, 300)) return 'Keep the description under 300 characters.';
  if (!isWhole(durationMinutes, 1, 180)) return 'Duration must be 1 to 180 minutes.';
  if (!isWhole(passPercent, 1, 100)) return 'Pass mark must be 1 to 100%.';
  if (!isWhole(maxAttempts, 1, 10)) return 'Attempts allowed must be 1 to 10.';
  if (!isTime(opensAt) || !isTime(closesAt)) return 'Enter a valid opening and closing time.';
  if (opensAt !== null && closesAt !== null && closesAt <= opensAt) {
    return 'The closing time must be after the opening time.';
  }
  return null;
}

function cleanQuestion(question, knownIds) {
  const { id, type, text, options, answer, explanation } = question;
  const cleaned = {
    // An id is kept only if it already belongs to this quiz.
    id: knownIds.includes(id) ? id : crypto.randomUUID(),
    type,
    text: text.trim(),
    answer: type === 'text' ? answer.map((a) => a.trim()) : answer,
    explanation: explanation.trim(),
  };
  if (type !== 'text') cleaned.options = options.map((o) => o.trim());
  return cleaned;
}

// Returns { quiz }, or { error } and the number of the question if it is about one.
function parseQuiz(body, existing) {
  const input = body ?? {};
  const settings = {
    title: input.title,
    description: input.description,
    durationMinutes: input.durationMinutes,
    passPercent: input.passPercent,
    maxAttempts: input.maxAttempts,
    // Times that were not sent stay as they are. Only null removes them.
    opensAt: input.opensAt === undefined ? (existing?.opensAt ?? null) : input.opensAt,
    closesAt: input.closesAt === undefined ? (existing?.closesAt ?? null) : input.closesAt,
  };
  const error = settingsError(settings);
  if (error) return { error };

  const sent = input.questions ?? [];
  if (!Array.isArray(sent) || sent.length > 50) return { error: 'A quiz can have up to 50 questions.' };
  const questions = sent.map((question) => withDefaults(question ?? {}));
  const mistake = firstMistake(questions, limitError);
  if (mistake) return mistake;

  const knownIds = existing ? existing.questions.map((q) => q.id) : [];
  const quiz = {
    ...settings,
    id: existing?.id ?? crypto.randomUUID(),
    title: settings.title.trim(),
    description: settings.description.trim(),
    shuffle: input.shuffle === true,
    published: input.published === true,
    questions: questions.map((q) => cleanQuestion(q, knownIds)),
  };
  const ids = quiz.questions.map((q) => q.id);
  const repeated = firstMistake(quiz.questions, ({ id }, i) =>
    ids.indexOf(id) < i ? 'this question was sent twice.' : null
  );
  return repeated ?? (quiz.published ? publishError(quiz) : null) ?? { quiz };
}

// A draft with the same questions. It gets no opening times, because those belong to one class test.
function copyQuiz(quiz) {
  const ending = ' (copy)';
  return {
    ...quiz,
    id: crypto.randomUUID(),
    title: quiz.title.slice(0, MAX_TITLE - ending.length).trim() + ending,
    published: false,
    opensAt: null,
    closesAt: null,
    questions: quiz.questions.map((question) => ({ ...question, id: crypto.randomUUID() })),
  };
}

// "closed" starts exactly at the closing time.
function availability({ opensAt, closesAt }, now = Date.now()) {
  if (closesAt !== null && now >= closesAt) return 'closed';
  if (opensAt !== null && now < opensAt) return 'upcoming';
  return 'open';
}

// ---------- building an exam paper ----------

function shuffled(list) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// How many full minutes an exam gets that starts now, or at the opening time if that is later.
// It is less than the full time when the quiz closes before that.
function examMinutes({ durationMinutes, opensAt, closesAt }, now = Date.now()) {
  if (!closesAt || closesAt <= now) return durationMinutes;
  const start = Math.max(now, opensAt ?? 0);
  return Math.min(durationMinutes, Math.floor((closesAt - start) / 60_000));
}

function shuffleOptions(question) {
  if (question.type === 'text') return question;
  const order = shuffled(question.options.keys()); // old indexes in their new order
  const newIndex = (oldIndex) => order.indexOf(oldIndex);
  return {
    ...question,
    options: order.map((i) => question.options[i]),
    answer: question.type === 'single' ? newIndex(question.answer) : question.answer.map(newIndex),
  };
}

function buildPaper(quiz) {
  return {
    title: quiz.title,
    version: quiz.version,
    passPercent: quiz.passPercent,
    questions: quiz.shuffle ? shuffled(quiz.questions).map(shuffleOptions) : quiz.questions,
  };
}

// What the student's browser may see: no correct answer and no explanation.
const publicQuestion = ({ id, type, text, options }) => ({ id, type, text, options });

// ---------- checking and grading a student's answers ----------

const isOpen = (attempt) => !attempt.submittedAt;

// Returns the cleaned answer, null for "no answer", or undefined if it is not valid.
function cleanAnswer(question, answer) {
  if (answer === null) return null;
  if (question.type === 'text') {
    if (typeof answer !== 'string' || answer.length > MAX_TEXT_ANSWER) return undefined;
    return answer.trim() || null;
  }
  const isOption = (i) => isWhole(i, 0, question.options.length - 1);
  if (question.type === 'single') return isOption(answer) ? answer : undefined;
  if (!Array.isArray(answer) || !answer.every(isOption) || !isUnique(answer)) return undefined;
  return answer.length > 0 ? answer : null;
}

function isCorrect(question, answer) {
  if (answer === undefined) return false;
  if (question.type === 'single') return answer === question.answer;
  if (question.type === 'text') return question.answer.some((a) => simplify(a) === simplify(answer));
  return answer.length === question.answer.length && answer.every((i) => question.answer.includes(i));
}

// Turns an answer into readable text.
function describe(question, answer) {
  if (answer === undefined) return null;
  if (question.type === 'text') return Array.isArray(answer) ? answer.join(' or ') : answer;
  return [answer]
    .flat()
    .toSorted((a, b) => a - b)
    .map((i) => question.options[i])
    .join(', ');
}

function grade(attempt) {
  const { questions, passPercent } = attempt.paper;
  const score = questions.filter((q) => isCorrect(q, attempt.answers[q.id])).length;
  const total = questions.length;
  // Compared before rounding, so 66.67% does not pass a 67% mark.
  const passed = score * 100 >= passPercent * total;
  const tenths = Math.round((score / total) * 1000);
  return {
    score,
    total,
    // One decimal. A failed exam always shows less than the pass mark: 17 of 21 is 80.9%, not 81%.
    percent: (passed ? tenths : Math.min(tenths, passPercent * 10 - 1)) / 10,
    passed,
  };
}

function review(attempt, showAnswers) {
  return attempt.paper.questions.map((question) => {
    const answer = attempt.answers[question.id];
    return {
      text: question.text,
      yourAnswer: describe(question, answer),
      correct: isCorrect(question, answer),
      correctAnswer: showAnswers ? describe(question, question.answer) : null,
      explanation: showAnswers ? question.explanation || null : null,
    };
  });
}

// ---------- practising after the exam ----------

// The questions the student got wrong or left open.
const missedQuestions = ({ paper, answers }) =>
  paper.questions.filter((question) => !isCorrect(question, answers[question.id]));

// Marks one practice answer. Nothing is saved, so practising never changes a result.
const checkPractice = (question, answer) => ({
  correct: isCorrect(question, answer),
  correctAnswer: describe(question, question.answer),
  explanation: question.explanation || null,
});

// The best of a student's submitted exams with its grade, or null. One passed exam is enough to pass,
// also if the pass mark was raised later and a better exam failed because of that.
function bestResult(attempts) {
  const results = attempts
    .filter((attempt) => !isOpen(attempt))
    .map((attempt) => ({ attemptId: attempt.id, ...grade(attempt) }));
  if (results.length === 0) return null;
  const [best] = results.toSorted((a, b) => b.percent - a.percent || b.passed - a.passed);
  return { ...best, passed: results.some((result) => result.passed) };
}

// Where one student stands with one quiz. "extra" is the number of extra tries from a teacher.
function progress(quiz, attempts, extra) {
  return {
    open: attempts.find(isOpen),
    best: bestResult(attempts),
    attemptsUsed: attempts.length,
    // The limit can be lowered after a student has used more than that.
    maxAttempts: Math.max(quiz.maxAttempts + extra, attempts.length),
  };
}

// ---------- marking again after the answer key was corrected ----------

// Finds an option by its text. The exact text goes first, because "x²" and "x2" count as equal.
function findOption(options, text) {
  const exact = options.indexOf(text);
  return exact === -1 ? options.findIndex((o) => simplify(o) === simplify(text)) : exact;
}

// A question of a student's paper with the quiz's current answer key. Options are matched by text,
// because the paper can have another order. If that is not possible, the question stays as it was.
function withCurrentKey(question, quiz) {
  const current = quiz.questions.find(({ id }) => id === question.id);
  if (!current || current.type !== question.type || !isFinished(current)) return question;
  const { explanation } = current;
  if (current.type === 'text') return { ...question, answer: current.answer, explanation };
  const correct = [current.answer].flat().map((i) => findOption(question.options, current.options[i]));
  if (correct.includes(-1)) return question;
  return { ...question, answer: current.type === 'single' ? correct[0] : correct, explanation };
}

const markAgain = (paper, quiz) => ({
  ...paper,
  questions: paper.questions.map((question) => withCurrentKey(question, quiz)),
});

// True if marking again changes a mark, or if the result shows a "correct answer" that is wrong.
function isOutdated({ paper, answers }, quiz) {
  return paper.questions.some((question) => {
    const current = withCurrentKey(question, quiz);
    const answer = answers[question.id];
    const shownAsCorrect = question.type === 'text' ? question.answer : [question.answer];
    return (
      isCorrect(question, answer) !== isCorrect(current, answer) ||
      !shownAsCorrect.every((key) => isCorrect(current, key))
    );
  });
}

// ---------- question analysis ----------

// The answer as a list of texts: the options that were chosen, or what was typed.
function answerTexts({ type, options }, answer) {
  if (answer === undefined) return [];
  return type === 'text' ? [answer] : [answer].flat().map((i) => options[i]);
}

// Counts how often each option was chosen, or each short answer was typed (most common first).
function countChoices(question, texts) {
  if (question.type === 'text') {
    return [...Map.groupBy(texts, simplify).values()]
      .map((same) => ({ text: same[0], count: same.length, correct: isCorrect(question, same[0]) }))
      .toSorted((a, b) => b.count - a.count);
  }
  const chosen = texts.map((text) => findOption(question.options, text));
  const key = [question.answer].flat();
  return question.options.map((text, i) => ({
    text,
    count: chosen.filter((index) => index === i).length,
    correct: key.includes(i),
  }));
}

// How a question of the quiz went in the submitted exams.
function analyse(question, attempts) {
  const asked = attempts.flatMap(({ paper, answers }) => {
    const onPaper = paper.questions.find(({ id }) => id === question.id);
    return onPaper ? [{ onPaper, answer: answers[question.id] }] : [];
  });
  const choices = countChoices(
    question,
    asked.flatMap(({ onPaper, answer }) => answerTexts(onPaper, answer))
  );
  const counts = (correct) => choices.filter((c) => c.correct === correct).map((c) => c.count);
  const mostWrong = Math.max(0, ...counts(false));
  const leastCorrect = counts(true).length > 0 ? Math.min(...counts(true)) : 0;
  return {
    id: question.id,
    type: question.type,
    text: question.text,
    asked: asked.length,
    correct: asked.filter(({ onPaper, answer }) => isCorrect(onPaper, answer)).length,
    choices: question.type === 'text' ? choices.slice(0, 5) : choices,
    // A wrong answer that beats a correct one often means a mistake in the answer key.
    checkKey: mostWrong >= 2 && mostWrong > leastCorrect,
  };
}

module.exports = {
  isFinished,
  publishError,
  parseQuiz,
  copyQuiz,
  availability,
  examMinutes,
  buildPaper,
  publicQuestion,
  isOpen,
  cleanAnswer,
  grade,
  review,
  missedQuestions,
  checkPractice,
  bestResult,
  progress,
  markAgain,
  isOutdated,
  analyse,
};
