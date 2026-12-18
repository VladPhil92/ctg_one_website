'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { galleryPreviewSource, offeringGalleries } from '@/lib/investment/offering-galleries';

const sizes = '(max-width: 1023px) 90vw, 380px';
function sourceSet(source: string) {
  return `${galleryPreviewSource(source, 640)} 640w, ${galleryPreviewSource(source, 960)} 960w`;
}

export function OfferingGallery({ offeringId }: { offeringId: string }) {
  const images = offeringGalleries[offeringId] ?? [];
  const [index, setIndex] = useState(0);
  const [nearViewport, setNearViewport] = useState(false);
  const figure = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = figure.current;
    if (!element) return;
    if (!('IntersectionObserver' in window)) {
      setNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setNearViewport(true);
        observer.disconnect();
      }
    }, { rootMargin: '250px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!nearViewport || images.length < 2) return;
    const adjacent = new Set([(index + 1) % images.length, (index + images.length - 1) % images.length]);
    const pending = Array.from(adjacent, position => {
      const image = new window.Image();
      image.decoding = 'async';
      image.sizes = sizes;
      image.srcset = sourceSet(images[position].src);
      image.src = galleryPreviewSource(images[position].src, 640);
      void image.decode().catch(() => {});
      return image;
    });
    return () => { pending.length = 0; };
  }, [index, images, nearViewport]);

  if (!images.length) return null;
  const current = images[index] ?? images[0];
  return <figure ref={figure} className="-mx-5 -mt-5 mb-5 overflow-hidden rounded-t-2xl sm:-mx-6 sm:-mt-6">
    <div className="relative aspect-[4/3] bg-[#080a0c]">
      {/* Static responsive previews avoid runtime image optimization on every slide. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={galleryPreviewSource(current.src, 640)} srcSet={sourceSet(current.src)} sizes={sizes}
        alt={current.caption} width={640} height={480} decoding="async" loading={nearViewport ? 'eager' : 'lazy'}
        className="absolute inset-0 h-full w-full object-contain object-center" />
    </div>
    <figcaption className="flex min-h-11 items-center justify-between gap-2 bg-[#15191b] px-3 py-1">
      <span className="min-w-0 text-xs text-white/70" aria-live="polite">{current.caption}</span>
      {images.length > 1 && <div className="flex shrink-0 items-center gap-1">
        <button type="button" aria-label="Imagen anterior" onClick={() => setIndex(i => (i + images.length - 1) % images.length)}
          className="grid h-10 w-10 place-items-center rounded-full text-white hover:bg-white/10"><ChevronLeft size={20} /></button>
        <span className="text-xs text-white/70">{index + 1} / {images.length}</span>
        <button type="button" aria-label="Imagen siguiente" onClick={() => setIndex(i => (i + 1) % images.length)}
          className="grid h-10 w-10 place-items-center rounded-full text-white hover:bg-white/10"><ChevronRight size={20} /></button>
      </div>}
    </figcaption>
  </figure>;
}
