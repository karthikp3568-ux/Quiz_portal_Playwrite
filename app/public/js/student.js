// What a student has done and what comes next. Used by the student's pages.
import { count } from './common.js';

// Earliest first. Quizzes without this time come last.
const earliest = (time) => (a, b) => (a[time] ?? Infinity) - (b[time] ?? Infinity) || 0;

// The best next step: finish what is running, then something new (what closes first), then another try.
export function nextQuiz(quizzes) {
  return (
    quizzes.find((quiz) => quiz.status === 'in-progress') ??
    quizzes.filter((quiz) => quiz.canStart).toSorted(earliest('closesAt'))[0] ??
    quizzes.find((quiz) => quiz.canRetake && !quiz.passed)
  );
}

// The quiz that opens next, for a student who has nothing to do until then.
export const upcomingQuiz = (quizzes) =>
  quizzes.filter((quiz) => quiz.availability === 'upcoming' && !quiz.passed).toSorted(earliest('opensAt'))[0];

// "3 minutes" when the quiz closes before the full time is over. Otherwise null.
export function shortTime({ minutesIfStarted, durationMinutes }) {
  if (minutesIfStarted >= durationMinutes) return null;
  return minutesIfStarted < 1 ? 'less than 1 minute' : count(minutesIfStarted, 'minute');
}

// The start screen of the exam. The timer starts only there.
export const examUrl = (quiz) => `/exam.html?quiz=${encodeURIComponent(quiz.id)}`;
