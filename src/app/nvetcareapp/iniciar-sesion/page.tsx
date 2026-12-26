import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignInForm } from './sign-in-form';

export const metadata: Metadata = {
  title: 'Iniciar sesión | New Vets Care App',
  robots: { index: false, follow: false },
};

// Sign-in for the New Vets Care App dashboard — its own session, separate from
// ctgone.com's Supabase accounts (ADR-002). Deliberately outside
// /nvetcareapp/dashboard/** so middleware can't loop-redirect it.
// Styled per ADR-004: hardcoded brand-kit hex in Tailwind arbitrary
// values, Poppins inherited from the route layout.
export default function NvetIniciarSesionPage() {
  return (
    <Suspense fallback={null}>
      <SignInForm />
    </Suspense>
  );
}
