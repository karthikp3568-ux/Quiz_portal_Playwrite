// How a question looks to a student. Used by the exam, the practice page and the preview in the quiz editor.
import { el } from './common.js';

export const TYPES = { single: 'Choose one', multiple: 'Choose many', text: 'Short answer' };

export const HINTS = {
  single: 'Choose one answer.',
  multiple: 'Choose all that apply.',
  text: 'Type a short answer. Capitals do not matter.',
};

// One option. The stylesheet draws its letter (A, B, C...).
export function optionLabel(type, text, index) {
  const input = el('input', { type: type === 'single' ? 'radio' : 'checkbox', name: 'option', value: index });
  return el('label', { className: 'option' }, [input, el('span', { text })]);
}

// The field for a short answer. The browser must not correct or suggest anything.
export const answerField = () =>
  el('input', {
    type: 'text',
    maxlength: 200,
    autocomplete: 'off',
    autocorrect: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    'aria-label': 'Your answer',
  });
