import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { CreatePersonForm } from "@/components/nec/people/create-person-form";

export const metadata: Metadata = { title: "شخص جدید" };

export default async function NewPersonPage() {
  await requirePermissionPage("office", "/office/people/new", "person.create");
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-xl font-extrabold">ثبت شخص جدید</h1>
      <CreatePersonForm />
    </div>
  );
}
