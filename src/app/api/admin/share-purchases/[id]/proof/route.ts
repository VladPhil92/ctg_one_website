import { NextResponse } from 'next/server';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// "Ver comprobante": URL firmada de 2 minutos para el comprobante privado. Solo SUPER_ADMIN, con registro de auditoría.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const { id } = await params;
  if (!uuid.test(id)) return json({ error: 'INVALID_REQUEST' }, 400);
  const { data: purchase } = await ctx.admin.from('share_purchases').select('proof_storage_path').eq('id', id).maybeSingle();
  if (!purchase?.proof_storage_path) return json({ error: 'NOT_FOUND' }, 404);
  const { data, error } = await ctx.admin.storage.from('payment-proofs').createSignedUrl(purchase.proof_storage_path, 120);
  if (error || !data?.signedUrl) return json({ error: 'UNAVAILABLE' }, 503);
  await ctx.admin.from('admin_audit_log').insert({ admin_id: ctx.userId, action: 'view_share_purchase_proof', target_table: 'share_purchases', target_id: id, details: {} });
  return json({ url: data.signedUrl, expiresInSeconds: 120 });
}
