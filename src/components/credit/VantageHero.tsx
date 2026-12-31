'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowDown, ArrowRight, ChevronLeft, ChevronRight, MessageCircle } from 'lucide-react';
import { VANTAGE_MAX_AMOUNT_COP, VANTAGE_PARTNER_NAME, VANTAGE_WHATSAPP_E164, formatCop } from '@/lib/credit/vantage-credit';
import { useLanguage } from '@/contexts/LanguageContext';
import { VantageShowcase } from './VantageShowcase';
import styles from './Vantage.module.css';

const portraits = [
  { file: 'pareja', title: 'Pensionados', alt: 'Pareja disfrutando del atardecer en Cartagena' },
  { file: 'maestra', title: 'Docentes', alt: 'Docente con sus cuadernos en el aula' },
  { file: 'mesada', title: 'Compra de cartera', alt: 'Pensionado consultando su celular' },
];

function Coastline() {
  return (
    <svg className={styles.coast} viewBox="0 0 360 220" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="195" cy="122" r="87" strokeDasharray="1 5" opacity=".65" />
      <path d="M117 148a81 81 0 1 1 155 0" opacity=".65" />
      <path d="M95 70q12-2 18 8 1-11 15-17m-2 26q8-1 13 6 1-8 9-12m92-51q10-4 17 4 0-11 13-18" strokeWidth="1.8" />
      <g className={styles.sail}>
        <path d="M153 145q38-48 47-94l-5 87q-17-2-42 7Zm51-76q16 38 43 62l-46 7Z" fill="currentColor" fillOpacity=".08" />
        <path d="m144 152 108-14-18 17q-43-4-73 6Zm58-100 2-13 17 7-18 2M175 133q13-25 18-44" />
      </g>
      <path className={styles.wave} pathLength="1" d="M1 188C114 215 144 132 273 163q43 11 85-5M60 207q73-12 113-31t100-6m-142 29q70-31 115-22m-76 19q41-15 64-10" />
    </svg>
  );
}

export function VantageHero({ home = false }: { home?: boolean }) {
  const { locale } = useLanguage();
  const es = !home || locale === 'es';
  const [index, setIndex] = useState(0);
  const portrait = portraits[index];
  const Heading = home ? 'h2' : 'h1';
  return (
    <div className={home ? `${styles.hero} ${styles.campaign}` : styles.hero}>
      {home ? <VantageShowcase portraits={portraits} /> : (
        <>
          <div className={styles.scene}>
            <Image key={portrait.file} src={`/images/credito-vantage/${portrait.file}.webp`} alt={portrait.alt}
              fill sizes="(max-width: 760px) 100vw, (min-width: 1376px) 870px, 64vw"
              fetchPriority={index === 0 ? 'high' : undefined} loading="eager" />
          </div>
          <Coastline />
        </>
      )}
      <div className={styles.copy}>
        <p className={styles.kicker}>{VANTAGE_PARTNER_NAME}</p>
        <Heading id="vantage-credit-title" className={styles.title}>{es ? 'Crédito por' : 'Payroll and pension'} <em>{es ? 'libranza' : 'loans'}</em></Heading>
        <p className={styles.lead}>{es ? 'Para pensionados y docentes del sector público.' : 'For pensioners and public school teachers.'}</p>
        <p className={styles.amount}>{es ? 'Hasta' : 'Up to'} <strong>{formatCop(VANTAGE_MAX_AMOUNT_COP)}</strong> COP</p>
        <p className="text-sm text-slate-300">{es ? 'Según estudio de crédito y capacidad de pago.' : 'Subject to credit assessment and ability to pay.'}</p>
        <div className={styles.actions}>
          {home ? (
            <Link href="/credito-vantage" className={styles.primary}>{es ? 'Ver requisitos y convenios' : 'View requirements and agreements'} <ArrowRight size={19} aria-hidden="true" /></Link>
          ) : (
            <a href="#verificar" className={styles.primary}>Verificar requisitos <ArrowDown size={18} aria-hidden="true" /></a>
          )}
          {home ? (
            <Link className={styles.secondary} href="/dashboard/creditos">{es ? 'Solicitar desde mi cuenta' : 'Apply from my account'}</Link>
          ) : (
            <a className={styles.secondary} href="#vantage-convenios">Ver convenios</a>
          )}
        </div>
        <a className={styles.contact} href={`https://wa.me/${VANTAGE_WHATSAPP_E164}`} target="_blank" rel="noopener noreferrer">
          <MessageCircle size={18} aria-hidden="true" /> {es ? 'Hablar con un asesor por WhatsApp' : 'Talk to an advisor on WhatsApp'}
        </a>
      </div>
      {!home && (
        <fieldset className={styles.controls} aria-label="Fotografías de Crédito Vantage">
          <span aria-live="polite" aria-atomic="true"><b>0{index + 1}</b> {portrait.title}</span>
          <button type="button" aria-label="Foto anterior" onClick={() => setIndex((index + portraits.length - 1) % portraits.length)}><ChevronLeft aria-hidden="true" /></button>
          <button type="button" aria-label="Foto siguiente" onClick={() => setIndex((index + 1) % portraits.length)}><ChevronRight aria-hidden="true" /></button>
        </fieldset>
      )}
    </div>
  );
}
