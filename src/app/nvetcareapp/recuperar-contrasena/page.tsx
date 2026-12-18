import type { Metadata } from 'next';
import { PasswordRecoveryForm } from './password-recovery-form';

export const metadata: Metadata = {
  title: 'Recuperar contraseña | New Vet Care App',
  description: 'Recuperación de acceso para cuentas locales de New Vet Care App.',
  robots: { index: false, follow: false },
};

export default function NvetPasswordRecoveryPage() {
  return <PasswordRecoveryForm />;
}
