import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody } from "@/components/ui/card";
import { SelectInput, TextInput } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { useCustomers } from "@/features/customers/useCustomers";
import type { OverdueBucket } from "@/features/receivables/api";
import { useOverdue } from "@/features/receivables/useReceivables";
import { formatDateIn } from "@/lib/dates";
import { formatInr } from "@/lib/money";

const BUCKETS: { value: "" | OverdueBucket; label: string }[] = [
  { value: "", label: "Any days late" },
  { value: "1_30", label: "1–30 days late" },
  { value: "31_60", label: "31–60 days late" },
  { value: "61_90", label: "61–90 days late" },
  { value: "90_plus", label: "90+ days late" },
];

function lateTone(days: number): string {
  if (days > 90) return "bg-red-100 text-red-900";
  if (days > 30) return "bg-red-50 text-red-800";
  return "bg-amber-50 text-amber-900";
}

export function OverduePage() {
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [customerId, setCustomerId] = useState(() => searchParams.get("customer") ?? "");
  const [bucket, setBucket] = useState<"" | OverdueBucket>(
    () => (searchParams.get("bucket") as OverdueBucket | null) ?? "",
  );
  const customers = useCustomers("", false);
  const overdue = useOverdue({
    customerId: customerId || undefined,
    bucket: bucket || undefined,
    query,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overdue"
        description="Unpaid invoices past their due date, most days late first. Dates use India time."
      />

      {overdue.data && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardBody>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Overdue (filtered)
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-red-800">
                {formatInr(overdue.data.total_overdue_inr)}
              </p>
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Overdue invoices
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                {overdue.data.total}
              </p>
              <p className="mt-0.5 text-xs text-muted">As of {formatDateIn(overdue.data.as_of)}</p>
            </CardBody>
          </Card>
        </div>
      )}

      <Card>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-[200px] flex-1">
              <label htmlFor="od-filter-text" className="sr-only">
                Search overdue invoices
              </label>
              <TextInput
                id="od-filter-text"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search invoice number or customer…"
              />
            </div>
            <div className="w-full sm:w-56">
              <label htmlFor="od-filter-customer" className="sr-only">
                Filter by customer
              </label>
              <SelectInput
                id="od-filter-customer"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">All customers</option>
                {(customers.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectInput>
            </div>
            <div className="w-full sm:w-48">
              <label htmlFor="od-filter-bucket" className="sr-only">
                Filter by days late
              </label>
              <SelectInput
                id="od-filter-bucket"
                value={bucket}
                onChange={(e) => setBucket(e.target.value as "" | OverdueBucket)}
              >
                {BUCKETS.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </SelectInput>
            </div>
          </div>

          {overdue.isPending && <p className="text-sm text-muted">Loading overdue invoices…</p>}
          {overdue.isError && (
            <Alert variant="error">Could not load overdue invoices. Try refreshing.</Alert>
          )}
          {overdue.data && overdue.data.items.length === 0 && (
            <p className="rounded-2xl border border-dashed border-slate-300/80 bg-white/55 px-4 py-8 text-center text-sm text-muted">
              Nothing overdue here. Every invoice is paid or not yet due.
            </p>
          )}
          {overdue.data && overdue.data.items.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-2">Customer</th>
                    <th className="py-2">Invoice</th>
                    <th className="py-2">Due</th>
                    <th className="py-2">Late</th>
                    <th className="py-2 text-right">Still owed</th>
                  </tr>
                </thead>
                <tbody>
                  {overdue.data.items.map((inv) => (
                    <tr key={inv.id} className="border-t border-slate-200/60 transition-colors hover:bg-blue-50/40">
                      <td className="py-2.5">
                        <Link to={`/customers/${inv.customer_id}`} className="text-ink hover:underline">
                          {inv.customer_name}
                        </Link>
                      </td>
                      <td className="py-2.5">
                        <Link to={`/invoices/${inv.id}`} className="font-medium text-brand hover:underline">
                          {inv.invoice_number}
                        </Link>
                        {inv.part_paid && <span className="ml-2 text-xs text-muted">part paid</span>}
                      </td>
                      <td className="py-2.5 tabular-nums">{formatDateIn(inv.due_date)}</td>
                      <td className="py-2.5">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${lateTone(inv.days_late)}`}>
                          {inv.days_late} {inv.days_late === 1 ? "day" : "days"}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-semibold tabular-nums">
                        {formatInr(inv.balance_inr)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
