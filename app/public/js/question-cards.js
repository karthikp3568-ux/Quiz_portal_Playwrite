// The question cards in the quiz editor. The cards on the page are the quiz: readCard turns
// a card back into data, so there is no second copy to keep in step.
import { $, el, icon, iconButton } from './common.js';
import { TYPES } from './question.js';
import { questionProblem } from './quiz-checks.js';

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 6;
const EMPTY_OPTIONS = ['', '', '', ''];

let nextGroup = 0; // gives every question its own radio group
let onChange; // called after every change made with a button

export const cards = () => [...$('questions').children];

export const emptyQuestion = (type) => ({
  type,
  text: '',
  options: type === 'text' ? undefined : EMPTY_OPTIONS,
  answer: type === 'single' ? null : [],
  explanation: '',
});

// ---------- building a card ----------

const field = (label, input) => el('label', { text: label }, [input]);

function textarea(className, value, rows, maxlength) {
  const node = el('textarea', { className, rows, maxlength });
  node.value = value;
  return node;
}

function optionRow(type, group, text, isCorrect) {
  const mark = el('input', {
    type: type === 'single' ? 'radio' : 'checkbox',
    name: `correct-${group}`,
    className: 'correct',
  });
  mark.checked = isCorrect;
  const input = el('input', { className: 'option-text', maxlength: 200, autocomplete: 'off' });
  input.value = text;
  const remove = iconButton('cross', '', () => {
    row.remove();
    refreshCards();
  });
  const row = el('div', { className: 'option-row' }, [mark, input, remove]);
  return row;
}

function answerFields({ type, options, answer }) {
  if (type === 'text') {
    return [field('Accepted answers (one per line)', textarea('accepted', answer.join('\n'), 3))];
  }
  nextGroup += 1;
  const group = nextGroup;
  const correct = [answer].flat();
  const rows = options.map((text, i) => optionRow(type, group, text, correct.includes(i)));
  const list = el('div', { className: 'option-list' }, rows);
  const add = el('button', { type: 'button', className: 'quiet add-option' }, [icon('plus'), 'Add option']);
  add.addEventListener('click', () => {
    list.append(optionRow(type, group, '', false));
    refreshCards();
    list.lastChild.querySelector('.option-text').focus();
  });
  const hint = type === 'single' ? 'Mark the correct option.' : 'Mark every correct option.';
  return [el('p', { className: 'hint', text: `${hint} Options you leave empty are not used.` }), list, add];
}

export function questionCard(question) {
  const options = Object.entries(TYPES).map(([value, text]) => el('option', { value, text }));
  const type = el('select', { className: 'type' }, options);
  type.value = question.type;

  const move = (neighbour, place) => (event) => {
    const button = event.currentTarget;
    card[neighbour]?.[place](card);
    refreshCards();
    button.focus(); // moving a card takes the focus away from its buttons
    card.scrollIntoView({ block: 'nearest' });
  };
  const card = el('fieldset', { className: 'card editor-card' }, [
    el('legend'),
    el('div', { className: 'card-tools' }, [
      el('label', { className: 'type-field', text: 'Question type' }, [type]),
      iconButton('up', 'Move question up', move('previousElementSibling', 'before')),
      iconButton('down', 'Move question down', move('nextElementSibling', 'after')),
      iconButton('copy', 'Duplicate question', () => {
        const copy = questionCard({ ...readCard(card), id: undefined });
        card.after(copy);
        refreshCards();
        copy.querySelector('.text').focus();
      }),
      // The editor removes the card, because it also offers to undo that.
      iconButton('trash', 'Remove question', () => {
        card.dispatchEvent(new Event('remove-card', { bubbles: true }));
      }),
    ]),
    field('Question text', textarea('text', question.text, 2, 500)),
    ...answerFields(question),
    field('Explanation (shown with the result)', textarea('explanation', question.explanation, 1, 500)),
    el('p', { className: 'card-check' }),
  ]);
  card.dataset.type = question.type;
  if (question.id) card.dataset.id = question.id;
  type.addEventListener('change', () => {
    const changed = questionCard(changeType(readCard(card), type.value));
    card.replaceWith(changed);
    refreshCards();
    changed.querySelector('.type').focus();
  });
  return card;
}

function changeType(question, type) {
  // Options and accepted answers are different things, so nothing is carried over.
  if (type === 'text' || question.type === 'text') {
    return { ...question, ...emptyQuestion(type), text: question.text, explanation: question.explanation };
  }
  const chosen = [question.answer].flat().filter((i) => i !== null);
  return { ...question, type, answer: type === 'single' ? (chosen[0] ?? null) : chosen };
}

// ---------- reading and refreshing ----------

export function readCard(card) {
  const value = (className) => card.querySelector(`.${className}`).value;
  const question = {
    id: card.dataset.id,
    type: card.dataset.type,
    text: value('text'),
    explanation: value('explanation'),
  };
  if (question.type === 'text') {
    const lines = value('accepted').split('\n');
    return { ...question, answer: lines.map((line) => line.trim()).filter(Boolean) };
  }
  const marks = [...card.querySelectorAll('.correct')];
  const correct = marks.flatMap((mark, i) => (mark.checked ? [i] : []));
  return {
    ...question,
    options: [...card.querySelectorAll('.option-text')].map((input) => input.value),
    answer: question.type === 'single' ? (correct[0] ?? null) : correct,
  };
}

// Numbers the cards and their options again, and shows what each one still needs.
export function refreshCards() {
  const all = cards();
  for (const [i, card] of all.entries()) {
    card.id = `question-${i + 1}`;
    card.querySelector('legend').textContent = `Question ${i + 1}`;
    const [up, down] = card.querySelectorAll('.card-tools button');
    up.disabled = i === 0;
    down.disabled = i === all.length - 1;

    const rows = [...card.querySelectorAll('.option-row')];
    for (const [j, row] of rows.entries()) {
      const name = `Option ${j + 1}`;
      const remove = row.querySelector('button');
      row.querySelector('.option-text').setAttribute('aria-label', name);
      row.querySelector('.correct').setAttribute('aria-label', `${name} is correct`);
      remove.setAttribute('aria-label', `Remove option ${j + 1}`);
      remove.title = `Remove option ${j + 1}`;
      remove.disabled = rows.length <= MIN_OPTIONS;
    }
    const add = card.querySelector('.add-option');
    if (add) add.hidden = rows.length >= MAX_OPTIONS;
    showCheck(card);
  }
  onChange();
}

export function showCheck(card) {
  const problem = questionProblem(readCard(card));
  const check = card.querySelector('.card-check');
  check.classList.toggle('done', !problem);
  check.replaceChildren(icon(problem ? 'todo' : 'check'), problem ?? 'Ready');
}

export function setUpCards(whenChanged) {
  onChange = whenChanged;
}
