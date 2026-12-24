import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { UsersTable } from '@/components/admin/UsersTable';
import { ServerPagination } from '@/components/admin/ServerPagination';
import { AdminPageHeader, ErrorNotice } from '@/components/admin/AdminPageUi';
import { ADMIN_PAGE_SIZE, pageCount, pageRange, parsePageParam } from '@/lib/pagination';

type SearchParams = Promise<{ page?: string | string[] }>;

export default async function AdminUsersPage({ searchParams }: { searchParams: SearchParams }) {
  // See admin/page.tsx — each admin page re-checks this independently
  // since layout/page rendering can race.
  if (!isSupabaseConfigured) redirect('/');

  const { page: rawPage } = await searchParams;
  const page = parsePageParam(rawPage);
  const { from, to } = pageRange(page, ADMIN_PAGE_SIZE);
  const supabase = await createClient();

  const { data: profiles, count, error } = await supabase
    .from('profiles')
    .select(
      'id, email, full_name, role, kyc_status, created_at, wallets(balance_cents, currency)',
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to);

  if (error) {
    return (
      <div>
        <AdminPageHeader href="/admin/usuarios" title="Usuarios" />
        <ErrorNotice>No se pudo cargar el registro de usuarios. Código: {error.code ?? 'unknown'}.</ErrorNotice>
      </div>
    );
  }

  const totalCount = count ?? 0;
  const totalPages = pageCount(totalCount, ADMIN_PAGE_SIZE);
  if (totalCount > 0 && page > totalPages) {
    redirect(totalPages === 1 ? '/admin/usuarios' : `/admin/usuarios?page=${totalPages}`);
  }

  return (
    <div>
      <AdminPageHeader
        href="/admin/usuarios"
        title="Usuarios"
        description="Consulta paginada de cuentas, roles globales, estado de verificación y saldo."
        stats={[{ label: 'Registros', value: totalCount, tone: 'info' }]}
        actions={<Link href="/admin/usuarios/sin-documento" className="inline-flex min-h-10 items-center rounded-xl border border-white/10 px-3 text-xs text-white transition hover:border-accent/40">Usuarios sin documento →</Link>}
      />
      <UsersTable users={profiles ?? []} />
      <ServerPagination
        basePath="/admin/usuarios"
        page={page}
        pageSize={ADMIN_PAGE_SIZE}
        totalCount={totalCount}
      />
    </div>
  );
}
