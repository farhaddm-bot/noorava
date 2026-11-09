"use client";

/**
 * Content console (STAGE 6 §5) — pages/articles/news/success stories with the
 * 6-step workflow and SoD, FAQs, banners, testimonials and navigation menus.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { formatJalali } from "@/lib/jalali";

interface Page {
  id: string; slug: string; kind: string; titleFa: string; status: string;
  pinned: boolean; publishedAt: string | null; version: number;
  author?: { displayNameFa: string } | null;
  scheduledPublishAt: string | null;
}
interface Faq { id: string; questionFa: string; answerFa: string; category: string | null; sortOrder: number; isActive: boolean }
interface Banner { id: string; titleFa: string; placement: string; isActive: boolean; imagePath: string }
interface Testimonial { id: string; authorNameFa: string; bodyFa: string; status: string; rating: number }
interface MenuItem { id: string; labelFa: string; href: string; sortOrder: number; isActive: boolean }
interface Menu { id: string; key: string; titleFa: string; isActive: boolean; items: MenuItem[] }

type Tab = "pages" | "faqs" | "banners" | "testimonials" | "menus";
const TABS: Array<{ key: Tab; label: string }> = [
  { key: "pages", label: "صفحات و مطالب" },
  { key: "faqs", label: "پرسش‌های متداول" },
  { key: "banners", label: "بنرها" },
  { key: "testimonials", label: "نظرها" },
  { key: "menus", label: "منوها" },
];
const KIND_FA: Record<string, string> = { page: "صفحه", article: "مقاله", news: "خبر", success_story: "روایت موفقیت" };
const STATUS_FA: Record<string, string> = { draft: "پیش‌نویس", in_review: "در بررسی", approved: "تأییدشده", scheduled: "زمان‌بندی", published: "منتشرشده", archived: "بایگانی" };
/** Available workflow actions per status (server re-verifies SoD). */
const ACTIONS: Record<string, Array<{ to: string; label: string }>> = {
  draft: [{ to: "in_review", label: "ارسال برای بررسی" }, { to: "archived", label: "بایگانی" }],
  in_review: [{ to: "approved", label: "تأیید" }, { to: "draft", label: "بازگشت به پیش‌نویس" }],
  approved: [{ to: "published", label: "انتشار" }, { to: "scheduled", label: "زمان‌بندی انتشار" }, { to: "draft", label: "بازگشت" }],
  scheduled: [{ to: "published", label: "انتشار فوری" }, { to: "draft", label: "بازگشت" }],
  published: [{ to: "archived", label: "بایگانی" }],
};

export function ContentConsole({ perms }: { perms: { create: boolean; update: boolean; review: boolean; publish: boolean; archive: boolean; faq: boolean; banner: boolean; testimonial: boolean; menu: boolean; sweep: boolean } }) {
  const [tab, setTab] = useState<Tab>("pages");
  const [pages, setPages] = useState<Page[]>([]);
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [menus, setMenus] = useState<Menu[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [pageForm, setPageForm] = useState({ kind: "article", titleFa: "", excerptFa: "", bodyFa: "", scheduledPublishAt: "" });
  const [faqForm, setFaqForm] = useState({ questionFa: "", answerFa: "", category: "" });

  const load = useCallback(() => {
    apiFetch<Page[]>("/api/v1/office/cms/pages").then((d) => setPages(d ?? [])).catch(() => setPages([]));
    apiFetch<Faq[]>("/api/v1/office/cms/faqs").then((d) => setFaqs(d ?? [])).catch(() => setFaqs([]));
    apiFetch<Banner[]>("/api/v1/office/cms/banners").then((d) => setBanners(d ?? [])).catch(() => setBanners([]));
    apiFetch<Testimonial[]>("/api/v1/office/cms/testimonials").then((d) => setTestimonials(d ?? [])).catch(() => setTestimonials([]));
    apiFetch<Menu[]>("/api/v1/office/cms/menus").then((d) => setMenus(d ?? [])).catch(() => setMenus([]));
  }, []);
  useEffect(load, [load]);

  const act = async (fn: () => Promise<unknown>, okMsg = "انجام شد.") => {
    setBusy(true); setMsg("");
    try { await fn(); setMsg(okMsg); load(); }
    catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${tab === t.key ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70"}`}>
            {t.label}
          </button>
        ))}
        {perms.sweep && tab === "pages" && (
          <Button size="sm" variant="outline" className="ms-auto" disabled={busy}
            onClick={() => act(() => apiFetch("/api/v1/office/cms/sweep", { method: "POST", body: {} }), "انتشار زمان‌بندی‌شده‌ها اجرا شد.")}>
            انتشار زمان‌بندی‌شده‌ها
          </Button>
        )}
      </div>
      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}

      {tab === "pages" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="text-sm">صفحات و مطالب — گردش کار: پیش‌نویس ← بررسی ← تأیید ← زمان‌بندی ← انتشار ← بایگانی</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {pages.map((p) => (
                <div key={p.id} className="rounded-lg border p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{p.titleFa}</span>
                    <span className="ltr-iso text-muted-foreground">/{p.slug}</span>
                    <Badge variant="secondary">{KIND_FA[p.kind] ?? p.kind}</Badge>
                    <Badge variant={p.status === "published" ? "default" : p.status === "archived" ? "outline" : "secondary"}>{STATUS_FA[p.status] ?? p.status}</Badge>
                    {p.pinned && <Badge variant="outline">پین‌شده</Badge>}
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    نویسنده: {p.author?.displayNameFa ?? "—"} · نسخه: <span className="ltr-iso">v{p.version}</span>
                    {p.publishedAt ? ` · انتشار: ${formatJalali(p.publishedAt)}` : p.scheduledPublishAt ? ` · زمان‌بندی: ${formatJalali(p.scheduledPublishAt)}` : ""}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(ACTIONS[p.status] ?? []).filter((a) =>
                      (a.to === "in_review" && perms.update) || (a.to === "approved" && perms.review) ||
                      (a.to === "published" && perms.publish) || (a.to === "scheduled" && perms.publish) ||
                      (a.to === "archived" && perms.archive) || (a.to === "draft" && perms.update)
                    ).map((a) => (
                      <Button key={a.to} size="sm" variant="outline" disabled={busy}
                        onClick={() => act(() => apiFetch(`/api/v1/office/cms/pages/${p.id}/transition`, { method: "POST", body: { toStatus: a.to } }))}>
                        {a.label}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
              {pages.length === 0 && <p className="py-3 text-xs text-muted-foreground">محتوایی ثبت نشده است.</p>}
            </CardContent>
          </Card>
          {perms.create && (
            <Card>
              <CardHeader><CardTitle className="text-sm">مطلب جدید</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <select className="w-full rounded-md border bg-background px-2 py-2 text-xs" value={pageForm.kind} onChange={(e) => setPageForm({ ...pageForm, kind: e.target.value })}>
                  {Object.entries(KIND_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <Input placeholder="عنوان" value={pageForm.titleFa} onChange={(e) => setPageForm({ ...pageForm, titleFa: e.target.value })} />
                <Input placeholder="خلاصه" value={pageForm.excerptFa} onChange={(e) => setPageForm({ ...pageForm, excerptFa: e.target.value })} />
                <textarea className="min-h-32 w-full rounded-md border bg-background px-2 py-2 text-xs" placeholder="متن" value={pageForm.bodyFa} onChange={(e) => setPageForm({ ...pageForm, bodyFa: e.target.value })} />
                <Button disabled={busy || !pageForm.titleFa || !pageForm.bodyFa} className="w-full"
                  onClick={() => act(async () => {
                    await apiFetch("/api/v1/office/cms/pages", { method: "POST", body: pageForm });
                    setPageForm({ kind: "article", titleFa: "", excerptFa: "", bodyFa: "", scheduledPublishAt: "" });
                  }, "پیش‌نویس ایجاد شد.")}>
                  ایجاد پیش‌نویس
                </Button>
                <p className="text-[10px] text-muted-foreground">نویسنده نمی‌تواند همان مطلب را تأیید یا منتشر کند (تفکیک وظایف).</p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "faqs" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="text-sm">پرسش‌های متداول</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {faqs.map((f) => (
                <div key={f.id} className="rounded-lg border p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <p className="font-bold">{f.questionFa}</p>
                    {perms.faq && (
                      <Button size="sm" variant="ghost" disabled={busy}
                        onClick={() => act(() => apiFetch(`/api/v1/office/cms/faqs?id=${f.id}`, { method: "DELETE" }), "حذف شد.")}>حذف</Button>
                    )}
                  </div>
                  <p className="mt-1 text-muted-foreground">{f.answerFa}</p>
                  {f.category && <Badge variant="outline" className="mt-1">{f.category}</Badge>}
                </div>
              ))}
              {faqs.length === 0 && <p className="py-3 text-xs text-muted-foreground">پرسشی ثبت نشده است.</p>}
            </CardContent>
          </Card>
          {perms.faq && (
            <Card>
              <CardHeader><CardTitle className="text-sm">پرسش جدید</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <Input placeholder="پرسش" value={faqForm.questionFa} onChange={(e) => setFaqForm({ ...faqForm, questionFa: e.target.value })} />
                <textarea className="min-h-24 w-full rounded-md border bg-background px-2 py-2 text-xs" placeholder="پاسخ" value={faqForm.answerFa} onChange={(e) => setFaqForm({ ...faqForm, answerFa: e.target.value })} />
                <Input placeholder="دسته (اختیاری)" value={faqForm.category} onChange={(e) => setFaqForm({ ...faqForm, category: e.target.value })} />
                <Button disabled={busy || !faqForm.questionFa || !faqForm.answerFa} className="w-full"
                  onClick={() => act(async () => {
                    await apiFetch("/api/v1/office/cms/faqs", { method: "POST", body: faqForm });
                    setFaqForm({ questionFa: "", answerFa: "", category: "" });
                  }, "ثبت شد.")}>ثبت</Button>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "banners" && (
        <Card>
          <CardHeader><CardTitle className="text-sm">بنرهای عمومی</CardTitle></CardHeader>
          <CardContent>
            <table className="w-full text-right text-xs">
              <thead><tr className="text-muted-foreground"><th className="py-1">عنوان</th><th>جایگاه</th><th>تصویر</th><th>وضعیت</th></tr></thead>
              <tbody>
                {banners.map((b) => (
                  <tr key={b.id} className="border-t">
                    <td className="py-1.5 font-bold">{b.titleFa}</td>
                    <td>{b.placement}</td>
                    <td className="ltr-iso max-w-40 truncate">{b.imagePath}</td>
                    <td><Badge variant={b.isActive ? "default" : "secondary"}>{b.isActive ? "فعال" : "خاموش"}</Badge></td>
                  </tr>
                ))}
                {banners.length === 0 && <tr><td colSpan={4} className="py-3 text-muted-foreground">بنری ثبت نشده است.</td></tr>}
              </tbody>
            </table>
            <p className="mt-2 text-[10px] text-muted-foreground">بارگذاری تصویر بنر از بخش رسانه‌ها انجام می‌شود؛ سپس مسیر فایل در بنر ثبت گردد.</p>
          </CardContent>
        </Card>
      )}

      {tab === "testimonials" && (
        <Card>
          <CardHeader><CardTitle className="text-sm">نظرهای مردم (مدیریت انتشار)</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {testimonials.map((t) => (
              <div key={t.id} className="rounded-lg border p-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{t.authorNameFa}</span>
                  <Badge variant={t.status === "published" ? "default" : "secondary"}>{t.status === "pending" ? "در انتظار" : t.status === "published" ? "منتشرشده" : t.status === "approved" ? "تأییدشده" : "رد‌شده"}</Badge>
                  <span className="ltr-iso">{"★".repeat(t.rating)}</span>
                </div>
                <p className="mt-1 text-muted-foreground">{t.bodyFa}</p>
                {perms.testimonial && t.status !== "published" && (
                  <div className="mt-2 flex gap-1">
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => apiFetch("/api/v1/office/cms/testimonials", { method: "POST", body: { id: t.id, status: "published" } }))}>انتشار</Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(() => apiFetch("/api/v1/office/cms/testimonials", { method: "POST", body: { id: t.id, status: "rejected" } }))}>رد</Button>
                  </div>
                )}
              </div>
            ))}
            {testimonials.length === 0 && <p className="py-3 text-xs text-muted-foreground">نظری ثبت نشده است.</p>}
          </CardContent>
        </Card>
      )}

      {tab === "menus" && (
        <Card>
          <CardHeader><CardTitle className="text-sm">منوهای عمومی سایت</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {menus.map((m) => (
              <div key={m.id} className="rounded-lg border p-3">
                <p className="text-xs font-bold">{m.titleFa} <span className="ltr-iso text-muted-foreground">({m.key})</span></p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {m.items.map((it) => (
                    <div key={it.id} className="flex items-center gap-1 rounded-lg bg-muted/40 px-2 py-1 text-xs">
                      <span className="font-bold">{it.labelFa}</span>
                      <span className="ltr-iso text-muted-foreground">{it.href}</span>
                      {perms.menu && (
                        <button className="text-red-700" disabled={busy}
                          onClick={() => act(() => apiFetch(`/api/v1/office/cms/menus?id=${it.id}`, { method: "DELETE" }), "حذف شد.")}>×</button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {menus.length === 0 && <p className="py-3 text-xs text-muted-foreground">منویی ثبت نشده است.</p>}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
