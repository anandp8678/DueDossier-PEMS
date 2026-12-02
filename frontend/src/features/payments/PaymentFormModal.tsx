import { type FormEvent, useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextInput } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useCustomers } from "@/features/customers/useCustomers";
import type { Invoice } from "@/features/receivables/api";
import { AMOUNT_RE, PAYMENT_METHODS, mutationErrors } from "@/features/receivables/shared";
import { useCreatePayment, useInvoices } from "@/features/receivables/useReceivables";
import { formatDateIn, todayIstIsoDate } from "@/lib/dates";
import { inrToPaise, paiseToInr } from "@/lib/invoice";
import { formatInr } from "@/lib/money";

export type Allocations = Record<string, string>;

/** Fill the oldest-due invoices first, never more than each balance. */
export function fillOldestFirst(invoices: Invoice[], amount: string): Allocations {
  let left = inrToPaise(amount) ?? 0n;
  const out: Allocations = {};
  const byDue = [...invoices].sort((a, b) => a.due_date.localeCompare(b.due_date));
  for (const inv of byDue) {
    if (left <= 0n) break;
    const balance = inrToPaise(inv.balance_inr) ?? 0n;
    const take = balance < left ? balance : left;
    if (take > 0n) out[inv.id] = paiseToInr(take);
    left -= take;
  }
  return out;
}

/** Σ of the filled-in allocation amounts in paise, or null if one is not a valid amount. */
export function allocatedPaise(allocations: Allocations): bigint | null {
  let sum = 0n;
  for (const v of Object.values(allocations)) {
    if (!v.trim()) continue;
    const p = inrToPaise(v);
    if (p === null) return null;
    sum += p;
  }
  return sum;
}

export function toAllocationPayload(allocations: Allocations) {
  return Object.entries(allocations)
    .filter(([, v]) => v.trim() && inrToPaise(v) !== 0n)
    .map(([invoice_id, amount]) => ({ invoice_id, amount: amount.trim() }));
}

/** One amount box per open invoice of a customer. */
export function AllocationRows({
  invoices,
  allocations,
  onChange,
}: {
  invoices: Invoice[];
  allocations: Allocations;
  onChange: (next: Allocations) => void;
}) {
  if (invoices.length === 0) {
    return <p className="text-sm text-muted">No open invoices. The whole amount stays as credit.</p>;
  }
  return (
    <ul className="space-y-2">
      {invoices.map((inv) => (
        <li key={inv.id} className="grid items-center gap-2 sm:grid-cols-[1fr_9rem]">
          <label htmlFor={`alloc-${inv.id}`} className="text-sm">
            <span className="font-medium text-ink">{inv.invoice_number}</span>{" "}
            <span className="text-muted">
              due {formatDateIn(inv.due_date)} · owes {formatInr(inv.balance_inr)}
            </span>
          </label>
          <TextInput
            id={`alloc-${inv.id}`}
            inputMode="decimal"
            placeholder="0.00"
            value={allocations[inv.id] ?? ""}
            onChange={(e) => onChange({ ...allocations, [inv.id]: e.target.value })}
          />
        </li>
      ))}
    </ul>
  );
}

export function PaymentFormModal({
  open,
  onClose,
  fixedCustomerId,
  preselectInvoiceId,
}: {
  open: boolean;
  onClose: () => void;
  fixedCustomerId?: string;
  preselectInvoiceId?: string;
}) {
  const customers = useCustomers("", false);
  const createPayment = useCreatePayment();
  const [customerId, setCustomerId] = useState(fixedCustomerId ?? "");
  const [amount, setAmount] = useState("");
  const [receivedOn, setReceivedOn] = useState(todayIstIsoDate);
  const [method, setMethod] = useState("bank_transfer");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [allocations, setAllocations] = useState<Allocations>({});
  const [touched, setTouched] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const openInvoices = useInvoices({ customerId, status: "open" }, Boolean(customerId));
  const invoices = customerId ? (openInvoices.data?.items ?? []) : [];

  useEffect(() => {
    if (!open) return;
    setCustomerId(fixedCustomerId ?? "");
    setAmount("");
    setReceivedOn(todayIstIsoDate());
    setMethod("bank_transfer");
    setReference("");
    setNotes("");
    setAllocations({});
    setTouched(false);
    setLocalError(null);
    createPayment.reset();
    // createPayment.reset is stable; resetting only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fixedCustomerId]);

  function changeAmount(value: string) {
    setAmount(value);
    if (touched) return;
    // Until the user edits the split, follow the amount: chosen invoice first, then oldest.
    const preferred = invoices.filter((i) => i.id === preselectInvoiceId);
    const rest = invoices.filter((i) => i.id !== preselectInvoiceId);
    const first = fillOldestFirst(preferred, value);
    const used = allocatedPaise(first) ?? 0n;
    const left = (inrToPaise(value) ?? 0n) - used;
    setAllocations({ ...first, ...fillOldestFirst(rest, paiseToInr(left > 0n ? left : 0n)) });
  }

  const amountPaise = inrToPaise(amount);
  const allocated = allocatedPaise(allocations);
  const unapplied = amountPaise !== null && allocated !== null ? amountPaise - allocated : null;
  const errors = mutationErrors(createPayment.error, localError, "Could not record payment.");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    if (!customerId) return setLocalError("Select the customer who paid.");
    if (!AMOUNT_RE.test(amount.trim()) || amountPaise === 0n) {
      return setLocalError("Enter the amount received in rupees, e.g. 12500.00.");
    }
    if (allocated === null) return setLocalError("Each applied amount must be in rupees.");
    if (unapplied !== null && unapplied < 0n) {
      return setLocalError("The applied amounts add up to more than the payment.");
    }
    try {
      await createPayment.mutateAsync({
        customer_id: customerId,
        amount: amount.trim(),
        received_on: receivedOn,
        method: method as (typeof PAYMENT_METHODS)[number]["value"],
        reference: reference.trim(),
        notes: notes.trim(),
        allocations: toAllocationPayload(allocations),
      });
      onClose();
    } catch {
      // Shown through the mutation state.
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Record payment"
      subtitle="Money received from a customer. Payments are never edited; a wrong one is reversed."
    >
      {errors.general && <Alert variant="error" className="mb-4">{errors.general}</Alert>}
      <form onSubmit={submit} className="space-y-4" noValidate>
        {!fixedCustomerId && (
          <Field id="pay-customer" label="Customer" required>
            <SelectInput
              id="pay-customer"
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setAllocations({});
                setTouched(false);
              }}
            >
              <option value="">Select customer…</option>
              {(customers.data?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectInput>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="pay-amount" label="Amount received (₹)" error={errors.fields.amount} required>
            <TextInput
              id="pay-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => changeAmount(e.target.value)}
              placeholder="25000.00"
            />
          </Field>
          <Field id="pay-date" label="Date received" error={errors.fields.received_on} required>
            <TextInput id="pay-date" type="date" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} />
          </Field>
          <Field id="pay-method" label="Method" required>
            <SelectInput id="pay-method" value={method} onChange={(e) => setMethod(e.target.value)}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </SelectInput>
          </Field>
        </div>
        <Field id="pay-ref" label="Reference" hint="UTR, cheque number or receipt number">
          <TextInput id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} />
        </Field>

        {customerId && (
          <fieldset className="space-y-3 rounded-md border border-slate-200 p-3.5">
            <legend className="px-1 text-sm font-medium text-ink">Apply to invoices</legend>
            <AllocationRows
              invoices={invoices}
              allocations={allocations}
              onChange={(next) => {
                setTouched(true);
                setAllocations(next);
              }}
            />
            {Object.entries(errors.fields)
              .filter(([k]) => k.startsWith("allocations"))
              .map(([k, msg]) => (
                <p key={k} className="text-xs font-medium text-red-700">{msg}</p>
              ))}
            {unapplied !== null && (
              <p className={`text-sm ${unapplied < 0n ? "text-red-700" : "text-muted"}`}>
                {unapplied < 0n
                  ? `Applied ${formatInr(paiseToInr(-unapplied))} more than received.`
                  : `${formatInr(paiseToInr(unapplied))} left over stays as customer credit.`}
              </p>
            )}
          </fieldset>
        )}

        <Field id="pay-notes" label="Notes" hint="Optional">
          <TextInput id="pay-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </Field>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={createPayment.isPending}>
            {createPayment.isPending ? "Saving…" : "Record payment"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
