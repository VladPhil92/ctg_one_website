import { Fragment } from 'react';
import { recoveryProgress, recoveryProgressSummary } from '@/lib/account/recovery-progress';
import styles from './KycVisual.module.css';

/** Progreso de una solicitud de recuperación. Texto, aria-current y resumen accesible: no depende solo del color. */
export function RecoveryProgress({ status }: { status: string | null | undefined }) {
  const steps = recoveryProgress(status);
  return (
    <ol className={`${styles.identity} ${styles.steps}`} aria-label={recoveryProgressSummary(status)}>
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
