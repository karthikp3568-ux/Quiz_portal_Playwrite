// The teacher's "Run tests" page (test-runner.html) runs the project's own tests from the browser.
// The portal starts Playwright as a separate program, reads the lines that the live reporter prints
// (tests/support/live-reporter.js) and passes them to the page as server-sent events, one per result.
// Only on a development computer: a portal open to the internet must never start programs.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const crypto = require('node:crypto');
const express = require('express');

const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'node_modules/@playwright/test/cli.js');
const TYPES_FILE = path.join(ROOT, 'tests/support/test-types.js');
const available = process.env.NODE_ENV !== 'production' && fs.existsSync(CLI) && fs.existsSync(TYPES_FILE);

// Its own test port and folders, so a run from this page and "npm test" can go on at the same time.
const PORT = Number(process.env.PORT) || 3000;
const TEST_PORT = PORT + 200;
const FOLDER = path.join(ROOT, 'web-run', String(PORT));
const REPORT_DIR = path.join(FOLDER, 'report');
const MAX_LOG_LINES = 400;
const SLOW_MO_MS = 400;

// Seconds one test takes in each project, to estimate how long a run will take.
const COST = { unit: 0.2, chromium: 3, firefox: 4.5, webkit: 4, mobile: 3.5 };

let run = null; // the run that is going on, or the last one
let listing = null; // every test, from "playwright test --list", once it is known

const plain = (text) => text.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').trimEnd(); // eslint-disable-line no-control-regex

function environment(extra = {}) {
  const env = {
    ...process.env,
    ...extra,
    TEST_PORT: String(TEST_PORT),
    LOAD_PORT: String(TEST_PORT + 50),
    FORCE_COLOR: '0',
    NODE_OPTIONS: '--disable-warning=ExperimentalWarning',
    PW_TEST_HTML_REPORT_OPEN: 'never',
    PLAYWRIGHT_HTML_OUTPUT_DIR: REPORT_DIR,
    PLAYWRIGHT_HTML_REPORT: REPORT_DIR,
  };
  // These belong to this portal, not to the one the tests start.
  for (const name of ['PORT', 'DB_FILE', 'RATE_LIMIT_MAX', 'NODE_ENV', 'CI']) delete env[name];
  return env;
}

// "playwright test --list --reporter=json" as a flat list: { file, title, tags, project }.
function flatten(report) {
  const tests = [];
  const walk = (suite, titles) => {
    for (const spec of suite.specs ?? []) {
      for (const { projectName } of spec.tests) {
        tests.push({
          file: spec.file,
          title: [...titles, spec.title].join(' › '),
          tags: spec.tags,
          project: projectName,
        });
      }
    }
    for (const child of suite.suites ?? []) walk(child, [...titles, child.title]);
  };
  for (const suite of report.suites) walk(suite, []);
  return tests;
}

function listTests() {
  listing ??= new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, 'test', '--list', '--reporter=json'], {
      cwd: ROOT,
      env: environment(),
      windowsHide: true,
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.on('error', () => resolve(null));
    child.on('close', () => {
      try {
        resolve(flatten(JSON.parse(output)));
      } catch {
        resolve(null);
      }
    });
  }).then((tests) => {
    if (!tests) listing = null; // try again next time
    return tests;
  });
  return listing;
}

function seconds(type, tests) {
  if (type.kind === 'load') return 15;
  const workers = type.workers ?? 3;
  return Math.round(10 + tests.reduce((sum, test) => sum + COST[test.project], 0) / workers);
}

const header = (current) => {
  const { id, type, command, watch, status, startedAt, finishedAt, hasReport } = current;
  return { id, type: type.id, name: type.name, command, watch, status, startedAt, finishedAt, hasReport };
};

const write = (res, event) => res.write(`id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`);

function send(current, event) {
  if (event.type === 'log') {
    current.logLines += 1;
    if (current.logLines > MAX_LOG_LINES) return;
  }
  // Numbered, so a page that connects again gets only what it missed (Last-Event-ID).
  const numbered = { ...event, seq: current.events.length + 1 };
  current.events.push(numbered);
  for (const listener of current.listeners) write(listener, numbered);
}

function stopProcess(child) {
  if (child.exitCode !== null) return;
  // The test portal and the browsers are children of Playwright, so the whole tree is stopped.
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  } else {
    process.kill(-child.pid, 'SIGTERM');
  }
}

function start(type, watch) {
  const { argsOf, commandOf } = require(TYPES_FILE);
  const reporters = ['./tests/support/live-reporter.js', 'html'];
  if (type.fullRun) reporters.push('./tests/support/summary-reporter.js');
  const args =
    type.kind === 'load'
      ? [path.join(ROOT, 'load/load-test.js'), '50']
      : [
          CLI,
          'test',
          ...argsOf(type),
          `--output=${path.join(FOLDER, 'results')}`,
          `--reporter=${reporters.join(',')}`,
          ...(watch ? ['--headed', '--workers=1'] : []),
        ];
  const child = spawn(process.execPath, args, {
    cwd: ROOT,
    env: environment({
      ...(watch && { SLOW_MO: String(SLOW_MO_MS) }),
      ...(type.fullRun && { FULL_TEST_RUN: '1' }),
    }),
    windowsHide: true,
    detached: process.platform !== 'win32', // its own process group, to stop it with its children
  });
  const current = {
    id: crypto.randomUUID(),
    type,
    command: commandOf(type) + (watch ? ' --headed --workers=1' : ''),
    watch,
    status: 'running',
    startedAt: Date.now(),
    finishedAt: null,
    hasReport: false,
    child,
    events: [],
    listeners: new Set(),
    logLines: 0,
  };
  const read = (stream) =>
    readline.createInterface({ input: stream }).on('line', (line) => {
      if (line.startsWith('@@live ')) {
        try {
          send(current, JSON.parse(line.slice('@@live '.length)));
        } catch {
          // a line that was cut off
        }
      } else if (line.trim() !== '') {
        send(current, { type: 'log', text: plain(line) });
      }
    });
  read(child.stdout);
  read(child.stderr);
  child.on('error', (error) => send(current, { type: 'log', text: error.message }));
  child.on('close', (code) => {
    current.finishedAt = Date.now();
    current.status = current.stopped ? 'stopped' : code === 0 ? 'passed' : 'failed';
    current.hasReport = type.kind !== 'load' && fs.existsSync(path.join(REPORT_DIR, 'index.html'));
    send(current, { type: 'finish', run: header(current) });
    for (const listener of current.listeners) listener.end();
    current.listeners.clear();
  });
  return current;
}

const router = express.Router();

router.get('/types', async (req, res) => {
  const { GROUPS, TYPES, commandOf, includes, idsByTechnique } = require(TYPES_FILE);
  const tests = await listTests();
  const ids = idsByTechnique();
  res.json({
    groups: GROUPS,
    types: TYPES.map((type) => {
      const chosen = tests?.filter((test) => includes(type, test, ids)) ?? [];
      return {
        id: type.id,
        group: type.group,
        name: type.name,
        what: type.what,
        box: type.box,
        when: type.when,
        example: type.example,
        playwright: type.playwright ?? null,
        kind: type.kind ?? 'playwright',
        command: type.kind === 'manual' ? null : commandOf(type),
        projects: type.projects ?? [],
        tests: type.kind || !tests ? null : chosen.length,
        seconds: type.kind === 'manual' || !tests ? null : seconds(type, chosen),
      };
    }),
    run: run && header(run),
  });
});

router.post('/', (req, res) => {
  const { TYPES } = require(TYPES_FILE);
  const type = TYPES.find(({ id }) => id === req.body?.type);
  if (!type || type.kind === 'manual')
    return res.status(400).json({ error: 'Choose a kind of testing to run.' });
  if (run?.status === 'running') {
    return res.status(409).json({ error: `"${run.type.name}" is still running. Wait for it, or stop it.` });
  }
  // Unit tests and the load test have no browser to show.
  const hasBrowser = type.kind !== 'load' && type.projects.some((project) => project !== 'unit');
  run = start(type, req.body.watch === true && hasBrowser);
  res.status(201).json(header(run));
});

router.get('/current', (req, res) => {
  if (!run) return res.status(404).json({ error: 'No tests have been run yet.' });
  res.json({ ...header(run), events: run.events });
});

// Server-sent events: everything so far, then each new event as it happens.
router.get('/current/events', (req, res) => {
  const current = run;
  if (!current) return res.status(404).json({ error: 'No tests have been run yet.' });
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
  res.write(`event: run\ndata: ${JSON.stringify(header(current))}\n\n`);
  const seen = Number(req.get('Last-Event-ID')) || 0;
  for (const event of current.events.slice(seen)) write(res, event);
  if (current.status !== 'running') return res.end();
  current.listeners.add(res);
  const ping = setInterval(() => res.write(': still running\n\n'), 20_000);
  req.on('close', () => {
    clearInterval(ping);
    current.listeners.delete(res);
  });
});

router.post('/current/stop', (req, res) => {
  if (run?.status !== 'running') return res.status(409).json({ error: 'No tests are running.' });
  run.stopped = true;
  stopProcess(run.child);
  res.json(header(run));
});

// A run must not outlive the portal.
process.on('exit', () => {
  if (run?.status === 'running') stopProcess(run.child);
});

// The HTML report of the last run, with its screenshots and traces.
const report = express.static(REPORT_DIR, { cacheControl: false });

module.exports = { available, router, report };
