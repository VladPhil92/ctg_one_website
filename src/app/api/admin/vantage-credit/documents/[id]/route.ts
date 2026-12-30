import { NextResponse } from 'next/server';

import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// "Ver documento": URL firmada de 2 minutos. Solo SUPER_ADMIN, con registro de auditoría.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const { id } = await params;
  if (!uuid.test(id)) return json({ error: 'INVALID_REQUEST' }, 400);
  const { data: doc } = await ctx.admin.from('vantage_credit_documents').select('storage_path, request_id, kind').eq('id', id).not('request_id', 'is', null).maybeSingle();
  if (!doc) return json({ error: 'NOT_FOUND' }, 404);
  const { data, error } = await ctx.admin.storage.from('vantage-credit-documents').createSignedUrl(doc.storage_path, 120);
  if (error || !data?.signedUrl) return json({ error: 'UNAVAILABLE' }, 503);
  const { error: auditError } = await ctx.admin.from('admin_audit_log').insert({ admin_id: ctx.userId, action: 'view_vantage_credit_document', target_table: 'vantage_credit_documents', target_id: id, details: { request_id: doc.request_id, kind: doc.kind } });
  if (auditError) return json({ error: 'AUDIT_UNAVAILABLE' }, 503);
  return json({ url: data.signedUrl, expiresInSeconds: 120 });
}
