// Load test: many students take a whole exam at the same time.
//   npm run load            50 students
//   npm run load -- 200     200 students
// It starts its own portal with a temporary database, so real data is not touched.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnPortal } = require('../tests/support/spawn-portal');
const { newStudent, testingQuiz } = require('../tests/support/test-data');

const LIMIT_MS = 1000; // 95% of the requests during an exam must be faster
const EXAM_STEPS = ['start', 'answer', 'submit', 'result']; // signing in is slow on purpose (scrypt)

const students = Number(process.argv[2] ?? 50);
const times = {}; // step -> milliseconds of every request
let errors = 0;

async function send(url, step, method, address, { body, cookie } = {}) {
  const started = performance.now();
  const response = await fetch(url + address, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  (times[step] ??= []).push(performance.now() - started);
  if (!response.ok) {
    errors += 1;
    throw new Error(`${step}: ${response.status} ${text}`);
  }
  return { response, data: text && JSON.parse(text) };
}

async function takeExam(url) {
  const student = newStudent();
  const body = { ...student, confirmPassword: student.password };
  await send(url, 'register', 'POST', '/api/register', { body });
  const { response } = await send(url, 'login', 'POST', '/api/login', { body });
  const [cookie] = response.headers.get('set-cookie').split(';');
  const { data: exam } = await send(url, 'start', 'POST', `/api/quizzes/${testingQuiz.id}/start`, {
    body: {},
    cookie,
  });
  const attempt = `/api/attempts/${exam.attemptId}`;
  for (const { id, answer } of testingQuiz.questions) {
    await send(url, 'answer', 'PUT', `${attempt}/answers`, { body: { questionId: id, answer }, cookie });
  }
  await send(url, 'submit', 'POST', `${attempt}/submit`, { cookie });
  const { data: result } = await send(url, 'result', 'GET', `${attempt}/result`, { cookie });
  if (result.score !== result.total) throw new Error(`Wrong score: ${result.score} of ${result.total}`);
}

function percentile(values, percent) {
  const sorted = values.toSorted((a, b) => a - b);
  return Math.round(sorted[Math.ceil((percent / 100) * sorted.length) - 1]);
}

async function main() {
  if (!Number.isInteger(students) || students < 1) throw new Error('Give a number of students, such as 50.');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'quiz-load-'));
  const portal = await spawnPortal({
    port: Number(process.env.LOAD_PORT) || 3120,
    dbFile: path.join(folder, 'load.db'),
    env: { RATE_LIMIT_MAX: '1000000' },
  });
  try {
    const started = performance.now();
    const exams = await Promise.allSettled(Array.from({ length: students }, () => takeExam(portal.url)));
    const seconds = (performance.now() - started) / 1000;
    const failed = exams.filter((exam) => exam.status === 'rejected');
    const requests = Object.values(times).flat().length;

    console.log(`${students - failed.length} of ${students} students finished in ${seconds.toFixed(1)} s`);
    console.log(`${requests} requests, ${Math.round(requests / seconds)} per second, ${errors} errors\n`);
    console.table(
      Object.fromEntries(
        Object.entries(times).map(([step, values]) => [
          step,
          {
            requests: values.length,
            'median ms': percentile(values, 50),
            '95% under ms': percentile(values, 95),
          },
        ])
      )
    );
    for (const { reason } of failed.slice(0, 5)) console.error(reason.message);
    const slow = EXAM_STEPS.filter((step) => times[step] && percentile(times[step], 95) > LIMIT_MS);
    if (slow.length > 0) console.error(`Too slow, more than ${LIMIT_MS} ms: ${slow.join(', ')}`);
    if (failed.length > 0 || slow.length > 0) process.exitCode = 1;
  } finally {
    await portal.stop();
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

main();
