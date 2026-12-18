import Link from 'next/link';
import { redirect } from 'next/navigation';
import { identityRecoveryReviewer } from '@/lib/auth/identity-recovery';
import { createAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export default async function ProviderReviewPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const reviewer = await identityRecoveryReviewer();
  if (!reviewer) redirect('/dashboard/security/identity-review');
  const raw = Number((await searchParams).page ?? 1);
  const page = Number.isSafeInteger(raw) && raw > 0 && raw <= 1000000 ? raw : 1;
  const { data, error } = await createAdminClient().rpc('list_kyc_provider_reviews_server', { p_actor: reviewer.user.id, p_offset: (page - 1) * 100 });
  return <main className="space-y-4">
    <Link href="/admin/kyc" className="text-accent underline">Volver a revisión KYC</Link>
    <h1 className="text-3xl font-bold">Resultados del proveedor</h1>
    <p>Resultados informativos. La aprobación y la vinculación del documento se realizan en el procedimiento KYC habitual.</p>
    {error ? <p role="alert">No se pudieron consultar los resultados.</p> :
      !data?.length ? <p>No hay resultados pendientes de revisión.</p> :
      <ul className="space-y-3">{data.map((row: { session_id: string; user_id: string; result: string; document_kind: string; authenticity: boolean; liveness: boolean; holder_match: boolean }) =>
        <li key={row.session_id} className="rounded-lg border border-white/20 p-4">
          <p>Cuenta {row.user_id} · {row.document_kind} · {row.result}</p>
          <p>Autenticidad {row.authenticity ? 'sí' : 'no'} · Prueba de vida {row.liveness ? 'sí' : 'no'} · Titular {row.holder_match ? 'sí' : 'no'}</p>
        </li>)}</ul>}
    <nav className="flex gap-4" aria-label="Páginas de resultados">
      {page > 1 && <Link className="underline" href={`/admin/kyc/provider?page=${page - 1}`}>Anterior</Link>}
      <span>Página {page}</span>
      {data?.length === 100 && <Link className="underline" href={`/admin/kyc/provider?page=${page + 1}`}>Siguiente</Link>}
    </nav>
  </main>;
}

