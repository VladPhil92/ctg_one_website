// Worker (scheduled by .github/workflows/interest-email-worker.yml, also runnable by hand): sends generic "your request changed" emails for visible admin
// status changes of interest requests and admin decisions on PISAO mutuos. Service-role only. Fails closed without a provider key.
import { createClient } from '@supabase/supabase-js';
import { PROVIDER_TIMEOUT_MS, buildQueues, runAllQueues, sweepShareReservations, sweepExpiredPisaoLoans, sweepExpiredVantageData, sweepExpiredWithdrawals } from './lib/interest-email-core.mjs';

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
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  const body = await res.json().catch(() => ({}));
  console.log(JSON.stringify({ event: 'interest_email_test', ok: res.ok, status: res.status, providerMessageId: body?.id ?? null }));
  process.exit(res.ok ? 0 : 1);
}

const limit = Number.parseInt(process.env.INTEREST_EMAIL_BATCH_SIZE ?? '25', 10);
if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('INTEREST_EMAIL_BATCH_SIZE must be 1-100.');

const client = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

// Queue logic lives in scripts/lib/interest-email-core.mjs (unit-tested with fakes). One queue failing to claim
// is logged and the others still run; the job then exits non-zero so the scheduler surfaces it.
// Antes de enviar: libera reservas de acciones vencidas para que su aviso salga en esta misma corrida.
await sweepShareReservations({ client, log: (o) => console.log(JSON.stringify(o)) });
// Igual con los mutuos PISÁO que no recibieron comprobante a tiempo: pasan a EXPIRED sin esperar a que alguien abra el panel.
await sweepExpiredPisaoLoans({ client, log: (o) => console.log(JSON.stringify(o)) });
// Retención de Crédito Vantage: borra datos y documentos con más de 1 año (borradores sin enviar, 30 días).
await sweepExpiredVantageData({ client, log: (o) => console.log(JSON.stringify(o)) });
// Retiros (inversión y Saldo CTG) sin revisar a tiempo: liberan el saldo reservado sin esperar a que alguien abra un panel.
await sweepExpiredWithdrawals({ client, log: (o) => console.log(JSON.stringify(o)) });
const errors = await runAllQueues(buildQueues(siteUrl), {
  client, fetchImpl: fetch, resendKey, from, limit, log: (o) => console.log(JSON.stringify(o)),
});
if (errors.length) process.exit(1);
