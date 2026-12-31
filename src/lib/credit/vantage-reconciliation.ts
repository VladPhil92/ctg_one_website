/** Administrative human review, independent from externally recorded outcomes. */
export const OUTCOME_CHANNELS = ['PORTAL','AUTHORIZED_MANUAL'] as const;
export const OUTCOME_REASONS = ['STATUS','REFERENCE','DATE','AMOUNT','EVIDENCE'] as const;
export type OutcomeChannel = typeof OUTCOME_CHANNELS[number];
export type OutcomeReason = typeof OUTCOME_REASONS[number];
export type OutcomeDisposition = 'MATCHED' | 'DISCREPANCY';
export type OutcomeState = OutcomeDisposition | 'PENDING';
export type TerminalOutcome = 'PROVIDER_REJECTED' | 'DISBURSED';
export const OUTCOME_CHANNEL_LABELS: Record<OutcomeChannel,string> = {PORTAL:'Portal autorizado',AUTHORIZED_MANUAL:'Confirmación manual autorizada'};
export const OUTCOME_REASON_LABELS: Record<OutcomeReason,string> = {STATUS:'Resultado',REFERENCE:'Referencia',DATE:'Fecha',AMOUNT:'Monto de desembolso',EVIDENCE:'Constancia insuficiente'};
export const OUTCOME_STATE_LABELS: Record<OutcomeState,string> = {MATCHED:'Conciliado',DISCREPANCY:'Discrepancia',PENDING:'Por conciliar'};
export type OutcomeReview = {requestId:string; providerVersion:number; outcomeSequence:number; outcome:TerminalOutcome; state:OutcomeState;
  revision:number; channel:OutcomeChannel|null; reason:OutcomeReason|null; reviewedAt:string|null; superseded:boolean};
export type OutcomeSnapshot = {asOf:string;terminal:number;matched:number;discrepancies:number;pending:number;
  rows:OutcomeReview[]; priorities:{requestId:string;state:Exclude<OutcomeState,'MATCHED'>;outcome:TerminalOutcome;recordedAt:string}[]};
export function isOutcomeChannel(value:unknown): value is OutcomeChannel {return typeof value==='string' && (OUTCOME_CHANNELS as readonly string[]).includes(value);}
export function isOutcomeReason(value:unknown): value is OutcomeReason {return typeof value==='string' && (OUTCOME_REASONS as readonly string[]).includes(value);}
