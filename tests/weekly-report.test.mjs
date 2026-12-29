import assert from "node:assert/strict";
import test from "node:test";
import { parseAdminRosterText, validateAdminRosterImport } from "../src/lib/admin-roster.ts";
import { formatWeeklyReport } from "../src/lib/weekly-report.ts";

test("parses a pasted roster with pipes, tabs, compact lines, and spaced nicknames", () => {
  const parsed = parseAdminRosterText([
    "Leo_Cristal | 3 | 359324622182809603",
    "Jimmy_Doronov\t4\t<@123456789012345678>",
    "Kirill Qwertyawa 3 @kirill#1234",
  ].join("\n"));

  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.entries, [
    { username: "Leo_Cristal", level: 3, discordTag: "359324622182809603" },
    { username: "Jimmy_Doronov", level: 4, discordTag: "<@123456789012345678>" },
    { username: "Kirill Qwertyawa", level: 3, discordTag: "@kirill#1234" },
  ]);
});

test("rejects invalid levels and duplicate names before importing", () => {
  const parsed = parseAdminRosterText([
    "Leo_Cristal | 7 | 359324622182809603",
    "Leo_Cristal | 3 | 359324622182809603",
    "leo_cristal | 4 | 123456789012345678",
  ].join("\n"));

  assert.equal(parsed.entries.length, 1);
  assert.equal(parsed.entries[0].username, "Leo_Cristal");
  assert.equal(parsed.errors.length, 2);
  assert.match(parsed.errors[0], /уровень должен быть/iu);
  assert.match(parsed.errors[1], /повторяется/iu);
});

test("validates server-side bulk roster shape and size", () => {
  assert.deepEqual(validateAdminRosterImport([
    { username: "A", level: 3, discordTag: "" },
    { username: "B", level: 4, discordTag: null },
  ]), {
    value: [
      { username: "A", level: 3, discordTag: null },
      { username: "B", level: 4, discordTag: null },
    ],
  });
  assert.match(validateAdminRosterImport([{ username: "A", level: 9 }]).error, /уровень/iu);
});

test("formats the weekly Discord report, per-admin mentions, and bonus totals", () => {
  const output = formatWeeklyReport({
    startDate: "21.12.2026",
    endDate: "27.12.2026",
    firstNormUsername: "Dimysha_Cantrell",
    curatorUsername: "Nastylka_Legenda",
    admins: [
      { username: "Leo_Cristal", level: 3, discordTag: "359324622182809603", complaints: 9 },
      { username: "Dimysha_Cantrell", level: 4, discordTag: "<@!123456789012345678>", complaints: 27 },
      { username: "Nastylka_Legenda", level: 4, complaints: 35 },
    ],
  });

  assert.match(output, /# Закрытые жалобы с 21\.12\.2026 по 27\.12\.2026 #/u);
  assert.match(output, /Leo_Cristal <@359324622182809603> 9 = 45 GC/u);
  assert.match(output, /Dimysha_Cantrell <@123456789012345678> 27 = 135 GC/u);
  assert.match(output, /\+ 100 GC \( Первый выполнил норму \)[\s\S]*Сумма: 235 GC/u);
  assert.match(output, /\+ 150 GC \( Куратор Недели \)[\s\S]*Сумма: 325 GC/u);
  assert.match(output, /Количество Кураторов: 3/u);
  assert.match(output, /\|\| <@&1137768285857906849> \|\|/u);
  assert.match(output, /\|\| <@359324622182809603> \|\|/u);
});
