'use client';

import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';

type Rewards = {
  program: { enabled: boolean; pointsPerReferral: number | null; maxRewardedReferrals: number | null };
  totals: { reservedPoints: number; rewardedReferrals: number; reversed: number };
};
const n = new Intl.NumberFormat('es-CO');

/** Muestra los puntos reservados por referidos verificados. No son dinero ni CTGO y aún no se acreditan. */
export function ReferralRewardsPanel() {
  const [data, setData] = useState<Rewards | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch('/api/accelerate/rewards', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
        const body = await res.json();
        if (!res.ok || !body.ok) throw new Error('read');
        setData(body);
      } catch { if (!controller.signal.aborted) setFailed(true); }
    })();
    return () => controller.abort();
  }, []);

  return (
    <section className="accountPanel">
      <div className="accountPanelHeader"><div>
        <p className="accountMicro"><Sparkles size={12} aria-hidden="true" /> Recompensa por invitar</p>
        <h2>Tus puntos por referidos verificados</h2>
        <p>Cuando alguien que invitaste verifica su identidad y completa su primera inversión, ganas puntos de Rewards.</p>
      </div></div>
      {failed ? <p className="text-sm text-white/65" role="alert">No pudimos consultar tus puntos. Intenta más tarde.</p>
        : !data ? <p className="text-sm text-white/55" role="status">Consultando…</p>
        : !data.program.enabled ? <p className="text-sm text-white/75">El programa de puntos por invitar todavía no está activo. Tus invitaciones se siguen registrando y te avisaremos cuando abra.</p>
        : (
          <div className="grid gap-3 sm:grid-cols-3">
            <article className="rounded-2xl border border-[#e3b653]/25 bg-[#e3b653]/[.05] p-5">
              <p className="accountMicro">Puntos reservados</p>
              <strong className="mt-2 block font-outfit text-3xl text-[#f0c668]">{n.format(data.totals.reservedPoints)}</strong>
            </article>
            <article className="rounded-2xl border border-white/10 p-5">
              <p className="accountMicro">Referidos premiados</p>
              <strong className="mt-2 block font-outfit text-3xl text-white">{n.format(data.totals.rewardedReferrals)}</strong>
              <p className="mt-1 text-xs text-white/55">Máximo {n.format(data.program.maxRewardedReferrals ?? 0)} · {n.format(data.program.pointsPerReferral ?? 0)} pts por referido</p>
            </article>
            <article className="rounded-2xl border border-white/10 p-5">
              <p className="accountMicro">Revertidos</p>
              <strong className="mt-2 block font-outfit text-3xl text-white">{n.format(data.totals.reversed)}</strong>
            </article>
          </div>
        )}
      <p className="mt-4 text-xs leading-5 text-white/55">Los puntos no son dinero, no son CTGO y por ahora no se pueden canjear: quedan reservados hasta que Rewards se active. Un premio puede revertirse si la inversión del invitado no se mantiene.</p>
    </section>
  );
}
