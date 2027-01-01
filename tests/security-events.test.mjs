import assert from "node:assert/strict";
import test from "node:test";
import { buildSecurityEventEntry } from "../src/lib/security-events.ts";

test("security log entries only include safe event metadata", () => {
  const entry = buildSecurityEventEntry("auth.login.failed", {
    clientIp: "203.0.113.8",
    retryAfterSeconds: 30,
    password: "must-not-be-logged",
    token: "must-not-be-logged",
  }, new Date("2026-12-20T12:00:00.000Z"));

  assert.deepEqual(entry, {
    event: "auth.login.failed",
    timestamp: "2026-12-20T12:00:00.000Z",
    clientIp: "203.0.113.8",
    retryAfterSeconds: 30,
  });
  assert.equal(JSON.stringify(entry).includes("must-not-be-logged"), false);
});

test("successful login events retain only the numeric user id and safe metadata", () => {
  const entry = buildSecurityEventEntry("auth.login.succeeded", {
    clientIp: "203.0.113.8",
    userId: 42,
    username: "private-name",
    password: "must-not-be-logged",
    token: "must-not-be-logged",
  }, new Date("2026-12-20T12:00:00.000Z"));

  assert.deepEqual(entry, {
    event: "auth.login.succeeded",
    timestamp: "2026-12-20T12:00:00.000Z",
    clientIp: "203.0.113.8",
    userId: 42,
  });
  assert.equal(JSON.stringify(entry).includes("private-name"), false);
  assert.equal(JSON.stringify(entry).includes("must-not-be-logged"), false);
});

test("invalid client values and invalid retry durations are not copied into logs", () => {
  const entry = buildSecurityEventEntry("auth.login.rate_limited", {
    clientIp: "not-an-ip\nwith-untrusted-data",
    retryAfterSeconds: Number.POSITIVE_INFINITY,
  });
  assert.equal(entry.clientIp, "unknown");
  assert.equal("retryAfterSeconds" in entry, false);
});
