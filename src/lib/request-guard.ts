import type { z } from "zod";

const MAX_BODY_BYTES = 64 * 1024; // 64 KiB

export type ParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; issues?: unknown };

export async function parseBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<ParseResult<T>> {
  const contentType = request.headers.get("content-type");
  if (!contentType || !contentType.includes("application/json")) {
    return { ok: false, error: "Content-Type must be application/json" };
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength && parseInt(contentLength, 10) > MAX_BODY_BYTES) {
    return { ok: false, error: "Request body too large" };
  }

  let raw: unknown;
  try {
    const body = request.body;
    if (!body) {
      return { ok: false, error: "Empty request body" };
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    const reader = body.getReader();

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        reader.cancel();
        return { ok: false, error: "Request body too large" };
      }
      chunks.push(value);
    }

    if (totalBytes === 0) {
      return { ok: false, error: "Empty request body" };
    }

    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const text = new TextDecoder().decode(combined);
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "Invalid JSON body" };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Validation failed", issues: parsed.error.issues };
  }
  return { ok: true, data: parsed.data };
}
