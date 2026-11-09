import Link from "next/link";

/** Shared brand mark (portal headers) — consistent with the public website. */
export function BrandMark({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 no-underline">
      { }
      <img
        src="/images/logo-emblem.png"
        alt="نشان موسسه خیریه نور احسان فاطمی"
        className="h-9 w-9 rounded-xl object-contain bg-white ring-1 ring-amber-400/50 shadow-sm"
        width={36}
        height={36}
      />
      {!compact && (
        <span className="leading-tight">
          <span className="block text-[15px] font-bold text-primary">خیریه نور احسان فاطمی</span>
          <span className="block text-[11px] text-muted-foreground">موسسه خیریه نور احسان فاطمی</span>
        </span>
      )}
    </Link>
  );
}
