/**
 * Global search (Stage 1) — unified results across permitted domains only.
 * Results are strictly filtered by the actor's permissions; P2/P3 fields are
 * never returned (SECURITY §5).
 */
import { db } from "@/lib/db";
import type { Actor } from "@/lib/auth/rbac";
import { hasPermission } from "@/lib/auth/rbac";

export interface SearchHit {
  group: string; // Persian group label
  title: string;
  subtitle?: string;
  link: string;
}

export async function globalOfficeSearch(actor: Actor, q: string): Promise<SearchHit[]> {
  const hits: SearchHit[] = [];
  const like = q.trim();

  if (hasPermission(actor, "user.view")) {
    const users = await db.user.findMany({
      where: {
        deletedAt: null,
        OR: [{ displayNameFa: { contains: like } }, { email: { contains: like.toLowerCase() } }, { phone: { contains: like } }],
      },
      take: 5,
      include: { staffMembership: { include: { department: true } } },
    });
    for (const u of users) {
      hits.push({
        group: "کاربران",
        title: u.displayNameFa,
        subtitle: u.staffMembership ? `کارمند ${u.staffMembership.employeeNo}` : (u.email ?? undefined),
        link: `/office/users/${u.id}`,
      });
    }
  }

  if (hasPermission(actor, "audit.view")) {
    const audits = await db.auditLog.findMany({
      where: { OR: [{ action: { contains: like } }, { entityType: { contains: like } }] },
      orderBy: { at: "desc" },
      take: 5,
    });
    for (const a of audits) {
      hits.push({
        group: "سجل حسابرسی",
        title: a.action,
        subtitle: a.entityType,
        link: `/office/audit?q=${encodeURIComponent(a.action)}`,
      });
    }
  }

  if (hasPermission(actor, "org.view")) {
    const depts = await db.department.findMany({
      where: { deletedAt: null, OR: [{ nameFa: { contains: like } }, { code: { contains: like.toUpperCase() } }] },
      take: 5,
    });
    for (const d of depts) {
      hits.push({ group: "سازمان", title: d.nameFa, subtitle: d.code, link: "/office/users" });
    }
  }

  // Domain modules arriving in later stages are naturally absent here: search
  // grows with the permission registry (cases, donations, products...).
  return hits;
}
