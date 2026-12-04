import { type FormEvent, useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextInput } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useCustomers } from "@/features/customers/useCustomers";
import { useInvoices } from "@/features/receivables/useReceivables";
import { mutationErrors } from "@/features/receivables/shared";
import { todayIstIsoDate } from "@/lib/dates";
import { formatInr } from "@/lib/money";
import { useCreateReminder } from "./useCommunications";

export function ReminderFormModal({
  open,
  onClose,
  fixedCustomerId,
  fixedInvoiceId,
  defaultNote = "",
}: {
  open: boolean;
  onClose: () => void;
  fixedCustomerId?: string;
  fixedInvoiceId?: string;
  defaultNote?: string;
}) {
  const create = useCreateReminder();
  const customersQuery = useCustomers("", false);
  const [customerId, setCustomerId] = useState(fixedCustomerId ?? "");
  const [invoiceId, setInvoiceId] = useState(fixedInvoiceId ?? "");
  const [dueDate, setDueDate] = useState(() => todayIstIsoDate());
  const [note, setNote] = useState(defaultNote);
  const [localError, setLocalError] = useState<string | null>(null);

  const effectiveCustomerId = fixedCustomerId ?? customerId;
  const invoicesQuery = useInvoices(effectiveCustomerId ? { customerId: effectiveCustomerId } : {});
  const errors = mutationErrors(create.error, localError, "Could not save reminder.");

  useEffect(() => {
    if (!open) return;
    setCustomerId(fixedCustomerId ?? "");
    setInvoiceId(fixedInvoiceId ?? "");
    setDueDate(todayIstIsoDate());
    setNote(defaultNote);
    setLocalError(null);
  }, [open, fixedCustomerId, fixedInvoiceId, defaultNote]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    if (!effectiveCustomerId) {
      setLocalError("Choose a customer.");
      return;
    }
    if (!dueDate) {
      setLocalError("Pick a reminder date.");
      return;
    }
    if (!note.trim()) {
      setLocalError("Enter a short note to remind yourself what to follow up on.");
      return;
    }
    try {
      await create.mutateAsync({
        customer_id: effectiveCustomerId,
        invoice_id: invoiceId || null,
        due_date: dueDate,
        note: note.trim(),
      });
      onClose();
    } catch {
      // Shown via errors.
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add follow-up reminder"
      subtitle="In-app note shown on Home and your follow-up list using India dates."
    >
      {errors.general && (
        <Alert variant="error" className="mb-4">
          {errors.general}
        </Alert>
      )}
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {!fixedCustomerId && (
          <Field id="rem-customer" label="Customer" required>
            <SelectInput
              id="rem-customer"
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setInvoiceId("");
              }}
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
        {!fixedInvoiceId && effectiveCustomerId && (
          <Field id="rem-invoice" label="Invoice" hint="Optional">
            <SelectInput
              id="rem-invoice"
              value={invoiceId}
              onChange={(e) => setInvoiceId(e.target.value)}
            >
              <option value="">Customer-level follow-up</option>
              {(invoicesQuery.data?.items ?? []).map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoice_number} ({formatInr(inv.balance_inr)} owed)
                </option>
              ))}
            </SelectInput>
          </Field>
        )}
        <Field id="rem-date" label="Remind on (IST)" error={errors.fields.due_date} required>
          <TextInput
            id="rem-date"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </Field>
        <Field id="rem-note" label="Note" error={errors.fields.note} required>
          <TextInput
            id="rem-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder="Call Sharma Traders about INV-014"
          />
        </Field>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? "Saving…" : "Save reminder"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
