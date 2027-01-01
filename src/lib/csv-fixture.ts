import { readFile } from "node:fs/promises";
import path from "node:path";

type CountStats = { total: number; day: number; week: number; month: number };

type FixtureAdmin = {
  id: number;
  username: string;
  level: number;
  photoUrl: string | null;
  onVacation: boolean;
  vacationStart: string | null;
  vacationEnd: string | null;
  instructionPassed: boolean;
  createdAt: string;
};

type FixtureComplaint = {
  id: number;
  language: string;
  server: string;
  complaintNumber: string;
  reportedBy: string;
  reportedAgainst: string;
  processedBy: string;
  submittedAt: string;
  closedAt: string;
};

type FixtureWarning = {
  id: number;
  type: string;
  playerName: string;
  reason: string;
  complaintNumber: string | null;
  issuedBy: string;
  createdAt: string;
};

export type FixtureUser = {
  id: number;
  username: string;
  role: string;
  isActive: boolean;
  createdBy: string | null;
  lastLogin: string | null;
  createdAt: string;
};

type FixtureStats = {
  admins: Array<FixtureAdmin & { stats: CountStats }>;
  unassigned: CountStats & { handlers: Array<{ username: string; stats: CountStats }> };
};

export type CsvFixture = {
  admins: FixtureAdmin[];
  stats: FixtureStats;
  complaints: FixtureComplaint[];
  warnings_player: FixtureWarning[];
  warnings_admin: FixtureWarning[];
  users: FixtureUser[];
};

let cachedPath = "";
let cachedFixture: CsvFixture | null = null;

export function isCsvFixtureMode() {
  return process.env.NODE_ENV === "development" && Boolean(process.env.ADMINTRACK_CSV_FIXTURE_PATH);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeUsers(value: unknown): FixtureUser[] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).map((user) => ({
    id: Number(user.id) || 0,
    username: String(user.username ?? ""),
    role: String(user.role ?? "viewer"),
    isActive: user.isActive === true || user.isActive === "true" || user.isActive === 1,
    createdBy: user.createdBy == null ? null : String(user.createdBy),
    lastLogin: user.lastLogin == null ? null : String(user.lastLogin),
    createdAt: String(user.createdAt ?? ""),
  }));
}

export async function getCsvFixture(): Promise<CsvFixture | null> {
  if (!isCsvFixtureMode()) return null;

  const configuredPath = process.env.ADMINTRACK_CSV_FIXTURE_PATH;
  if (!configuredPath) return null;
  const absolutePath = path.resolve(configuredPath);
  if (cachedFixture && cachedPath === absolutePath) return cachedFixture;

  const content = await readFile(absolutePath, "utf8");
  const parsed: unknown = JSON.parse(content);
  if (!isRecord(parsed)) throw new Error("CSV preview fixture must contain a JSON object");

  const requiredArrays = ["admins", "complaints", "warnings_player", "warnings_admin"];
  for (const key of requiredArrays) {
    if (!Array.isArray(parsed[key])) throw new Error(`CSV preview fixture is missing the ${key} array`);
  }
  if (!isRecord(parsed.stats)) throw new Error("CSV preview fixture is missing aggregated stats");

  const fixture: CsvFixture = {
    admins: parsed.admins as FixtureAdmin[],
    stats: parsed.stats as FixtureStats,
    complaints: parsed.complaints as FixtureComplaint[],
    warnings_player: parsed.warnings_player as FixtureWarning[],
    warnings_admin: parsed.warnings_admin as FixtureWarning[],
    // Explicitly whitelist public account fields; never pass a CSV password or hash to an API response.
    users: safeUsers(parsed.users),
  };

  cachedPath = absolutePath;
  cachedFixture = fixture;
  return fixture;
}
