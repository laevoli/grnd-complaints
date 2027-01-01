import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { pendingRegistrations, users } from "@/db/schema";
import { getCsvFixture, isCsvFixtureMode } from "@/lib/csv-fixture";
import { OWNER_ROLES, requireRoles } from "@/lib/api-auth";
import { parsePositiveInteger, readJsonObject } from "@/lib/http-security";

export async function GET() {
  try {
    if (isCsvFixtureMode()) {
      const fixture = await getCsvFixture();
      return NextResponse.json({ error: fixture ? "Снимок CSV не содержит заявок на регистрацию" : "Снимок CSV недоступен" }, { status: 503 });
    }

    const auth = await requireRoles(OWNER_ROLES);
    if (!auth.ok) return auth.response;

    // Never return password hashes from the registration queue.
    const pending = await db
      .select({
        id: pendingRegistrations.id,
        username: pendingRegistrations.username,
        requestedRole: pendingRegistrations.requestedRole,
        status: pendingRegistrations.status,
        createdAt: pendingRegistrations.createdAt,
      })
      .from(pendingRegistrations)
      .where(eq(pendingRegistrations.status, "pending"))
      .orderBy(pendingRegistrations.createdAt);

    return NextResponse.json(pending, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Не удалось загрузить заявки" }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const auth = await requireRoles(OWNER_ROLES);
  if (!auth.ok) return auth.response;

  const parsed = await readJsonObject(req, 4 * 1024);
  if (!parsed.ok) return parsed.response;
  const id = parsePositiveInteger(parsed.value.id);
  const action = parsed.value.action;
  if (id === null || (action !== "approve" && action !== "reject")) {
    return NextResponse.json({ error: "Некорректные данные заявки" }, { status: 400 });
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [registration] = await tx
        .select()
        .from(pendingRegistrations)
        .where(eq(pendingRegistrations.id, id))
        .for("update")
        .limit(1);

      if (!registration) return "not-found" as const;
      if (registration.status !== "pending") return "already-reviewed" as const;

      if (action === "approve") {
        await tx.execute(sql`select pg_advisory_xact_lock(170112, hashtext(${registration.username}))`);
        const [existingUser] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.username, registration.username))
          .limit(1);
        if (existingUser) return "username-exists" as const;

        // The owner cannot be granted through public registration, even for legacy requests.
        const approvedRole = registration.requestedRole === "admin" ? "admin" : "viewer";
        await tx.insert(users).values({
          username: registration.username,
          password: registration.password,
          role: approvedRole,
          createdBy: auth.user.username,
        });
        await tx.update(pendingRegistrations)
          .set({ status: "approved", reviewedBy: auth.user.username, reviewedAt: new Date() })
          .where(eq(pendingRegistrations.id, id));
        return "approved" as const;
      }

      await tx.update(pendingRegistrations)
        .set({ status: "rejected", reviewedBy: auth.user.username, reviewedAt: new Date() })
        .where(and(eq(pendingRegistrations.id, id), eq(pendingRegistrations.status, "pending")));
      return "rejected" as const;
    });

    if (result === "not-found") return NextResponse.json({ error: "Заявка не найдена" }, { status: 404 });
    if (result === "already-reviewed") return NextResponse.json({ error: "Эта заявка уже обработана" }, { status: 409 });
    if (result === "username-exists") return NextResponse.json({ error: "Логин уже занят. Отклоните заявку или удалите конфликтующую учётную запись." }, { status: 409 });
    return NextResponse.json({ success: true, message: result === "approved" ? "Пользователь создан" : "Заявка отклонена" });
  } catch {
    return NextResponse.json({ error: "Не удалось обработать заявку" }, { status: 503 });
  }
}
