import { QrCode, ReceiptText, ShieldCheck, WalletCards } from 'lucide-react';
import styles from './TopupVisual.module.css';

const STEPS = [
  { icon: QrCode, title: 'Escanea el QR', text: 'Desde la app de tu banco, con el QR de esta página.' },
  { icon: ReceiptText, title: 'Transfiere el monto', text: 'Haz la transferencia normal de banco a banco y guarda el comprobante.' },
  { icon: WalletCards, title: 'Sube el comprobante', text: 'Indica el monto exacto y la referencia que aparece en él.' },
  { icon: ShieldCheck, title: 'Verificamos y acreditamos', text: 'Se suma a tu Saldo CTG cuando se confirma el movimiento en el banco.' },
] as const;

/** Guía visual de cómo recargar. Solo presentación: no promete plazos ni cambia el saldo. */
export function TopupHowTo() {
  return (
    <ol className={`${styles.money} ${styles.how}`} aria-label="Cómo recargar tu Saldo CTG en cuatro pasos">
      {STEPS.map((step, index) => (
        <li key={step.title}>
          <span className={styles.howNum} aria-hidden="true">{index + 1}</span>
          <span className={styles.howTitle}><step.icon size={14} aria-hidden="true" className="inline mr-1.5 -mt-0.5" />{step.title}</span>
          <span className={styles.howText}>{step.text}</span>
        </li>
      ))}
    </ol>
  );
}
