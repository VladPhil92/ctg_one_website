'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { normalizeEmail } from '@/lib/auth/client-policy';
import { safeRedirectPath } from '@/lib/security/safe-redirect';
import { useLanguage } from '@/contexts/LanguageContext';
import { AuthInput } from '@/components/auth/AuthInput';
import { Button } from '@/components/ui/Button';
import { z } from 'zod';

export default function VerifyEmailPage() {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error' | 'invalid'>('idle');

  async function resend(event: React.FormEvent) {
    event.preventDefault();
    if (state === 'busy') return;
    const address = normalizeEmail(email);
    if (!z.string().email().safeParse(address).success) { setState('invalid'); return; }
    if (!isSupabaseConfigured) { setState('error'); return; }
    setState('busy');
    try {
      const site = process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin;
      const next = safeRedirectPath(new URLSearchParams(window.location.search).get('next'), '/dashboard');
      const { error } = await createClient().auth.resend({
        type: 'signup', email: address,
        options: { emailRedirectTo: site + '/auth/callback?next=' + encodeURIComponent(next) },
      });
      setState(error ? 'error' : 'sent');
    } catch { setState('error'); }
  }

  return <form onSubmit={resend} className="space-y-4">
    <h1 className="font-outfit text-2xl font-semibold text-white">{es ? 'Confirma tu correo' : 'Confirm your email'}</h1>
    <p className="text-sm text-text-muted">{es ? 'Abre el enlace de confirmación que recibiste. Revisa también la carpeta de spam.' : 'Open the confirmation link in your email. Check your spam folder too.'}</p>
    <AuthInput label={es ? 'Correo electrónico' : 'Email'} type="email" value={email} onChange={setEmail} autoComplete="email" required />
    <Button type="submit" loading={state === 'busy'} variant="primary" size="md" fullWidth>{es ? 'Reenviar confirmación' : 'Resend confirmation'}</Button>
    <div role="status" className="text-sm text-text-muted">
      {state === 'sent' && (es ? 'Si corresponde a una cuenta pendiente, recibirás un enlace. Espera unos minutos antes de repetir.' : 'If this address has a pending account, you will receive a link. Wait a few minutes before retrying.')}
      {state === 'invalid' && (es ? 'Ingresa un correo válido.' : 'Enter a valid email.')}
      {state === 'error' && (es ? 'No se pudo solicitar el correo. Inténtalo más tarde.' : 'Unable to request the email. Try again later.')}
    </div>
    <Link href="/iniciar-sesion" className="inline-flex min-h-11 items-center text-sm text-accent">{es ? 'Volver a iniciar sesión' : 'Back to sign in'}</Link>
  </form>;
}
