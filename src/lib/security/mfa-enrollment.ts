// Shared TOTP enrolment helpers for every MFA surface (Finance step-up and
// identity review). They never weaken assurance: they only make enrolment
// repeatable (no orphaned unverified factors) and the QR/URI handling explicit.

export const MFA_ISSUER = 'CTG One';

type FactorLike = { id: string; factor_type?: string; status?: string };

export type MfaEnrollClient = {
  listFactors(): Promise<{ data: { all?: FactorLike[] } | null; error: unknown }>;
  unenroll(params: { factorId: string }): Promise<{ error: unknown }>;
  enroll(params: { factorType: 'totp'; friendlyName: string; issuer: string }): Promise<{
    data: { id: string; totp: { qr_code: string; secret: string; uri: string } } | null;
    error: unknown;
  }>;
};

export type TotpEnrollment = { factorId: string; qrSource: string; secret: string; uri: string };

/**
 * Supabase returns `data:image/svg+xml;utf-8,<svg …>` with the SVG NOT
 * percent-encoded. Re-encode it so the data URL is valid in every browser.
 */
export function normalizeQrSource(value: string): string {
  const trimmed = value.trim();
  const svgStart = trimmed.indexOf('<svg');
  if (svgStart >= 0) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed.slice(svgStart))}`;
  }
  return trimmed;
}

/** Removes unverified TOTP factors left by abandoned attempts (they block re-enrolment by name). */
export async function discardUnverifiedTotpFactors(mfa: MfaEnrollClient): Promise<void> {
  const existing = await mfa.listFactors();
  if (existing.error || !existing.data) throw new Error('MFA_LIST_FAILED');
  const stale = (existing.data.all ?? []).filter(
    (factor) => factor.factor_type === 'totp' && factor.status === 'unverified',
  );
  for (const factor of stale) {
    const result = await mfa.unenroll({ factorId: factor.id });
    if (result.error) throw new Error('MFA_UNENROLL_FAILED');
  }
}

export async function enrollTotpFactor(mfa: MfaEnrollClient, label: string, now = Date.now()): Promise<TotpEnrollment> {
  await discardUnverifiedTotpFactors(mfa);
  const { data, error } = await mfa.enroll({
    factorType: 'totp',
    friendlyName: `${label} ${now}`,
    issuer: MFA_ISSUER,
  });
  if (error || !data?.totp?.secret || !data.totp.qr_code) throw new Error('MFA_ENROLL_FAILED');
  return {
    factorId: data.id,
    qrSource: normalizeQrSource(data.totp.qr_code),
    secret: data.totp.secret,
    uri: data.totp.uri,
  };
}

/** Maps a verification failure to a message the user can act on. Never reveals more than the SDK exposes. */
export function mfaVerifyErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error !== null ? String((error as { code?: unknown }).code ?? '') : '';
  if (code === 'mfa_verification_failed') {
    return 'El código no coincide. Usa el código vigente de tu autenticador y verifica que la hora de tu teléfono esté en automático. Si tu aplicación tiene varias entradas de CTG One de intentos anteriores, elimínalas y usa solo la del QR actual (o genera un QR nuevo).';
  }
  if (code === 'mfa_challenge_expired' || code === 'mfa_factor_not_found') {
    return 'El intento de configuración venció. Pulsa «Configurar autenticador» para generar un QR nuevo.';
  }
  if (code === 'over_request_rate_limit' || code === 'too_many_requests') {
    return 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.';
  }
  return 'El código no pudo verificarse. Usa el código actual de tu autenticador e inténtalo otra vez.';
}

/** Groups the manual key in blocks of 4 so it can be read and typed without mistakes. */
export function formatSecretForDisplay(secret: string): string {
  return secret.replace(/\s+/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim();
}
