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
    <div className="relative aspect-[16/10] bg-[#080a0c]">
      <Image src={current.src} alt={current.caption} fill sizes="(max-width: 1024px) 90vw, 380px"
        className={offeringId === 'worldmakers' ? 'object-contain' : 'object-cover'} />
      {images.length > 1 && <div className="absolute inset-x-3 bottom-3 flex items-center justify-between">
        <button type="button" aria-label="Imagen anterior" onClick={() => setIndex((index + images.length - 1) % images.length)}
          className="grid h-10 w-10 place-items-center rounded-full bg-black/75 text-white"><ChevronLeft size={20} /></button>
        <span className="rounded-full bg-black/75 px-3 py-1 text-xs text-white">{index + 1} / {images.length}</span>
        <button type="button" aria-label="Imagen siguiente" onClick={() => setIndex((index + 1) % images.length)}
          className="grid h-10 w-10 place-items-center rounded-full bg-black/75 text-white"><ChevronRight size={20} /></button>
      </div>}
    </div>
    <figcaption className="bg-[#15191b] px-4 py-2 text-xs text-white/70" aria-live="polite">{current.caption}</figcaption>
  </figure>;
}
