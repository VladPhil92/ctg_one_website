'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { VantageHero } from '@/components/credit/VantageHero';
import { VANTAGE_EXCLUSION_NOTICE, VANTAGE_LEGAL_NOTICE } from '@/lib/credit/vantage-credit';
import { useLanguage } from '@/contexts/LanguageContext';
import { FadeInSection } from '@/components/ui/FadeInSection';
import styles from '@/components/credit/Vantage.module.css';

export function VantageCreditSection() {
  const { locale } = useLanguage();
  const es = locale === 'es';
  return (
    <section id="credito-vantage" aria-labelledby="vantage-credit-title" className="scroll-mt-24 bg-[#050a10] py-12 sm:py-16">
      <div className={styles.wrap}>
        <FadeInSection><VantageHero home /></FadeInSection>
        <div className="mt-4 grid items-center gap-4 rounded-2xl border border-white/10 bg-white/[.025] p-5 lg:grid-cols-[1fr_auto]">
          <div className="min-w-0">
            <p role="note" className="text-sm font-semibold text-slate-200">{es ? VANTAGE_EXCLUSION_NOTICE : 'Applicants must have no active garnishments or insolvency proceedings.'}</p>
            <p className="mt-2 text-sm leading-6 text-slate-300">{es ? VANTAGE_LEGAL_NOTICE : 'Subject to credit assessment and the current agreement. Vantage Libranza Plus grants and collects the loan via payroll or pension deductions; CTG One Technology acts as promoter and carries out the authorized assessment.'}</p>
          </div>
          <Link href="/credito-vantage#verificar" className="inline-flex min-h-11 items-center gap-2 font-semibold text-[#f1d59a]">{es ? 'Verificar requisitos y convenios' : 'Check requirements and agreements'} <ArrowUpRight size={16} aria-hidden="true" /></Link>
        </div>
      </div>
    </section>
  );
}
