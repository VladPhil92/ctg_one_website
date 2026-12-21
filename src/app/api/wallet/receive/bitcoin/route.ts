import { NextResponse } from 'next/server';
import { createAdminClient, createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { applyWalletCors, walletCorsPreflight } from '@/lib/wallet/cors';
import { isBitcoinMainnetReceiveAddress } from '@/lib/wallet/bitcoin-receive';

const methods = ['GET', 'OPTIONS'] as const;
function respond(request: Request, body: unknown, status = 200) {
  return applyWalletCors(request, NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' },
  }), methods);
}
export function OPTIONS(request: Request) { return walletCorsPreflight(request, methods); }

export async function GET(request: Request) {
  // Deployment switch alone cannot authorize a destination.
  if (process.env.WALLET_BITCOIN_RECEIVE_ENABLED !== 'true' ||
      !isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return respond(request, { error: 'BITCOIN_RECEIVE_UNAVAILABLE' }, 503);
  }
  const auth = await createAuthenticatedRequestContext(request);
  if (!auth) return respond(request, { error: 'UNAUTHENTICATED' }, 401);
  const admin = createAdminClient();
  const [profile, account] = await Promise.all([
    admin.from('profiles').select('kyc_status').eq('id', auth.user.id).maybeSingle(),
    admin.from('wallet_bitcoin_receive_accounts')
      .select('address,status,custody_provider,custody_reference,custody_verified_at')
      .eq('user_id', auth.user.id).eq('status', 'active').maybeSingle(),
  ]);
  if (profile.error || account.error) return respond(request, { error: 'BITCOIN_RECEIVE_UNAVAILABLE' }, 503);
  const row = account.data;
  if (profile.data?.kyc_status !== 'verified' || !row || row.status !== 'active' ||
      !row.custody_verified_at || !row.custody_provider?.trim() ||
      !row.custody_reference?.trim() || !isBitcoinMainnetReceiveAddress(row.address)) {
    return respond(request, { error: 'BITCOIN_RECEIVE_NOT_PROVISIONED' }, 409);
  }
  return respond(request, {
    version: 'ctg-bitcoin-receive-v1', ownerId: auth.user.id,
    asset: 'BTC', network: 'bitcoin-mainnet', address: row.address.toLowerCase(),
  });
}
