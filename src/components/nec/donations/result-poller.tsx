"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/client/api";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { formatMoney } from "@/lib/money";

interface Status {
  authority: string; amountToman: number; txStatus: string; donationNo: string;
  donationStatus: string; receiptNo: string | null; referenceNo: string | null;
}

/**
 * The result page polls SERVER state — the gateway's or the browser's claim is
 * never trusted (owner STAGE 3 §4).
 */
export function ResultPoller({ authority, initialState }: { authority: string; initialState: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const s = await apiFetch<Status>(`/api/v1/public/donations/status/${authority}`);
        if (!cancelled) {
          setStatus(s);
          if (s.txStatus === "success" && s.donationStatus === "verified") return;
        }
      } catch {
        /* keep polling */
      }
      if (!cancelled) {
        setTries((t) => t + 1);
        if (tries < 9) setTimeout(poll, 2500);
      }
    };
    poll();
    return () => {
      cancelled = true;
    };
  }, [authority]);

  const verified = status?.txStatus === "success" && status?.donationStatus === "verified";
  const failed = status && ["failed", "expired"].includes(status.txStatus);
  const rejected = initialState === "rejected" && !verified;

  return (
    <div className="mt-5 space-y-3">
      {verified ? (
        <>
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
          <p className="font-bold text-emerald-700">پرداخت شما تأیید شد — سپاس از حمایت شما</p>
          {status && (
            <div className="rounded-xl bg-muted/60 p-3 text-xs">
              <p>شماره کمک: <span className="ltr-iso">{status.donationNo}</span></p>
              <p>مبلغ: <span className="ltr-iso">{formatMoney(status.amountToman)}</span></p>
              {status.receiptNo && <p>شماره رسید: <span className="ltr-iso">{status.receiptNo}</span></p>}
              {status.referenceNo && <p>شماره پیگیری درگاه: <span className="ltr-iso">{status.referenceNo}</span></p>}
            </div>
          )}
        </>
      ) : failed ? (
        <>
          <XCircle className="mx-auto h-14 w-14 text-red-500" />
          <p className="font-bold text-red-600">پرداخت ناموفق بود</p>
          <p className="text-xs text-muted-foreground">در صورت کسر وجه، مبلغ حداکثر تا ۷۲ ساعت به حساب شما بازمی‌گردد.</p>
        </>
      ) : rejected ? (
        <>
          <XCircle className="mx-auto h-14 w-14 text-red-500" />
          <p className="font-bold text-red-600">بازگشت درگاه معتبر نبود</p>
          <p className="text-xs text-muted-foreground">در صورت کسر وجه با پشتیبانی تماس بگیرید.</p>
        </>
      ) : (
        <>
          <Loader2 className="mx-auto h-14 w-14 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">در حال دریافت نتیجه از سرور… (وضعیت واقعی از درگاه)</p>
        </>
      )}
    </div>
  );
}
