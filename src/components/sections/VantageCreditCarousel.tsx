'use client';

import Image from 'next/image';
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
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
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: clamped * (el.clientWidth + 16), behavior: reduce ? 'auto' : 'smooth' });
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

  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    goTo(index + (event.key === 'ArrowRight' ? 1 : -1));
  }

  return (
    <fieldset aria-roledescription="carrusel" aria-label="Piezas del Crédito Vantage" className="relative mx-auto max-w-[29rem]">
      <ul
        ref={track}
        aria-label="Desliza para ver las piezas"
        className="flex snap-x snap-mandatory gap-[16px] overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e3b653] motion-reduce:scroll-auto [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((slide, i) => (
          <li key={slide.file} aria-roledescription="diapositiva" aria-label={`${i + 1} de ${slides.length}: ${slide.label}`}
            className="w-full shrink-0 snap-start">
            <a href={`/images/credito-vantage/${slide.file}.webp`} target="_blank" rel="noopener noreferrer"
              className="block cursor-zoom-in rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-black">
              <span className="sr-only">Abrir en tamaño completo en otra pestaña. </span>
              <Image src={`/images/credito-vantage/${slide.file}.webp`} alt={slide.alt} width={960} height={1200}
                sizes="(min-width:540px) 464px, 92vw"
                className="h-auto w-full rounded-2xl border border-white/10 shadow-[0_20px_60px_rgba(0,0,0,.45)]" />
            </a>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-0.5">
          {slides.map((slide, i) => (
            <button key={slide.file} type="button" onKeyDown={navigate} aria-pressed={i === index} aria-label={slide.label} onClick={() => goTo(i)}
              className="flex h-11 w-8 items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e3b653]">
              <span className={`block h-2 rounded-full transition-all motion-reduce:transition-none ${i === index ? 'w-6 bg-[#e3b653]' : 'w-2 bg-white/30'}`} />
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button type="button" onKeyDown={navigate} onClick={() => goTo(index - 1)} disabled={index === 0} aria-label="Pieza anterior"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 text-white disabled:opacity-35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e3b653]"><ChevronLeft size={20} aria-hidden="true" /></button>
          <button type="button" onKeyDown={navigate} onClick={() => goTo(index + 1)} disabled={index >= slides.length - 1} aria-label="Pieza siguiente"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 text-white disabled:opacity-35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e3b653]"><ChevronRight size={20} aria-hidden="true" /></button>
        </div>
      </div>
    </fieldset>
  );
}
