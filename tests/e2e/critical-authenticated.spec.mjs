import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

const runAuthenticatedSuite = process.env.E2E_AUTHENTICATED === '1';
const localSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const localSupabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const localSupabaseServiceRoleKey = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;

test.describe('CTG One authenticated critical journey', () => {
  test.skip(!runAuthenticatedSuite, 'Requires the isolated local Supabase stack from CI.');

  test('a web session ends with the browser and after being left unused', async ({ page, context }) => {
    const admin = createClient(localSupabaseUrl, localSupabaseServiceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const email = `e2e-session-${Date.now()}@example.com`;
    const password = 'E2E-Safe-Password!123';
    expect((await admin.auth.admin.createUser({ email, password, email_confirm: true })).error).toBeNull();

    await page.goto('/iniciar-sesion');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').first().fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole('heading', { name: /Hola,/ })).toBeVisible({ timeout: 15000 });

    // Cookies without expiry are discarded when the browser closes.
    const session = (await context.cookies()).filter(({ name }) => /^sb-.+-auth-token(\.\d+)?$|^ctg_session_seen$/.test(name));
    expect(session.length).toBeGreaterThan(1);
    expect(session.every(({ expires }) => expires === -1)).toBe(true);

    // An open tab left unused ends by itself and input cannot revive it.
    // Expire the browser cookie and dispatch the DOM activity event in one
    // task, so a pending HTTP response cannot refresh it between these steps.
    await page.evaluate(() => {
      document.cookie = 'ctg_session_seen=1; Path=/; SameSite=Lax';
      if (!document.cookie.split('; ').includes('ctg_session_seen=1')) {
        throw new Error('Expired session fixture was not set');
      }
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
    });
    await expect(page).toHaveURL(/\/iniciar-sesion/, { timeout: 15000 });
    expect((await context.cookies()).some(({ name }) => /^sb-.+-auth-token(\.\d+)?$/.test(name))).toBe(false);
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').first().fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // A restored tab whose session was left unused must sign in again.
    const origin = new URL(page.url()).origin;
    // Leave the app first: requests still in flight would record new activity.
    await page.goto('about:blank');
    await context.addCookies([{ name: 'ctg_session_seen', value: '1', url: origin }]);
    await page.goto(`${origin}/dashboard`);
    await expect(page).toHaveURL(/\/iniciar-sesion/);
    expect((await context.cookies()).some(({ name }) => /^sb-.+-auth-token(\.\d+)?$/.test(name))).toBe(false);
  });

  test('recovery link works in a new browser without a PKCE cookie and cannot be reused', async ({ page, browser }) => {
    const admin = createClient(localSupabaseUrl, localSupabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const email = `e2e-recovery-${Date.now()}@example.com`;
    const oldPassword = 'E2E-Old-Password!123';
    const newPassword = 'E2E-New-Password!456';
    const created = await admin.auth.admin.createUser({ email, password: oldPassword, email_confirm: true });
    expect(created.error).toBeNull();
    const generated = await admin.auth.admin.generateLink({ type: 'recovery', email });
    expect(generated.error).toBeNull();
    const tokenHash = generated.data.properties.hashed_token;
    expect(tokenHash).toBeTruthy();
    const link = `/recuperar-contrasena#token_hash=${encodeURIComponent(tokenHash)}`;

    // A scanner/GET must not consume the token; no login or proof yet.
    await page.goto(link);
    await expect(page.getByRole('heading', { name: 'Confirma la recuperación de tu cuenta' })).toBeVisible();
    await expect(page).toHaveURL(/\/recuperar-contrasena$/);
    const before = await page.request.get('/api/account/recovery');
    expect((await before.json()).valid).toBe(false);
    const context = await browser.newContext({ locale: 'es-CO', baseURL: page.url() });
    try {
      const freshPage = await context.newPage();
      await freshPage.goto(link);
      await freshPage.getByRole('button', { name: 'Continuar', exact: true }).click();
      await expect(freshPage).toHaveURL(/\/restablecer-contrasena$/);
      await expect(freshPage.getByRole('button', { name: 'Guardar nueva contraseña' })).toBeEnabled();
      await freshPage.getByLabel('Nueva contraseña', { exact: true }).fill(newPassword);
      await freshPage.getByLabel('Confirmar contraseña', { exact: true }).fill(newPassword);
      await freshPage.getByRole('button', { name: 'Guardar nueva contraseña' }).click();
      await expect(freshPage).toHaveURL(/password_reset=success/);
      // The used link cannot give the original (unverified) browser a proof.
      await page.getByRole('button', { name: 'Continuar', exact: true }).click();
      await expect(page.locator('form').getByRole('alert')).toContainText('No pudimos validar la recuperación');
      const after = await page.request.get('/api/account/recovery');
      expect((await after.json()).valid).toBe(false);
      const verifier = createClient(localSupabaseUrl, localSupabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      expect((await verifier.auth.signInWithPassword({ email, password: oldPassword })).error).not.toBeNull();
      expect((await verifier.auth.signInWithPassword({ email, password: newPassword })).error).toBeNull();
    } finally {
      await context.close();
    }
  });

  test('recovery OTP works without the browser that requested the reset', async ({ page }) => {
    const admin = createClient(localSupabaseUrl, localSupabaseServiceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const email = `e2e-recovery-otp-${Date.now()}@example.com`;
    expect((await admin.auth.admin.createUser({ email, password: 'E2E-Old-Password!123', email_confirm: true })).error).toBeNull();
    const generated = await admin.auth.admin.generateLink({ type: 'recovery', email });
    expect(generated.error).toBeNull();
    await page.goto('/recuperar-contrasena');
    await page.getByRole('button', { name: 'Ya tengo un código' }).click();
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Código de recuperación').fill(generated.data.properties.email_otp);
    await page.getByRole('button', { name: 'Validar código' }).click();
    await expect(page).toHaveURL(/\/restablecer-contrasena$/);
    await expect(page.getByRole('button', { name: 'Guardar nueva contraseña' })).toBeEnabled();
  });

  test('KYC survives a partial Storage failure and finalizes through the same resumable intake', async ({ page, request }) => {
    expect(localSupabaseUrl).toBeTruthy();
    expect(localSupabaseAnonKey).toBeTruthy();
    expect(localSupabaseServiceRoleKey).toBeTruthy();

    const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const email = `e2e-kyc-${unique}@example.com`;
    const password = 'E2E-Safe-Password!123';

    // Provision a confirmed identity through the service-role-only admin API of
    // the isolated local Supabase stack. The key never reaches the browser and
    // no production credential is involved. Registration UX has separate tests;
    // this journey is responsible for authenticated KYC recovery semantics.
    const createUser = await request.post(`${localSupabaseUrl}/auth/v1/admin/users`, {
      headers: {
        apikey: localSupabaseServiceRoleKey,
        Authorization: `Bearer ${localSupabaseServiceRoleKey}`,
        'Content-Type': 'application/json',
      },
      data: {
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: 'Critical E2E User', phone: '3001234567' },
      },
    });
    expect(createUser.ok(), await createUser.text()).toBeTruthy();

    await page.goto('/iniciar-sesion?next=/dashboard/kyc');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();

    await expect(page).toHaveURL(/\/dashboard\/kyc$/);
    await expect(page.getByRole('heading', { name: 'Verificación de identidad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Registrar documento' })).toBeVisible();

    await page.getByLabel('Cédula — lado frontal').setInputFiles({
      name: 'front.png',
      mimeType: 'image/png',
      buffer: Buffer.from('critical-e2e-front'),
    });
    await page.getByLabel('Cédula — lado posterior').setInputFiles({
      name: 'back.png',
      mimeType: 'image/png',
      buffer: Buffer.from('critical-e2e-back'),
    });

    await page.getByRole('checkbox', { name: /Autorizo el tratamiento/ }).check();

    let failBackUploadOnce = true;
    await page.route('**/storage/v1/object/kyc-documents/**', async (route) => {
      const url = decodeURIComponent(route.request().url());
      if (failBackUploadOnce && url.endsWith('/cedula_back')) {
        failBackUploadOnce = false;
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'E2E_TRANSIENT_STORAGE_FAILURE' }),
        });
        return;
      }
      await route.continue();
    });

    await page.getByRole('button', { name: 'Enviar para revisión' }).click();
    const retryError = page.locator('p.accountError[role="alert"]');
    await expect(retryError).toContainText('Puedes volver a intentar');
    expect(failBackUploadOnce).toBe(false);
    await expect(page.getByRole('heading', { name: 'Registrar documento' })).toBeVisible();

    // The second click must reuse the original unfinished submission. The
    // already-durable front object may return 409; the client treats that as a
    // resumable state and the RPC registration remains idempotent.
    await page.getByRole('button', { name: 'Enviar para revisión' }).click();
    await expect(page.getByText('Verificación en revisión')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Registrar documento' })).toHaveCount(0);

    await page.reload();
    await expect(page).toHaveURL(/\/dashboard\/kyc$/);
    await expect(page.getByText('Verificación en revisión')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Registrar documento' })).toHaveCount(0);
  });
});
