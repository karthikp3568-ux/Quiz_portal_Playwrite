// Structural (white-box) testing: which lines of app/quiz.js the unit tests run.
// V8, the JavaScript engine inside Node, can count how often each block of code runs. The unit tests
// switch that on (start, save), and the live reporter turns the counts into lines (summary).
const fs = require('node:fs');
const path = require('node:path');
const { Session } = require('node:inspector/promises');

const FILE = path.join(__dirname, '../../app/quiz.js');
const FOLDER = 'unit-coverage';
const isQuizFile = (url) =>
  decodeURIComponent(url).replaceAll('\\', '/').toLowerCase().endsWith('app/quiz.js');

let session;

// Called before app/quiz.js is loaded, so its first lines are counted too.
async function start() {
  if (session) return;
  session = new Session();
  session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
}

// Every test worker saves its own counts. Tests run in several workers at once.
async function save(outputDir) {
  const { result } = await session.post('Profiler.takePreciseCoverage');
  const script = result.find(({ url }) => isQuizFile(url));
  if (!script) return;
  fs.mkdirSync(path.join(outputDir, FOLDER), { recursive: true });
  fs.writeFileSync(path.join(outputDir, FOLDER, `${process.pid}.json`), JSON.stringify(script.functions));
}

// The counts of one worker for every character of the file: -1 where V8 said nothing.
function countsOf(functions, length) {
  const counts = new Int32Array(length).fill(-1);
  // Inner blocks come after the blocks around them, so their count wins.
  const ranges = functions
    .flatMap((fn) => fn.ranges)
    .toSorted((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  for (const { startOffset, endOffset, count } of ranges) counts.fill(count, startOffset, endOffset);
  return counts;
}

const isCode = (line) => {
  const text = line.trim();
  // Comments and lines with only closing brackets are not counted.
  return text !== '' && !/^(\/\/|\/?\*)/.test(text) && !/^[)\]};,]+$/.test(text);
};

// Lines and functions of app/quiz.js that ran in any worker, and the lines that never ran.
function summary(outputDir) {
  const folder = path.join(outputDir, FOLDER);
  if (!fs.existsSync(folder)) return null;
  const source = fs.readFileSync(FILE, 'utf8');
  const runs = fs.readdirSync(folder).map((name) => JSON.parse(fs.readFileSync(path.join(folder, name))));
  if (runs.length === 0) return null;

  const ran = new Uint8Array(source.length);
  const functions = new Map(); // start of a function -> it ran
  for (const run of runs) {
    countsOf(run, source.length).forEach((count, i) => {
      if (count > 0) ran[i] = 1;
    });
    for (const { ranges } of run) {
      const [{ startOffset, endOffset, count }] = ranges;
      if (startOffset === 0 && endOffset >= source.length - 1) continue; // the file itself
      functions.set(startOffset, functions.get(startOffset) || count > 0);
    }
  }

  let offset = 0;
  const lines = source.split('\n').map((text, i) => {
    const start = offset;
    offset += text.length + 1;
    let covered = false;
    for (let c = start; c < start + text.length && !covered; c += 1) covered = ran[c] === 1;
    return { line: i + 1, text: text.trim(), code: isCode(text), covered };
  });
  const code = lines.filter((line) => line.code);
  const missed = code.filter((line) => !line.covered);
  return {
    file: 'app/quiz.js',
    lines: { covered: code.length - missed.length, total: code.length },
    functions: { covered: [...functions.values()].filter(Boolean).length, total: functions.size },
    missed: missed.map(({ line, text }) => ({ line, text: text.slice(0, 90) })),
  };
}

module.exports = { start, save, summary };
