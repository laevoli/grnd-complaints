import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { hashPassword } from "@/lib/auth";
import { getCsvFixture } from "@/lib/csv-fixture";
import { OWNER_ROLES, requireRoles } from "@/lib/api-auth";
import { boundedText, parsePositiveInteger, readJsonObject } from "@/lib/http-security";
import { isPasswordValid, passwordError } from "@/lib/password-policy";

const ASSIGNABLE_ROLES = ["admin", "viewer"] as const;

export async function GET() {
  try {
    const fixture = await getCsvFixture();
    if (fixture) return NextResponse.json(fixture.users, { headers: { "Cache-Control": "no-store" } });

    const auth = await requireRoles(OWNER_ROLES);
    if (!auth.ok) return auth.response;

    const all = await db
      .select({
        id: users.id,
        username: users.username,
        role: users.role,
        isActive: users.isActive,
        createdBy: users.createdBy,
        lastLogin: users.lastLogin,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));
    return NextResponse.json(all, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Не удалось загрузить пользователей" }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRoles(OWNER_ROLES);
  if (!auth.ok) return auth.response;

  const parsed = await readJsonObject(req, 8 * 1024);
  if (!parsed.ok) return parsed.response;
  const username = boundedText(parsed.value.username, 64);
  const password = parsed.value.password;
  const role = parsed.value.role === undefined ? "admin" : parsed.value.role;

  if (!username || username.length < 3) {
    return NextResponse.json({ error: "Логин должен содержать от 3 до 64 символов" }, { status: 400 });
  }
  if (!isPasswordValid(password)) {
    return NextResponse.json({ error: passwordError(password) ?? "Некорректный пароль" }, { status: 400 });
  }
  if (typeof role !== "string" || !ASSIGNABLE_ROLES.includes(role as (typeof ASSIGNABLE_ROLES)[number])) {
    return NextResponse.json({ error: "Недопустимая роль пользователя" }, { status: 400 });
  }

  try {
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
    if (existing) return NextResponse.json({ error: "Пользователь уже существует" }, { status: 409 });

    const hash = await hashPassword(password);
    const [inserted] = await db.insert(users).values({
      username,
      password: hash,
      role,
      createdBy: auth.user.username,
    }).returning({ id: users.id, username: users.username, role: users.role });

    return NextResponse.json(inserted, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Не удалось создать пользователя" }, { status: 503 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRoles(OWNER_ROLES);
  if (!auth.ok) return auth.response;

  const parsed = await readJsonObject(req, 16 * 1024);
  if (!parsed.ok) return parsed.response;
  const body = parsed.value;
  const id = parsePositiveInteger(body.id);
  if (id === null) {
    return NextResponse.json({ error: "Некорректный id пользователя" }, { status: 400 });
  }

  try {
    const [target] = await db.select({ id: users.id, role: users.role }).from(users).where(eq(users.id, id)).limit(1);
    if (!target) return NextResponse.json({ error: "Пользователь не найден" }, { status: 404 });
    if (target.role === "owner") {
      return NextResponse.json({ error: "Учётную запись владельца нельзя менять этим способом" }, { status: 403 });
    }

    const updates: Partial<typeof users.$inferInsert> = {};
    if (body.role !== undefined) {
      if (typeof body.role !== "string" || !ASSIGNABLE_ROLES.includes(body.role as (typeof ASSIGNABLE_ROLES)[number])) {
        return NextResponse.json({ error: "Недопустимая роль пользователя" }, { status: 400 });
      }
      updates.role = body.role;
    }
    if (body.isActive !== undefined) {
      if (typeof body.isActive !== "boolean") {
        return NextResponse.json({ error: "Некорректное значение статуса" }, { status: 400 });
      }
      updates.isActive = body.isActive;
    }
    if (body.newPassword !== undefined) {
      if (!isPasswordValid(body.newPassword)) {
        return NextResponse.json({ error: passwordError(body.newPassword) ?? "Некорректный пароль" }, { status: 400 });
      }
      updates.password = await hashPassword(body.newPassword);
    }
    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "Нет изменений для сохранения" }, { status: 400 });
    }

    await db.update(users).set(updates).where(eq(users.id, id));
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Не удалось обновить пользователя" }, { status: 503 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireRoles(OWNER_ROLES);
  if (!auth.ok) return auth.response;

  const id = parsePositiveInteger(new URL(req.url).searchParams.get("id"));
  if (id === null) {
    return NextResponse.json({ error: "Некорректный id пользователя" }, { status: 400 });
  }
  if (id === auth.user.id) return NextResponse.json({ error: "Нельзя удалить себя" }, { status: 400 });

  try {
    const [target] = await db.select({ id: users.id, role: users.role }).from(users).where(eq(users.id, id)).limit(1);
    if (!target) return NextResponse.json({ error: "Пользователь не найден" }, { status: 404 });
    if (target.role === "owner") {
      return NextResponse.json({ error: "Учётную запись владельца нельзя удалить этим способом" }, { status: 403 });
    }

    await db.delete(users).where(eq(users.id, id));
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Не удалось удалить пользователя" }, { status: 503 });
  }
}
