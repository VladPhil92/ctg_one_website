'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { HeroSection } from '@/components/sections/HeroSection';

// Sections below the first viewport are code-split: they stay in the
// server-rendered HTML (SEO and no-JS intact) but their JavaScript is fetched
// in separate chunks instead of the initial bundle.
const ShareOfferingsSection = dynamic(() => import('@/components/sections/ShareOfferingsSection').then((m) => m.ShareOfferingsSection));
const PataconFestivalGallery = dynamic(() => import('@/components/sections/PataconFestivalGallery').then((m) => m.PataconFestivalGallery));
const AccountValueSection = dynamic(() => import('@/components/sections/AccountValueSection').then((m) => m.AccountValueSection));
const PrivateFinancingSection = dynamic(() => import('@/components/sections/PrivateFinancingSection').then((m) => m.PrivateFinancingSection));
const VantageCreditSection = dynamic(() => import('@/components/sections/VantageCreditSection').then((m) => m.VantageCreditSection));
const WalletCardsSection = dynamic(() => import('@/components/sections/WalletCardsSection').then((m) => m.WalletCardsSection));
const TechnologyDevelopmentIntro = dynamic(() => import('@/components/sections/TechnologyDevelopmentIntro').then((m) => m.TechnologyDevelopmentIntro));
const WorldMakersFeaturedSection = dynamic(() => import('@/components/sections/WorldMakersFeaturedSection').then((m) => m.WorldMakersFeaturedSection));
const HomeProductShowcases = dynamic(() => import('@/components/sections/HomeProductShowcases').then((m) => m.HomeProductShowcases));
const EcosystemDirectorySection = dynamic(() => import('@/components/sections/EcosystemDirectorySection').then((m) => m.EcosystemDirectorySection));
const HomeTrustSection = dynamic(() => import('@/components/sections/HomeTrustSection').then((m) => m.HomeTrustSection));
const AccountCtaSection = dynamic(() => import('@/components/sections/AccountCtaSection').then((m) => m.AccountCtaSection));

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
        <VantageCreditSection />
        <PrivateFinancingSection />
        <WalletCardsSection />
        <AccountValueSection />
        <HomeProductShowcases mode="business" />
        <PataconFestivalGallery />
        <section id="desarrollo-tecnologico" aria-labelledby="technology-development-title" className="scroll-mt-28 bg-[#05080d]">
          <TechnologyDevelopmentIntro />
          <WorldMakersFeaturedSection />
          <HomeProductShowcases mode="technology" />
        </section>
        <EcosystemDirectorySection />
        <HomeTrustSection />
        <AccountCtaSection />
      </main>
      <Footer />
    </>
  );
}
