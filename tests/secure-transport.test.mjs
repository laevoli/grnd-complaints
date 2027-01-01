import assert from "node:assert/strict";
import test from "node:test";
import { shouldRedirectToHttps } from "../src/lib/secure-transport.ts";

test("redirects public production HTTP requests but leaves local development usable", () => {
  assert.equal(shouldRedirectToHttps({ production: false, hostname: "admin.example.com", protocol: "http:" }), false);
  assert.equal(shouldRedirectToHttps({ production: true, hostname: "admin.example.com", protocol: "http:" }), true);
  assert.equal(shouldRedirectToHttps({ production: true, hostname: "admin.example.com", protocol: "https:" }), false);
  assert.equal(shouldRedirectToHttps({ production: true, hostname: "localhost", protocol: "http:" }), false);
  assert.equal(shouldRedirectToHttps({ production: true, hostname: "127.0.0.1", protocol: "http:" }), false);
});

test("uses the trusted reverse-proxy protocol when it is supplied", () => {
  assert.equal(shouldRedirectToHttps({
    production: true,
    hostname: "admin.example.com",
    protocol: "http:",
    forwardedProto: "https",
  }), false);
  assert.equal(shouldRedirectToHttps({
    production: true,
    hostname: "admin.example.com",
    protocol: "https:",
    forwardedProto: "http, https",
  }), true);
});
