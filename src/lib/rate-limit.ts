type RateLimitBucket = { count: number; resetAt: number };

const globalForRateLimit = globalThis as typeof globalThis & {
  __adminTrackRateLimitBuckets?: Map<string, RateLimitBucket>;
};
const buckets = globalForRateLimit.__adminTrackRateLimitBuckets ?? new Map<string, RateLimitBucket>();
globalForRateLimit.__adminTrackRateLimitBuckets = buckets;
const MAX_BUCKETS = 4096;

export type RateLimitResult = { allowed: true; retryAfterSeconds: 0 } | { allowed: false; retryAfterSeconds: number };

/** Process-local limiter intended for the single-machine local installation. */
export function consumeRateLimit(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitResult {
  for (const [bucketKey, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(bucketKey);
  }

  const safeKey = key.slice(0, 256);
  const current = buckets.get(safeKey);
  if (!current || current.resetAt <= now) {
    if (buckets.size >= MAX_BUCKETS) {
      const oldestKey = buckets.keys().next().value as string | undefined;
      if (oldestKey !== undefined) buckets.delete(oldestKey);
    }
    buckets.set(safeKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (current.count >= limit) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) };
  }

  current.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export function clearRateLimit(key: string) {
  buckets.delete(key.slice(0, 256));
}

export function clientIdentifier(headers: Headers): string {
  const forwarded = headers.get("cf-connecting-ip")
    ?? headers.get("x-real-ip")
    ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (forwarded && /^[\da-f:.]{1,64}$/i.test(forwarded) ? forwarded : "unknown").toLowerCase();
}
