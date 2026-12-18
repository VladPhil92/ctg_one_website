'use client';

import { useRouter } from 'next/navigation';
import type { MouseEvent, ReactNode } from 'react';
import { useAuth } from '@/contexts/AuthContext';

// Keep the existing identity reminder for the activity shortcut. Financial
// operations retain their own server-side identity and authorization checks.
export default function DashboardNotificationBoundary({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const router = useRouter();
  function handleClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (profile?.kyc_status === 'verified') return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest('a[href="#actividad"]')) return;
    event.preventDefault();
    event.stopPropagation();
    router.push('/dashboard/kyc');
  }
  return <div onClickCapture={handleClickCapture}>{children}</div>;
}
