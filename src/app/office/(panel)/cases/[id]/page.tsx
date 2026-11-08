import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { CaseDetailPanel } from "@/components/nec/cases/case-detail-panel";

export const metadata: Metadata = { title: "پرونده حمایتی" };

export default async function CaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/cases/${id}`, "case.view");
  return (
    <CaseDetailPanel
      caseId={id}
      can={{
        update: actor.permissions.has("case.update"),
        assign: actor.permissions.has("case.assign"),
        approve: actor.permissions.has("case.approve"),
        close: actor.permissions.has("case.close"),
        assess: actor.permissions.has("case.assess"),
        propose: actor.permissions.has("assistance.propose"),
        assistanceApprove: actor.permissions.has("assistance.approve"),
        uploadDoc: actor.permissions.has("case.update"),
        viewDoc: actor.permissions.has("case.view"),
      }}
    />
  );
}
