'use client';

import React from 'react';
import { PublicPageShell } from '@/components/PublicPageShell';
import { ProductsCatalogSection } from '@/components/sections/ProductsCatalogSection';

export default function ProductsPage() {
  return (
    <PublicPageShell>
      <ProductsCatalogSection />
    </PublicPageShell>
  );
}
