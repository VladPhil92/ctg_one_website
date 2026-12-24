import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createAdminClient, createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { identityRecoveryReviewer } from '@/lib/auth/identity-recovery';
import { canAccessIdentityReview } from '@/lib/auth/identity-review-access';
import { KycReviewQueue } from '@/components/admin/KycReviewQueue';
import { ServerPagination } from '@/components/admin/ServerPagination';
import { AdminPageHeader, ErrorNotice, StatusChip } from '@/components/admin/AdminPageUi';
import { ADMIN_PAGE_SIZE, pageCount, pageRange, parsePageParam } from '@/lib/pagination';

type SearchParams = Promise<{ page?: string | string[] }>;

export default async function AdminKycPage({ searchParams }: { searchParams: SearchParams }) {
  if (!isSupabaseConfigured) redirect('/');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/iniciar-sesion?next=%2Fadmin%2Fkyc');

  const { data: isAdmin } = await supabase.rpc('is_admin');
  const { data: role } = await supabase.rpc('get_investment_role');
  if (!isAdmin || !canAccessIdentityReview(role)) redirect('/dashboard');

  if (!(await identityRecoveryReviewer())) redirect('/dashboard/security/identity-review');

  const admin = createAdminClient();
  const { data: legacy, error: legacyError } = await admin.rpc('list_legacy_identity_reviews_server');
  const legacyIds = (legacy ?? []).map((row: { submission_id: string }) => row.submission_id);
  const { page: rawPage } = await searchParams;
  const page = parsePageParam(rawPage);
  const { from, to } = pageRange(page, ADMIN_PAGE_SIZE);

  const { data: submissions, count, error: submissionsError } = await supabase
    .from('kyc_submissions')
    .select('id,user_id,status,created_at', { count: 'exact' })
    .eq('status', 'pending')
    .eq('intake_state', 'submitted')
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .range(from, to);

  if (submissionsError) {
    return (
      <div>
        <AdminPageHeader href="/admin/kyc" title="Revisión de KYC" />
        <ErrorNotice>No se pudo cargar la cola KYC. Código: {submissionsError.code ?? 'unknown'}.</ErrorNotice>
      </div>
    );
  }

  const totalCount = count ?? 0;
  const totalPages = pageCount(totalCount, ADMIN_PAGE_SIZE);
  if (totalCount > 0 && page > totalPages) {
    redirect(totalPages === 1 ? '/admin/kyc' : `/admin/kyc?page=${totalPages}`);
  }

  const { data: legacyRows, error: legacyRowsError } = legacyIds.length
    ? await supabase.from('kyc_submissions').select('id,user_id,status,created_at').in('id', legacyIds)
    : { data: [], error: null };
  if (legacyError || legacyRowsError) {
    return <p role="alert">No se pudo consultar la vinculación de identidades anteriores.</p>;
  }
  const rows = [...(legacyRows ?? []), ...(submissions ?? [])];
  const userIds = [...new Set(rows.map((row) => row.user_id))];
  const submissionIds = rows.map((row) => row.id);

  const [{ data: profiles, error: profilesError }, { data: documents, error: documentsError }] = await Promise.all([
    userIds.length
      ? supabase.from('profiles').select('id,email,full_name').in('id', userIds)
      : Promise.resolve({ data: [], error: null }),
    submissionIds.length
      ? supabase
          .from('kyc_documents')
          .select('id,submission_id,document_type,storage_path')
          .in('submission_id', submissionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (profilesError || documentsError) {
    const code = profilesError?.code ?? documentsError?.code ?? 'unknown';
    return (
      <div>
        <AdminPageHeader href="/admin/kyc" title="Revisión de KYC" />
        <ErrorNotice>Las solicitudes existen, pero no se pudieron cargar sus datos relacionados. Código: {code}.</ErrorNotice>
      </div>
    );
  }

  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  const docsBySubmission = new Map<string, Array<{ id: string; document_type: string; storage_path: string }>>();
  for (const doc of documents ?? []) {
    const bucket = docsBySubmission.get(doc.submission_id) ?? [];
    bucket.push({ id: doc.id, document_type: doc.document_type, storage_path: doc.storage_path });
    docsBySubmission.set(doc.submission_id, bucket);
  }

  const withSignedUrls = await Promise.all(
    rows.map(async (submission) => {
      const signedDocuments = await Promise.all(
        (docsBySubmission.get(submission.id) ?? []).map(async (doc) => {
          const { data: signed, error: signedError } = await supabase.storage
            .from('kyc-documents')
            .createSignedUrl(doc.storage_path, 300);
          return { ...doc, signedUrl: signedError ? null : (signed?.signedUrl ?? null) };
        }),
      );

      const profile = profileById.get(submission.user_id) ?? null;
      return {
        ...submission,
        profiles: profile ? { email: profile.email, full_name: profile.full_name } : null,
        kyc_documents: signedDocuments,
      };
    }),
  );

  return (
    <div>
      <AdminPageHeader
        href="/admin/kyc"
        title="Revisión de KYC"
        description="Cola pendiente paginada de verificaciones de identidad ya enviadas por los usuarios."
        stats={[
          { label: 'Por revisar', value: totalCount, tone: totalCount > 0 ? 'pending' : 'success' },
          ...(legacyIds.length > 0 ? [{ label: 'Por vincular', value: legacyIds.length, tone: 'danger' as const }] : []),
        ]}
        actions={
          <>
            <Link href="/admin/kyc/recovery" className="inline-flex min-h-10 items-center rounded-xl border border-white/10 px-3 text-xs text-white transition hover:border-accent/40">Recuperación y alertas →</Link>
            <Link href="/admin/kyc/provider" className="inline-flex min-h-10 items-center rounded-xl border border-white/10 px-3 text-xs text-white transition hover:border-accent/40">Resultados del proveedor →</Link>
          </>
        }
      />
      {legacyIds.length > 0 && (
        <div role="alert" className="mb-4 flex items-center gap-3 rounded-xl border border-amber-300/30 bg-amber-300/[.06] p-4 text-sm text-amber-200">
          <StatusChip tone="pending">Atención</StatusChip>
          Hay identidades anteriores pendientes de vinculación. Revísalas antes de aprobar nuevas solicitudes.
        </div>
      )}
      <KycReviewQueue submissions={withSignedUrls as React.ComponentProps<typeof KycReviewQueue>['submissions']} />
      <ServerPagination
        basePath="/admin/kyc"
        page={page}
        pageSize={ADMIN_PAGE_SIZE}
        totalCount={totalCount}
      />
    </div>
  );
}


