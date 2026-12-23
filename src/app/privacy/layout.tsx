import type { Metadata } from 'next';
import { DEFAULT_OG_IMAGES } from '@/lib/seo/share-image';

export const metadata: Metadata = {
  title: 'Privacy',
  alternates: { canonical: 'https://ctgone.com/privacy' },
  openGraph: { title: 'Privacy | CTG One Technology', url: 'https://ctgone.com/privacy', type: 'website', images: DEFAULT_OG_IMAGES },
};

export default function PrivacyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
