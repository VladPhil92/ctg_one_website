'use client';

import { useEffect } from 'react';
import { StatusPage } from '@/components/status/StatusPage';

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('Route error:', error.digest ?? error.message);
  }, [error]);
  return <StatusPage kind="error" onRetry={reset} />;
}
