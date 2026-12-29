import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, HandCoins } from 'lucide-react';

import { VANTAGE_MAX_AMOUNT_COP, formatCop } from '@/lib/credit/vantage-credit';

// Presentación pura hacia /dashboard/creditos: no lee ni modifica datos. El tope es el informado, siempre «según estudio».
export function DashboardCreditBanner() {
  return (
    <section aria-labelledby="dashboard-credit-title" data-dash-card data-area="money"
      className="relative isolate grid overflow-hidden rounded-2xl border border-[#e3b653]/25 bg-[#101315] sm:grid-cols-[1.15fr_1fr]">
      <div className="relative z-10 flex flex-col justify-center px-5 py-6 sm:px-8 sm:py-8">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.16em] text-[#e3b653]">
          <HandCoins size={15} aria-hidden="true" /> Crédito Vantage · Libranza
        </p>
        <h2 id="dashboard-credit-title" className="mt-2 font-outfit text-2xl font-semibold leading-tight sm:text-3xl">
          Crédito por libranza para pensionados y docentes
        </h2>
        <p className="mt-3 max-w-md text-sm leading-6 text-white/75">
          Solicita el estudio de hasta {formatCop(VANTAGE_MAX_AMOUNT_COP)}, según estudio de crédito y convenio vigente. Es un crédito de Vantage Libranza Plus, y CTG One gestiona tu estudio.
        </p>
        <Link href="/dashboard/creditos" prefetch={false}
          className="mt-5 inline-flex min-h-12 w-fit items-center gap-2 rounded-xl bg-[#e3b653] px-5 text-sm font-bold text-[#171207] transition hover:bg-[#f0c668] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3b653]">
          Ver mi crédito <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </div>
      <div className="relative order-first h-44 sm:order-none sm:h-auto sm:min-h-[260px]">
        <Image src="/images/credito-vantage/pareja.webp" alt="Una pareja de adultos mayores se abraza y ríe frente al mar al atardecer."
          fill sizes="(min-width: 1200px) 520px, (min-width: 640px) 45vw, 100vw" className="object-cover object-[70%_65%]" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#101315] via-transparent to-transparent sm:bg-gradient-to-r sm:from-[#101315] sm:via-[#101315]/10" aria-hidden="true" />
      </div>
    </section>
  );
}
