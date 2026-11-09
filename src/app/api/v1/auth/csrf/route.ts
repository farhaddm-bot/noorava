import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { config } from "@/lib/config";
import { route } from "@/lib/http";

/** Issues the CSRF double-submit cookie + token (call before any POST). */
export const GET = route(async (req) => {
  const token = randomUUID();
  const jar = await cookies();
  jar.set({
    name: config.session.csrfCookie,
    value: token,
    httpOnly: false, // double-submit: JS must echo it in X-CSRF-Token
    sameSite: "lax",
    secure: config.app.isProd,
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return NextResponse.json({ ok: true, data: { csrfToken: token }, meta: { requestId: req.headers.get("x-request-id") ?? "" } });
});
