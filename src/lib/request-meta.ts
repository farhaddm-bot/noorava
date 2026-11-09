/**
 * RequestMeta builder shared by Stage 4 routes (identity, IP, correlation).
 */
import type { NextRequest } from "next/server";
import { getClientIp, getUserAgent } from "@/lib/http";
import type { RequestMeta } from "@/modules/identity/auth.service";

export function requestMeta(req: NextRequest): RequestMeta {
  return { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" };
}
