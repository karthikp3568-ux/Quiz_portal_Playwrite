// A Playwright reporter for the portal's "Run tests" page (app/test-runner.js).
// Playwright calls these methods while it runs. Each one prints a line of JSON that starts with
// "@@live ", and the portal sends it on to the page, so every result appears as soon as it is known.
const coverage = require('./coverage');

const send = (event) => process.stdout.write(`@@live ${JSON.stringify(event)}\n`);
// Error messages carry colour codes for a terminal. The page shows plain text.
const plain = (text = '') =>
  text
    .replace(/\u001b\[[0-9;]*m/g, '') // eslint-disable-line no-control-regex
    .split('\n')
    .filter((line) => line.trim() !== '')
    .slice(0, 4)
    .join('\n')
    .slice(0, 500);

class LiveReporter {
  printsToStdio() {
    return true;
  }

  onBegin(config, suite) {
    this.config = config;
    send({ type: 'begin', total: suite.allTests().length, workers: config.workers });
  }

  onTestBegin(test, result) {
    send({
      type: 'start',
      key: test.id,
      title: test.title,
      project: test.parent.project()?.name,
      worker: result.parallelIndex + 1,
    });
  }

  onTestEnd(test, result) {
    send({
      type: 'end',
      key: test.id,
      title: test.title,
      project: test.parent.project()?.name,
      worker: result.parallelIndex + 1,
      status: result.status, // passed, failed, timedOut, skipped or interrupted
      duration: result.duration,
      error: result.error ? plain(result.error.message) : null,
    });
  }

  onError(error) {
    send({ type: 'error', message: plain(error.message) });
  }

  onEnd(result) {
    for (const project of this.config.projects) {
      const summary = project.name === 'unit' && coverage.summary(project.outputDir);
      if (summary) send({ type: 'coverage', ...summary });
    }
    send({ type: 'done', status: result.status, duration: result.duration });
  }
}

module.exports = LiveReporter;
