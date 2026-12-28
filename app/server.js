// Online quiz portal: the application under test.
const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const auth = require('./auth');
const db = require('./db');
const teacher = require('./teacher');
const testRunner = require('./test-runner');
const quizRules = require('./quiz');
const { seed, demoUser, isDemo, DEMO_ENABLED, NO_PASSWORD } = require('./seed');

const { publishError, availability, examMinutes, buildPaper, publicQuestion, isOpen } = quizRules;
const { cleanAnswer, grade, review, missedQuestions, checkPractice } = quizRules;

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const app = express();
// API replies are never cached, so the browser's Back button cannot show an old state.
const noStore = (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};
app.use('/api', noStore, auth.blockCrossSite, express.json({ limit: '300kb' }));

const asText = (value) => (typeof value === 'string' ? value : '');
const asEmail = (value) => asText(value).trim().toLowerCase();
// At least one character that can be seen, not only spaces, invisible or combining characters.
const isVisible = (text) => /[^\s\p{C}\p{Z}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/u.test(text);
const publicUser = ({ name, email, role }) => ({ name, email, role });

// ---------- accounts ----------

app.get('/api/config', (req, res) => res.json({ demo: DEMO_ENABLED }));

app.post('/api/register', auth.limitRequests, async (req, res) => {
  const name = asText(req.body?.name).trim();
  const email = asEmail(req.body?.email);
  const password = asText(req.body?.password);

  let error;
  if (!isVisible(name)) error = 'Enter your full name.';
  else if (name.length > 100) error = 'Name must be at most 100 characters.';
  else if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    error = 'Enter a valid email address.';
  else error = auth.passwordError(password, req.body.confirmPassword);
  if (error) return res.status(400).json({ error });

  const taken = { error: 'An account with this email already exists.' };
  if (db.users.byEmail(email)) return res.status(409).json(taken);
  try {
    // Everyone who registers is a student. Nobody can make themselves a teacher.
    res.status(201).json(publicUser(await auth.createUser({ name, email, password })));
  } catch (err) {
    // Two requests for the same email can arrive together. The database lets one through.
    if (/UNIQUE/.test(err.message)) return res.status(409).json(taken);
    throw err;
  }
});

app.post('/api/login', async (req, res) => {
  const email = asEmail(req.body?.email);
  const password = asText(req.body?.password);
  if (!email || !password) return res.status(400).json({ error: 'Enter your email and password.' });

  const { user, locked } = await auth.checkPassword(req, email, password);
  if (locked) return res.status(429).json(auth.TOO_MANY);
  // The same message for both cases, so nobody can find out which emails are registered.
  if (!user) return res.status(401).json({ error: 'Incorrect email or password.' });
  auth.startSession(res, user);
  res.json(publicUser(user));
});

app.post('/api/demo-login', auth.limitRequests, (req, res) => {
  const user = demoUser(req.body?.role);
  if (!user) return res.status(404).json({ error: 'Demo account not found.' });
  auth.startSession(res, user);
  res.json(publicUser(user));
});

app.post('/api/logout', (req, res) => {
  auth.endSession(req, res);
  res.status(204).end();
});

// Every API route below this line needs a signed-in user.
app.use('/api', (req, res, next) => {
  req.user = auth.currentUser(req, res);
  if (!req.user) return res.status(401).json({ error: 'Please sign in.' });
  db.attempts.closeExpired();
  next();
});

const only = (role) => (req, res, next) => {
  if (req.user.role !== role) return res.status(403).json({ error: `Only a ${role} can do this.` });
  next();
};

app.get('/api/me', (req, res) => res.json({ ...publicUser(req.user), demo: isDemo(req.user) }));

// Signs the user out everywhere else, in case someone else knew the old password.
app.put('/api/me/password', async (req, res) => {
  if (isDemo(req.user)) return res.status(403).json(NO_PASSWORD);
  const newPassword = asText(req.body?.newPassword);
  const error = auth.passwordError(newPassword, req.body?.confirmPassword);
  if (error) return res.status(400).json({ error });

  const { user, locked } = await auth.checkPassword(req, req.user.email, asText(req.body.currentPassword));
  if (locked) return res.status(429).json(auth.TOO_MANY);
  if (!user) return res.status(400).json({ error: 'Your current password is not correct.' });
  await auth.setPassword(req.user, newPassword, req);
  res.status(204).end();
});

// ---------- quizzes and exams: students, and teachers taking a preview ----------

// The time a student sees. It ends about a second before the deadline, so an answer given at the last
// moment still arrives in time.
const secondsLeft = (attempt) => Math.max(0, Math.floor((attempt.deadline - Date.now() - 500) / 1000));
const extraFor = (userId, quiz) => db.extraAttempts.count(userId, quiz.id);

// One user's attempts at one quiz, oldest first. A teacher's attempts are previews: only an open
// preview of the quiz as it is now counts, so a teacher starts like a student who has not taken it.
function attemptsAt(quizId, user, all = db.attempts.ofUser(user.id)) {
  const attempts = all.filter((a) => a.quizId === quizId);
  if (user.role === 'student') return attempts;
  const { version } = db.quizzes.byId(quizId) ?? {};
  return attempts.filter((a) => isOpen(a) && a.paper.version === version);
}

// An unpublished quiz stays visible while the student's exam is still running.
const canSee = (quiz, user, attempts) => user.role === 'teacher' || quiz.published || attempts.some(isOpen);

// A quiz as one user sees it on the dashboard and on the start page.
function quizCard(quiz, user, attempts) {
  const preview = user.role === 'teacher';
  const { open, best, attemptsUsed, maxAttempts } = quizRules.progress(
    quiz,
    attempts,
    extraFor(user.id, quiz)
  );
  const status = open ? 'in-progress' : best ? 'completed' : 'not-started';
  // A teacher may take a preview at any time.
  const now = preview ? 'open' : availability(quiz);
  return {
    id: quiz.id,
    title: quiz.title,
    description: quiz.description,
    durationMinutes: quiz.durationMinutes,
    // Less than durationMinutes when the quiz closes before the full time is over.
    minutesIfStarted: preview ? quiz.durationMinutes : examMinutes(quiz),
    passPercent: quiz.passPercent,
    questionCount: quiz.questions.length,
    maxAttempts,
    attemptsUsed,
    bestPercent: best?.percent ?? null,
    passed: best?.passed ?? false,
    status,
    canStart: status === 'not-started' && now === 'open',
    canRetake: status === 'completed' && now === 'open' && attemptsUsed < maxAttempts,
    attemptId: (open ?? attempts.at(-1))?.id ?? null,
    opensAt: quiz.opensAt,
    closesAt: quiz.closesAt,
    availability: now,
    // Seconds and not a time, because the clock of the student's computer may be wrong.
    opensInSeconds: now === 'upcoming' ? Math.ceil((quiz.opensAt - Date.now()) / 1000) : null,
    remainingSeconds: open ? secondsLeft(open) : null,
    deadline: open?.deadline ?? null, // it changes when the teacher gives more time
    preview,
  };
}

app.get('/api/quizzes', only('student'), (req, res) => {
  const mine = db.attempts.ofUser(req.user.id);
  const cards = db.quizzes.all().flatMap((quiz) => {
    const attempts = attemptsAt(quiz.id, req.user, mine);
    return canSee(quiz, req.user, attempts) ? quizCard(quiz, req.user, attempts) : [];
  });
  res.json(cards);
});

app.get('/api/quizzes/:quizId', (req, res) => {
  const quiz = db.quizzes.byId(req.params.quizId);
  const attempts = quiz ? attemptsAt(quiz.id, req.user) : [];
  if (!quiz || !canSee(quiz, req.user, attempts)) {
    return res.status(404).json({ error: 'This quiz is not available.' });
  }
  res.json(quizCard(quiz, req.user, attempts));
});

// Why this user cannot start the quiz now, as [status, reply], or null.
function startRefusal(quiz, user, attempts, retake) {
  if (!quiz || (!quiz.published && user.role === 'student')) return [404, { error: 'Quiz not found.' }];
  if (user.role === 'teacher') {
    const error = publishError(quiz);
    return error && [400, error];
  }
  const { attemptsUsed, maxAttempts } = quizRules.progress(quiz, attempts, extraFor(user.id, quiz));
  const latest = attempts.at(-1);
  // A retake must be asked for, so reopening an old exam link never uses up an attempt.
  if (latest && (attemptsUsed >= maxAttempts || retake !== true)) {
    return [409, { error: 'You have already taken this quiz.', attemptId: latest.id }];
  }
  const now = availability(quiz);
  if (now === 'upcoming') return [403, { error: 'This quiz is not open yet.' }];
  if (now === 'closed') return [403, { error: 'This quiz is closed.' }];
  return null;
}

// Starts the quiz, or resumes the open attempt.
app.post('/api/quizzes/:quizId/start', (req, res) => {
  const { user } = req;
  const quiz = db.quizzes.byId(req.params.quizId);
  const attempts = attemptsAt(req.params.quizId, user);
  let attempt = attempts.find(isOpen);
  if (!attempt) {
    const refusal = startRefusal(quiz, user, attempts, req.body?.retake);
    if (refusal) return res.status(refusal[0]).json(refusal[1]);
    // A teacher keeps one preview of a quiz, so old ones never pile up.
    if (user.role === 'teacher') db.attempts.removeOfUser(user.id, quiz.id);
    const id = crypto.randomUUID();
    const startedAt = Date.now();
    // An exam ends at the closing time at the latest. A preview can run at any time.
    const closesAt = (user.role === 'student' && quiz.closesAt) || Infinity;
    db.attempts.create({
      id,
      userId: user.id,
      quizId: quiz.id,
      startedAt,
      deadline: Math.min(startedAt + quiz.durationMinutes * 60_000, closesAt),
      paper: buildPaper(quiz),
    });
    attempt = db.attempts.byId(id);
    if (user.role === 'student') auth.endOtherSessions(req, user);
  }
  res.json({
    attemptId: attempt.id,
    quizId: attempt.quizId,
    title: attempt.paper.title,
    preview: attempt.preview,
    remainingSeconds: secondsLeft(attempt),
    deadline: attempt.deadline,
    answers: attempt.answers,
    marked: attempt.marked,
    questions: attempt.paper.questions.map(publicQuestion),
  });
});

app.get('/api/attempts', only('student'), (req, res) => {
  const done = db.attempts.ofUser(req.user.id).filter((a) => !isOpen(a));
  res.json(
    done
      .map((a) => ({
        attemptId: a.id,
        quizId: a.quizId,
        quizTitle: a.paper.title,
        submittedAt: a.submittedAt,
        autoSubmitted: a.autoSubmitted,
        ...grade(a),
      }))
      .sort((a, b) => b.submittedAt - a.submittedAt)
  );
});

// Students reach only their own attempts. Teachers can open any student's result, but not
// another teacher's preview.
app.param('attemptId', (req, res, next, attemptId) => {
  const attempt = db.attempts.byId(attemptId);
  const mine = attempt?.userId === req.user.id;
  if (!attempt || !(mine || (req.user.role === 'teacher' && !attempt.preview))) {
    return res.status(404).json({ error: 'Attempt not found.' });
  }
  req.attempt = attempt;
  next();
});

// Only the person taking the exam can change it, and only until it is submitted.
function canChange(req, res, next) {
  if (req.attempt.userId !== req.user.id) {
    return res.status(403).json({ error: 'Only the person taking this exam can change it.' });
  }
  if (!isOpen(req.attempt)) return res.status(409).json({ error: 'This exam has already been submitted.' });
  next();
}

const findQuestion = (req) => req.attempt.paper.questions.find((q) => q.id === req.body?.questionId);

app.put('/api/attempts/:attemptId/answers', canChange, (req, res) => {
  const question = findQuestion(req);
  const answer = question && cleanAnswer(question, req.body.answer);
  if (answer === undefined) return res.status(400).json({ error: 'Invalid question or answer.' });
  const { answers } = req.attempt;
  if (answer === null) delete answers[question.id];
  else answers[question.id] = answer;
  db.attempts.saveAnswers(req.attempt.id, answers);
  res.status(204).end();
});

app.put('/api/attempts/:attemptId/review', canChange, (req, res) => {
  const question = findQuestion(req);
  if (!question || typeof req.body.marked !== 'boolean') {
    return res.status(400).json({ error: 'Invalid question or review mark.' });
  }
  const others = req.attempt.marked.filter((id) => id !== question.id);
  db.attempts.saveMarked(req.attempt.id, req.body.marked ? [...others, question.id] : others);
  res.status(204).end();
});

// The exam page reports each time the student comes back to it. This is a hint for the teacher and
// no proof: a phone call also counts, and a second device is never seen.
app.post('/api/attempts/:attemptId/left', canChange, (req, res) => {
  res.json({ timesLeft: db.attempts.addTimeLeft(req.attempt.id) });
});

// Whether time ran out is decided here and in closeExpired, never by the student's browser.
app.post('/api/attempts/:attemptId/submit', canChange, (req, res) => {
  db.attempts.submit(req.attempt.id, secondsLeft(req.attempt) === 0);
  res.status(204).end();
});

// How many more exams the student can still write: a running one, and the unused tries.
// "quiz" is missing if it was deleted when that was still allowed.
function attemptsLeft(attempt, quiz) {
  const attempts = db.attempts.ofUser(attempt.userId).filter((a) => a.quizId === attempt.quizId);
  const running = attempts.filter(isOpen).length;
  if (!quiz || availability(quiz) === 'closed') return running;
  const { attemptsUsed, maxAttempts } = quizRules.progress(quiz, attempts, extraFor(attempt.userId, quiz));
  return running + maxAttempts - attemptsUsed;
}

// When everyone has finished: at the closing time, or later if the teacher moved that forward or gave
// more time during an exam.
const lastEnd = (quiz) =>
  Math.max(
    quiz.closesAt,
    ...db.attempts
      .ofQuiz(quiz.id)
      .filter(isOpen)
      .map((a) => a.deadline)
  );

// Correct answers stay hidden while the student can still take the quiz again, and until everyone
// has finished, so nobody passes them on to students who are still writing.
function answerAccess(attempt, user) {
  const quiz = db.quizzes.byId(attempt.quizId);
  const left = attempt.preview ? 0 : attemptsLeft(attempt, quiz);
  const othersWrite = quiz?.closesAt != null && lastEnd(quiz) > Date.now();
  const answersShown = user.role === 'teacher' || (left === 0 && !othersWrite);
  return { left, answersShown, answersFrom: !answersShown && left === 0 ? lastEnd(quiz) : null };
}

function isSubmitted(req, res, next) {
  if (isOpen(req.attempt)) return res.status(409).json({ error: 'This exam has not been submitted yet.' });
  next();
}

app.get('/api/attempts/:attemptId/result', isSubmitted, (req, res) => {
  const { attempt, user } = req;
  const { left, answersShown, answersFrom } = answerAccess(attempt, user);
  res.json({
    quizId: attempt.quizId,
    quizTitle: attempt.paper.title,
    studentName: attempt.studentName,
    preview: attempt.preview,
    passPercent: attempt.paper.passPercent,
    submittedAt: attempt.submittedAt,
    autoSubmitted: attempt.autoSubmitted,
    ...grade(attempt),
    attemptsLeft: left,
    answersShown,
    answersFrom,
    review: review(attempt, answersShown),
  });
});

// Practising the missed questions tells the correct answers, so it opens together with them.
function canPractise(req, res, next) {
  if (!answerAccess(req.attempt, req.user).answersShown) {
    return res.status(403).json({ error: 'You can practise once the correct answers are shown.' });
  }
  next();
}

app.get('/api/attempts/:attemptId/practice', isSubmitted, canPractise, (req, res) => {
  res.json({
    quizTitle: req.attempt.paper.title,
    questions: missedQuestions(req.attempt).map(publicQuestion),
  });
});

app.post('/api/attempts/:attemptId/practice', isSubmitted, canPractise, (req, res) => {
  const question = findQuestion(req);
  const answer = question && cleanAnswer(question, req.body.answer);
  if (answer === undefined) return res.status(400).json({ error: 'Invalid question or answer.' });
  if (answer === null) return res.status(400).json({ error: 'Give an answer first.' });
  res.json(checkPractice(question, answer));
});

app.use('/api/teacher', only('teacher'), teacher);

// The "Run tests" page starts Playwright. Never on a live server (NODE_ENV=production).
if (testRunner.available) app.use('/api/test-runs', only('teacher'), testRunner.router);

// ---------- pages ----------

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

const homeOf = (user) => (user.role === 'teacher' ? '/teacher.html' : '/dashboard.html');

// True for a path of this site. The URL parser sees through tricks such as //host and /\host
// the same way a browser does.
const isLocalPath = (next) =>
  typeof next === 'string' &&
  next.startsWith('/') &&
  URL.parse(next, 'http://portal.invalid')?.host === 'portal.invalid';

// Signed-in visitors skip the login and registration pages: they go to the page they asked
// for before signing in, or to their home page.
app.get(['/', '/index.html', '/register.html'], (req, res, next) => {
  const user = auth.currentUser(req, res);
  res.set('Cache-Control', 'no-store');
  if (user) return res.redirect(isLocalPath(req.query.next) ? req.query.next : homeOf(user));
  next();
});

const PAGE_ROLES = {
  '/dashboard.html': ['student'],
  '/exam.html': ['student', 'teacher'],
  '/result.html': ['student', 'teacher'],
  '/practice.html': ['student'],
  '/account.html': ['student', 'teacher'],
  '/teacher.html': ['teacher'],
  '/quiz-editor.html': ['teacher'],
  '/quiz-results.html': ['teacher'],
  '/students.html': ['teacher'],
  '/test-runner.html': ['teacher'],
};
const HOME_PAGES = ['/dashboard.html', '/teacher.html'];

app.get(Object.keys(PAGE_ROLES), (req, res, next) => {
  const user = auth.currentUser(req, res);
  if (!user) {
    // The login page sends the visitor back here after signing in.
    const next = `/?next=${encodeURIComponent(req.originalUrl)}`;
    return res.redirect(HOME_PAGES.includes(req.path) ? '/' : next);
  }
  if (!PAGE_ROLES[req.path]?.includes(user.role)) return res.redirect(homeOf(user));
  res.set('Cache-Control', 'no-store');
  next();
});

// The Playwright report of the last run from the "Run tests" page.
if (testRunner.available) {
  app.use(
    '/playwright-report',
    (req, res, next) => {
      if (auth.currentUser(req, res)?.role !== 'teacher') return res.redirect('/');
      next();
    },
    testRunner.report
  );
}

app.use(express.static(PUBLIC_DIR, { cacheControl: false }));

// Any other address.
app.use((req, res) => res.status(404).sendFile('404.html', { root: PUBLIC_DIR, cacheControl: false }));

// Errors are always JSON for the API, and never show internal details.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status ?? 500;
  if (status >= 500) console.error(err);
  const messages = { 400: 'Invalid JSON.', 413: 'The request is too large.' };
  res.status(status).json({ error: messages[status] ?? 'Something went wrong. Please try again.' });
});

seed().then(() => {
  app.listen(PORT, () => console.log(`Quiz portal running at http://localhost:${PORT}`));
});
