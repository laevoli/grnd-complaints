import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { admins } from "@/db/schema";
import { OWNER_ROLES, requireRoles } from "@/lib/api-auth";
import { readJsonObject } from "@/lib/http-security";

type SyncMode = "merge" | "replace";
type SyncEntry = { username: string; level: number };

const MAX_INPUT_LENGTH = 100_000;
const MAX_ADMIN_COUNT = 1_000;

function parseList(input: string) {
  const entries: SyncEntry[] = [];
  const invalidLines: number[] = [];
  const seenNames = new Set<string>();

  input.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) return;

    const match = line.match(/^(.+?)(?:\s*\|\s*|\s+)(\d+)\s*$/);
    if (!match) {
      invalidLines.push(index + 1);
      return;
    }

    const username = match[1].trim().normalize("NFC");
    const level = Number(match[2]);
    const normalizedName = username.normalize("NFKC").toLocaleLowerCase("en-US");
    if (
      !username
      || username.length > 64
      || /[\u0000-\u001f\u007f]/u.test(username)
      || !Number.isSafeInteger(level)
      || level < 1
      || level > 6
      || seenNames.has(normalizedName)
    ) {
      invalidLines.push(index + 1);
      return;
    }

    seenNames.add(normalizedName);
    entries.push({ username, level });
  });

  return { entries, invalidLines };
}

export async function POST(req: Request) {
  const auth = await requireRoles(OWNER_ROLES);
  if (!auth.ok) return auth.response;

  const parsedBody = await readJsonObject(req, 400 * 1024);
  if (!parsedBody.ok) return parsedBody.response;
  const payload = parsedBody.value;
  if (typeof payload.text !== "string" || !payload.text.trim()) {
    return NextResponse.json({ error: "Вставьте список администраторов" }, { status: 400 });
  }
  if (payload.text.length > MAX_INPUT_LENGTH) {
    return NextResponse.json({ error: "Список слишком большой" }, { status: 413 });
  }

  const mode = payload.mode ?? "merge";
  if (mode !== "merge" && mode !== "replace") {
    return NextResponse.json({ error: "Неизвестный режим синхронизации" }, { status: 400 });
  }

  const { entries, invalidLines } = parseList(payload.text);
  if (invalidLines.length > 0) {
    return NextResponse.json({
      error: `Проверьте строки ${invalidLines.slice(0, 100).join(", ")}${invalidLines.length > 100 ? " и другие" : ""}: укажите никнейм и уровень от 1 до 6. База не изменена.`,
      invalidLines,
    }, { status: 400 });
  }
  if (entries.length === 0) {
    return NextResponse.json({ error: "Не найдено строк для синхронизации" }, { status: 400 });
  }
  if (entries.length > MAX_ADMIN_COUNT) {
    return NextResponse.json({ error: `За один раз можно обработать не более ${MAX_ADMIN_COUNT} администраторов` }, { status: 400 });
  }

  try {
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(170113, 0)`);
      const existing = await tx.select().from(admins);
      const existingByName = new Map(existing.map((admin) => [admin.username.normalize("NFKC").toLocaleLowerCase("en-US"), admin]));
      const incomingNames = new Set(entries.map((entry) => entry.username.normalize("NFKC").toLocaleLowerCase("en-US")));
      const added: string[] = [];
      const updated: string[] = [];
      const removed: string[] = [];

      if (mode === "replace") {
        for (const admin of existing) {
          if (!incomingNames.has(admin.username.normalize("NFKC").toLocaleLowerCase("en-US"))) {
            await tx.delete(admins).where(eq(admins.id, admin.id));
            removed.push(admin.username);
          }
        }
      }

      for (const entry of entries) {
        const previous = existingByName.get(entry.username.normalize("NFKC").toLocaleLowerCase("en-US"));
        if (previous) {
          if (previous.level !== entry.level) {
            await tx.update(admins).set({ level: entry.level }).where(eq(admins.id, previous.id));
            updated.push(`${previous.username} (${previous.level} → ${entry.level})`);
          }
        } else {
          await tx.insert(admins).values({
            username: entry.username,
            level: entry.level,
            onVacation: false,
            instructionPassed: false,
          });
          added.push(entry.username);
        }
      }

      return { parsed: entries.length, added, updated, removed };
    });

    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "Не удалось синхронизировать состав. База данных не подтверждает результат." }, { status: 503 });
  }
}
