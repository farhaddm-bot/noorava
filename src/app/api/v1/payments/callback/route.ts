import { NextResponse } from "next/server";
import { route, getClientIp, getUserAgent } from "@/lib/http";
import { handlePaymentCallback } from "@/modules/donations/donations.service";
import type { CallbackParams } from "@/modules/donations/gateway";

/**
 * Gateway → merchant callback (the ONLY verification path, D-018).
 * Validates the HMAC signature, applies the state transition idempotently,
 * then redirects the customer's browser to the result page. The result page
 * shows SERVER state — never the gateway's or the frontend's claim.
 */
export const GET = route(async (req) => {
  const sp = new URL(req.url).searchParams;
  const params: CallbackParams = {
    authority: sp.get("authority") ?? "",
    status: sp.get("status") === "success" ? "success" : "failure",
    referenceNo: sp.get("reference_no") ?? sp.get("ref") ?? "",
    amount: Number.parseInt(sp.get("amount") ?? "0", 10),
    ts: Number.parseInt(sp.get("ts") ?? "0", 10),
  };
  const signature = sp.get("sig") ?? "";
  const meta = { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" };
  try {
    const result = await handlePaymentCallback(params, signature, meta);
    const url = new URL("/donate/result", req.url);
    url.searchParams.set("authority", params.authority);
    url.searchParams.set("state", result.status);
    if (result.receiptNo) url.searchParams.set("receipt", result.receiptNo);
    return NextResponse.redirect(url, { status: 303 });
  } catch {
    const url = new URL("/donate/result", req.url);
    url.searchParams.set("authority", params.authority);
    url.searchParams.set("state", "rejected");
    return NextResponse.redirect(url, { status: 303 });
  }
});
