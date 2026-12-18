import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/server';
import { sameOrigin, verifiedAccount, reauthenticate, securityResponse } from '@/lib/auth/account-security';

export async function POST(request: Request) {
  if (!sameOrigin(request)) return securityResponse('invalid_origin', 403);
  const account = await verifiedAccount();
  if (!account) return securityResponse('authentication_required', 403);
  const input = z.object({ password: z.string().min(1).max(1024), confirmation: z.literal('ELIMINAR') })
    .safeParse(await request.json().catch(() => null));
  if (!input.success) return securityResponse('invalid_request', 400);
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return securityResponse('unavailable', 503);
  const fresh = await reauthenticate(account.user.email!, account.user.id, input.data.password);
  if (!fresh) return securityResponse('reauthentication_failed', 401);
  await fresh.auth.signOut({ scope: 'local' });
  const admin = createAdminClient();
  const { error } = await admin.from('account_deletion_requests').insert({ user_id: account.user.id });
  if (error && error.code !== '23505') return securityResponse('request_failed', 503);
  if (error?.code === '23505') {
    const { data, error: readError } = await admin.from('account_deletion_requests')
      .select('status').eq('user_id', account.user.id).single();
    if (readError) return securityResponse('request_failed', 503);
    return Response.json({ ok: true, status: data.status }, { headers: { 'Cache-Control': 'no-store' } });
  }
  return Response.json({ ok: true, status: 'pending_review' }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function GET() {
  const account = await verifiedAccount(false);
  if (!account) return securityResponse('authentication_required', 403);
  const { data, error } = await account.client.from('account_deletion_requests')
    .select('status').eq('user_id', account.user.id).maybeSingle();
  if (error) return securityResponse('request_failed', 503);
  return Response.json({ status: data?.status ?? null }, { headers: { 'Cache-Control': 'no-store' } });
}
