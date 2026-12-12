// Small in-memory limiter: at most `max` attempts per `windowMs` for each key.
// Resets when the app restarts, which is acceptable for a login brake
// (per-account lockout in auth.ts is the persistent defence).
export function createLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return {
    allow(key: string, now = Date.now()): boolean {
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= max) {
        hits.set(key, recent);
        return false;
      }
      recent.push(now);
      hits.set(key, recent);
      if (hits.size > 10_000) hits.clear(); // memory guard against key flooding
      return true;
    },
  };
}
