import { test, expect } from '@playwright/test';

// Alta con confirmación por correo, de punta a punta, contra el Supabase local aislado de CI.
// El buzón es el servidor de correo de prueba (Mailpit) de esa pila: nada sale a internet ni toca datos reales.
const MAILBOX = process.env.E2E_MAILPIT_URL || 'http://127.0.0.1:54324';

async function waitForConfirmationLink(request, email) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const found = await request.get(`${MAILBOX}/api/v1/search`, { params: { query: `to:${email}` } });
    if (found.ok()) {
      const { messages = [] } = await found.json();
      if (messages.length > 0) {
        const message = await (await request.get(`${MAILBOX}/api/v1/message/${messages[0].ID}`)).json();
        const body = `${message.HTML ?? ''} ${message.Text ?? ''}`;
        const link = /https?:\/\/[^\s"'<>]+\/auth\/v1\/verify\?[^\s"'<>]+/.exec(body);
        if (link) return link[0].replace(/&amp;/g, '&');
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('No llegó el correo de confirmación al buzón simulado.');
}

test.describe('Alta con confirmación por correo (buzón simulado, Supabase aislado)', () => {
  test.skip(process.env.E2E_AUTHENTICATED !== '1', 'Requires the isolated local Supabase stack from CI.');

  test('un registro nuevo no entra hasta confirmar el correo y luego llega al dashboard', async ({ page, request }) => {
    test.setTimeout(120_000);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    expect(url).toBeTruthy();
    expect(anon).toBeTruthy();
    const email = `e2e-signup-${Date.now()}-${Math.random().toString(16).slice(2, 8)}@example.com`;
    const password = 'E2E-Safe-Password!123';
    const signIn = () => request.post(`${url}/auth/v1/token?grant_type=password`, { headers: { apikey: anon }, data: { email, password } });

    await page.goto('/registro');
    await page.getByLabel('Nombre completo').fill('Alta E2E');
    await page.getByLabel('Teléfono').fill('3000000000');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña', { exact: true }).fill(password);
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByText(email)).toBeVisible();

    // Sin confirmar, la contraseña no abre sesión.
    const before = await signIn();
    expect(before.status()).toBe(400);
    expect((await before.json()).error_code).toBe('email_not_confirmed');

    // Se abre el enlace del correo en el mismo navegador (conserva el verificador PKCE del registro).
    const link = await waitForConfirmationLink(request, email);
    await page.goto(link);
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
    expect(page.url()).not.toContain('error=');

    // Ya confirmado, la contraseña sí abre sesión.
    expect((await signIn()).ok()).toBeTruthy();
  });
});
