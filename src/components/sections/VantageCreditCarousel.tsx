'use client';

import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export type VantageSlide = { file: string; label: string; alt: string };

/**
 * Carrusel de las piezas oficiales. Sin autoavance (respeta reduced-motion y no mueve contenido sin acción),
 * con scroll-snap táctil, botones, puntos y teclado (flechas dentro del carrusel).
 */
export function VantageCreditCarousel({ slides }: { slides: readonly VantageSlide[] }) {
  const track = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);

  const goTo = useCallback((next: number) => {
    const el = track.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(slides.length - 1, next));
    const child = el.children[clamped] as HTMLElement | undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    child?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', inline: 'start', block: 'nearest' });
    setIndex(clamped);
  }, [slides.length]);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => {
      const width = (el.children[0] as HTMLElement | undefined)?.offsetWidth ?? 1;
      setIndex(Math.round(el.scrollLeft / (width + 16)));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div role="group" aria-roledescription="carrusel" aria-label="Piezas del Crédito Vantage" className="relative">
      <ul
        ref={track}
        tabIndex={0}
        aria-label="Desliza para ver las piezas"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') { e.preventDefault(); goTo(index + 1); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(index - 1); }
        }}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e3b653] motion-reduce:scroll-auto [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((slide, i) => (
          <li key={slide.file} aria-roledescription="diapositiva" aria-label={`${i + 1} de ${slides.length}: ${slide.label}`}
            className="w-[78%] shrink-0 snap-start sm:w-[46%] lg:w-[62%] xl:w-[56%]">
            <Image src={`/images/credito-vantage/${slide.file}.webp`} alt={slide.alt} width={960} height={1200}
              sizes="(min-width:1280px) 28vw, (min-width:1024px) 32vw, (min-width:640px) 46vw, 78vw"
              className="h-auto w-full rounded-2xl border border-white/10 shadow-[0_20px_60px_rgba(0,0,0,.45)]" />
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2" role="tablist" aria-label="Elegir pieza">
          {slides.map((slide, i) => (
            <button key={slide.file} type="button" role="tab" aria-selected={i === index} aria-label={slide.label} onClick={() => goTo(i)}
              className="flex h-11 w-6 items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e3b653]">
              <span className={`block h-2 rounded-full transition-all motion-reduce:transition-none ${i === index ? 'w-6 bg-[#e3b653]' : 'w-2 bg-white/30'}`} />
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => goTo(index - 1)} disabled={index === 0} aria-label="Pieza anterior"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 text-white disabled:opacity-35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e3b653]"><ChevronLeft size={20} aria-hidden="true" /></button>
          <button type="button" onClick={() => goTo(index + 1)} disabled={index >= slides.length - 1} aria-label="Pieza siguiente"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 text-white disabled:opacity-35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e3b653]"><ChevronRight size={20} aria-hidden="true" /></button>
        </div>
      </div>
    </div>
  );
}
