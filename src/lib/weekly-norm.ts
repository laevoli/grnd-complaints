import { isCompensatedAdminLevel } from "./admin-level-rules.ts";

export const WEEKLY_NORM = 25;

export type NormAdmin = { username: string; level: number };
export type NormComplaint = { id?: number; processedBy: string; closedAt: Date | string };
export type FirstNormCompletion = {
  username: string;
  level: number;
  completedAt: string;
};

/** Find the earliest 25th weekly complaint closed by a level 3 or 4 admin. */
export function findFirstNormCompletion(
  admins: readonly NormAdmin[],
  complaints: readonly NormComplaint[],
  weekStart: Date,
  now = new Date(),
  norm = WEEKLY_NORM,
): FirstNormCompletion | null {
  if (!Number.isInteger(norm) || norm < 1) return null;

  const eligibleLevels = new Map(
    admins
      .filter((admin) => isCompensatedAdminLevel(admin.level))
      .map((admin) => [admin.username, admin.level] as const),
  );
  if (eligibleLevels.size === 0) return null;

  const startTime = weekStart.getTime();
  const endTime = now.getTime();
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime < startTime) return null;

  const ordered = complaints
    .map((complaint) => ({
      ...complaint,
      timestamp: complaint.closedAt instanceof Date
        ? complaint.closedAt.getTime()
        : Date.parse(complaint.closedAt),
    }))
    .filter((complaint) =>
      eligibleLevels.has(complaint.processedBy)
      && Number.isFinite(complaint.timestamp)
      && complaint.timestamp >= startTime
      && complaint.timestamp <= endTime,
    )
    .sort((a, b) =>
      a.timestamp - b.timestamp
      || (a.id ?? 0) - (b.id ?? 0)
      || a.processedBy.localeCompare(b.processedBy),
    );

  const counts = new Map<string, number>();
  for (const complaint of ordered) {
    const count = (counts.get(complaint.processedBy) ?? 0) + 1;
    counts.set(complaint.processedBy, count);
    if (count === norm) {
      return {
        username: complaint.processedBy,
        level: eligibleLevels.get(complaint.processedBy)!,
        completedAt: new Date(complaint.timestamp).toISOString(),
      };
    }
  }

  return null;
}
