import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { identityRecoveryReviewer, recoveryBody } from '@/lib/auth/identity-recovery';

const bodySchema = z.object({
  notes: z.string().trim().max(2000).optional(),
  kind: z.enum(['CO_CC', 'PASSPORT']),
  country: z.string().regex(/^[A-Z]{2}$/),
  documentNumber: z.string().trim().min(4).max(32),
  legalName: z.string().trim().min(4).max(200),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  authenticityMethod: z.enum(['issuer_registry','supervised_document_check']),
  holderMethod: z.enum(['in_person','supervised_remote']),
  authenticityChecked: z.literal(true),
  holderChecked: z.literal(true),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Origen no autorizado' }, { status: 403 });
  const account = await identityRecoveryReviewer();
  if (!account) return NextResponse.json({ error: 'Se requiere un revisor autorizado con segundo factor.' }, { status: 403 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: 'Solicitud inválida' }, { status: 400 });
  const user = account.user;

  const parsed = bodySchema.safeParse(await recoveryBody(request, 8192));
  if (!parsed.success) return NextResponse.json({ error: 'Solicitud inválida' }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.rpc('approve_kyc_attested_server', {
    p_actor: user.id,
    p_submission: id,
    p_kind: parsed.data.kind,
    p_country: parsed.data.country,
    p_document_number: parsed.data.documentNumber,
    p_legal_name: parsed.data.legalName,
    p_birth_date: parsed.data.birthDate,
    p_authenticity_method: parsed.data.authenticityMethod,
    p_holder_method: parsed.data.holderMethod,
    p_notes: parsed.data.notes ?? null,
  });
  if (error?.message === 'IDENTITY_ALREADY_BOUND' || error?.message === 'PERSON_REVIEW_REQUIRED') {
    const { error: auditError } = await admin.rpc('record_identity_risk_server', {
      p_actor: user.id, p_submission: id,
      p_event: error.message === 'IDENTITY_ALREADY_BOUND' ? 'duplicate_document' : 'identity_match_review',
    });
    if (auditError) console.error('Identity risk event could not be recorded');
  }
  if (error?.message === 'LEGACY_IDENTITY_REVIEW_REQUIRED') {
    return NextResponse.json({ error: 'Completa primero la vinculación de identidades previamente verificadas.' }, { status: 409 });
  }
  if (error?.message === 'PERSON_REVIEW_REQUIRED') {
    return NextResponse.json({ error: 'Existe una coincidencia de identidad que requiere revisión especializada. No se aprobó la solicitud.' }, { status: 409 });
  }
  if (error?.message === 'IDENTITY_ALREADY_BOUND') {
    return NextResponse.json({ error: 'Este documento ya está vinculado a otra cuenta. Revisa el caso y orienta al usuario a recuperar su acceso.' }, { status: 409 });
  }
  if (error) return NextResponse.json({ error: 'No fue posible aprobar la verificación' }, { status: 400 });
  return NextResponse.json({ ok: true });
}



