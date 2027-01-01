export function boundedText(
  value: unknown,
  maxLength: number,
  { required = true, allowNewlines = false }: { required?: boolean; allowNewlines?: boolean } = {},
): string | null {
  if (value === null || value === undefined) return required ? null : "";
  if (typeof value !== "string") return null;
  const normalized = (allowNewlines ? value.replace(/\r\n?/g, "\n") : value).normalize("NFC").trim();
  const controlCharacters = allowNewlines ? /[\u0000-\u0009\u000b-\u001f\u007f]/u : /[\u0000-\u001f\u007f]/u;
  if ((required && normalized.length === 0) || normalized.length > maxLength || controlCharacters.test(normalized)) {
    return null;
  }
  return normalized;
}

export function parsePositiveInteger(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" && /^\d+$/.test(value) ? Number(value) : Number.NaN;
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

export function parseIsoDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? value : null;
}

export function parseDateTime(value: unknown): Date | null {
  if (typeof value !== "string" && !(value instanceof Date)) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function safeHttpsUrl(value: unknown, maxLength = 2048): string | null {
  const input = boundedText(value, maxLength, { required: false });
  if (!input) return input === "" ? "" : null;
  try {
    const parsed = new URL(input);
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
    const labels = hostname.split(".");
    const blockedSuffixes = ["localhost", "local", "lan", "home", "internal", "test", "example", "invalid"];
    const hasPublicDomainShape = labels.length >= 2
      && labels.every((label) => label.length >= 1 && label.length <= 63 && /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(label))
      && !/^\d+$/.test(labels.at(-1) ?? "")
      && !blockedSuffixes.some((suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`));
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || !hasPublicDomainShape) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
