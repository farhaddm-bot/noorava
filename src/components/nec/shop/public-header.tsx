import Link from "next/link";

/** Shop header — mirrors the public site's visual language (teal strip + nav). */
export function PublicHeader() {
  return (
    <header className="sticky top-0 z-40">
      <div className="bg-teal-900 py-1.5 text-center text-xs text-teal-50/90">
        هر خرید شما، یک فرصت اشتغال برای همراهان نور است
      </div>
      <div className="border-b bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2">
            { }
            <img src="/logo.svg" alt="لوگو" className="h-9 w-9" />
            <span className="text-sm font-extrabold leading-5 text-teal-900">موسسه خیریه<br className="hidden sm:block" /> نور احسان فاطمی</span>
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/" className="text-muted-foreground hover:text-primary">بازگشت به سایت</Link>
            <Link href="/donate" className="text-muted-foreground hover:text-primary">کمک مالی</Link>
            <Link href="/shop" className="font-bold text-primary">فروشگاه دست‌ساز</Link>
            <Link href="/account" className="rounded-lg bg-teal-700 px-3 py-1.5 text-white hover:bg-teal-800">حساب کاربری</Link>
          </nav>
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="bg-teal-950 py-8 text-teal-50/85">
      <div className="mx-auto max-w-6xl px-4 text-center text-xs leading-6">
        <p className="font-bold text-teal-50">فروشگاه دست‌ساز همراهان نور</p>
        <p>هر محصول، یک پروندهٔ زندگی — درآمد فروش مستقیماً به سهم تولیدگر، هزینهٔ تولید و ادامهٔ فعالیت خیریه اختصاص می‌یابد.</p>
        <p className="mt-2">موسسه خیریه نور احسان فاطمی · تلفن: <span className="ltr-iso">09382212197</span></p>
      </div>
    </footer>
  );
}
