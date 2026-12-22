// Runs a separate copy of the portal, for tests that restart it or change its settings.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');

const SERVER = path.join(__dirname, '../../app/server.js');

async function spawnPortal({ port, dbFile, env = {} }) {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', SERVER], {
    env: { ...process.env, PORT: String(port), DB_FILE: dbFile, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    child.stdout.once('data', resolve); // "Quiz portal running at ..."
    child.once('exit', (code) => reject(new Error(`The portal stopped with code ${code}`)));
  });
  return {
    url: `http://localhost:${port}`,
    stop: async () => {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    },
  };
}

module.exports = { spawnPortal };
