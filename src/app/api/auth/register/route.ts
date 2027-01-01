import { NextResponse } from "next/server";
import { db } from "@/db";
import { pendingRegistrations, users } from "@/db/schema";
import { ensureOwner, hashPassword } from "@/lib/auth";
import { and, eq, sql } from "drizzle-orm";
import { readJsonObject, boundedText } from "@/lib/http-security";
import { isPasswordValid, passwordError } from "@/lib/password-policy";
import { clientIdentifier, consumeRateLimit } from "@/lib/rate-limit";
import { logSecurityEvent } from "@/lib/security-events";

const VALID_REQUESTED_ROLES = ["viewer", "admin"] as const;
const REGISTRATION_WINDOW_MS = 60 * 60 * 1000;

export async function POST(req: Request) {
  const parsed = await readJsonObject(req, 8 * 1024);
  if (!parsed.ok) return parsed.response;

  const username = boundedText(parsed.value.username, 64);
  const password = parsed.value.password;
  const requestedRole = parsed.value.requestedRole === undefined ? "viewer" : parsed.value.requestedRole;

  if (!username) {
    return NextResponse.json({ error: "Логин должен содержать от 3 до 64 символов" }, { status: 400 });
  }
  if (username.length < 3) {
    return NextResponse.json({ error: "Логин должен содержать от 3 до 64 символов" }, { status: 400 });
  }
  if (!isPasswordValid(password)) {
    return NextResponse.json({ error: passwordError(password) ?? "Некорректный пароль" }, { status: 400 });
  }
  if (typeof requestedRole !== "string" || !VALID_REQUESTED_ROLES.includes(requestedRole as (typeof VALID_REQUESTED_ROLES)[number])) {
    return NextResponse.json({ error: "Недопустимая роль" }, { status: 400 });
  }

  const client = clientIdentifier(req.headers);
  const normalizedUsername = username.normalize("NFKC").toLocaleLowerCase("en-US");
  const ipLimit = consumeRateLimit(`register:ip:${client}`, 10, REGISTRATION_WINDOW_MS);
  const accountLimit = consumeRateLimit(`register:account:${normalizedUsername}`, 3, REGISTRATION_WINDOW_MS);
  if (!ipLimit.allowed || !accountLimit.allowed) {
    const retryAfter = Math.max(
      ipLimit.allowed ? 0 : ipLimit.retryAfterSeconds,
      accountLimit.allowed ? 0 : accountLimit.retryAfterSeconds,
    );
    logSecurityEvent("auth.registration.rate_limited", { clientIp: client, retryAfterSeconds: retryAfter });
    return NextResponse.json(
      { error: "Слишком много заявок на регистрацию. Попробуйте позже." },
      { status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } },
    );
  }

  try {
    await ensureOwner();
    const hashed = await hashPassword(password);
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(170112, hashtext(${username}))`);

      const [existingUser] = await tx.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
      if (existingUser) return "user-exists" as const;

      const [existingRequest] = await tx
        .select({ id: pendingRegistrations.id })
        .from(pendingRegistrations)
        .where(and(eq(pendingRegistrations.username, username), eq(pendingRegistrations.status, "pending")))
        .limit(1);
      if (existingRequest) return "request-exists" as const;

      await tx.insert(pendingRegistrations).values({
        username,
        password: hashed,
        requestedRole,
      });
      return "created" as const;
    });

    if (result === "user-exists") {
      return NextResponse.json({ error: "Пользователь с таким логином уже существует" }, { status: 409 });
    }
    if (result === "request-exists") {
      return NextResponse.json({ error: "Заявка с таким логином уже ожидает рассмотрения" }, { status: 409 });
    }

    return NextResponse.json({ success: true, message: "Заявка отправлена на рассмотрение" }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Не удалось отправить заявку. Проверьте локальную базу." }, { status: 503 });
  }
}
