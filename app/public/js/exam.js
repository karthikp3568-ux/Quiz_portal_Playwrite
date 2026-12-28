import { $, api, count, el, formatDate, icon, stayWhenSignedOut } from './common.js';
import { cover } from './cover.js';
import { enterFullScreen, guardExam, leaveFullScreen } from './exam-guard.js';
import { answerField, HINTS, optionLabel } from './question.js';
import { shortTime } from './student.js';

const WARNING_SECONDS = 60;
const EARLY_NOTE_SECONDS = 300;
const TYPING_SAVE_MS = 1000; // typed text is saved at least once a second
const RETRY_MS = 5000; // how often the page tries to reach the server after the time is up
const MORE_TIME_MS = 10_000; // how often a running exam asks if the teacher gave more time
const RECHECK_SECONDS = 30; // how often the start page asks the server for news
const LETTERS = 'abcdef';

const quizId = new URLSearchParams(location.search).get('quiz') ?? '';
const quizUrl = `/api/quizzes/${encodeURIComponent(quizId)}`;
const unsaved = {}; // answers the server has not confirmed yet, by question id
const sending = {}; // answers on their way to the server, so none is sent twice at once
const sent = {}; // every value sent so far: after a refresh the server may have any of them
const failed = new Set(); // questions whose last save failed

let quiz; // the quiz as the dashboard shows it
let me; // who is signed in
let exam;
let saved; // answers the server has confirmed, by question id
let marked; // ids the server has confirmed as marked for review
let current = 0;
let endsAt; // performance.now() at 00:00. Unlike Date.now(), it ignores changes of the computer clock.
let ticker;
let waitTimer; // keeps the start page up to date
let typingTimer;
let submitting = false;
let finished = false; // the result is opening
let queue = Promise.resolve(); // saves run one after another
let waiting = 0; // saves that have not finished
let lastError = '';

const question = () => exam.questions[current];
const questionKey = (attemptId) => `exam-question:${attemptId}`;
const unsavedKey = (attemptId) => `exam-unsaved:${attemptId}`;
const leftKey = (attemptId) => `exam-left:${attemptId}`; // set while the start page of a running exam shows
const resultUrl = (attemptId) => `/result.html?attempt=${encodeURIComponent(attemptId)}`;
const answerOf = (id) => (id in unsaved ? unsaved[id] : saved[id]);
const clock = (seconds) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

function openResult(signedOut = false) {
  finished = true;
  sessionStorage.removeItem(questionKey(exam.attemptId));
  sessionStorage.removeItem(unsavedKey(exam.attemptId));
  // Answers the server did not get before the exam closed, for example without a connection.
  const lost = Object.keys(unsaved).length;
  const url = `${resultUrl(exam.attemptId)}&new=1${lost > 0 ? `&lost=${lost}` : ''}`;
  location.replace(signedOut ? `/?next=${encodeURIComponent(url)}` : url);
}

function showStatus(text, className = '') {
  $('save-status').textContent = text;
  $('save-status').className = `save-status ${className}`;
}

// ---------- saving ----------

// The form in which the server keeps an answer. null means no answer.
const cleaned = (answer) => (typeof answer === 'string' ? answer.trim() || null : (answer ?? null));

// Runs when the page closes, also for a refresh: keeps the answers the server has not confirmed,
// each with what the server may have instead.
function keepUnsaved() {
  if (!exam || finished) return;
  const list = Object.entries(unsaved).map(([id, answer]) => {
    return { id, answer, before: [cleaned(saved[id]), ...(sent[id] ?? [])] };
  });
  sessionStorage.setItem(unsavedKey(exam.attemptId), JSON.stringify(list));
}

// Takes those answers back after a refresh. An answer given on another computer since then is newer,
// so it stays.
function restoreUnsaved() {
  const list = JSON.parse(sessionStorage.getItem(unsavedKey(exam.attemptId)) ?? '[]');
  for (const { id, answer, before } of list) {
    const now = JSON.stringify(cleaned(exam.answers[id]));
    if (before.some((value) => JSON.stringify(value) === now)) unsaved[id] = answer;
  }
}

// The error names every question that is not saved, until it is.
function showSaveState() {
  const numbers = exam.questions.flatMap(({ id }, i) => (failed.has(id) ? [i + 1] : []));
  $('error').textContent =
    numbers.length > 0 ? `Not saved yet: question ${numbers.join(', ')}. ${lastError}` : lastError;
  if (waiting > 0) showStatus('Saving...');
  else if ($('error').textContent) showStatus('Save failed', 'bad');
  else showStatus('All changes saved', 'good');
}

// Sends a change to the server. onDone(ok) runs when the server has answered.
function save(path, body, onDone) {
  waiting += 1;
  showStatus('Saving...');
  queue = queue.then(async () => {
    const { ok, status, data } = await api('PUT', `/api/attempts/${exam.attemptId}/${path}`, body);
    waiting -= 1;
    if (status === 409) return openResult(); // submitted in another tab, or out of time
    onDone(ok);
    if (!ok) lastError = path === 'answers' ? data.error : `Your review mark was not saved. ${data.error}`;
    else if (failed.size === 0) lastError = '';
    showSaveState();
    showPalette();
    updateControls();
  });
  return queue;
}

// Sends every answer the server does not have yet, also ones that failed before.
function sendUnsaved() {
  clearTimeout(typingTimer);
  typingTimer = undefined;
  for (const [questionId, answer] of Object.entries(unsaved)) {
    if (sending[questionId] === answer) continue;
    sending[questionId] = answer;
    const value = cleaned(answer);
    (sent[questionId] ??= []).push(value);
    save('answers', { questionId, answer: value }, (ok) => {
      if (sending[questionId] === answer) delete sending[questionId];
      if (!ok) {
        failed.add(questionId);
        return;
      }
      failed.delete(questionId);
      if (value === null) delete saved[questionId];
      else saved[questionId] = value;
      // Keep it if the student has changed it since.
      if (unsaved[questionId] === answer) delete unsaved[questionId];
    });
  }
  return queue;
}

// ---------- showing ----------

function choice(type, text, index) {
  const { id } = question();
  const label = optionLabel(type, text, index);
  const input = label.querySelector('input');
  input.checked = [answerOf(id)].flat().includes(index);
  input.addEventListener('change', () => {
    const checked = [...$('options').querySelectorAll('input:checked')].map((box) => Number(box.value));
    unsaved[id] = type === 'single' ? index : checked.length > 0 ? checked : null;
    sendUnsaved();
  });
  return label;
}

function textAnswer() {
  const { id } = question();
  const input = answerField();
  input.value = answerOf(id) ?? '';
  input.addEventListener('input', () => {
    unsaved[id] = input.value;
    typingTimer ??= setTimeout(sendUnsaved, TYPING_SAVE_MS);
    updateControls();
  });
  return input;
}

function showAnswer() {
  const { type, options } = question();
  if (type === 'text') {
    $('options').replaceChildren(textAnswer());
    return;
  }
  $('options').replaceChildren(...options.map((text, i) => choice(type, text, i)));
}

// Opens a question and moves the focus to it, so the keyboard works right away.
function goTo(index) {
  showQuestion(index);
  $('question').focus();
}

function showQuestion(index) {
  sendUnsaved();
  current = index;
  sessionStorage.setItem(questionKey(exam.attemptId), index); // a refresh opens the same question
  $('progress').textContent = `Question ${index + 1} of ${exam.questions.length}`;
  $('question-text').textContent = question().text;
  $('question-hint').textContent = HINTS[question().type];
  const keys = question().type === 'text' ? [] : ['Press a letter to choose.'];
  if (index < exam.questions.length - 1) keys.push('Press Enter for the next question.');
  $('keys').textContent = keys.join(' ');
  showAnswer();
  showPalette();
  updateControls();
}

function showPalette() {
  const focused = [...$('palette').children].indexOf(document.activeElement);
  $('palette').replaceChildren(
    ...exam.questions.map(({ id }, i) => {
      const answered = id in saved;
      const review = marked.has(id);
      const status = (answered ? 'answered' : 'not answered') + (review ? ', marked for review' : '');
      const button = el('button', {
        type: 'button',
        text: i + 1,
        className: `${answered ? 'answered' : ''} ${review ? 'marked' : ''}`,
        'aria-label': `Question ${i + 1}: ${status}`,
      });
      if (review) button.append(icon('flag'));
      if (i === current) button.setAttribute('aria-current', 'true');
      button.disabled = submitting;
      button.addEventListener('click', () => goTo(i));
      return button;
    })
  );
  // Rebuilding the buttons must not take the focus away from keyboard users.
  if (focused !== -1) $('palette').children[focused].focus();

  const answered = Object.keys(saved).length;
  $('answered').textContent = `${answered} of ${exam.questions.length} answered`;
  $('answered-bar').style.width = `${(answered / exam.questions.length) * 100}%`;
}

function updateControls() {
  const { id } = question();
  const isLast = current === exam.questions.length - 1;
  $('question').disabled = submitting;
  $('previous').disabled = submitting || current === 0;
  // The yellow button is always the next step: the next question, or handing in.
  $('next').hidden = isLast;
  $('next').disabled = submitting || isLast;
  $('finish').hidden = !isLast;
  $('finish').disabled = submitting;
  $('clear').disabled = submitting || [null, undefined, ''].includes(answerOf(id));
  $('review').disabled = submitting;
  $('review').setAttribute('aria-pressed', String(marked.has(id)));
  $('submit').disabled = submitting;
  $('confirm-cancel').disabled = submitting;
  $('confirm-submit').disabled = submitting;
}

// ---------- timer and submitting ----------

// Two calm reminders. The text changes only twice, so a screen reader says each one once.
function showTimeNote(left) {
  let note = '';
  if (left <= WARNING_SECONDS) {
    note = 'Last minute. Your answers are saved, and the exam is submitted for you at 00:00.';
  } else if (left <= EARLY_NOTE_SECONDS && exam.remainingSeconds > 2 * EARLY_NOTE_SECONDS) {
    note = 'Less than 5 minutes left.';
  }
  if ($('time-note').textContent !== note) $('time-note').textContent = note;
}

function tick() {
  const left = Math.max(0, Math.ceil((endsAt - performance.now()) / 1000));
  $('timer').textContent = clock(left);
  $('timer').classList.toggle('warning', left <= WARNING_SECONDS);
  showTimeNote(left);
  if (left === 0) submit();
}

// The server knows the real time left. A page in the background may have slept.
async function checkTime() {
  if (document.hidden || !exam || submitting) return;
  sendUnsaved();
  if (exam.preview) return; // the teacher may have edited the quiz since, but this preview goes on
  const { ok, data } = await api('GET', quizUrl);
  if (!ok || submitting) return;
  // Another attempt means that this one has ended in another tab.
  if (data.status !== 'in-progress' || data.attemptId !== exam.attemptId) openResult();
  else takeTime(data);
}

// Takes over the time left on the server, and tells the student when the teacher gave more.
function takeTime({ deadline, remainingSeconds }) {
  const added = Math.round((deadline - exam.deadline) / 60_000);
  if (added > 0) showNote(`Your teacher gave you ${count(added, 'more minute')}.`);
  exam.deadline = deadline;
  endsAt = performance.now() + remainingSeconds * 1000;
}

async function askForMoreTime() {
  const { ok, data } = await api('GET', quizUrl);
  if (ok && data.attemptId === exam.attemptId && data.deadline > exam.deadline) takeTime(data);
}

const showNote = (text) => {
  $('exam-note').textContent = text;
};

// Tells the server that the student left the exam page and came back, and tells the student so.
// A refresh does not count.
async function reportReturn() {
  if (submitting) return;
  const { ok, data } = await api('POST', `/api/attempts/${exam.attemptId}/left`);
  if (ok) showNote(`You left the exam page ${count(data.timesLeft, 'time')}. Your teacher can see this.`);
}

function setSubmitting(value) {
  submitting = value;
  showPalette();
  updateControls();
}

const timeIsUp = () => performance.now() >= endsAt;

// Hands the exam in and opens the result. Returns an error text if the server did not do it.
async function handIn() {
  const { ok, status, data } = await api('POST', `/api/attempts/${exam.attemptId}/submit`);
  // After 00:00 there is nothing left to save here, so a signed-out student signs in for the result.
  const signedOut = status === 401 && timeIsUp();
  // 409 means the server already closed this attempt, so its result is ready.
  if (!ok && status !== 409 && !signedOut) return data.error;
  openResult(signedOut);
  return null;
}

// The teacher may have given more time in the last seconds, or while there was no connection.
async function goesOn() {
  if (timeIsUp()) await askForMoreTime();
  if (timeIsUp() || finished) return false;
  backToExam();
  return true;
}

function backToExam(error = '') {
  $('error').textContent = error;
  setSubmitting(false);
  ticker = setInterval(tick, 1000);
  tick();
}

// After 00:00 the server hands in the saved answers by itself. This page only has to reach it again.
async function waitForResult(error) {
  const text = `Time is up. Your saved answers are handed in for you, and the result opens here. ${error}`;
  if ($('error').textContent !== text) $('error').textContent = text;
  await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  if (finished || (await goesOn())) return;
  const nextError = await handIn();
  if (nextError) waitForResult(nextError);
}

async function submit() {
  if (submitting) return;
  const outOfTime = timeIsUp(); // otherwise the student pressed "Yes, submit"
  setSubmitting(true);
  clearInterval(ticker);
  await sendUnsaved(); // the last answer must reach the server before the exam closes
  if (finished || (outOfTime && (await goesOn()))) return;

  const error = Object.keys(unsaved).length > 0 ? 'An answer could not be saved.' : await handIn();
  if (!error) return;
  $('confirm').close();
  if (timeIsUp()) return waitForResult(error);
  backToExam(`Your exam was not submitted. ${error}`);
}

async function askToSubmit() {
  await sendUnsaved();
  // Count what the server has now: another tab may have saved answers too.
  if (!exam.preview) {
    const { ok, status, data } = await api('POST', `${quizUrl}/start`, {});
    if (status === 409) return openResult();
    if (ok) {
      saved = data.answers;
      marked = new Set(data.marked);
      showPalette();
    }
  }
  const total = exam.questions.length;
  const answered = Object.keys(saved).length;
  $('confirm-text').textContent = `You have answered ${answered} of ${total} questions.`;
  $('confirm-details').textContent = `Unanswered: ${total - answered}. Marked for review: ${marked.size}.`;
  $('confirm-open').replaceChildren(...openQuestions().map(jumpButton));
  $('confirm-open-title').hidden = $('confirm-open').children.length === 0;
  if (!$('confirm').open) $('confirm').showModal();
}

// Questions without an answer or marked for review, with the reason.
function openQuestions() {
  return exam.questions.flatMap(({ id }, index) => {
    if (marked.has(id)) return [{ index, reason: 'for review' }];
    return id in saved ? [] : [{ index, reason: 'no answer' }];
  });
}

function jumpButton({ index, reason }) {
  const button = el('button', { type: 'button', text: `Question ${index + 1}, ${reason}` });
  button.addEventListener('click', () => {
    $('confirm').close();
    goTo(index);
  });
  return button;
}

async function clearAnswer() {
  const { id } = question();
  unsaved[id] = null;
  await sendUnsaved();
  if (question().id === id) showAnswer();
}

function toggleReview() {
  const { id } = question();
  const mark = !marked.has(id);
  save('review', { questionId: id, marked: mark }, (ok) => {
    if (ok && mark) marked.add(id);
    else if (ok) marked.delete(id);
  });
}

// Works only while the focus is inside the question, so it never surprises screen reader users.
function useKeyboard(event) {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    if (!$('next').disabled) goTo(current + 1);
  } else if (question().type !== 'text') {
    const index = LETTERS.indexOf(event.key.toLowerCase());
    $('options').querySelectorAll('input')[index]?.click();
  }
}

// ---------- start screen ----------

// How long the exam takes. Less than the full time when the quiz closes before that.
function timeRule() {
  if (quiz.status === 'in-progress') return 'The timer is already running.';
  const full = count(quiz.durationMinutes, 'minute');
  const time = shortTime(quiz) ? `only ${shortTime(quiz)}, not ${full}, because the quiz closes soon` : full;
  return `You get ${time}. The timer starts when you press Start now.`;
}

function showStart() {
  const running = quiz.status === 'in-progress';
  const needed = Math.ceil((quiz.passPercent * quiz.questionCount) / 100);
  const attempt = running ? quiz.attemptsUsed : quiz.attemptsUsed + 1;
  const rules = [
    ['clock', timeRule()],
    ['list', `${count(quiz.questionCount, 'question')}, in any order you like.`],
    ['target', `${needed} correct ${needed === 1 ? 'answer is' : 'answers are'} enough to pass.`],
    ['save', 'Answers are saved as you go. If the computer fails, open the quiz again and carry on.'],
    ['alert', 'When the time is up, your exam is submitted for you.'],
    ['full-screen', 'The exam opens in full screen. Your teacher sees how often you leave it.'],
    ['cross', 'Copying, pasting and printing are off.'],
  ];
  if (quiz.closesAt && !running)
    rules.push(['clock', `The quiz closes on ${formatDate(quiz.closesAt)}. Exams end then.`]);
  if (!quiz.preview) rules.push(['retry', `This is attempt ${attempt} of ${quiz.maxAttempts}.`]);

  $('start-cover').replaceChildren(cover(quiz.title, 12, 2));
  $('start-who').textContent = quiz.preview
    ? 'Preview as a student. Your answers are not counted in any results.'
    : `You are signed in as ${me?.name}.`;
  $('start-title').textContent = running ? 'Your exam is running' : 'Before you start';
  $('start-description').textContent = quiz.description;
  $('start-rules').replaceChildren(
    ...rules.map(([name, text]) => el('li', {}, [icon(name), el('span', { text })]))
  );
  const closed = {
    upcoming: `This quiz opens on ${formatDate(quiz.opensAt)}.`,
    closed: 'This quiz is closed.',
  };
  $('start-notice').textContent = closed[quiz.availability] ?? '';
  $('start-notice').hidden = running || !(quiz.availability in closed);
  $('start-button').textContent = running ? `Resume, ${clock(quiz.remainingSeconds)} left` : 'Start now';
  const wasHidden = $('start').hidden || $('start-button').hidden;
  $('start-button').hidden = !(running || quiz.canStart || quiz.canRetake);
  if (quiz.preview) {
    $('start-back').href = '/teacher.html';
    $('start-back').textContent = 'Back to teacher panel';
  }
  $('start').hidden = false;
  if (wasHidden) $('start-button').focus(); // a later update must not move the focus
}

// Shows the start page, or the result if there is nothing left to start.
function showQuiz() {
  if (quiz.status === 'completed' && !quiz.canRetake) {
    location.replace(resultUrl(quiz.attemptId));
    return;
  }
  showStart();
  watchStart();
}

// Keeps the start page true while the student waits: the time counts down, and the Start button
// appears at the opening time. It also asks the server now and then, in case the teacher changed it.
function watchStart() {
  const running = quiz.status === 'in-progress';
  const seconds = running ? quiz.remainingSeconds : quiz.opensInSeconds;
  clearInterval(waitTimer);
  $('start-wait').hidden = true;
  if (seconds === null) return;
  const shownAt = performance.now();
  const secondsPassed = () => (performance.now() - shownAt) / 1000;
  const showTime = () => {
    const left = Math.max(0, Math.ceil(seconds - secondsPassed()));
    if (running) $('start-button').textContent = `Resume, ${clock(left)} left`;
    else $('start-wait').textContent = `Opens in ${clock(left)}. You can wait on this page.`;
    $('start-wait').hidden = running || left >= 3600;
    return left;
  };
  let asking = false;
  waitTimer = setInterval(async () => {
    const left = showTime();
    if (asking || (left > 0 && secondsPassed() < RECHECK_SECONDS)) return;
    asking = true;
    const { ok, status, data } = await api('GET', quizUrl);
    asking = false; // without a connection it goes on trying
    if ($('start').hidden) return; // the student has pressed Start
    // The running exam has ended: its result comes before another try.
    if (running && (status === 404 || (ok && data.status !== 'in-progress')))
      return location.replace(resultUrl(quiz.attemptId));
    if (status === 404) {
      clearInterval(waitTimer);
      $('start-wait').hidden = true;
      $('start-notice').hidden = true;
      $('start-error').textContent = 'This quiz is not available any more. Ask your teacher.';
    }
    if (!ok) return;
    quiz = data;
    showQuiz();
  }, 1000);
  showTime();
}

// The exam is shown at once with every button off, and filled in when the server has answered.
// "resumed" is true when the student left a running exam and comes back through the start screen.
async function start(resumed) {
  clearInterval(waitTimer);
  $('start-error').textContent = '';
  $('start').hidden = true;
  $('exam').hidden = false;
  const { ok, status, data } = await api('POST', `${quizUrl}/start`, { retake: quiz.status === 'completed' });
  if (status === 409) return location.replace(resultUrl(data.attemptId));
  if (!ok) {
    leaveFullScreen();
    $('exam').hidden = true;
    $('start').hidden = false;
    $('start-error').textContent = data.error;
    watchStart();
    return;
  }
  stayWhenSignedOut(); // from here on, leaving the page could lose an answer
  sessionStorage.removeItem(leftKey(data.attemptId));
  exam = data;
  saved = exam.answers;
  marked = new Set(exam.marked);
  restoreUnsaved();
  endsAt = performance.now() + exam.remainingSeconds * 1000;
  $('time').hidden = false;
  const shown = Number(sessionStorage.getItem(questionKey(exam.attemptId)));
  goTo(shown > 0 && shown < exam.questions.length ? shown : 0);
  showSaveState();
  ticker = setInterval(tick, 1000);
  tick();
  setInterval(() => submitting || exam.preview || askForMoreTime(), MORE_TIME_MS);
  guardExam({
    onReturn: reportReturn,
    onBlocked: () => showNote('Copying and pasting are off during the exam.'),
  });
  if (resumed) reportReturn();
}

async function load() {
  const [card, user] = await Promise.all([api('GET', quizUrl), api('GET', '/api/me')]);
  if (!card.ok) {
    $('start-title').textContent = 'This quiz is not open';
    $('start-error').textContent =
      card.status === 404 ? 'It may not be published yet. Ask your teacher.' : card.data.error;
    $('start').hidden = false;
    return;
  }
  quiz = card.data;
  me = user.data;
  document.title = `${quiz.title} - Quiz Portal`;
  $('quiz-title').textContent = quiz.title;
  $('cover').append(cover(quiz.title, 2, 2));
  $('preview-badge').hidden = !quiz.preview;
  // A refresh in the middle of the exam goes straight back to it. A refresh of this start page does not:
  // the student had left the exam, and that is counted when the exam goes on.
  const running = quiz.status === 'in-progress';
  const refreshed = performance.getEntriesByType('navigation')[0]?.type === 'reload';
  if (running && refreshed && !sessionStorage.getItem(leftKey(quiz.attemptId))) return start(false);
  if (running) sessionStorage.setItem(leftKey(quiz.attemptId), '1');
  showQuiz();
}

$('start-button').addEventListener('click', () => {
  enterFullScreen();
  start(quiz.status === 'in-progress');
});
$('question').addEventListener('keydown', useKeyboard);
$('previous').addEventListener('click', () => goTo(current - 1));
$('next').addEventListener('click', () => goTo(current + 1));
$('clear').addEventListener('click', clearAnswer);
$('review').addEventListener('click', toggleReview);
$('submit').addEventListener('click', askToSubmit);
$('finish').addEventListener('click', askToSubmit);
$('confirm-cancel').addEventListener('click', () => $('confirm').close());
$('confirm-submit').addEventListener('click', submit);
document.addEventListener('visibilitychange', checkTime);
addEventListener('online', sendUnsaved);
addEventListener('pagehide', keepUnsaved);
load();
