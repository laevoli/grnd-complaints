import { NextResponse } from "next/server";
import { db } from "@/db";
import { admins, complaints, bonuses } from "@/db/schema";
import { eq, and, asc, gte, inArray, lte, sql } from "drizzle-orm";
import { getCsvFixture } from "@/lib/csv-fixture";
import { OPERATOR_ROLES, requireRoles } from "@/lib/api-auth";
import { parseIsoDate } from "@/lib/http-security";
import { isCompensatedAdminLevel } from "@/lib/admin-level-rules";
import { findFirstNormCompletion } from "@/lib/weekly-norm";

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getWeekRange(dateStr?: string) {
  const now = dateStr ? new Date(`${dateStr}T12:00:00`) : new Date();
  const day = now.getDay();
  const diff = day === 0 ? 6 : day - 1;
  const monday = new Date(now);
  monday.setDate(now.getDate() - diff);
  monday.setHours(0, 0, 0, 0);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);
  return { monday, sunday, weekKey: localDateKey(monday) };
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const weekParam = searchParams.get("week") || undefined;
    if (weekParam && !parseIsoDate(weekParam)) {
      return NextResponse.json({ error: "Неделя должна быть датой в формате ГГГГ-ММ-ДД" }, { status: 400 });
    }
    const { monday, sunday, weekKey } = getWeekRange(weekParam);
    const reportEnd = new Date(Math.min(sunday.getTime(), Date.now()));
    const fixture = await getCsvFixture();
    if (fixture) {
      const firstNormCompletion = findFirstNormCompletion(fixture.admins, fixture.complaints, monday, reportEnd);
      const compensatedAdmins = new Set(
        fixture.admins
          .filter((admin) => isCompensatedAdminLevel(admin.level))
          .map((admin) => admin.username),
      );
      const counts = new Map<string, number>();
      const allCounts = new Map<string, number>();
      for (const item of fixture.complaints) {
        const closedAt = new Date(item.closedAt);
        if (closedAt < monday || closedAt > sunday) continue;
        allCounts.set(item.processedBy, (allCounts.get(item.processedBy) ?? 0) + 1);
        if (compensatedAdmins.has(item.processedBy)) {
          counts.set(item.processedBy, (counts.get(item.processedBy) ?? 0) + 1);
        }
      }
      const data = [...counts.entries()]
        .map(([admin, complaintCount]) => ({
          admin,
          complaints: complaintCount,
          base: complaintCount * 5,
          bonuses: [] as { id: number; type: string; amount: number }[],
          bonusTotal: 0,
          total: complaintCount * 5,
        }))
        .sort((a, b) => b.complaints - a.complaints);
      return NextResponse.json({
        weekKey,
        monday: monday.toISOString(),
        sunday: sunday.toISOString(),
        data,
        weeklyCounts: [...allCounts.entries()].map(([admin, complaintCount]) => ({ admin, complaints: complaintCount })),
        firstNormCompletion,
        bonusDataAvailable: false,
      });
    }

    const auth = await requireRoles(OPERATOR_ROLES);
    if (!auth.ok) return auth.response;

    // Жалобы за неделю, сгруппированные по админу
    const weekComplaints = await db
      .select({
        admin: complaints.processedBy,
        count: sql<number>`count(*)::int`,
      })
      .from(complaints)
      .where(
        and(
          gte(complaints.closedAt, monday),
          lte(complaints.closedAt, sunday)
        )
      )
      .groupBy(complaints.processedBy);

    // Бонусы за эту неделю
    const weekBonuses = await db
      .select()
      .from(bonuses)
      .where(eq(bonuses.weekStart, weekKey));

    const adminLevels = await db.select({ username: admins.username, level: admins.level }).from(admins);
    const compensatedAdminNames = new Set(
      adminLevels
        .filter((admin) => isCompensatedAdminLevel(admin.level))
        .map((admin) => admin.username),
    );
    const normComplaints = compensatedAdminNames.size === 0
      ? []
      : await db
        .select({ id: complaints.id, processedBy: complaints.processedBy, closedAt: complaints.closedAt })
        .from(complaints)
        .where(and(
          gte(complaints.closedAt, monday),
          lte(complaints.closedAt, reportEnd),
          inArray(complaints.processedBy, [...compensatedAdminNames]),
        ))
        .orderBy(asc(complaints.closedAt), asc(complaints.id));
    const firstNormCompletion = findFirstNormCompletion(adminLevels, normComplaints, monday, reportEnd);
    const payableComplaints = weekComplaints.filter((item) => compensatedAdminNames.has(item.admin));
    const payableBonuses = weekBonuses.filter((bonus) => compensatedAdminNames.has(bonus.adminName));

    const RATE = 5;

    const complaintCounts = new Map(payableComplaints.map((item) => [item.admin, Number(item.count)]));
    const adminNames = new Set([
      ...payableComplaints.map((item) => item.admin),
      ...payableBonuses.map((bonus) => bonus.adminName),
    ]);
    const salaryData = [...adminNames].map((admin) => {
      const adminBonuses = payableBonuses.filter((bonus) => bonus.adminName === admin);
      const bonusTotal = adminBonuses.reduce((sum, bonus) => sum + bonus.amount, 0);
      const complaintCount = complaintCounts.get(admin) ?? 0;
      const base = complaintCount * RATE;

      return {
        admin,
        complaints: complaintCount,
        base,
        bonuses: adminBonuses.map((bonus) => ({
          id: bonus.id,
          type: bonus.type,
          amount: bonus.amount,
        })),
        bonusTotal,
        total: base + bonusTotal,
      };
    });

    // Сначала показываем лидеров по жалобам, затем получателей бонусов без жалоб.
    salaryData.sort((a, b) => b.complaints - a.complaints || b.total - a.total);

    return NextResponse.json({
      weekKey,
      monday: monday.toISOString(),
      sunday: sunday.toISOString(),
      data: salaryData,
      weeklyCounts: weekComplaints.map((row) => ({ admin: row.admin, complaints: Number(row.count) })),
      firstNormCompletion,
    });
  } catch {
    return NextResponse.json({ error: "Не удалось загрузить расчёт выплат" }, { status: 500 });
  }
}