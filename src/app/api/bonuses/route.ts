import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { admins, bonuses } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { OWNER_ROLES, requireRoles } from "@/lib/api-auth";
import { isCompensatedAdminLevel } from "@/lib/admin-level-rules";
import { boundedText, parseIsoDate, parsePositiveInteger, readJsonObject } from "@/lib/http-security";

const BONUS_TYPES = ["norm_first", "most_active"] as const;

function isMonday(dateKey: string) {
  const timestamp = Date.parse(`${dateKey}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).getUTCDay() === 1;
}

export async function POST(req: NextRequest) {
  const auth = await requireRoles(OWNER_ROLES);
  if (!auth.ok) return auth.response;

  const parsed = await readJsonObject(req, 8 * 1024);
  if (!parsed.ok) return parsed.response;
  const adminName = boundedText(parsed.value.adminName, 100);
  const type = parsed.value.type;
  const weekStart = parseIsoDate(parsed.value.weekStart);
  if (!adminName || typeof type !== "string" || !BONUS_TYPES.includes(type as (typeof BONUS_TYPES)[number]) || !weekStart || !isMonday(weekStart)) {
    return NextResponse.json({ error: "Укажите администратора, тип бонуса и понедельник в формате ГГГГ-ММ-ДД" }, { status: 400 });
  }

  try {
    const [targetAdmin] = await db
      .select({ level: admins.level })
      .from(admins)
      .where(eq(admins.username, adminName))
      .limit(1);
    if (!targetAdmin || !isCompensatedAdminLevel(targetAdmin.level)) {
      return NextResponse.json({ error: "Бонус можно назначить только администратору 3-го или 4-го уровня" }, { status: 400 });
    }

    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(170115, hashtext(${`${weekStart}:${type}`}))`);
      await tx.delete(bonuses).where(and(eq(bonuses.type, type), eq(bonuses.weekStart, weekStart)));
      await tx.insert(bonuses).values({
        adminName,
        type,
        amount: type === "norm_first" ? 100 : 150,
        weekStart,
        awardedBy: auth.user.username,
      });
    });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Не удалось сохранить бонус" }, { status: 503 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireRoles(OWNER_ROLES);
  if (!auth.ok) return auth.response;

  const parsed = await readJsonObject(req, 4 * 1024);
  if (!parsed.ok) return parsed.response;
  const id = parsePositiveInteger(parsed.value.id);
  if (id === null) return NextResponse.json({ error: "Некорректный id бонуса" }, { status: 400 });

  try {
    const [deleted] = await db.delete(bonuses).where(eq(bonuses.id, id)).returning({ id: bonuses.id });
    if (!deleted) return NextResponse.json({ error: "Бонус не найден" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Не удалось удалить бонус" }, { status: 503 });
  }
}
