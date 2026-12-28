import {
  $,
  api,
  count,
  el,
  formatDate,
  icon,
  setUpHeader,
  showNotice,
  takeFromAddress,
  withIcon,
} from './common.js';
import { cover } from './cover.js';
import { examUrl, nextQuiz } from './student.js';

const CONFETTI_PIECES = 60;

const address = new URLSearchParams(location.search);
const attemptId = address.get('attempt') ?? '';

// ---------- score ----------

function headline({ passed, percent, autoSubmitted }) {
  if (percent === 100) return 'Full marks. Every answer is right.';
  if (passed) return 'You passed. Well done!';
  return autoSubmitted ? 'The time ran out this time.' : 'Not passed this time.';
}

function message({ passed, score, total, passPercent }) {
  const needed = Math.ceil((passPercent * total) / 100);
  if (passed) return `You needed ${needed} of ${total} and got ${score}.`;
  const missing = needed - score;
  return `You were ${missing} correct ${missing === 1 ? 'answer' : 'answers'} short of the pass mark.`;
}

function showScore(result) {
  const { passed, percent, passPercent } = result;
  $('band').append(cover(result.quizTitle, 36, 4));
  $('quiz-title').textContent = `${result.quizTitle}: result`;
  $('headline').textContent = headline(result);
  $('message').textContent = message(result);
  $('score').textContent = `${result.score} / ${result.total}`;
  $('percent').textContent = `${percent}%`;
  $('pass-mark').textContent = `${passPercent}%`;
  $('outcome').replaceChildren(
    withIcon(passed ? 'check' : 'cross', passed ? 'Pass' : 'Fail', `outcome ${passed ? 'good' : 'bad'}`)
  );
  $('submitted').textContent = formatDate(result.submittedAt);
  $('student').textContent = result.studentName;
  $('dial').classList.add(passed ? 'passed' : 'failed');
  $('dial-fill').style.strokeDasharray = `${percent} 100`;
  $('dial-mark').setAttribute('transform', `rotate(${passPercent * 3.6} 60 60)`);
  $('dial').hidden = false;
  $('summary').hidden = false;
}

// A passed quiz pins its poster to the student's board on the dashboard.
function showPinned({ quizTitle, passed }) {
  $('pinned-cover').append(cover(quizTitle, 4, 4));
  $('pinned-text').textContent = passed ? 'Pinned to your board' : 'Pass to pin it to your board';
  $('pinned').classList.toggle('passed', passed);
  $('pinned').hidden = false;
}

function throwConfetti() {
  for (let i = 0; i < CONFETTI_PIECES; i += 1) {
    const piece = el('i');
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.animationDelay = `${Math.random() * 0.6}s`;
    $('confetti').append(piece);
  }
}

// ---------- review ----------

function reviewItem(item, index) {
  const lines = [
    el('h3', { className: 'multiline', text: item.text }),
    el('p', { className: 'your-answer' }, [
      icon(item.correct ? 'check' : 'cross'),
      `Your answer: ${item.yourAnswer ?? 'Not answered'} (${item.correct ? 'correct' : 'wrong'})`,
    ]),
  ];
  if (item.correctAnswer && !item.correct) {
    lines.push(el('p', { className: 'correct-answer', text: `Correct answer: ${item.correctAnswer}` }));
  }
  if (item.explanation) lines.push(el('p', { className: 'why', text: `Why: ${item.explanation}` }));
  return el(
    'li',
    { className: `card ${item.correct ? 'right' : 'wrong'}`, id: `question-${index + 1}` },
    lines
  );
}

function mapLink(item, index) {
  const state = item.correct ? 'correct' : 'wrong';
  return el(
    'a',
    {
      href: `#question-${index + 1}`,
      className: item.correct ? 'right' : 'wrong',
      'aria-label': `Question ${index + 1}: ${state}`,
    },
    [`${index + 1}`, icon(item.correct ? 'check' : 'cross')]
  );
}

function showReview(result) {
  if (!result.answersShown) {
    $('answers-hidden').textContent = result.answersFrom
      ? `Correct answers appear on ${formatDate(result.answersFrom)}, when everyone has finished.`
      : `Correct answers appear after your last attempt. Attempts left: ${result.attemptsLeft}.`;
    $('answers-hidden').hidden = false;
  }
  $('review-map').replaceChildren(...result.review.map(mapLink));
  $('review').replaceChildren(...result.review.map(reviewItem));
  $('review-section').hidden = false;

  const missed = result.total - result.score;
  $('only-missed').textContent = `Only the ${missed} I missed`;
  $('only-missed').hidden = missed === 0 || missed === result.total;
}

// The student can practise what went wrong, once the correct answers are shown.
function showPractice({ answersShown, total, score }) {
  $('practice').href = `/practice.html?attempt=${encodeURIComponent(attemptId)}`;
  $('practice').textContent = `Practise ${count(total - score, 'missed question')}`;
  $('practice').hidden = !answersShown || total === score;
}

// What the student should know about how the exam ended.
function endNotice({ autoSubmitted, preview }) {
  const notes = [];
  if (autoSubmitted) notes.push('Time is up. The exam was submitted automatically.');
  else if (preview) notes.push('This was a preview. It is not counted in any results.');
  if (lost > 0) {
    const verbs = lost === 1 ? 'is' : 'are';
    notes.push(`${count(lost, 'answer')} did not reach the server in time and ${verbs} not counted.`);
  }
  return notes.join(' ');
}

function toggleMissed() {
  const only = $('only-missed').getAttribute('aria-pressed') !== 'true';
  $('only-missed').setAttribute('aria-pressed', String(only));
  $('review').classList.toggle('only-missed', only);
}

// ---------- what to do next ----------

// The student's next step: another try at this quiz, or the next quiz on the list.
async function showStep(result) {
  const { ok, data: quizzes } = await api('GET', '/api/quizzes');
  if (!ok) return;
  const thisQuiz = quizzes.find((quiz) => quiz.attemptId === attemptId);
  const tryAgain = thisQuiz?.canRetake && !thisQuiz.passed;
  const quiz = tryAgain ? thisQuiz : nextQuiz(quizzes);
  if (!quiz) return;

  const wrong = result.total - result.score;
  const running = quiz.status === 'in-progress';
  $('step-cover').append(cover(quiz.title, 4, 4));
  if (tryAgain) {
    $('step-title').textContent = 'Try this quiz again';
    $('step-text').textContent =
      `Look at the ${wrong === 1 ? 'question' : `${wrong} questions`} you missed first. Your best score counts.`;
  } else {
    $('step-title').textContent = `${running ? 'Still running' : 'Next'}: ${quiz.title}`;
    $('step-text').textContent = running ? 'The timer keeps going while you are away.' : quiz.description;
  }
  $('step-link').textContent = running ? 'Resume exam' : 'Get ready';
  $('step-link').href = examUrl(quiz);
  $('step').hidden = false;
  $('practice').classList.remove('primary'); // the yellow button is now the one above
}

// A teacher sees whose answers these are, and goes back to the results of the quiz.
function showForTeacher({ quizId, studentName, preview }) {
  $('back').lastChild.textContent = preview ? ' Back to teacher panel' : ' Back to quiz results';
  $('back').href = preview ? '/teacher.html' : `/quiz-results.html?quiz=${encodeURIComponent(quizId)}`;
  $('headline').textContent = preview ? 'Your preview' : studentName;
}

// ---------- start ----------

$('print').addEventListener('click', () => window.print());
$('only-missed').addEventListener('click', toggleMissed);

const isNew = takeFromAddress('new') !== null;
const lost = Number(takeFromAddress('lost')) || 0;
const [me, { ok, data }] = await Promise.all([
  setUpHeader(),
  api('GET', `/api/attempts/${encodeURIComponent(attemptId)}/result`),
]);
if (ok) {
  document.title = `${data.quizTitle} result - Quiz Portal`;
  showScore(data);
  showReview(data);
  if (endNotice(data)) showNotice(endNotice(data));
  if (me.ok && me.data.role === 'teacher') {
    showForTeacher(data);
  } else {
    showPinned(data);
    showPractice(data);
    if (isNew && data.passed) throwConfetti();
    showStep(data);
  }
} else {
  $('error').textContent = data.error;
}
