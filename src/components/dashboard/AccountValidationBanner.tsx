'use client';

import Link from 'next/link';
import { useState } from 'react';

export type AccountValidationStatus = {
  needsDocument: boolean;
  accountAgeDays?: number;
  reminder?: { id: string; message: string | null; sentAt: string } | null;
  closureGraceEndsAt?: string | null;
};

// Nudge shown only while the account has no submitted identity document.
// A scheduled closure cannot be dismissed; an admin reminder can.
export default function AccountValidationBanner({ status }: { status: AccountValidationStatus }) {
  const [hidden, setHidden] = useState(false);
  if (!status.needsDocument) return null;
  const closing = status.closureGraceEndsAt ? new Date(status.closureGraceEndsAt).toLocaleDateString('es-CO') : null;
  const reminder = status.reminder ?? null;
  const automatic = (status.accountAgeDays ?? 0) >= 3;
  if (!closing && !reminder && !automatic) return null;
  if (!closing && hidden) return null;

  async function dismiss() {
    setHidden(true);
    if (reminder) {
      await fetch('/api/dashboard/validation-reminder', { method: 'PATCH',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: reminder.id }) }).catch(() => undefined);
    }
  }
  return <aside role="status" className="mx-auto mb-4 max-w-5xl rounded-xl border border-amber-400/40 bg-amber-400/[.07] p-4 text-sm text-amber-100">
    <p className="font-semibold">
      {closing ? `Tu cuenta será dada de baja el ${closing} si no completas la validación de identidad.`
        : 'Valida tu identidad para activar tu cuenta.'}
    </p>
    {reminder?.message && <p className="mt-1">{reminder.message}</p>}
    <p className="mt-1">Sube tu documento de identidad para habilitar depósitos, inversiones y el resto de funciones.</p>
    <div className="mt-3 flex flex-wrap gap-3">
      <Link className="rounded border border-amber-300/60 px-3 py-2 font-medium" href="/dashboard/kyc">Subir documento</Link>
      {!closing && <button className="px-3 py-2 underline" onClick={() => void dismiss()}>Recordarme después</button>}
    </div>
  </aside>;
}
