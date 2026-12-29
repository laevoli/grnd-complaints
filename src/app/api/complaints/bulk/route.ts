import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { complaints } from "@/db/schema";
import { inArray, sql } from "drizzle-orm";
import { OPERATOR_ROLES, requireRoles } from "@/lib/api-auth";
import { boundedText, readJsonObject } from "@/lib/http-security";

const MAX_IMPORT_CHARS = 500_000;
const MAX_IMPORT_ITEMS = 1_000;
const BATCH_SIZE = 100;

function parseDate(value: string): Date {
  const match = value.trim().match(/^(\d{2})\.(\d{2})\.(\d{4}),?\s+(\d{2}):(\d{2}):(\d{2})$/);
  if (!match) throw new Error("Неверный формат даты. Ожидается: 08.11.2026, 22:07:51");

  const [, dayText, monthText, yearText, hourText, minuteText, secondText] = match;
  const day = Number(dayText);
  const month = Number(monthText);
  const year = Number(yearText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  if (year < 1970 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    throw new Error("Дата жалобы находится вне допустимого диапазона");
  }

  const date = new Date(year, month - 1, day, hour, minute, second, 0);
  if (
    date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
    || date.getHours() !== hour
    || date.getMinutes() !== minute
    || date.getSeconds() !== second
  ) {
    throw new Error("Такой календарной даты не существует");
  }
  return date;
}

function parseBulkForm(lines: string[]) {
  const [languageRaw, serverRaw, complaintNumberRaw, reportedByRaw, reportedAgainstRaw, processedByRaw, submittedAtRaw, closedAtRaw] = lines;
  const language = boundedText(languageRaw, 16);
  const server = boundedText(serverRaw, 32);
  const complaintNumber = boundedText(complaintNumberRaw, 64);
  const reportedBy = boundedText(reportedByRaw, 100);
  const reportedAgainst = boundedText(reportedAgainstRaw, 100);
  const processedBy = boundedText(processedByRaw, 100);
  if (!language || !server || !complaintNumber || !reportedBy || !reportedAgainst || !processedBy) {
    throw new Error("Проверьте язык, сервер, номер жалобы и никнеймы (не более 100 символов)");
  }

  const submittedAt = parseDate(submittedAtRaw);
  const closedAt = parseDate(closedAtRaw);
  if (closedAt < submittedAt) throw new Error("Время закрытия не может быть раньше времени подачи");

  return { language, server, complaintNumber, reportedBy, reportedAgainst, processedBy, submittedAt, closedAt };
}

export async function POST(req: NextRequest) {
  const auth = await requireRoles(OPERATOR_ROLES);
  if (!auth.ok) return auth.response;

  const parsedBody = await readJsonObject(req, 2 * 1024 * 1024);
  if (!parsedBody.ok) return parsedBody.response;
  const text = parsedBody.value.text;
  if (typeof text !== "string" || !text.trim()) {
    return NextResponse.json({ error: "Вставьте текст с данными жалоб" }, { status: 400 });
  }
  if (text.length > MAX_IMPORT_CHARS) {
    return NextResponse.json({ error: "Импорт слишком большой. Разделите его на несколько частей." }, { status: 413 });
  }

  const allLines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (allLines.length === 0) return NextResponse.json({ error: "Пустой текст" }, { status: 400 });
  if (allLines.length % 8 !== 0) {
    return NextResponse.json({
      error: `Количество непустых строк — ${allLines.length}. Каждая жалоба должна занимать ровно 8 строк.`,
    }, { status: 400 });
  }

  const totalComplaints = allLines.length / 8;
  if (totalComplaints > MAX_IMPORT_ITEMS) {
    return NextResponse.json({ error: `За один раз можно загрузить не более ${MAX_IMPORT_ITEMS} жалоб` }, { status: 413 });
  }

  const parsed: ReturnType<typeof parseBulkForm>[] = [];
  const errors: { block: number; error: string }[] = [];
  for (let index = 0; index < totalComplaints; index += 1) {
    try {
      parsed.push(parseBulkForm(allLines.slice(index * 8, index * 8 + 8)));
    } catch (error) {
      errors.push({ block: index + 1, error: error instanceof Error ? error.message : "Некорректная жалоба" });
    }
  }

  if (parsed.length === 0) {
    return NextResponse.json({ error: "Не найдено корректных жалоб", inserted: 0, skipped: 0, total: totalComplaints, errors }, { status: 400 });
  }

  try {
    const { inserted, skipped } = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(170114, 0)`);
      let insertedCount = 0;
      const seenNumbers = new Set<string>();
      let skippedCount = 0;

      for (let offset = 0; offset < parsed.length; offset += BATCH_SIZE) {
        const batch = parsed.slice(offset, offset + BATCH_SIZE);
        const numbers = [...new Set(batch.map((item) => item.complaintNumber))];
        const existingRows = await tx
          .select({ complaintNumber: complaints.complaintNumber })
          .from(complaints)
          .where(inArray(complaints.complaintNumber, numbers));
        const existingNumbers = new Set(existingRows.map((row) => row.complaintNumber));
        const fresh = batch.filter((item) => {
          if (existingNumbers.has(item.complaintNumber) || seenNumbers.has(item.complaintNumber)) {
            skippedCount += 1;
            return false;
          }
          seenNumbers.add(item.complaintNumber);
          return true;
        });
        if (fresh.length === 0) continue;

        const rows = await tx
          .insert(complaints)
          .values(fresh)
          .onConflictDoNothing({ target: complaints.complaintNumber })
          .returning({ id: complaints.id });
        skippedCount += fresh.length - rows.length;
        insertedCount += rows.length;
      }

      return { inserted: insertedCount, skipped: skippedCount };
    });

    return NextResponse.json({ total: totalComplaints, inserted, skipped, errors });
  } catch {
    return NextResponse.json({ error: "Импорт не выполнен. База данных не подтвердила запись." }, { status: 503 });
  }
}
