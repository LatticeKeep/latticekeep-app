import type { z } from "zod";

const MAX_BODY_BYTES = 64 * 1024; // 64 KiB

export type ParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; issues?: unknown };

export async function parseBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<ParseResult<T>> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && parseInt(contentLength, 10) > MAX_BODY_BYTES) {
    return { ok: false, error: "Request body too large" };
  }

  let raw: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return { ok: false, error: "Request body too large" };
    }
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
