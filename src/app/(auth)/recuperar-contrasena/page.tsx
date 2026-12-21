'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { Button } from '@/components/ui/Button';
import { AuthInput } from '@/components/auth/AuthInput';
import { useLanguage } from '@/contexts/LanguageContext';
import { authErrorMessage, normalizeEmail } from '@/lib/auth/client-policy';

const schema = z.object({ email: z.string().trim().email() });

export default function RecuperarContrasenaPage() {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tokenHash, setTokenHash] = useState<string | null>(null);
  const [codeMode, setCodeMode] = useState(false);
  const [otp, setOtp] = useState('');
  const [invalidLink, setInvalidLink] = useState(false);

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const hash = fragment.get('token_hash');
    if (hash) {
      // Keep the bearer credential out of server URLs and browser history.
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      if (/^[a-f0-9]{56,128}$/i.test(hash)) setTokenHash(hash);
      else setInvalidLink(true);
    }
    if (new URLSearchParams(window.location.search).get('error') === 'invalid_link') setInvalidLink(true);
  }, []);

  const copy = es
    ? {
        title: 'Recuperar contraseña',
        subtitle: 'Te enviaremos un enlace seguro para definir una contraseña nueva.',
        email: 'Correo electrónico',
        invalidEmail: 'Ingresa un correo electrónico válido.',
        unavailable: 'La recuperación de contraseña no está disponible en este momento.',
        submit: 'Enviar enlace',
        back: 'Volver a iniciar sesión',
        sentTitle: 'Revisa tu correo',
        sentPrefix: 'Si existe una cuenta asociada a',
        sentSuffix: 'recibirás un enlace para restablecer la contraseña.',
        codeOption: 'Ya tengo un código',
        codeLabel: 'Código de recuperación',
        codeInvalid: 'Ingresa el correo y el código de seis dígitos recibido.',
        verify: 'Validar código',
        confirmTitle: 'Confirma la recuperación de tu cuenta',
        confirmDescription: 'Continúa para verificar el enlace y elegir una contraseña nueva.',
        confirm: 'Continuar',
        invalidLink: 'No pudimos validar la recuperación. Usa el último correo recibido o solicita uno nuevo. Si el enlace antiguo falla, ábrelo en el navegador donde lo solicitaste.',
        resend: 'Solicitar un enlace nuevo',
        invalidLink: 'El enlace de recuperación venció, ya fue usado o no se pudo validar. Solicita uno nuevo y ábrelo una sola vez.',
      }
    : {
        title: 'Recover password',
        subtitle: 'We will send you a secure link to choose a new password.',
        email: 'Email',
        invalidEmail: 'Enter a valid email address.',
        unavailable: 'Password recovery is not available right now.',
        submit: 'Send recovery link',
        back: 'Back to sign in',
        sentTitle: 'Check your email',
        sentPrefix: 'If an account is associated with',
        sentSuffix: 'you will receive a password-reset link.',
        codeOption: 'I have a code',
        codeLabel: 'Recovery code',
        codeInvalid: 'Enter your email and the six-digit code you received.',
        verify: 'Verify code',
        confirmTitle: 'Confirm account recovery',
        confirmDescription: 'Continue to verify the link and choose a new password.',
        confirm: 'Continue',
        invalidLink: 'We could not verify recovery. Use the latest email or request a new one. If an older link fails, open it in the browser where you requested it.',
        resend: 'Request a new link',
        invalidLink: 'The recovery link expired, was already used or could not be validated. Request a new one and open it only once.',
      };

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('error') === 'invalid_link') {
      setError(copy.invalidLink);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [es]);

  const handleSubmit = async () => {
    if (isSubmitting) return;
    setError(null);
    setInvalidLink(false);

    const normalizedEmail = normalizeEmail(email);
    const parsed = schema.safeParse({ email: normalizedEmail });
    if (!parsed.success) {
      setError(copy.invalidEmail);
      return;
    }
    if (!isSupabaseConfigured) {
      setError(copy.unavailable);
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createClient();
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
        redirectTo: `${siteUrl}/auth/callback?next=/restablecer-contrasena`,
      });
      if (resetError) throw resetError;
      setEmail(parsed.data.email);
      setSentEmail(parsed.data.email);
    } catch (err) {
      setError(authErrorMessage(err, locale, 'recovery'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const verifyRecovery = async () => {
    if (isSubmitting) return;
    setError(null);
    setInvalidLink(false);
    const normalizedEmail = normalizeEmail(email);
    if (!tokenHash && (!schema.safeParse({ email: normalizedEmail }).success || !/^\d{6}$/.test(otp))) {
      setError(copy.codeInvalid);
      return;
    }
    setIsSubmitting(true);
    try {
      const result = await fetch('/api/account/recovery/verify', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tokenHash ? { tokenHash } : { email: normalizedEmail, token: otp }),
      });
      if (!result.ok) {
        setError(copy.invalidLink);
        return;
      }
      setTokenHash(null);
      setOtp('');
      window.location.replace('/restablecer-contrasena');
    } catch {
      setError(copy.invalidLink);
    } finally { setIsSubmitting(false); }
  };

  const restart = () => {
    setTokenHash(null); setSentEmail(null); setCodeMode(false); setOtp(''); setError(null); setInvalidLink(false);
  };

  if (tokenHash || codeMode) {
    return (
      <form noValidate onSubmit={event => { event.preventDefault(); void verifyRecovery(); }}>
        <h1 className="mb-3 font-outfit text-xl font-semibold text-white">{tokenHash ? copy.confirmTitle : copy.codeOption}</h1>
        {tokenHash ? <p className="mb-6 text-sm leading-relaxed text-text-muted">{copy.confirmDescription}</p> : <>
          <AuthInput label={copy.email} type="email" value={email} onChange={setEmail} autoComplete="email" required />
          <AuthInput label={copy.codeLabel} value={otp} onChange={setOtp} inputMode="numeric" autoComplete="one-time-code" required />
        </>}
        {error && <p role="alert" className="mb-4 text-sm text-red-400">{error}</p>}
        <Button type="submit" loading={isSubmitting} variant="primary" size="md" fullWidth>{tokenHash ? copy.confirm : copy.verify}</Button>
        <button type="button" onClick={restart} disabled={isSubmitting} className="mt-4 min-h-11 w-full text-sm text-accent hover:underline">{copy.resend}</button>
      </form>
    );
  }

  if (sentEmail) {
    return (
      <div className="text-center">
        <h1 className="mb-3 font-outfit text-xl font-semibold text-white">{copy.sentTitle}</h1>
        <p className="text-sm leading-relaxed text-text-muted">
          {copy.sentPrefix} <strong className="break-all text-white">{sentEmail}</strong>, {copy.sentSuffix}
        </p>
        <button type="button" onClick={() => setCodeMode(true)} className="mt-4 min-h-11 w-full text-sm text-accent hover:underline">{copy.codeOption}</button>
        <button type="button" onClick={restart} className="min-h-11 w-full text-sm text-text-muted hover:underline">{copy.resend}</button>
        <Link href="/iniciar-sesion" className="mt-6 inline-flex min-h-11 items-center text-sm text-accent hover:underline">{copy.back}</Link>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); void handleSubmit(); }}>
      <h1 className="mb-1 font-outfit text-2xl font-semibold tracking-tight text-white">{copy.title}</h1>
      <p className="mb-8 text-sm leading-relaxed text-text-muted">{copy.subtitle}</p>
      <AuthInput label={copy.email} type="email" value={email} onChange={setEmail} autoComplete="email" inputMode="email" required />
      {(error || invalidLink) && <p role="alert" className="mb-4 text-sm leading-relaxed" style={{ color: 'var(--error)' }}>{error || copy.invalidLink}</p>}
      <Button type="submit" loading={isSubmitting} variant="primary" size="md" fullWidth>
        {copy.submit}
      </Button>
      <button type="button" onClick={() => { setCodeMode(true); setError(null); }} className="mt-4 min-h-11 w-full text-sm text-accent hover:underline">{copy.codeOption}</button>
      <p className="mt-6 text-center text-xs text-text-dim">
        <Link href="/iniciar-sesion" className="inline-flex min-h-11 items-center text-accent hover:underline">{copy.back}</Link>
      </p>
    </form>
  );
}