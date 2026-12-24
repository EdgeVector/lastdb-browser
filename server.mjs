#!/usr/bin/env node
// LastDB Browser — HTTP bridge powered by `@lastdb/app-sdk`.
//
// Browsers cannot speak to a Unix socket directly, so this process forwards
// read-only UI requests through `@lastdb/app-sdk` (`client.databases` and
// `client.read`). There is no route to `client.write` or any mutation path.

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  AppApiError,
  NodeVersionError,
  TransportError,
  connectApp,
  resolveSocketPath as resolveNodeSocketPath,
} from '@lastdb/app-sdk';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));

if (process.argv.includes('--version') || process.argv.includes('-V')) {
  console.log(`lastdb-browser ${pkg.version}`);
  process.exit(0);
}

function expandHome(raw) {
  if (raw === '~') return os.homedir();
  if (raw.startsWith('~/')) return path.join(os.homedir(), raw.slice(2));
  return raw;
}

// The launcher's app socket (LASTDB_SOCKET_PATH) wins, so launched reads keep
// their app context; then an explicit LASTDB_SOCKET; then the SDK rule (the
// owner socket in LASTDB_HOME, else ~/.lastdb).
function resolveSocketPath() {
  const explicitSocket = process.env.LASTDB_SOCKET?.trim();
  if (explicitSocket && !process.env.LASTDB_SOCKET_PATH?.trim()) return expandHome(explicitSocket);
  return resolveNodeSocketPath();
}

const SOCKET = resolveSocketPath();
const PORT = Number(process.env.LASTDB_BROWSER_PORT || process.env.PORT || 7666);
const HOST = '127.0.0.1';
const CLIENT_ID = 'lastdb-browser';
const DIST = path.join(__dirname, 'dist');

// ---------------------------------------------------------------------------
// LastDB SDK client
// ---------------------------------------------------------------------------

let cachedClient = null;
let cachedSocket = null;

function getClient() {
  const socketPath = resolveSocketPath();
  if (cachedClient && cachedSocket === socketPath) return cachedClient;
  const client = connectApp({
    appId: CLIENT_ID,
    socketPath,
    timeoutMs: 60_000,
  });
  cachedClient = client;
  cachedSocket = socketPath;
  return client;
}

// One `GET /app/v6/version` per client: the SDK speaks exactly one app API version,
// so a node that serves another one is refused in plain words before any read.
let versionChecked = null;

async function getReadyClient() {
  const client = getClient();
  if (!versionChecked || versionChecked.client !== client) {
    versionChecked = { client, reply: client.checkVersion() };
  }
  const check = versionChecked;
  try {
    await check.reply;
  } catch (err) {
    if (versionChecked === check) versionChecked = null;
    throw err;
  }
  return client;
}

function maybeResetClient(err) {
  if (err instanceof TransportError) {
    cachedClient = null;
    cachedSocket = null;
    versionChecked = null;
  }
}

function formatError(err, fallback = 'node request failed') {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  if (err instanceof NodeVersionError) {
    return `This LastDB Browser needs a LastDB that serves app API ${err.expected}. This node (${err.build}) serves app API ${err.reported}.`;
  }
  if (err instanceof AppApiError) {
    return err.code ? `${err.message} (${err.code})` : err.message;
  }
  if (typeof err === 'object') {
    const msg = err.message || fallback;
    return err.code ? `${msg} (${err.code})` : msg;
  }
  return fallback;
}

// ---------------------------------------------------------------------------
// source files
// ---------------------------------------------------------------------------
//
// Field values come out of the database and are treated as untrusted input:
// never interpolated into a shell, and checked against disk before offering
// Open or Reveal.

/**
 * Extensions that Open may hand to macOS: types that are displayed or played.
 * Everything else gets Reveal only.
 */
const DISPLAY_SUFFIXES = new Set([
  '.txt', '.md', '.markdown', '.log', '.csv', '.tsv', '.json', '.yaml', '.yml', '.toml',
  '.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.heic', '.tif', '.tiff', '.bmp',
  '.mp3', '.m4a', '.aac', '.wav', '.flac', '.mp4', '.m4v', '.mov', '.webm',
]);

/**
 * The file Open would launch, or null when it must not. `open` follows links, so
 * the type and mode checks apply to the link target.
 */
async function openTarget(resolved) {
  const target = await fsp.realpath(resolved);
  const st = await fsp.stat(target);
  if (!st.isFile() || (st.mode & 0o111) !== 0) return null;
  return DISPLAY_SUFFIXES.has(path.extname(target).toLowerCase()) ? target : null;
}

function pathLike(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 4096 || /[\n\r\0]/.test(trimmed)) return null;
  if (!trimmed.startsWith('/') && !trimmed.startsWith('~/') && !trimmed.startsWith('file://')) {
    return null;
  }
  return trimmed;
}

function resolveSourcePath(raw) {
  const candidate = pathLike(raw);
  if (!candidate) return null;
  let out = candidate;
  if (out.startsWith('file://')) {
    try {
      out = fileURLToPath(out);
    } catch {
      return null;
    }
  }
  if (out.startsWith('~/')) out = path.join(os.homedir(), out.slice(2));
  return path.resolve(out);
}

async function statSourceFile(raw) {
  const resolved = resolveSourcePath(raw);
  if (!resolved) return { ok: true, exists: false, reason: 'not a path' };
  try {
    const st = await fsp.stat(resolved);
    return {
      ok: true,
      exists: true,
      resolved,
      is_file: st.isFile(),
      is_dir: st.isDirectory(),
      size: st.size,
      openable: (await openTarget(resolved)) !== null,
    };
  } catch {
    return { ok: true, exists: false, resolved, reason: 'no such file' };
  }
}

async function openSourceFile(raw, reveal) {
  const info = await statSourceFile(raw);
  if (!info.exists) return { ok: false, error: info.reason || 'no such file' };
  const target = reveal ? info.resolved : await openTarget(info.resolved);
  if (!target) {
    return {
      ok: false,
      error: 'Open is limited to display file types that are not executable — use Reveal instead',
    };
  }
  if (process.platform !== 'darwin') {
    return { ok: false, error: `opening files is macOS-only (platform: ${process.platform})` };
  }
  const args = reveal ? ['-R', target] : [target];
  return new Promise((resolve) => {
    execFile('open', args, (err) => {
      if (err) resolve({ ok: false, error: err.message });
      else resolve({ ok: true, resolved: info.resolved, revealed: reveal === true });
    });
  });
}

// ---------------------------------------------------------------------------
// http plumbing
// ---------------------------------------------------------------------------

const MAX_JSON_BODY_BYTES = 64 * 1024;
const DEV_ORIGIN = process.env.LASTDB_BROWSER_ALLOW_DEV_ORIGIN === '1';
const TRUSTED_HOSTS = new Set();
const TRUSTED_ORIGINS = new Set();

// Filled once the listen port is known.
function trustPort(port) {
  for (const host of [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]) {
    TRUSTED_HOSTS.add(host);
    TRUSTED_ORIGINS.add(`http://${host}`);
  }
}
if (DEV_ORIGIN) trustPort(7667);

function isTrustedHost(req) {
  const host = (req.headers.host || '').trim().toLowerCase();
  return TRUSTED_HOSTS.has(host);
}

function checkBridgeBoundary(req, { requireOrigin = false } = {}) {
  if (!isTrustedHost(req)) {
    return { status: 403, error: 'untrusted Host header' };
  }
  if (req.method === 'OPTIONS') {
    return { status: 403, error: 'cross-origin preflight refused' };
  }
  const secFetchSite = (req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin') {
    if (!(req.method === 'GET' && secFetchSite === 'none')) {
      return { status: 403, error: `cross-origin request refused (${secFetchSite})` };
    }
  }
  const origin = (req.headers.origin || '').trim().toLowerCase();
  if (requireOrigin && !origin) {
    return { status: 403, error: 'Origin header required' };
  }
  if (origin && !TRUSTED_ORIGINS.has(origin)) {
    return { status: 403, error: 'untrusted Origin header' };
  }
  if (req.method === 'POST') {
    const contentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (contentType !== 'application/json') {
      return { status: 415, error: 'Content-Type must be application/json' };
    }
  }
  return null;
}

function sendJson(res, status, value, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

function readBody(req, maxBytes = MAX_JSON_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;
    req.on('data', (c) => {
      if (tooLarge) return;
      total += c.length;
      if (total > maxBytes) {
        tooLarge = true;
        const err = new Error('request body too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!tooLarge) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

const ALLOWED_READ_KEYS = new Set([
  'kind',
  'database',
  'schema',
  'keys_only',
  'limit',
  'cursor',
  'key',
  'range',
  'via',
]);

function sanitizeReadItem(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('read body must be a JSON object');
  }
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!ALLOWED_READ_KEYS.has(k)) {
      throw new Error(`unsupported read field: ${k}`);
    }
    if (v !== undefined && v !== null) {
      out[k] = v;
    }
  }
  if (!['key', 'range', 'key_list'].includes(out.kind)) throw new Error('read kind is required');
  if (typeof out.schema !== 'string' || !out.schema.trim()) {
    throw new Error('schema is required');
  }
  return out;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
};

async function serveStatic(req, res, pathname) {
  if (!fs.existsSync(DIST)) {
    sendJson(res, 503, {
      ok: false,
      error: 'UI not built. Run `npm run build`, or use `npm run dev` for the Vite dev server.',
    });
    return;
  }
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  let file = path.join(DIST, rel);
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(DIST, 'index.html');
  }
  const body = await fsp.readFile(file);
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
    'Content-Length': body.length,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "frame-ancestors 'none'",
  });
  res.end(body);
}

// ---------------------------------------------------------------------------
// routes
// ---------------------------------------------------------------------------

const server = http.createServer(async (req, res) => {
  if (!isTrustedHost(req)) {
    sendJson(res, 403, { ok: false, status: 403, error: 'untrusted Host header' });
    return;
  }

  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const p = url.pathname;

  if (p.startsWith('/db/')) {
    const block = checkBridgeBoundary(req, { requireOrigin: p === '/db/file/open' });
    if (block) {
      sendJson(res, block.status, { ok: false, status: block.status, error: block.error });
      return;
    }
  }

  try {
    // --- which bridge this is (no node call; used by a second launch) ------
    if (p === '/db/instance') {
      sendJson(res, 200, { app: CLIENT_ID, version: pkg.version, socket: SOCKET });
      return;
    }

    // --- bridge & node health ----------------------------------------------
    if (p === '/db/health') {
      const sock = resolveSocketPath();
      const socketExists = fs.existsSync(sock);
      let nodeOk = false;
      let nodeMs = null;
      let refusal = null;
      if (socketExists) {
        const started = Date.now();
        try {
          const client = await getReadyClient();
          await client.databasesListAction({ action: 'list' });
          nodeOk = true;
          nodeMs = Date.now() - started;
        } catch (err) {
          maybeResetClient(err);
          nodeOk = false;
          if (err instanceof NodeVersionError) refusal = formatError(err);
        }
      }
      sendJson(res, 200, {
        ok: nodeOk,
        socket: sock,
        socket_exists: socketExists,
        node_ms: nodeMs,
        ...(refusal ? { refusal } : {}),
      });
      return;
    }

    // --- Level 1: databases on the node ------------------------------------
    if (p === '/db/databases' && req.method === 'GET') {
      const started = Date.now();
      try {
        const client = await getReadyClient();
        const data = await client.databasesListAction({ action: 'list' });
        const ms = Date.now() - started;
        const bytes = Buffer.byteLength(JSON.stringify(data));
        sendJson(res, 200, { ok: true, status: 200, ms, bytes, data });
      } catch (err) {
        maybeResetClient(err);
        const status = err instanceof AppApiError ? err.status : 503;
        sendJson(res, 200, {
          ok: false,
          status,
          ms: Date.now() - started,
          error: formatError(err),
        });
      }
      return;
    }

    // --- Level 1b: signed grants, relays & stream heads for one database ---
    if (p === '/db/grants' && req.method === 'GET') {
      const database = url.searchParams.get('database');
      const db = database && database.trim() ? database.trim() : undefined;
      const selector = db ? { database: db } : {};
      const started = Date.now();
      try {
        const client = await getReadyClient();
        const [grantsRes, relaysRes, headsRes] = await Promise.allSettled([
          client.databasesGrantsAction({ action: 'grants', ...selector }),
          client.databasesRelaysAction({ action: 'relays', ...selector }),
          client.databasesHeadsAction({ action: 'heads', ...selector }),
        ]);

        if (grantsRes.status === 'rejected') {
          const err = grantsRes.reason;
          maybeResetClient(err);
          if (err instanceof AppApiError && err.code === 'no_cloud_account') {
            const data = {
              cloud_connected: false,
              cloud_note: formatError(err),
              grants: null,
              relays: null,
              heads: null,
            };
            const ms = Date.now() - started;
            const bytes = Buffer.byteLength(JSON.stringify(data));
            sendJson(res, 200, {
              ok: true,
              status: 200,
              ms,
              bytes,
              database: db ?? null,
              data,
            });
            return;
          }
          throw err;
        }

        const data = {
          cloud_connected: true,
          grants: grantsRes.value,
          relays: relaysRes.status === 'fulfilled' ? relaysRes.value : null,
          heads: headsRes.status === 'fulfilled' ? headsRes.value : null,
        };
        const ms = Date.now() - started;
        const bytes = Buffer.byteLength(JSON.stringify(data));
        sendJson(res, 200, {
          ok: true,
          status: 200,
          ms,
          bytes,
          database: db ?? null,
          data,
        });
      } catch (err) {
        maybeResetClient(err);
        const status = err instanceof AppApiError ? err.status : 503;
        sendJson(res, 200, {
          ok: false,
          status,
          ms: Date.now() - started,
          error: formatError(err),
        });
      }
      return;
    }

    // --- Level 2: schemas on one database ----------------------------------
    if (p === '/db/schemas' && req.method === 'GET') {
      const database = url.searchParams.get('database');
      const db = database && database.trim() ? database.trim() : undefined;
      const started = Date.now();
      try {
        const client = await getReadyClient();
        const reqBody = { action: 'schemas', include_full: true };
        if (db) reqBody.database = db;
        const reply = await client.databasesSchemasAction(reqBody);
        const rawSchemas = Array.isArray(reply.schemas) ? reply.schemas : [];

        // Probe 1 key per schema in one `client.read` (the SDK splits the list
        // at the per-request limit) so registered schemas with zero keys are
        // marked `has_data: false` in O(1) per schema without counting records.
        const schemas = rawSchemas.map((s) => ({ ...s }));
        if (schemas.length > 0) {
          const { results: probeResults } = await client.read({
            reads: schemas.map((s) => ({
              ...(db ? { database: db } : {}),
              schema: s.name,
              kind: 'key_list',
              limit: 1,
            })),
          });
          schemas.forEach((s, idx) => {
            const item = probeResults[idx];
            if (item?.kind === 'keys' && Array.isArray(item.keys)) {
              s.has_data = item.keys.length > 0;
            }
          });
        }

        const data = { ...reply, schemas };
        const ms = Date.now() - started;
        const bytes = Buffer.byteLength(JSON.stringify(data));
        sendJson(res, 200, {
          ok: true,
          status: 200,
          ms,
          bytes,
          database: db ?? null,
          data,
        });
      } catch (err) {
        maybeResetClient(err);
        const status = err instanceof AppApiError ? err.status : 503;
        sendJson(res, 200, {
          ok: false,
          status,
          ms: Date.now() - started,
          error: formatError(err),
        });
      }
      return;
    }

    // --- Levels 3 & 4: keys and records via `client.read` ------------------
    if (p === '/db/read' && req.method === 'POST') {
      const rawBody = await readBody(req);
      let parsedBody;
      try {
        parsedBody = JSON.parse(rawBody);
      } catch {
        sendJson(res, 200, { ok: false, status: 400, error: 'invalid JSON body' });
        return;
      }
      let item;
      try {
        item = sanitizeReadItem(parsedBody);
      } catch (err) {
        sendJson(res, 200, { ok: false, status: 400, error: err.message });
        return;
      }
      const started = Date.now();
      try {
        const client = await getReadyClient();
        const {
          results: [first],
        } = await client.read({ reads: [item] });
        const ms = Date.now() - started;
        const bytes = Buffer.byteLength(JSON.stringify(first ?? null));
        if (!first) {
          sendJson(res, 200, {
            ok: false,
            status: 500,
            ms,
            bytes,
            error: 'SDK read returned no result item',
          });
          return;
        }
        if (first.kind === 'error') {
          sendJson(res, 200, {
            ok: false,
            status: 400,
            ms,
            bytes,
            error: formatError(first.error, 'read failed'),
          });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          status: 200,
          ms,
          bytes,
          data: first,
        });
      } catch (err) {
        maybeResetClient(err);
        const status = err instanceof AppApiError ? err.status : 503;
        sendJson(res, 200, {
          ok: false,
          status,
          ms: Date.now() - started,
          error: formatError(err),
        });
      }
      return;
    }

    // --- source file: does this path exist on disk? ------------------------
    if (p === '/db/file') {
      sendJson(res, 200, await statSourceFile(url.searchParams.get('path')));
      return;
    }

    // --- source file: hand it to the OS ------------------------------------
    if (p === '/db/file/open' && req.method === 'POST') {
      const body = await readBody(req);
      let parsed = {};
      try {
        parsed = JSON.parse(body);
      } catch {
        sendJson(res, 200, { ok: false, error: 'invalid body' });
        return;
      }
      sendJson(res, 200, await openSourceFile(parsed.path, parsed.reveal === true));
      return;
    }

    if (p.startsWith('/db/')) {
      sendJson(res, 404, { ok: false, error: `no bridge route for ${p}` });
      return;
    }

    await serveStatic(req, res, p);
  } catch (err) {
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
    sendJson(res, status, { ok: false, status, error: err.message });
  }
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// ---------------------------------------------------------------------------
// startup
// ---------------------------------------------------------------------------

/** The preferred port, the ten after it, then any free one (0). */
const PORT_CANDIDATES = DEV_ORIGIN
  ? [PORT] // Vite proxies to this port only, and uses the next one itself.
  : [...Array.from({ length: 11 }, (_, i) => PORT + i).filter((port) => port <= 65535), 0];

function listen(port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(server.address().port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, HOST);
  });
}

/** What the server on a busy port says it is, or null. */
function instanceAt(port) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: HOST, port, path: '/db/instance', agent: false, signal: AbortSignal.timeout(1000) },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > MAX_JSON_BODY_BYTES) req.destroy();
        });
        res.on('error', () => resolve(null));
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch {
            resolve(null);
          }
        });
      },
    );
    req.on('error', () => resolve(null));
    req.on('close', () => setImmediate(resolve, null));
  });
}

function openBrowser(port) {
  if (!process.argv.includes('--open')) return;
  execFile('open', [`http://${HOST}:${port}`], () => {});
}

async function start() {
  for (const candidate of PORT_CANDIDATES) {
    let port;
    try {
      port = await listen(candidate);
    } catch (err) {
      if (err.code !== 'EADDRINUSE' || DEV_ORIGIN) throw err;
      const other = await instanceAt(candidate);
      if (other?.app === CLIENT_ID && other.version === pkg.version && other.socket === SOCKET) {
        console.log(`[bridge] already running on http://${HOST}:${candidate} for ${SOCKET}`);
        openBrowser(candidate);
        return;
      }
      continue;
    }
    trustPort(port);
    if (port !== PORT) console.log(`[bridge] port ${PORT} is in use; using ${port}`);
    console.log(`[bridge] LastDB Browser bridge on http://${HOST}:${port}`);
    console.log(`[bridge] socket: ${SOCKET}`);
    if (!fs.existsSync(SOCKET)) {
      console.warn('[bridge] WARNING: socket not found — is the LastDB node running?');
    }
    openBrowser(port);
    return;
  }
  throw new Error('no free loopback port');
}

start().catch((err) => {
  console.error(`[bridge] could not start: ${err.message}`);
  process.exit(1);
});
