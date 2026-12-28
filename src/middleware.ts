import { NextResponse, NextRequest } from "next/server";
import { isReadOnlyMode } from "@/lib/runtime-mode";

export function middleware(req: NextRequest) {
  const token = req.cookies.get("auth_token")?.value;
  const { pathname } = req.nextUrl;
  const csvFixtureMode = process.env.NODE_ENV === "development" && Boolean(process.env.ADMINTRACK_CSV_FIXTURE_PATH);
  const isPublicStaticAsset =
    !pathname.startsWith("/api/") && /\.(?:avif|css|gif|ico|jpe?g|js|map|png|svg|webp|woff2?|ttf|otf)$/i.test(pathname);

  if (isPublicStaticAsset) return NextResponse.next();

  if (csvFixtureMode) {
    const fixtureReadPaths = new Set([
      "/api/auth/me",
      "/api/stats",
      "/api/admins",
      "/api/complaints",
      "/api/warnings",
      "/api/admin-warnings",
      "/api/salary",
      "/api/users",
      "/api/registrations",
    ]);

    if (pathname.startsWith("/api/")) {
      if (req.method === "GET" && fixtureReadPaths.has(pathname)) return NextResponse.next();
      if (pathname === "/api/auth/logout" && req.method === "POST") return NextResponse.next();
      return NextResponse.json({ error: "Режим CSV-просмотра доступен только для чтения" }, { status: 405 });
    }

    return NextResponse.next();
  }

  if (isReadOnlyMode() && pathname.startsWith("/api/")) {
    const isLoginOrLogout =
      req.method === "POST" && (pathname === "/api/auth/login" || pathname === "/api/auth/logout");
    if (req.method !== "GET" && !isLoginOrLogout) {
      return NextResponse.json({ error: "Режим просмотра доступен только для чтения" }, { status: 405 });
    }
  }

  // Публичные пути
  const publicPaths = ["/login", "/register", "/api/auth/login", "/api/auth/register"];

  if (publicPaths.some((p) => pathname.startsWith(p))) {
    if (token && (pathname === "/login" || pathname === "/register")) {
      return NextResponse.redirect(new URL("/", req.url));
    }
    return NextResponse.next();
  }

  // Защищённые пути
  if (!token) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next|favicon.ico).*)"],
};