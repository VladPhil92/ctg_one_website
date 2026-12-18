import type { Metadata } from 'next';
import { Suspense } from 'react';
import { NvetResetPasswordForm } from '@/components/nvet/NvetResetPasswordForm';

export const metadata: Metadata = {
  title: 'Restablecer contraseña | New Vets Care App',
  robots: { index: false, follow: false },
};

export default function NvetResetPasswordCompatibilityPage() {
  return <Suspense fallback={null}><NvetResetPasswordForm /></Suspense>;
}
