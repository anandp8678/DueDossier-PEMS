import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { SelectInput, TextInput } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { useCustomers } from "@/features/customers/useCustomers";
import type { Invoice, InvoiceStatusFilter } from "@/features/receivables/api";
import { StatusBadge } from "@/features/receivables/shared";
import { useInvoices } from "@/features/receivables/useReceivables";
import { formatDateIn } from "@/lib/dates";
import { formatInr } from "@/lib/money";
import { InvoiceFormModal } from "./InvoiceFormModal";
import { ReceivablesSummaryCards } from "./ReceivablesSummaryCards";

const STATUS_OPTIONS: { value: "" | InvoiceStatusFilter; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "open", label: "Still owed" },
  { value: "overdue", label: "Overdue" },
  { value: "part_paid", label: "Part paid" },
  { value: "not_due", label: "Not yet due" },
  { value: "paid", label: "Paid" },
];

export function InvoiceRow({ invoice, showCustomer = true }: { invoice: Invoice; showCustomer?: boolean }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <Link to={`/invoices/${invoice.id}`} className="font-medium text-brand hover:underline">
          {invoice.invoice_number}
        </Link>
        <p className="text-sm text-muted">
          {showCustomer && `${invoice.customer_name} · `}
          {formatDateIn(invoice.invoice_date)} · due {formatDateIn(invoice.due_date)}
        </p>
      </div>
      <div className="flex items-center gap-4 text-right">
        <StatusBadge invoice={invoice} />
        <div>
          <p className="font-semibold tabular-nums text-ink">{formatInr(invoice.balance_inr)}</p>
          <p className="text-xs text-muted tabular-nums">of {formatInr(invoice.total_inr)}</p>
        </div>
      </div>
    </li>
  );
}

export function InvoicesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [status, setStatus] = useState<"" | InvoiceStatusFilter>("");
  const [createOpen, setCreateOpen] = useState(() => searchParams.get("new") === "1");

  const customers = useCustomers("", false);
  const invoices = useInvoices({
    customerId: customerId || undefined,
    status: status || undefined,
    query,
  });

  function closeModal() {
    setCreateOpen(false);
    if (searchParams.get("new") === "1") {
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      setSearchParams(next, { replace: true });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices"
        description="Invoices you raised elsewhere, with what is still owed on each."
        primaryAction={
          <Button type="button" onClick={() => setCreateOpen(true)}>
            Record invoice
          </Button>
        }
      />

      <ReceivablesSummaryCards customerId={customerId || undefined} />

      <Card>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-[200px] flex-1">
              <label htmlFor="inv-filter-text" className="sr-only">
                Search invoices
              </label>
              <TextInput
                id="inv-filter-text"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search invoice number, customer or sale…"
              />
            </div>
            <div className="w-full sm:w-56">
              <label htmlFor="inv-filter-customer" className="sr-only">
                Filter by customer
              </label>
              <SelectInput
                id="inv-filter-customer"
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
            <div className="w-full sm:w-44">
              <label htmlFor="inv-filter-status" className="sr-only">
                Filter by status
              </label>
              <SelectInput
                id="inv-filter-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as "" | InvoiceStatusFilter)}
              >
                {STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </SelectInput>
            </div>
          </div>

          {invoices.isPending && <p className="text-sm text-muted">Loading invoices…</p>}
          {invoices.isError && <Alert variant="error">Could not load invoices. Try refreshing.</Alert>}
          {invoices.data && invoices.data.items.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300/80 bg-white/55 px-4 py-8 text-center">
              <p className="text-base font-medium text-ink">No matching invoices.</p>
              <p className="mt-1 text-sm text-muted">
                Record an invoice against a sale to start tracking what is owed.
              </p>
            </div>
          )}
          {invoices.data && invoices.data.items.length > 0 && (
            <>
              <ul className="divide-y divide-slate-200/60">
                {invoices.data.items.map((inv) => (
                  <InvoiceRow key={inv.id} invoice={inv} />
                ))}
              </ul>
              <p className="border-t border-slate-200/60 pt-3 text-sm text-muted">
                {invoices.data.total} invoices · {formatInr(invoices.data.total_balance_inr)} still
                owed on these
              </p>
            </>
          )}
        </CardBody>
      </Card>

      <InvoiceFormModal
        open={createOpen || searchParams.get("new") === "1"}
        onClose={closeModal}
        onCreated={(id) => navigate(`/invoices/${id}`)}
      />
    </div>
  );
}
