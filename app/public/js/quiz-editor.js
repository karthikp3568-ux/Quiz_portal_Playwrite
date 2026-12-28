import {
  $,
  api,
  count,
  el,
  icon,
  setUpHeader,
  stayWhenSignedOut,
  whileDisabled,
  withIcon,
} from './common.js';
import { cover } from './cover.js';
import { EXAMPLE, parseQuestions } from './paste-questions.js';
import { HINTS, TYPES, optionLabel } from './question.js';
import {
  cards,
  emptyQuestion,
  questionCard,
  readCard,
  refreshCards,
  setUpCards,
  showCheck,
} from './question-cards.js';
import { questionProblem, settingsProblems, withoutBlankOptions } from './quiz-checks.js';

const TEXTS = ['title', 'description'];
const NUMBERS = ['durationMinutes', 'passPercent', 'maxAttempts'];
const CHECKS = ['shuffle', 'published'];
const TIMES = ['opensAt', 'closesAt'];
const MAX_QUESTIONS = 50;

const quizId = new URLSearchParams(location.search).get('quiz');
const quizUrl = quizId ? `/api/teacher/quizzes/${encodeURIComponent(quizId)}` : '/api/teacher/quizzes';

let bank = [];
let shown; // the question card in the preview
let savedForm; // the form as it was last saved, to notice unsaved work
let version; // the version that was loaded, so the server can refuse an outdated save
let outdated = 0; // submitted results marked with an older answer key

// ---------- the form as data ----------

const read = (ids, property) => Object.fromEntries(ids.map((id) => [id, $(id)[property]]));

// A time field shows local time. The server works with milliseconds, or null for no time.
const readTime = (id) => ($(id).value ? new Date($(id).value).getTime() : null);
const localTime = (time) =>
  time === null
    ? ''
    : new Date(time - new Date(time).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

function readForm() {
  return {
    ...read(TEXTS, 'value'),
    ...read(NUMBERS, 'valueAsNumber'),
    ...read(CHECKS, 'checked'),
    ...Object.fromEntries(TIMES.map((id) => [id, readTime(id)])),
    version,
    questions: cards().map((card) => withoutBlankOptions(readCard(card))),
  };
}

function fillForm(quiz) {
  for (const id of [...TEXTS, ...NUMBERS]) $(id).value = quiz[id];
  for (const id of CHECKS) $(id).checked = quiz[id];
  for (const id of TIMES) $(id).value = localTime(quiz[id]);
  version = quiz.version;
  addQuestions(quiz.questions);
}

const hasUnsavedWork = () => savedForm !== undefined && JSON.stringify(readForm()) !== savedForm;

// ---------- guidance: checks, preview and summary ----------

function goTo(field) {
  field.focus({ preventScroll: true });
  field.scrollIntoView({ block: 'center' });
}

// Focuses the first field of a question that is still empty, or its text.
function goToCard(card) {
  const fields = [...card.querySelectorAll('.text, .option-text, .accepted')];
  goTo(fields.find((field) => !field.value.trim()) ?? fields[0]);
}

function checkItem(text, done, onClick) {
  if (done) return el('li', { className: 'done' }, [icon('check'), el('span', { text })]);
  const button = el('button', { type: 'button', className: 'link', text });
  button.addEventListener('click', onClick);
  return el('li', {}, [icon('todo'), button]);
}

// Everything that is not ready yet, as { text, go }.
function findProblems(quiz) {
  const settings = settingsProblems(quiz).map(({ text, field }) => ({ text, go: () => goTo($(field)) }));
  const questions = cards().flatMap((card, i) => {
    const problem = questionProblem(readCard(card));
    return problem ? [{ text: `Question ${i + 1}: ${problem}`, go: () => goToCard(card) }] : [];
  });
  if (cards().length === 0 && quiz.published) {
    questions.push({ text: 'Write at least one question', go: () => goTo($('add-question')) });
  }
  if (cards().length > MAX_QUESTIONS) {
    questions.push({ text: `Keep it to ${MAX_QUESTIONS} questions`, go: () => goToCard(cards().at(-1)) });
  }
  return [...settings, ...questions];
}

function showChecks(quiz) {
  const problems = findProblems(quiz);
  const left = problems.length;
  $('checks-title').textContent = left > 0 ? `${count(left, 'thing')} left to do` : 'Everything is ready';
  const ready = [
    ['Name and rules', settingsProblems(quiz).length === 0],
    [count(quiz.questions.length, 'question'), quiz.questions.length > 0],
  ];
  $('checks').replaceChildren(
    ...problems.slice(0, 5).map(({ text, go }) => checkItem(text, false, go)),
    ...(left > 5 ? [el('li', { className: 'hint', text: `and ${left - 5} more` })] : []),
    ...(left === 0 ? ready.filter(([, done]) => done).map(([text]) => checkItem(text, true)) : [])
  );
}

function showOutline() {
  $('outline').replaceChildren(
    ...cards().map((card, i) => {
      const problem = questionProblem(readCard(card));
      const button = el('button', {
        type: 'button',
        text: i + 1,
        className: problem ? '' : 'answered',
        'aria-label': `Go to question ${i + 1}: ${problem ?? 'ready'}`,
      });
      button.addEventListener('click', () => goToCard(card));
      return button;
    })
  );
}

function showPreview() {
  if (!cards().includes(shown)) shown = cards()[0];
  if (!shown) {
    $('preview').replaceChildren(el('p', { className: 'hint', text: 'Write a question to see it here.' }));
    return;
  }
  const { type, text, options } = withoutBlankOptions(readCard(shown));
  const answers =
    type === 'text'
      ? [el('input', { placeholder: 'The student types here' })]
      : options.map((option, i) => optionLabel(type, option, i));
  $('preview').replaceChildren(
    el('p', { className: 'lead', text: `Question ${cards().indexOf(shown) + 1} of ${cards().length}` }),
    el('p', { className: 'preview-question', text: text || 'Your question appears here.' }),
    el('p', { className: 'hint', text: HINTS[type] }),
    ...answers
  );
}

function showRulesSummary({ durationMinutes, passPercent, maxAttempts, closesAt, questions }) {
  const ready = settingsProblems({ title: 'any', durationMinutes, passPercent, maxAttempts }).length === 0;
  const needed = Math.ceil((passPercent * questions.length) / 100);
  $('rules-summary').hidden = !ready;
  $('rules-summary').textContent =
    `Students get ${count(durationMinutes, 'minute')} and ${count(maxAttempts, 'attempt')}. ` +
    `They pass with ${needed} of ${count(questions.length, 'question')} right.` +
    (closesAt !== null && closesAt <= Date.now() ? ' The closing time has passed, so nobody can start.' : '');
}

function showSaveState(quiz) {
  const state = quiz.published ? 'Students can see it after you save.' : 'It will be saved as a draft.';
  $('save-state').textContent = hasUnsavedWork() ? `Unsaved changes. ${state}` : 'No unsaved changes.';
}

// Runs after every change.
function showGuidance() {
  const quiz = readForm();
  $('band').replaceChildren(cover(quiz.title || 'New quiz', 36, 4));
  showRulesSummary(quiz);
  showChecks(quiz);
  showOutline();
  showPreview();
  showSaveState(quiz);
}

// ---------- adding and removing questions ----------

function addQuestions(questions) {
  const added = questions.map(questionCard);
  $('questions').append(...added);
  refreshCards();
  return added;
}

function removeCard(card) {
  const number = cards().indexOf(card) + 1;
  const after = card.nextElementSibling;
  card.remove();
  refreshCards();
  $('undo-text').textContent = `Question ${number} was removed.`;
  $('undo').hidden = false;
  $('undo-button').onclick = () => {
    $('questions').insertBefore(card, after?.isConnected ? after : null);
    refreshCards();
    $('undo').hidden = true;
    goToCard(card);
  };
}

// A new question gets the type of the last one, which is usually what the teacher wants.
function addEmptyQuestion() {
  const type = cards().at(-1)?.dataset.type ?? 'single';
  const [card] = addQuestions([emptyQuestion(type)]);
  goToCard(card);
}

// Enter moves to the next option, and adds one after the last. It never sends the form.
function handleEnter(event) {
  if (event.key !== 'Enter' || !event.target.matches('input')) return;
  event.preventDefault();
  if (!event.target.matches('.option-text')) return;
  const next = event.target.closest('.option-row').nextElementSibling;
  if (next) next.querySelector('.option-text').focus();
  else event.target.closest('fieldset').querySelector('.add-option:not([hidden])')?.click();
}

// ---------- pasting many questions ----------

// The answer as words, so the teacher can check that it was understood.
const answerText = ({ type, options, answer }) =>
  type === 'text'
    ? answer.join('; ')
    : [answer]
        .flat()
        .map((i) => options[i])
        .join(', ');

function showFound() {
  const found = parseQuestions($('paste-text').value);
  const unfinished = found.filter(questionProblem).length;
  $('paste-status').textContent =
    found.length === 0
      ? 'Found questions appear here.'
      : `${count(found.length, 'question')} found${unfinished > 0 ? `, ${unfinished} to finish later` : ''}`;
  $('paste-found').replaceChildren(
    ...found.map((question) => {
      const problem = questionProblem(question);
      return el('li', { className: problem ? '' : 'done' }, [
        el('span', { text: question.text || 'No question text' }),
        withIcon(problem ? 'todo' : 'check', problem ?? `Answer: ${answerText(question)}`, 'card-check'),
      ]);
    })
  );
  $('paste-add').disabled = found.length === 0;
}

function openPaste() {
  $('paste-text').value = '';
  showFound();
  $('paste').showModal();
}

function addPasted() {
  // The empty card a new quiz starts with would only be in the way.
  for (const card of cards()) if (!readCard(card).text.trim()) card.remove();
  const [first] = addQuestions(parseQuestions($('paste-text').value));
  $('paste').close();
  goToCard(first);
}

// ---------- question bank ----------

function bankItem({ quizTitle, question }) {
  const add = el('button', { type: 'button', 'aria-label': `Add: ${question.text}` }, [icon('plus'), 'Add']);
  add.addEventListener('click', () => {
    // A copy without the id, so the original question stays as it is.
    addQuestions([{ ...question, id: undefined }]);
    $('bank-status').textContent = `Added: ${question.text}`;
    add.replaceChildren(icon('check'), 'Added');
  });
  return el('li', {}, [
    el('div', { className: 'thumb' }, [cover(quizTitle, 2, 2)]),
    el('div', {}, [
      el('p', { text: question.text }),
      el('p', { className: 'hint', text: `${quizTitle} · ${TYPES[question.type]}` }),
    ]),
    add,
  ]);
}

function showBank() {
  const search = $('bank-search').value.trim().toLowerCase();
  const matches = bank.filter(({ quizTitle, question }) =>
    `${quizTitle} ${question.text}`.toLowerCase().includes(search)
  );
  $('bank-list').replaceChildren(...matches.map(bankItem));
  $('bank-status').textContent = matches.length === 0 ? 'No questions found.' : '';
}

async function openBank() {
  const { ok, data } = await api('GET', '/api/teacher/questions');
  if (!ok) {
    $('error').textContent = data.error;
    return;
  }
  bank = data.filter((entry) => entry.quizId !== quizId);
  $('bank-search').value = '';
  showBank();
  $('bank').showModal();
}

// ---------- saving ----------

// Results marked with the old answer key can be marked again with the new one.
function showOutdated() {
  $('regrade-text').textContent = `${count(outdated, 'submitted result')} used an older answer key.`;
  $('regrade').textContent = `Mark ${count(outdated, 'result')} again`;
  $('regrade-box').hidden = outdated === 0;
}

async function regrade() {
  const { ok, data } = await api('POST', `${quizUrl}/regrade`);
  if (!ok) {
    $('error').textContent = data.error;
    return;
  }
  outdated = 0;
  showOutdated();
  $('save-state').textContent = `${count(data.changed, 'result')} marked again.`;
}

// A draft may be unfinished. Only publishing needs every question to be complete.
function save(event) {
  event.preventDefault();
  $('error').textContent = '';
  const quiz = readForm();
  const [problem] = quiz.published ? findProblems(quiz) : [];
  if (problem) {
    $('error').textContent = `Not ready to publish. ${problem.text.replace(/[^.]$/, '$&.')}`;
    problem.go();
    return;
  }
  whileDisabled($('save'), async () => {
    const { ok, status, data } = await api(quizId ? 'PUT' : 'POST', quizUrl, quiz);
    if (!ok) {
      $('error').textContent = data.error;
      // A mistake in the quiz: go to the question the server names, or to the first problem.
      const card = cards()[data.question - 1];
      if (card) goToCard(card);
      else if (status === 400) findProblems(quiz)[0]?.go();
      return false;
    }
    savedForm = undefined; // nothing left to warn about
    if (!data.outdatedResults) {
      location.assign(`/teacher.html?saved=${encodeURIComponent(data.id)}`);
      return true;
    }
    // Stay, so the teacher can mark the old results again.
    version = data.version;
    outdated = data.outdatedResults;
    savedForm = JSON.stringify(readForm());
    showOutdated();
    showGuidance();
    $('save-state').textContent = 'Quiz saved.';
    $('regrade').focus();
    return false;
  });
}

// ---------- start ----------

stayWhenSignedOut();
setUpHeader();
setUpCards(showGuidance);
$('regrade').addEventListener('click', () => whileDisabled($('regrade'), regrade));
$('quiz-form').addEventListener('submit', save);
$('quiz-form').addEventListener('keydown', handleEnter);
$('quiz-form').addEventListener('input', (event) => {
  const card = event.target.closest('fieldset');
  if (card) showCheck(card);
  showGuidance();
});
$('questions').addEventListener('focusin', (event) => {
  shown = event.target.closest('fieldset');
  showPreview();
});
$('questions').addEventListener('remove-card', (event) => removeCard(event.target));
$('add-question').addEventListener('click', addEmptyQuestion);
$('open-paste').addEventListener('click', openPaste);
$('paste-text').addEventListener('input', showFound);
$('paste-example').addEventListener('click', () => {
  $('paste-text').value = EXAMPLE;
  showFound();
});
$('paste-add').addEventListener('click', addPasted);
$('paste-close').addEventListener('click', () => $('paste').close());
$('open-bank').addEventListener('click', openBank);
$('bank-close').addEventListener('click', () => $('bank').close());
$('bank-search').addEventListener('input', showBank);
addEventListener('beforeunload', (event) => {
  if (hasUnsavedWork()) event.preventDefault();
});
addEventListener('keydown', (event) => {
  if (event.ctrlKey && event.key === 's') {
    event.preventDefault();
    if (!$('save').disabled) $('quiz-form').requestSubmit();
  }
});

let loaded = true;
if (quizId) {
  $('page-title').textContent = 'Edit quiz';
  $('preview-link').href = `/exam.html?quiz=${encodeURIComponent(quizId)}`;
  $('preview-link').hidden = false;
  const { ok, data } = await api('GET', quizUrl);
  if (ok) {
    fillForm(data);
    outdated = data.outdatedResults;
    showOutdated();
  } else {
    $('error').textContent = data.error;
  }
  loaded = ok;
} else {
  addQuestions([emptyQuestion('single')]);
}
$('save').disabled = !loaded;
// The form appears only now: the loaded quiz would overwrite anything typed before.
$('quiz-form').hidden = false;
if (loaded) {
  savedForm = JSON.stringify(readForm());
  showGuidance();
  const asked = /^#question-\d+$/.test(location.hash) && document.querySelector(location.hash);
  if (asked) goToCard(asked);
}
