import {
  $,
  api,
  count,
  el,
  fillTable,
  formatDate,
  icon,
  iconButton,
  meter,
  setUpHeader,
  showNotice,
  takeFromAddress,
  whileDisabled,
  withIcon,
} from './common.js';
import { cover } from './cover.js';
import { examUrl } from './student.js';

const COLUMNS = ['Quiz', 'Status', 'Questions', 'Submissions', 'Average', 'Pass rate', 'Actions'];
const LOW_PASS_RATE = 50;

let quizzes = [];
let toDelete;
let toShare;

const editUrl = (quiz) => `/quiz-editor.html?quiz=${encodeURIComponent(quiz.id)}`;
const resultsUrl = (quiz) => `/quiz-results.html?quiz=${encodeURIComponent(quiz.id)}`;
const quizUrl = (quiz) => `/api/teacher/quizzes/${encodeURIComponent(quiz.id)}`;

// ---------- what needs attention ----------

// Returns [icon, text, link text, link], or null when the quiz is fine.
function attentionFor(quiz) {
  if (quiz.outdatedResults > 0) {
    const text = `${count(quiz.outdatedResults, 'result')} used an older answer key.`;
    return ['alert', text, 'Mark again', resultsUrl(quiz)];
  }
  if (quiz.passRate !== null && quiz.passRate < LOW_PASS_RATE) {
    const text = `Only ${quiz.passRate}% passed. See which questions were hard.`;
    return ['alert', text, 'See results', resultsUrl(quiz)];
  }
  if (quiz.questionCount === 0) return ['edit', 'A draft without questions.', 'Add questions', editUrl(quiz)];
  if (!quiz.published) {
    const text = `A draft with ${count(quiz.questionCount, 'question')}. Students cannot see it yet.`;
    return ['edit', text, 'Finish it', editUrl(quiz)];
  }
  return null;
}

function attentionItem(quiz) {
  const [name, text, linkText, href] = attentionFor(quiz);
  return el('li', { className: 'card' }, [
    el('div', { className: 'thumb' }, [cover(quiz.title, 2, 2)]),
    el('div', {}, [el('h3', { text: quiz.title }), withIcon(name, text)]),
    el('a', { href, text: linkText, className: 'button', 'aria-label': `${linkText}: ${quiz.title}` }),
  ]);
}

// ---------- table ----------

function askToDelete(quiz) {
  toDelete = quiz;
  $('confirm-text').textContent = `"${quiz.title}" will be removed for good.`;
  $('confirm').showModal();
}

// The server saves a copy as a draft, which then opens in the editor.
async function duplicate(quiz) {
  $('error').textContent = '';
  const { ok, data } = await api('POST', `${quizUrl(quiz)}/copy`);
  if (ok) location.assign(editUrl(data));
  else $('error').textContent = data.error;
}

async function setPublished(quiz, button) {
  $('error').textContent = '';
  await whileDisabled(button, async () => {
    const { ok, data } = await api('PUT', `${quizUrl(quiz)}/published`, { published: !quiz.published });
    if (!ok) {
      $('error').textContent = data.error;
      return false;
    }
    showNotice(`"${quiz.title}" is ${quiz.published ? 'a draft again' : 'published'}.`);
    await showQuizzes(); // draws a new button
    offerLink(quizzes.find(({ id }) => id === quiz.id));
    return true;
  });
}

// After publishing, the next step is to tell the students.
function offerLink(quiz) {
  toShare = quiz;
  $('share').hidden = !quiz?.published || Boolean(quiz.closesAt && quiz.closesAt <= Date.now());
}

// The link opens the start screen of the exam. A student who is signed out signs in first.
async function copyLink(quiz) {
  $('share').hidden = true;
  const url = new URL(examUrl(quiz), location.href).href;
  try {
    await navigator.clipboard.writeText(url);
    showNotice(`The link to "${quiz.title}" is copied. Paste it into a message to your students.`);
  } catch {
    // The browser blocks copying on pages without https.
    showNotice(`Copy this link for your students: ${url}`);
  }
}

function quizActions(quiz) {
  const link = (name, text, href) =>
    el('a', { href, className: 'row-link', 'aria-label': `${text} ${quiz.title}` }, [icon(name), text]);
  return el('div', { className: 'row-actions' }, [
    link('edit', 'Edit', editUrl(quiz)),
    link('chart', 'Results', resultsUrl(quiz)),
    link('forward', 'Preview', examUrl(quiz)),
    ...(quiz.published ? [iconButton('link', `Copy link to ${quiz.title}`, () => copyLink(quiz))] : []),
    iconButton('copy', `Duplicate ${quiz.title}`, () => duplicate(quiz)),
    iconButton('trash', `Delete ${quiz.title}`, () => askToDelete(quiz)),
  ]);
}

function percentCell(value, isLow = false) {
  if (value === null) return '-';
  return el('span', { className: 'percent' }, [`${value}%`, meter(value, isLow ? 'failed' : '')]);
}

// When students can take it.
function timesText({ opensAt, closesAt }) {
  if (closesAt && closesAt <= Date.now()) return 'Closed';
  if (opensAt && opensAt > Date.now()) return `Opens ${formatDate(opensAt)}`;
  return closesAt ? `Closes ${formatDate(closesAt)}` : '';
}

function statusCell(quiz) {
  const toggle = el('button', {
    type: 'button',
    className: 'quiet',
    text: quiz.published ? 'Unpublish' : 'Publish',
    'aria-label': `${quiz.published ? 'Unpublish' : 'Publish'} ${quiz.title}`,
  });
  toggle.addEventListener('click', () => setPublished(quiz, toggle));
  return el('span', { className: 'status-cell' }, [
    quiz.published ? withIcon('check', 'Published', 'badge passed') : withIcon('edit', 'Draft', 'badge'),
    toggle,
    el('span', { className: 'hint', text: timesText(quiz) }),
  ]);
}

function quizRow(quiz) {
  return [
    el('span', { className: 'quiz-name' }, [
      el('span', { className: 'thumb' }, [cover(quiz.title, 2, 2)]),
      el('span', { text: quiz.title }),
    ]),
    statusCell(quiz),
    quiz.questionCount,
    quiz.submissions,
    percentCell(quiz.averagePercent),
    percentCell(quiz.passRate, quiz.passRate < LOW_PASS_RATE),
    quizActions(quiz),
  ];
}

function showTable() {
  const search = $('find').value.trim().toLowerCase();
  const matches = quizzes.filter((quiz) => quiz.title.toLowerCase().includes(search));
  fillTable($('quizzes'), COLUMNS, matches.map(quizRow));
  $('no-match').textContent =
    quizzes.length === 0 ? 'You have no quizzes yet. Make your first one.' : 'No quiz has this name.';
  $('no-match').hidden = matches.length > 0;
}

async function showQuizzes() {
  const { ok, data } = await api('GET', '/api/teacher/quizzes');
  $('loading').hidden = true;
  if (!ok) {
    $('error').textContent = data.error;
    return;
  }
  quizzes = data;
  const needAttention = quizzes.filter(attentionFor);
  $('attention').replaceChildren(...needAttention.map(attentionItem));
  $('attention-section').hidden = needAttention.length === 0;
  $('quizzes-section').hidden = false;
  showTable();
}

// ---------- start ----------

setUpHeader();
$('find').addEventListener('input', showTable);
$('confirm-cancel').addEventListener('click', () => $('confirm').close());
$('confirm-delete').addEventListener('click', () =>
  whileDisabled($('confirm-delete'), async () => {
    $('error').textContent = '';
    const { ok, data } = await api('DELETE', `/api/teacher/quizzes/${encodeURIComponent(toDelete.id)}`);
    $('confirm').close();
    $('share').hidden = true;
    if (ok) showNotice(`"${toDelete.title}" was deleted.`);
    else $('error').textContent = data.error;
    await showQuizzes();
  })
);

$('share-copy').addEventListener('click', () => copyLink(toShare));

const savedId = takeFromAddress('saved');
if (savedId) showNotice('Quiz saved.');
await showQuizzes();
if (savedId) offerLink(quizzes.find(({ id }) => id === savedId));
