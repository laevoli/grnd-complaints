import { boundedText } from "./input-validation.ts";

export type AdminRosterEntry = {
  username: string;
  level: number;
  discordTag: string | null;
};

const MAX_ADMIN_ROSTER_ENTRIES = 200;

function splitRosterLine(line: string): string[] | null {
  if (/[|\t;,]/u.test(line)) {
    return line.split(/[|\t;,]/u).map((part) => part.trim());
  }

  // Also accept a compact form such as "Kirill Qwertyawa 3 <@123456789012345678>".
  const match = line.match(/^(.+)\s+([1-6])(?:\s+(.+))?$/u);
  return match ? [match[1].trim(), match[2], (match[3] ?? "").trim()] : null;
}

export function parseAdminRosterText(text: string) {
  const entries: AdminRosterEntry[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();

  for (const [index, sourceLine] of text.replace(/^\uFEFF/u, "").split(/\r?\n/u).entries()) {
    const line = sourceLine.trim();
    if (!line || line.startsWith("#")) continue;

    const fields = splitRosterLine(line);
    const lineNumber = index + 1;
    if (!fields || fields.length < 2 || fields.length > 3) {
      errors.push(`Строка ${lineNumber}: укажите «ник | уровень | Discord ID/тег».`);
      continue;
    }

    const username = boundedText(fields[0], 64);
    const level = Number(fields[1]);
    const discordTag = boundedText(fields[2] ?? "", 64, { required: false });
    if (!username) {
      errors.push(`Строка ${lineNumber}: ник должен содержать от 1 до 64 символов.`);
      continue;
    }
    if (!Number.isInteger(level) || level < 1 || level > 6) {
      errors.push(`Строка ${lineNumber}: уровень должен быть числом от 1 до 6.`);
      continue;
    }
    if (discordTag === null) {
      errors.push(`Строка ${lineNumber}: Discord-тег не должен превышать 64 символа.`);
      continue;
    }

    const key = username.toLocaleLowerCase();
    if (seen.has(key)) {
      errors.push(`Строка ${lineNumber}: ник «${username}» повторяется в списке.`);
      continue;
    }
    seen.add(key);
    entries.push({ username, level, discordTag: discordTag || null });
  }

  if (entries.length === 0 && errors.length === 0 && text.trim()) {
    errors.push("Вставьте хотя бы одного администратора.");
  }

  return { entries, errors };
}

export function validateAdminRosterImport(value: unknown): { value: AdminRosterEntry[] } | { error: string } {
  if (!Array.isArray(value) || value.length === 0) {
    return { error: "Передайте непустой список администраторов" };
  }
  if (value.length > MAX_ADMIN_ROSTER_ENTRIES) {
    return { error: `За один раз можно обработать не более ${MAX_ADMIN_ROSTER_ENTRIES} администраторов` };
  }

  const rows: AdminRosterEntry[] = [];
  const seen = new Set<string>();
  for (const [index, item] of value.entries()) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      return { error: `Некорректная запись администратора №${index + 1}` };
    }
    const record = item as Record<string, unknown>;
    const username = boundedText(record.username, 64);
    const level = record.level;
    const discordTag = boundedText(record.discordTag, 64, { required: false });

    if (!username) return { error: `Укажите ник администратора №${index + 1} длиной не более 64 символов` };
    if (typeof level !== "number" || !Number.isInteger(level) || level < 1 || level > 6) {
      return { error: `Уровень администратора №${index + 1} должен быть числом от 1 до 6` };
    }
    if (discordTag === null) return { error: `Discord-тег администратора №${index + 1} не должен превышать 64 символа` };

    const key = username.toLocaleLowerCase();
    if (seen.has(key)) return { error: `Ник «${username}» повторяется в списке` };
    seen.add(key);
    rows.push({ username, level, discordTag: discordTag || null });
  }

  return { value: rows };
}
