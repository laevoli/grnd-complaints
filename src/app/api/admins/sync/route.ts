import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { admins } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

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

    const username = match[1].trim();
    const level = Number(match[2]);
    const normalizedName = username.toLowerCase();
    if (!username || username.length > 100 || !Number.isSafeInteger(level) || level < 1 || seenNames.has(normalizedName)) {
      invalidLines.push(index + 1);
      return;
    }

    seenNames.add(normalizedName);
    entries.push({ username, level });
  });

  return { entries, invalidLines };
}

export async function POST(req: NextRequest) {
  const currentUser = await getCurrentUser();
  if (!currentUser || !currentUser.isActive) {
    return NextResponse.json({ error: "Необходима активная учётная запись" }, { status: 401 });
  }
  if (currentUser.role !== "owner") {
    return NextResponse.json({ error: "Синхронизировать состав может только владелец" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ожидается JSON-запрос" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Неверный формат запроса" }, { status: 400 });
  }

  const payload = body as { text?: unknown; mode?: unknown };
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
      error: `Проверьте строки ${invalidLines.join(", ")}: укажите никнейм и положительный уровень через пробел или символ |. База не изменена.`,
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
      const existing = await tx.select().from(admins);
      const existingByName = new Map(existing.map((admin) => [admin.username, admin]));
      const incomingNames = new Set(entries.map((entry) => entry.username));
      const added: string[] = [];
      const updated: string[] = [];
      const removed: string[] = [];

      if (mode === "replace") {
        for (const admin of existing) {
          if (!incomingNames.has(admin.username)) {
            await tx.delete(admins).where(eq(admins.id, admin.id));
            removed.push(admin.username);
          }
        }
      }

      for (const entry of entries) {
        const previous = existingByName.get(entry.username);
        if (previous) {
          if (previous.level !== entry.level) {
            await tx.update(admins).set({ level: entry.level }).where(eq(admins.id, previous.id));
            updated.push(`${entry.username} (${previous.level} → ${entry.level})`);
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
  } catch (error) {
    console.error("Admin roster sync failed:", error);
    return NextResponse.json({ error: "Не удалось синхронизировать состав. Проверьте журнал сервера." }, { status: 500 });
  }
}
