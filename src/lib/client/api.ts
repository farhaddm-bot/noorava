"use client";

/**
 * Client API helper — CSRF double-submit + uniform error surfacing.
 * Every non-GET call sends X-CSRF-Token from the nec_csrf cookie.
 */
export interface ApiErrorShape {
  code: string;
  userMessage: string;
  message: string;
  details?: Array<{ field: string; rule: string; expected?: string | number }>;
}

export class ApiClientError extends Error {
  readonly code: string;
  readonly userMessage: string;
  readonly details?: Array<{ field: string; rule: string; expected?: string | number }>;
  readonly status: number;

  constructor(status: number, err: ApiErrorShape) {
    super(err.message);
    this.code = err.code;
    this.userMessage = err.userMessage || err.message;
    this.details = err.details;
    this.status = status;
  }
}

function csrfToken(): string {
  const match = document.cookie.match(/(?:^|;\s*)nec_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]!) : "";
}

export async function apiFetch<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const method = options.method || "GET";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) headers["X-CSRF-Token"] = csrfToken();
  const res = await fetch(path, {
    method,
    headers,
    credentials: "same-origin",
    signal: options.signal,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });
  const payload = (await res.json().catch(() => null)) as
    | { ok: true; data: T }
    | { ok: false; error: ApiErrorShape }
    | null;
  if (!res.ok || !payload || payload.ok === false) {
    const err =
      payload && payload.ok === false
        ? payload.error
        : { code: "INTERNAL_ERROR", message: "Unexpected response", userMessage: "خطای غیرمنتظره رخ داد." };
    throw new ApiClientError(res.status, err);
  }
  return payload.data;
}

/** Ensures a CSRF token cookie exists before login/register flows. */
export async function ensureCsrf(): Promise<void> {
  if (csrfToken()) return;
  await fetch("/api/v1/auth/csrf", { credentials: "same-origin", cache: "no-store" });
}
