import { NextResponse, type NextRequest } from 'next/server';
import { consumeAuthenticatedRateLimit } from '@/lib/security/api-rate-limit';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import {
  copToCents,
  cryptoUnitsForCop,
  normalizePrice,
  unitsToDecimalString,
  usdCentsForUnits,
} from '@/lib/wallet-crypto-amounts';
import { getWalletCryptoMarketQuote } from '@/lib/wallet-crypto-market';
import {
  WALLET_CRYPTO_QUOTE_TTL_SECONDS,
  getWalletCryptoDestination,
  type WalletCryptoAsset,
} from '@/lib/wallet-crypto-topups';

const DECIMALS: Record<WalletCryptoAsset, number> = {
  BTC: 8,
  ETH: 8,
  BNB: 8,
  USDT: 6,
  USDC: 6,
};

type SettlementBinding = 'shared-operator-address' | 'claimant-specific-address';

type QuoteAllocation = {
  quoteId?: string;
  destinationAddress?: string;
  settlementBinding?: SettlementBinding;
  depositAddressId?: string | null;
};

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'crypto top-ups are not available' }, { status: 503 });
  }

  const participantClient = await createClient();
  const { data: { user } } = await participantClient.auth.getUser();
  if (!user) return NextResponse.json({ error: 'not authenticated' }, { status: 401 });

  const { data: profile, error: profileError } = await participantClient
    .from('profiles')
    .select('id,kyc_status')
    .eq('id', user.id)
    .maybeSingle();
  if (profileError) return NextResponse.json({ error: profileError.message }, { status: 400 });
  if (!profile || profile.kyc_status !== 'verified') {
    return NextResponse.json({ error: 'verified KYC is required' }, { status: 403 });
  }

  const rateLimit = await consumeAuthenticatedRateLimit(participantClient, 'wallet.crypto-quote');
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: 'too many quote requests', code: 'RATE_LIMITED' }, {
      status: 429,
      headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) },
    });
  }

  const body = await request.json().catch(() => null) as {
    asset?: string;
    amountCop?: number | string;
    displayCurrency?: string;
  } | null;
  const asset = body?.asset?.trim().toUpperCase() ?? '';
  const destination = getWalletCryptoDestination(asset);
  if (!destination) return NextResponse.json({ error: 'crypto asset is not configured' }, { status: 400 });

  // COP arrives as a JSON number or string; it becomes integer cents without floating-point rounding.
  let amountCents: bigint;
  try {
    amountCents = copToCents(body?.amountCop as number | string);
  } catch {
    return NextResponse.json({ error: 'invalid COP amount' }, { status: 400 });
  }
  if (amountCents <= BigInt(0) || amountCents > BigInt(Number.MAX_SAFE_INTEGER)) {
    return NextResponse.json({ error: 'invalid COP amount' }, { status: 400 });
  }
  const displayCurrency = body?.displayCurrency === 'USD' ? 'USD' : 'COP';

  try {
    const market = await getWalletCryptoMarketQuote(destination.asset);
    // Exact integer math; the stored price is the one the amount was computed from.
    const priceCop = normalizePrice(market.priceCop);
    const priceUsd = normalizePrice(market.priceUsd);
    const decimals = DECIMALS[destination.asset];
    const cryptoUnits = cryptoUnitsForCop(amountCents, priceCop.scaled, decimals);
    if (cryptoUnits <= BigInt(0)) {
      return NextResponse.json({ error: 'calculated crypto amount is invalid' }, { status: 422 });
    }
    const cryptoAmountText = unitsToDecimalString(cryptoUnits, decimals);
    const amountCop = Number(amountCents) / 100;

    const expiresAt = new Date(Date.now() + WALLET_CRYPTO_QUOTE_TTL_SECONDS * 1_000);
    const admin = createAdminClient();
    const { data, error: quoteError } = await admin.rpc('create_wallet_crypto_quote_v2_server', {
      p_user_id: user.id,
      p_asset: destination.asset,
      p_network: destination.network,
      p_shared_destination_address: destination.address,
      p_amount_cents: Number(amountCents),
      p_price_cop: priceCop.text,
      p_price_usd: priceUsd.text,
      p_crypto_amount: cryptoAmountText,
      p_display_currency: displayCurrency,
      p_market_provider: market.provider,
      p_market_fetched_at: market.fetchedAt,
      p_expires_at: expiresAt.toISOString(),
    });
    if (quoteError) return NextResponse.json({ error: quoteError.message }, { status: 409 });

    const allocation = (data ?? {}) as QuoteAllocation;
    if (!allocation.quoteId || !allocation.destinationAddress || !allocation.settlementBinding) {
      return NextResponse.json({ error: 'crypto quote allocation is incomplete' }, { status: 500 });
    }

    const amountUsd = Number(usdCentsForUnits(cryptoUnits, priceUsd.scaled, decimals)) / 100;
    return NextResponse.json({
      quoteId: allocation.quoteId,
      asset: destination.asset,
      network: destination.network,
      destinationAddress: allocation.destinationAddress,
      settlementBinding: allocation.settlementBinding,
      autoSettlementEligible: allocation.settlementBinding === 'claimant-specific-address',
      amountCop,
      amountUsd,
      cryptoAmount: cryptoAmountText,
      priceCop: priceCop.text,
      priceUsd: priceUsd.text,
      displayCurrency,
      marketProvider: market.provider,
      marketFetchedAt: market.fetchedAt,
      expiresAt: expiresAt.toISOString(),
    }, { headers: { 'X-RateLimit-Remaining': String(rateLimit.remaining) } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'CRYPTO_MARKET_UNAVAILABLE';
    // A provider price we cannot represent exactly is a market-data failure, not a user error.
    if (/^CRYPTO_(AMOUNT|PRICE)_/.test(message)) return NextResponse.json({ error: 'CRYPTO_MARKET_PRICE_INVALID' }, { status: 503 });
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
