#!/usr/bin/env node
// Capture the shipped Browser against a fresh generated local-relay session in CI.
// Review the actual node replies in these screenshots; no roles are asserted here.
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

if (process.env.CI !== 'true' || !process.env.RUNNER_TEMP) {
  throw new Error('This operation requires an isolated CI runner and its generated session');
}
const output = path.join(process.env.RUNNER_TEMP, 'browser-preview');
const session = JSON.parse(await readFile(path.join(output, 'session.json'), 'utf8'));
const relay = new URL(session.relay.url);
if (session.action !== 'created' || session.preset !== 'org' || session.relay.kind !== 'local' ||
    relay.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(relay.hostname)) {
  throw new Error('Browser capture requires its own fresh org session and local relay');
}
await mkdir(output, { recursive: true });

async function bounded(promise, milliseconds, message) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), milliseconds);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

async function run(command, args, env = process.env) {
  const child = spawn(command, args, { env, detached: true, stdio: 'inherit' });
  let exited = false;
  const exit = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      exited = true;
      resolve({ code, signal });
    });
  });
  try {
    const result = await bounded(exit, 120_000, `${command} did not finish`);
    if (result.code !== 0) throw new Error(`${command} exited ${result.code ?? result.signal}`);
  } catch (error) {
    if (child.pid && !exited) {
      process.kill(-child.pid, 'SIGTERM');
      try {
        await bounded(exit, 10_000, `${command} did not stop`);
      } catch {
        process.kill(-child.pid, 'SIGKILL');
      }
    }
    throw error;
  }
}

for (const name of ['writer', 'contributor', 'reader', 'owner']) {
  const node = session.nodes.find((row) => row.name === name);
  if (!node?.home || !node.socket || !node.app_socket ||
      !path.resolve(node.home).startsWith(path.resolve(session.directory) + path.sep)) {
    throw new Error(`Missing generated local node ${name}`);
  }
  await run('lastdb', ['dev', 'install', node.name, process.cwd()]);
  const env = { ...process.env, LASTDB_BROWSER_PORT: '7666', PORT: '7666' };
  // Capture direct launch with LASTDB_HOME without touching the runner's default home.
  // Other launches obtain their selected app socket only from lastdb dev exec.
  for (const key of ['LASTDB_SOCKET', 'LASTDB_SOCKET_PATH', 'FOLDDB_SOCKET_PATH', 'LASTDB_APP']) delete env[key];
  const direct = name === 'owner';
  if (direct) env.LASTDB_HOME = node.home;
  const command = direct ? './bin/lastdb-browser' : 'lastdb';
  const args = direct ? ['--no-open'] :
    ['dev', 'exec', '--as-app', 'lastdb-browser', node.name, '--', './bin/lastdb-browser', '--no-open'];
  const log = createWriteStream(path.join(output, `${node.name}.log`));
  const child = spawn(command, args, { env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let exited;
  const exit = new Promise((resolve) => child.once('exit', (code, signal) => {
    exited = { code, signal };
    resolve(exited);
  }));
  let text = '';
  const ready = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => reject(new Error(`Bridge exited before readiness: ${code ?? signal}`)));
    child.stdout.on('data', (chunk) => {
      log.write(chunk);
      text = (text + chunk.toString()).slice(-4096);
      if (text.includes('[bridge] LastDB Browser bridge on http://127.0.0.1:7666')) resolve();
    });
    child.stderr.on('data', (chunk) => log.write(chunk));
  });
  try {
    await bounded(ready, 30_000, `${node.name} bridge did not listen`);
    await run('npx', ['--yes', 'playwright@1.65.2', 'screenshot', '--browser', 'chromium',
      '--viewport-size', '1440,1000', '--timeout', '30000', '--wait-for-selector', '.col-databases .row',
      '--full-page', 'http://127.0.0.1:7666', path.join(output, `${node.name}.png`)]);
    console.log(`Captured ${node.name}; manually review the role, permissions and socket shown in the UI`);
  } finally {
    if (child.pid && !exited) {
      process.kill(-child.pid, 'SIGTERM');
      try {
        await bounded(exit, 10_000, `${node.name} bridge did not stop cleanly`);
      } catch (error) {
        process.kill(-child.pid, 'SIGKILL');
        throw error;
      }
    }
    log.end();
  }
}
console.log('Browser captures complete; owned bridges stopped');
