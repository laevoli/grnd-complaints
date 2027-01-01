import assert from "node:assert/strict";
import test from "node:test";
import { isCompensatedAdminLevel } from "../src/lib/admin-level-rules.ts";

test("only administrator levels 3 and 4 are eligible for weekly quota and salary", () => {
  for (const level of [3, 4]) {
    assert.equal(isCompensatedAdminLevel(level), true, `level ${level} should be eligible`);
  }

  for (const level of [0, 1, 2, 5, 6, 7, Number.NaN]) {
    assert.equal(isCompensatedAdminLevel(level), false, `level ${level} should not be eligible`);
  }
});
