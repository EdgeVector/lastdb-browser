#!/usr/bin/env node
// Run the shipped Browser against a fresh generated local-relay session in CI.
// Every screenshot comes from actual node replies, through the built UI.
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

if (process.env.CI !== 'true' || !process.env.RUNNER_TEMP) {
  throw new Error('This operation requires an isolated CI runner and its generated session');
}
const output = path.join(process.env.RUNNER_TEMP, 'browser-proof');
const session = JSON.parse(await readFile(path.join(output, 'session.json'), 'utf8'));
const relay = new URL(session.relay.url);
if (session.action !== 'created' || session.preset !== 'org' || session.relay.kind !== 'local' ||
    relay.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(relay.hostname)) {
  throw new Error('Browser proof requires its own fresh org session and local relay');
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

const allowed = (label) => `:has([aria-label="${label}: allowed"])`;
const denied = (label) => `:has([aria-label="${label}: not granted"])`;
const operations = [
  { node: 'writer', role: 'write', selector: allowed('Write records') },
  { node: 'contributor', role: 'submit', selector: denied('Write records') + allowed('Submit proposals') },
  { node: 'reader', role: 'read', selector: denied('Write records') + denied('Submit proposals') },
  { node: 'owner', direct: true, selector: allowed('Write records') + allowed('Manage grants') },
];

for (const operation of operations) {
  const node = session.nodes.find((row) => row.name === operation.node);
  if (!node?.home || !node.socket || !node.app_socket ||
      !path.resolve(node.home).startsWith(path.resolve(session.directory) + path.sep)) {
    throw new Error(`Missing generated local node ${operation.node}`);
  }
  await run('lastdb', ['dev', 'install', node.name, process.cwd()]);
  const env = { ...process.env, LASTDB_BROWSER_PORT: '7666', PORT: '7666' };
  // The direct launch proves LASTDB_HOME without touching the runner's default home.
  // Other launches obtain their selected app socket only from lastdb dev exec.
  for (const key of ['LASTDB_SOCKET', 'LASTDB_SOCKET_PATH', 'FOLDDB_SOCKET_PATH', 'LASTDB_APP']) delete env[key];
  if (operation.direct) env.LASTDB_HOME = node.home;
  const command = operation.direct ? './bin/lastdb-browser' : 'lastdb';
  const args = operation.direct ? ['--no-open'] :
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
    const response = await fetch('http://127.0.0.1:7666/db/health', { signal: AbortSignal.timeout(30_000) });
    const health = await response.json();
    const expectedSocket = operation.direct ? node.socket : node.app_socket;
    if (!response.ok || health.ok !== true || health.socket !== expectedSocket) {
      throw new Error(`${node.name} bridge did not use its ${operation.direct ? 'home owner' : 'selected app'} socket`);
    }
    const selector = '.col-databases .row' + allowed('Read records') + operation.selector +
      (operation.role ? `:has([aria-label="Node grant: ${operation.role}"])` : '');
    await run('npx', ['--yes', 'playwright@1.65.2', 'screenshot', '--browser', 'chromium',
      '--viewport-size', '1440,1000', '--timeout', '30000', '--wait-for-selector', selector,
      '--full-page', 'http://127.0.0.1:7666', path.join(output, `${node.name}.png`)]);
    console.log(`Rendered ${node.name}: actual role/permissions visible; ${operation.direct ? 'direct home' : 'app'} socket verified`);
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
console.log('All real Browser role renders passed; owned bridges stopped');
