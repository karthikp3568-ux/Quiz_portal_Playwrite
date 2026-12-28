import {
  $,
  api,
  count,
  el,
  fillTable,
  formatDate,
  icon,
  meter,
  outcome,
  score,
  setUpHeader,
  withIcon,
} from './common.js';
import { cover } from './cover.js';
import { examUrl, nextQuiz, shortTime, upcomingQuiz } from './student.js';

const ORDER = ['in-progress', 'not-started', 'completed'];
const START_TEXT = { 'in-progress': 'Resume exam', 'not-started': 'Start exam', completed: 'Retake exam' };
const HISTORY_COLUMNS = ['Quiz', 'Submitted', 'Score', 'Outcome', 'Result'];

let quizzes = [];

const resultUrl = (attemptId) => `/result.html?attempt=${encodeURIComponent(attemptId)}`;

// What the student sees as the state of a quiz: [style, icon, text].
function stateOf(quiz) {
  if (quiz.status === 'in-progress') return ['running', 'clock', 'In progress'];
  if (quiz.status === 'not-started') return ['new', 'todo', 'Not started'];
  return quiz.passed ? ['passed', 'check', 'Passed'] : ['failed', 'cross', 'Not passed'];
}

const facts = (quiz) =>
  el('p', { className: 'facts' }, [
    withIcon('list', count(quiz.questionCount, 'question')),
    withIcon('clock', count(quiz.durationMinutes, 'minute')),
    withIcon('target', `Pass mark ${quiz.passPercent}%`),
  ]);

// When the student can write it: time left, opening or closing time.
function whenText(quiz) {
  if (quiz.status === 'in-progress') return `${count(Math.ceil(quiz.remainingSeconds / 60), 'minute')} left`;
  if (quiz.availability === 'upcoming') return `Opens ${formatDate(quiz.opensAt)}`;
  if (quiz.availability === 'closed') return 'Closed';
  if (shortTime(quiz)) return `Closes soon: you would get ${shortTime(quiz)}`;
  return quiz.closesAt ? `Closes ${formatDate(quiz.closesAt)}` : '';
}

// ---------- overview ----------

function showNext() {
  const quiz = nextQuiz(quizzes) ?? upcomingQuiz(quizzes);
  if (!quiz) {
    const done = quizzes.length > 0;
    $('next').replaceChildren(
      el('div', { className: 'next-cover' }, [cover('All done', 8, 6)]),
      el('div', { className: 'next-text' }, [
        el('h2', { id: 'next-title', text: done ? 'You are all caught up' : 'No quizzes yet' }),
        el('p', {
          text: done
            ? 'There is nothing left to do. New quizzes appear here.'
            : 'Your teacher has not published a quiz yet. New quizzes appear here.',
        }),
      ])
    );
    return;
  }
  const running = quiz.status === 'in-progress';
  const upcoming = !running && quiz.availability === 'upcoming';
  const lead = { 'in-progress': 'Still running', 'not-started': 'Up next', completed: 'Worth another try' };
  const action = el('a', {
    className: 'button primary',
    href: examUrl(quiz),
    text: running ? 'Resume exam' : 'Get ready',
  });
  $('next').replaceChildren(
    el('div', { className: 'next-cover' }, [cover(quiz.title, 8, 6)]),
    el('div', { className: 'next-text' }, [
      el('p', { className: 'lead', text: upcoming ? whenText(quiz) : lead[quiz.status] }),
      el('h2', { id: 'next-title', text: quiz.title }),
      el('p', { text: running ? `The timer keeps going: ${whenText(quiz)}.` : quiz.description }),
      facts(quiz),
      el('div', { className: 'actions' }, [action]),
    ])
  );
}

function showProgress() {
  const passed = quizzes.filter((quiz) => quiz.passed).length;
  const finished = quizzes.filter((quiz) => quiz.bestPercent !== null);
  $('progress').textContent = `${passed} of ${quizzes.length} passed`;
  $('board').replaceChildren(
    ...quizzes.map((quiz) => {
      const [style, name, text] = stateOf(quiz);
      return el('span', { className: `board-item ${style}`, title: `${quiz.title}: ${text}` }, [
        cover(quiz.title, 2, 2),
        icon(name),
      ]);
    })
  );
  const average = finished.reduce((sum, quiz) => sum + quiz.bestPercent, 0) / finished.length;
  const pinning = passed < quizzes.length ? 'Pass a quiz to pin its poster in full colour. ' : '';
  $('progress-details').textContent =
    pinning + (finished.length === 0 ? '' : `Average of your best scores: ${Math.round(average)}%.`);
}

// ---------- quizzes ----------

function quizLinks(quiz) {
  const start = el('a', { className: 'button', href: examUrl(quiz), text: START_TEXT[quiz.status] });
  if (quiz.status !== 'completed') return quiz.status === 'in-progress' || quiz.canStart ? [start] : [];
  const result = el('a', { className: 'button', href: resultUrl(quiz.attemptId), text: 'View result' });
  return quiz.canRetake ? [result, start] : [result];
}

function quizCard(quiz) {
  const [style, name, text] = stateOf(quiz);
  const parts = [
    el('div', { className: 'card-cover' }, [cover(quiz.title, 8, 3), withIcon(name, text, `badge ${style}`)]),
    el('h3', { text: quiz.title }),
    el('p', { text: quiz.description }),
    facts(quiz),
    el('p', { className: 'hint', text: `Attempts used: ${quiz.attemptsUsed} of ${quiz.maxAttempts}` }),
  ];
  if (whenText(quiz)) parts.push(withIcon('clock', whenText(quiz), 'fact when'));
  if (quiz.bestPercent !== null) {
    parts.push(
      el('p', { className: 'best' }, [`Best score ${quiz.bestPercent}%`, meter(quiz.bestPercent, style)])
    );
  }
  return el('li', { className: 'card quiz-card' }, [
    ...parts,
    el('div', { className: 'actions' }, quizLinks(quiz)),
  ]);
}

function showQuizzes() {
  const search = $('search').value.trim().toLowerCase();
  const status = $('status').value;
  const matches = quizzes.filter(
    (quiz) =>
      `${quiz.title} ${quiz.description}`.toLowerCase().includes(search) &&
      (status === '' || quiz.status === status)
  );
  $('quiz-list').replaceChildren(...matches.map(quizCard));
  $('no-match').textContent =
    quizzes.length === 0 ? 'No quizzes yet. New quizzes appear here.' : 'No quizzes match your search.';
  $('no-match').hidden = matches.length > 0;
}

function historyRow(attempt) {
  const link = el('a', {
    href: resultUrl(attempt.attemptId),
    text: 'View',
    'aria-label': `View result of ${attempt.quizTitle}`,
  });
  return [attempt.quizTitle, formatDate(attempt.submittedAt), score(attempt), outcome(attempt), link];
}

// ---------- start ----------

$('search').addEventListener('input', showQuizzes);
$('status').addEventListener('change', showQuizzes);

const replies = await Promise.all([setUpHeader(), api('GET', '/api/quizzes'), api('GET', '/api/attempts')]);
$('loading').hidden = true;
const failed = replies.find((reply) => !reply.ok);
if (failed) {
  $('error').textContent = failed.data.error;
} else {
  const [me, list, attempts] = replies.map((reply) => reply.data);
  $('welcome').textContent = `Welcome, ${me.name}`;
  quizzes = list.toSorted((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  showNext();
  showProgress();
  showQuizzes();
  fillTable($('history'), HISTORY_COLUMNS, attempts.map(historyRow));
  $('history-section').hidden = attempts.length === 0;
  $('content').hidden = false;
}
