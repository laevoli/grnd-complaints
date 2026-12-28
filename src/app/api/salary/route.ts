import { NextResponse } from "next/server";
import { db } from "@/db";
import { complaints, bonuses } from "@/db/schema";
import { eq, and, gte, lte, sql } from "drizzle-orm";
import { getCsvFixture } from "@/lib/csv-fixture";

function getWeekRange(dateStr?: string) {
  const now = dateStr ? new Date(dateStr) : new Date();
  const day = now.getDay();
  const diff = day === 0 ? 6 : day - 1;
  const monday = new Date(now);
  monday.setDate(now.getDate() - diff);
  monday.setHours(0, 0, 0, 0);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);
  return { monday, sunday, weekKey: monday.toISOString().split("T")[0] };
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const weekParam = searchParams.get("week") || undefined;
    const { monday, sunday, weekKey } = getWeekRange(weekParam);
    const fixture = await getCsvFixture();
    if (fixture) {
      const counts = new Map<string, number>();
      for (const item of fixture.complaints) {
        const closedAt = new Date(item.closedAt);
        if (closedAt >= monday && closedAt <= sunday) {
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
        bonusDataAvailable: false,
      });
    }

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

    const RATE = 5;

    const complaintCounts = new Map(weekComplaints.map((item) => [item.admin, Number(item.count)]));
    const adminNames = new Set([
      ...weekComplaints.map((item) => item.admin),
      ...weekBonuses.map((bonus) => bonus.adminName),
    ]);
    const salaryData = [...adminNames].map((admin) => {
      const adminBonuses = weekBonuses.filter((bonus) => bonus.adminName === admin);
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
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}