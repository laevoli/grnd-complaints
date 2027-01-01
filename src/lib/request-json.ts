export type BoundedJsonResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; status: number; error: string };

const JSON_MEDIA_TYPE = /^application\/json(?:\s*;|\s*$)/i;

/** Read a bounded JSON object without loading an unbounded streamed body. */
export async function readBoundedJsonObject(request: Request, maxBytes = 64 * 1024): Promise<BoundedJsonResult> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!JSON_MEDIA_TYPE.test(contentType)) return { ok: false, status: 415, error: "Ожидается запрос с Content-Type: application/json" };

  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (!Number.isSafeInteger(length) || length < 0) return { ok: false, status: 400, error: "Некорректный размер запроса" };
    if (length > maxBytes) return { ok: false, status: 413, error: "Запрос слишком большой" };
  }

  if (!request.body) return { ok: false, status: 400, error: "Пустое тело запроса" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413, error: "Запрос слишком большой" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: "Не удалось прочитать тело запроса" };
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return { ok: false, status: 400, error: "Некорректный JSON" };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, status: 400, error: "Тело запроса должно быть JSON-объектом" };
  }

  return { ok: true, value: parsed as Record<string, unknown> };
}
