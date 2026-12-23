import type { Metadata } from 'next';
import { DEFAULT_OG_IMAGES } from '@/lib/seo/share-image';

export const metadata: Metadata = {
  title: 'About CTG One | Technology Holding in Cartagena',
  description: 'CTG One is the technology holding behind the CTG business ecosystem: companies, brands and products in development.',
  alternates: { canonical: 'https://ctgone.com/about' },
  openGraph: {
    images: DEFAULT_OG_IMAGES,
    title: 'About CTG One | Technology Holding in Cartagena',
    description: 'The technology holding behind the CTG business ecosystem.',
    url: 'https://ctgone.com/about',
    type: 'website',
  },
};

export default function AboutLayout({ children }: { children: React.ReactNode }) {
  return children;
}
