"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch, ensureCsrf } from "@/lib/client/api";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { LogOut, UserRound } from "lucide-react";

export function PublicUserMenu({ nameFa }: { nameFa: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function logout() {
    setPending(true);
    try {
      await ensureCsrf();
      await apiFetch("/api/v1/auth/logout?portal=public", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-secondary text-xs font-bold text-primary">
            {nameFa.trim().charAt(0)}
          </span>
          <span className="hidden text-sm md:inline">{nameFa}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel className="text-xs">{nameFa}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <LinkItem href="/account/profile" icon={<UserRound className="h-4 w-4" />} label="پروفایل" />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={logout} disabled={pending} className="text-destructive">
          <LogOut className="h-4 w-4" /> خروج
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function LinkItem({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <a href={href} className="flex w-full items-center gap-2">
      {icon}
      {label}
    </a>
  );
}
