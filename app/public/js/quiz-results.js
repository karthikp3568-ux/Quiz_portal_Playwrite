import {
  $,
  api,
  count,
  downloadCsv,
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
const ATTEMPT_COLUMNS = ['Student', 'Submitted', 'Score', 'Outcome', 'Left exam', 'Answers'];
const STUDENT_COLUMNS = ['Student', 'Status', 'Best score', 'Attempts', 'Actions'];
const STATUS = {
  passed: ['badge passed', 'check', 'Passed'],
  failed: ['badge failed', 'cross', 'Failed'],
  writing: ['badge running', 'clock', 'Writing'],
  'not-taken': ['badge', 'todo', 'Not taken'],
};
const REFRESH_MS = 5000; // how often "Writing now" is updated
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
  const passed = finished.filter((student) => student.passed).length;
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
    count(attempt.timesLeft, 'time'),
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

// ---------- who is writing now ----------

// Only this list follows the exam. It has no buttons, so drawing it again disturbs nobody.
function showWriting({ students, submissions }) {
  const writing = students.filter((student) => student.writing);
  const added = submissions - results.submissions;
  $('writing-title').textContent = `Writing now: ${count(writing.length, 'student')}`;
  $('writing-list').replaceChildren(
    ...writing.map(({ name, writing: { answered, questionCount, endsAt } }) => {
      const end = new Date(endsAt).toLocaleTimeString([], { timeStyle: 'short' });
      return el('li', {}, [
        el('span', { text: name }),
        meter((answered / questionCount) * 100),
        el('span', { className: 'hint', text: `${answered} of ${questionCount} answered, ends ${end}` }),
      ]);
    })
  );
  $('more-time').hidden = writing.length === 0;
  $('writing-new').textContent = `${count(added, 'new result')}. Show`;
  $('writing-new').hidden = added <= 0;
  $('writing').hidden = writing.length === 0 && added <= 0;
}

async function updateWriting() {
  if (document.hidden || !results) return;
  const { ok, data } = await api('GET', resultsUrl);
  if (ok) showWriting(data);
}

async function giveMoreTime() {
  $('error').textContent = '';
  const { ok, data } = await api('POST', `/api/teacher/quizzes/${quizId}/extra-time`);
  if (ok) showNotice(`${count(data.students, 'student')} got 5 more minutes.`);
  else $('error').textContent = data.error;
  await updateWriting();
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

function download({ title, attempts }) {
  downloadCsv(`${title} results.csv`, [
    ['Student', 'Email', 'Submitted', 'Correct', 'Questions', 'Percent', 'Outcome', 'Times left exam'],
    ...attempts.map((a) => [
      a.studentName,
      a.studentEmail,
      formatDate(a.submittedAt),
      a.score,
      a.total,
      a.percent,
      a.passed ? 'Pass' : 'Fail',
      a.timesLeft,
    ]),
  ]);
}

// ---------- start ----------

async function load() {
  const reply = await api('GET', resultsUrl);
  if (!reply.ok) {
    $('error').textContent = reply.data.error;
    return;
  }
  results = reply.data;
  const { passPercent, outdatedResults, otherPassMark } = results;
  const isEmpty = results.attempts.length === 0;
  document.title = `${results.title} results - Quiz Portal`;
  $('band').replaceChildren(cover(results.title, 36, 4));
  $('quiz-title').textContent = `${results.title}: results`;
  $('submissions').textContent = results.submissions;
  $('average').textContent = percent(results.averagePercent);
  $('pass-rate').textContent = percent(results.passRate);
  $('pass-mark').textContent = percent(passPercent);
  $('other-pass-mark').hidden = otherPassMark === 0;
  $('other-pass-mark').textContent =
    `${count(otherPassMark, 'result')} came before the pass mark was changed. ` +
    `An exam keeps the pass mark it started with.`;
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
  showWriting(results);
  $('overview').hidden = isEmpty;
  $('no-attempts').hidden = !isEmpty;
  $('attempts-table').hidden = isEmpty;
  for (const id of ['tools', 'numbers', 'content']) $(id).hidden = false;
}

setUpHeader();
$('download').addEventListener('click', () => download(results));
$('student-filter').addEventListener('change', showStudents);
$('more-time').addEventListener('click', () => whileDisabled($('more-time'), giveMoreTime));
$('regrade').addEventListener('click', () => whileDisabled($('regrade'), regrade));
await load();
setInterval(updateWriting, REFRESH_MS);
