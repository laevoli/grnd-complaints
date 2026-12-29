import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { admins } from "@/db/schema";
import { eq } from "drizzle-orm";
import { OPERATOR_ROLES, requireRoles } from "@/lib/api-auth";
import { parsePositiveInteger, readJsonObject } from "@/lib/http-security";
import { parseAdminFields } from "@/lib/admin-validation";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRoles(OPERATOR_ROLES);
  if (!auth.ok) return auth.response;

  const { id: rawId } = await params;
  const id = parsePositiveInteger(rawId);
  if (id === null) return NextResponse.json({ error: "Некорректный id администратора" }, { status: 400 });

  const parsed = await readJsonObject(req, 16 * 1024);
  if (!parsed.ok) return parsed.response;
  const fields = parseAdminFields(parsed.value);
  if ("error" in fields) return NextResponse.json({ error: fields.error }, { status: 400 });

  try {
    const [updated] = await db.update(admins)
      .set(fields.value)
      .where(eq(admins.id, id))
      .returning();
    if (!updated) return NextResponse.json({ error: "Администратор не найден" }, { status: 404 });
    return NextResponse.json(updated);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return NextResponse.json({ error: "Администратор с таким никнеймом уже существует" }, { status: 409 });
    }
    return NextResponse.json({ error: "Не удалось обновить администратора" }, { status: 503 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRoles(OPERATOR_ROLES);
  if (!auth.ok) return auth.response;

  const { id: rawId } = await params;
  const id = parsePositiveInteger(rawId);
  if (id === null) return NextResponse.json({ error: "Некорректный id администратора" }, { status: 400 });

  try {
    const [deleted] = await db.delete(admins).where(eq(admins.id, id)).returning({ id: admins.id });
    if (!deleted) return NextResponse.json({ error: "Администратор не найден" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Не удалось удалить администратора" }, { status: 503 });
  }
}
