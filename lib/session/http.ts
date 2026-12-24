// Request-boundary checks shared by proxy.ts, route handlers and server actions (U04, architecture §6.1).
// Framework-free and env-free so proxy.ts can import it; callers pass the configured app origin.

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Private responses (profiles, exports, analysis) are never stored by browsers, proxies or CDNs. */
export const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie" } as const;

/**
 * Same-origin check for state-changing requests. The configured origin is the only accepted value; the Host
 * header is never trusted. A request without Origin passes only when the browser marks it same-origin via
 * Sec-Fetch-Site; anything else (missing headers, "null", other sites, malformed config) fails closed.
 */
export function isAllowedMutation(method: string, headers: Headers, appUrl: string): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return true;
  let allowed: string;
  try {
    allowed = new URL(appUrl).origin;
  } catch {
    return false;
  }
  const origin = headers.get("origin");
  if (origin !== null) return origin === allowed;
  return headers.get("sec-fetch-site") === "same-origin";
}
