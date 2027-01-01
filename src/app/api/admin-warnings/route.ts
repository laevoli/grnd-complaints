import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { admins, warnings } from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { getCsvFixture } from "@/lib/csv-fixture";
import { OPERATOR_ROLES, requireRoles, requireUser } from "@/lib/api-auth";
import { boundedText, parsePositiveInteger, readJsonObject } from "@/lib/http-security";

export async function GET() {
  try {
    const fixture = await getCsvFixture();
    if (fixture) return NextResponse.json(fixture.warnings_admin, { headers: { "Cache-Control": "no-store" } });

    const auth = await requireUser();
    if (!auth.ok) return auth.response;

    const result = await db
      .select()
      .from(warnings)
      .where(eq(warnings.type, "admin"))
      .orderBy(desc(warnings.createdAt));
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Не удалось загрузить предупреждения администраторов" }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRoles(OPERATOR_ROLES);
  if (!auth.ok) return auth.response;

  const parsed = await readJsonObject(req, 16 * 1024);
  if (!parsed.ok) return parsed.response;
  const playerName = boundedText(parsed.value.playerName, 100);
  const reason = boundedText(parsed.value.reason, 2_000, { allowNewlines: true });
  const complaintNumber = boundedText(parsed.value.complaintNumber, 64, { required: false });
  if (!playerName || !reason || complaintNumber === null) {
    return NextResponse.json({ error: "Укажите корректное имя, причину и номер жалобы до 64 символов" }, { status: 400 });
  }

  try {
    const [targetAdmin] = await db
      .select({ username: admins.username })
      .from(admins)
      .where(eq(admins.username, playerName))
      .limit(1);
    if (!targetAdmin) {
      return NextResponse.json({ error: "Выберите администратора из актуального списка" }, { status: 400 });
    }

    const [inserted] = await db
      .insert(warnings)
      .values({ type: "admin", playerName, reason, complaintNumber: complaintNumber || null, issuedBy: auth.user.username })
      .returning();
    return NextResponse.json(inserted, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Не удалось сохранить предупреждение администратора" }, { status: 503 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireRoles(OPERATOR_ROLES);
  if (!auth.ok) return auth.response;

  const id = parsePositiveInteger(new URL(req.url).searchParams.get("id"));
  if (id === null) return NextResponse.json({ error: "Некорректный id предупреждения" }, { status: 400 });

  try {
    const [deleted] = await db.delete(warnings)
      .where(and(eq(warnings.id, id), eq(warnings.type, "admin")))
      .returning({ id: warnings.id });
    if (!deleted) return NextResponse.json({ error: "Предупреждение не найдено" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Не удалось удалить предупреждение администратора" }, { status: 503 });
  }
}
