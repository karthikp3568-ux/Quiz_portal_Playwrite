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
  showNotice,
  whileDisabled,
  withIcon,
} from './common.js';
import { cover } from './cover.js';

const QUESTION_COLUMNS = ['Question', 'Asked', 'Correct', 'Correct rate'];
const ATTEMPT_COLUMNS = ['Student', 'Submitted', 'Score', 'Outcome', 'Answers'];
const STUDENT_COLUMNS = ['Student', 'Status', 'Best score', 'Attempts', 'Actions'];
const STATUS = {
  passed: ['badge passed', 'check', 'Passed'],
  failed: ['badge failed', 'cross', 'Failed'],
  writing: ['badge running', 'clock', 'Writing'],
  'not-taken': ['badge', 'todo', 'Not taken'],
};
const LOW_RATE = 50; // below this, a question is worth explaining again
const GROUPS = 5; // bars in the score chart, 20% wide each

const quizId = encodeURIComponent(new URLSearchParams(location.search).get('quiz') ?? '');
const resultsUrl = `/api/teacher/quizzes/${quizId}/results`;
const percent = (value) => (value === null ? '-' : `${value}%`);

let results;

// ---------- scores ----------

// Counts how many students scored 0-19%, 20-39% and so on with their best exam. 100% belongs to the last group.
function showSpread({ students, passRate, passPercent }) {
  const size = 100 / GROUPS;
  const groups = Array(GROUPS).fill(0);
  const finished = students.filter((student) => student.bestPercent !== null);
  for (const { bestPercent } of finished) groups[Math.min(GROUPS - 1, Math.floor(bestPercent / size))] += 1;

  const most = Math.max(...groups);
  const bars = groups.map((students, i) => {
    const range = `${i * size}-${i === GROUPS - 1 ? 100 : (i + 1) * size - 1}%`;
    const bar = el('span', { className: 'bar' });
    bar.style.height = `${(students / most) * 80}%`; // the rest is room for the number
    return el('div', { className: 'bar-group', title: `${range}: ${count(students, 'student')}` }, [
      el('span', { className: 'bar-space' }, [el('span', { text: students || '' }), bar]),
      el('span', { className: 'bar-name', text: range }),
    ]);
  });
  const passLine = el('span', { className: 'pass-line', text: `Pass mark ${passPercent}%` });
  passLine.style.left = `${passPercent}%`;
  passLine.classList.toggle('left-side', passPercent > 60);
  $('spread').replaceChildren(...bars, passLine);
  const passed = finished.filter((student) => student.status === 'passed').length;
  $('spread-text').textContent = `${passed} of ${count(finished.length, 'student')} passed (${passRate}%).`;
}

// ---------- questions ----------

const rateOf = ({ asked, correct }) => (asked === 0 ? null : Math.round((correct / asked) * 100));

const questionUrl = (number) => `/quiz-editor.html?quiz=${quizId}#question-${number}`;

function showHardQuestions(questions) {
  const hard = questions.filter(({ rate }) => rate !== null && rate < LOW_RATE).slice(0, 3);
  $('teach-text').textContent =
    hard.length > 0
      ? 'Fewer than half of the answers were right.'
      : 'Nothing stands out. At least half of the answers to every question were right.';
  $('teach').replaceChildren(
    ...hard.map(({ text, rate, number }) =>
      el('li', {}, [
        el('strong', { text: `${rate}%` }),
        el('span', {}, [
          el('span', { text }),
          el('a', { href: questionUrl(number), text: `Open question ${number}` }),
        ]),
      ])
    )
  );
}

// What the students chose. A wrong option chosen more often than a correct one may mean a wrong key.
function questionCell({ number, text, choices, checkKey }) {
  return el('div', { className: 'question-cell' }, [
    el('span', { className: 'multiline', text: `${number}. ${text}` }),
    el(
      'ul',
      { className: 'choices', 'aria-label': `Choices for question ${number}` },
      choices.map((choice) =>
        el('li', { className: choice.correct ? 'good' : '' }, [
          icon(choice.correct ? 'check' : 'cross'),
          el('span', { text: `${choice.text}: ${choice.count}` }),
        ])
      )
    ),
    ...(checkKey ? [withIcon('alert', 'Check the answer key', 'fact check-key')] : []),
  ]);
}

function questionRow(question) {
  const { asked, correct, rate } = question;
  const isLow = rate !== null && rate < LOW_RATE;
  const cell =
    rate === null
      ? '-'
      : el('span', { className: 'percent' }, [`${rate}%`, meter(rate, isLow ? 'failed' : 'passed')]);
  return [questionCell(question), asked, correct, cell];
}

// ---------- attempts ----------

function attemptRow(attempt) {
  const link = el('a', {
    href: `/result.html?attempt=${encodeURIComponent(attempt.attemptId)}`,
    text: 'View',
    'aria-label': `View answers of ${attempt.studentName}`,
  });
  return [
    el('span', { className: 'person' }, [
      el('span', { text: attempt.studentName }),
      el('span', { className: 'hint', text: attempt.studentEmail }),
    ]),
    formatDate(attempt.submittedAt) + (attempt.autoSubmitted ? ' (time ran out)' : ''),
    score(attempt),
    outcome(attempt),
    link,
  ];
}

// ---------- students ----------

async function allowAnotherTry(student) {
  const { ok, data } = await api('POST', `/api/teacher/quizzes/${quizId}/extra-attempts`, {
    studentId: student.studentId,
  });
  if (!ok) {
    $('error').textContent = data.error;
    return false;
  }
  student.maxAttempts = data.maxAttempts;
  showNotice(`${student.name} can take the quiz once more.`);
  showStudents(); // draws the row again, without this button
  return true;
}

function studentRow(student) {
  const [className, name, text] = STATUS[student.status];
  const actions = [];
  if (student.attemptId) {
    actions.push(
      el('a', {
        href: `/result.html?attempt=${encodeURIComponent(student.attemptId)}`,
        text: 'View',
        'aria-label': `View best result of ${student.name}`,
      })
    );
  }
  if (student.attemptsUsed >= student.maxAttempts && student.status !== 'not-taken') {
    const button = el('button', {
      type: 'button',
      className: 'quiet',
      text: 'Allow another try',
      'aria-label': `Allow another try: ${student.name}`,
    });
    button.addEventListener('click', () => whileDisabled(button, () => allowAnotherTry(student)));
    actions.push(button);
  }
  return [
    el('span', { className: 'person' }, [
      el('span', { text: student.name }),
      el('span', { className: 'hint', text: student.email }),
    ]),
    withIcon(name, text, className),
    percent(student.bestPercent),
    `${student.attemptsUsed} of ${student.maxAttempts}`,
    el('div', { className: 'row-actions' }, actions),
  ];
}

function showStudents() {
  const wanted = $('student-filter').value;
  const shown = results.students.filter((student) => wanted === '' || student.status === wanted);
  fillTable($('students'), STUDENT_COLUMNS, shown.map(studentRow));
  $('no-students').textContent =
    results.students.length === 0 ? 'No student has an account yet.' : 'No student has this status.';
  $('no-students').hidden = shown.length > 0;
  for (const option of $('student-filter').options) {
    const number = results.students.filter((student) => student.status === option.value).length;
    option.textContent = `${option.dataset.name} (${option.value ? number : results.students.length})`;
  }
}

// ---------- marking again and downloading ----------

async function regrade() {
  const { ok, data } = await api('POST', `/api/teacher/quizzes/${quizId}/regrade`);
  if (!ok) {
    $('error').textContent = data.error;
    return false;
  }
  showNotice(`${count(data.changed, 'result')} marked again with the current answer key.`);
  await load();
  return false;
}

// One quoted cell. A leading = + - or @ would run as a formula in Excel, so it gets a ' in front.
function csvCell(value) {
  const text = String(value).replaceAll('"', '""');
  return `"${/^[=+\-@]/.test(text) ? "'" : ''}${text}"`;
}

function download({ title, attempts }) {
  const lines = [
    ['Student', 'Email', 'Submitted', 'Correct', 'Questions', 'Percent', 'Outcome'],
    ...attempts.map((a) => [
      a.studentName,
      a.studentEmail,
      formatDate(a.submittedAt),
      a.score,
      a.total,
      a.percent,
      a.passed ? 'Pass' : 'Fail',
    ]),
  ];
  const csv = lines.map((line) => line.map(csvCell).join(',')).join('\r\n');
  // The first character tells Excel that the file is UTF-8.
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv' }));
  el('a', { href: url, download: `${title} results.csv` }).click();
  URL.revokeObjectURL(url);
}

// ---------- start ----------

async function load() {
  const reply = await api('GET', resultsUrl);
  if (!reply.ok) {
    $('error').textContent = reply.data.error;
    return;
  }
  results = reply.data;
  const { passPercent, outdatedResults } = results;
  const isEmpty = results.attempts.length === 0;
  document.title = `${results.title} results - Quiz Portal`;
  $('band').replaceChildren(cover(results.title, 36, 4));
  $('quiz-title').textContent = `${results.title}: results`;
  $('submissions').textContent = results.submissions;
  $('average').textContent = percent(results.averagePercent);
  $('pass-rate').textContent = percent(results.passRate);
  $('pass-mark').textContent = percent(passPercent);
  $('edit').href = `/quiz-editor.html?quiz=${quizId}`;
  $('download').hidden = isEmpty;
  $('regrade-text').textContent = `${count(outdatedResults, 'submitted result')} used an older answer key.`;
  $('regrade-box').hidden = outdatedResults === 0;

  // The hardest questions first. Questions nobody was asked come last.
  const questions = results.questions
    .map((question, i) => ({ ...question, number: i + 1, rate: rateOf(question) }))
    .sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101));
  fillTable($('questions'), QUESTION_COLUMNS, questions.map(questionRow));
  fillTable($('attempts'), ATTEMPT_COLUMNS, results.attempts.map(attemptRow));
  if (!isEmpty) {
    showSpread(results);
    showHardQuestions(questions);
  }
  showStudents();
  $('overview').hidden = isEmpty;
  $('no-attempts').hidden = !isEmpty;
  $('attempts-table').hidden = isEmpty;
  for (const id of ['tools', 'numbers', 'content']) $(id).hidden = false;
}

setUpHeader();
$('download').addEventListener('click', () => download(results));
$('student-filter').addEventListener('change', showStudents);
$('regrade').addEventListener('click', () => whileDisabled($('regrade'), regrade));
await load();
