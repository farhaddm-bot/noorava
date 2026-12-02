"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toFaDigits } from "@/lib/jalali";
import type { StatCard as StatCardType } from "@/modules/identity/stats.service";

/** Dashboard KPI card v2 (glass-neon) — live values from real queries; pending modules labeled. */
export function StatCardView({ card }: { card: StatCardType }) {
  const body = (
    <Card
      className={`glass-kpi h-full transition-shadow ${card.link && card.status === "live" ? "hover:shadow-lg" : ""} ${
        card.status === "pending" ? "border-dashed" : ""
      }`}
    >
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[13px] font-medium text-muted-foreground">{card.labelFa}</p>
          {card.status === "pending" ? (
            <Badge variant="outline" className="text-[10px] text-muted-foreground">
              مرحله {toFaDigits(card.hintFa?.match(/مرحله (\S+)/)?.[1] ?? "")}
            </Badge>
          ) : null}
        </div>
        <p className={`mt-2 text-2xl font-extrabold ${card.status === "pending" ? "text-muted-foreground/50" : "neon-text"} ltr-iso text-start`}>
          {toFaDigits(card.value.toLocaleString("en-US"))}
        </p>
        {card.status === "pending" && (
          <p className="mt-1 text-[11px] text-muted-foreground">{card.hintFa}</p>
        )}
      </CardContent>
    </Card>
  );
  if (card.link && card.status === "live") {
    return (
      <a href={card.link} className="block h-full">
        {body}
      </a>
    );
  }
  return body;
}
