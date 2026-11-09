import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { ProgramDetailPanel } from "@/components/nec/programs/program-detail-panel";

export const metadata: Metadata = { title: "جزئیات برنامه" };

export default async function ProgramDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/programs/${id}`, "program.view");
  return (
    <ProgramDetailPanel
      programId={id}
      perms={{
        manage: actor.permissions.has("program.manage"),
        enroll: actor.permissions.has("enrollment.manage"),
        outcome: actor.permissions.has("outcome.record"),
        certificate: actor.permissions.has("certificate.issue"),
      }}
    />
  );
}
