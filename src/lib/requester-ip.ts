/**
 * Extract a trustworthy requester IP from the request headers.
 *
 * On Vercel, `x-real-ip` is set by the platform and cannot be spoofed by the
 * client. `x-forwarded-for` can contain client-supplied values and is not used.
 *
 * Returns "unknown" when no trusted header is available (e.g. local dev).
 */
export function getRequesterIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip");
  if (realIp) {
    const trimmed = realIp.trim();
    if (trimmed.length > 0 && trimmed.length <= 45) return trimmed;
  }
  return "unknown";
}
