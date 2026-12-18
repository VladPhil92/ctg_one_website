import 'server-only';
import { verifiedAccount } from '@/lib/auth/account-security';
import { canAccessIdentityReview } from '@/lib/auth/identity-review-access';

export async function identityRecoveryReviewer() {
  const account = await verifiedAccount(false);
  if (!account) return null;
  const [assurance, admin, role] = await Promise.all([
    account.client.auth.mfa.getAuthenticatorAssuranceLevel(),
    account.client.rpc('is_admin'),
    account.client.rpc('get_investment_role'),
  ]);
  if (assurance.error || assurance.data?.currentLevel !== 'aal2' ||
      admin.error || admin.data !== true || role.error || !canAccessIdentityReview(role.data)) return null;
  return account;
}

export function recoveryJson(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

// Bound the body before parsing, including requests without Content-Length.
export async function recoveryBody(request: Request, maxBytes = 1024): Promise<unknown> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch { return null; }
}

