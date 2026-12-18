import type { Metadata } from 'next';
import { PasswordRecoveryForm } from './password-recovery-form';

export const metadata: Metadata = {
  title: 'Recuperar contraseña | New Vets Care App',
  description: 'Recuperación de acceso para cuentas locales de New Vets Care App.',
  robots: { index: false, follow: false },
};

export default function NvetPasswordRecoveryPage() {
  return <PasswordRecoveryForm />;
}
