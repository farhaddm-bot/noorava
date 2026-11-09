import { ok, route } from "@/lib/http";
import { donationStatusByAuthority } from "@/modules/donations/donations.service";

/** Server-truth payment status for BOTH subjects (donation / order). */
export const GET = route(async (req, ctx) => {
  const { authority } = (await ctx.params) as { authority: string };
  return ok(await donationStatusByAuthority(authority), req);
});
