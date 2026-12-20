'use client';

import { useCallback, useEffect, useState } from 'react';

type OwnerReadState<T> =
  | { status: 'loading' | 'error'; data: null }
  | { status: 'ready'; data: T };

/** Only expose a response for the current owner and current request generation. */
export function useOwnerScopedRead<T>(owner: string | null, endpoint: string, parse: (value: unknown, owner: string) => T | null) {
  const [generation, setGeneration] = useState(0);
  const [result, setResult] = useState<{ owner: string; generation: number; state: OwnerReadState<T> } | null>(null);
  const refresh = useCallback(() => setGeneration(value => value + 1), []);
  useEffect(() => {
    if (!owner) return;
    const request = new AbortController();
    void (async () => {
      try {
        const response = await fetch(endpoint, { cache: 'no-store', credentials: 'same-origin', signal: request.signal });
        const value = response.ok ? parse(await response.json(), owner) : null;
        if (!request.signal.aborted) setResult({ owner, generation, state: value !== null ? { status: 'ready', data: value } : { status: 'error', data: null } });
      } catch {
        if (!request.signal.aborted) setResult({ owner, generation, state: { status: 'error', data: null } });
      }
    })();
    return () => request.abort();
  }, [owner, endpoint, generation, parse]);
  const state: OwnerReadState<T> = owner && result?.owner === owner && result.generation === generation
    ? result.state : { status: 'loading', data: null };
  return { state, refresh };
}
