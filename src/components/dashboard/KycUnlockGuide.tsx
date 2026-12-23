import { ShieldCheck } from 'lucide-react';

// Factual copy only. Each capability below requires verified identity in server/database code:
// wallet top-ups (/api/wallet/deposits), PISÁO mutuo (/api/dashboard/pisao-loans) and
// CTG Craft Beer orders (investment checkout RPC). No review-time promise is made on purpose.
export const KYC_UNLOCKS = [
  'Recargar tu Saldo CTG por transferencia, Bre-B o criptomonedas.',
  'Prestar capital con el mutuo con interés de Grupo PISÁO.',
  'Participar en los lotes de CTG Craft Beer.',
] as const;

export const KYC_REQUIREMENTS = [
  'Un documento de identidad vigente.',
  'Foto del frente y del reverso, completas y legibles.',
  'Archivos de hasta 8 MB cada uno (imagen o PDF).',
] as const;

export function KycUnlockGuide() {
  return (
    <section className="accountPanel" aria-labelledby="kyc-guide-title">
      <div className="accountPanelHeader">
        <div>
          <p className="accountMicro">Antes de empezar</p>
          <h2 id="kyc-guide-title">Qué desbloquea tu verificación</h2>
          <p>Sin identidad verificada, las funciones financieras de tu cuenta permanecen cerradas.</p>
        </div>
        <div className="accountNode"><ShieldCheck size={17} /></div>
      </div>
      <ul className="accountList">
        {KYC_UNLOCKS.map(item => <li key={item}>{item}</li>)}
      </ul>
      <p className="accountMicro">Qué necesitas</p>
      <ul className="accountList">
        {KYC_REQUIREMENTS.map(item => <li key={item}>{item}</li>)}
      </ul>
      <p>Tu documento lo revisa personal autorizado y se vincula a una sola cuenta. No se comparte con otros usuarios.</p>
    </section>
  );
}
