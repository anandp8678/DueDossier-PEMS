import { type FormEvent, useEffect, useState } from "react";
import { ApiError, extractFieldErrors, formatApiErrorMessage } from "@/api/client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextInput } from "@/components/ui/input";
import { useAuthSession } from "@/features/auth/useAuth";
import { useCustomers } from "@/features/customers/useCustomers";
import { formatDateIn, formatDateTimeIn } from "@/lib/dates";
import { MSMED_INFORMATIONAL_NOTICE, previewPaymentTerms } from "@/lib/msmed";
import { useCorrectTransaction, useCreateTransaction } from "./useTransactions";

export interface EditableTransactionShape {
  id: string;
  customer_id: string;
  description: string;
  reference_number: string;
  amount_inr: string;
  occurred_on: string;
  recorded_at: string;
  credit_days: number;
  terms_written: boolean;
}

function todayIstIsoDate(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export function TransactionFormModal({
  open,
  onClose,
  fixedCustomerId,
  editingTx,
}: {
  open: boolean;
  onClose: () => void;
  fixedCustomerId?: string;
  editingTx?: EditableTransactionShape | null;
}) {
  const auth = useAuthSession();
  const customersQuery = useCustomers("", false);
  const createTx = useCreateTransaction();
  const correctTx = useCorrectTransaction(editingTx?.id ?? "");

  const enterpriseType = auth.data?.business.enterprise_type ?? "micro";

  const [customerId, setCustomerId] = useState(fixedCustomerId ?? "");
  const [description, setDescription] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [occurredOn, setOccurredOn] = useState(todayIstIsoDate);
  const [creditDays, setCreditDays] = useState("30");
  const [termsWritten, setTermsWritten] = useState(true);
  const [correctionReason, setCorrectionReason] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingTx) {
      setCustomerId(editingTx.customer_id);
      setDescription(editingTx.description);
      setReferenceNumber(editingTx.reference_number);
      setAmount(editingTx.amount_inr);
      setOccurredOn(editingTx.occurred_on);
      setCreditDays(String(editingTx.credit_days));
      setTermsWritten(editingTx.terms_written);
      setCorrectionReason("");
    } else {
      setCustomerId(fixedCustomerId ?? "");
      setDescription("");
      setReferenceNumber("");
      setAmount("");
      setOccurredOn(todayIstIsoDate());
      setCreditDays("30");
      setTermsWritten(true);
      setCorrectionReason("");
    }
    setLocalError(null);
  }, [open, editingTx, fixedCustomerId]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const parsedDays = creditDays.trim() === "" ? -1 : Number(creditDays);
  const termsPreview = previewPaymentTerms({
    saleDate: occurredOn,
    creditDays: parsedDays,
    termsWritten,
    enterpriseType,
  });

  const activeMutation = editingTx ? correctTx : createTx;
  const fieldErrors = extractFieldErrors(activeMutation.error);
  const generalError = localError
    ? localError
    : activeMutation.error instanceof ApiError && Object.keys(fieldErrors).length === 0
      ? formatApiErrorMessage(activeMutation.error)
      : activeMutation.isError && Object.keys(fieldErrors).length === 0
        ? "Could not save transaction."
        : null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);

    if (!editingTx && !customerId) {
      setLocalError("Select a customer first.");
      return;
    }
    if (!description.trim()) {
      setLocalError("Enter a short description of the sale or job.");
      return;
    }
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(amount.trim())) {
      setLocalError("Enter amount in rupees with up to 2 decimal places (e.g. 12500.00).");
      return;
    }
    if (!Number.isInteger(parsedDays) || parsedDays < 0 || parsedDays > 3650) {
      setLocalError("Credit days must be a whole number between 0 and 3650.");
      return;
    }

    try {
      if (editingTx) {
        await correctTx.mutateAsync({
          description: description.trim(),
          reference_number: referenceNumber.trim(),
          amount: amount.trim(),
          occurred_on: occurredOn,
          credit_days: parsedDays,
          terms_written: termsWritten,
          correction_reason: correctionReason.trim(),
        });
      } else {
        await createTx.mutateAsync({
          customer_id: customerId,
          description: description.trim(),
          reference_number: referenceNumber.trim(),
          amount: amount.trim(),
          occurred_on: occurredOn,
          credit_days: parsedDays,
          terms_written: termsWritten,
        });
      }
      onClose();
    } catch {
      // Handled via mutation state
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-modal-heading"
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 id="tx-modal-heading" className="text-lg font-semibold text-ink">
              {editingTx ? "Correct transaction" : "Record sale"}
            </h2>
            <p className="text-sm text-muted">
              {editingTx
                ? `Visible correction logged in your immutable Action Diary (entered ${formatDateTimeIn(editingTx.recorded_at)}).`
                : "Record a sale, job, or delivery with agreed payment terms."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-1 text-sm text-muted hover:bg-slate-100"
          >
            Close
          </button>
        </div>

        {generalError && (
          <Alert variant="error" className="mb-4">
            {generalError}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {!editingTx && !fixedCustomerId && (
            <Field id="tx-customer" label="Customer" error={fieldErrors.customer_id} required>
              <SelectInput
                id="tx-customer"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                hasError={Boolean(fieldErrors.customer_id)}
              >
                <option value="">Select customer…</option>
                {(customersQuery.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectInput>
            </Field>
          )}

          <Field
            id="tx-description"
            label="What was the sale or job?"
            error={fieldErrors.description}
            required
          >
            <TextInput
              id="tx-description"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              hasError={Boolean(fieldErrors.description)}
              placeholder="CNC machined brass parts (Batch 4)"
              maxLength={300}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="tx-amount"
              label="Agreed amount (₹)"
              hint="Rupees only, up to 2 decimal places"
              error={fieldErrors.amount}
              required
            >
              <TextInput
                id="tx-amount"
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                hasError={Boolean(fieldErrors.amount)}
                placeholder="24500.00"
              />
            </Field>

            <Field
              id="tx-ref"
              label="Reference number"
              hint="Optional challan, PO, or bill reference"
              error={fieldErrors.reference_number}
            >
              <TextInput
                id="tx-ref"
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                hasError={Boolean(fieldErrors.reference_number)}
                placeholder="DC-2026-44"
                maxLength={100}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="tx-date"
              label="Date of the sale"
              error={fieldErrors.occurred_on}
              required
            >
              <TextInput
                id="tx-date"
                type="date"
                value={occurredOn}
                onChange={(e) => setOccurredOn(e.target.value)}
                hasError={Boolean(fieldErrors.occurred_on)}
              />
            </Field>

            <Field
              id="tx-credit-days"
              label="Agreed credit days"
              hint="e.g. 30 for payment due 30 days after sale"
              error={fieldErrors.credit_days}
              required
            >
              <TextInput
                id="tx-credit-days"
                type="number"
                min={0}
                max={3650}
                step={1}
                value={creditDays}
                onChange={(e) => setCreditDays(e.target.value)}
                hasError={Boolean(fieldErrors.credit_days)}
              />
            </Field>
          </div>

          <fieldset className="space-y-2 rounded-md border border-slate-200 bg-surface p-3.5">
            <legend className="px-1 text-sm font-medium text-ink">
              Were payment terms agreed in writing?
            </legend>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2 text-ink">
                <input
                  type="radio"
                  name="terms-written"
                  checked={termsWritten}
                  onChange={() => setTermsWritten(true)}
                />
                <span>Written agreement (45-day MSMED cap)</span>
              </label>
              <label className="flex items-center gap-2 text-ink">
                <input
                  type="radio"
                  name="terms-written"
                  checked={!termsWritten}
                  onChange={() => setTermsWritten(false)}
                />
                <span>Verbal / not in writing (15-day limit)</span>
              </label>
            </div>
          </fieldset>

          {termsPreview && (
            <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">
                    Agreed due date
                  </p>
                  <p className="mt-0.5 text-base font-semibold tabular-nums text-ink">
                    {formatDateIn(termsPreview.agreedDueDate)} ({parsedDays} days)
                  </p>
                </div>
                {termsPreview.msmedApplies && termsPreview.legalLimitDate && (
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted">
                      MSMED statutory limit ({termsPreview.legalCapDays} days)
                    </p>
                    <p className="mt-0.5 text-base font-semibold tabular-nums text-ink">
                      {formatDateIn(termsPreview.legalLimitDate)}
                    </p>
                  </div>
                )}
              </div>

              {termsPreview.exceedsLegalCap ? (
                <Alert variant="warning">{termsPreview.notice}</Alert>
              ) : (
                <p className="text-xs text-muted">{MSMED_INFORMATIONAL_NOTICE}</p>
              )}
            </div>
          )}

          {editingTx && (
            <Field
              id="tx-reason"
              label="Reason for correction"
              hint="Optional note recorded in the immutable diary alongside field changes."
            >
              <TextInput
                id="tx-reason"
                type="text"
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="e.g. Updated PO reference or written terms confirmed"
                maxLength={200}
              />
            </Field>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={activeMutation.isPending}>
              {activeMutation.isPending
                ? "Saving…"
                : editingTx
                  ? "Save correction"
                  : "Record sale"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
