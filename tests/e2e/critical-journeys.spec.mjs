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

  test('a new user reaches investment, portfolio, activity and KYC without error screens', async ({ page, request }) => {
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
    // Wait for the authenticated shell so the session cookie is persisted.
    await expect(page.getByRole('heading', { name: /Hola,/ })).toBeVisible();

    const journeys = [
      { path: '/dashboard/invertir', heading: 'Invertir' },
      { path: '/dashboard/invertir/solicitudes', heading: null },
      { path: '/dashboard/portafolio', heading: null },
      { path: '/dashboard/kyc', heading: null },
      { path: '/dashboard/actividad', heading: null },
      { path: '/dashboard/documentos', heading: null },
      { path: '/dashboard/historial', heading: null },
      { path: '/dashboard/notificaciones', heading: null },
      { path: '/dashboard/preferencias', heading: null },
      { path: '/dashboard/rewards', heading: null },
      { path: '/dashboard/transparencia', heading: null },
      { path: '/dashboard/participacion', heading: null },
      { path: '/dashboard/seguridad/cuenta', heading: null },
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

  test('Wallet journey by internal navigation, and the notice-email link opens the activity center', async ({ page, request }) => {
    test.setTimeout(120_000);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
    expect(url).toBeTruthy();
    expect(key).toBeTruthy();
    const email = `e2e-wallet-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
    const password = 'E2E-Safe-Password!123';
    const created = await request.post(`${url}/auth/v1/admin/users`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      data: { email, password, email_confirm: true, user_metadata: { full_name: 'Wallet E2E' } },
    });
    expect(created.ok(), await created.text()).toBeTruthy();

    const serverErrors = [];
    page.on('response', (response) => {
      if (response.request().resourceType() === 'document' && response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`);
    });

    await page.goto('/iniciar-sesion?next=/dashboard');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: /Hola,/ })).toBeVisible();

    // Internal navigation (client-side links), not page.goto: dashboard -> Wallet -> back to the Personal OS.
    await page.locator('a[href="/dashboard/wallet"]:visible').first().click();
    await expect(page).toHaveURL(/\/dashboard\/wallet$/);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(page.getByText('No fue posible cargar')).toHaveCount(0);
    await page.getByRole('button', { name: /Volver al Personal OS/ }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: /Hola,/ })).toBeVisible();

    // The link inside a notice email: opens the activity center on the requested area with an explanatory banner.
    await page.goto('/dashboard/actividad?origen=correo&area=invest');
    await expect(page.getByRole('heading', { name: 'Centro de actividad', level: 1 })).toBeVisible();
    await expect(page.locator('[data-testid="activity-from-email"]:visible').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Inversión', exact: true })).toHaveAttribute('aria-pressed', 'true');
    // An unknown area is ignored instead of breaking the page.
    await page.goto('/dashboard/actividad?origen=correo&area=__proto__');
    await expect(page.getByRole('button', { name: 'Todo', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(serverErrors).toEqual([]);
  });
});
