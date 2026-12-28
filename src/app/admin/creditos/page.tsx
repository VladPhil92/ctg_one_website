'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageUi';
import { VantageCreditAdmin } from '@/components/admin/VantageCreditAdmin';

export default function AdminVantageCreditPage() {
  return (
    <div className="space-y-8 text-white">
      <AdminPageHeader href="/admin/creditos" title="Créditos Vantage" description="Solicitudes de estudio de crédito por libranza en convenio con Vantage Libranza Plus. CTG One promueve y estudia; Vantage aporta el capital y cobra." />
      <VantageCreditAdmin />
    </div>
  );
}
