// Turns pasted text into questions. An empty line ends a question. Each line is one of:
//   A) an option        (also "A." or "a)")
//   Answer: B           (or "A, C" for more than one, or the words themselves without options)
//   Why: the explanation
//   anything else is the question text; a number in front ("3.") is left out

export const EXAMPLE = `1. What is the capital of France?
A) Rome
B) Paris
C) Madrid
Answer: B
Why: Paris has been the capital since 987.

2. Which numbers are even?
A) 1
B) 2
C) 4
Answer: B, C

3. What is the chemical formula H2O called?
Answer: water; dihydrogen monoxide`;

function parseQuestion(block) {
  const text = [];
  const options = [];
  let answer = '';
  let explanation = '';
  for (const line of block.split('\n').map((part) => part.trim())) {
    const option = /^[A-F][).]\s*(.+)$/i.exec(line);
    const label = /^(answer|why)\s*:\s*(.*)$/i.exec(line);
    if (label?.[1].toLowerCase() === 'answer') answer = label[2];
    else if (label) explanation = label[2];
    else if (option) options.push(option[1]);
    else text.push(line);
  }
  const question = { text: text.join(' ').replace(/^\d+[).]\s*/, ''), explanation };
  if (options.length === 0) {
    const accepted = answer.split(';').map((part) => part.trim());
    return { ...question, type: 'text', answer: accepted.filter(Boolean) };
  }
  // "A, C" becomes [0, 2]. Letters without an option are ignored.
  const letters = answer.toUpperCase().match(/\b[A-F]\b/g) ?? [];
  const correct = letters.map((letter) => letter.charCodeAt(0) - 65).filter((i) => i < options.length);
  return correct.length > 1
    ? { ...question, type: 'multiple', options, answer: correct }
    : { ...question, type: 'single', options, answer: correct[0] ?? null };
}

export function parseQuestions(text) {
  const blocks = text.replaceAll('\r', '').split(/\n\s*\n/);
  return blocks.filter((block) => block.trim()).map((block) => parseQuestion(block.trim()));
}
