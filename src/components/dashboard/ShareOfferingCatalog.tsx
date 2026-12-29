'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Mail, Calculator, Building2, FileText } from 'lucide-react';
import { shareOfferings, parseShareTenths, sharePriceCOP, formatSharePercent } from '@/lib/investment/share-offerings';
import { OfferingGallery } from './OfferingGallery';
import { inquirySubject } from '@/lib/investment/commercial-fiches';
import { InterestRequestForm } from './InterestRequestForm';
import { SharePurchasePanel, type ShareDestination, type ShareInventory, type SharePurchaseView } from './SharePurchasePanel';

type Offering = (typeof shareOfferings)[number];
const cop = (amount: number) => `COP ${amount.toLocaleString('es-CO')}`;

type PurchaseState = { offerings: ShareInventory[]; purchases: SharePurchaseView[]; destinations: ShareDestination[] };

function ShareCard({ offer, email, purchase, reload }: { offer: Offering; email: string; purchase: PurchaseState | null; reload: () => void }) {
  const [percentage, setPercentage] = useState('0,1');
  const tenths = parseShareTenths(percentage, offer.maxPercent);
  const amount = tenths === null ? null : sharePriceCOP(offer.pricePerPercentCOP, tenths);
  const subject = inquirySubject('Participación en utilidades', `${offer.name} · ${offer.location}`);
  const body = tenths === null || amount === null ? '' :
    `Hola, quisiera consultar la participación en utilidades de ${formatSharePercent(tenths)} % de ${offer.name} · ${offer.location}${'issuer' in offer ? ` · Sociedad: ${offer.issuer}` : ''}, por ${cop(amount)}. Agradezco confirmar disponibilidad y condiciones contractuales.`;
  const href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return <article id={`oferta-${offer.id}`} className="flex min-w-0 flex-col rounded-2xl border border-white/10 bg-[#101315] p-5 sm:p-6">
    <OfferingGallery offeringId={offer.id} />
    <div className="flex items-start gap-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#e3b653]/10 text-[#e3b653]"><Building2 size={21} aria-hidden="true" /></span>
      <div className="min-w-0">
        <h2 className="font-outfit text-xl font-semibold">{offer.name}</h2>
        <p className="mt-1 text-sm text-white/65">{offer.location}</p>
        {'issuer' in offer && offer.id !== 'worldmakers' && <p className="mt-1 text-sm text-white/65">Sociedad responsable propuesta · {offer.issuer}</p>}
      </div>
    </div>
    {'description' in offer && <p className="mt-4 text-sm leading-6 text-white/65">{offer.description}</p>}
    <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
      <div><dt className="text-white/60">Precio por 1 %</dt><dd className="mt-1 font-semibold">{cop(offer.pricePerPercentCOP)}</dd></div>
      <div><dt className="text-white/60">Oferta máxima</dt><dd className="mt-1 font-semibold">{offer.maxPercent} %</dd></div>
    </dl>
    {offer.id === 'big-day-tota' && <p className="mt-4 text-sm leading-6 text-white/70">
      Participación en las utilidades de la operación hotelera de CTG Suites S.A.S., mediante arrendamiento y acuerdos de uso de marca sujetos a formalización. El 50 % equivale a COP 265.000.000 al precio publicado. Las condiciones económicas constan en el contrato de participación en utilidades.
    </p>}
    <Link href={`/dashboard/invertir/acciones/${offer.id}`} className="mt-5 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]"><FileText size={16} aria-hidden="true" /> Ver información legal y financiera<span className="sr-only"> de {offer.name} · {offer.location}</span></Link>
    <div className="mt-5 border-t border-white/10 pt-4">
      <label className="flex items-center gap-2 text-sm font-semibold" htmlFor={offer.id}><Calculator size={16} className="text-[#e3b653]" /> Porcentaje de participación</label>
      <input id={offer.id} inputMode="decimal" value={percentage} onChange={event => setPercentage(event.target.value)}
        aria-describedby={`${offer.id}-help`} aria-invalid={tenths === null}
        className="mt-2 min-h-11 w-full rounded-xl border border-white/20 bg-[#080a0c] px-3 text-white focus:border-[#e3b653] focus:outline-none" />
      <p id={`${offer.id}-help`} className={`mt-2 text-xs ${tenths === null ? 'text-amber-200' : 'text-white/60'}`}>
        {tenths === null ? `Ingresa de 0,1 a ${offer.maxPercent} %, en incrementos de 0,1.` : `Mínimo 0,1 % · incrementos de 0,1 %`}
      </p>
      <div className="mt-4"><p className="text-xs text-white/60">Importe calculado</p>
        <p className="mt-1 font-outfit text-2xl font-semibold" aria-live="polite">{amount === null ? '—' : cop(amount)}</p></div>
      <SharePurchasePanel offeringId={offer.id} percentage={percentage} tenths={tenths} amount={amount}
        inventory={purchase?.offerings.find(o => o.offeringId === offer.id)} purchases={purchase?.purchases ?? []} destinations={purchase?.destinations ?? []} onChanged={reload} />
      <InterestRequestForm modality="acciones" label="Registrar solicitud" disabled={tenths === null}
        selection={{ offering: offer.id, percentage }} />
      {tenths !== null && <a href={href} className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]"><Mail size={16} aria-hidden="true" /> O consultar por correo</a>}
    </div>
  </article>;
}

export function ShareOfferingCatalog({ email }: { email: string }) {
  const [purchase, setPurchase] = useState<PurchaseState | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard/share-purchases', { credentials: 'same-origin', cache: 'no-store' });
      if (res.ok) setPurchase(await res.json());
    } catch { /* sin compra en línea: queda la solicitud de interés */ }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return <div className="mt-7 grid gap-4 lg:grid-cols-2">
    {shareOfferings.map(offer => <ShareCard key={offer.id} offer={offer} email={email} purchase={purchase} reload={() => void load()} />)}
  </div>;
}
