import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { importStatement, listStatementLines, listImports } from "@/modules/finance/banks.service";
import { statementImportSchema, zodIssues } from "@/modules/finance/validators";

type Ctx = { params: { id: string } };

/** Statement import + per-bank lines — import `finance.bank.manage`, read `ledger.view`. */
export const GET = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "ledger.view");
  const sp = new URL(req.url).searchParams;
  const [lines, imports] = await Promise.all([
    listStatementLines(id, sp.get("status") ?? undefined, sp.get("importId") ?? undefined),
    listImports(id),
  ]);
  return ok({ lines, imports }, req);
});

export const POST = route(async (req, ctx: Ctx) => {
  assertCsrf(req);
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.bank.manage");
  const parsed = statementImportSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await importStatement(id, parsed.data, { userId: actor.userId }, { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) });
  return ok(row, req, { status: 201 });
});
