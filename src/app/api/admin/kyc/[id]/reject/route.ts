import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { identityRecoveryReviewer, recoveryBody } from '@/lib/auth/identity-recovery';

const bodySchema = z.object({ reason: z.string().trim().min(1, 'Motivo requerido').max(2000) });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Origen no autorizado' }, { status: 403 });
  const account = await identityRecoveryReviewer();
  if (!account) return NextResponse.json({ error: 'Se requiere un revisor autorizado con segundo factor.' }, { status: 403 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: 'Solicitud inválida' }, { status: 400 });
  const user = account.user;

  const parsed = bodySchema.safeParse(await recoveryBody(request, 8192));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Solicitud inválida' }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.rpc('reject_kyc_server', {
    p_actor_user_id: user.id,
    p_submission_id: id,
    p_reason: parsed.data.reason,
  });
  if (error) return NextResponse.json({ error: 'No fue posible rechazar la verificación' }, { status: 400 });
  return NextResponse.json({ ok: true });
}

