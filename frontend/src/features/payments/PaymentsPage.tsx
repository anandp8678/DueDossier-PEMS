import { type FormEvent, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Field, SelectInput, TextInput } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { useCustomers } from "@/features/customers/useCustomers";
import { EntityEvidenceModal } from "@/features/evidence/EntityEvidenceSection";
import type { Payment } from "@/features/receivables/api";
import { methodLabel, mutationErrors } from "@/features/receivables/shared";
import {
  useAllocatePayment,
  useInvoices,
  usePayments,
  useReversePayment,
} from "@/features/receivables/useReceivables";
import { formatDateIn, formatDateTimeIn } from "@/lib/dates";
import { inrToPaise } from "@/lib/invoice";
import { formatInr } from "@/lib/money";
import {
  type Allocations,
  AllocationRows,
  PaymentFormModal,
  allocatedPaise,
  fillOldestFirst,
  toAllocationPayload,
} from "./PaymentFormModal";

function ApplyCreditModal({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  const open = useInvoices({ customerId: payment.customer_id, status: "open" });
  const allocate = useAllocatePayment(payment.id);
  const [allocations, setAllocations] = useState<Allocations | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const invoices = open.data?.items ?? [];
  const current = allocations ?? fillOldestFirst(invoices, payment.unapplied_inr);
  const errors = mutationErrors(allocate.error, localError, "Could not apply credit.");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    const sum = allocatedPaise(current);
    if (sum === null || sum === 0n) return setLocalError("Enter amounts in rupees to apply.");
    if (sum > (inrToPaise(payment.unapplied_inr) ?? 0n)) {
      return setLocalError(`Only ${formatInr(payment.unapplied_inr)} is unapplied.`);
    }
    try {
      await allocate.mutateAsync(toAllocationPayload(current));
      onClose();
    } catch {
      // Shown through the mutation state.
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Apply credit to invoices"
      subtitle={`${formatInr(payment.unapplied_inr)} of this payment from ${payment.customer_name} is not applied yet.`}
    >
      {errors.general && <Alert variant="error" className="mb-4">{errors.general}</Alert>}
      <form onSubmit={submit} className="space-y-4" noValidate>
        {open.isPending ? (
          <p className="text-sm text-muted">Loading open invoices…</p>
        ) : (
          <AllocationRows invoices={invoices} allocations={current} onChange={setAllocations} />
        )}
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={allocate.isPending || invoices.length === 0}>
            {allocate.isPending ? "Saving…" : "Apply credit"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ReverseModal({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  const reverse = useReversePayment(payment.id);
  const [reason, setReason] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const errors = mutationErrors(reverse.error, localError, "Could not reverse payment.");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return setLocalError("Say why this payment is being reversed.");
    try {
      await reverse.mutateAsync(reason.trim());
      onClose();
    } catch {
      // Shown through the mutation state.
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Reverse payment"
      subtitle={`Adds a matching entry that cancels ${formatInr(payment.amount_inr)} from ${payment.customer_name}. The original stays in the history and the invoices owe again.`}
    >
      {errors.general && <Alert variant="error" className="mb-4">{errors.general}</Alert>}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field id="rev-reason" label="Reason" error={errors.fields.reason} required>
          <TextInput
            id="rev-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
            placeholder="Cheque bounced"
          />
        </Field>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={reverse.isPending}>
            {reverse.isPending ? "Saving…" : "Reverse payment"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function PaymentRow({
  payment,
  onApply,
  onReverse,
  onEvidence,
}: {
  payment: Payment;
  onApply: () => void;
  onReverse: () => void;
  onEvidence: () => void;
}) {
  const isReversal = payment.kind === "reversal";
  const reversed = payment.reversed_by_id !== null;
  const hasCredit = !reversed && payment.unapplied_inr !== "0.00";
  return (
    <li className="space-y-1 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium text-ink">
            {isReversal ? "Reversal · " : ""}
            {payment.customer_name}
            {reversed && (
              <span className="ml-2 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-muted">
                Reversed
              </span>
            )}
          </p>
          <p className="text-sm text-muted">
            {methodLabel(payment.method)}
            {payment.reference && ` · ${payment.reference}`} · received{" "}
            {formatDateIn(payment.received_on)} · entered {formatDateTimeIn(payment.recorded_at)}
          </p>
          {isReversal && payment.notes && <p className="text-sm text-muted">Reason: {payment.notes}</p>}
        </div>
        <div className="text-right">
          <p className={`font-semibold tabular-nums ${isReversal ? "text-red-800" : "text-ink"}`}>
            {isReversal ? "−" : ""}
            {formatInr(payment.amount_inr)}
          </p>
          {hasCredit && (
            <p className="text-xs text-emerald-800">{formatInr(payment.unapplied_inr)} unapplied</p>
          )}
        </div>
      </div>
      {payment.allocations.length > 0 && (
        <p className="text-xs text-muted">
          {payment.allocations.map((a, i) => (
            <span key={`${a.invoice_id}-${i}`}>
              {i > 0 && ", "}
              <Link to={`/invoices/${a.invoice_id}`} className="text-brand hover:underline">
                {a.invoice_number}
              </Link>{" "}
              {formatInr(a.amount_inr)}
            </span>
          ))}
        </p>
      )}
      <div className="flex flex-wrap gap-4 text-sm">
        <button type="button" className="font-medium text-brand hover:underline" onClick={onEvidence}>
          Evidence
        </button>
        {!isReversal && !reversed && hasCredit && (
          <button type="button" className="font-medium text-brand hover:underline" onClick={onApply}>
            Apply credit
          </button>
        )}
        {!isReversal && !reversed && (
          <button type="button" className="font-medium text-red-800 hover:underline" onClick={onReverse}>
            Reverse
          </button>
        )}
      </div>
    </li>
  );
}

export function PaymentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [customerId, setCustomerId] = useState("");
  const [createOpen, setCreateOpen] = useState(() => searchParams.get("new") === "1");
  const [applying, setApplying] = useState<Payment | null>(null);
  const [reversing, setReversing] = useState<Payment | null>(null);
  const [evidenceFor, setEvidenceFor] = useState<Payment | null>(null);

  const customers = useCustomers("", false);
  const payments = usePayments({ customerId: customerId || undefined, query });

  function closeCreate() {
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
        title="Payments"
        description="Money received. Never edited or deleted: a wrong payment gets a reversal."
        primaryAction={
          <Button type="button" onClick={() => setCreateOpen(true)}>
            Record payment
          </Button>
        }
      />
      <Card>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-[200px] flex-1">
              <label htmlFor="pay-filter-text" className="sr-only">
                Search payments
              </label>
              <TextInput
                id="pay-filter-text"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search reference or customer…"
              />
            </div>
            <div className="w-full sm:w-56">
              <label htmlFor="pay-filter-customer" className="sr-only">
                Filter by customer
              </label>
              <SelectInput
                id="pay-filter-customer"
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
          </div>

          {payments.isPending && <p className="text-sm text-muted">Loading payments…</p>}
          {payments.isError && <Alert variant="error">Could not load payments. Try refreshing.</Alert>}
          {payments.data && payments.data.items.length === 0 && (
            <p className="rounded-md border border-dashed border-slate-200 bg-surface px-4 py-8 text-center text-sm text-muted">
              No payments recorded yet.
            </p>
          )}
          {payments.data && payments.data.items.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {payments.data.items.map((p) => (
                <PaymentRow
                  key={p.id}
                  payment={p}
                  onApply={() => setApplying(p)}
                  onReverse={() => setReversing(p)}
                  onEvidence={() => setEvidenceFor(p)}
                />
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <PaymentFormModal open={createOpen || searchParams.get("new") === "1"} onClose={closeCreate} />
      {applying && <ApplyCreditModal payment={applying} onClose={() => setApplying(null)} />}
      {reversing && <ReverseModal payment={reversing} onClose={() => setReversing(null)} />}
      {evidenceFor && (
        <EntityEvidenceModal
          open
          onClose={() => setEvidenceFor(null)}
          targetType="payment"
          targetId={evidenceFor.id}
          targetLabel={`Payment ${formatInr(evidenceFor.amount_inr)} from ${evidenceFor.customer_name}`}
        />
      )}
    </div>
  );
}
