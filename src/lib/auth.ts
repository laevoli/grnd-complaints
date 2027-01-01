import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { isReadOnlyMode } from "@/lib/runtime-mode";
import { getJwtSecret, SESSION_TTL_SECONDS, verifySessionToken } from "@/lib/jwt-session";
import { isPasswordInputSafe, isPasswordValid } from "@/lib/password-policy";

export const BCRYPT_ROUNDS = 12;

export async function hashPassword(password: string) {
  if (!isPasswordValid(password)) throw new Error("Password does not meet the password policy");
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string) {
  try {
    if (!isPasswordInputSafe(password) || typeof hash !== "string" || !/^\$2[aby]\$\d\d\$/.test(hash)) return false;
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

export function createToken(payload: { id: number; username: string; role: string }) {
  const secret = getJwtSecret();
  if (!secret) throw new Error("Set JWT_SECRET to a random value of at least 32 bytes in .env.local");
  if (payload.role !== "owner" && payload.role !== "admin" && payload.role !== "viewer") {
    throw new Error("Cannot issue a session for an unsupported role");
  }
  return jwt.sign(payload, secret, { algorithm: "HS256", expiresIn: SESSION_TTL_SECONDS });
}

export async function verifyToken(token: string) {
  return verifySessionToken(token);
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload) return null;
  const [user] = await db
    .select({ id: users.id, username: users.username, role: users.role, isActive: users.isActive })
    .from(users)
    .where(eq(users.id, payload.id))
    .limit(1);
  if (!user || user.isActive !== true || user.username !== payload.username || user.role !== payload.role) return null;
  return user;
}

/**
 * Optional one-time bootstrap for a brand-new local database.
 * Set both variables in an untracked local .env.local file; there is no built-in account.
 * In read-only Preview mode the bootstrap is always disabled.
 */
export async function ensureOwner() {
  if (isReadOnlyMode()) return;

  const username = process.env.ADMINTRACK_BOOTSTRAP_USERNAME?.normalize("NFC").trim();
  const password = process.env.ADMINTRACK_BOOTSTRAP_PASSWORD;
  if (!username && !password) {
    const [existingOwner] = await db.select({ id: users.id }).from(users).where(eq(users.role, "owner")).limit(1);
    if (existingOwner) return;
    throw new Error("Set both ADMINTRACK_BOOTSTRAP_USERNAME and ADMINTRACK_BOOTSTRAP_PASSWORD");
  }
  if (!username || !password) {
    throw new Error("Set both ADMINTRACK_BOOTSTRAP_USERNAME and ADMINTRACK_BOOTSTRAP_PASSWORD");
  }
  if (/^(?:REPLACE|CHANGE|YOUR|EXAMPLE)_/i.test(username) || /^(?:REPLACE|CHANGE|YOUR|EXAMPLE)_/i.test(password)) {
    throw new Error("Replace bootstrap placeholders with your own local account values");
  }
  if (username.length < 3 || username.length > 64 || /[\u0000-\u001f\u007f]/u.test(username)) {
    throw new Error("ADMINTRACK_BOOTSTRAP_USERNAME must contain between 3 and 64 visible characters");
  }
  if (!isPasswordValid(password)) {
    throw new Error("ADMINTRACK_BOOTSTRAP_PASSWORD must be at least 12 characters and no more than 72 UTF-8 bytes");
  }

  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(170116, 0)`);
    const [existingOwner] = await tx.select({ id: users.id }).from(users).where(eq(users.role, "owner")).limit(1);
    if (existingOwner) return;

    const [existingUsername] = await tx.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
    if (existingUsername) {
      throw new Error("ADMINTRACK_BOOTSTRAP_USERNAME is already used by a non-owner account");
    }

    const hash = await hashPassword(password);
    await tx.insert(users).values({ username, password: hash, role: "owner", isActive: true });
  });
}

export function getPasswordHashRounds(hash: string) {
  try {
    return bcrypt.getRounds(hash);
  } catch {
    return 0;
  }
}
