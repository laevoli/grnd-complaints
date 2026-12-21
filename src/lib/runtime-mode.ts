export function isReadOnlyMode(): boolean {
  const configured = process.env.ADMINTRACK_READ_ONLY?.toLowerCase();
  return configured === "true" || configured === "1";
}
