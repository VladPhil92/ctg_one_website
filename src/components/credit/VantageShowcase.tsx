'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import styles from './VantageShowcase.module.css';

type Portrait = { file: string; title: string; alt: string };

export function VantageShowcase({ portraits }: { portraits: readonly Portrait[] }) {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const stage = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [index, setIndex] = useState(0);
  const playing = visible && !paused && !reduced;

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setReduced(preference.matches);
    updatePreference();
    preference.addEventListener('change', updatePreference);

    let inView = !('IntersectionObserver' in window);
    const updateVisibility = () => setVisible(inView && !document.hidden);
    const observer = inView ? null : new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= 0.25;
      updateVisibility();
    }, { threshold: 0.25 });
    observer?.observe(node);
    document.addEventListener('visibilitychange', updateVisibility);
    updateVisibility();
    return () => {
      observer?.disconnect();
      preference.removeEventListener('change', updatePreference);
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setIndex(i => (i + 1) % portraits.length), 7000);
    return () => window.clearInterval(timer);
  }, [playing, portraits.length]);

  function move(step: number) {
    setPaused(true);
    setIndex(i => (i + step + portraits.length) % portraits.length);
  }

  return (
    <div ref={stage} className={styles.stage} data-playing={playing}>
      <div className={styles.photos}>
        {portraits.map((portrait, i) => (
          <Image key={portrait.file} src={`/images/credito-vantage/${portrait.file}.webp`}
            alt={portrait.alt} aria-hidden={index !== i} fill
            sizes="(max-width:760px) 100vw, (min-width:1376px) 840px, 64vw"
            className={index === i ? styles.active : undefined} />
        ))}
      </div>
      <svg aria-hidden="true" className={styles.threads} viewBox="0 0 500 160" fill="none">
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} pathLength="1" stroke={i < 6 ? '#ffdb8a' : '#ff884b'}
            d={`M0 ${90 + i * 5} C150 ${-30 + i * 12}, 250 ${190 - i * 11}, 500 ${80 + i * 4}`} />
        ))}
      </svg>
      <div className={styles.seal}>
        <Image src="/images/credito-vantage/alianza-ctg-vantage.webp"
          alt="CTG One Technology en alianza con Vantage The Finance Practice" width={576} height={576}
          sizes="(max-width:760px) 34vw, 220px" unoptimized />
      </div>
      <fieldset className={styles.controls} aria-label={es ? "Fotografías de Crédito Vantage" : "Vantage credit photos"}>
        <span aria-live={playing ? 'off' : 'polite'}>{es ? portraits[index].title : ({ pareja: 'Pensioners', maestra: 'Teachers', mesada: 'Debt consolidation' } as Record<string, string>)[portraits[index].file] ?? portraits[index].title}</span>
        {!reduced && (
          <button type="button" onClick={() => setPaused(value => !value)}
            aria-label={es ? (paused ? 'Reanudar presentación' : 'Pausar presentación') : (paused ? 'Resume slideshow' : 'Pause slideshow')}>
            {paused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}
          </button>
        )}
        <button type="button" aria-label={es ? "Foto anterior" : "Previous photo"} onClick={() => move(-1)}><ChevronLeft aria-hidden="true" /></button>
        <button type="button" aria-label={es ? "Foto siguiente" : "Next photo"} onClick={() => move(1)}><ChevronRight aria-hidden="true" /></button>
      </fieldset>
    </div>
  );
}
