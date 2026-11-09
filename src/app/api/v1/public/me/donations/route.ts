import { ok, route } from "@/lib/http";
import { getActor, hasPermission } from "@/lib/auth/rbac";
import { errors, AppError } from "@/lib/errors";
import { db } from "@/lib/db";
import { donorPortalPayload } from "@/modules/donations/donors.service";

/** Donor portal — own totals, donations, receipts, plans, supported targets. */
export const GET = route(async (req) => {
  const actor = await getActor("public");
  if (!actor) throw errors.unauthenticated();
  // BENEFICIARY/CUSTOMER sessions have no donation.own.view — portal isolation.
  if (!hasPermission(actor, "donation.own.view")) {
    throw new AppError("PERMISSION_DENIED", "donation.own.view required", "حساب شما دسترسی به کمک‌های مالی ندارد.");
  }
  const user = await db.user.findUnique({
    where: { id: actor.userId },
    select: { personId: true },
  });
  return ok(await donorPortalPayload(actor.userId, user?.personId ?? null), req);
});
