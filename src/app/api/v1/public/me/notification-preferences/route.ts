import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { NOTIFICATION_KINDS } from "@/modules/donations/notify.service";
import { notificationPrefsSchema, zodIssues } from "@/modules/donations/validators";

const DEFAULTS: Record<string, { in_app: boolean; sms: boolean; email: boolean }> = {
  donation_success: { in_app: true, sms: true, email: true },
  donation_failed: { in_app: true, sms: true, email: true },
  recurring_charge_success: { in_app: true, sms: false, email: true },
  recurring_charge_failed: { in_app: true, sms: true, email: true },
  recurring_paused: { in_app: true, sms: true, email: true },
  campaign_progress: { in_app: true, sms: false, email: true },
  campaign_completed: { in_app: true, sms: false, email: true },
  case_funding_milestone: { in_app: true, sms: false, email: true },
  sponsorship_milestone: { in_app: true, sms: false, email: true },
  refund_update: { in_app: true, sms: true, email: true },
};

/** Own notification preference matrix (donor/sponsor portal). */
export const GET = route(async (req) => {
  const actor = await getActor("public");
  if (!actor) throw errors.unauthenticated();
  const row = await db.donorNotificationPreference.findUnique({ where: { userId: actor.userId } });
  return ok({ kinds: NOTIFICATION_KINDS, defaults: DEFAULTS, current: row?.prefsJson ? JSON.parse(row.prefsJson) : null }, req);
});

export const PATCH = route(async (req) => {
  assertCsrf(req);
  const actor = await getActor("public");
  if (!actor) throw errors.unauthenticated();
  const parsed = notificationPrefsSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  // merge onto defaults, restricted to known kinds
  const row = await db.donorNotificationPreference.findUnique({ where: { userId: actor.userId } });
  const current = row?.prefsJson ? (JSON.parse(row.prefsJson) as Record<string, unknown>) : {};
  const next: Record<string, { in_app?: boolean; sms?: boolean; email?: boolean }> = {};
  for (const kind of NOTIFICATION_KINDS) {
    next[kind] = { ...DEFAULTS[kind], ...(current[kind] as object), ...(parsed.data.prefs[kind] ?? {}) };
  }
  await db.donorNotificationPreference.upsert({
    where: { userId: actor.userId },
    create: { userId: actor.userId, prefsJson: JSON.stringify(next) },
    update: { prefsJson: JSON.stringify(next) },
  });
  return ok({ saved: true, prefs: next }, req);
});
