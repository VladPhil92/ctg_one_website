import 'server-only';

import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext } from '@/lib/supabase/server';
import { evaluateFinancialAuthAssurance } from '@/lib/security/financial-auth-assurance';

// Guard for the two COP top-up steps that attest or credit money (verify the
// bank movement, reconcile into Saldo CTG). Besides being an administrator the
// session must have completed MFA (aal2), so a stolen password or an unattended
// browser cannot credit balances. The database still re-checks authorization.
export async function authorizeWalletTopupMutation(request: Request): Promise<{ userId: string } | NextResponse> {
  const context = await createAuthenticatedRequestContext(request);
  if (!context) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

  const { data: isAdmin, error: adminCheckError } = await context.supabase.rpc('is_admin');
  if (adminCheckError || isAdmin !== true) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  }

  const assurance = await evaluateFinancialAuthAssurance(context);
  if (!assurance.allowed) {
    const error = assurance.mode === 'mfa-enrollment-required'
      ? 'Activa la verificación en dos pasos (MFA) en /admin/security/mfa para verificar o conciliar recargas.'
      : 'Esta acción exige verificación en dos pasos (MFA): cierra sesión e ingresa de nuevo con tu código.';
    return NextResponse.json({ error, code: 'MFA_REQUIRED' }, { status: 403, headers: { 'Cache-Control': 'private, no-store' } });
  }
  return { userId: context.user.id };
}
