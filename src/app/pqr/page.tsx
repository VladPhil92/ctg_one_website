import type { Metadata } from 'next';
import { PublicPageShell } from '@/components/PublicPageShell';
import { PqrForm } from './PqrForm';

export const metadata: Metadata = {
  title: 'Peticiones, quejas y reclamos | CTG One',
  description: 'Radica una petición, queja, reclamo o sugerencia ante CTG One y consulta su estado con tu número de radicado.',
  alternates: { canonical: 'https://ctgone.com/pqr' },
};

export default function PqrPage() {
  return (
    <PublicPageShell>
      <section className="mx-auto max-w-2xl px-6 pb-20 text-white">
        <h1 className="font-outfit text-3xl font-semibold">Peticiones, quejas, reclamos y sugerencias</h1>
        <p className="mt-3 text-sm text-white/70">
          Cuéntanos qué pasó. Recibirás un número de radicado y un código de consulta para seguir el estado de tu solicitud en esta misma página.
          Si tu solicitud trata de tus datos personales, elige esa opción.
        </p>
        <PqrForm />
      </section>
    </PublicPageShell>
  );
}
