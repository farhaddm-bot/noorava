import { requireActorPage } from "@/lib/auth/guards";
import { OfficeSidebar, MobileNavButton } from "@/components/nec/office/sidebar";
import { OfficeTopbar } from "@/components/nec/office/topbar";
import { breadcrumbsFor } from "@/components/nec/office/nav-config";

/**
 * Office shell layout v2.0.0 — glass-neon edition. RTL sidebar (264px), topbar
 * with breadcrumbs + global search + notification center + user menu. The
 * layout guard redirects to /office/login without a valid office session; each
 * page still re-verifies its own permission (menu visibility is cosmetic only
 * — SPEC §4). Visual layer only: .glass-canvas activates the glass-neon token
 * set from globals.css; no guard, permission, or data behavior is changed.
 */
export default async function OfficePanelLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActorPage("office", "/office");
  const breadcrumbs = breadcrumbsFor("/");
  const roleNames = actor.roles.map((r) => r.nameFa).join(" · ");
  const sidebarActor = { roles: actor.roles, permissions: [...actor.permissions] };
  return (
    <div className="glass-canvas min-h-screen text-office">
      <OfficeSidebar actor={sidebarActor} />
      <div className="flex min-h-screen flex-col lg:ps-64">
        <OfficeTopbar
          nameFa={actor.displayNameFa}
          roleNames={roleNames || "کارمند"}
          breadcrumbs={breadcrumbs}
          mobileNav={<MobileNavButton actor={sidebarActor} />}
        />
        <main className="flex-1 px-4 py-6 lg:px-6">{children}</main>
        <footer className="border-t px-6 py-3 text-center text-[11px] text-muted-foreground">
          پنل سازمانی — موسسه خیریه نور احسان فاطمی · همه دسترسی‌ها در سجل حسابرسی ثبت می‌شود
        </footer>
      </div>
    </div>
  );
}
