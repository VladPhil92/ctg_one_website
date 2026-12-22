import { z } from 'zod';
import { sameOrigin } from '@/lib/auth/account-security';
import { identityRecoveryReviewer, recoveryBody, recoveryJson } from '@/lib/auth/identity-recovery';
import { createAdminClient } from '@/lib/supabase/server';

// Follow-up of accounts without an identity document. The reviewer check here is
// only the first gate: every database function re-verifies the actor itself.
const DENIED = 'Se requiere un rol autorizado y segundo factor activo.';

const ERROR_MESSAGES: Record<string, [number, string]> = {
  NOT_ELIGIBLE_FOR_REMINDER: [409, 'La cuenta ya no está pendiente de documento.'],
  REMINDER_TOO_RECENT: [409, 'Ya se envió un recordatorio en los últimos 7 días.'],
  REASON_REQUIRED: [400, 'El motivo es obligatorio (mínimo 10 caracteres).'],
  ALREADY_SCHEDULED: [409, 'La baja ya está programada.'],
  GRACE_PERIOD_ACTIVE: [409, 'El periodo de gracia aún no termina.'],
  CLOSURE_NOT_SCHEDULED: [409, 'La baja ya no está programada.'],
  CANNOT_CLOSE_SELF: [400, 'No puedes dar de baja tu propia cuenta.'],
  INVALID_BATCH: [400, 'Selecciona entre 1 y 50 cuentas.'],
  MESSAGE_TOO_LONG: [400, 'El mensaje supera 300 caracteres.'],
  FOLLOWUP_FORBIDDEN: [403, DENIED],
};

function failure(message: string) {
  const code = Object.keys(ERROR_MESSAGES).find((key) => message.includes(key));
  if (code) return recoveryJson({ error: ERROR_MESSAGES[code][1], code }, ERROR_MESSAGES[code][0]);
  const blocked = /CLOSURE_BLOCKED:([A-Z_,]+)/.exec(message);
  if (blocked) {
    return recoveryJson({ error: 'La cuenta tiene actividad y no puede darse de baja.', code: 'CLOSURE_BLOCKED', blockers: blocked[1].split(',') }, 409);
  }
  return recoveryJson({ error: 'No se pudo completar la acción. Actualiza la lista.' }, 503);
}

export async function GET(request: Request) {
  const account = await identityRecoveryReviewer();
  if (!account) return recoveryJson({ error: DENIED }, 403);
  const params = new URL(request.url).searchParams;
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const pageSize = 50;
  const admin = createAdminClient();
  const [accounts, closures] = await Promise.all([
    admin.rpc('list_unverified_accounts_server', { p_actor: account.user.id, p_limit: pageSize, p_offset: (page - 1) * pageSize }),
    admin.rpc('list_account_closures_server', { p_actor: account.user.id }),
  ]);
  if (accounts.error || closures.error) return recoveryJson({ error: 'No se pudo consultar la lista.' }, 503);
  return recoveryJson({ accounts: accounts.data, closures: closures.data, page, pageSize });
}

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('remind'), userId: z.string().uuid(), message: z.string().max(300).optional() }).strict(),
  z.object({ action: z.literal('remind_batch'), userIds: z.array(z.string().uuid()).min(1).max(50), message: z.string().max(300).optional() }).strict(),
  z.object({ action: z.literal('schedule_closure'), userId: z.string().uuid(), reason: z.string().min(10).max(500),
    graceDays: z.number().int().min(7).max(90).optional() }).strict(),
  z.object({ action: z.literal('cancel_closure'), closureId: z.string().uuid(), reason: z.string().min(5).max(500) }).strict(),
  z.object({ action: z.literal('finalize_closure'), closureId: z.string().uuid(), confirmation: z.literal('ELIMINAR') }).strict(),
]);

export async function POST(request: Request) {
  if (!sameOrigin(request)) return recoveryJson({ error: 'Origen no autorizado.' }, 403);
  const account = await identityRecoveryReviewer();
  if (!account) return recoveryJson({ error: DENIED }, 403);
  const parsed = Body.safeParse(await recoveryBody(request, 2048));
  if (!parsed.success) return recoveryJson({ error: 'Solicitud inválida.' }, 400);
  const input = parsed.data;
  const admin = createAdminClient();
  const actor = account.user.id;

  if (input.action === 'remind') {
    const { error } = await admin.rpc('send_account_validation_reminder_server', {
      p_actor: actor, p_user: input.userId, p_message: input.message ?? null,
    });
    return error ? failure(error.message) : recoveryJson({ ok: true });
  }
  if (input.action === 'remind_batch') {
    const { data, error } = await admin.rpc('send_account_validation_reminders_batch_server', {
      p_actor: actor, p_users: input.userIds, p_message: input.message ?? null,
    });
    if (error) return failure(error.message);
    const rows = (data ?? []) as { outcome: string }[];
    const count = (o: string) => rows.filter((r) => r.outcome === o).length;
    return recoveryJson({ ok: true, queued: count('QUEUED'), inAppOnly: count('IN_APP_ONLY'), tooRecent: count('TOO_RECENT'), notEligible: count('NOT_ELIGIBLE') });
  }
  if (input.action === 'schedule_closure') {
    const { data, error } = await admin.rpc('schedule_account_closure_server', {
      p_actor: actor, p_user: input.userId, p_reason: input.reason, p_grace_days: input.graceDays ?? 30,
    });
    return error ? failure(error.message) : recoveryJson({ ok: true, closureId: data });
  }
  if (input.action === 'cancel_closure') {
    const { error } = await admin.rpc('cancel_account_closure_server', {
      p_actor: actor, p_closure: input.closureId, p_reason: input.reason,
    });
    return error ? failure(error.message) : recoveryJson({ ok: true });
  }

  // finalize_closure: validate after the grace period, delete from Auth, then record completion.
  const begin = await admin.rpc('begin_account_closure_server', { p_actor: actor, p_closure: input.closureId });
  if (begin.error || typeof begin.data !== 'string') return failure(begin.error?.message ?? '');
  const removal = await admin.auth.admin.deleteUser(begin.data);
  // A user that is already gone counts as removed, which makes a retry safe.
  if (removal.error && removal.error.status !== 404) return recoveryJson({ error: 'No se pudo eliminar la cuenta. Intenta de nuevo.' }, 503);
  const done = await admin.rpc('complete_account_closure_server', { p_actor: actor, p_closure: input.closureId });
  if (done.error) return failure(done.error.message);
  return recoveryJson({ ok: true });
}
