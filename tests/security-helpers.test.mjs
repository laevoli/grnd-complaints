import assert from "node:assert/strict";
import test from "node:test";
import { boundedText, parseDateTime, parseIsoDate, parsePositiveInteger, safeHttpsUrl } from "../src/lib/input-validation.ts";
import { isPasswordInputSafe, isPasswordValid, passwordError } from "../src/lib/password-policy.ts";
import { clearRateLimit, consumeRateLimit } from "../src/lib/rate-limit.ts";
import { readBoundedJsonObject } from "../src/lib/request-json.ts";


test("bounded input helpers reject malformed data and accept supported values", () => {
  assert.equal(boundedText("  Олег_1  ", 64), "Олег_1");
  assert.equal(boundedText("", 64), null);
  assert.equal(boundedText("line\nfeed", 64), null);
  assert.equal(boundedText("reason\ncontinued", 100, { allowNewlines: true }), "reason\ncontinued");
  assert.equal(parsePositiveInteger("42"), 42);
  assert.equal(parsePositiveInteger("0"), null);
  assert.equal(parsePositiveInteger("1.5"), null);
  assert.equal(parseIsoDate("2026-02-28"), "2026-02-28");
  assert.equal(parseIsoDate("2026-02-30"), null);
  assert.equal(parseDateTime("2026-06-10T12:30:00.000Z")?.toISOString(), "2026-06-10T12:30:00.000Z");
  assert.equal(parseDateTime("not-a-date"), null);
  assert.equal(safeHttpsUrl("https://example.com/avatar.png"), "https://example.com/avatar.png");
  assert.equal(safeHttpsUrl("http://example.com/avatar.png"), null);
  assert.equal(safeHttpsUrl("https://user:password@example.com/avatar.png"), null);
});

test("bounded JSON reader enforces content type, streamed size, and object shape", async () => {
  const ok = await readBoundedJsonObject(new Request("http://local.test/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value: 3 }),
  }));
  assert.equal(ok.ok, true);
  if (ok.ok) assert.deepEqual(ok.value, { value: 3 });

  const wrongType = await readBoundedJsonObject(new Request("http://local.test/api", { method: "POST", body: "{}" }));
  assert.equal(wrongType.ok, false);
  if (!wrongType.ok) assert.equal(wrongType.status, 415);

  const tooBig = await readBoundedJsonObject(new Request("http://local.test/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value: "123456" }),
  }), 8);
  assert.equal(tooBig.ok, false);
  if (!tooBig.ok) assert.equal(tooBig.status, 413);

  const array = await readBoundedJsonObject(new Request("http://local.test/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "[]",
  }));
  assert.equal(array.ok, false);
});

test("password policy enforces minimum length and bcrypt UTF-8 byte limit", () => {
  assert.equal(isPasswordValid("correct-horse-battery"), true);
  assert.equal(isPasswordValid("short"), false);
  assert.equal(passwordError("short")?.includes("12"), true);
  assert.equal(isPasswordInputSafe("legacy"), true);
  assert.equal(isPasswordValid("😀".repeat(19)), false);
  assert.equal(passwordError("😀".repeat(19))?.includes("72"), true);
});

test("rate limiter blocks at the configured threshold and expires the bucket", () => {
  const key = `test:${Date.now()}:${Math.random()}`;
  clearRateLimit(key);
  assert.equal(consumeRateLimit(key, 2, 1_000, 10_000).allowed, true);
  assert.equal(consumeRateLimit(key, 2, 1_000, 10_001).allowed, true);
  const blocked = consumeRateLimit(key, 2, 1_000, 10_002);
  assert.equal(blocked.allowed, false);
  if (!blocked.allowed) assert.equal(blocked.retryAfterSeconds, 1);
  assert.equal(consumeRateLimit(key, 2, 1_000, 11_001).allowed, true);
  clearRateLimit(key);
});
