import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { canAccessIdentityReview } from '@/lib/auth/identity-review-access';

const bodySchema = z.object({
  notes: z.string().trim().max(2000).optional(),
  kind: z.enum(['CO_CC', 'PASSPORT']),
  country: z.string().regex(/^[A-Z]{2}$/),
  documentNumber: z.string().trim().min(4).max(32),
  legalName: z.string().trim().min(4).max(200),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  authenticityChecked: z.literal(true),
  holderChecked: z.literal(true),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const allowedOrigin = process.env.NEXT_PUBLIC_SITE_URL || 'https://ctgone.com';
  if (request.headers.get('origin') !== new URL(allowedOrigin).origin) {
    return NextResponse.json({ error: 'Origen no autorizado' }, { status: 403 });
  }
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError || !assurance || (assurance.nextLevel === 'aal2' && assurance.currentLevel !== 'aal2')) {
    return NextResponse.json({ error: 'Se requiere verificar el segundo factor' }, { status: 403 });
  }

  const { data: isAdmin, error: adminCheckError } = await supabase.rpc('is_admin');
  if (adminCheckError || isAdmin !== true) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  }

  // Owner decision: only Finance, Audit and Superadmin handle identity review.
  const { data: investmentRole, error: roleError } = await supabase.rpc('get_investment_role');
  if (roleError || !canAccessIdentityReview(investmentRole)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: 'Solicitud inválida' }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.rpc('approve_kyc_unique_identity_server', {
    p_actor_user_id: user.id,
    p_submission_id: id,
    p_kind: parsed.data.kind,
    p_country: parsed.data.country,
    p_document_number: parsed.data.documentNumber,
    p_legal_name: parsed.data.legalName,
    p_birth_date: parsed.data.birthDate,
    p_authenticity_checked: parsed.data.authenticityChecked,
    p_holder_checked: parsed.data.holderChecked,
    p_admin_notes: parsed.data.notes ?? null,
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

