import type { Metadata } from 'next';
import { PublicPageShell } from '@/components/PublicPageShell';
import { VantageCreditOverview } from '@/components/credit/VantageCreditOverview';
import { VantageEligibilityChecker } from '@/components/credit/VantageEligibilityChecker';
import { VantageHero } from '@/components/credit/VantageHero';
import styles from '@/components/credit/Vantage.module.css';
import { VANTAGE_MAX_AMOUNT_COP, formatCop } from '@/lib/credit/vantage-credit';

export const metadata: Metadata = {
  title: 'Crédito Vantage por libranza para pensionados y docentes | CTG One',
  description: `Solicita tu estudio de Crédito Vantage hasta ${formatCop(VANTAGE_MAX_AMOUNT_COP)}, según estudio de crédito, en convenio con Vantage Libranza Plus. Para pensionados y docentes del sector público.`,
  alternates: { canonical: 'https://ctgone.com/credito-vantage' },
};

export default function CreditoVantagePage() {
  return (
    <PublicPageShell>
      <div className={`${styles.wrap} space-y-12 pb-20 md:space-y-16`}>
        <VantageHero />
        <VantageEligibilityChecker />
        <VantageCreditOverview />
      </div>
    </PublicPageShell>
  );
}
