import { Fragment } from 'react';
import { kycProgress, kycProgressSummary } from '@/lib/account/kyc-progress';
import styles from './KycVisual.module.css';

/** Progreso de la verificación. La información no depende solo del color: lleva texto y resumen accesible. */
export function KycProgress({ status, justSubmitted = false }: { status: string | null | undefined; justSubmitted?: boolean }) {
  const steps = kycProgress(status, justSubmitted);
  return (
    <ol className={`${styles.identity} ${styles.steps}`} aria-label={kycProgressSummary(status, justSubmitted)}>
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
