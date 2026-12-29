import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getCsvFixture, isCsvFixtureMode } from "@/lib/csv-fixture";
import { isReadOnlyMode } from "@/lib/runtime-mode";

export async function GET() {
  try {
    if (isCsvFixtureMode()) {
      const fixture = await getCsvFixture();
      if (!fixture) return NextResponse.json({ error: "Снимок CSV недоступен" }, { status: 503 });
      const owner = fixture.users.find((user) => user.role === "owner") ?? fixture.users[0];
      return NextResponse.json({
        user: { id: owner?.id ?? 0, username: owner?.username ?? "CSV preview", role: "owner" },
        previewMode: true,
        readOnlyMode: true,
      }, { headers: { "Cache-Control": "no-store" } });
    }

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Необходима активная учётная запись" }, { status: 401 });

    return NextResponse.json({
      user: { id: user.id, username: user.username, role: user.role },
      readOnlyMode: isReadOnlyMode(),
      previewMode: false,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Не удалось проверить сессию. Проверьте локальную базу и настройки." }, { status: 503 });
  }
}
