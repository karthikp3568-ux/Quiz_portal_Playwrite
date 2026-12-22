// What a student has done and what comes next. Used by the dashboard and the result page.

// The same rule as the server: compared before rounding, so 66.67% does not pass a 67% mark.
export function hasPassed({ bestPercent, questionCount, passPercent }) {
  if (bestPercent === null) return false;
  const correct = Math.round((bestPercent * questionCount) / 100);
  return correct * 100 >= passPercent * questionCount;
}

// The best next step: finish what is running, then something new, then another try.
export function nextQuiz(quizzes) {
  return (
    quizzes.find((quiz) => quiz.status === 'in-progress') ??
    quizzes.find((quiz) => quiz.canStart) ??
    quizzes.find((quiz) => quiz.canRetake && !hasPassed(quiz))
  );
}

// The start screen of the exam. The timer starts only there.
export const examUrl = (quiz) => `/exam.html?quiz=${encodeURIComponent(quiz.id)}`;
