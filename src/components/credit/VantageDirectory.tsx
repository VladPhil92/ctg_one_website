'use client';

import { useState } from 'react';
import { GraduationCap, Landmark, MessageCircle, Search } from 'lucide-react';
import {
  VANTAGE_EDUCATION_SECRETARIATS, VANTAGE_PENSION_PAYERS,
  VANTAGE_WHATSAPP_DISPLAY, VANTAGE_WHATSAPP_E164,
} from '@/lib/credit/vantage-credit';
import styles from './Vantage.module.css';

const groups = [
  { label: 'Pagadurías de pensionados', icon: Landmark, names: VANTAGE_PENSION_PAYERS },
  { label: 'Secretarías de Educación', icon: GraduationCap, names: VANTAGE_EDUCATION_SECRETARIATS },
];

function normalize(value: string) {
  return value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function VantageDirectory() {
  const [query, setQuery] = useState('');
  const results = groups.map(({ names, ...rest }) => ({
    ...rest, names: names.filter((name) => normalize(name).includes(normalize(query))),
  }));
  const count = results.reduce((sum, group) => sum + group.names.length, 0);

  return (
    <div className={styles.directory} id="vantage-convenios">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className={styles.kicker}>Consulta por entidad</p>
          <h2 className={styles.subtitle}>Convenios activos</h2>
          <p className="text-slate-300">Busca quién paga tu pensión o tu nómina.</p>
        </div>
        <label className={styles.search}>
          <Search aria-hidden="true" size={20} />
          <input type="search" aria-label="Buscar entidad" value={query} placeholder="Ej. Colpensiones o Bolívar"
            onChange={(event) => setQuery(event.target.value)} />
        </label>
      </div>
      <output className={count ? 'sr-only' : 'mt-6 block text-amber-200'}>
        {count ? `${count} ${count === 1 ? 'coincidencia' : 'coincidencias'}` : 'No encontramos esa entidad. Revisa el nombre o consulta a un asesor.'}
      </output>
      <div className="grid gap-6 md:grid-cols-2">
        {results.map(({ label, icon: Icon, names }) => names.length > 0 && (
          <div key={label} className="mt-6 border-t border-white/15 pt-5">
            <h3 className="flex items-center gap-3 text-lg font-semibold text-[#f4d493]"><Icon size={21} aria-hidden="true" />{label}</h3>
            <ul className="mt-4 columns-1 gap-5 text-[.94rem] leading-relaxed text-slate-200 sm:columns-2 md:columns-1 lg:columns-2">
              {names.map((name) => <li className="mb-1.5 break-inside-avoid" key={name}>{name}</li>)}
            </ul>
          </div>
        ))}
      </div>
      <a href={`https://wa.me/${VANTAGE_WHATSAPP_E164}`} target="_blank" rel="noopener noreferrer" className={styles.contact}>
        <MessageCircle aria-hidden="true" size={19} /> Verificar por WhatsApp {VANTAGE_WHATSAPP_DISPLAY}
      </a>
    </div>
  );
}
