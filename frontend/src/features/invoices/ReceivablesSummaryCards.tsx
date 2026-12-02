import { Card, CardBody } from "@/components/ui/card";
import { useReceivablesSummary } from "@/features/receivables/useReceivables";
import { formatInr } from "@/lib/money";

/** Owed / overdue / unapplied credit for the business, or one customer. */
export function ReceivablesSummaryCards({ customerId }: { customerId?: string }) {
  const summary = useReceivablesSummary(customerId);
  if (!summary.data) return null;
  const cards = [
    { label: "Still owed", value: summary.data.owed_inr, tone: "text-ink" },
    { label: "Overdue", value: summary.data.overdue_inr, tone: "text-red-800" },
    { label: "Unapplied credit", value: summary.data.credit_inr, tone: "text-emerald-800" },
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {cards.map((c) => (
        <Card key={c.label}>
          <CardBody>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">{c.label}</p>
            <p className={`mt-1 text-2xl font-semibold tabular-nums ${c.tone}`}>
              {formatInr(c.value)}
            </p>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}
