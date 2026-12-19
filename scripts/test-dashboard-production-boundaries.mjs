import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyDashboard } from './verify-dashboard-production-boundaries.mjs';

const json = (body, status = 401, cache = 'private, no-store') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': cache } });

test('dashboard canary accepts only protected anonymous responses', async () => {
  const results = await verifyDashboard('https://example.com', async url =>
    url.pathname === '/dashboard'
      ? new Response(null, { status: 307, headers: { location: '/iniciar-sesion?next=/dashboard' } })
      : json({ error: 'UNAUTHENTICATED' }));
  assert.ok(results.every(result => result.pass));
});

test('dashboard canary rejects foreign redirects, exposed data and cacheable responses', async () => {
  const results = await verifyDashboard('https://example.com', async url =>
    url.pathname === '/dashboard'
      ? new Response(null, { status: 307, headers: { location: 'https://other.example/iniciar-sesion?next=/dashboard' } })
      : json({ error: 'UNAUTHENTICATED', ownerId: 'unexpected' }, 401, 'public'));
  assert.ok(results.every(result => !result.pass));
});

test('network errors fail closed and insecure origins are rejected', async () => {
  assert.ok((await verifyDashboard('https://example.com', async () => { throw new Error('offline'); })).every(result => !result.pass));
  await assert.rejects(verifyDashboard('http://example.com'));
});
