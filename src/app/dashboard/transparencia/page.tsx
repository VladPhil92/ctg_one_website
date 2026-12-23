'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, MessageSquare, Target } from 'lucide-react';
import { AccountSurface } from '@/components/dashboard/AccountSurface';
import { useAuth } from '@/contexts/AuthContext';
import { MAX_COMMENTS_PER_DAY, UPDATE_KIND_LABEL, type PublicMetric, type PublicUpdate } from '@/lib/transparency/model';

const number = new Intl.NumberFormat('es-CO');
const date = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });

function CommentBox({ updateId, onSent }: { updateId: string; onSent: () => void }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true); setMsg(null);
    try {
      const res = await fetch('/api/dashboard/transparency/comments', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ updateId, body: text }),
      });
      if (res.status === 429) setMsg(`Llegaste al límite de ${MAX_COMMENTS_PER_DAY} comentarios por día.`);
      else if (!res.ok) setMsg('No pudimos enviar tu comentario. Intenta de nuevo.');
      else { setText(''); setMsg('¡Gracias! Tu comentario se publicará cuando el equipo lo revise.'); onSent(); }
    } catch { setMsg('No pudimos enviar tu comentario. Intenta de nuevo.'); }
    setBusy(false);
  }
  return (
    <div className="mt-3">
      <label className="sr-only" htmlFor={`c-${updateId}`}>Tu comentario</label>
      <textarea id={`c-${updateId}`} value={text} maxLength={500} onChange={e => setText(e.target.value)} rows={2} placeholder="Comparte tu opinión sobre este avance"
        className="w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm text-white" />
      <div className="mt-2 flex items-center gap-3">
        <button type="button" disabled={busy || text.trim().length < 2} onClick={() => void send()}
          className="min-h-11 rounded-xl bg-[#e3b653] px-4 text-xs font-bold text-[#171207] disabled:opacity-50">Comentar</button>
        {msg && <span role="status" className="text-xs text-white/70">{msg}</span>}
      </div>
    </div>
  );
}

export default function TransparencyPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [updates, setUpdates] = useState<PublicUpdate[]>([]);
  const [metrics, setMetrics] = useState<PublicMetric[]>([]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace('/iniciar-sesion?next=/dashboard/transparencia');
  }, [isLoading, isAuthenticated, router]);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard/transparency', { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.updates) || !Array.isArray(data.metrics)) throw new Error('read');
      setUpdates(data.updates); setMetrics(data.metrics); setState('ready');
    } catch { setState('error'); }
  }, []);
  useEffect(() => { if (isAuthenticated) void load(); }, [isAuthenticated, load]);

  const byOffering = useMemo(() => {
    const map = new Map<string, { label: string; items: PublicMetric[] }>();
    for (const m of metrics) {
      const entry = map.get(m.offeringId) ?? { label: m.offeringLabel, items: [] };
      entry.items.push(m); map.set(m.offeringId, entry);
    }
    return [...map.values()];
  }, [metrics]);

  if (isLoading || !isAuthenticated) return null;

  return (
    <AccountSurface area="invest" code="ACC-14" eyebrow="CTG One · Transparencia" title="Transparencia de proyectos"
      description="Mira los avances de los proyectos, el impacto que se está logrando y cuéntanos qué piensas. Tu voz ayuda a mejorar."
      icon={<Eye size={21} aria-hidden="true" />}>
      <section className="accountPanel">
        <div className="accountPanelHeader"><div>
          <p className="accountMicro"><Target size={12} aria-hidden="true" /> Tablero de impacto</p>
          <h2>Lo que se está logrando</h2>
          <p>Cifras cargadas por el equipo de CTG One a partir de registros verificados, con su fecha de corte.</p>
        </div></div>
        {state === 'loading' ? <p className="text-sm text-white/55" role="status">Cargando…</p>
          : state === 'error' ? <p className="accountNotice error" role="alert">No pudimos cargar la información. Intenta de nuevo más tarde.</p>
          : byOffering.length === 0 ? <p className="text-sm text-white/65">Aún no hay cifras de impacto publicadas. Las verás aquí en cuanto estén verificadas.</p>
          : byOffering.map(group => (
            <div key={group.label} className="mb-4">
              <h3 className="mb-2 text-sm font-semibold text-[#f0c668]">{group.label}</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                {group.items.map(m => (
                  <article key={m.id} className="rounded-2xl border border-[#e3b653]/20 bg-[#e3b653]/[.045] p-4">
                    <p className="accountMicro">{m.label}</p>
                    <strong className="mt-2 block font-outfit text-2xl text-white">{number.format(m.value)} <span className="text-sm text-white/70">{m.unit}</span></strong>
                    <p className="mt-1 text-xs text-white/55">Al {date(m.asOf)}</p>
                  </article>
                ))}
              </div>
            </div>
          ))}
      </section>

      <section className="accountPanel">
        <div className="accountPanelHeader"><div>
          <p className="accountMicro"><MessageSquare size={12} aria-hidden="true" /> Actualizaciones</p>
          <h2>Novedades de los proyectos</h2>
        </div></div>
        {state === 'ready' && updates.length === 0 && <p className="text-sm text-white/65">Todavía no hay novedades publicadas. Te avisaremos aquí cuando haya avances.</p>}
        {updates.map(u => (
          <article key={u.id} className="mb-4 rounded-2xl border border-white/10 bg-white/[.025] p-5">
            <p className="accountMicro">{UPDATE_KIND_LABEL[u.kind]} · {u.offeringLabel} · {date(u.publishedAt)}</p>
            <h3 className="mt-2 font-outfit text-lg text-white">{u.title}</h3>
            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-white/80">{u.body}</p>
            {u.comments.length > 0 && (
              <ul className="mt-4 space-y-2" aria-label="Comentarios">
                {u.comments.map(c => (
                  <li key={c.id} className="rounded-xl border border-white/10 p-3 text-sm text-white/80">
                    <strong className="text-[#f0c668]">{c.mine ? 'Tú' : c.author}</strong>{c.pending && <em className="ml-2 text-xs text-white/55">en revisión</em>}
                    <p className="mt-1 whitespace-pre-line">{c.body}</p>
                  </li>
                ))}
              </ul>
            )}
            <CommentBox updateId={u.id} onSent={() => void load()} />
          </article>
        ))}
        <p className="mt-4 text-xs leading-5 text-white/55">Esta información es solo informativa: no es una oferta, una promesa de rentabilidad ni una proyección financiera. Los comentarios se publican tras una revisión del equipo.</p>
      </section>
    </AccountSurface>
  );
}
