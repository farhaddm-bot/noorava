import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { CreateCaseForm } from "@/components/nec/cases/create-case-form";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "پرونده جدید" };

export default async function NewCasePage() {
  await requirePermissionPage("office", "/office/cases/new", "case.create");
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-xl font-extrabold">ثبت پرونده حمایتی</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <CreateCaseForm />
      </Suspense>
    </div>
  );
}
