'use client';

import Image from 'next/image';
import { pisaoPhoto } from '@/data/pisao-photos';
import { useLanguage } from '@/contexts/LanguageContext';

const IDS = ['festival-patacon-equipo', 'festival-patacon-degustacion'] as const;

/** Franja de fotos propias del Festival del Patacón 2026, entre «Participa en las utilidades» y «Un ecosistema». Sin cifras ni promesas. */
export function PataconFestivalGallery() {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const photos = IDS.map((id) => pisaoPhoto(id)).filter((photo) => photo !== undefined);
  return (
    <section aria-labelledby="patacon-festival-title" className="bg-[#080b10] py-12 text-white sm:py-16">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-12">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#e3b653]">PISÁO Gastrobar</p>
        <h2 id="patacon-festival-title" className="mt-2 font-outfit text-2xl font-semibold leading-tight sm:text-4xl">
          {es ? 'Festival del Patacón 2026' : 'Patacón Festival 2026'}
        </h2>
        <ul className="mt-6 grid gap-3 sm:grid-cols-5 sm:gap-4">
          {photos.map((photo, index) => (
            <li key={photo.id} className={`relative overflow-hidden rounded-2xl border border-white/10 ${index === 0 ? 'aspect-[4/3] sm:col-span-3' : 'aspect-[3/4] sm:col-span-2 sm:aspect-auto'}`}>
              <Image src={photo.src} alt={photo.alt} fill className="object-cover"
                sizes={index === 0 ? '(min-width: 640px) 60vw, 92vw' : '(min-width: 640px) 40vw, 92vw'} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
