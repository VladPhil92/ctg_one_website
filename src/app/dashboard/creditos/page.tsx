'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Landmark } from 'lucide-react';

import { AccountSurface } from '@/components/dashboard/AccountSurface';
import { VantageCreditOverview } from '@/components/credit/VantageCreditOverview';
import { VantageRequestPanel } from '@/components/credit/VantageRequestPanel';
import { VantageEligibilityChecker } from '@/components/credit/VantageEligibilityChecker';
import { useAuth } from '@/contexts/AuthContext';

export default function CreditosDashboardPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace('/iniciar-sesion?next=/dashboard/creditos');
  }, [isAuthenticated, isLoading, router]);

  if (isLoading || !isAuthenticated) return null;

  return (
    <AccountSurface
      area="money"
      code="CRD-15"
      eyebrow="Crédito Vantage · Libranza"
      title="Créditos"
      description="Solicita el estudio de un crédito por libranza en convenio con Vantage Libranza Plus, para pensionados y docentes del sector público. El capital y el cobro por libranza son de Vantage."
      icon={<Landmark size={21} aria-hidden="true" />}
    >
      <VantageRequestPanel />
      <section className="accountPanel">
        <div className="accountNotice warning">
          <Landmark size={18} aria-hidden="true" />
          <div>
            <strong>Un asesor de CTG One gestiona tu estudio, también por WhatsApp.</strong>
            <p>Si se aprueba, Vantage Libranza Plus desembolsa el crédito directamente en tu cuenta de pagaduría (pensión o mesada) y cobra por libranza. No pasa por tu Wallet.</p>
          </div>
        </div>
        <VantageEligibilityChecker />
      </section>
      <section className="accountPanel">
        <VantageCreditOverview showPieces={false} />
      </section>
    </AccountSurface>
  );
}
