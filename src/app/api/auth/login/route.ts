import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { createToken, ensureOwner, getPasswordHashRounds, hashPassword, verifyPassword, BCRYPT_ROUNDS } from "@/lib/auth";
import { getJwtSecret, SESSION_TTL_SECONDS } from "@/lib/jwt-session";
import { isPasswordInputSafe } from "@/lib/password-policy";
import { boundedText, readJsonObject } from "@/lib/http-security";
import { clearRateLimit, clientIdentifier, consumeRateLimit } from "@/lib/rate-limit";
import { isReadOnlyMode } from "@/lib/runtime-mode";
import { logSecurityEvent } from "@/lib/security-events";

const DUMMY_PASSWORD_HASH = "$2b$12$rxIvGS1YM8CqH9lRS1.opeQ1mU7Fjrt5Xo0C/sBSZ3tq/DPmW5bKe";
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

function rateLimitResponse(req: Request, username: string) {
  const client = clientIdentifier(req.headers);
  const normalizedUsername = username.normalize("NFKC").toLocaleLowerCase("en-US");
  const checks = [
    consumeRateLimit(`login:ip:${client}`, 30, LOGIN_WINDOW_MS),
    consumeRateLimit(`login:account-ip:${normalizedUsername}:${client}`, 10, LOGIN_WINDOW_MS),
    consumeRateLimit(`login:account:${normalizedUsername}`, 40, LOGIN_WINDOW_MS),
  ];
  const blocked = checks.filter((check) => !check.allowed);
  if (blocked.length === 0) return null;
  const retryAfter = Math.max(...blocked.map((check) => check.retryAfterSeconds));
  logSecurityEvent("auth.login.rate_limited", { clientIp: client, retryAfterSeconds: retryAfter });
  return NextResponse.json(
    { error: "Слишком много попыток входа. Подождите и попробуйте снова." },
    { status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } },
  );
}

export async function POST(req: NextRequest) {
  if (!getJwtSecret()) {
    return NextResponse.json(
      { error: "Не настроен ключ сессий. Добавьте случайный JWT_SECRET длиной не менее 32 байт в .env.local." },
      { status: 503 },
    );
  }

  const parsed = await readJsonObject(req, 8 * 1024);
  if (!parsed.ok) return parsed.response;

  const username = boundedText(parsed.value.username, 64);
  const password = parsed.value.password;
  if (!username || !isPasswordInputSafe(password)) {
    return NextResponse.json({ error: "Введите корректный логин и пароль" }, { status: 400 });
  }

  const limited = rateLimitResponse(req, username);
  if (limited) return limited;

  try {
    await ensureOwner();
    const [user] = await db.select().from(users).where(eq(users.username, username)).limit(1);
    const passwordMatches = await verifyPassword(password, user?.password ?? DUMMY_PASSWORD_HASH);
    if (!user || !user.isActive || !passwordMatches) {
      logSecurityEvent("auth.login.failed", { clientIp: clientIdentifier(req.headers) });
      return NextResponse.json({ error: "Неверный логин или пароль" }, { status: 401 });
    }

    if (!isReadOnlyMode()) {
      const passwordHash = getPasswordHashRounds(user.password) < BCRYPT_ROUNDS
        ? await hashPassword(password)
        : user.password;
      await db.update(users).set({ lastLogin: new Date(), password: passwordHash }).where(eq(users.id, user.id));
    }

    const token = createToken({ id: user.id, username: user.username, role: user.role });
    logSecurityEvent("auth.login.succeeded", { clientIp: clientIdentifier(req.headers), userId: user.id });
    const res = NextResponse.json({
      user: { id: user.id, username: user.username, role: user.role },
    });
    res.cookies.set("auth_token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: SESSION_TTL_SECONDS,
      path: "/",
    });
    res.headers.set("Cache-Control", "no-store");
    clearRateLimit(`login:account:${username.normalize("NFKC").toLocaleLowerCase("en-US")}`);
    return res;
  } catch {
    return NextResponse.json({ error: "Не удалось выполнить вход. Проверьте локальную базу и настройки приложения." }, { status: 503 });
  }
}
