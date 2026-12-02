import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { SelectInput, TextInput } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { useCustomers } from "@/features/customers/useCustomers";
import { formatInr } from "@/lib/money";
import { MSMED_INFORMATIONAL_NOTICE } from "@/lib/msmed";
import { type EditableTransactionShape, TransactionFormModal } from "./TransactionFormModal";
import { TransactionRowCard } from "./TransactionListSection";
import { useTransactions } from "./useTransactions";

export function TransactionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filterText, setFilterText] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [createOpen, setCreateOpen] = useState(() => searchParams.get("new") === "1");
  const [editingTx, setEditingTx] = useState<EditableTransactionShape | null>(null);

  const customersQuery = useCustomers("", false);
  const txQuery = useTransactions({
    customerId: customerId || undefined,
    overdueOnly,
    query: filterText,
  });

  const modalOpen = createOpen || editingTx !== null || searchParams.get("new") === "1";

  function handleCloseModal() {
    setCreateOpen(false);
    setEditingTx(null);
    if (searchParams.get("new") === "1") {
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      setSearchParams(next, { replace: true });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transactions"
        description="Sales, jobs, or deliveries with agreed due dates and MSMED reference limits."
        primaryAction={
          <Button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setCreateOpen(true);
            }}
          >
            Record sale
          </Button>
        }
      />

      {txQuery.data && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardBody>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Total sold (filtered)
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                {formatInr(txQuery.data.total_amount_inr)}
              </p>
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Transactions
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                {txQuery.data.total}
              </p>
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Past due date
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-red-800">
                {txQuery.data.past_due_count}
              </p>
              <p className="mt-0.5 text-xs text-muted">What is still owed is tracked on invoices</p>
            </CardBody>
          </Card>
        </div>
      )}

      <Card>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-[200px] flex-1">
              <label htmlFor="tx-filter-text" className="sr-only">
                Search transactions
              </label>
              <TextInput
                id="tx-filter-text"
                type="search"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Search description, reference, or customer…"
              />
            </div>

            <div className="w-full sm:w-56">
              <label htmlFor="tx-filter-customer" className="sr-only">
                Filter by customer
              </label>
              <SelectInput
                id="tx-filter-customer"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">All customers</option>
                {(customersQuery.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectInput>
            </div>

            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={overdueOnly}
                onChange={(e) => setOverdueOnly(e.target.checked)}
              />
              <span>Past due date only</span>
            </label>
          </div>

          {txQuery.isPending && <p className="text-sm text-muted">Loading transactions…</p>}
          {txQuery.isError && (
            <Alert variant="error">Could not load transactions. Try refreshing.</Alert>
          )}

          {txQuery.data && txQuery.data.items.length === 0 && (
            <div className="rounded-md border border-dashed border-slate-200 bg-surface px-4 py-8 text-center">
              <p className="text-base font-medium text-ink">No matching transactions yet.</p>
              <p className="mt-1 text-sm text-muted">
                Record a sale or job with payment terms to calculate due dates and the 45-day cap.
              </p>
              <Button
                type="button"
                variant="secondary"
                className="mt-4"
                onClick={() => {
                  setEditingTx(null);
                  setCreateOpen(true);
                }}
              >
                Record sale
              </Button>
            </div>
          )}

          {txQuery.data && txQuery.data.items.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {txQuery.data.items.map((tx) => (
                <TransactionRowCard
                  key={tx.id}
                  tx={tx}
                  showCustomerLink
                  onCorrect={(editable) => setEditingTx(editable)}
                />
              ))}
            </ul>
          )}

          <p className="border-t border-slate-100 pt-3 text-xs text-muted">
            {MSMED_INFORMATIONAL_NOTICE}
          </p>
        </CardBody>
      </Card>

      <TransactionFormModal open={modalOpen} onClose={handleCloseModal} editingTx={editingTx} />
    </div>
  );
}
