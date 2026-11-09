import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { handlePaymentCallback } from "@/modules/donations/donations.service";
import { SANDBOX_GATEWAY, gatewayEnabled, newReferenceNo, signCallback, type CallbackParams } from "@/modules/donations/gateway";
import { z } from "zod";

const bodySchema = z.object({ outcome: z.enum(["success", "failure"]) });

/**
 * Sandbox harness — the hosted payment page ( Bamd Afarandegan mock ) posts the
 * customer's choice here. The route behaves exactly like a real PSP's server:
 * it signs the callback payload and runs the merchant's verification pipeline.
 * Only active while the sandbox gateway is enabled (D-018, documented test mode).
 */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  if (!(await gatewayEnabled())) throw errors.business("Sandbox gateway disabled", "درگاه آزمایشی غیرفعال است.");
  const { authority } = (await ctx.params) as { authority: string };
  const tx = await db.paymentTransaction.findUnique({
    where: { authority },
    select: { gateway: true, status: true, amountToman: true, subjectType: true, order: { select: { orderNo: true } }, donation: { select: { donationNo: true } } },
  });
  if (!tx) throw errors.notFound("Transaction not found");
  if (tx.gateway !== SANDBOX_GATEWAY) throw errors.notFound("Transaction not found");
  if (!["initiated", "redirected"].includes(tx.status)) {
    throw errors.business("Transaction already finalized", "این تراکنش قبلاً نهایی شده است.");
  }
  const parsed = bodySchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload");

  const params: CallbackParams = {
    authority,
    status: parsed.data.outcome,
    referenceNo: newReferenceNo(),
    amount: tx.amountToman,
    ts: Date.now(),
  };
  const signature = signCallback(params);
  const result = await handlePaymentCallback(params, signature, {
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    requestId: req.headers.get("x-request-id") ?? "",
  });
  // Subject-aware redirect: shop orders land on their own result page.
  const redirect = result.subjectType === "order" && result.orderNo
    ? `/shop/orders/${encodeURIComponent(result.orderNo)}?paid=1`
    : `/donate/result?authority=${encodeURIComponent(authority)}`;
  return ok({ ...result, redirect }, req);
});
