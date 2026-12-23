// Worker (scheduled by .github/workflows/interest-email-worker.yml, also runnable by hand): sends generic "your request changed" emails for visible admin
// status changes of interest requests and admin decisions on PISAO mutuos. Service-role only. Fails closed without a provider key.
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const resendKey = process.env.RESEND_API_KEY;
const from = process.env.INTEREST_EMAIL_FROM;
const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://ctgone.com').replace(/\/$/, '');

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Interest email worker requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}
if (!resendKey || !from) {
  console.error('Interest email worker requires RESEND_API_KEY and INTEREST_EMAIL_FROM; nothing was claimed or sent.');
  process.exit(1);
}

// Verification mode: sends ONE test email to an explicit address and exits without
// claiming any queued row, so no real user is ever contacted.
const testTo = (process.env.INTEREST_EMAIL_TEST_TO ?? '').trim();
if (testTo) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testTo)) {
    console.error('INTEREST_EMAIL_TEST_TO is not a valid email address.');
    process.exit(1);
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [testTo], subject: 'Prueba de avisos | CTG One', text: `Hola,\n\nEste es un correo de prueba del sistema de avisos de CTG One. No requiere ninguna acción.\n${siteUrl}\n\nCTG One` }),
  });
  const body = await res.json().catch(() => ({}));
  console.log(JSON.stringify({ event: 'interest_email_test', ok: res.ok, status: res.status, providerMessageId: body?.id ?? null }));
  process.exit(res.ok ? 0 : 1);
}

const limit = Number.parseInt(process.env.INTEREST_EMAIL_BATCH_SIZE ?? '25', 10);
if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('INTEREST_EMAIL_BATCH_SIZE must be 1-100.');

const client = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

// Every notice email lands on the activity center (read-only timeline), pre-filtered to the area of the notice.
// `origen=correo` only drives a small explanatory banner; it grants nothing and carries no data.
const activityUrl = (area) => `${siteUrl}/dashboard/actividad?origen=correo&area=${area}`;

const queues = [
  {
    name: 'interest', claim: 'claim_investment_interest_emails', complete: 'complete_investment_interest_email',
    fail: 'fail_investment_interest_email', keyPrefix: 'interest-email',
    subject: () => 'Hay novedades en tu solicitud de inversión | CTG One',
    text: () => `Hola,\n\nTu solicitud de inversión tiene novedades. Ingresa a tu centro de actividad para verlas:\n${activityUrl('invest')}\n\nCTG One`,
  },
  {
    name: 'pisao', claim: 'claim_pisao_loan_emails', complete: 'complete_pisao_loan_email',
    fail: 'fail_pisao_loan_email', keyPrefix: 'pisao-email',
    subject: () => 'Hay novedades en tu mutuo con PISÁO | CTG One',
    text: () => `Hola,\n\nTu mutuo con PISÁO tiene novedades. Ingresa a tu centro de actividad para verlas:\n${activityUrl('portfolio')}\n\nCTG One`,
  },
  {
    name: 'account_validation', claim: 'claim_account_validation_emails', complete: 'complete_account_validation_email',
    fail: 'fail_account_validation_email', keyPrefix: 'account-validation-email', skipIfNotPending: true,
    subject: () => 'Completa la validación de tu cuenta | CTG One',
    text: () => `Hola,\n\nTu cuenta de CTG One aún no tiene documento de identidad. Para completar la validación y activar todas las funciones, sube tu documento aquí:\n${siteUrl}/dashboard/kyc\n\nEl proceso toma pocos minutos. Si ya lo hiciste, ignora este mensaje.\n\nCTG One`,
  },
  {
    name: 'wallet_topup', claim: 'claim_wallet_topup_emails', complete: 'complete_wallet_topup_email',
    fail: 'fail_wallet_topup_email', keyPrefix: 'wallet-topup-email', optionalUntilMigrated: true,
    subject: () => 'Hay novedades en tu recarga | CTG One',
    text: () => `Hola,\n\nTu recarga de saldo tiene novedades. Ingresa a tu centro de actividad para verlas:\n${activityUrl('money')}\n\nCTG One`,
  },
];

for (const q of queues) {
  const { data: claims, error } = await client.rpc(q.claim, { p_limit: limit, p_lease_seconds: 120 });
  if (error) {
    // Migration 0194 may not be applied yet: skip only this queue, never the others.
    if (q.optionalUntilMigrated && ['PGRST202', '42883'].includes(error.code)) {
      console.log(JSON.stringify({ event: `${q.name}_email_run`, skipped: 'queue_not_migrated' }));
      continue;
    }
    throw error;
  }
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const c of claims ?? []) {
    try {
      if (q.skipIfNotPending && c.still_pending === false) {
        await client.rpc(q.complete, { p_id: c.id, p_lease_token: c.lease_token, p_provider_message_id: 'skipped:not-pending' });
        skipped += 1;
        continue;
      }
      const { data: u, error: ue } = await client.auth.admin.getUserById(c.recipient_user_id);
      const to = u?.user?.email;
      if (ue || !to) throw new Error('recipient email unavailable');
      // Opt-out is honored by closing the intent without calling the provider.
      if (u.user.user_metadata?.dashboard_preferences?.emailInterestNotices === false) {
        await client.rpc(q.complete, { p_id: c.id, p_lease_token: c.lease_token, p_provider_message_id: 'skipped:opt-out' });
        skipped += 1;
        continue;
      }
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `${q.keyPrefix}-${c.id}` },
        body: JSON.stringify({ from, to: [to], subject: q.subject(), text: q.text() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`provider HTTP ${res.status}`);
      await client.rpc(q.complete, { p_id: c.id, p_lease_token: c.lease_token, p_provider_message_id: body?.id ?? null });
      sent += 1;
    } catch (e) {
      failed += 1;
      await client.rpc(q.fail, { p_id: c.id, p_lease_token: c.lease_token, p_error: String(e?.message ?? e).slice(0, 500), p_retry_after_seconds: 300 });
    }
  }
  console.log(JSON.stringify({ event: `${q.name}_email_run`, claimed: (claims ?? []).length, sent, skipped, failed }));
}
