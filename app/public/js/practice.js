// Practising the questions the student missed in one exam. The server marks each answer and saves nothing.
import { $, api, count, el, setUpHeader, whileDisabled, withIcon } from './common.js';
import { answerField, HINTS, optionLabel } from './question.js';

const attemptId = encodeURIComponent(new URLSearchParams(location.search).get('attempt') ?? '');
const practiceUrl = `/api/attempts/${attemptId}/practice`;

let questions = [];
let current = 0;
let right = 0;

function showQuestion(index) {
  current = index;
  const { type, text, options } = questions[index];
  $('progress').textContent = `Question ${index + 1} of ${questions.length}`;
  $('question-text').textContent = text;
  $('question-hint').textContent = HINTS[type];
  $('options').replaceChildren(
    ...(type === 'text' ? [answerField()] : options.map((option, i) => optionLabel(type, option, i)))
  );
  $('feedback').replaceChildren();
  $('question').disabled = false;
  $('check').hidden = false;
  $('next').hidden = true;
  $('next').textContent = index === questions.length - 1 ? 'Finish' : 'Next question';
  $('done').hidden = true;
  $('practice').hidden = false;
}

function chosenAnswer({ type }) {
  if (type === 'text') return $('options').querySelector('input').value.trim() || null;
  const chosen = [...$('options').querySelectorAll('input:checked')].map((box) => Number(box.value));
  if (chosen.length === 0) return null;
  return type === 'single' ? chosen[0] : chosen;
}

async function check() {
  $('error').textContent = '';
  const question = questions[current];
  const { ok, data } = await api('POST', practiceUrl, {
    questionId: question.id,
    answer: chosenAnswer(question),
  });
  if (!ok) {
    $('error').textContent = data.error;
    return;
  }
  if (data.correct) right += 1;
  $('feedback').replaceChildren(
    data.correct
      ? withIcon('check', 'Right!', 'outcome good')
      : withIcon('cross', `Not right yet. Correct answer: ${data.correctAnswer}`, 'outcome bad'),
    ...(data.explanation ? [el('p', { text: `Why: ${data.explanation}` })] : [])
  );
  $('question').disabled = true;
  $('check').hidden = true;
  $('next').hidden = false;
  $('next').focus();
}

function next() {
  if (current < questions.length - 1) {
    showQuestion(current + 1);
    $('question').focus();
    return;
  }
  $('practice').hidden = true;
  $('done').hidden = false;
  $('done-title').textContent = `${right} of ${questions.length} right this time`;
  $('done-text').textContent =
    right === questions.length
      ? 'You know them all now.'
      : `Go through the ${count(questions.length, 'question')} once more. It gets easier.`;
  $('done-title').focus();
}

function restart() {
  right = 0;
  showQuestion(0);
  $('question').focus();
}

setUpHeader();
for (const id of ['back', 'done-back']) $(id).href = `/result.html?attempt=${attemptId}`;
$('practice').addEventListener('submit', (event) => {
  event.preventDefault();
  whileDisabled($('check'), check);
});
$('next').addEventListener('click', next);
$('again').addEventListener('click', restart);

const { ok, data } = await api('GET', practiceUrl);
if (ok) {
  questions = data.questions;
  document.title = `Practise ${data.quizTitle} - Quiz Portal`;
  $('title').textContent = `Practise: ${data.quizTitle}`;
  if (questions.length > 0) showQuestion(0);
  else $('error').textContent = 'You missed no question in this exam.';
} else {
  $('error').textContent = data.error;
}
