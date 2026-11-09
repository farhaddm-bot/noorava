import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { PersonProfilePanel } from "@/components/nec/people/person-profile-panel";

export const metadata: Metadata = { title: "پرونده شخص" };

export default async function PersonDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/people/${id}`, "person.view");
  return (
    <PersonProfilePanel
      personId={id}
      can={{ update: actor.permissions.has("person.update"), merge: actor.permissions.has("person.merge") }}
    />
  );
}
