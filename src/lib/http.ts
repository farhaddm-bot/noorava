/**
 * HTTP helpers (Stage 1): request correlation, client IP, response envelopes,
 * CSRF double-submit check, rate-limit wiring for route handlers.
 */
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { AppError, toAppError } from "@/lib/errors";
import { checkRateLimit, kindForRequest } from "@/lib/auth/rate-limit";
import { config } from "@/lib/config";

export function getRequestId(req: NextRequest): string {
  const incoming = req.headers.get("x-request-id");
  return incoming && incoming.length >= 8 ? incoming : `req_${randomUUID()}`;
}

export function getClientIp(req: NextRequest): string {
  // Platform edge (Caddy) sets these; fall back to connection-less marker.
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") || "0.0.0.0";
}

export function getUserAgent(req: NextRequest): string {
  return (req.headers.get("user-agent") || "unknown").slice(0, 400);
}

function baseMeta(req: NextRequest) {
  return {
    requestId: getRequestId(req),
    ip: getClientIp(req),
    method: req.method,
    path: new URL(req.url).pathname,
  };
}

export function ok<T>(data: T, req: NextRequest, init?: { status?: number; meta?: Record<string, unknown> }) {
  return NextResponse.json(
    { ok: true, data, meta: { requestId: getRequestId(req), ...(init?.meta || {}) } },
    { status: init?.status ?? 200, headers: { "x-request-id": getRequestId(req) } },
  );
}

export function fail(err: unknown, req: NextRequest) {
  const appErr = toAppError(err);
  if (appErr.httpStatus >= 500) {
    // Full detail only in server logs; response never leaks internals.
    console.error(
      JSON.stringify({ ts: new Date().toISOString(), level: "error", msg: "api_error", ...baseMeta(req), error: appErr.message }),
    );
  }
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: appErr.code,
        message: appErr.httpStatus >= 500 ? "Internal error" : appErr.message,
        userMessage: appErr.userMessage,
        details: appErr.details,
        requestId: getRequestId(req),
      },
    },
    { status: appErr.httpStatus, headers: { "x-request-id": getRequestId(req) } },
  );
}

/** CSRF double-submit: non-GET requests must carry X-CSRF-Token == csrf cookie. */
export function assertCsrf(req: NextRequest): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const cookie = req.cookies.get(config.session.csrfCookie)?.value;
  const header = req.headers.get("x-csrf-token");
  if (!cookie || !header || cookie !== header) {
    throw new AppError(
      "VALIDATION_ERROR",
      "CSRF token missing or mismatched",
      "درخواست نامعتبر است. صفحه را تازه‌سازی کنید.",
    );
  }
}

/** Read and parse a JSON body (safe against malformed payloads). */
export async function readJson(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new AppError("VALIDATION_ERROR", "Malformed JSON body", "بدنه درخواست معتبر نیست.");
  }
}

/** Wrap a route handler with rate limiting + uniform error envelope. */
 
export function route(handler: (req: NextRequest, ctx: any) => Promise<NextResponse>) {
  return async (req: NextRequest, ctx?: any): Promise<NextResponse> => {
    const requestId = getRequestId(req);
    try {
      const kind = kindForRequest(req);
      const ip = getClientIp(req);
      const rl = checkRateLimit(kind, ip);
      if (!rl.allowed) {
        throw new AppError("RATE_LIMITED", `Rate limit ${kind} exceeded for ${ip}`, "تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد تلاش کنید.");
      }
      return await handler(req, { requestId, ...(ctx || {}) });
    } catch (err) {
      return fail(err, req);
    }
  };
}
