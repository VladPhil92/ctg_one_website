// Bitcoin mainnet SegWit address validation (BIP-173 / BIP-350).
// Only native witness v0 and v1 addresses are accepted for this rail.
const alphabet = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const generators = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

export function isBitcoinMainnetReceiveAddress(address: string): boolean {
  if (address.length > 90 || address !== address.toLowerCase() && address !== address.toUpperCase()) return false;
  const normalized = address.toLowerCase();
  if (!normalized.startsWith('bc1')) return false;
  const data = [...normalized.slice(3)].map(c => alphabet.indexOf(c));
  if (data.length < 7 || data.some(n => n < 0)) return false;
  const version = data[0];
  if (version !== 0 && version !== 1) return false;
  const hrp = [3, 3, 0, 2, 3]; // expanded "bc"
  let checksum = 1;
  for (const value of [...hrp, ...data]) {
    const top = checksum >>> 25;
    checksum = ((checksum & 0x1ffffff) << 5) ^ value;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) checksum ^= generators[i];
  }
  if ((checksum >>> 0) !== (version === 0 ? 1 : 0x2bc830a3)) return false;
  const words = data.slice(1, -6);
  let bits = 0;
  let accumulator = 0;
  let bytes = 0;
  for (const word of words) {
    accumulator = ((accumulator << 5) | word) & 0xfff;
    bits += 5;
    if (bits >= 8) { bits -= 8; bytes++; }
  }
  if (bits >= 5 || ((accumulator << (8 - bits)) & 255) !== 0) return false;
  return version === 0 ? bytes === 20 || bytes === 32 : bytes === 32;
}
