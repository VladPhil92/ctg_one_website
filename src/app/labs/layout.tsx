import type { Metadata } from 'next';
import { DEFAULT_OG_IMAGES } from '@/lib/seo/share-image';

export const metadata: Metadata = {
  title: 'Labs',
  description: 'Public experimentation framework for CTG One Technology research and technical validation.',
  alternates: { canonical: 'https://ctgone.com/labs' },
  openGraph: {
    images: DEFAULT_OG_IMAGES,
    url: 'https://ctgone.com/labs',
    title: 'Labs | CTG One Technology',
    description: 'Public experimentation framework for CTG One Technology research and technical validation.',
  },
};

export default function LabsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
