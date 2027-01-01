import { NextResponse, NextRequest } from "next/server";
import { isReadOnlyMode } from "@/lib/runtime-mode";
import { verifySessionToken } from "@/lib/jwt-session";
import { shouldRedirectToHttps } from "@/lib/secure-transport";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function isSameOriginMutation(req: NextRequest) {
  if (!MUTATING_METHODS.has(req.method)) return true;

  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") return false;

  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).origin === req.nextUrl.origin;
  } catch {
    return false;
  }
}

export async function middleware(req: NextRequest) {
  if (shouldRedirectToHttps({
    production: process.env.NODE_ENV === "production",
    hostname: req.nextUrl.hostname,
    protocol: req.nextUrl.protocol,
    forwardedProto: req.headers.get("x-forwarded-proto"),
  })) {
    const httpsUrl = req.nextUrl.clone();
    httpsUrl.protocol = "https:";
    httpsUrl.port = "";
    return NextResponse.redirect(httpsUrl, 308);
  }

  const token = req.cookies.get("auth_token")?.value;
  const session = token ? await verifySessionToken(token) : null;
  const isAuthenticated = session !== null;
  const { pathname } = req.nextUrl;
  const csvFixtureMode = process.env.NODE_ENV === "development" && Boolean(process.env.ADMINTRACK_CSV_FIXTURE_PATH);
  const isPublicStaticAsset =
    !pathname.startsWith("/api/") && /\.(?:avif|css|gif|ico|jpe?g|js|map|png|svg|webp|woff2?|ttf|otf)$/i.test(pathname);

  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: "Запросы с другого сайта запрещены" }, { status: 403 });
  }
  if (isPublicStaticAsset) return NextResponse.next();

  if (csvFixtureMode) {
    if (pathname === "/login" || pathname === "/register") {
      return NextResponse.redirect(new URL("/", req.url));
    }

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

  const isLoginPage = pathname === "/login" || pathname === "/register";
  const isPublicAuthApi = pathname === "/api/auth/login" || pathname === "/api/auth/register";

  if (isPublicAuthApi) return NextResponse.next();
  // Do not redirect solely on the signed cookie: the account may have been disabled
  // or its role changed in the database while this token was still unexpired.
  if (isLoginPage) return NextResponse.next();

  if (!isAuthenticated) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Необходима активная учётная запись" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next|favicon.ico).*)"],
};
