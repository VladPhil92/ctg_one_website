import { IdentityRecoveryForm } from '@/components/security/IdentityRecoveryForm';

export default function IdentityRecoveryPage() {
  return <main className="mx-auto max-w-2xl space-y-5 p-6">
    <h1 className="text-3xl font-bold">Recuperación de identidad</h1>
    <p>Solicita orientación si tu documento está vinculado a otra cuenta o perdiste acceso al correo anterior. La solicitud requiere revisión y no transfiere la identidad.</p>
    <p>Si conservas acceso a tu correo, utiliza primero la opción «¿Olvidaste tu contraseña?» del inicio de sesión.</p>
    <IdentityRecoveryForm />
  </main>;
}
