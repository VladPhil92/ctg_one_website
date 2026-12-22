'use client';

import React from 'react';
import { FadeInSection } from '@/components/ui/FadeInSection';
import styles from './SectorsShowcase.module.css';

type SectorItem = { id: string; icon: string; label: string };

const s = styles;

/** Animated, hand-built icons (24x24). Motion is pure CSS and disabled for reduced-motion users. */
const ICONS: Record<string, React.ReactNode> = {
  food: (
    <>
      <path d="M3 18h18" />
      <path d="M5 18a7 7 0 0 1 14 0" />
      <path d="M12 9V7.5" />
      <path className={s.steam} d="M8.5 6c-1-1 1-2 0-3" />
      <path className={s.steam} d="M12 5.5c-1-1 1-2 0-3" />
      <path className={s.steam} d="M15.5 6c-1-1 1-2 0-3" />
    </>
  ),
  drinks: (
    <>
      <path d="M7 3h10l-.6 6.5a4.4 4.4 0 0 1-8.8 0L7 3Z" />
      <path d="M12 14v6M8.5 20h7" />
      <path d="M7.4 7.5h9.2" />
      <circle className={s.bubble} cx="11" cy="9.5" r=".7" />
      <circle className={s.bubble} cx="13.3" cy="10.5" r=".6" />
    </>
  ),
  hospitality: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="1.5" />
      <path d="M10 21v-3.5h4V21" />
      <rect className={s.win} x="8" y="6.5" width="2.2" height="2.2" />
      <rect className={s.win} x="13.8" y="6.5" width="2.2" height="2.2" />
      <rect className={s.win} x="8" y="11" width="2.2" height="2.2" />
      <rect className={s.win} x="13.8" y="11" width="2.2" height="2.2" />
    </>
  ),
  experiences: (
    <>
      <path className={s.twinkle} d="M10 5l1.6 4.4L16 11l-4.4 1.6L10 17l-1.6-4.4L4 11l4.4-1.6L10 5Z" />
      <path className={`${s.twinkle} ${s.t2}`} d="M18 3v4M16 5h4" />
      <path className={`${s.twinkle} ${s.t3}`} d="M18.5 14v3.5M16.75 15.75h3.5" />
    </>
  ),
  health: (
    <>
      <path className={s.beat} d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" />
      <path className={s.ecg} d="M6 12.5h3l1.5-3 2.5 6 1.5-3H18" />
    </>
  ),
  safety: (
    <>
      <path d="M3 17h18" />
      <path d="M5 17a7 7 0 0 1 14 0" />
      <path d="M12 6v4M9 8.2V10M15 8.2V10" />
      <path className={s.shield} d="M12 19.5l3 1.2v-2.2" />
      <path className={s.shield} d="M12 19.5l-3 1.2v-2.2" />
    </>
  ),
  hr: (
    <>
      <circle cx="6.5" cy="8" r="2.5" />
      <circle cx="17.5" cy="8" r="2.5" />
      <circle cx="12" cy="13" r="2.5" />
      <path d="M3 19c.5-2.4 2-3.5 3.5-3.5M21 19c-.5-2.4-2-3.5-3.5-3.5M8.5 20.5c.5-2 1.8-3 3.5-3s3 1 3.5 3" />
      <path className={s.link} d="M8.8 9.2l1.6 2M15.2 9.2l-1.6 2" />
    </>
  ),
  tech: (
    <>
      <rect x="7" y="7" width="10" height="10" rx="1.5" />
      <rect className={s.chipcore} x="10" y="10" width="4" height="4" rx=".6" />
      <path className={s.trace} d="M10 7V3.5M14 7V3.5M10 20.5V17M14 20.5V17M7 10H3.5M7 14H3.5M20.5 10H17M20.5 14H17" />
    </>
  ),
};

export function SectorsShowcase({ items, ariaLabel }: { items: SectorItem[]; ariaLabel: string }) {
  return (
    <ul className={s.grid} aria-label={ariaLabel}>
      {items.map((item, index) => (
        <li key={item.id}>
          <FadeInSection delay={0.03 + index * 0.05}>
            <div className={s.card} style={{ ['--d' as string]: `${index * 0.7}s` }}>
              <span className={s.index} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
              <span className={s.frame} aria-hidden="true">
                <span className={s.orbit} />
                <span className={s.core}>
                  <svg className={s.svg} viewBox="0 0 24 24">{ICONS[item.icon]}</svg>
                </span>
              </span>
              <div className={s.label}>
                {item.label}
                <div className={s.bar} />
              </div>
            </div>
          </FadeInSection>
        </li>
      ))}
    </ul>
  );
}
