export type SecurityEvent =
  | "auth.login.succeeded"
  | "auth.login.failed"
  | "auth.login.rate_limited"
  | "auth.registration.rate_limited";

export type SecurityEventDetails = {
  clientIp?: string;
  userId?: number;
  retryAfterSeconds?: number;
};

/** Build a whitelist-only log entry; passwords, cookies, tokens, and request bodies are never accepted. */
export function buildSecurityEventEntry(
  event: SecurityEvent,
  details: SecurityEventDetails = {},
  now = new Date(),
) {
  const clientIp = details.clientIp && /^[\da-f:.]{1,64}$/i.test(details.clientIp)
    ? details.clientIp.toLowerCase()
    : "unknown";
  const entry: {
    event: SecurityEvent;
    timestamp: string;
    clientIp: string;
    userId?: number;
    retryAfterSeconds?: number;
  } = {
    event,
    timestamp: now.toISOString(),
    clientIp,
  };
  if (event === "auth.login.succeeded" && Number.isSafeInteger(details.userId) && (details.userId ?? 0) > 0) {
    entry.userId = details.userId;
  }
  if (Number.isSafeInteger(details.retryAfterSeconds) && (details.retryAfterSeconds ?? 0) > 0) {
    entry.retryAfterSeconds = details.retryAfterSeconds;
  }
  return entry;
}

export function logSecurityEvent(event: SecurityEvent, details: SecurityEventDetails = {}) {
  console.warn(`[security] ${JSON.stringify(buildSecurityEventEntry(event, details))}`);
}
