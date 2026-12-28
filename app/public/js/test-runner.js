// The "Run tests" page: starts a kind of testing on the server (app/test-runner.js) and shows each
// result as a server-sent event arrives.
import { $, api, count, el, icon, meter, setUpHeader } from './common.js';

const BROWSERS = {
  unit: 'No browser',
  chromium: 'Chromium',
  firefox: 'Firefox',
  webkit: 'WebKit',
  mobile: 'Phone screen',
};
const STATUS = {
  passed: { text: 'Passed', icon: 'check', className: 'passed' },
  failed: { text: 'Failed', icon: 'cross', className: 'failed' },
  timedOut: { text: 'Timed out', icon: 'cross', className: 'failed' },
  interrupted: { text: 'Stopped', icon: 'cross', className: 'failed' },
  skipped: { text: 'Skipped', icon: 'todo', className: 'skipped' },
};
const RUN_STATUS = {
  running: { text: 'Running', className: 'running' },
  passed: { text: 'All passed', className: 'passed' },
  failed: { text: 'Some failed', className: 'failed' },
  stopped: { text: 'Stopped', className: '' },
};

// What the label on each card means.
const BOXES = {
  'White-box': 'The tester reads the code and tests its branches.',
  'Grey-box': 'The tester knows how the parts talk to each other, but tests from the outside.',
  'Black-box': 'The tester sees only what goes in and what comes out, not the code.',
  'Way of running': 'Not a kind of test, but a way to run any tests sooner.',
  Manual: 'A person does it, without automation.',
};

let types = [];
let state; // what the current run has shown so far
let source; // the event stream of the current run
let clock;

const clockTime = (ms) => {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
const shortTime = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
const about = (seconds) =>
  seconds < 90
    ? `about ${Math.max(5, Math.round(seconds / 5) * 5)} s`
    : `about ${Math.round(seconds / 60)} min`;
const browserList = (projects) => projects.map((project) => BROWSERS[project]).join(', ');

// ---------- the kinds of testing ----------

function facts(type) {
  if (type.kind === 'load') return 'Node script · 50 students · about 15 s';
  if (type.tests === null) return '';
  return `${count(type.tests, 'test')} · ${browserList(type.projects)} · ${about(type.seconds)}`;
}

const boxLabel = (box) =>
  el('span', { className: `box-label ${box.toLowerCase().replaceAll(' ', '-')}`, text: box });

// When the kind of test is used, an example from this portal, and what its label means.
const aboutList = (type) =>
  el('dl', { className: 'about-list' }, [
    el('dt', { text: 'When it is used' }),
    el('dd', { text: type.when }),
    el('dt', { text: 'Example in this portal' }),
    el('dd', { text: type.example }),
    el('dt', { text: type.box }),
    el('dd', { text: BOXES[type.box] }),
  ]);

function typeCard(type) {
  const card = el('li', { className: 'card type-card', 'data-type': type.id }, [
    el('div', { className: 'type-head' }, [el('h3', { text: type.name }), boxLabel(type.box)]),
    el('p', { text: type.what }),
    el('details', { className: 'about' }, [el('summary', { text: 'About this test' }), aboutList(type)]),
  ]);
  if (type.playwright) {
    card.append(el('p', { className: 'how' }, [el('strong', { text: 'In Playwright: ' }), type.playwright]));
  }
  if (type.kind === 'manual') {
    card.append(el('p', { className: 'hint', text: 'Not automated: a person does this.' }));
    return card;
  }
  // Smoke testing is the one to start with: it is short, and tests every main part.
  const className = type.id === 'smoke' ? 'primary' : '';
  const button = el('button', { className, type: 'button', 'aria-label': `Run ${type.name}` }, [
    icon('forward'),
    'Run',
  ]);
  button.addEventListener('click', () => startRun(type, button));
  card.append(
    el('p', { className: 'command' }, [el('code', { text: type.command })]),
    el('div', { className: 'type-foot' }, [el('span', { className: 'hint', text: facts(type) }), button])
  );
  return card;
}

function showTypes(groups) {
  $('types').replaceChildren(
    ...groups.map((group) =>
      el('section', { className: 'type-group', 'aria-labelledby': `group-${group.id}` }, [
        el('h2', { id: `group-${group.id}`, text: group.name }),
        el('p', { className: 'hint', text: group.text }),
        el(
          'ul',
          { className: 'quiz-list type-list' },
          types.filter((type) => type.group === group.id).map(typeCard)
        ),
      ])
    )
  );
}

const runButtons = () => document.querySelectorAll('.type-card button');
function setRunning(running) {
  for (const button of runButtons()) button.disabled = running;
  $('stop').hidden = !running;
}

async function startRun(type, button) {
  $('error').textContent = '';
  button.disabled = true;
  const { ok, data } = await api('POST', '/api/test-runs', { type: type.id, watch: $('watch').checked });
  if (!ok) {
    button.disabled = false;
    $('error').textContent = data.error;
    return;
  }
  follow(data);
  $('run').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- one run ----------

function follow(run) {
  source?.close();
  clearInterval(clock);
  state = {
    run,
    seq: 0,
    total: 0,
    workers: 1,
    rows: new Map(),
    done: 0,
    results: {},
    durations: 0,
    coverage: null,
  };
  $('run').hidden = false;
  $('run-title').textContent = run.name;
  $('run-command').textContent = run.command;
  // What this kind of test is, while it runs.
  const type = types.find(({ id }) => id === run.type);
  $('run-about').replaceChildren(
    ...(type ? [boxLabel(type.box), el('p', { text: type.what }), aboutList(type)] : [])
  );
  $('results').replaceChildren();
  $('run-summary').replaceChildren();
  $('console').textContent = '';
  $('console-box').open = run.type === 'performance';
  $('report').hidden = true;
  showStatus(run.status);
  setRunning(run.status === 'running');
  showProgress();
  if (run.status === 'running') clock = setInterval(showProgress, 1000);

  source = new EventSource('/api/test-runs/current/events');
  source.addEventListener('run', (event) => (state.run = JSON.parse(event.data)));
  source.addEventListener('message', (event) => handle(JSON.parse(event.data)));
  // The stream ends with the run. Without this, the browser would connect again and again.
  source.addEventListener('error', () => {
    if (state.run.status !== 'running') source.close();
  });
}

function showStatus(status) {
  const { text, className } = RUN_STATUS[status];
  $('run-status').textContent = text;
  $('run-status').className = `badge ${className}`;
}

function showProgress() {
  const { total, done, results, run } = state;
  const elapsed = (run.finishedAt ?? Date.now()) - run.startedAt;
  const parts = [`${done} of ${count(total, 'test')} finished`];
  for (const [status, number] of Object.entries(results))
    parts.push(`${number} ${STATUS[status].text.toLowerCase()}`);
  if (run.type === 'performance') parts.splice(0, parts.length, 'Load test');
  parts.push(clockTime(elapsed));
  $('run-progress').textContent = parts.join(' · ');
  const bar = $('run-bar');
  bar.style.width = `${total ? (done / total) * 100 : 0}%`;
  bar.className = results.failed || results.timedOut ? 'failed' : 'passed';
}

function resultRow(event) {
  let row = state.rows.get(event.key);
  if (!row) {
    row = el('li');
    state.rows.set(event.key, row);
    $('results').append(row);
  }
  const status =
    event.type === 'start' ? { text: 'Running', icon: 'clock', className: 'running' } : STATUS[event.status];
  const meta = [BROWSERS[event.project] ?? event.project, `worker ${event.worker}`];
  if (event.duration !== undefined) meta.push(shortTime(event.duration));
  row.className = `result-row ${status.className}`;
  row.replaceChildren(
    el('span', { className: 'result-status' }, [
      icon(status.icon),
      el('span', { className: 'visually-hidden', text: status.text }),
    ]),
    el('span', { className: 'result-title', text: event.title }),
    el('span', { className: 'result-meta', text: meta.join(' · ') })
  );
  if (event.error) row.append(el('pre', { className: 'result-error', text: event.error }));
}

function handle(event) {
  if (event.seq <= state.seq) return; // already shown
  state.seq = event.seq;
  switch (event.type) {
    case 'begin':
      state.total = event.total;
      state.workers = event.workers;
      break;
    case 'start':
      resultRow(event);
      break;
    case 'end':
      state.done += 1;
      state.durations += event.duration;
      state.results[event.status] = (state.results[event.status] ?? 0) + 1;
      resultRow(event);
      break;
    case 'coverage':
      state.coverage = event;
      break;
    case 'error':
    case 'log':
      $('console').textContent += `${event.text ?? event.message}\n`;
      break;
    case 'finish':
      finish(event.run);
      return;
  }
  showProgress();
}

function finish(run) {
  state.run = run;
  source.close();
  clearInterval(clock);
  showStatus(run.status);
  showProgress();
  setRunning(false);
  $('report').hidden = !run.hasReport;
  const summary = [];
  // Only when it saved time: a short run is mostly the test portal starting.
  const elapsed = run.finishedAt - run.startedAt;
  if (state.workers > 1 && !run.watch && state.durations > elapsed * 1.05) summary.push(parallelSummary());
  if (state.coverage) summary.push(coverageSummary(state.coverage));
  if (run.status === 'failed' && state.done === 0) $('console-box').open = true;
  $('run-summary').replaceChildren(...summary);
}

// How much time the workers saved, compared with one test after another.
function parallelSummary() {
  const elapsed = state.run.finishedAt - state.run.startedAt;
  const faster = state.durations / elapsed;
  const text =
    `${state.workers} workers ran ${count(state.done, 'test')} in ${shortTime(elapsed)}. ` +
    `One after another, the tests alone take ${shortTime(state.durations)}` +
    (faster > 1.05 ? `: ${faster.toFixed(1)} times as long.` : '.');
  return el('p', { className: 'summary-line', text });
}

function coverageSummary({ file, lines, functions, missed }) {
  const share = ({ covered, total }) => Math.round((covered / total) * 100);
  const line = (name, numbers) =>
    el('div', { className: 'coverage-line' }, [
      el('span', { text: `${name}: ${numbers.covered} of ${numbers.total} (${share(numbers)}%)` }),
      meter(share(numbers), 'passed'),
    ]);
  const list = el(
    'ol',
    { className: 'missed-lines' },
    missed.map(({ line: number, text }) =>
      el('li', {}, [el('span', { className: 'hint', text: `line ${number}` }), el('code', { text })])
    )
  );
  return el('section', { className: 'coverage', 'aria-labelledby': 'coverage-title' }, [
    el('h3', { id: 'coverage-title', text: `Code coverage of ${file}` }),
    line('Lines run', lines),
    line('Functions run', functions),
    el('details', {}, [el('summary', { text: `${count(missed.length, 'line')} no unit test ran` }), list]),
  ]);
}

// ---------- start ----------

$('only-failed').addEventListener('change', (event) =>
  $('results').classList.toggle('failed-only', event.target.checked)
);
$('stop').addEventListener('click', async () => {
  const { ok, data } = await api('POST', '/api/test-runs/current/stop');
  if (!ok) $('error').textContent = data.error;
});

setUpHeader();
const { ok, status, data } = await api('GET', '/api/test-runs/types');
$('loading').hidden = true;
if (ok) {
  types = data.types;
  showTypes(data.groups);
  if (data.run) follow(data.run);
} else if (status === 404) {
  $('error').textContent =
    'Running tests from the portal is switched off on this server. Use "npm test" in a terminal.';
} else {
  $('error').textContent = data.error;
}
