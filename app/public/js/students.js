import { $, api, downloadCsv, el, fillTable, setUpHeader, whileDisabled } from './common.js';

const COLUMNS = ['Student', 'Quizzes taken', 'Average', 'Password'];

let students = [];
let chosen; // the student whose password is being reset

function askToReset(student) {
  chosen = student;
  $('reset-title').textContent = 'Reset password?';
  $('reset-text').textContent = `${student.name} gets a new temporary password and is signed out everywhere.`;
  $('reset-ask').hidden = false;
  $('reset-done').hidden = true;
  $('reset').showModal();
}

async function reset() {
  const url = `/api/teacher/students/${encodeURIComponent(chosen.id)}/reset-password`;
  const { ok, data } = await api('POST', url);
  if (!ok) {
    $('reset').close();
    $('error').textContent = data.error;
    return;
  }
  $('reset-title').textContent = `New password for ${chosen.name}`;
  $('temporary').textContent = data.password;
  $('reset-ask').hidden = true;
  $('reset-done').hidden = false;
  $('reset-close').focus();
}

function studentRow(student) {
  const reset = el('button', {
    type: 'button',
    className: 'quiet',
    text: 'Reset password',
    'aria-label': `Reset password of ${student.name}`,
  });
  reset.addEventListener('click', () => askToReset(student));
  return [
    el('span', { className: 'person' }, [
      el('span', { text: student.name }),
      el('span', { className: 'hint', text: student.email }),
    ]),
    student.quizzesTaken,
    student.averagePercent === null ? '-' : `${student.averagePercent}%`,
    student.demo ? el('span', { className: 'hint', text: 'Demo account, no password' }) : reset,
  ];
}

function showStudents() {
  const search = $('find').value.trim().toLowerCase();
  const matches = students.filter(({ name, email }) => `${name} ${email}`.toLowerCase().includes(search));
  fillTable($('students'), COLUMNS, matches.map(studentRow));
  $('no-match').textContent =
    students.length === 0 ? 'No student has an account yet.' : 'No student has this name or email.';
  $('no-match').hidden = matches.length > 0;
  $('students-table').hidden = matches.length === 0;
}

// One row for each student and one column for each quiz, with the best marks.
async function downloadMarks() {
  $('error').textContent = '';
  const { ok, data } = await api('GET', '/api/teacher/marks');
  if (!ok) {
    $('error').textContent = data.error;
    return;
  }
  downloadCsv('All marks.csv', [
    ['Student', 'Email', ...data.quizzes.map((title) => `${title} (%)`), 'Average (%)'],
    ...data.students.map((student) => [
      student.name,
      student.email,
      ...student.marks.map((mark) => mark ?? 'Not taken'),
      student.averagePercent ?? '',
    ]),
  ]);
}

setUpHeader();
$('download').addEventListener('click', () => whileDisabled($('download'), downloadMarks));
$('find').addEventListener('input', showStudents);
$('reset-cancel').addEventListener('click', () => $('reset').close());
$('reset-close').addEventListener('click', () => $('reset').close());
$('reset-confirm').addEventListener('click', () => whileDisabled($('reset-confirm'), reset));

const { ok, data } = await api('GET', '/api/teacher/students');
$('loading').hidden = true;
if (ok) {
  students = data;
  showStudents();
} else {
  $('error').textContent = data.error;
}
