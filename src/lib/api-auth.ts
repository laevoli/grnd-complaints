import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

export type AppUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export type AuthResult =
  | { ok: true; user: AppUser }
  | { ok: false; response: NextResponse };

/** Require a valid, active application account for an API route. */
export async function requireUser(): Promise<AuthResult> {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return {
        ok: false,
        response: NextResponse.json({ error: "Необходима активная учётная запись" }, { status: 401 }),
      };
    }
    return { ok: true, user };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "Не удалось проверить авторизацию" }, { status: 503 }),
    };
  }
}

/** Require an authenticated account with one of the specified roles. */
export async function requireRoles(roles: readonly string[]): Promise<AuthResult> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  if (!roles.includes(auth.user.role)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Недостаточно прав" }, { status: 403 }),
    };
  }
  return auth;
}

export const OPERATOR_ROLES = ["owner", "admin"] as const;
export const OWNER_ROLES = ["owner"] as const;
