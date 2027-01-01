import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { complaints } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { getCsvFixture } from "@/lib/csv-fixture";
import { OPERATOR_ROLES, requireRoles, requireUser } from "@/lib/api-auth";
import { boundedText, parseDateTime, parsePositiveInteger, readJsonObject } from "@/lib/http-security";

function optionalText(value: unknown, fallback: string, maxLength: number) {
  if (value === undefined || value === null || value === "") return fallback;
  return boundedText(value, maxLength);
}

function isUniqueViolation(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export async function GET(req: NextRequest) {
  try {
    const adminUsername = boundedText(req.nextUrl.searchParams.get("admin"), 64, { required: false }) || "";
    const fixture = await getCsvFixture();
    if (fixture) {
      const filtered = adminUsername
        ? fixture.complaints.filter((item) => item.processedBy === adminUsername)
        : fixture.complaints;
      return NextResponse.json([...filtered].sort((a, b) => Date.parse(b.closedAt) - Date.parse(a.closedAt)), { headers: { "Cache-Control": "no-store" } });
    }

    const auth = await requireUser();
    if (!auth.ok) return auth.response;

    const all = adminUsername
      ? await db.select().from(complaints).where(eq(complaints.processedBy, adminUsername)).orderBy(desc(complaints.closedAt))
      : await db.select().from(complaints).orderBy(desc(complaints.closedAt));
    return NextResponse.json(all, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Не удалось загрузить жалобы" }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRoles(OPERATOR_ROLES);
  if (!auth.ok) return auth.response;

  const parsed = await readJsonObject(req, 16 * 1024);
  if (!parsed.ok) return parsed.response;
  const body = parsed.value;
  const language = optionalText(body.language, "ru", 16);
  const server = optionalText(body.server, "19", 32);
  const complaintNumber = boundedText(body.complaintNumber, 64);
  const reportedBy = boundedText(body.reportedBy, 100);
  const reportedAgainst = boundedText(body.reportedAgainst, 100);
  const processedBy = boundedText(body.processedBy, 100);
  const submittedAt = parseDateTime(body.submittedAt);
  const closedAt = parseDateTime(body.closedAt);

  if (!language || !server || !complaintNumber || !reportedBy || !reportedAgainst || !processedBy) {
    return NextResponse.json({ error: "Проверьте обязательные поля жалобы и их длину" }, { status: 400 });
  }
  if (!submittedAt || !closedAt) {
    return NextResponse.json({ error: "Проверьте дату подачи и дату закрытия жалобы" }, { status: 400 });
  }
  if (closedAt < submittedAt) {
    return NextResponse.json({ error: "Жалоба не может быть закрыта раньше времени подачи" }, { status: 400 });
  }

  try {
    const [inserted] = await db.insert(complaints).values({
      language,
      server,
      complaintNumber,
      reportedBy,
      reportedAgainst,
      processedBy,
      submittedAt,
      closedAt,
    }).returning();
    return NextResponse.json(inserted, { status: 201 });
  } catch (error) {
    if (isUniqueViolation(error)) return NextResponse.json({ error: "Жалоба с таким номером уже есть в базе" }, { status: 409 });
    return NextResponse.json({ error: "Не удалось сохранить жалобу" }, { status: 503 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireRoles(OPERATOR_ROLES);
  if (!auth.ok) return auth.response;

  const parsed = await readJsonObject(req, 4 * 1024);
  if (!parsed.ok) return parsed.response;
  const id = parsePositiveInteger(parsed.value.id);
  if (id === null) return NextResponse.json({ error: "Некорректный id жалобы" }, { status: 400 });

  try {
    const [deleted] = await db.delete(complaints).where(eq(complaints.id, id)).returning({ id: complaints.id });
    if (!deleted) return NextResponse.json({ error: "Жалоба не найдена" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Не удалось удалить жалобу" }, { status: 503 });
  }
}
