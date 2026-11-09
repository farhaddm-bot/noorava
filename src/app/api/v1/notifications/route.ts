import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { listNotifications, markRead, unreadCount } from "@/modules/identity/notifications.service";
import { markReadSchema, zodIssues } from "@/modules/identity/validators";
import type { Portal } from "@/lib/auth/session";

/** In-app notifications of the current session's user. */
export const GET = route(async (req) => {
  const url = new URL(req.url);
  const portal: Portal = url.searchParams.get("portal") === "office" ? "office" : "public";
  const actor = await getActor(portal);
  if (!actor) throw errors.unauthenticated();
  const onlyUnread = url.searchParams.get("unread") === "true";
  const [rows, unread] = await Promise.all([
    listNotifications(actor.userId, onlyUnread),
    unreadCount(actor.userId),
  ]);
  return ok({ items: rows, unread }, req);
});

/** Mark notifications read: { ids?: string[], all?: boolean }. */
export const PATCH = route(async (req) => {
  assertCsrf(req);
  const portal: Portal = new URL(req.url).searchParams.get("portal") === "office" ? "office" : "public";
  const actor = await getActor(portal);
  if (!actor) throw errors.unauthenticated();
  const parsed = markReadSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await markRead(actor.userId, parsed.data.ids ?? [], Boolean(parsed.data.all));
  return ok(result, req);
});
