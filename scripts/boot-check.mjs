/* eslint-disable no-console, no-undef -- CLI script */
// Boots the COMPILED server (dist/server.js) as a real process and verifies health + clean SIGTERM shutdown.
// Needs a reachable MongoDB (MONGODB_URI). Without one it exits 2 (NOT a pass).
// Offline mode (--import-only): imports every compiled module to catch ESM/CJS interop crashes (F-1). Does not prove DB boot.
import { spawn } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const dist = resolve('dist');
function walk(d) { return readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : []; }); }

if (process.argv.includes('--import-only')) {
  const skip = ['server.js', join('scripts', '')];
  let bad = 0;
  for (const f of walk(dist)) {
    if (skip.some((s) => f.includes(s))) continue;
    try { await import(pathToFileURL(f).href); } catch (e) { bad++; console.error('IMPORT FAIL', f, e.message); }
  }
  if (bad) process.exit(1);
  console.log('IMPORT-ONLY CHECK: all compiled modules import');
  process.exit(0);
}

if (!process.env.MONGODB_URI) { console.error('BOOT CHECK NOT RUN: MONGODB_URI not set'); process.exit(2); }
const port = process.env.PORT ?? '5099';
const env = {
  NODE_ENV: 'test', PORT: port,
  SERVER_PUBLIC_URL: `http://localhost:${port}`, CLIENT_URL: 'http://localhost:3000', CORS_ORIGINS: 'http://localhost:3000',
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? 'boot-check-only-secret-not-for-real-use-0123456789',
  MONGODB_DB: process.env.MONGODB_DB ?? 'krishihaat_bootcheck', ...process.env,
};
const child = spawn('node', ['dist/server.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let out = ''; child.stdout.on('data', (d) => (out += d)); child.stderr.on('data', (d) => (out += d));
let exited = null; child.on('exit', (c, s) => (exited = { c, s }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = false;
for (let i = 0; i < 60 && !exited; i++) {
  try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) { ok = true; break; } } catch { /* not up yet */ }
  await sleep(500);
}
if (!ok) { console.error('BOOT FAILED\n' + out); child.kill('SIGKILL'); process.exit(1); }
child.kill('SIGTERM');
for (let i = 0; i < 40 && !exited; i++) await sleep(250);
if (!exited || exited.c !== 0) { console.error('UNCLEAN SHUTDOWN', exited, out); child.kill('SIGKILL'); process.exit(1); }
console.log('BOOT CHECK OK: health 200, SIGTERM exit code 0');
