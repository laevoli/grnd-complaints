import { NextResponse } from "next/server";
import { readBoundedJsonObject } from "@/lib/request-json";

export { boundedText, parseDateTime, parseIsoDate, parsePositiveInteger, safeHttpsUrl } from "@/lib/input-validation";

export type JsonObjectResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; response: NextResponse };

export async function readJsonObject(request: Request, maxBytes = 64 * 1024): Promise<JsonObjectResult> {
  const result = await readBoundedJsonObject(request, maxBytes);
  if (!result.ok) {
    return { ok: false, response: NextResponse.json({ error: result.error }, { status: result.status }) };
  }
  return result;
}
