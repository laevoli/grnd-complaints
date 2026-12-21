import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getCsvFixture, isCsvFixtureMode } from "@/lib/csv-fixture";

export async function GET() {
  if (isCsvFixtureMode()) {
    const fixture = await getCsvFixture();
    const owner = fixture?.users.find((user) => user.role === "owner") ?? fixture?.users[0];
    return NextResponse.json({
      user: { id: owner?.id ?? 0, username: owner?.username ?? "CSV preview", role: "owner" },
      previewMode: true,
    });
  }

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ user: null }, { status: 401 });
  return NextResponse.json({
    user: { id: user.id, username: user.username, role: user.role },
  });
}