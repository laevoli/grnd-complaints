import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { admins } from "@/db/schema";
import { getCsvFixture } from "@/lib/csv-fixture";
import { OPERATOR_ROLES, requireRoles, requireUser } from "@/lib/api-auth";
import { readJsonObject } from "@/lib/http-security";
import { parseAdminFields } from "@/lib/admin-validation";

function isUniqueViolation(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export async function GET(req: NextRequest) {
  try {
    const orderCreated = req.nextUrl.searchParams.get("order") === "created";
    const fixture = await getCsvFixture();
    if (fixture) {
      const data = orderCreated ? [...fixture.admins].sort((a, b) => a.id - b.id) : fixture.admins;
      return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
    }

    const auth = await requireUser();
    if (!auth.ok) return auth.response;

    const query = db.select().from(admins);
    const all = orderCreated
      ? await query.orderBy(admins.id)
      : await query.orderBy(admins.level, admins.username);
    return NextResponse.json(all, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Не удалось загрузить список администраторов" }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRoles(OPERATOR_ROLES);
  if (!auth.ok) return auth.response;

  const parsed = await readJsonObject(req, 16 * 1024);
  if (!parsed.ok) return parsed.response;
  const fields = parseAdminFields(parsed.value);
  if ("error" in fields) return NextResponse.json({ error: fields.error }, { status: 400 });

  try {
    const [inserted] = await db.insert(admins).values(fields.value).returning();
    return NextResponse.json(inserted, { status: 201 });
  } catch (error) {
    if (isUniqueViolation(error)) return NextResponse.json({ error: "Администратор с таким никнеймом уже существует" }, { status: 409 });
    return NextResponse.json({ error: "Не удалось добавить администратора" }, { status: 503 });
  }
}
