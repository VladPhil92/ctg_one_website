import type { Metadata } from 'next';
import { DEFAULT_OG_IMAGES } from '@/lib/seo/share-image';

export const metadata: Metadata = {
  title: 'CTG Craft Beer | Cerveza artesanal de Cartagena',
  description: 'Conoce CTG Craft Beer, nuestros estilos de cerveza artesanal producidos en Cartagena y la plataforma independiente de participación en lotes de producción.',
  alternates: { canonical: 'https://ctgone.com/craft-beer' },
  openGraph: {
    images: DEFAULT_OG_IMAGES,
    title: 'CTG Craft Beer | Cerveza artesanal de Cartagena',
    description: 'Cerveza artesanal producida en Cartagena y acceso a CTG Craft Beer Inversión.',
    url: 'https://ctgone.com/craft-beer',
    type: 'website',
  },
};

export default function CraftBeerLayout({ children }: { children: React.ReactNode }) {
  return children;
}
