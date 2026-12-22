import { z } from 'zod';

// Public contract of the PQR channel. Kept free of server-only imports so the form and the API share it.
export const PQR_KINDS = ['PETICION', 'QUEJA', 'RECLAMO', 'SUGERENCIA'] as const;
export const PQR_AREAS = ['GENERAL', 'INVERSION', 'MUTUO_PISAO', 'WALLET', 'CUENTA_Y_DATOS', 'DATOS_PERSONALES', 'EDUCACION', 'OTRO'] as const;
export const PQR_STATUSES = ['RECIBIDO', 'EN_TRAMITE', 'RESUELTO', 'CERRADO'] as const;
// Bump when the privacy notice text the requester accepts changes; stored with every case.
export const PQR_PRIVACY_NOTICE_VERSION = 'pqr-aviso-v1';

export const PQR_KIND_LABEL: Record<(typeof PQR_KINDS)[number], string> = {
  PETICION: 'Petición', QUEJA: 'Queja', RECLAMO: 'Reclamo', SUGERENCIA: 'Sugerencia',
};
export const PQR_AREA_LABEL: Record<(typeof PQR_AREAS)[number], string> = {
  GENERAL: 'General', INVERSION: 'Inversión', MUTUO_PISAO: 'Mutuo PISÁO', WALLET: 'Saldo CTG / wallet',
  CUENTA_Y_DATOS: 'Mi cuenta', DATOS_PERSONALES: 'Datos personales (consulta, actualización o supresión)',
  EDUCACION: 'Educación', OTRO: 'Otro',
};
export const PQR_STATUS_LABEL: Record<(typeof PQR_STATUSES)[number], string> = {
  RECIBIDO: 'Recibido', EN_TRAMITE: 'En trámite', RESUELTO: 'Resuelto', CERRADO: 'Cerrado',
};

export const pqrCreateSchema = z.object({
  kind: z.enum(PQR_KINDS),
  area: z.enum(PQR_AREAS),
  subject: z.string().trim().min(5).max(140),
  description: z.string().trim().min(20).max(4000),
  contactName: z.string().trim().min(2).max(120),
  contactEmail: z.string().trim().toLowerCase().email().max(254),
  acceptDataTreatment: z.literal(true),
  // Honeypot: real people never fill it.
  website: z.string().max(0).optional(),
}).strict();

export const pqrLookupSchema = z.object({
  radicado: z.string().trim().toUpperCase().regex(/^PQR-[0-9]{4}-[0-9]{6,}$/),
  accessCode: z.string().trim().toUpperCase().regex(/^[A-HJ-NP-Z2-9]{10}$/),
}).strict();

export type PqrCreateInput = z.infer<typeof pqrCreateSchema>;
