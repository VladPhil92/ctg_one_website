import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const source = await read('src/lib/security/mfa-enrollment.ts');
const out = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const lib = {};
vm.runInNewContext(out.outputText, { exports: lib }, { timeout: 2000 });

// --- RFC 6238 / RFC 4226 TOTP reference implementation (independent of the app) ---
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const base32Encode = (buf) => {
  let bits = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0');
  let o = ''; for (let i = 0; i < bits.length; i += 5) o += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return o;
};
const base32Decode = (str) => {
  let bits = ''; for (const c of str.replace(/=+$/, '')) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  const bytes = []; for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
};
const hotp = (key, counter, digits = 6) => {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', key).update(msg).digest();
  const o = h[19] & 0xf;
  const bin = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
};
const totp = (secret, atMs, digits = 6) => hotp(base32Decode(secret), Math.floor(atMs / 1000 / 30), digits);

// RFC 6238 appendix B vectors (SHA-1, secret "12345678901234567890").
const rfcSecret = base32Encode(Buffer.from('12345678901234567890'));
assert.equal(totp(rfcSecret, 59_000, 8), '94287082');
assert.equal(totp(rfcSecret, 1111111109_000, 8), '07081804');
assert.equal(totp(rfcSecret, 2000000000_000, 8), '69279037');

// --- GoTrue-like fake: name uniqueness, unverified factors, ±1 step window ---
function fakeGoTrue({ clock = () => Date.now() } = {}) {
  const factors = [];
  const calls = [];
  let aal2 = false;
  const mfa = {
    async listFactors() { return { data: { all: factors.map((f) => ({ ...f })) }, error: null }; },
    async unenroll({ factorId }) { calls.push('unenroll'); const i = factors.findIndex((f) => f.id === factorId); if (i < 0) return { error: { code: 'mfa_factor_not_found' } }; factors.splice(i, 1); return { error: null }; },
    async enroll({ factorType, friendlyName, issuer }) {
      calls.push('enroll');
      if (factors.some((f) => f.friendly_name === friendlyName)) return { data: null, error: { code: 'mfa_factor_name_conflict' } };
      const secret = base32Encode(randomBytes(20));
      const id = `f-${factors.length + 1}-${randomBytes(3).toString('hex')}`;
      const uri = `otpauth://totp/${encodeURIComponent(issuer)}:user%40example.com?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;
      factors.push({ id, factor_type: factorType, friendly_name: friendlyName, status: 'unverified', secret });
      // Same shape as supabase-js: unencoded SVG after a `data:image/svg+xml;utf-8,` prefix.
      return { data: { id, totp: { secret, uri, qr_code: `data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h1v1H0z" fill="#000"/></svg>` } }, error: null };
    },
    async challengeAndVerify({ factorId, code }) {
      const f = factors.find((x) => x.id === factorId);
      if (!f) return { error: { code: 'mfa_factor_not_found' } };
      const now = clock();
      const ok = [-30_000, 0, 30_000].some((d) => totp(f.secret, now + d) === code);
      if (!ok) return { error: { code: 'mfa_verification_failed' } };
      f.status = 'verified'; aal2 = true; return { error: null };
    },
  };
  return { mfa, factors, calls, isAal2: () => aal2 };
}

// 1. QR normalisation: valid data URL, SVG fully percent-encoded, no raw '<' or '#'.
const supabaseStyle = 'data:image/svg+xml;utf-8,<svg viewBox="0 0 2 2"><path fill="#000" d="M0 0h1v1H0z"/></svg>';
const qr = lib.normalizeQrSource(supabaseStyle);
assert.match(qr, /^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
assert.ok(!qr.includes('<') && !qr.includes('#'));
assert.equal(decodeURIComponent(qr.split(',')[1]), '<svg viewBox="0 0 2 2"><path fill="#000" d="M0 0h1v1H0z"/></svg>');
assert.equal(lib.normalizeQrSource('<svg/>'), 'data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E');
assert.equal(lib.normalizeQrSource('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');

// 2. Full enrolment + verification with a real TOTP code, including the manual key path.
{
  const gt = fakeGoTrue();
  const enrolled = await lib.enrollTotpFactor(gt.mfa, 'CTG One Finance');
  const uri = new URL(enrolled.uri);
  assert.equal(uri.protocol, 'otpauth:');
  assert.equal(uri.hostname, 'totp');
  assert.equal(uri.searchParams.get('issuer'), 'CTG One');
  assert.equal(uri.searchParams.get('secret'), enrolled.secret, 'manual key must equal the QR secret');
  assert.match(enrolled.secret, /^[A-Z2-7]{32}$/);
  assert.equal((await gt.mfa.challengeAndVerify({ factorId: enrolled.factorId, code: '000000' })).error.code, 'mfa_verification_failed');
  assert.equal(gt.isAal2(), false);
  const good = totp(enrolled.secret, Date.now());
  assert.equal((await gt.mfa.challengeAndVerify({ factorId: enrolled.factorId, code: good })).error, null);
  assert.equal(gt.isAal2(), true);
}

// 3. Clock drift: phone 2+ steps off is rejected, with an actionable message.
{
  const gt = fakeGoTrue();
  const enrolled = await lib.enrollTotpFactor(gt.mfa, 'CTG One Finance');
  const skewed = totp(enrolled.secret, Date.now() + 5 * 60_000);
  const res = await gt.mfa.challengeAndVerify({ factorId: enrolled.factorId, code: skewed });
  assert.equal(res.error.code, 'mfa_verification_failed');
  assert.match(lib.mfaVerifyErrorMessage(res.error), /hora de tu teléfono/);
  assert.match(lib.mfaVerifyErrorMessage({ code: 'mfa_challenge_expired' }), /QR nuevo/);
  assert.match(lib.mfaVerifyErrorMessage(new Error('x')), /no pudo verificarse/);
}

// 4. Abandoned/duplicate attempts: re-enrolling discards stale unverified factors, never verified ones.
{
  const gt = fakeGoTrue();
  const first = await lib.enrollTotpFactor(gt.mfa, 'CTG One Finance', 1);
  const second = await lib.enrollTotpFactor(gt.mfa, 'CTG One Finance', 1); // same name: would conflict without the purge
  assert.notEqual(first.factorId, second.factorId);
  assert.equal(gt.factors.filter((f) => f.status === 'unverified').length, 1);
  await gt.mfa.challengeAndVerify({ factorId: second.factorId, code: totp(second.secret, Date.now()) });
  gt.factors.push({ id: 'stale', factor_type: 'totp', friendly_name: 'old', status: 'unverified', secret: 'AAAA' });
  await lib.enrollTotpFactor(gt.mfa, 'CTG One Finance', 2);
  assert.ok(gt.factors.some((f) => f.id === second.factorId && f.status === 'verified'), 'verified factor must survive');
  assert.ok(!gt.factors.some((f) => f.id === 'stale'));
}

// 5. Failures are explicit (fail closed), never silent.
await assert.rejects(lib.enrollTotpFactor({ ...fakeGoTrue().mfa, listFactors: async () => ({ data: null, error: { code: 'x' } }) }, 'L'), /MFA_LIST_FAILED/);
await assert.rejects(lib.enrollTotpFactor({ ...fakeGoTrue().mfa, enroll: async () => ({ data: null, error: { code: 'x' } }) }, 'L'), /MFA_ENROLL_FAILED/);

// 6. Both enrolment screens use the shared helper and keep the AAL2 gate.
const [finance, reviewer] = await Promise.all([read('src/app/dashboard/seguridad/mfa/page.tsx'), read('src/components/security/ReviewerMfa.tsx')]);
for (const [name, src] of [['finance', finance], ['reviewer', reviewer]]) {
  assert.match(src, /enrollTotpFactor\(/, `${name} must use the shared enrolment helper`);
  assert.match(src, /mfaVerifyErrorMessage\(/, `${name} must surface actionable verification errors`);
  assert.match(src, /challengeAndVerify/, `${name} must still verify the second factor`);
}
assert.match(finance, /getAuthenticatorAssuranceLevel\(\)[\s\S]*currentLevel !== 'aal2'/, 'finance screen must confirm AAL2 after verifying');
assert.match(finance, /enrollingRef\.current/, 'finance screen must lock concurrent enrolments synchronously');
assert.match(finance, /formatSecretForDisplay\(enrollment\.secret\)/);
assert.ok(!/href=\{enrollment\.uri\}/.test(finance), 'otpauth link can add duplicate entries on desktop');
assert.equal(lib.formatSecretForDisplay('467FIHHFFPS5ITROGLC5U2EVKP53RLXB'), '467F IHHF FPS5 ITRO GLC5 U2EV KP53 RLXB');
assert.equal(lib.formatSecretForDisplay('abcd efgh'), 'ABCD EFGH');
console.log('MFA enrollment invariants: PASS');
