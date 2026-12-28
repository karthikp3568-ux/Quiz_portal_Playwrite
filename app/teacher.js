// Teacher routes: quizzes, results and students. server.js lets only teachers in.
const express = require('express');
const auth = require('./auth');
const db = require('./db');
const { isDemo, NO_PASSWORD } = require('./seed');
const quizRules = require('./quiz');

const { isFinished, publishError, parseQuiz, copyQuiz, availability, isOpen, grade, bestResult } = quizRules;
const { progress, markAgain, isOutdated, analyse } = quizRules;

const MAX_EXTRA_ATTEMPTS = 10;
const EXTRA_TIME_MS = 5 * 60_000;
const NO_STUDENT = { error: 'Student not found.' };

const teacher = express.Router();

teacher.param('quizId', (req, res, next, quizId) => {
  req.quiz = db.quizzes.byId(quizId);
  if (!req.quiz) return res.status(404).json({ error: 'Quiz not found.' });
  next();
});

const findStudent = (id) => (typeof id === 'string' ? db.users.student(id) : undefined);
const submitted = (attempts) => attempts.filter((a) => !isOpen(a));
const average = (values) =>
  values.length === 0 ? null : Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);

// Each student counts once, with their best result.
function statistics(attempts) {
  const done = submitted(attempts);
  const best = [...Map.groupBy(done, (a) => a.userId).values()].map(bestResult);
  return {
    submissions: done.length,
    students: best.length,
    averagePercent: average(best.map((b) => b.percent)),
    passRate: average(best.map((b) => (b.passed ? 100 : 0))),
  };
}

// How many results were marked with an older answer key.
const outdatedResults = (quiz, attempts) => submitted(attempts).filter((a) => isOutdated(a, quiz)).length;
const quizReply = (quiz) => ({
  ...quiz,
  outdatedResults: outdatedResults(quiz, db.attempts.ofQuiz(quiz.id)),
});

// ---------- quizzes ----------

teacher.get('/quizzes', (req, res) => {
  res.json(
    db.quizzes.all().map((quiz) => {
      const attempts = db.attempts.ofQuiz(quiz.id);
      return {
        id: quiz.id,
        title: quiz.title,
        published: quiz.published,
        version: quiz.version,
        opensAt: quiz.opensAt,
        closesAt: quiz.closesAt,
        durationMinutes: quiz.durationMinutes,
        questionCount: quiz.questions.length,
        outdatedResults: outdatedResults(quiz, attempts),
        ...statistics(attempts),
      };
    })
  );
});

teacher.post('/quizzes', (req, res) => {
  const result = parseQuiz(req.body);
  if (result.error) return res.status(400).json(result);
  res.status(201).json(quizReply(db.quizzes.create(result.quiz)));
});

teacher.get('/quizzes/:quizId', (req, res) => res.json(quizReply(req.quiz)));

teacher.put('/quizzes/:quizId', (req, res) => {
  // Saving an older copy would undo what was saved in the other window.
  if (req.body?.version !== req.quiz.version) {
    return res.status(409).json({
      error: 'This quiz was changed in another window. Reload the page to get the latest version.',
    });
  }
  const result = parseQuiz(req.body, req.quiz);
  if (result.error) return res.status(400).json(result);
  res.json(quizReply(db.quizzes.update(result.quiz)));
});

teacher.put('/quizzes/:quizId/published', (req, res) => {
  const published = req.body?.published;
  if (typeof published !== 'boolean') {
    return res.status(400).json({ error: 'Send "published" as true or false.' });
  }
  const error = published && publishError(req.quiz);
  if (error) return res.status(400).json(error);
  res.json(quizReply(db.quizzes.update({ ...req.quiz, published })));
});

teacher.post('/quizzes/:quizId/copy', (req, res) => {
  res.status(201).json(quizReply(db.quizzes.create(copyQuiz(req.quiz))));
});

teacher.delete('/quizzes/:quizId', (req, res) => {
  // Deleting would hide running exams and results, so such a quiz can only be unpublished.
  if (db.attempts.studentsTook(req.quiz.id)) {
    return res.status(409).json({
      error: 'Students have taken this quiz, so it cannot be deleted. Unpublish it instead.',
    });
  }
  db.quizzes.remove(req.quiz.id);
  res.status(204).end();
});

// Marks the submitted exams again with the current answer key.
teacher.post('/quizzes/:quizId/regrade', (req, res) => {
  const done = submitted(db.attempts.ofQuiz(req.quiz.id));
  const changed = done.filter((a) => isOutdated(a, req.quiz)).length;
  db.attempts.savePapers(done.map((a) => ({ id: a.id, paper: markAgain(a.paper, req.quiz) })));
  res.json({ changed });
});

// Five more minutes for everyone who is writing now, for example after a fire alarm. An exam may then end
// after the closing time. The correct answers stay hidden until the last one has ended.
teacher.post('/quizzes/:quizId/extra-time', (req, res) => {
  const students = db.attempts.addTime(req.quiz.id, EXTRA_TIME_MS);
  if (students === 0) return res.status(409).json({ error: 'Nobody is writing this quiz now.' });
  res.json({ students });
});

// ---------- results ----------

// Where each student stands with the quiz, also those who have not taken it.
function studentRows(quiz, attempts) {
  const byStudent = Map.groupBy(attempts, (a) => a.userId);
  return db.users.students().map((student) => {
    const extra = db.extraAttempts.count(student.id, quiz.id);
    const { open, best, attemptsUsed, maxAttempts } = progress(quiz, byStudent.get(student.id) ?? [], extra);
    return {
      studentId: student.id,
      name: student.name,
      email: student.email,
      status: open ? 'writing' : !best ? 'not-taken' : best.passed ? 'passed' : 'failed',
      bestPercent: best?.percent ?? null,
      passed: best?.passed ?? false,
      attemptsUsed,
      maxAttempts,
      attemptId: best?.attemptId ?? null,
      // How far a running exam is.
      writing: open
        ? {
            answered: Object.keys(open.answers).length,
            questionCount: open.paper.questions.length,
            endsAt: open.deadline,
          }
        : null,
    };
  });
}

teacher.get('/quizzes/:quizId/results', (req, res) => {
  const { quiz } = req;
  const attempts = db.attempts.ofQuiz(quiz.id);
  const done = submitted(attempts);
  res.json({
    title: quiz.title,
    published: quiz.published,
    passPercent: quiz.passPercent,
    // An exam keeps the pass mark that its start page promised.
    otherPassMark: done.filter((a) => a.paper.passPercent !== quiz.passPercent).length,
    outdatedResults: outdatedResults(quiz, attempts),
    ...statistics(attempts),
    questions: quiz.questions.map((question) => analyse(question, done)),
    attempts: done.map((a) => ({
      attemptId: a.id,
      studentId: a.userId,
      studentName: a.studentName,
      studentEmail: a.studentEmail,
      submittedAt: a.submittedAt,
      autoSubmitted: a.autoSubmitted,
      timesLeft: a.timesLeft,
      ...grade(a),
    })),
    students: studentRows(quiz, attempts),
  });
});

// Gives one student one more try, for example after their computer failed.
teacher.post('/quizzes/:quizId/extra-attempts', (req, res) => {
  const { quiz } = req;
  const student = findStudent(req.body?.studentId);
  if (!student) return res.status(404).json(NO_STUDENT);
  // The student could not use it, so the teacher hears that now and not from the student.
  if (!quiz.published) {
    return res.status(409).json({
      error: 'This quiz is not published. Publish it first, then allow another try.',
    });
  }
  if (availability(quiz) === 'closed') {
    return res.status(409).json({
      error: 'This quiz is closed. Give it a later closing time first, then allow another try.',
    });
  }
  const attempts = db.attempts.ofUser(student.id).filter((a) => a.quizId === quiz.id);
  const { maxAttempts } = progress(quiz, attempts, db.extraAttempts.count(student.id, quiz.id));
  // Counted from what the student has now, so it also works after the limit was lowered.
  const extra = maxAttempts + 1 - quiz.maxAttempts;
  if (extra > MAX_EXTRA_ATTEMPTS) {
    return res.status(409).json({ error: `A student can get at most ${MAX_EXTRA_ATTEMPTS} extra tries.` });
  }
  db.extraAttempts.set(student.id, quiz.id, extra);
  res.status(201).json({ maxAttempts: maxAttempts + 1 });
});

// The question bank: every finished question of every quiz, ready to be copied into another one.
teacher.get('/questions', (req, res) => {
  res.json(
    db.quizzes
      .all()
      .flatMap((quiz) =>
        quiz.questions
          .filter(isFinished)
          .map((question) => ({ quizId: quiz.id, quizTitle: quiz.title, question }))
      )
  );
});

// ---------- students ----------

teacher.get('/students', (req, res) => {
  const byStudent = Map.groupBy(db.attempts.submittedByStudents(), (a) => a.userId);
  res.json(
    db.users.students().map((student) => {
      const quizzes = [...Map.groupBy(byStudent.get(student.id) ?? [], (a) => a.quizId).values()];
      return {
        id: student.id,
        name: student.name,
        email: student.email,
        demo: isDemo(student),
        quizzesTaken: quizzes.length,
        averagePercent: average(quizzes.map((attempts) => bestResult(attempts).percent)),
      };
    })
  );
});

// Every student's best mark in every quiz, in one table. A draft nobody has taken is left out.
teacher.get('/marks', (req, res) => {
  const byStudent = Map.groupBy(db.attempts.submittedByStudents(), (a) => a.userId);
  const quizzes = db.quizzes.all().filter((quiz) => quiz.published || db.attempts.studentsTook(quiz.id));
  res.json({
    quizzes: quizzes.map(({ title }) => title),
    students: db.users.students().map(({ id, name, email }) => {
      const byQuiz = Map.groupBy(byStudent.get(id) ?? [], (a) => a.quizId);
      const marks = quizzes.map((quiz) => bestResult(byQuiz.get(quiz.id) ?? [])?.percent ?? null);
      return { name, email, marks, averagePercent: average(marks.filter((mark) => mark !== null)) };
    }),
  });
});

// There is no email, so a student who forgot the password asks the teacher, who reads this out.
teacher.post('/students/:studentId/reset-password', async (req, res) => {
  const student = findStudent(req.params.studentId);
  if (!student) return res.status(404).json(NO_STUDENT);
  if (isDemo(student)) return res.status(403).json(NO_PASSWORD);
  const password = auth.temporaryPassword();
  await auth.setPassword(student, password);
  res.json({ password });
});

module.exports = teacher;
