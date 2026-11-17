import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const image = process.argv[2] ?? 'socialgym:test';
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
let container;
try {
  container = docker('run', '--detach', '--publish', '127.0.0.1::3000', image);
  const info = JSON.parse(docker('inspect', container))[0];
  const port = info.NetworkSettings.Ports['3000/tcp'][0].HostPort;
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(1000) });
      if (response.status === 200) { ready = true; break; }
    } catch { /* Wait for the actual container to become ready. */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(ready, 'Container must become ready within 30 attempts');
  const home = await fetch(base);
  assert.equal(home.status, 200, 'Homepage returns HTTP 200');
  assert.match(home.headers.get('content-type'), /text\/html/, 'Homepage is HTML');
  assert.match(await home.text(), /<h1>Hello world<\/h1>/, 'Homepage renders Hello world');
  const health = await fetch(`${base}/health`);
  assert.equal(await health.text(), 'ok\n', 'Health endpoint is operational');
  assert.equal((await fetch(`${base}/missing-page`)).status, 404, 'Unknown routes return 404');
  assert.notEqual(info.Config.User, 'root', 'Container is not configured as root');
  assert.ok(info.Config.User, 'Container declares a non-root user');
  console.log(`PASS: homepage, content type, health, unknown route and non-root user (${image})`);
} catch (error) {
  if (container) console.error(docker('logs', container));
  throw error;
} finally {
  if (container) docker('rm', '--force', container);
}
