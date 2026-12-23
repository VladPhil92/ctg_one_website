// Exact (BigInt) arithmetic for crypto top-up quotes and on-chain comparison.
// No JavaScript floating-point value takes part in any amount that can credit
// money: prices, COP amounts and crypto amounts are scaled integers, and the
// values handed to PostgreSQL are decimal strings.

// Matches wallet_crypto_quotes.price_* numeric(30,12) and crypto numeric(40,18).
export const PRICE_SCALE = 12;
export const CRYPTO_COMPARE_SCALE = 18;

const POW10_CACHE = new Map<number, bigint>();
function pow10(exponent: number): bigint {
  if (!Number.isInteger(exponent) || exponent < 0 || exponent > 60) throw new Error('CRYPTO_AMOUNT_SCALE_INVALID');
  let value = POW10_CACHE.get(exponent);
  if (value === undefined) {
    value = BigInt(10) ** BigInt(exponent);
    POW10_CACHE.set(exponent, value);
  }
  return value;
}

const PLAIN_DECIMAL = /^(\d{1,30})(?:\.(\d{1,40}))?$/;

// Plain decimal text of a provider/user number. Refuses exponent notation
// instead of guessing, so an absurd value fails closed.
export function plainDecimalText(value: number | string): string {
  const text = typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : value.trim();
  if (!PLAIN_DECIMAL.test(text)) throw new Error('CRYPTO_AMOUNT_INVALID');
  return text;
}

// Parse a decimal into integer units at `scale`. Extra fractional digits are an
// error unless `rounding` is 'half-up' (used only for provider prices).
export function parseDecimalToUnits(value: number | string, scale: number, rounding: 'exact' | 'half-up' = 'exact'): bigint {
  const match = PLAIN_DECIMAL.exec(plainDecimalText(value));
  if (!match) throw new Error('CRYPTO_AMOUNT_INVALID');
  const [, whole, fraction = ''] = match;
  let digits = whole + fraction.slice(0, scale).padEnd(scale, '0');
  let units = BigInt(digits);
  const rest = fraction.slice(scale);
  if (rest.length > 0) {
    if (rounding === 'exact' && /[1-9]/.test(rest)) throw new Error('CRYPTO_AMOUNT_PRECISION_EXCEEDED');
    if (rounding === 'half-up' && rest.charCodeAt(0) >= 53) units += BigInt(1);
  }
  digits = '';
  return units;
}

export function unitsToDecimalString(units: bigint, scale: number): string {
  if (units < BigInt(0)) throw new Error('CRYPTO_AMOUNT_NEGATIVE');
  const divisor = pow10(scale);
  const whole = units / divisor;
  const fraction = (units % divisor).toString().padStart(scale, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : `${whole}`;
}

// COP amount from the client as integer cents. At most two decimals.
export function copToCents(value: number | string): bigint {
  return parseDecimalToUnits(value, 2, 'exact');
}

// Price as a 12-decimal scaled integer plus the exact text stored in the quote,
// so the stored price is the one the amount was computed from.
export function normalizePrice(value: number | string): { scaled: bigint; text: string } {
  const scaled = parseDecimalToUnits(value, PRICE_SCALE, 'half-up');
  if (scaled <= BigInt(0)) throw new Error('CRYPTO_PRICE_INVALID');
  return { scaled, text: unitsToDecimalString(scaled, PRICE_SCALE) };
}

// Crypto base units needed to cover `amountCents` COP at `priceCop` (COP per 1
// whole coin). Rounds UP to the next base unit: the buyer never pays less than
// the value credited. The difference is below one base unit.
export function cryptoUnitsForCop(amountCents: bigint, priceCopScaled: bigint, decimals: number): bigint {
  if (amountCents <= BigInt(0) || priceCopScaled <= BigInt(0)) throw new Error('CRYPTO_AMOUNT_INVALID');
  const numerator = amountCents * pow10(decimals) * pow10(PRICE_SCALE);
  const denominator = BigInt(100) * priceCopScaled;
  return (numerator + denominator - BigInt(1)) / denominator;
}

// USD value in cents of `units` at `priceUsdScaled`, rounded half up. Display only.
export function usdCentsForUnits(units: bigint, priceUsdScaled: bigint, decimals: number): bigint {
  const numerator = units * priceUsdScaled * BigInt(100);
  const denominator = pow10(decimals + PRICE_SCALE);
  return (numerator * BigInt(2) + denominator) / (denominator * BigInt(2));
}

// Exact comparison at a common scale: received >= expected, no tolerance.
export function receivedCoversExpected(receivedUnits: bigint, receivedScale: number, expectedText: string): boolean {
  if (receivedScale > CRYPTO_COMPARE_SCALE) throw new Error('CRYPTO_AMOUNT_SCALE_UNSUPPORTED');
  const received = receivedUnits * pow10(CRYPTO_COMPARE_SCALE - receivedScale);
  return received >= parseDecimalToUnits(expectedText, CRYPTO_COMPARE_SCALE, 'exact');
}

// `numeric` columns reach us as JSON numbers. Quotes are stored with at most 8
// decimals, so rendering at 8 decimals is exact; anything that does not round
// trip is refused rather than guessed.
export function numericColumnToText(value: number | string): string {
  if (typeof value === 'string') return plainDecimalText(value);
  if (!Number.isFinite(value) || value <= 0 || value >= 1e7) throw new Error('CRYPTO_EXPECTED_AMOUNT_UNREPRESENTABLE');
  const text = value.toFixed(8);
  if (Number(text) !== value) throw new Error('CRYPTO_EXPECTED_AMOUNT_UNREPRESENTABLE');
  return text;
}
