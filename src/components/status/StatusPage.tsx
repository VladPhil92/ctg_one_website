'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { PublicPageShell } from '@/components/PublicPageShell';
import { useLanguage } from '@/contexts/LanguageContext';
import styles from './StatusPage.module.css';

type StatusKind = 'not-found' | 'error';

const COPY = {
  'not-found': {
    code: '404',
    es: { title: 'No encontramos esta página', body: 'El enlace puede haber cambiado o la página ya no existe. Vuelve al inicio o entra a tu cuenta.' },
    en: { title: "We couldn't find this page", body: 'The link may have changed or the page no longer exists. Go back home or open your account.' },
  },
  error: {
    code: '500',
    es: { title: 'Algo salió mal', body: 'Tuvimos un problema al cargar esta página. Tus datos están seguros. Intenta de nuevo en unos segundos.' },
    en: { title: 'Something went wrong', body: 'We hit a problem loading this page. Your data is safe. Please try again in a few seconds.' },
  },
} as const;

export function StatusPage({ kind, onRetry }: { kind: StatusKind; onRetry?: () => void }) {
  const { locale } = useLanguage();
  const lang = locale === 'es' ? 'es' : 'en';
  const copy = COPY[kind];
  const text = copy[lang];

  return (
    <PublicPageShell>
      <section className={styles.wrap} aria-labelledby="status-title">
        <div className={styles.card}>
          <Image src="/icons/icon-192.png" alt="" width={88} height={88} className={styles.coin} priority />
          <p className={styles.code} aria-hidden="true">{copy.code}</p>
          <h1 id="status-title" className={styles.title}>{text.title}</h1>
          <p className={styles.body}>{text.body}</p>
          <div className={styles.actions}>
            {onRetry && (
              <button type="button" onClick={onRetry} className={styles.primary}>
                {lang === 'es' ? 'Reintentar' : 'Try again'}
              </button>
            )}
            <Link href="/" className={onRetry ? styles.secondary : styles.primary}>
              {lang === 'es' ? 'Ir al inicio' : 'Go home'}
            </Link>
            <Link href="/dashboard" className={styles.secondary}>
              {lang === 'es' ? 'Mi cuenta' : 'My account'}
            </Link>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
