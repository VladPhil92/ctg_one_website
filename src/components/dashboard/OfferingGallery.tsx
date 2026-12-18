'use client';

import Image from 'next/image';
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { offeringGalleries } from '@/lib/investment/offering-galleries';

export function OfferingGallery({ offeringId }: { offeringId: string }) {
  const images = offeringGalleries[offeringId] ?? [];
  const [index, setIndex] = useState(0);
  if (!images.length) return null;
  const current = images[index];
  return <figure className="-mx-5 -mt-5 mb-5 overflow-hidden rounded-t-2xl sm:-mx-6 sm:-mt-6">
    <div className="relative aspect-[4/3] bg-[#080a0c]">
      <Image src={current.src} alt={current.caption} fill sizes="(max-width: 1024px) 90vw, 380px"
        className={offeringId === 'worldmakers' ? 'object-contain' : 'object-cover'} />
      {images.length > 1 && <div className="absolute inset-x-3 bottom-3 flex items-center justify-between">
        className="object-contain object-center" />
    </div>
    <figcaption className="flex min-h-11 items-center justify-between gap-2 bg-[#15191b] px-3 py-1">
      <span className="min-w-0 text-xs text-white/70" aria-live="polite">{current.caption}</span>
      {images.length > 1 && <div className="flex shrink-0 items-center gap-1">
        <button type="button" aria-label="Imagen anterior" onClick={() => setIndex((index + images.length - 1) % images.length)}
          className="grid h-10 w-10 place-items-center rounded-full text-white hover:bg-white/10"><ChevronLeft size={20} /></button>
        <span className="text-xs text-white/70">{index + 1} / {images.length}</span>
        <button type="button" aria-label="Imagen siguiente" onClick={() => setIndex((index + 1) % images.length)}
          className="grid h-10 w-10 place-items-center rounded-full text-white hover:bg-white/10"><ChevronRight size={20} /></button>
      </div>}
    </figcaption>
  </figure>;
}
