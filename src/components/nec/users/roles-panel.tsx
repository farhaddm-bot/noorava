"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { toFaDigits } from "@/lib/jalali";

interface RoleRow {
  id: string;
  code: string;
  nameFa: string;
  descriptionFa: string | null;
  portal: string;
  isSystem: boolean;
  permissionCount: number;
  permissions: string[];
  userCount: number;
}

/** Role catalog + permission inspection (read-only surface; role.manage editing lands later). */
export function RolesPanel() {
  const [roles, setRoles] = useState<RoleRow[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<RoleRow[]>("/api/v1/office/roles").then(setRoles).catch(() => setRoles([]));
  }, []);

  if (roles === null) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const office = roles.filter((r) => r.portal === "office");
  const publik = roles.filter((r) => r.portal === "public");

  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-3 font-bold">نقش‌های سازمانی ({toFaDigits(office.length)})</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {office.map((r) => (
            <RoleCard key={r.id} role={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />
          ))}
        </div>
      </section>
      <section>
        <h2 className="mb-3 font-bold">نقش‌های پرتال عمومی ({toFaDigits(publik.length)})</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {publik.map((r) => (
            <RoleCard key={r.id} role={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />
          ))}
        </div>
      </section>
    </div>
  );
}

function RoleCard({ role, open, onToggle }: { role: RoleRow; open: boolean; onToggle: () => void }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between text-sm">
          <span>{role.nameFa}</span>
          <span className="ltr-iso text-[10px] font-normal text-muted-foreground">{role.code}</span>
        </CardTitle>
        <CardDescription className="text-xs leading-relaxed">
          {role.descriptionFa}
          <span className="mt-1 flex items-center gap-1.5">
            <Badge variant="secondary" className="text-[10px] font-normal">{toFaDigits(role.permissionCount)} مجوز</Badge>
            <Badge variant="outline" className="text-[10px] font-normal">{toFaDigits(role.userCount)} کاربر</Badge>
            {role.isSystem && <Badge variant="outline" className="text-[10px] font-normal">سیستمی</Badge>}
          </span>
        </CardDescription>
      </CardHeader>
      <CardContent>
        <button onClick={onToggle} className="text-xs text-primary hover:underline">
          {open ? "بستن فهرست مجوزها" : "مشاهده مجوزها"}
        </button>
        {open && (
          <div className="mt-2 flex max-h-48 flex-wrap gap-1 overflow-y-auto rounded-lg bg-muted/40 p-2">
            {role.permissions.map((p) => (
              <code key={p} className="ltr-iso rounded bg-card px-1.5 py-0.5 text-[10px] shadow-sm">{p}</code>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
