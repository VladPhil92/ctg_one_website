import type { Metadata } from 'next';
import { PublicPageShell } from '@/components/PublicPageShell';
import { VantageCreditOverview } from '@/components/credit/VantageCreditOverview';
import { VantageEligibilityChecker } from '@/components/credit/VantageEligibilityChecker';
import { VANTAGE_LEGAL_NOTICE, VANTAGE_MAX_AMOUNT_COP, formatCop } from '@/lib/credit/vantage-credit';

export const metadata: Metadata = {
  title: 'Crédito Vantage por libranza para pensionados y docentes | CTG One',
  description: `Solicita tu estudio de Crédito Vantage hasta ${formatCop(VANTAGE_MAX_AMOUNT_COP)}, según estudio de crédito, en convenio con Vantage Libranza Plus. Para pensionados y docentes del sector público.`,
  alternates: { canonical: 'https://ctgone.com/credito-vantage' },
};

export default function CreditoVantagePage() {
  return (
    <PublicPageShell>
      <section className="mx-auto max-w-5xl px-6 pb-20 text-white">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#e3b653]">Crédito Vantage · Libranza</p>
        <h1 className="mt-2 font-outfit text-4xl font-semibold leading-tight sm:text-5xl">Crédito por libranza para pensionados y docentes</h1>
        <p className="mt-4 max-w-2xl text-base text-white/70">
          Solicita un estudio de crédito de hasta {formatCop(VANTAGE_MAX_AMOUNT_COP)}, según tu capacidad de pago. Es un crédito de Vantage Libranza Plus, que aporta el capital y cobra por libranza; CTG One Technology lo promueve y procesa tu estudio.
        </p>
        <div className="mt-10 space-y-10">
          <VantageEligibilityChecker />
          <VantageCreditOverview />
        </div>
        <p className="sr-only">{VANTAGE_LEGAL_NOTICE}</p>
      </section>
    </PublicPageShell>
  );
}
