import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";
import { verifySessionToken } from "../src/lib/jwt-session.ts";

const secret = "unit-test-only-secret-with-sufficient-entropy";
process.env.NODE_ENV = "production";
process.env.JWT_SECRET = secret;

function tokenFor(payload, options = {}) {
  return jwt.sign(payload, secret, { algorithm: "HS256", expiresIn: "7d", ...options });
}

test("accepts a valid HS256 session token", async () => {
  const token = tokenFor({ id: 7, username: "test-user", role: "owner" });
  const claims = await verifySessionToken(token);
  assert.ok(claims);
  assert.equal(claims.id, 7);
  assert.equal(claims.username, "test-user");
  assert.equal(claims.role, "owner");
  assert.equal(typeof claims.exp, "number");
});

test("rejects a token with a modified payload", async () => {
  const [header, payload, signature] = tokenFor({ id: 7, username: "test-user", role: "admin" }).split(".");
  const modifiedPayload = `${payload.slice(0, -1)}${payload.endsWith("a") ? "b" : "a"}`;
  assert.equal(await verifySessionToken(`${header}.${modifiedPayload}.${signature}`), null);
});

test("rejects expired, malformed, and unsupported-role tokens", async () => {
  assert.equal(await verifySessionToken(tokenFor({ id: 7, username: "test-user", role: "admin" }, { expiresIn: -1 })), null);
  assert.equal(await verifySessionToken("not-a-jwt"), null);
  assert.equal(await verifySessionToken(tokenFor({ id: 7, username: "test-user", role: "superuser" })), null);
});

test("rejects tokens when the production secret is missing", async () => {
  const token = tokenFor({ id: 7, username: "test-user", role: "viewer" });
  delete process.env.JWT_SECRET;
  assert.equal(await verifySessionToken(token), null);
  process.env.JWT_SECRET = secret;
});

test("rejects sessions longer than seven days and tokens not yet valid", async () => {
  assert.equal(await verifySessionToken(tokenFor({ id: 7, username: "test-user", role: "admin" }, { expiresIn: "30d" })), null);
  assert.equal(await verifySessionToken(tokenFor({ id: 7, username: "test-user", role: "admin" }, { notBefore: "1h" })), null);
});

test("rejects missing, short, or example JWT secrets", async () => {
  const token = tokenFor({ id: 7, username: "test-user", role: "viewer" });
  const previousSecret = process.env.JWT_SECRET;
  for (const weakSecret of [undefined, "short-secret", "REPLACE_WITH_A_LONG_RANDOM_SECRET_VALUE"]) {
    if (weakSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = weakSecret;
    assert.equal(await verifySessionToken(token), null);
  }
  process.env.JWT_SECRET = previousSecret ?? secret;
});
