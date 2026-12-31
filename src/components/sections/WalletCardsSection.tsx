'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, CreditCard, WalletCards } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { CTG_WALLET_URL } from '@/lib/constants';

const cards = [
  { name: 'Black', image: 'ctg-one-black.webp', es: 'Negro metálico', en: 'Brushed black' },
  { name: 'Titanium', image: 'ctg-one-titanium.webp', es: 'Azul medianoche', en: 'Midnight blue' },
  { name: 'Pearl', image: 'ctg-one-pearl.webp', es: 'Blanco perlado', en: 'Pearl white' },
] as const;
const endpoint = '/api/wallet/card-waitlist';
const returnTo = encodeURIComponent('/#tarjetas-fisicas');
type State = 'loading' | 'ready' | 'joined' | 'error' | 'unauthenticated';

export function WalletCardsSection() {
  const { locale } = useLanguage();
  const { isAuthenticated, isLoading, userId } = useAuth();
  const es = locale === 'es';
  const [state, setState] = useState<State>('loading');
  const [stateUser, setStateUser] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const currentState = userId === stateUser ? state : 'loading';

  useEffect(() => {
    if (!isAuthenticated || !userId) return;
    const controller = new AbortController();
    setState('loading');
    setStateUser(userId);
    fetch(endpoint, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) return 'unauthenticated' as const;
        if (!response.ok) throw new Error('waitlist');
        const data = await response.json();
        return data.joined === true ? 'joined' as const : 'ready' as const;
      })
      .then((next) => { if (!controller.signal.aborted) setState(next); })
      .catch(() => { if (!controller.signal.aborted) setState('error'); });
    return () => controller.abort();
  }, [isAuthenticated, userId]);

  async function changeMembership(join: boolean) {
    if (busy || !userId) return;
    const requestedUser = userId;
    setBusy(true);
    try {
      const response = await fetch(endpoint, { method: join ? 'POST' : 'DELETE', headers: { 'X-CTG-Waitlist': '1' } });
      if (response.status === 401) {
        setStateUser(requestedUser);
        setState('unauthenticated');
        return;
      }
      if (!response.ok) throw new Error('waitlist');
      const data = await response.json();
      setStateUser(requestedUser);
      setState(data.joined === true ? 'joined' : 'ready');
    } catch {
      setStateUser(requestedUser);
      setState('error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="tarjetas-fisicas" aria-labelledby="wallet-cards-title" className="scroll-mt-28 border-b border-white/10 bg-[#0a121b] py-16 text-white sm:py-20">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-12">
        <div className="grid gap-8 lg:grid-cols-[1fr_0.9fr] lg:items-end">
          <div>
            <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-[#e3b653]"><WalletCards size={20} aria-hidden="true" /> CTG One Wallet</p>
            <h2 id="wallet-cards-title" className="max-w-3xl font-outfit text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
              {es ? 'Tu cuenta y tus activos en CTG One.' : 'Your account and assets in CTG One.'}
            </h2>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/75">
              {es ? 'Consulta tu saldo y movimientos cuando estén habilitados para tu cuenta. Las funciones de pago, ahorro y otras operaciones se habilitan por fases. Conoce las opciones de inversión y las condiciones de cada servicio.' : 'View your balance and activity when enabled for your account. Payments, savings and other operations roll out in phases. Explore investment options and the terms of each service.'}
            </p>
            <div className="mt-6 flex flex-col flex-wrap gap-3 sm:flex-row">
              <Link href={isAuthenticated ? '/dashboard' : '/registro'} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#e3b653] px-5 py-3 font-semibold text-[#101010] transition-colors hover:bg-[#f0ce80]">
                {isAuthenticated ? (es ? 'Ir a mi cuenta' : 'Go to my account') : (es ? 'Abrir mi cuenta' : 'Open my account')} <ArrowUpRight size={17} aria-hidden="true" />
              </Link>
              <a href={CTG_WALLET_URL} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/20 px-5 py-3 font-semibold transition-colors hover:bg-white/10">
                {es ? 'Abrir Wallet' : 'Open Wallet'} <ArrowUpRight size={17} aria-hidden="true" />
              </a>
              <Link href="/wallet" className="inline-flex min-h-12 items-center gap-2 px-2 text-sm font-semibold text-slate-200 underline underline-offset-4">{es ? 'Ver funciones disponibles' : 'View available features'}</Link>
            </div>
          </div>
          <div className="rounded-2xl border border-[#e3b653]/30 bg-[#e3b653]/[0.055] p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-3">
              <CreditCard size={22} className="text-[#e3b653]" aria-hidden="true" />
              <h3 className="font-outfit text-xl font-semibold">{es ? 'Tarjetas físicas CTG One' : 'CTG One physical cards'}</h3>
              <span className="rounded-full border border-[#e3b653]/35 px-3 py-1 text-xs font-medium text-[#f2d58e]">{es ? 'En desarrollo' : 'In development'}</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-white/75">
              {es ? 'La adquisición y emisión de tarjetas físicas aún están en proceso. Inscríbete en la lista de espera para recibir información cuando estén disponibles. No implica compra, pago, depósito ni aprobación.' : 'Physical card acquisition and issuance are still in development. Join the waitlist for availability updates. No purchase, payment, deposit or approval is implied.'}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-white/65">{es ? 'Al inscribirte autorizas el contacto sobre este lanzamiento.' : 'By joining, you consent to contact about this launch.'} <Link href="/privacidad" className="underline underline-offset-2">{es ? 'Política de privacidad' : 'Privacy policy'}</Link>.</p>
            <div className="mt-4" aria-live="polite">
              {isLoading ? <p className="text-sm text-white/70">{es ? 'Cargando…' : 'Loading…'}</p> : !isAuthenticated || currentState === 'unauthenticated' ? (
                <div className="flex flex-wrap gap-3">
                  <Link href={`/registro?next=${returnTo}`} className="inline-flex min-h-12 items-center rounded-xl bg-[#e3b653] px-4 py-3 text-sm font-semibold text-black">{es ? 'Unirme a la lista de espera' : 'Join the waitlist'}</Link>
                  <Link href={`/iniciar-sesion?next=${returnTo}`} className="inline-flex min-h-12 items-center px-2 text-sm font-semibold underline underline-offset-4">{es ? 'Ya tengo cuenta' : 'I have an account'}</Link>
                </div>
              ) : currentState === 'loading' ? <p className="text-sm text-white/70">{es ? 'Consultando inscripción…' : 'Checking membership…'}</p> : (
                <>
                  {currentState === 'joined' ? <>
                    <p className="text-sm font-semibold text-[#a6e6c0]">{es ? 'Estás en la lista de espera.' : 'You are on the waitlist.'}</p>
                    <button type="button" disabled={busy} onClick={() => void changeMembership(false)} className="mt-2 min-h-11 text-sm font-medium underline underline-offset-4 disabled:opacity-50">{es ? 'Retirar mi inscripción' : 'Leave the waitlist'}</button>
                  </> : <>
                    {currentState === 'error' && <p role="alert" className="mb-3 text-sm text-[#f6c2ad]">{es ? 'No pudimos verificar o guardar tu inscripción. Intenta nuevamente.' : 'We could not verify or save your membership. Please try again.'}</p>}
                    <button type="button" disabled={busy} onClick={() => void changeMembership(true)} className="min-h-12 rounded-xl bg-[#e3b653] px-4 py-3 text-sm font-semibold text-black disabled:opacity-50">{busy ? (es ? 'Guardando…' : 'Saving…') : (es ? 'Unirme a la lista de espera' : 'Join the waitlist')}</button>
                  </>}
                </>
              )}
            </div>
          </div>
        </div>
        <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {cards.map((card) => (
            <figure key={card.name} className="group min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#111c28] transition-colors hover:border-white/30">
              <Image src={`/images/wallet/${card.image}`} alt={`CTG One ${card.name} — ${es ? card.es : card.en}`} width={1200} height={800} sizes="(max-width: 639px) 100vw, 33vw" className="aspect-[3/2] max-h-56 w-full object-contain motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-[1.025]" />
              <figcaption className="flex flex-wrap items-center justify-between gap-2 px-4 py-4">
                <span className="font-outfit text-lg font-semibold">CTG One {card.name}</span>
                <span className="text-sm text-white/65">{es ? card.es : card.en}</span>
              </figcaption>
            </figure>
          ))}
        </div>
        <p className="mt-4 text-sm text-white/60">{es ? 'Diseños conceptuales. La disponibilidad, características y condiciones finales se comunicarán antes del lanzamiento.' : 'Concept designs. Final availability, features and terms will be communicated before launch.'}</p>
      </div>
    </section>
  );
}
