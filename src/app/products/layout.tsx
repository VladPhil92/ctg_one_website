import type { Metadata } from 'next';
import { PRODUCT_CATALOG } from '@/data/products-catalog';
import { DEFAULT_OG_IMAGES } from '@/lib/seo/share-image';

const TITLE = 'CTG One Products and Services | By Sector and Brand';
const DESCRIPTION =
  'Every CTG One product and service by sector and brand: AI, fintech, commerce, hospitality, education, health, legal and craft beer, including New Vets Care App, CTG Craft Beer, JP Valderrama and CTG One Wallet.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: 'https://ctgone.com/products' },
  openGraph: {
    images: DEFAULT_OG_IMAGES,
    title: TITLE,
    description: DESCRIPTION,
    url: 'https://ctgone.com/products',
    type: 'website',
  },
};

const absolute = (href: string) => (href.startsWith('http') ? href : `https://ctgone.com${href}`);

const offerings = PRODUCT_CATALOG.flatMap((sector) =>
  sector.brands.flatMap((brand) =>
    brand.offerings.map((offering) => ({ sector, brand, offering })),
  ),
);

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'CTG One products and services',
  url: 'https://ctgone.com/products',
  numberOfItems: offerings.length,
  itemListElement: offerings.map(({ brand, offering }, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    item: {
      '@type': 'Thing',
      name: offering.nameEn,
      description: offering.descriptionEn,
      ...(offering.href ? { url: absolute(offering.href) } : {}),
      provider: { '@type': 'Organization', name: brand.name },
    },
  })),
};

export default function ProductsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      {children}
    </>
  );
}
