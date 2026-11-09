/**
 * In-memory sliding-window rate limiter (Stage 1).
 * Single-process by design (modular monolith on one node); documented as a
 * known limitation — a shared-store backend is the upgrade path when the
 * deployment scales beyond one process (RISK_REGISTER R-09).
 */
import type { NextRequest } from "next/server";
import { config } from "@/lib/config";

type Kind = "auth" | "mutating" | "read";

interface Bucket {
  hits: number[];
}

const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

function sweep(now: number, windowMs: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    bucket.hits = bucket.hits.filter((t) => now - t < windowMs);
    if (bucket.hits.length === 0) buckets.delete(key);
  }
}

export function checkRateLimit(
  kind: Kind,
  ip: string,
  limitPerMinute?: number,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowMs = 60_000;
  const limit =
    limitPerMinute ??
    (kind === "auth"
      ? config.rateLimit.authPerMinute
      : kind === "mutating"
        ? config.rateLimit.mutatingPerMinute
        : config.rateLimit.readPerMinute);
  const key = `${kind}:${ip}`;
  sweep(now, windowMs);
  const bucket = buckets.get(key) || { hits: [] };
  bucket.hits = bucket.hits.filter((t) => now - t < windowMs);
  if (bucket.hits.length >= limit) {
    const oldest = bucket.hits[0]!;
    buckets.set(key, bucket);
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)) };
  }
  bucket.hits.push(now);
  buckets.set(key, bucket);
  return { allowed: true, retryAfterSec: 0 };
}

/** Auth endpoints get an additional per-identity bucket (targeted brute force). */
export function checkAuthIdentityLimit(identity: string): boolean {
  return checkRateLimit("auth", `id:${identity.toLowerCase()}`, 10).allowed;
}

export function kindForRequest(req: NextRequest): Kind {
  const path = new URL(req.url).pathname;
  if (path.includes("/auth/")) {
    // The CSRF bootstrap is a prerequisite for every flow; treat it as a read.
    if (path.endsWith("/auth/csrf")) return "read";
    return "auth";
  }
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return "read";
  return "mutating";
}
