import { Fragment } from 'react';
import { mfaProgress, mfaProgressSummary } from '@/lib/account/mfa-progress';
import styles from './KycVisual.module.css';

/** Progreso de la configuración MFA. Texto, aria-current y resumen accesible: no depende solo del color. */
export function SecurityProgress(props: { aal2: boolean; hasVerifiedFactor: boolean; enrolling: boolean }) {
  const steps = mfaProgress(props);
  return (
    <ol className={`${styles.identity} ${styles.steps}`} aria-label={mfaProgressSummary(props)}>
      {steps.map((step, index) => (
        <Fragment key={step.key}>
          {index > 0 && <li className={styles.bar} data-done={steps[index - 1].status === 'done' && step.status !== 'todo'} aria-hidden="true" />}
          <li className={styles.step} data-status={step.status} aria-current={step.status === 'current' ? 'step' : undefined}>
            <span className={styles.dot} aria-hidden="true" />{step.label}
          </li>
        </Fragment>
      ))}
    </ol>
  );
}
