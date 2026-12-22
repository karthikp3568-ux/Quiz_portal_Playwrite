// Shows the results that tests/support/summary-reporter.js saves after a full "npm test".
import { $, api, el, formatDate, showNotice } from './common.js';

const row = (...cells) =>
  el(
    'tr',
    {},
    cells.map((cell) => el('td', {}, [cell]))
  );

const BROWSERS = {
  unit: 'Unit tests (no browser)',
  chromium: 'Chromium',
  firefox: 'Firefox',
  webkit: "WebKit (Safari's engine)",
  mobile: 'Mobile screen',
};
const browserName = (id) => BROWSERS[id] ?? id;

const count = (results, wanted) => results.filter((result) => result === wanted).length;
const quantity = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

function duration(seconds) {
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds} s`;
}

// "Passed", or every other result with its browsers: "Failed (Firefox)".
function caseResult({ results }) {
  const others = Object.entries(results).filter(([, result]) => result !== 'passed');
  if (others.length === 0) return el('span', { className: 'good', text: 'Passed' });
  const text = others.map(([browser, result]) => {
    return `${result[0].toUpperCase()}${result.slice(1)} (${browserName(browser)})`;
  });
  return el('span', { className: 'bad', text: text.join(', ') });
}

function browserRow(browser, cases) {
  const results = cases.map((item) => item.results[browser]).filter(Boolean);
  return row(browserName(browser), results.length, count(results, 'passed'), count(results, 'failed'));
}

function featureSection({ name, cases }) {
  const results = cases.flatMap((item) => Object.values(item.results));
  const passed = count(results, 'passed');
  const allPassed = passed === results.length;
  const table = el('table', { 'aria-label': `Test cases: ${name}` }, [
    el('thead', {}, [el('tr', {}, [el('th', { text: 'Test case' }), el('th', { text: 'Result' })])]),
    el(
      'tbody',
      {},
      cases.map((item) => row(item.title, caseResult(item)))
    ),
  ]);
  const summary = el('summary', {}, [
    el('strong', { text: name }),
    `: ${quantity(cases.length, 'test case')}, `,
    el('span', {
      className: allPassed ? 'good' : 'bad',
      text: `${passed} of ${quantity(results.length, 'test')} passed`,
    }),
  ]);
  const section = el('details', { className: 'card' }, [summary, table]);
  section.open = !allPassed;
  return section;
}

function showResults({ startedAt, seconds, features }) {
  const cases = features.flatMap((feature) => feature.cases);
  const results = cases.flatMap((item) => Object.values(item.results));
  const browsers = [...new Set(cases.flatMap((item) => Object.keys(item.results)))];
  const failed = count(results, 'failed');

  $('run-date').textContent = `Last run: ${formatDate(startedAt)}`;
  $('cases').textContent = cases.length;
  $('runs').textContent = results.length;
  $('passed').textContent = count(results, 'passed');
  $('failed').textContent = failed;
  $('failed').className = failed > 0 ? 'bad' : '';
  $('time').textContent = duration(seconds);
  $('browsers').replaceChildren(...browsers.map((browser) => browserRow(browser, cases)));
  $('features').replaceChildren(...features.map(featureSection));
  $('results').hidden = false;
}

const { ok, status, data } = await api('GET', '/test-summary.json');
if (ok) showResults(data);
else if (status === 404) showNotice('No full test run yet. Run "npm test" and open this page again.');
else $('error').textContent = data.error;
