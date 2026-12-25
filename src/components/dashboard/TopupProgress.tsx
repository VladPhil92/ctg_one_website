import { Fragment } from 'react';
import { topupProgress, topupProgressSummary } from '@/lib/account/topup-progress';
import type { TopupClaimState } from '@/lib/account/topup-claims';
import styles from './TopupVisual.module.css';

/** Progreso de una recarga. La información no depende solo del color: lleva texto y resumen accesible. */
export function TopupProgress({ state }: { state: TopupClaimState }) {
  const steps = topupProgress(state);
  return (
    <ol className={`${styles.money} ${styles.steps}`} aria-label={topupProgressSummary(state)}>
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
