import { test, expect } from '@playwright/test';

// Public checks run everywhere. The signed-in suite runs only against the
// isolated local Supabase stack from CI (E2E_AUTHENTICATED=1): users are
// created there with throwaway e-mails, so no real data or money is touched.

test('registration form rejects a weak password without creating an account', async ({ page }) => {
  await page.goto('/registro');
  await expect(page.getByLabel('Correo electrónico')).toBeVisible();
  let signupCalls = 0;
  await page.route('**/auth/v1/signup**', (route) => { signupCalls += 1; return route.abort(); });
  await page.getByLabel('Nombre completo').fill('Prueba E2E');
  await page.getByLabel('Teléfono').fill('3000000000');
  await page.getByLabel('Correo electrónico').fill(`e2e-weak-${Date.now()}@example.com`);
  await page.getByLabel('Contraseña', { exact: true }).fill('abc');
  await page.locator('form').getByRole('button').last().click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  expect(signupCalls).toBe(0);
});

test('client error reporting is off by default and never echoes data', async ({ request }) => {
  const response = await request.post('/api/observability/client-error', {
    data: { surface: 'dashboard', errorName: 'Error', digest: null, route: '/dashboard' },
  });
  expect([202, 400, 413, 429]).toContain(response.status());
  expect(response.headers()['cache-control']).toContain('no-store');
  const invalid = await request.post('/api/observability/client-error', {
    data: { surface: 'dashboard', errorName: 'Error', digest: null, route: '/dashboard', message: 'x@y.com' },
  });
  expect(await invalid.json()).toEqual({ accepted: false });
});

test.describe('Signed-in critical journeys (simulated session, isolated Supabase)', () => {
  test.skip(process.env.E2E_AUTHENTICATED !== '1', 'Requires the isolated local Supabase stack from CI.');

  test('a new user reaches wallet, investment, portfolio and KYC without error screens', async ({ page, request }) => {
    test.setTimeout(120_000);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
    expect(url).toBeTruthy();
    expect(key).toBeTruthy();
    const email = `e2e-journeys-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
    const password = 'E2E-Safe-Password!123';
    const created = await request.post(`${url}/auth/v1/admin/users`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      data: { email, password, email_confirm: true, user_metadata: { full_name: 'Journeys E2E' } },
    });
    expect(created.ok(), await created.text()).toBeTruthy();

    const serverErrors = [];
    page.on('response', (response) => {
      if (response.request().resourceType() === 'document' && response.status() >= 500) {
        serverErrors.push(`${response.status()} ${response.url()}`);
      }
    });

    await page.goto('/iniciar-sesion?next=/dashboard');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    const journeys = [
      { path: '/dashboard/wallet', heading: 'Tu cuenta CTG One' },
      { path: '/dashboard/invertir', heading: 'Invertir' },
      { path: '/dashboard/invertir/solicitudes', heading: null },
      { path: '/dashboard/portafolio', heading: null },
      { path: '/dashboard/kyc', heading: null },
      { path: '/dashboard/actividad', heading: null },
    ];
    for (const journey of journeys) {
      await page.goto(journey.path);
      await expect(page, journey.path).toHaveURL(new RegExp(`${journey.path.replace(/\//g, '\\/')}$`));
      await expect(page.getByRole('heading', { level: 1 }).first(), journey.path).toBeVisible();
      if (journey.heading) await expect(page.getByRole('heading', { name: journey.heading, level: 1 })).toBeVisible();
      await expect(page.getByText('No fue posible cargar'), journey.path).toHaveCount(0);
    }
    expect(serverErrors).toEqual([]);
  });

  test('a failing dashboard section shows the retry boundary and recovers', async ({ page, request }) => {
    test.setTimeout(60_000);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
    const email = `e2e-retry-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
    const password = 'E2E-Safe-Password!123';
    const created = await request.post(`${url}/auth/v1/admin/users`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      data: { email, password, email_confirm: true },
    });
    expect(created.ok(), await created.text()).toBeTruthy();
    await page.goto('/iniciar-sesion?next=/dashboard');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    let fail = true;
    await page.route('**/api/dashboard/financial', (route) => fail
      ? route.fulfill({ status: 503, json: { error: 'UNAVAILABLE' } })
      : route.continue());
    await page.reload();
    const notice = page.getByRole('alert').filter({ hasText: 'No pudimos cargar todos los datos de tu cuenta.' });
    await expect(notice).toBeVisible();
    fail = false;
    await notice.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.getByText('No pudimos cargar todos los datos de tu cuenta.')).toHaveCount(0);
  });
});
