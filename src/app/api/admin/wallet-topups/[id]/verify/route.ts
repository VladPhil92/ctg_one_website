import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/server';
import { authorizeWalletTopupMutation } from '@/lib/security/wallet-topup-admin-guard';

const bodySchema = z.object({ notes: z.string().trim().max(2000).optional() });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await authorizeWalletTopupMutation(request);
  if (auth instanceof NextResponse) return auth;

  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: 'Solicitud inválida' }, { status: 400 });

  const admin = createAdminClient();
  const { data, error } = await admin.rpc('verify_wallet_topup_claim_server', {
    p_actor_user_id: auth.userId,
    p_claim_id: id,
    p_verification_notes: parsed.data.notes ?? null,
  });

  if (error) return NextResponse.json({ error: 'No fue posible verificar el abono' }, { status: 400 });
  return NextResponse.json({ ok: true, result: data });
}
