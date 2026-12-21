'use client';

import React from 'react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { HeroSection } from '@/components/sections/HeroSection';
import { ShareOfferingsSection } from '@/components/sections/ShareOfferingsSection';
import { AccountValueSection } from '@/components/sections/AccountValueSection';
import { PrivateFinancingSection } from '@/components/sections/PrivateFinancingSection';
import { WalletCardsSection } from '@/components/sections/WalletCardsSection';
import { TechnologyDevelopmentIntro } from '@/components/sections/TechnologyDevelopmentIntro';
import { WorldMakersFeaturedSection } from '@/components/sections/WorldMakersFeaturedSection';
import { HomeProductShowcases } from '@/components/sections/HomeProductShowcases';
import { EcosystemDirectorySection } from '@/components/sections/EcosystemDirectorySection';
import { AccountCtaSection } from '@/components/sections/AccountCtaSection';

export default function Home() {
  return (
    <>
      <Navbar />
      <main
        id="main-content"
        tabIndex={-1}
        className="min-h-screen"
        style={{ backgroundColor: 'var(--bg-primary)' }}
      >
        <HeroSection />
        <ShareOfferingsSection />
        <AccountValueSection />
        <PrivateFinancingSection />
        <WalletCardsSection />
        <HomeProductShowcases mode="business" />
        <section id="desarrollo-tecnologico" aria-labelledby="technology-development-title" className="scroll-mt-28 bg-[#05080d]">
          <TechnologyDevelopmentIntro />
          <WorldMakersFeaturedSection />
          <HomeProductShowcases mode="technology" />
        </section>
        <EcosystemDirectorySection />
        <AccountCtaSection />
      </main>
      <Footer />
    </>
  );
}
