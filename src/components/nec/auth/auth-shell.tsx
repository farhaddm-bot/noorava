import { BrandMark } from "@/components/nec/brand";

/** Centered auth shell shared by login/register/reset pages. */
export function AuthShell({
  title,
  subtitle,
  children,
  maxWidth = "max-w-md",
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-brand-surface px-4 py-10">
      <div className={`w-full ${maxWidth}`}>
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <BrandMark />
          <h1 className="mt-2 text-xl font-extrabold text-foreground">{title}</h1>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="rounded-2xl border bg-card p-6 shadow-sm">{children}</div>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          موسسه خیریه نور احسان فاطمی — سامانه مدیریت و عملیات
        </p>
      </div>
    </main>
  );
}
