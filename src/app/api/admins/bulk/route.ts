import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { admins } from "@/db/schema";
import { sql } from "drizzle-orm";
import { getCsvFixture } from "@/lib/csv-fixture";
import { OPERATOR_ROLES, requireRoles } from "@/lib/api-auth";
import { readJsonObject } from "@/lib/http-security";
import { validateAdminRosterImport } from "@/lib/admin-roster";

export async function POST(req: NextRequest) {
  const auth = await requireRoles(OPERATOR_ROLES);
  if (!auth.ok) return auth.response;

  try {
    if (await getCsvFixture()) {
      return NextResponse.json({ error: "Снимок CSV доступен только для чтения" }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "Не удалось проверить режим данных" }, { status: 503 });
  }

  const parsed = await readJsonObject(req, 64 * 1024);
  if (!parsed.ok) return parsed.response;
  const roster = validateAdminRosterImport(parsed.value.admins);
  if ("error" in roster) return NextResponse.json({ error: roster.error }, { status: 400 });

  try {
    const saved = await db
      .insert(admins)
      .values(roster.value)
      .onConflictDoUpdate({
        target: admins.username,
        set: {
          level: sql`excluded.level`,
          discordTag: sql`excluded.discord_tag`,
        },
      })
      .returning({ id: admins.id, username: admins.username, level: admins.level, discordTag: admins.discordTag });

    return NextResponse.json({ saved: saved.length, admins: saved });
  } catch {
    return NextResponse.json({ error: "Не удалось сохранить список администраторов" }, { status: 503 });
  }
}
