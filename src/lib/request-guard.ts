import type { z } from "zod";

const MAX_BODY_BYTES = 64 * 1024; // 64 KiB

export type ParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; issues?: unknown };

function isValidJsonContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  const semicolonIdx = contentType.indexOf(";");
  const mediaType =
    semicolonIdx === -1
      ? contentType.trim().toLowerCase()
      : contentType.slice(0, semicolonIdx).trim().toLowerCase();
  if (mediaType !== "application/json") return false;
  if (semicolonIdx !== -1) {
    const params = contentType.slice(semicolonIdx + 1);
    const parts = params.split(";");
    for (const part of parts) {
      const trimmed = part.trim().toLowerCase();
      if (!trimmed) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) return false;
      const key = trimmed.slice(0, eqIdx).trim();
      const value = trimmed.slice(eqIdx + 1).trim().replace(/^"|"$/g, "");
      if (key === "charset") {
        if (value !== "utf-8" && value !== "utf8") return false;
      }
    }
  }
  return true;
}

const strictUtf8Decoder = new TextDecoder("utf-8", { fatal: true });

export async function parseBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<ParseResult<T>> {
  const contentType = request.headers.get("content-type");
  if (!isValidJsonContentType(contentType)) {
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

    let text: string;
    try {
      text = strictUtf8Decoder.decode(combined);
    } catch {
      return { ok: false, error: "Request body contains invalid UTF-8" };
    }

    raw = JSON.parse(text);
  } catch (err) {
    if (err instanceof Error && err.message.includes("UTF-8")) {
      return { ok: false, error: "Request body contains invalid UTF-8" };
    }
    return { ok: false, error: "Invalid JSON body" };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Validation failed", issues: parsed.error.issues };
  }
  return { ok: true, data: parsed.data };
}
