import assert from "node:assert/strict";
import test from "node:test";
import { findFirstNormCompletion } from "../src/lib/weekly-norm.ts";

const weekStart = new Date("2026-05-04T00:00:00.000Z");
const now = new Date("2026-05-08T12:00:00.000Z");

function complaintsFor(username, startAt, count, idStart = 1) {
  return Array.from({ length: count }, (_, index) => ({
    id: idStart + index,
    processedBy: username,
    closedAt: new Date(Date.parse(startAt) + index * 60_000),
  }));
}

test("first weekly norm completion is the earliest 25th complaint by level 3 or 4", () => {
  const earlyLevelFive = complaintsFor("level-five", "2026-05-04T01:00:00.000Z", 25, 1000);
  const levelFour = complaintsFor("level-four", "2026-05-04T03:00:00.000Z", 25, 2000);
  const levelThree = complaintsFor("level-three", "2026-05-04T02:00:00.000Z", 25, 3000);
  const admins = [
    { username: "level-five", level: 5 },
    { username: "level-four", level: 4 },
    { username: "level-three", level: 3 },
  ];

  const result = findFirstNormCompletion(admins, [...levelFour, ...earlyLevelFive, ...levelThree], weekStart, now);
  assert.deepEqual(result, {
    username: "level-three",
    level: 3,
    completedAt: "2026-05-04T02:24:00.000Z",
  });
});

test("complaints before the week, after now, and from other levels do not qualify", () => {
  const outsideWeek = complaintsFor("eligible", "2026-05-03T20:00:00.000Z", 25);
  const future = complaintsFor("eligible", "2026-05-08T12:01:00.000Z", 25, 200);
  const otherLevel = complaintsFor("level-two", "2026-05-04T01:00:00.000Z", 25, 500);
  const admins = [
    { username: "eligible", level: 4 },
    { username: "level-two", level: 2 },
  ];

  assert.equal(findFirstNormCompletion(admins, [...outsideWeek, ...future, ...otherLevel], weekStart, now), null);
});
