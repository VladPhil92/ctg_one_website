import { Beer, CheckCircle2, HandCoins, ShieldCheck, WalletCards } from 'lucide-react';
import styles from './KycVisual.module.css';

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

// One icon per KYC_UNLOCKS entry, same order. Decoration only.
const UNLOCK_ICONS = [WalletCards, HandCoins, Beer] as const;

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
      <ul className={`${styles.identity} ${styles.unlocks}`}>
        {KYC_UNLOCKS.map((item, index) => {
          const Icon = UNLOCK_ICONS[index];
          return (
            <li key={item}>
              {Icon && <span className={styles.unlockIcon} aria-hidden="true"><Icon size={16} /></span>}
              <span className={styles.unlockText}>{item}</span>
            </li>
          );
        })}
      </ul>
      <p className="accountMicro">Qué necesitas</p>
      <ul className={`${styles.identity} ${styles.checks}`}>
        {KYC_REQUIREMENTS.map(item => <li key={item}><CheckCircle2 size={15} aria-hidden="true" />{item}</li>)}
      </ul>
      <p>Tu documento lo revisa personal autorizado y se vincula a una sola cuenta. No se comparte con otros usuarios.</p>
    </section>
  );
}
