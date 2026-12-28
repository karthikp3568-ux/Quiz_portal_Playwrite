// Tells the teacher what is still missing. The server checks the same rules again when saving.

const isWhole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const simplify = (text) => text.trim().replace(/\s+/g, ' ').toLowerCase();

// Leaves out options without text, so a question with two answers needs no clean-up.
// A blank option that is marked as correct stays, because that is a mistake to point out.
export function withoutBlankOptions(question) {
  if (question.type === 'text') return question;
  const correct = [question.answer].flat();
  const kept = question.options.flatMap((text, i) => (text.trim() || correct.includes(i) ? [i] : []));
  const newIndex = (i) => kept.indexOf(i);
  return {
    ...question,
    options: kept.map((i) => question.options[i]),
    answer: Array.isArray(question.answer)
      ? question.answer.map(newIndex)
      : question.answer === null
        ? null
        : newIndex(question.answer),
  };
}

// Returns what a question still needs, or null when it is ready.
export function questionProblem(question) {
  const { type, text, options, answer } = withoutBlankOptions(question);
  if (!text.trim()) return 'Write the question.';
  if (type === 'text') {
    if (answer.length === 0) return 'Add an accepted answer.';
    return answer.length > 10 ? 'Keep it to 10 accepted answers.' : null;
  }
  if (options.length < 2) return 'Add at least two options.';
  if (options.some((option) => !option.trim())) return 'Fill in the option you marked as correct.';
  if (new Set(options.map(simplify)).size < options.length) return 'Two options are the same.';
  if (type === 'single' && answer === null) return 'Mark the correct option.';
  if (type === 'multiple' && answer.length === 0) return 'Mark every correct option.';
  return null;
}

// Returns a list of { text, field } for the first two steps. "field" is the id of the input.
export function settingsProblems(quiz) {
  const problems = [];
  if (!quiz.title.trim()) problems.push({ text: 'Give the quiz a name', field: 'title' });
  if (!isWhole(quiz.durationMinutes, 1, 180)) {
    problems.push({ text: 'Set a duration of 1 to 180 minutes', field: 'durationMinutes' });
  }
  if (!isWhole(quiz.passPercent, 1, 100)) {
    problems.push({ text: 'Set a pass mark of 1 to 100%', field: 'passPercent' });
  }
  if (!isWhole(quiz.maxAttempts, 1, 10)) {
    problems.push({ text: 'Allow 1 to 10 attempts', field: 'maxAttempts' });
  }
  if (quiz.opensAt && quiz.closesAt && quiz.closesAt <= quiz.opensAt) {
    problems.push({ text: 'Let the quiz close after it opens', field: 'closesAt' });
  }
  return problems;
}
