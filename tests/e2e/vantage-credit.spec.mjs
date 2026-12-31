import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';

// This suite is confined to the disposable Supabase job. Never call the lender or send actual email.
const url = 'http://127.0.0.1:54321';
const origin = 'http://127.0.0.1:3000';
const api = '/api/credit/vantage';
let actor = '';
const adminApi = '/api/admin/vantage-credit';
const providerApi = adminApi + '/provider';
const integrationApi = adminApi + '/integration';
const qualityApi = adminApi + '/quality';
const actorEmail = 'credit-admin@example.test';
const actorPassword = 'Ejemplo!' + randomUUID() + 'Aa1';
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
  const existingActor = sql("select id from auth.users where email = :'actorEmail';", { actorEmail });
  const admin = existingActor
    ? await service.auth.admin.updateUserById(existingActor, { password: actorPassword, email_confirm: true })
    : await service.auth.admin.createUser({ email: actorEmail, password: actorPassword, email_confirm: true });
  expect(admin.error).toBeNull();
  actor = admin.data.user.id;
  // Each worker/retry enrolls its own real factor. Remove only the previous factor
  // of the exact synthetic test actor on this loopback-only disposable stack.
  const factors = await service.auth.admin.mfa.listFactors({ userId: actor });
  expect(factors.error).toBeNull();
  for (const factor of factors.data.factors) {
    expect((await service.auth.admin.mfa.deleteFactor({ userId: actor, id: factor.id })).error).toBeNull();
  }
  sql(`
    begin;
    insert into public.profiles(id,email) values (:'actor',:'actorEmail') on conflict (id) do nothing;
    update public.profiles set role='admin' where id=:'actor';
    insert into private.ctg_superadmin_owner(singleton,user_id) values (true,:'actor') on conflict do nothing;
    insert into public.investment_participant_profiles(user_id,investment_role) values (:'actor','SUPER_ADMIN')
      on conflict (user_id) do update set investment_role='SUPER_ADMIN';
    -- Mirror only existing production column privileges for this disposable stack.
    -- RLS remains enabled, and all role, MFA and audit checks remain in effect.
    grant select (user_id, investment_role) on public.investment_participant_profiles to authenticated;
    grant insert (admin_id, action, target_table, target_id, details) on public.admin_audit_log to service_role;
    notify pgrst, 'reload schema';
    set local request.jwt.claim.role = 'service_role';
    select public.vantage_credit_set_settings_server(:'actor', true, 'Isolated Vantage fixture');
    commit;
  `, { actorEmail });
  for (const table of ['vantage_credit_settings', 'vantage_credit_requests', 'vantage_credit_documents', 'vantage_credit_provider_events']) {
    const { error } = await service.from(table).select('id').limit(1);
    expect(error, table + ' unavailable to the application server').toBeNull();
  }

});

// Exercise the real admin guard with an actual local TOTP assurance-level upgrade.
// No shared or production credentials, and no test-only authentication bypass.
function totp(secret) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bytes = [];
  let bits = 0, accumulator = 0;
  for (const char of secret.replace(/=+$/, '').toUpperCase()) {
    const value = alphabet.indexOf(char);
    if (value < 0) throw new Error('Invalid local TOTP fixture');
    accumulator = (accumulator << 5) | value; bits += 5;
    if (bits >= 8) { bits -= 8; bytes.push((accumulator >>> bits) & 255); }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac('sha1', Buffer.from(bytes)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
}

async function adminContext(browser) {
  const jar = new Map();
  const auth = createServerClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: cookies => { for (const { name, value } of cookies) value ? jar.set(name, value) : jar.delete(name); },
    },
  });
  const context = await browser.newContext({ baseURL: origin });
  const sync = async () => {
    await context.clearCookies();
    await context.addCookies([
      ...[...jar].map(([name, value]) => ({ name, value, url: origin })),
      { name: 'ctg_session_seen', value: String(Date.now()), url: origin },
    ]);
  };
  try {
    expect((await auth.auth.signInWithPassword({ email: actorEmail, password: actorPassword })).error).toBeNull();
    await sync();
    expect((await context.request.get(adminApi, { maxRedirects: 0 })).status()).toBe(403);
    expect((await context.request.post(providerApi, { headers: { Origin: origin }, data: {} })).status()).toBe(403);
    expect((await context.request.post(integrationApi, { headers: { Origin: origin }, data: {} })).status()).toBe(403);
    const factor = await auth.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Isolated Vantage ' + randomUUID() });
    expect(factor.error).toBeNull();
    const challenge = await auth.auth.mfa.challenge({ factorId: factor.data.id });
    expect(challenge.error).toBeNull();
    const verified = await auth.auth.mfa.verify({ factorId: factor.data.id, challengeId: challenge.data.id, code: totp(factor.data.totp.secret) });
    expect(verified.error).toBeNull();
    expect((await auth.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel).toBe('aal2');
    await sync();
    return context;
  } catch (error) { await context.close(); throw error; }
}

for (const profile of ['pensionado', 'docente']) {
  test('Vantage · ' + profile + ' · KYC, five files, consent, receipt and status', async ({ page, browser }) => {
    test.setTimeout(130_000);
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
    expect(sql(`
      begin;
      insert into private.verified_identity_people(fingerprint,user_id)
        values (replace(:'uid','-','') || repeat('0',32), :'uid');
      update public.profiles set kyc_status='verified' where id=:'uid' returning kyc_status;
      commit;
    `, { uid })).toBe('verified');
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
    const deniedQueue = await page.request.get(adminApi, { maxRedirects: 0 });
    expect([401, 403]).toContain(deniedQueue.status());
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
      const admin = await adminContext(browser);
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const filing = { id, eventType: 'FILED', providerReference: 'EXT-' + randomUUID(), evidenceReference: 'PROOF-FILE', occurredOn: day,
        amountCop: null, expectedVersion: 0, idempotencyKey: randomUUID(), confirmed: true };
      const record = payload => admin.request.post(providerApi, { headers: { Origin: origin }, data: payload });
      expect([401, 403]).toContain((await page.request.post(providerApi, { headers: { Origin: origin }, data: filing })).status());
      try {
        expect((await record(filing)).status()).toBe(409);
        const queue = await admin.request.get(adminApi);
        expect(queue.status()).toBe(200);
        const data = await queue.json();
        expect(data.counts.REQUESTED).toBeGreaterThanOrEqual(1);
        expect(data.pilotReadiness.eligible).toBe(false);
        expect(data.pilotReadiness.counts.reconciledDisbursements).toBe(0);
        const pilotApi=adminApi+'/pilot-readiness';
        const pilotBody={fingerprint:data.pilotReadiness.fingerprint,expectedDecision:data.pilotReadiness.acceptance.id,action:'ACCEPT',
          checks:{realPilotEvidence:true,authorizedChannelAndConsent:true,operationalOwnership:true,contingencyReviewed:true},idempotencyKey:randomUUID(),confirmed:true};
        expect([401,403]).toContain((await page.request.post(pilotApi,{headers:{Origin:origin},data:pilotBody})).status());
        expect((await admin.request.post(pilotApi,{headers:{Origin:'https://example.invalid'},data:pilotBody})).status()).toBe(403);
        expect((await admin.request.post(pilotApi,{headers:{Origin:origin},data:{...pilotBody,confirmed:false}})).status()).toBe(400);
        expect((await admin.request.post(pilotApi,{headers:{Origin:origin},data:pilotBody})).status()).toBe(409);
        expect(data.pagination).toMatchObject({ page: 1, pageSize: 20 });
        expect(data.requests).toEqual(expect.arrayContaining([expect.objectContaining({ id, status: 'REQUESTED' })]));
        expect(data.documents.filter(d => d.request_id === id)).toHaveLength(5);
        expect(data.documents.some(d => 'storage_path' in d || 'url' in d)).toBe(false);
        const document = await admin.request.get(adminApi + '/documents/' + docs.data[0].id);
        expect(document.status()).toBe(200);
        const signed = await document.json();
        expect(signed.expiresInSeconds).toBe(120);
        expect(new URL(signed.url).origin).toBe(url);
        expect(sql("select count(*) from public.admin_audit_log where target_id=:'documentId' and action='view_vantage_credit_document';", { documentId: docs.data[0].id })).toBe('1');
        const operator = await admin.newPage();
        await operator.setViewportSize({ width: 390, height: 844 });
        await operator.goto('/admin/creditos');
        await expect(operator.getByRole('heading', { name: 'Bandeja de estudios' })).toBeVisible();
        await expect(operator.getByRole('heading',{name:'Aceptación operativa del piloto Vantage'})).toBeVisible();
        await expect(operator.getByText('Piloto pendiente de validación',{exact:true})).toBeVisible();
        await expect(operator.getByRole('button',{name:'Registrar aceptación interna'})).toHaveCount(0);
        await expect(operator.getByText('Solicitud ' + id.slice(0, 8).toUpperCase())).toBeVisible();
        await operator.getByRole('button', { name: 'Pasar a estudio' }).click();
        await expect(operator.getByRole('dialog')).toBeVisible();
        await operator.getByRole('dialog').getByRole('button', { name: 'Cancelar', exact: true }).click();
        await expect(operator.getByRole('dialog')).toHaveCount(0);
        await operator.close();
        const filtered = await admin.request.get(adminApi + '?state=REQUESTED&profile=DOCENTE');
        expect(filtered.status()).toBe(200);
        expect((await filtered.json()).requests.some(r => r.id === id)).toBe(false);
        expect((await admin.request.get(adminApi + '?page=0')).status()).toBe(400);
        const postAdmin = data => admin.request.post(adminApi, { headers: { Origin: origin }, data });
        const paused = await postAdmin({ action: 'settings', enabled: false, note: 'Pausa temporal fixture aislado' });
        expect(paused.status()).toBe(200);
        await page.reload();
        await expect(panel.getByText(/recepción de nuevas solicitudes está pausada/i)).toBeVisible();
        await expect(panel.getByText('Solicitud ' + id.slice(0, 8).toUpperCase())).toBeVisible();
        await expect(panel.locator('input[type=file]')).toHaveCount(0);
        expect((await postAdmin({ action: 'settings', enabled: true, note: 'Reactivar fixture aislado' })).status()).toBe(200);
        const correctionId = randomUUID();
        const correctionAdmin = data => admin.request.post(adminApi + '/corrections', { headers: { Origin: origin }, data });
        const openCorrection = { action: 'open', correctionId, requestId: id, kind: 'CEDULA_FRENTE', reason: 'ILLEGIBLE', confirmed: true };
        expect((await correctionAdmin(openCorrection)).status()).toBe(200);
        expect((await correctionAdmin(openCorrection)).status()).toBe(200);
        expect((await postAdmin({ action: 'decide', id, status: 'APPROVED', note: 'Nota interna de ensayo' })).status()).toBe(409);
        await panel.getByRole('button', { name: 'Actualizar estado' }).click();
        const correction = panel.getByRole('region', { name: 'Correcciones de documentos' });
        await expect(correction).toBeVisible();
        const correctedFile = Buffer.from('%PDF-1.4\nsynthetic revision\n%%EOF');
        const correctionReceipt = page.waitForResponse(r => r.url() === origin + api + '/corrections' && r.request().method() === 'POST');
        await correction.locator('input[type=file]').setInputFiles({ name: 'correccion.pdf', mimeType: 'application/pdf', buffer: correctedFile });
        expect((await correctionReceipt).status()).toBe(201);
        await expect(correction.locator('input[type=file]')).toHaveCount(0);
        const beforeReview = await admin.request.get(adminApi + '?requestId=' + id).then(r => r.json());
        expect(beforeReview.documents.find(d => d.kind === 'CEDULA_FRENTE').revision).toBe(0);
        expect(beforeReview.corrections.find(c => c.id === correctionId)).toMatchObject({ status: 'SUBMITTED', revision: 1 });
        expect((await correctionAdmin({ action:'review', correctionId, decision:'ACCEPTED', confirmed:true })).status()).toBe(200);
        const afterReview = await admin.request.get(adminApi + '?requestId=' + id).then(r => r.json());
        expect(afterReview.documents.find(d => d.kind === 'CEDULA_FRENTE').revision).toBe(1);
        expect(afterReview.documents.filter(d => d.request_id === id)).toHaveLength(5);
        expect(afterReview.corrections.find(c => c.id === correctionId).status).toBe('ACCEPTED');
        for (const [status, label] of [['IN_STUDY', 'En estudio'], ['APPROVED', 'Aprobada en estudio']]) {
          const result = await postAdmin({ action: 'decide', id, status, note: 'Nota interna de ensayo', studyReference: 'REF-TEST' });
          expect(result.status()).toBe(200);
          await panel.getByRole('button', { name: 'Actualizar estado' }).click();
          await expect(panel.getByText('· ' + label)).toBeVisible();
          await expect(panel.getByText('Nota interna de ensayo')).toHaveCount(0);
          await expect(panel.getByText('REF-TEST')).toHaveCount(0);
          expect(notices()).toContain('APPLICANT/' + status);
        }
        const closed = await admin.request.get(adminApi + '?state=CLOSED&profile=PENSIONADO');
        expect(closed.status()).toBe(200);
        const closedData = await closed.json();
        expect(closedData.requests).toEqual(expect.arrayContaining([expect.objectContaining({ id, status: 'APPROVED', study_reference: 'REF-TEST' })]));
        expect(await admin.request.get(adminApi + '?state=OPEN').then(r => r.json()).then(d => d.requests.some(r => r.id === id))).toBe(false);
        expect(Array.isArray(closedData.preflights)).toBe(true);
        const preflight = closedData.preflights.find(p => p.requestId === id);
        expect(preflight).toMatchObject({ state: 'READY', providerVersion: 0, kycVerified: true, studyConsentVerified: true, documentCount: 5, storageObjectCount: 5 });
        expect(preflight.fingerprint).toMatch(/^[0-9a-f]{64}$/);
        const preparation = { id, expectedVersion: 0, fingerprint: preflight.fingerprint, confirmed: true };
        const prepare = data => admin.request.post(integrationApi, { headers: { Origin: origin }, data });
        expect((await prepare({ ...preparation, confirmed: false })).status()).toBe(400);
        expect((await prepare({ ...preparation, fingerprint: 'f'.repeat(64) })).status()).toBe(409);
        expect((await admin.request.post(integrationApi, { headers: { Origin: 'https://example.test' }, data: preparation })).status()).toBe(403);
        expect([401,403]).toContain((await page.request.post(integrationApi, { headers: { Origin: origin }, data: preparation })).status());

        // Internal approval is not an external filing. Require explicit confirmation and correct origin.
        expect((await record({ ...filing, confirmed: false })).status()).toBe(400);
        expect((await admin.request.post(providerApi, { headers: { Origin: 'https://example.test' }, data: filing })).status()).toBe(403);
        expect((await record({ ...filing, eventType: 'DISBURSED', amountCop: 1000000 })).status()).toBe(409);
        // Independent synthetic applicant keeps the priority fixture isolated on retries.
        const priorityUser = await service.auth.admin.createUser({ email: "priority-" + randomUUID() + "@example.test", password: actorPassword, email_confirm: true });
        expect(priorityUser.error).toBeNull();
        const priorityId = sql(`insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
          requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key,created_at)
          values (:'priorityUser','Operador de prueba','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',repeat('a',64),repeat('x',80),'priority-'||gen_random_uuid()::text,now()-interval '3 days')
          returning id;`, { priorityUser: priorityUser.data.user.id });
        const priority = await admin.request.get(adminApi + '?state=APPROVED&requestId=' + priorityId).then(r => r.json());
        expect(priority.requests.map(r => r.id)).toEqual([priorityId]);
        expect(priority.operations.overdue).toBeGreaterThanOrEqual(1);
        expect(priority.operations.alerts).toEqual(expect.arrayContaining([expect.objectContaining({ requestId: priorityId, stage: 'REQUESTED', targetHours: 48 })]));
        expect((await admin.request.get(adminApi + '?requestId=invalid')).status()).toBe(400);
        const screen = await admin.newPage();
        await screen.setViewportSize({ width: 390, height: 844 });
        await screen.goto('/admin/creditos');
        await expect(screen.getByRole('heading', { name: 'Control operativo de créditos' })).toBeVisible();
        const priorityButton = screen.getByRole('button').filter({ hasText: 'Solicitud ' + priorityId.slice(0,8).toUpperCase() });
        await priorityButton.click();
        await expect(screen.getByText('Expediente prioritario ' + priorityId.slice(0,8).toUpperCase())).toBeVisible();
        await expect(screen.getByText('Operador de prueba', { exact: true })).toBeVisible();
        await screen.getByRole('button', { name: 'Volver a todos los expedientes' }).click();
        await screen.getByRole('combobox', { name: 'Estado' }).selectOption('APPROVED');
        await expect(screen.getByText('Sin radicación registrada')).toBeVisible();
        const approvedCase = screen.locator('article').filter({ hasText: 'Solicitud ' + id.slice(0,8).toUpperCase() });
        await expect(approvedCase.getByText('Disponible para preparación interna', { exact: true })).toBeVisible();
        const prepButton = approvedCase.getByRole('button', { name: 'Registrar preparación interna' });
        await expect(prepButton).toBeDisabled();
        await approvedCase.getByLabel(/Confirmo registrar únicamente/).check();
        await prepButton.click();
        await expect(approvedCase.getByText('Preparación interna registrada', { exact: true })).toBeVisible();
        expect((await (await prepare(preparation)).json()).result.replayed).toBe(true);
        expect(sql("select count(*) from private.vantage_credit_integration_preparations where request_id=:'id';", { id })).toBe('1');
        expect(sql("select count(*) from public.vantage_credit_provider_events where request_id=:'id';", { id })).toBe('0');
        expect(notices().split('\n')).toHaveLength(7);
        const quality = approvedCase.getByRole('region', {name:'Control de calidad del expediente'});
        const qualityButton=quality.getByRole('button',{name:'Registrar revisión de calidad'});
        await expect(qualityButton).toBeDisabled();
        const qualityBody={id,expectedVersion:0,fingerprint:preflight.fingerprint,expectedRevision:0,action:'REVIEW',
          checks:{identityMatch:true,incomeDocuments:true,requirementsReviewed:true,authorizedChannel:true},confirmed:true};
        const review=data=>admin.request.post(qualityApi,{headers:{Origin:origin},data});
        expect((await review({...qualityBody,checks:{identityMatch:true}})).status()).toBe(400);
        expect((await review({...qualityBody,fingerprint:'f'.repeat(64)})).status()).toBe(409);
        expect((await admin.request.post(qualityApi,{headers:{Origin:'https://example.test'},data:qualityBody})).status()).toBe(403);
        expect([401,403]).toContain((await page.request.post(qualityApi,{headers:{Origin:origin},data:qualityBody})).status());
        for(const box of await quality.getByRole('group').getByRole('checkbox').all()) await box.check();
        await quality.getByLabel(/Confirmo que realicé personalmente/).check();
        await qualityButton.click();
        await expect(quality.getByText('Revisión de calidad registrada',{exact:true})).toBeVisible();
        expect((await (await review(qualityBody)).json()).result.replayed).toBe(true);
        expect(sql("select quality_revision from private.vantage_credit_integration_preparations where request_id=:'id';",{id})).toBe('1');
        expect(notices().split('\n')).toHaveLength(7);
        await approvedCase.getByRole('button', { name: 'Registrar radicación' }).click();
        const modal = screen.getByRole('dialog', { name: 'Registrar radicación' });
        await modal.getByLabel('Referencia externa del expediente').fill(filing.providerReference);
        await modal.getByLabel('Código de constancia de Vantage').fill(filing.evidenceReference);
        await modal.getByRole('checkbox').check();
        const write = screen.waitForResponse(r => r.url() === origin + providerApi && r.request().method() === 'POST');
        await modal.getByRole('button', { name: 'Confirmar registro' }).click();
        const receipt = await write;
        expect(receipt.status()).toBe(200);
        const original = receipt.request().postDataJSON();
        await expect(screen.getByText('Radicación registrada', { exact: true })).toBeVisible();
        await expect(approvedCase.getByText('Radicación ya registrada', { exact: true })).toBeVisible();
        await expect(quality.getByText('Revisión registrada antes de la constancia de radicación',{exact:true})).toBeVisible();
        expect((await review(qualityBody)).status()).toBe(409);
        expect((await prepare(preparation)).status()).toBe(409);
        const incidentRegion = approvedCase.getByRole('region', { name: 'Gestión de incidencias externas' });
        await incidentRegion.getByRole('button', { name: 'Registrar incidencia' }).click();
        await incidentRegion.getByLabel(/Código de constancia/).fill('INCIDENT-SYNTHETIC-OPEN');
        await incidentRegion.getByRole('checkbox').check();
        const incWrite = screen.waitForResponse(r => r.url() === origin + adminApi + '/incidents' && r.request().method() === 'POST');
        await incidentRegion.getByRole('button', { name: 'Confirmar incidencia' }).click();
        const incReceipt = await incWrite;
        expect(incReceipt.status()).toBe(200);
        const incBody = incReceipt.request().postDataJSON();
        const incReplay = await admin.request.post(adminApi + '/incidents', { headers: {Origin: origin}, data: incBody });
        expect((await incReplay.json()).result.replayed).toBe(true);
        const activeIncident = await page.request.get(api).then(r=>r.json());
        expect(activeIncident.pendingIncidentRequests).toContain(id);
        expect(JSON.stringify(activeIncident)).not.toContain('INCIDENT-SYNTHETIC-OPEN');
        await panel.getByRole('button', { name: 'Actualizar estado' }).click();
        await expect(panel.getByText('Seguimiento adicional del expediente')).toBeVisible();
        await incidentRegion.getByRole('button', { name: 'Registrar resolución' }).click();
        await incidentRegion.getByLabel(/Código de constancia/).fill('INCIDENT-SYNTHETIC-CLOSED');
        await incidentRegion.getByRole('checkbox').check();
        const incClose = screen.waitForResponse(r => r.url() === origin + adminApi + '/incidents' && r.request().method() === 'POST');
        await incidentRegion.getByRole('button', { name: 'Confirmar incidencia' }).click();
        expect((await incClose).status()).toBe(200);
        await expect(incidentRegion.getByText('Resuelta', {exact:true})).toBeVisible();
        await panel.getByRole('button', { name: 'Actualizar estado' }).click();
        await expect(panel.getByText('Seguimiento adicional del expediente')).toHaveCount(0);
        await screen.close();
        const replay = await record(original);
        expect((await replay.json()).result.replayed).toBe(true);
        expect((await record({ ...original, evidenceReference: 'DIFFERENT' })).status()).toBe(409);
        const event = (eventType, expectedVersion, amountCop = null, extra = {}) => record({ ...original,
          eventType, evidenceReference: 'PROOF-' + eventType, expectedVersion, amountCop, idempotencyKey: randomUUID(), ...extra });
        expect((await event('PROVIDER_APPROVED', 0)).status()).toBe(409);
        expect((await event('DISBURSED', 1, 1000000)).status()).toBe(409);
        expect((await event('PROVIDER_REJECTED', 1)).status()).toBe(200);
        expect((await event('DISBURSED', 2, 1000000)).status()).toBe(409);
        expect((await event('VOID_LAST', 2)).status()).toBe(200);
        expect((await event('PROVIDER_APPROVED', 3)).status()).toBe(200);
        expect((await event('DISBURSED', 4, 1000000)).status()).toBe(200);
        expect((await event('DISBURSED', 5, 1000000)).status()).toBe(409);
        const owned = await page.request.get(api).then(r => r.json());
        const own = owned.requests.find(r => r.id === id);
        expect(own.status).toBe('APPROVED');
        expect(own.provider).toEqual({ status: 'DISBURSED', occurredOn: day });
        expect(JSON.stringify(owned)).not.toContain(filing.providerReference.toUpperCase());
        expect(JSON.stringify(owned)).not.toContain('PROOF-');
        expect(JSON.stringify(owned)).not.toContain(preflight.fingerprint);
        expect(owned.preflights).toBeUndefined();
        await panel.getByRole('button', { name: 'Actualizar estado' }).click();
        await expect(panel.getByText('Desembolso informado por Vantage', { exact: true })).toBeVisible();
        expect(sql("select count(*) from public.vantage_credit_provider_events where request_id=:'id';", { id })).toBe('5');
        expect(sql("select count(*) from public.admin_audit_log where target_id in (select id from public.vantage_credit_provider_events where request_id=:'id') and action='vantage_provider_event_recorded';", { id })).toBe('5');
        // Every persisted external event produces one owner-only generic notice, including the correction.
        expect(notices().split('\n')).toHaveLength(14);
        expect(notices().split('\n').filter(n => n.startsWith('APPLICANT/INCIDENT_'))).toHaveLength(2);
        expect(notices().split('\n').filter(n => n.startsWith('APPLICANT/PROVIDER_UPDATE_')).sort()).toEqual([1,2,3,4,5].map(n => 'APPLICANT/PROVIDER_UPDATE_' + n));
        const monitored = await admin.request.get(adminApi + '?state=APPROVED&requestId=' + id).then(r => r.json());
        expect(monitored.operations.disbursed).toBeGreaterThanOrEqual(1);
        expect(monitored.operations.quality.filedReviewed).toBeGreaterThanOrEqual(1);
        expect(monitored.operations.disbursedCop).toBeGreaterThanOrEqual(1000000);
        expect(monitored.operations.notifications.queued).toBeGreaterThanOrEqual(5);
        const outcomeRow=monitored.outcomeSnapshot.rows.find(r=>r.requestId===id);
        expect(outcomeRow).toMatchObject({state:'PENDING',providerVersion:5,outcomeSequence:5,revision:0,outcome:'DISBURSED'});
        const reconApi=adminApi+'/reconciliation';
        const reconBody={id,expectedVersion:5,expectedSequence:5,expectedRevision:0,disposition:'DISCREPANCY',channel:'PORTAL',reason:'AMOUNT',idempotencyKey:randomUUID(),confirmed:true};
        expect([401,403]).toContain((await page.request.post(reconApi,{headers:{Origin:origin},data:reconBody})).status());
        expect((await admin.request.post(reconApi,{headers:{Origin:'https://example.invalid'},data:reconBody})).status()).toBe(403);
        expect((await admin.request.post(reconApi,{headers:{Origin:origin},data:{...reconBody,confirmed:false}})).status()).toBe(400);
        expect((await admin.request.post(reconApi,{headers:{Origin:origin},data:reconBody})).status()).toBe(200);
        expect((await (await admin.request.post(reconApi,{headers:{Origin:origin},data:reconBody})).json()).result.replayed).toBe(true);
        const reconPage=await admin.newPage();
        await reconPage.setViewportSize({width:390,height:844});
        await reconPage.goto('/admin/creditos');
        const reconOverview=reconPage.getByRole('region',{name:'Conciliación de resultados Vantage'});
        await reconOverview.getByRole('button',{name:new RegExp(id.slice(0,8).toUpperCase())}).click();
        const reviewRegion=reconPage.getByRole('region',{name:'Conciliación del resultado externo'});
        await expect(reviewRegion.getByText('Discrepancia',{exact:true})).toBeVisible();
        await reviewRegion.getByLabel('Canal consultado').selectOption('AUTHORIZED_MANUAL');
        await reviewRegion.getByRole('checkbox').check();
        const confirmReview=reconPage.waitForResponse(r=>r.url()===origin+reconApi&&r.request().method()==='POST');
        await reviewRegion.getByRole('button',{name:'Registrar conciliación'}).click();
        expect((await confirmReview).status()).toBe(200);
        await expect(reviewRegion.getByText('Conciliado',{exact:true})).toBeVisible();
        await reconPage.close();
        const reconciled=await admin.request.get(adminApi+'?state=APPROVED&requestId='+id).then(r=>r.json());
        expect(reconciled.outcomeSnapshot.rows.find(r=>r.requestId===id)).toMatchObject({state:'MATCHED',revision:2});
        expect(sql("select count(*) from private.vantage_credit_outcome_reviews where request_id=:'id';",{id})).toBe('2');
        expect((await page.request.get(api).then(r=>r.json())).outcomeSnapshot).toBeUndefined();
        expect((await page.request.get(api).then(r=>r.json())).pilotReadiness).toBeUndefined();
        expect(notices().split('\n')).toHaveLength(14);

      } finally { await admin.close(); }
      expect(sql("select count(*) from public.admin_audit_log where target_id=:'id' and action='vantage_credit_decide';", { id })).toBe('2');
      await expect(panel.getByRole('button', { name: 'Cancelar', exact: true })).toHaveCount(0);
    }
  });
}
