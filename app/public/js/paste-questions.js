// Turns pasted text into questions. An empty line ends a question. Each line is one of:
//   A) an option        (also "A." or "a)")
//   Answer: B           (or "A, C" for more than one, or the words of the answer)
//   Why: the explanation
//   anything else is the question text; a number in front ("3.") is left out
// After the answer comes only its explanation. In the question it would give the answer away.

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

// Finds the option that "B", "B)", "B) Paris" or "Paris" means. Returns -1 if that is not clear.
function findOption(part, options) {
  const withWords = (words) => options.findIndex((option) => option.toLowerCase() === words.toLowerCase());
  const [, letter, words] = /^\(?([A-F])(?:[).]+\s*(.*)|$)/i.exec(part) ?? [];
  const index = letter ? 'ABCDEF'.indexOf(letter.toUpperCase()) : -1;
  if (index !== -1 && index < options.length && (!words || withWords(words) === index)) return index;
  return withWords(part);
}

// "A, C" becomes [0, 2]. If any part is unclear nothing is marked, and the editor asks for the answer:
// a wrong answer key is worse than a missing one.
function correctOptions(answer, options) {
  const whole = findOption(answer, options); // an option such as "Rome, Italy" has a comma of its own
  if (whole !== -1) return [whole];
  const parts = answer.split(/[,;&]|\band\b/i).map((part) => part.trim());
  const found = parts.filter(Boolean).map((part) => findOption(part, options));
  return found.includes(-1) ? [] : [...new Set(found)];
}

function parseQuestion(block) {
  const text = [];
  const options = [];
  let answer = '';
  let explanation; // text from here on is the explanation
  const lines = block.split('\n').map((line) => line.trim());
  for (const line of lines.filter(Boolean)) {
    const option = /^[A-F][).]\s*(.+)$/i.exec(line);
    const answerLine = /^(?:(?:correct )?answer|ans)\s*:\s*(.*)$/i.exec(line);
    const why = /^(?:why|explanation)\s*:\s*(.*)$/i.exec(line);
    if (answerLine) {
      answer = answerLine[1];
      explanation ??= '';
    } else if (why || explanation !== undefined)
      explanation = `${explanation ?? ''} ${why?.[1] ?? line}`.trim();
    // Options come after the question, so a question may start with "E. coli".
    else if (option && text.length > 0) options.push(option[1]);
    else text.push(line);
  }
  const question = { text: text.join(' ').replace(/^\d+[).](?!\d)\s*/, ''), explanation: explanation ?? '' };
  if (options.length === 0) {
    const accepted = answer.split(';').map((part) => part.trim());
    return { ...question, type: 'text', answer: accepted.filter(Boolean) };
  }
  const correct = correctOptions(answer, options);
  return correct.length > 1
    ? { ...question, type: 'multiple', options, answer: correct }
    : { ...question, type: 'single', options, answer: correct[0] ?? null };
}

// An empty line in front of an option, "Answer:" or "Why:" is still inside the question.
export function parseQuestions(text) {
  const blocks = text
    .replaceAll('\r', '')
    .split(/\n\s*\n(?!\s*(?:[A-F]\)|(?:correct )?answer\s*:|ans\s*:|why\s*:|explanation\s*:))/i);
  return blocks.filter((block) => block.trim()).map((block) => parseQuestion(block.trim()));
}
