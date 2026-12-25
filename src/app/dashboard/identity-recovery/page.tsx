import Link from 'next/link';
import { ArrowLeft, LifeBuoy } from 'lucide-react';
import { IdentityRecoveryForm } from '@/components/security/IdentityRecoveryForm';
import styles from '@/components/dashboard/AreaPage.module.css';

export default function IdentityRecoveryPage() {
  return <main data-area="identity" className={`${styles.page} min-h-screen bg-[#080a0c] px-4 py-8 text-white sm:px-8`}>
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/dashboard" prefetch={false} className="inline-flex min-h-11 items-center gap-2 text-sm text-[rgb(var(--area-rgb))] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"><ArrowLeft size={16} aria-hidden="true" /> Volver al inicio</Link>
      <header className={`${styles.hero} ${styles.rise} p-6`}>
        <span className={`${styles.heroBadge} mb-3`}><LifeBuoy size={22} aria-hidden="true" /></span>
        <h1 className="text-3xl font-bold">Recuperación de identidad</h1>
        <p className="mt-3 text-white/75">Solicita orientación si tu documento está vinculado a otra cuenta o perdiste acceso al correo anterior. La solicitud requiere revisión y no transfiere la identidad.</p>
        <p className="mt-2 text-white/75">Si conservas acceso a tu correo, utiliza primero la opción «¿Olvidaste tu contraseña?» del inicio de sesión.</p>
      </header>
      <IdentityRecoveryForm />
    </div>
  </main>;
}
