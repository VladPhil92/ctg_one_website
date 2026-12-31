'use client';

import Image from 'next/image';
import { pisaoPhoto } from '@/data/pisao-photos';
import { useLanguage } from '@/contexts/LanguageContext';

const IDS = ['festival-patacon-equipo', 'festival-patacon-degustacion'] as const;

/** Franja de fotos propias del Festival del Patacón 2026, agrupada con los negocios. Sin cifras ni promesas. */
export function PataconFestivalGallery() {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const photos = IDS.map((id) => pisaoPhoto(id)).filter((photo) => photo !== undefined);
  return (
    <section aria-labelledby="patacon-festival-title" className="bg-[#080b10] py-10 text-white sm:py-12">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-12">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#e3b653]">PISÁO Gastrobar</p>
        <h2 id="patacon-festival-title" className="mt-2 font-outfit text-2xl font-semibold leading-tight sm:text-4xl">
          {es ? 'Festival del Patacón 2026' : 'Patacón Festival 2026'}
        </h2>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 sm:gap-4">
          {photos.map((photo) => (
            <li key={photo.id} className={`relative overflow-hidden rounded-2xl border border-white/10 aspect-[16/10] sm:aspect-[16/8]`}>
              <Image src={photo.src} alt={photo.alt} fill className="object-contain motion-safe:transition-transform motion-safe:duration-500 motion-safe:hover:scale-[1.025]"
                sizes="(min-width: 640px) 50vw, 92vw" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
