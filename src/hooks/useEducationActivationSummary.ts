'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import type { EducationActivationSummary } from '@/lib/account/activation';

type EducationLibraryPayload = {
  ok?: boolean;
  entitlements?: Array<{ status?: string }>;
  orders?: Array<{ status?: string }>;
  learning?: Array<{
    status?: string;
    progressPercent?: number;
    lastActivityAt?: string;
    continuePath?: string;
    course?: { title?: string };
  }>;
};

const EMPTY_SUMMARY: EducationActivationSummary = {
  state: 'loading', activeEntitlements: 0, activeLearning: 0, pendingOrders: 0, topLearning: null,
};

export function useEducationActivationSummary() {
  const { isAuthenticated, userId } = useAuth();
  const [result, setResult] = useState<{ owner: string | null; summary: EducationActivationSummary }>({
    owner: null, summary: EMPTY_SUMMARY,
  });
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    controller.current?.abort();
    if (!isAuthenticated || !userId) {
      setResult({ owner: null, summary: EMPTY_SUMMARY });
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setResult({ owner: userId, summary: EMPTY_SUMMARY });
    try {
      const response = await fetch('/api/education/library', {
        cache: 'no-store', credentials: 'same-origin', signal: request.signal,
      });
      const payload = (await response.json().catch(() => ({}))) as EducationLibraryPayload;
      if (!response.ok || !payload.ok) throw new Error('Education unavailable');
      const activeEntitlements = (payload.entitlements ?? []).filter(item => item.status === 'active').length;
      const pendingOrders = (payload.orders ?? []).filter(item => item.status === 'initiated' || item.status === 'pending').length;
      const activeLearningItems = (payload.learning ?? [])
        .filter(item => item.status === 'active' && (item.progressPercent ?? 0) < 100)
        .sort((a, b) => Date.parse(b.lastActivityAt ?? '') - Date.parse(a.lastActivityAt ?? ''));
      const top = activeLearningItems.find(item => (item.progressPercent ?? 0) > 0);
      if (!request.signal.aborted) setResult({ owner: userId, summary: {
        state: 'ready', activeEntitlements, activeLearning: activeLearningItems.length, pendingOrders,
        topLearning: top?.continuePath && top.course?.title ? {
          title: top.course.title, progressPercent: Math.max(1, Math.min(99, Math.round(top.progressPercent ?? 0))),
          continuePath: top.continuePath,
        } : null,
      } });
    } catch {
      if (!request.signal.aborted) setResult({ owner: userId, summary: { ...EMPTY_SUMMARY, state: 'error' } });
    }
  }, [isAuthenticated, userId]);

  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [load]);

  return { summary: result.owner === userId ? result.summary : EMPTY_SUMMARY, refresh: load };
}
