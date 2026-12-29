export type SessionClaims = {
  id: number;
  username: string;
  role: "owner" | "admin" | "viewer";
  iat: number;
  exp: number;
};

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export function getJwtSecret(): string | null {
  const configuredSecret = process.env.JWT_SECRET?.trim();
  if (!configuredSecret || /^(?:REPLACE|CHANGE|YOUR|EXAMPLE)_/i.test(configuredSecret)) return null;
  if (new TextEncoder().encode(configuredSecret).byteLength < 32) return null;
  return configuredSecret;
}

function decodeBase64Url(value: string): ArrayBuffer {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("Invalid base64url value");
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

/** Verify the app's HS256 session token using Web Crypto (Edge/Workers-safe). */
export async function verifySessionToken(token: string): Promise<SessionClaims | null> {
  try {
    if (token.length > 4096) return null;
    const [encodedHeader, encodedPayload, encodedSignature, extra] = token.split(".");
    if (!encodedHeader || !encodedPayload || !encodedSignature || extra !== undefined) return null;

    const secret = getJwtSecret();
    if (!secret) return null;

    const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(encodedHeader))) as { alg?: string; typ?: string };
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;

    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const signatureValid = await crypto.subtle.verify(
      "HMAC",
      key,
      decodeBase64Url(encodedSignature),
      new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`),
    );
    if (!signatureValid) return null;

    const payload = JSON.parse(new TextDecoder().decode(decodeBase64Url(encodedPayload))) as Partial<SessionClaims> & { nbf?: unknown };
    const validRole = payload.role === "owner" || payload.role === "admin" || payload.role === "viewer";
    const now = Math.floor(Date.now() / 1000);
    const validIssuedAt = Number.isSafeInteger(payload.iat) && (payload.iat ?? Number.POSITIVE_INFINITY) <= now + 60;
    const validExpiry =
      Number.isSafeInteger(payload.exp)
      && (payload.exp ?? 0) > now
      && (payload.exp ?? 0) > (payload.iat ?? Number.POSITIVE_INFINITY)
      && (payload.exp ?? 0) - (payload.iat ?? 0) <= SESSION_TTL_SECONDS + 60;

    if (
      !Number.isSafeInteger(payload.id) ||
      (payload.id ?? 0) <= 0 ||
      typeof payload.username !== "string" ||
      payload.username.length === 0 ||
      payload.username.length > 64 ||
      !validRole ||
      !validIssuedAt ||
      !validExpiry ||
      now - (payload.iat ?? 0) > SESSION_TTL_SECONDS ||
      (payload.nbf !== undefined && (!Number.isSafeInteger(payload.nbf) || (payload.nbf as number) > now + 60))
    ) {
      return null;
    }

    return payload as SessionClaims;
  } catch {
    return null;
  }
}
