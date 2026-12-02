import { type FormEvent, useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextInput } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useCustomers } from "@/features/customers/useCustomers";
import { mutationErrors } from "@/features/receivables/shared";
import { useCreateInvoice } from "@/features/receivables/useReceivables";
import { useTransactions } from "@/features/transactions/useTransactions";
import { formatDateIn, todayIstIsoDate } from "@/lib/dates";
import { paiseToInr, previewLine, sumLines } from "@/lib/invoice";
import { formatInr } from "@/lib/money";
import { addDaysIso } from "@/lib/msmed";

interface LineDraft {
  key: number;
  description: string;
  quantity: string;
  rate: string;
  taxRate: string;
}

const GST_RATES = ["0", "5", "12", "18", "28"];
let nextKey = 1;
const emptyLine = (): LineDraft => ({
  key: nextKey++,
  description: "",
  quantity: "1",
  rate: "",
  taxRate: "18",
});

export function InvoiceFormModal({
  open,
  onClose,
  onCreated,
  fixedCustomerId,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (invoiceId: string) => void;
  fixedCustomerId?: string;
}) {
  const customers = useCustomers("", false);
  const createInvoice = useCreateInvoice();

  const [customerId, setCustomerId] = useState(fixedCustomerId ?? "");
  const [transactionId, setTransactionId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(todayIstIsoDate);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineDraft[]>(() => [emptyLine()]);
  const [localError, setLocalError] = useState<string | null>(null);

  const transactions = useTransactions({ customerId: customerId || undefined });
  const txOptions = customerId ? (transactions.data?.items ?? []) : [];
  const selectedTx = txOptions.find((t) => t.id === transactionId);

  useEffect(() => {
    if (!open) return;
    setCustomerId(fixedCustomerId ?? "");
    setTransactionId("");
    setInvoiceNumber("");
    setInvoiceDate(todayIstIsoDate());
    setNotes("");
    setLines([emptyLine()]);
    setLocalError(null);
    createInvoice.reset();
    // createInvoice.reset is stable; resetting only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fixedCustomerId]);

  const previews = lines.map((l) => previewLine(l.quantity, l.rate, l.taxRate));
  const totals = sumLines(previews);
  const errors = mutationErrors(createInvoice.error, localError, "Could not record invoice.");

  function updateLine(key: number, patch: Partial<LineDraft>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    if (!transactionId) return setLocalError("Choose the sale this invoice belongs to.");
    if (!invoiceNumber.trim()) return setLocalError("Enter the invoice number from your bill.");
    const bad = lines.findIndex((l, i) => !l.description.trim() || previews[i] === null);
    if (bad >= 0) {
      return setLocalError(
        `Line ${bad + 1}: enter a description, a quantity above 0 (up to 3 decimals), a rate in rupees and a tax rate between 0 and 100.`,
      );
    }
    try {
      const created = await createInvoice.mutateAsync({
        transaction_id: transactionId,
        invoice_number: invoiceNumber.trim(),
        invoice_date: invoiceDate,
        notes: notes.trim(),
        lines: lines.map((l) => ({
          description: l.description.trim(),
          quantity: l.quantity.trim(),
          rate: l.rate.trim(),
          tax_rate: l.taxRate.trim() || "0",
        })),
      });
      onClose();
      onCreated?.(created.id);
    } catch {
      // Shown through the mutation state.
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Record invoice"
      subtitle="Copy an invoice you made in Tally, Vyapar or Excel. Totals are calculated from the lines."
    >
      {errors.general && (
        <Alert variant="error" className="mb-4">
          {errors.general}
        </Alert>
      )}
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          {!fixedCustomerId && (
            <Field id="inv-customer" label="Customer" required>
              <SelectInput
                id="inv-customer"
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  setTransactionId("");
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
          <Field
            id="inv-transaction"
            label="Sale"
            hint={customerId && txOptions.length === 0 ? "Record a sale for this customer first." : undefined}
            error={errors.fields.transaction_id}
            required
          >
            <SelectInput
              id="inv-transaction"
              value={transactionId}
              onChange={(e) => setTransactionId(e.target.value)}
              disabled={!customerId}
              hasError={Boolean(errors.fields.transaction_id)}
            >
              <option value="">{customerId ? "Select sale…" : "Choose a customer first"}</option>
              {txOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.description} · {formatDateIn(t.occurred_on)} · {formatInr(t.amount_inr)}
                </option>
              ))}
            </SelectInput>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="inv-number"
            label="Invoice number"
            error={errors.fields.invoice_number}
            required
          >
            <TextInput
              id="inv-number"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              hasError={Boolean(errors.fields.invoice_number)}
              placeholder="INV/2026-27/014"
              maxLength={50}
            />
          </Field>
          <Field
            id="inv-date"
            label="Invoice date"
            hint={
              selectedTx
                ? `Due ${formatDateIn(addDaysIso(invoiceDate, selectedTx.credit_days))} (${selectedTx.credit_days} credit days from the sale's terms)`
                : undefined
            }
            error={errors.fields.invoice_date}
            required
          >
            <TextInput
              id="inv-date"
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
            />
          </Field>
        </div>

        <fieldset className="space-y-3 rounded-md border border-slate-200 p-3.5">
          <legend className="px-1 text-sm font-medium text-ink">Lines</legend>
          {lines.map((line, i) => {
            const p = previews[i];
            const prefix = `lines.${i}`;
            const lineError =
              errors.fields[`${prefix}.description`] ??
              errors.fields[`${prefix}.quantity`] ??
              errors.fields[`${prefix}.rate`] ??
              errors.fields[`${prefix}.tax_rate`];
            return (
              <div key={line.key} className="space-y-1.5 border-b border-slate-100 pb-3 last:border-0">
                <div className="grid gap-2 sm:grid-cols-[1fr_5rem_7rem_5rem_auto]">
                  <TextInput
                    aria-label={`Line ${i + 1} description`}
                    value={line.description}
                    onChange={(e) => updateLine(line.key, { description: e.target.value })}
                    placeholder="Brass valve 15mm"
                    maxLength={300}
                  />
                  <TextInput
                    aria-label={`Line ${i + 1} quantity`}
                    inputMode="decimal"
                    value={line.quantity}
                    onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                  />
                  <TextInput
                    aria-label={`Line ${i + 1} rate`}
                    inputMode="decimal"
                    value={line.rate}
                    onChange={(e) => updateLine(line.key, { rate: e.target.value })}
                    placeholder="Rate ₹"
                  />
                  <TextInput
                    aria-label={`Line ${i + 1} tax percent`}
                    inputMode="decimal"
                    list="gst-rates"
                    value={line.taxRate}
                    onChange={(e) => updateLine(line.key, { taxRate: e.target.value })}
                  />
                  <button
                    type="button"
                    disabled={lines.length === 1}
                    onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                    className="rounded px-2 text-sm text-muted hover:bg-slate-100 disabled:opacity-40"
                  >
                    Remove
                  </button>
                </div>
                <p className="text-xs text-muted tabular-nums">
                  {p
                    ? `Taxable ${formatInr(paiseToInr(p.taxablePaise))} + tax ${formatInr(paiseToInr(p.taxPaise))}`
                    : "Quantity × rate, plus tax %"}
                </p>
                {lineError && <p className="text-xs font-medium text-red-700">{lineError}</p>}
              </div>
            );
          })}
          <datalist id="gst-rates">
            {GST_RATES.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setLines((prev) => [...prev, emptyLine()])}
            disabled={lines.length >= 100}
          >
            Add line
          </Button>
        </fieldset>

        <dl className="grid grid-cols-3 gap-3 rounded-md bg-slate-50 p-3.5 text-sm">
          <div>
            <dt className="text-xs text-muted">Taxable</dt>
            <dd className="font-semibold tabular-nums">{formatInr(totals.subtotal)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Tax</dt>
            <dd className="font-semibold tabular-nums">{formatInr(totals.tax)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Invoice total</dt>
            <dd className="text-base font-semibold tabular-nums" data-testid="invoice-total">
              {formatInr(totals.total)}
            </dd>
          </div>
        </dl>

        <Field id="inv-notes" label="Notes" hint="Optional">
          <TextInput
            id="inv-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={500}
          />
        </Field>

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={createInvoice.isPending}>
            {createInvoice.isPending ? "Saving…" : "Record invoice"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
