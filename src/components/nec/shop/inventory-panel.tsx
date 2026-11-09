"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Plus, Search } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney, groupDigits } from "@/lib/money";

interface BalanceItem {
  id: string; sku: string; nameFa: string; kind: string; unit: string; unitCostToman: number; reorderPoint: number;
  onHand: number; reserved: number; available: number; low: boolean;
  balances: Array<{ warehouseId: string; qtyOnHand: number; warehouse: { nameFa: string; code: string } }>;
}
interface Movement { id: string; movementType: string; qty: number; balanceAfter: number; note: string | null; createdAt: string; item: { nameFa: string; sku: string } | null }
interface Warehouse { id: string; code: string; nameFa: string }

const MT_FA: Record<string, string> = {
  receipt: "رسید", issue: "حواله مصرف", transfer_in: "انتقال (ورود)", transfer_out: "انتقال (خروج)",
  adjustment: "اصلاحیه", sale: "فروش", sale_return: "برگشت فروش", production_consumption: "مصرف تولید", production_output: "تولید",
};

export function InventoryPanel({ perms }: { perms: { receipt: boolean; issue: boolean; adjust: boolean; transfer: boolean } }) {
  const [items, setItems] = useState<BalanceItem[] | null>(null);
  const [movements, setMovements] = useState<Movement[] | null>(null);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [valuation, setValuation] = useState<{ totalToman: number } | null>(null);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [opOpen, setOpOpen] = useState(false);
  const [whForm, setWhForm] = useState({ code: "", nameFa: "", location: "" });
  const [opForm, setOpForm] = useState({ type: "receipt", warehouseId: "", targetWarehouseId: "", itemId: "", quantity: "1", unitCost: "", note: "" });

  const load = useCallback(() => {
    const params = new URLSearchParams({ pageSize: "100" });
    if (q.trim()) params.set("q", q.trim());
    fetch(`/api/v1/office/inventory/balances?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setItems(j?.data ?? [])).catch(() => setItems([]));
    fetch("/api/v1/office/inventory/movements?pageSize=30", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setMovements(j?.data ?? [])).catch(() => setMovements([]));
    fetch("/api/v1/office/inventory/warehouses", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setWarehouses(j?.data ?? [])).catch(() => undefined);
    fetch("/api/v1/office/inventory/valuation", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setValuation(j?.data ?? null)).catch(() => undefined);
  }, [q]);
  useEffect(load, [load]);

  const createWarehouse = async () => {
    setBusy(true); setMsg("");
    try {
      await apiFetch("/api/v1/office/inventory/warehouses", { method: "POST", body: whForm });
      setWhForm({ code: "", nameFa: "", location: "" });
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const submitOp = async () => {
    setBusy(true); setMsg("");
    try {
      await apiFetch("/api/v1/office/inventory/operations", { method: "POST", body: {
        type: opForm.type, warehouseId: opForm.warehouseId,
        targetWarehouseId: opForm.type === "transfer" ? opForm.targetWarehouseId : undefined,
        note: opForm.note || undefined,
        lines: [{ itemId: opForm.itemId, quantity: Number(opForm.quantity), unitCostToman: opForm.unitCost ? Number(opForm.unitCost) : undefined }],
      }});
      setOpOpen(false); setOpForm({ ...opForm, itemId: "", quantity: "1", unitCost: "", note: "" });
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const canOp = perms.receipt || perms.issue || perms.adjust || perms.transfer;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Card className="flex-1"><CardContent className="p-4">
          <p className="text-xs text-muted-foreground">ارزش موجودی انبار</p>
          <p className="text-lg font-extrabold">{valuation ? formatMoney(valuation.totalToman) : "…"}</p>
        </CardContent></Card>
        {canOp && (
          <Dialog open={opOpen} onOpenChange={setOpOpen}>
            <DialogTrigger asChild><Button><Plus className="me-1 h-4 w-4" /> عملیات انبار</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>عملیات انبار</DialogTitle></DialogHeader>
              <div className="space-y-3 text-sm">
                <Select value={opForm.type} onValueChange={(v) => setOpForm({ ...opForm, type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {perms.receipt && <SelectItem value="receipt">رسید کالا</SelectItem>}
                    {perms.issue && <SelectItem value="issue">حواله مصرف</SelectItem>}
                    {perms.adjust && <SelectItem value="adjustment">اصلاحیه موجودی</SelectItem>}
                    {perms.transfer && <SelectItem value="transfer">انتقال بین انبار</SelectItem>}
                  </SelectContent>
                </Select>
                <Select value={opForm.warehouseId} onValueChange={(v) => setOpForm({ ...opForm, warehouseId: v })}>
                  <SelectTrigger><SelectValue placeholder="انبار مبدأ…" /></SelectTrigger>
                  <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.nameFa}</SelectItem>)}</SelectContent>
                </Select>
                {opForm.type === "transfer" && (
                  <Select value={opForm.targetWarehouseId} onValueChange={(v) => setOpForm({ ...opForm, targetWarehouseId: v })}>
                    <SelectTrigger><SelectValue placeholder="انبار مقصد…" /></SelectTrigger>
                    <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.nameFa}</SelectItem>)}</SelectContent>
                  </Select>
                )}
                <Select value={opForm.itemId} onValueChange={(v) => setOpForm({ ...opForm, itemId: v })}>
                  <SelectTrigger><SelectValue placeholder="کالا…" /></SelectTrigger>
                  <SelectContent>{(items ?? []).map((i) => <SelectItem key={i.id} value={i.id}>{i.nameFa} ({i.sku})</SelectItem>)}</SelectContent>
                </Select>
                <div className="grid grid-cols-2 gap-2">
                  <Input placeholder="تعداد (+/-)" inputMode="numeric" value={opForm.quantity} onChange={(e) => setOpForm({ ...opForm, quantity: e.target.value })} />
                  <Input placeholder="بهای واحد (رسید)" inputMode="numeric" value={opForm.unitCost} onChange={(e) => setOpForm({ ...opForm, unitCost: e.target.value })} />
                </div>
                <Input placeholder="یادداشت" value={opForm.note} onChange={(e) => setOpForm({ ...opForm, note: e.target.value })} />
                {msg && <p className="text-destructive text-xs">{msg}</p>}
                <Button className="w-full" disabled={busy || !opForm.warehouseId || !opForm.itemId} onClick={submitOp}>ثبت عملیات</Button>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>
      {msg && !opOpen && <p className="text-destructive text-sm">{msg}</p>}

      <Tabs defaultValue="balances">
        <TabsList>
          <TabsTrigger value="balances">موجودی</TabsTrigger>
          <TabsTrigger value="movements">گردش کالا</TabsTrigger>
          <TabsTrigger value="warehouses">انبارها</TabsTrigger>
        </TabsList>

        <TabsContent value="balances">
          <Card>
            <CardContent className="border-b p-3">
              <div className="relative">
                <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input placeholder="جستجوی کالا…" value={q} onChange={(e) => setQ(e.target.value)} className="ps-9" />
              </div>
            </CardContent>
            <CardContent className="p-0">
              <table className="w-full text-[13px]">
                <thead><tr className="border-b bg-muted/40 text-muted-foreground">
                  <th className="p-3 text-start">کالا</th><th className="p-3 text-start">نوع</th>
                  <th className="p-3 text-start">موجودی</th><th className="p-3 text-start">رزرو</th>
                  <th className="p-3 text-start">قابل دسترس</th><th className="p-3 text-start">نقطه سفارش</th>
                  <th className="p-3 text-start">بهای میانگین</th>
                </tr></thead>
                <tbody>
                  {(items ?? []).map((i) => (
                    <tr key={i.id} className={`border-b last:border-0 ${i.low ? "bg-state-warning/5" : ""}`}>
                      <td className="p-3"><span className="font-medium">{i.nameFa}</span> <span className="ltr-iso text-xs text-muted-foreground">{i.sku}</span></td>
                      <td className="p-3 text-xs">{i.kind === "raw_material" ? "ماده اولیه" : "کالای ساخته‌شده"}</td>
                      <td className="p-3">{toFaDigits(i.onHand)}</td>
                      <td className="p-3 text-xs">{toFaDigits(i.reserved)}</td>
                      <td className="p-3 font-bold">{toFaDigits(i.available)}</td>
                      <td className="p-3 text-xs">{toFaDigits(i.reorderPoint)} {i.low && <Badge className="bg-state-warning/10 text-state-warning">کم</Badge>}</td>
                      <td className="p-3 ltr-iso text-xs">{groupDigits(i.unitCostToman)}</td>
                    </tr>
                  ))}
                  {items && items.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">کالایی یافت نشد.</td></tr>}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="movements">
          <Card><CardContent className="p-0">
            <table className="w-full text-[13px]">
              <thead><tr className="border-b bg-muted/40 text-muted-foreground">
                <th className="p-3 text-start">زمان</th><th className="p-3 text-start">کالا</th>
                <th className="p-3 text-start">نوع</th><th className="p-3 text-start">تغییر</th>
                <th className="p-3 text-start">مانده پس از</th><th className="p-3 text-start">یادداشت</th>
              </tr></thead>
              <tbody>
                {(movements ?? []).map((m) => (
                  <tr key={m.id} className="border-b last:border-0">
                    <td className="p-3 text-xs">{formatJalali(m.createdAt)}</td>
                    <td className="p-3 text-xs">{m.item?.nameFa ?? "—"}</td>
                    <td className="p-3 text-xs">{MT_FA[m.movementType] ?? m.movementType}</td>
                    <td className={`p-3 ltr-iso font-bold ${m.qty > 0 ? "text-state-success" : "text-destructive"}`}>{m.qty > 0 ? `+${m.qty}` : m.qty}</td>
                    <td className="p-3 ltr-iso">{m.balanceAfter}</td>
                    <td className="p-3 max-w-40 truncate text-xs text-muted-foreground">{m.note ?? "—"}</td>
                  </tr>
                ))}
                {movements && movements.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">گردشی ثبت نشده است.</td></tr>}
              </tbody>
            </table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="warehouses">
          <Card><CardContent className="space-y-3 p-4">
            {warehouses.map((w) => (
              <div key={w.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                <span className="font-medium">{w.nameFa}</span>
                <span className="ltr-iso text-xs text-muted-foreground">{w.code}</span>
              </div>
            ))}
            <div className="flex gap-2 border-t pt-3">
              <Input placeholder="کد (WH-…)" value={whForm.code} onChange={(e) => setWhForm({ ...whForm, code: e.target.value })} />
              <Input placeholder="نام انبار" value={whForm.nameFa} onChange={(e) => setWhForm({ ...whForm, nameFa: e.target.value })} />
              <Button disabled={busy || !whForm.code || !whForm.nameFa} onClick={createWarehouse}>افزودن</Button>
            </div>
          </CardContent></Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
