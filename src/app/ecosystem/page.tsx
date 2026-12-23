'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { PublicPageShell } from '@/components/PublicPageShell';
import { EcosystemSection } from '@/components/sections/EcosystemSection';

/* Below the fold: loaded on demand. */
const EcosystemDirectorySection = dynamic(() => import('@/components/sections/EcosystemDirectorySection').then((m) => m.EcosystemDirectorySection));
const EcosystemAccountCta = dynamic(() => import('@/components/sections/EcosystemAccountCta').then((m) => m.EcosystemAccountCta));

export default function EcosystemPage() {
  return (
    <PublicPageShell>
      <EcosystemSection />
      <EcosystemDirectorySection mode="full" />
      <EcosystemAccountCta variant="closing" />
    </PublicPageShell>
  );
}
