import type { Metadata } from 'next';
import { StatusPage } from '@/components/status/StatusPage';

export const metadata: Metadata = { title: '404', robots: { index: false, follow: false } };

export default function NotFound() {
  return <StatusPage kind="not-found" />;
}
