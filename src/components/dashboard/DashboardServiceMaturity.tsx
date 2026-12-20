import { getCapabilityProof, getPublicProofStatus, type PublicProofStatus } from '@/data/technology-proof';

const labels: Record<PublicProofStatus, string> = {
  LIVE: 'Operativo',
  BETA: 'Beta',
  PARTIAL: 'Disponibilidad parcial',
  'IN DEVELOPMENT': 'En desarrollo',
  ROADMAP: 'Hoja de ruta',
};

export function DashboardServiceMaturity({ service }: { service: 'wallet' | 'rewards' }) {
  const status = getPublicProofStatus(getCapabilityProof(service === 'wallet' ? 'wallet-account' : 'rewards-foundation'));
  return <span className="rounded-full border border-[#e3b653]/25 bg-[#e3b653]/5 px-2.5 py-1 text-xs font-medium text-[#e3b653]">{labels[status]}</span>;
}
