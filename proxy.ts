import { NextResponse, type NextRequest } from "next/server";
import { movedTo } from "@/lib/config/move";
import { isAllowedMutation, PRIVATE_NO_STORE } from "@/lib/session/http";

// Next.js 16 proxy (architecture §12.4): request-boundary headers and an early cross-origin rejection.
// Defense in depth only — every route handler and server action still checks origin, session and access.

export function proxy(request: NextRequest): NextResponse {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  if (!isAllowedMutation(request.method, request.headers, appUrl)) {
    return NextResponse.json({ error: { code: "forbidden-origin", message: "Cross-origin request rejected." } }, { status: 403, headers: PRIVATE_NO_STORE });
  }
  const moved = movedTo(request.headers.get("host"), request.nextUrl.pathname, request.nextUrl.search);
  if (moved) return NextResponse.redirect(moved, 307);
  const response = NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) {
    for (const [name, value] of Object.entries(PRIVATE_NO_STORE)) response.headers.set(name, value);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
