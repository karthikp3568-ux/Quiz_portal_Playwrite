// How a question looks to a student. Used by the exam and by the preview in the quiz editor.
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
