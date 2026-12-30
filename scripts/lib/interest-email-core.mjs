// Testable core of the notice-email worker (scripts/send-interest-emails.mjs).
// All I/O (Supabase client, provider fetch, clock) is injected so tests run without network.

export const PROVIDER_TIMEOUT_MS = 15_000;
export const DEFAULT_RETRY_SECONDS = 300;
export const MAX_RETRY_SECONDS = 3600;

/** Seconds to wait before retrying, honoring a provider Retry-After (bounded) over the default. */
export function retryAfterSeconds(res) {
  const raw = res?.headers?.get?.('retry-after');
  const n = Number.parseInt(raw ?? '', 10);
  if (Number.isInteger(n) && n > 0) return Math.min(Math.max(n, 60), MAX_RETRY_SECONDS);
  return DEFAULT_RETRY_SECONDS;
}

/** Error carrying a retry delay so the outbox backs off exactly as the provider asked. */
export class ProviderError extends Error {
  constructor(message, retryAfter) {
    super(message);
    this.retryAfter = retryAfter;
  }
}

/** POSTs one email with a hard timeout. Throws ProviderError on any non-2xx or network failure. */
export async function postEmail({ fetchImpl, resendKey, from, to, subject, text, idempotencyKey, timeoutMs = PROVIDER_TIMEOUT_MS }) {
  let res;
  try {
    res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ from, to: [to], subject, text }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new ProviderError(`provider network error: ${e?.name === 'TimeoutError' ? 'timeout' : String(e?.message ?? e)}`, DEFAULT_RETRY_SECONDS);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ProviderError(`provider HTTP ${res.status}`, res.status === 429 || res.status >= 500 ? retryAfterSeconds(res) : DEFAULT_RETRY_SECONDS);
  return body?.id ?? null;
}

export function buildQueues(siteUrl) {
  // Every notice email lands on the activity center (read-only timeline), pre-filtered to the area of the notice.
  // `origen=correo` only drives a small explanatory banner; it grants nothing and carries no data.
  const activityUrl = (area) => `${siteUrl}/dashboard/actividad?origen=correo&area=${area}`;
  return [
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
    {
      name: 'vantage_credit', claim: 'claim_vantage_credit_emails', complete: 'complete_vantage_credit_email',
      fail: 'fail_vantage_credit_email', keyPrefix: 'vantage-credit-email', optionalUntilMigrated: true,
      // Genéricos: sin monto, entidad, decisión ni notas. El resultado del estudio se lee dentro de la cuenta, nunca en el correo.
      subject: (c) => c?.audience === 'ADMIN' ? (/^(INCIDENT_OVERDUE_|FOLLOWUP_)/.test(c?.event_type ?? '') ? 'Seguimiento de crédito pendiente | CTG One' : c?.event_type?.startsWith('CORRECTION_SUBMITTED_') ? 'Documento de crédito pendiente de revisión | CTG One' : 'Nueva solicitud de estudio de crédito por revisar | CTG One')
        : c?.event_type === 'REQUESTED' ? 'Recibimos tu solicitud de estudio de crédito | CTG One'
        : 'Hay novedades en tu solicitud de crédito | CTG One',
      text: (c) => c?.audience === 'ADMIN'
        ? `Hola,\n\nHay novedades de una solicitud de estudio de crédito Vantage. Revisa la bandeja protegida aquí:\n${siteUrl}/admin/creditos\n\nCTG One`
        : c?.event_type === 'REQUESTED'
          ? `Hola,\n\nRecibimos tu solicitud de estudio de crédito en convenio con Vantage Libranza Plus. Un asesor de CTG One te contactará por WhatsApp. Esto no es una aprobación: depende del estudio y del convenio vigente. Puedes seguirla aquí:\n${siteUrl}/dashboard/creditos\n\nCTG One`
          : `Hola,\n\nTu solicitud de crédito tiene novedades. Ingresa a tu cuenta para verlas:\n${siteUrl}/dashboard/creditos\n\nCTG One`,
    },
    {
      name: 'share_purchase', claim: 'claim_share_purchase_emails', complete: 'complete_share_purchase_email',
      fail: 'fail_share_purchase_email', keyPrefix: 'share-purchase-email', optionalUntilMigrated: true,
      // Genéricos: sin montos, porcentajes ni notas. El comprador va a su portafolio o al centro de actividad; el admin, a la revisión.
      subject: (c) => c?.audience === 'ADMIN' ? 'Comprobante de participación en utilidades por revisar | CTG One'
        : c?.event_type === 'PAYMENT_CONFIRMED' ? 'Confirmamos el pago de tu participación en utilidades | CTG One'
        : c?.event_type === 'EXPIRED' ? 'Venció tu reserva de participación en utilidades | CTG One'
        : 'Hay novedades en tu participación en utilidades | CTG One',
      text: (c) => c?.audience === 'ADMIN'
        ? `Hola,\n\nUn inversor subió un comprobante de pago de una participación en utilidades. Revísalo y confirma o rechaza aquí:\n${siteUrl}/admin/acciones\n\nCTG One`
        : c?.event_type === 'PAYMENT_CONFIRMED'
          ? `Hola,\n\nConfirmamos el pago de tu participación en utilidades. Ingresa a tu portafolio para ver tu participación:\n${siteUrl}/dashboard/portafolio\n\nCTG One`
          : c?.event_type === 'EXPIRED'
            ? `Hola,\n\nTu reserva de participación en utilidades venció porque no recibimos el comprobante a tiempo, y el porcentaje volvió a quedar disponible. Si aún quieres participar, puedes hacer una nueva reserva:\n${siteUrl}/dashboard/invertir/acciones\n\nCTG One`
            : `Hola,\n\nTu participación en utilidades tiene novedades. Ingresa a tu centro de actividad para verlas:\n${activityUrl('invest')}\n\nCTG One`,
    },
  ];
}

/**
 * Libera las reservas de participación vencidas (la base ya lo hace al consultar o reservar; esto lo hace aunque nadie entre)
 * y deja encolado el aviso de vencimiento. Un fallo se registra y no detiene el envío de correos.
 */
export async function sweepShareReservations({ client, log = () => {} }) {
  const { error } = await client.rpc('expire_stale_share_purchases_server');
  if (error) {
    log({ event: 'share_reservation_sweep', error: String(error.message ?? error.code ?? error).slice(0, 300) });
    return { ok: false };
  }
  log({ event: 'share_reservation_sweep', ok: true });
  return { ok: true };
}

/**
 * Marca como vencidos los mutuos PISÁO sin comprobante a tiempo (AWAITING_PAYMENT con expires_at pasado).
 * La función de base de datos no toca nada con comprobante, es idempotente y deja el evento EXPIRED en el historial.
 * Un fallo se registra y no detiene el envío de correos: el estado se corrige igual al abrir el dashboard o el panel.
 */
export async function sweepExpiredPisaoLoans({ client, log = () => {} }) {
  const { data, error } = await client.rpc('expire_stale_pisao_loans_server');
  if (error) {
    log({ event: 'pisao_loan_expiry_sweep', error: String(error.message ?? error.code ?? error).slice(0, 300) });
    return { ok: false };
  }
  log({ event: 'pisao_loan_expiry_sweep', ok: true, expired: Number.isInteger(data) ? data : null });
  return { ok: true };
}

/**
 * Libera los fondos reservados por retiros sin revisar a tiempo: retiros de inversión (0202) y del Saldo CTG (0207).
 * Cada función de base de datos es idempotente, solo actúa con la política encendida / sobre solicitudes REQUESTED vencidas
 * y deja el evento en el historial. Un fallo en uno no impide el otro ni el envío de correos; el log no lleva datos personales.
 */
export async function sweepExpiredWithdrawals({ client, log = () => {} }) {
  let ok = true;
  for (const [fn, args] of [['expire_stale_withdrawals_server', undefined], ['expire_wallet_withdrawals_server', { p_limit: 200 }]]) {
    const { data, error } = await client.rpc(fn, args);
    if (error) {
      if (['PGRST202', '42883'].includes(error.code)) { log({ event: 'withdrawal_expiry_sweep', fn, skipped: 'not_migrated' }); continue; }
      log({ event: 'withdrawal_expiry_sweep', fn, error: String(error.message ?? error.code ?? error).slice(0, 300) });
      ok = false;
      continue;
    }
    log({ event: 'withdrawal_expiry_sweep', fn, ok: true, expired: Number.isInteger(data) ? data : null });
  }
  return { ok };
}

/**
 * Retención de Crédito Vantage: 1 año desde la solicitud (borradores sin enviar: 30 días). Primero se borran los
 * archivos del bucket privado y solo después las filas; si falla el borrado de archivos, las filas se conservan y
 * la próxima corrida reintenta. Un fallo se registra y no detiene el envío de correos. El log no lleva datos personales.
 */
export async function sweepExpiredVantageData({ client, log = () => {}, bucket = 'vantage-credit-documents' }) {
  const { data: expired, error } = await client.rpc('vantage_credit_expired_documents_server', { p_limit: 200 });
  if (error) {
    // La migración 0206 puede no estar aplicada todavía: se omite sin ruido.
    if (['PGRST202', '42883'].includes(error.code)) { log({ event: 'vantage_retention_sweep', skipped: 'not_migrated' }); return { ok: true, skipped: true }; }
    log({ event: 'vantage_retention_sweep', error: String(error.message ?? error.code ?? error).slice(0, 300) });
    return { ok: false };
  }
  const docs = Array.isArray(expired) ? expired : [];
  let deletableIds = [];
  if (docs.length > 0) {
    const removal = await client.storage.from(bucket).remove(docs.map((d) => d.storage_path));
    if (removal.error) {
      log({ event: 'vantage_retention_sweep', error: `storage_remove_failed: ${String(removal.error.message ?? removal.error).slice(0, 200)}` });
      return { ok: false };
    }
    deletableIds = docs.map((d) => d.id);
  }
  const { data: purged, error: purgeError } = await client.rpc('vantage_credit_purge_expired_server', { p_document_ids: deletableIds });
  if (purgeError) {
    log({ event: 'vantage_retention_sweep', error: String(purgeError.message ?? purgeError.code ?? purgeError).slice(0, 300) });
    return { ok: false };
  }
  log({ event: 'vantage_retention_sweep', ok: true, documentsDeleted: purged?.documentsDeleted ?? 0, requestsDeleted: purged?.requestsDeleted ?? 0 });
  return { ok: true };
}

/**
 * Drains one queue. Returns {claimed, sent, skipped, failed} (or {skipped:'queue_not_migrated'}).
 * Per-row failures are recorded in the outbox with backoff and never abort the batch.
 * A failure to even claim throws, so the caller can isolate it from the other queues.
 */
export async function processQueue(q, { client, fetchImpl, resendKey, from, limit, log = () => {} }) {
  const { data: claims, error } = await client.rpc(q.claim, { p_limit: limit, p_lease_seconds: 120 });
  if (error) {
    // Migration 0194 may not be applied yet: skip only this queue, never the others.
    if (q.optionalUntilMigrated && ['PGRST202', '42883'].includes(error.code)) {
      log({ event: `${q.name}_email_run`, skipped: 'queue_not_migrated' });
      return { skipped: 'queue_not_migrated' };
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
      const messageId = await postEmail({ fetchImpl, resendKey, from, to, subject: q.subject(c), text: q.text(c), idempotencyKey: `${q.keyPrefix}-${c.id}` });
      await client.rpc(q.complete, { p_id: c.id, p_lease_token: c.lease_token, p_provider_message_id: messageId });
      sent += 1;
    } catch (e) {
      failed += 1;
      await client.rpc(q.fail, { p_id: c.id, p_lease_token: c.lease_token, p_error: String(e?.message ?? e).slice(0, 500), p_retry_after_seconds: e?.retryAfter ?? DEFAULT_RETRY_SECONDS });
    }
  }
  const result = { claimed: (claims ?? []).length, sent, skipped, failed };
  log({ event: `${q.name}_email_run`, ...result });
  return result;
}

/** Runs every queue; one queue's infrastructure failure is reported but never starves the others. */
export async function runAllQueues(queues, deps) {
  const errors = [];
  for (const q of queues) {
    try {
      await processQueue(q, deps);
    } catch (e) {
      errors.push({ queue: q.name, error: String(e?.message ?? e).slice(0, 300) });
      deps.log?.({ event: `${q.name}_email_run`, error: String(e?.message ?? e).slice(0, 300) });
    }
  }
  return errors;
}
