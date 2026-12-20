'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { countUnseenInterestUpdates, INTEREST_SEEN_STORAGE_KEY } from '@/lib/investment/interest-requests';

export function InterestUpdatesLink({ ownerId }: { ownerId?: string }) {
  const [unseen, setUnseen] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/dashboard/investment-interests', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json();
        if (!Array.isArray(data.requests) || (ownerId && data.ownerId !== ownerId)) return;
        const seen = window.localStorage.getItem(`${INTEREST_SEEN_STORAGE_KEY}:${data.ownerId}`);
        setUnseen(countUnseenInterestUpdates(data.requests, seen));
      } catch { /* the badge is optional */ }
    })();
    return () => controller.abort();
  }, [ownerId]);
  return <Link href="/dashboard/invertir/solicitudes" prefetch={false} className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#e3b653]">
    Mis solicitudes de inversión
    {unseen > 0 && <span className="rounded-full bg-[#e3b653] px-2 py-0.5 text-xs font-bold text-[#171207]">{unseen} {unseen === 1 ? 'novedad' : 'novedades'}</span>}
    <ArrowRight size={16} aria-hidden="true" />
  </Link>;
}
