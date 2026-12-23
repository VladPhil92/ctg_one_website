'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Award, Eye, Gift, Sparkles, TrendingUp, UsersRound } from 'lucide-react';
import { AccountSurface } from '@/components/dashboard/AccountSurface';
import { CtgoMissionsPanel } from '@/components/dashboard/CtgoMissionsPanel';
import { ReferralRewardsPanel } from '@/components/dashboard/ReferralRewardsPanel';
import { useAuth } from '@/contexts/AuthContext';
import { useDashboardFinancial } from '@/hooks/useDashboardFinancial';
import { computeParticipation, PARTICIPATION_RANKS } from '@/lib/participation/ranks';
import { formatCents } from '@/lib/format';

const number = new Intl.NumberFormat('es-CO');

function Stars({ level }: { level: number }) {
  return <span aria-label={`Nivel ${level} de 3`} className="tracking-widest text-[#e3b653]">{'★'.repeat(level)}<span className="text-white/20">{'★'.repeat(3 - level)}</span></span>;
}

export default function ParticipationPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, profile } = useAuth();
  const { snapshot } = useDashboardFinancial();
  const [qualified, setQualified] = useState<number | null>(null);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace('/iniciar-sesion?next=/dashboard/participacion');
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/accelerate/summary', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json();
        if (data.ok && Number.isSafeInteger(data.counts?.qualified)) setQualified(data.counts.qualified);
      } catch { /* los referidos son opcionales; no se inventan cifras */ }
    })();
    return () => controller.abort();
  }, [isAuthenticated]);

  const committed = snapshot?.investment.state === 'ready' ? snapshot.investment.data.committedCents : null;
  const financing = snapshot?.privateFinancing?.state === 'ready' ? snapshot.privateFinancing.data.investedCents : null;
  // Solo se muestra un total verificado cuando ambas fuentes se leen bien.
  const totalCents = committed !== null && financing !== null ? committed + financing : null;
  const summary = useMemo(() => computeParticipation({
    accountCreatedAt: profile?.created_at ?? null, committedCents: totalCents, qualifiedReferrals: qualified,
  }), [profile?.created_at, totalCents, qualified]);

  if (isLoading || !isAuthenticated) return null;

  const rows = [
    { icon: <Sparkles size={16} />, label: 'Antigüedad', detail: summary.tenureMonths === null ? 'No disponible' : `${number.format(summary.tenureMonths)} ${summary.tenureMonths === 1 ? 'mes' : 'meses'} con nosotros`, level: summary.tenure.level, hint: summary.tenure.next ? `Siguiente nivel a los ${summary.tenure.next} meses` : 'Nivel máximo' },
    { icon: <TrendingUp size={16} />, label: 'Tus aportes', detail: totalCents === null ? 'No disponible' : formatCents(totalCents, 'COP'), level: summary.capital.level, hint: summary.capital.next ? `Siguiente nivel desde ${formatCents(summary.capital.next, 'COP')}` : 'Nivel máximo' },
    { icon: <UsersRound size={16} />, label: 'Referidos verificados', detail: qualified === null ? 'No disponible' : number.format(qualified), level: summary.referrals.level, hint: summary.referrals.next ? `Siguiente nivel con ${summary.referrals.next} ${summary.referrals.next === 1 ? 'referido' : 'referidos'}` : 'Nivel máximo' },
  ];

  return (
    <AccountSurface area="invest" code="ACC-13" eyebrow="CTG One · Participación" title="Tu participación en CTG One"
      description="Cada paso que das con CTG One cuenta. Aquí ves tu rango y lo que te falta para el siguiente."
      icon={<Award size={21} aria-hidden="true" />}>
      <section className="accountPanel">
        <div className="rounded-2xl border border-[#e3b653]/30 bg-[#e3b653]/[.06] p-6 text-center">
          <p className="accountMicro">Tu rango actual</p>
          <strong className="mt-2 block font-outfit text-4xl text-[#f0c668]">{summary.rank}</strong>
          <p className="mt-2 text-sm text-white/75">
            {summary.nextRank
              ? `Te faltan ${summary.pointsToNextRank} ${summary.pointsToNextRank === 1 ? 'punto' : 'puntos'} para ser ${summary.nextRank}.`
              : '¡Has alcanzado el rango más alto! Gracias por crecer con nosotros.'}
          </p>
          <ol className="mt-4 flex flex-wrap justify-center gap-2 text-xs" aria-label="Rangos">
            {PARTICIPATION_RANKS.map(rank => <li key={rank} className={`rounded-full border px-3 py-1 ${rank === summary.rank ? 'border-[#e3b653] bg-[#e3b653] font-bold text-[#171207]' : 'border-white/15 text-white/60'}`}>{rank}</li>)}
          </ol>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {rows.map(row => (
            <article key={row.label} className="rounded-2xl border border-white/10 bg-white/[.025] p-5">
              <p className="accountMicro">{row.icon} {row.label}</p>
              <strong className="mt-3 block break-words font-outfit text-xl text-white">{row.detail}</strong>
              <p className="mt-2 text-sm"><Stars level={row.level} /></p>
              <p className="mt-2 text-xs text-white/55">{row.hint}</p>
            </article>
          ))}
        </div>
        <p className="mt-5 text-xs leading-5 text-white/55">
          Los rangos reconocen tu trayectoria; por ahora no otorgan dinero, CTGO ni descuentos. Los beneficios del ecosistema (acceso anticipado, descuentos en PISÁO, Nvet y más) se anunciarán cuando estén aprobados. Los umbrales son una propuesta y pueden cambiar.
        </p>
        <Link href="/dashboard/transparencia" className="mt-4 mr-6 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]"><Eye size={16} /> Ver el impacto de los proyectos</Link>
        <Link href="/dashboard/accelerate" className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]"><Gift size={16} /> Invita y comparte tu enlace de referidos</Link>
      </section>
      <CtgoMissionsPanel />
      <ReferralRewardsPanel />
    </AccountSurface>
  );
}
