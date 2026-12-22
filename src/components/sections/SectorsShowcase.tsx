'use client';

import React from 'react';
import { FadeInSection } from '@/components/ui/FadeInSection';
import { SECTOR_ILLUSTRATIONS } from './SectorIllustrations';
import styles from './SectorsShowcase.module.css';

type SectorItem = { id: string; icon: string; label: string };

const s = styles;

export function SectorsShowcase({ items, ariaLabel }: { items: SectorItem[]; ariaLabel: string }) {
  return (
    <ul className={s.grid} aria-label={ariaLabel}>
      {items.map((item, index) => (
        <li key={item.id}>
          <FadeInSection delay={0.03 + index * 0.05}>
            <div className={s.card} style={{ ['--d' as string]: `${index * 0.7}s` }}>
              <span className={s.index} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
              <span className={s.scene} aria-hidden="true">
                <svg className={s.svg} viewBox="0 0 200 110" preserveAspectRatio="xMidYMid meet">
                  {SECTOR_ILLUSTRATIONS[item.icon]}
                </svg>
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
