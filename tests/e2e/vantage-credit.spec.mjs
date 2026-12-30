import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

// This suite is confined to the disposable Supabase job. Never call the lender or send actual email.
const url = 'http://127.0.0.1:54321';
const origin = 'http://127.0.0.1:3000';
const api = '/api/credit/vantage';
const actor = '4a000000-0000-4000-8000-000000000204';
const enabled = process.env.E2E_AUTHENTICATED === '1' &&
  process.env.CTG_FINANCIAL_TEST_TARGET === 'local-ephemeral-supabase';
test.skip(!enabled, 'Requires disposable Supabase and local Next.js.');

function sql(input, vars = {}) {
  if (!enabled || process.env.NEXT_PUBLIC_SUPABASE_URL !== url) throw new Error('Local fixture required');
  const args = Object.entries({ actor, ...vars }).flatMap(([k, v]) => ['-v', k + '=' + v]);
  return execFileSync('psql', ['postgresql://postgres:postgres@127.0.0.1:54322/postgres',
    '-XAtq', '-v', 'ON_ERROR_STOP=1', ...args], { input, encoding: 'utf8' }).trim();
}

let service;
test.beforeAll(async ({ baseURL }) => {
  expect(baseURL).toBe(origin);
  expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe(url);
  service = createClient(url, process.env.E2E_SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  sql(`
    begin;
    insert into auth.users(id,email) values (:'actor','credit-admin@example.test') on conflict (id) do nothing;
    insert into public.profiles(id,email) values (:'actor','credit-admin@example.test') on conflict (id) do nothing;
    update public.profiles set role='admin' where id=:'actor';
    insert into private.ctg_superadmin_owner(singleton,user_id) values (true,:'actor') on conflict do nothing;
    insert into public.investment_participant_profiles(user_id,investment_role) values (:'actor','SUPER_ADMIN')
      on conflict (user_id) do update set investment_role='SUPER_ADMIN';
    set local request.jwt.claim.role = 'service_role';
    select public.vantage_credit_set_settings_server(:'actor', true, 'Isolated Vantage fixture');
    commit;
  `);
  for (const table of ['vantage_credit_settings', 'vantage_credit_requests', 'vantage_credit_documents']) {
    const { error } = await service.from(table).select('id').limit(1);
    expect(error, table + ' unavailable to the application server').toBeNull();
  }
  console.log('Local profile read access', sql(`select r,has_column_privilege(r,'public.profiles','kyc_status','select')
    from unnest(array['authenticated','service_role']) r;`));
});

for (const profile of ['pensionado', 'docente']) {
  test('Vantage · ' + profile + ' · KYC, five files, consent, receipt and status', async ({ page }) => {
    test.setTimeout(100_000);
    const teacher = profile === 'docente';
    if (teacher) await page.setViewportSize({ width: 390, height: 844 });
    const email = 'credit-' + randomUUID() + '@example.com';
    const password = 'Ejemplo!' + randomUUID() + 'Aa1';
    const user = await service.auth.admin.createUser({ email, password, email_confirm: true });
    expect(user.error).toBeNull();
    const uid = user.data.user.id;
    page.on('response', async response => {
      if (response.url().startsWith(origin + api) && !response.ok()) {
        const result = await response.json().catch(() => null);
        console.log('Credit API', response.request().method(), response.status(), result?.error ?? 'no response body');
      }
    });
    await page.goto('/iniciar-sesion?next=/dashboard/creditos');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').first().fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/dashboard\/creditos$/, { timeout: 15000 });
    const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Solicitar mi estudio de crédito' }) }).last();
    const files = panel.locator('input[type=file]');
    await expect(panel.getByText('Primero verifica tu identidad')).toBeVisible();
    await expect(files).toHaveCount(0);
    // The identity verification journey is covered separately. Here we test the KYC gate.
    expect(sql("update public.profiles set kyc_status='verified' where id=:'uid' returning kyc_status;", { uid })).toBe('verified');
    await page.route('**/api/credit/vantage', route => route.fulfill({ status: 503, json: { error: 'UNAVAILABLE' } }), { times: 1 });
    await page.reload();
    await page.getByRole('button', { name: 'Reintentar consulta' }).click();
    await panel.getByLabel(/Nombre completo/).fill('Cliente de Prueba');
    await panel.locator('select').first().selectOption(profile);
    await panel.locator('select').nth(1).selectOption(teacher ? 'Antioquia' : 'Colpensiones');
    const answer = (name, option) => panel.getByRole('group', { name }).getByRole('button', { name: option, exact: true }).click();
    if (teacher) await answer(/Nombrado por concurso/, 'Sí');
    await answer(/Tienes embargos/, 'No');
    await answer(/Créditos con otras entidades/, teacher ? 'Sí' : 'No');
    await panel.getByLabel(/Monto a estudiar/).fill('2500000');
    await panel.getByLabel(/Celular de contacto/).fill('3000000000');
    const preview = panel.getByRole('button', { name: 'Revisar consentimiento' });
    await expect(files).toHaveCount(5);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
    for (let i = 0; i < 5; i++) {
      await expect(preview).toBeDisabled();
      await files.nth(i).setInputFiles({ name: 'ensayo–' + i + '.png', mimeType: 'image/png', buffer: png });
      await expect(panel.getByText('· ' + (i + 1) + ' de 5 cargados')).toBeVisible();
    }
    await answer(/Tienes embargos/, 'Sí');
    await expect(preview).toBeDisabled();
    await answer(/Tienes embargos/, 'No');
    await preview.click();
    await expect(panel.locator('pre')).toContainText('VANTAGE-CONSENT-v2');
    const consent = await panel.locator('pre').textContent();
    const submit = panel.getByRole('button', { name: 'Enviar solicitud' });
    await expect(submit).toBeDisabled();
    await panel.getByRole('checkbox').check();
    let sent;
    if (teacher) {
      await page.route('**/api/credit/vantage', route => {
        sent = route.request().postDataJSON();
        return route.abort('failed');
      }, { times: 1 });
      await submit.click();
      await expect(panel.getByText(/Se interrumpió la conexión/)).toBeVisible();
    }
    const receipt = page.waitForResponse(r => r.url() === origin + api && r.request().method() === 'POST');
    await submit.click();
    const response = await receipt;
    expect(response.status()).toBe(201);
    const body = response.request().postDataJSON();
    if (teacher) expect(body.idempotencyKey).toBe(sent.idempotencyKey);
    const id = (await response.json()).result.id;
    await expect(panel.getByText('Solicitud ' + id.slice(0, 8).toUpperCase())).toBeVisible();
    await expect(panel.getByText(/· Recibida/)).toBeVisible();
    const post = data => page.request.post(api, { headers: { Origin: origin }, data });
    const changed = await post({ ...body, amountCop: 1 });
    expect((await changed.json()).error).toBe('CONSENT_CHANGED');
    const replay = await post(body);
    expect((await replay.json()).result).toMatchObject({ id, replayed: true });
    const duplicate = await post({ ...body, idempotencyKey: randomUUID() });
    expect((await duplicate.json()).error).toBe('OPEN_REQUEST');
    const docs = await service.from('vantage_credit_documents').select('id,kind,storage_path').eq('request_id', id);
    expect(docs.error).toBeNull();
    expect(new Set(docs.data.map(d => d.kind)).size).toBe(5);
    const file = await service.storage.from('vantage-credit-documents').download(docs.data[0].storage_path);
    expect(file.error).toBeNull();
    expect(Buffer.from(await file.data.arrayBuffer()).equals(png)).toBe(true);
    const forbidden = await page.request.get('/api/admin/vantage-credit/documents/' + docs.data[0].id, { maxRedirects: 0 });
    expect([401, 403]).toContain(forbidden.status());
    expect(sql("select consent_snapshot from public.vantage_credit_requests where id=:'id';", { id })).toBe(consent.trim());
    const notices = () => sql("select audience || '/' || event_type from public.vantage_credit_email_outbox where request_id=:'id' order by audience, created_at;", { id });
    expect(notices().split('\n')).toEqual(['ADMIN/REQUESTED', 'APPLICANT/REQUESTED']);
    if (teacher) {
      await panel.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await expect(panel.getByText(/· Cancelada/)).toBeVisible();
      expect(notices().split('\n')).toHaveLength(2);
    } else {
      // Same audited server functions as the admin route, using synthetic data only.
      for (const [status, label] of [['IN_STUDY', 'En estudio'], ['APPROVED', 'Aprobada en estudio']]) {
        sql(`begin; set local request.jwt.claim.role = 'service_role';
          select public.vantage_credit_decide_server(:'actor', :'id', :'status', 'Nota interna de ensayo', 'REF-TEST');
          commit;`, { id, status });
        await page.reload();
        await expect(panel.getByText('· ' + label)).toBeVisible();
        await expect(panel.getByText('Nota interna de ensayo')).toHaveCount(0);
        expect(notices()).toContain('APPLICANT/' + status);
      }
      expect(sql("select count(*) from public.admin_audit_log where target_id=:'id' and action='vantage_credit_decide';", { id })).toBe('2');
      await expect(panel.getByRole('button', { name: 'Cancelar', exact: true })).toHaveCount(0);
    }
  });
}
