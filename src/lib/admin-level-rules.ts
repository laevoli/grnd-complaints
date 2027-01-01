const COMPENSATED_ADMIN_LEVELS = new Set([3, 4]);

/** Only levels 3 and 4 count for weekly quota and complaint-based salary. */
export function isCompensatedAdminLevel(level: number): boolean {
  return COMPENSATED_ADMIN_LEVELS.has(level);
}
