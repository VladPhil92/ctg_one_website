// Fixed-window limiter kept in process memory: enough for the single web
// instance; a restart resets it.
const hits = new Map<string, { count: number; resetAt: number }>();
const MAX_KEYS = 5_000;

export function overLimit(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    if (hits.size >= MAX_KEYS) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      if (hits.size >= MAX_KEYS) hits.delete(hits.keys().next().value!);
    }
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > limit;
}
