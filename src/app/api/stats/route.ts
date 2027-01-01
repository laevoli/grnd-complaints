import { NextResponse } from "next/server";
import { db } from "@/db";
import { complaints, admins } from "@/db/schema";
import { and, asc, count, gte, inArray, lte } from "drizzle-orm";
import { startOfDay, startOfWeek, startOfMonth } from "date-fns";
import { getCsvFixture } from "@/lib/csv-fixture";
import { isCompensatedAdminLevel } from "@/lib/admin-level-rules";
import { findFirstNormCompletion } from "@/lib/weekly-norm";
import { requireUser } from "@/lib/api-auth";

export async function GET() {
  try {
    const now = new Date();
    const dayStart = startOfDay(now);
    const weekStart = startOfWeek(now, { weekStartsOn: 1 });
    const monthStart = startOfMonth(now);

    const fixture = await getCsvFixture();
    if (fixture) {
      return NextResponse.json({
        ...fixture.stats,
        firstNormCompletion: findFirstNormCompletion(fixture.admins, fixture.complaints, weekStart, now),
      });
    }

    const auth = await requireUser();
    if (!auth.ok) return auth.response;

    const allAdmins = await db.select().from(admins).orderBy(admins.level, admins.username);
    const quotaAdminNames = allAdmins
      .filter((admin) => isCompensatedAdminLevel(admin.level))
      .map((admin) => admin.username);
    const normComplaintRows = quotaAdminNames.length === 0
      ? []
      : await db
        .select({ id: complaints.id, processedBy: complaints.processedBy, closedAt: complaints.closedAt })
        .from(complaints)
        .where(and(
          gte(complaints.closedAt, weekStart),
          lte(complaints.closedAt, now),
          inArray(complaints.processedBy, quotaAdminNames),
        ))
        .orderBy(asc(complaints.closedAt), asc(complaints.id));
    const firstNormCompletion = findFirstNormCompletion(allAdmins, normComplaintRows, weekStart, now);

    // Total per admin
    const totalStats = await db
      .select({
        processedBy: complaints.processedBy,
        count: count(),
      })
      .from(complaints)
      .groupBy(complaints.processedBy);

    // Day per admin
    const dayStats = await db
      .select({
        processedBy: complaints.processedBy,
        count: count(),
      })
      .from(complaints)
      .where(gte(complaints.closedAt, dayStart))
      .groupBy(complaints.processedBy);

    // Week per admin
    const weekStats = await db
      .select({
        processedBy: complaints.processedBy,
        count: count(),
      })
      .from(complaints)
      .where(gte(complaints.closedAt, weekStart))
      .groupBy(complaints.processedBy);

    // Month per admin
    const monthStats = await db
      .select({
        processedBy: complaints.processedBy,
        count: count(),
      })
      .from(complaints)
      .where(gte(complaints.closedAt, monthStart))
      .groupBy(complaints.processedBy);

    const toMap = (arr: { processedBy: string; count: number }[]) => {
      const m: Record<string, number> = {};
      for (const row of arr) m[row.processedBy] = Number(row.count);
      return m;
    };

    const totalMap = toMap(totalStats);
    const dayMap = toMap(dayStats);
    const weekMap = toMap(weekStats);
    const monthMap = toMap(monthStats);

    const result = allAdmins.map((admin) => ({
      ...admin,
      stats: {
        total: totalMap[admin.username] ?? 0,
        day: dayMap[admin.username] ?? 0,
        week: weekMap[admin.username] ?? 0,
        month: monthMap[admin.username] ?? 0,
      },
    }));

    // Keep complaints from historical handlers visible even when they are no longer in the admins table.
    const knownAdmins = new Set(allAdmins.map((admin) => admin.username));
    const unassignedHandlers = totalStats
      .filter((row) => !knownAdmins.has(row.processedBy))
      .map((row) => ({
        username: row.processedBy,
        stats: {
          total: Number(row.count),
          day: dayMap[row.processedBy] ?? 0,
          week: weekMap[row.processedBy] ?? 0,
          month: monthMap[row.processedBy] ?? 0,
        },
      }))
      .sort((a, b) => b.stats.total - a.stats.total);

    const unassigned = {
      total: unassignedHandlers.reduce((sum, handler) => sum + handler.stats.total, 0),
      day: unassignedHandlers.reduce((sum, handler) => sum + handler.stats.day, 0),
      week: unassignedHandlers.reduce((sum, handler) => sum + handler.stats.week, 0),
      month: unassignedHandlers.reduce((sum, handler) => sum + handler.stats.month, 0),
      handlers: unassignedHandlers,
    };

    // Sort current admins by complaints desc, then level desc.
    result.sort((a, b) => {
      if (b.stats.total !== a.stats.total) return b.stats.total - a.stats.total;
      return b.level - a.level;
    });

    return NextResponse.json({ admins: result, unassigned, firstNormCompletion });
  } catch {
    return NextResponse.json({ error: "Не удалось загрузить статистику" }, { status: 500 });
  }
}
