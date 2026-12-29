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
  openGraph: {
    type: 'website', locale: 'es_CO', siteName: 'CTG One', url: 'https://ctgone.com/credito-vantage',
    title: 'Crédito Vantage por libranza para pensionados y docentes | CTG One',
    description: 'Solicita el estudio de tu crédito por libranza en convenio con Vantage Libranza Plus. Sujeto a estudio de crédito y convenio vigente.',
    images: [{ url: '/images/credito-vantage/alianza-ctg-vantage.webp', width: 576, height: 576, alt: 'CTG One Technology y Vantage Libranza Plus' }],
  },
  twitter: {
    card: 'summary', title: 'Crédito Vantage por libranza | CTG One',
    description: 'Estudio de crédito por libranza para pensionados y docentes del sector público, en convenio con Vantage Libranza Plus.',
    images: ['/images/credito-vantage/alianza-ctg-vantage.webp'],
  },
};

// Vantage Libranza Plus concede y cobra el crédito; CTG One Technology lo promueve y gestiona el estudio. Sin tasas, plazos ni cuotas.
const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'Crédito por libranza Vantage para pensionados y docentes',
  serviceType: 'Estudio de crédito por libranza',
  url: 'https://ctgone.com/credito-vantage',
  areaServed: { '@type': 'Country', name: 'Colombia' },
  audience: { '@type': 'Audience', audienceType: 'Pensionados y docentes del sector público' },
  provider: { '@type': 'Organization', name: 'Vantage Libranza Plus' },
  broker: { '@type': 'Organization', name: 'CTG One Technology', url: 'https://ctgone.com' },
  description: 'Solicitud de estudio de crédito por libranza, sujeto a estudio de crédito y convenio vigente.',
};

export default function CreditoVantagePage() {
  return (
    <PublicPageShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <div className={`${styles.wrap} space-y-12 pb-20 md:space-y-16`}>
        <VantageHero />
        <VantageEligibilityChecker />
        <VantageCreditOverview />
      </div>
    </PublicPageShell>
  );
}
