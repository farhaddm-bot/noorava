import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";

/**
 * Edge proxy (Next 16 convention; formerly middleware) — FAST PRE-FILTER ONLY
 * (NAVIGATION_AND_ROUTING §4).
 * - Assigns X-Request-Id when absent (correlation in logs + audit).
 * - Redirects /office/** (except login & invite acceptance) to /office/login
 *   when no office cookie is present at all; /account/** likewise.
 * It performs NO DB validation: every page and API re-verifies the session
 * server-side (cookies() + Prisma) — proxy trust is zero.
 */
const OFFICE_COOKIE = "nec_office";
const PUBLIC_COOKIE = "nec_pub";

export default function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const requestId = req.headers.get("x-request-id") || `req_${randomUUID()}`;
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-request-id", requestId);

  let response: NextResponse;

  const hasOfficeCookie = Boolean(req.cookies.get(OFFICE_COOKIE)?.value);
  const hasPublicCookie = Boolean(req.cookies.get(PUBLIC_COOKIE)?.value);

  if (pathname.startsWith("/office") && !pathname.startsWith("/office/login") && !pathname.startsWith("/office/invite")) {
    if (!hasOfficeCookie) {
      const url = req.nextUrl.clone();
      url.pathname = "/office/login";
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      response = NextResponse.redirect(url);
      response.headers.set("x-request-id", requestId);
      return response;
    }
  }

  if (pathname.startsWith("/account") && !hasPublicCookie) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    response = NextResponse.redirect(url);
    response.headers.set("x-request-id", requestId);
    return response;
  }

  response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("x-request-id", requestId);
  return response;
}

export const config = {
  matcher: ["/office/:path*", "/account/:path*", "/api/v1/:path*"],
};
