import { pathToFileURL } from 'node:url';

export async function verifyDashboard(origin, fetcher = fetch, timeoutMs = 10000) {
  const base = new URL(origin);
  if (base.protocol !== 'https:' || base.username || base.password) throw new Error('HTTPS origin required');
  const results = [];
  for (const path of ['/dashboard', '/api/dashboard/security', '/api/dashboard/financial']) {
    try {
      const response = await fetcher(new URL(path, base.origin), {
        method: 'GET', redirect: 'manual', cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache', 'User-Agent': 'ctg-dashboard-canary/1.0' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const checks = [];
      if (path === '/dashboard') {
        const location = response.headers.get('location');
        const target = location ? new URL(location, base.origin) : null;
        checks.push([301, 302, 303, 307, 308].includes(response.status) &&
          target?.origin === base.origin && target.pathname === '/iniciar-sesion' &&
          target.searchParams.get('next') === '/dashboard');
      } else {
        checks.push(response.status === 401);
        checks.push(/no-store/i.test(response.headers.get('cache-control') ?? ''));
        checks.push((response.headers.get('content-type') ?? '').toLowerCase().includes('application/json'));
        const body = await response.json();
        checks.push(body?.error === 'UNAUTHENTICATED' && Object.keys(body).length === 1);
      }
      results.push({ path, status: response.status, pass: checks.every(Boolean) });
    } catch {
      results.push({ path, pass: false, error: 'request_or_contract_error' });
    }
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const results = await verifyDashboard(new URL(process.env.HEALTH_URL ?? 'https://ctgone.com/api/health').origin);
  const pass = results.every(result => result.pass);
  console.log(JSON.stringify({ result: pass ? 'PASS' : 'FAIL', results }, null, 2));
  if (!pass) process.exitCode = 1;
}
