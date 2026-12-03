import { type FormEvent, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, SelectInput } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useCustomers } from "@/features/customers/useCustomers";
import { useInvoices, usePayments } from "@/features/receivables/useReceivables";
import { mutationErrors } from "@/features/receivables/shared";
import { useTransactions } from "@/features/transactions/useTransactions";
import { formatInr } from "@/lib/money";
import {
  type EvidenceItem,
  type EvidenceTargetTypeSlug,
  targetTypeLabel,
} from "./api";
import { useLinkEvidence, useUnlinkEvidence } from "./useEvidence";

export function EvidenceLinksModal({
  item,
  onClose,
}: {
  item: EvidenceItem;
  onClose: () => void;
}) {
  const linkMut = useLinkEvidence(item.id);
  const unlinkMut = useUnlinkEvidence(item.id);
  const [targetType, setTargetType] = useState<EvidenceTargetTypeSlug>("invoice");
  const [targetId, setTargetId] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const invoices = useInvoices({});
  const payments = usePayments({});
  const transactions = useTransactions({});
  const customers = useCustomers("", false);

  const errors = mutationErrors(linkMut.error ?? unlinkMut.error, localError, "Could not update link.");

  const options: { id: string; label: string }[] = (() => {
    switch (targetType) {
      case "invoice":
        return (invoices.data?.items ?? []).map((inv) => ({
          id: inv.id,
          label: `${inv.invoice_number} — ${inv.customer_name} (${formatInr(inv.total_inr)})`,
        }));
      case "payment":
        return (payments.data?.items ?? []).map((p) => ({
          id: p.id,
          label: `${p.customer_name} — ${formatInr(p.amount_inr)} (${p.reference || p.received_on})`,
        }));
      case "transaction":
        return (transactions.data?.items ?? []).map((tx) => ({
          id: tx.id,
          label: `${tx.customer_name} — ${tx.description} (${formatInr(tx.amount_inr)})`,
        }));
      case "customer":
        return (customers.data?.items ?? []).map((c) => ({
          id: c.id,
          label: c.name,
        }));
    }
  })();

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    if (!targetId) {
      setLocalError("Choose a record to link.");
      return;
    }
    try {
      await linkMut.mutateAsync({ targetType, targetId });
      setTargetId("");
    } catch {
      // Displayed via errors.
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Linked records"
      subtitle={`${item.title} (${item.short_sha256})`}
    >
      <div className="space-y-4">
        {errors.general && <Alert variant="error">{errors.general}</Alert>}

        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">Current links</p>
          {item.links.length === 0 ? (
            <p className="text-sm text-muted">No linked records yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-surface">
              {item.links.map((link) => (
                <li key={link.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span>
                    <span className="font-medium text-ink">{targetTypeLabel(link.target_type)}:</span>{" "}
                    {link.target_label || link.target_id}
                  </span>
                  <button
                    type="button"
                    disabled={unlinkMut.isPending}
                    onClick={() => unlinkMut.mutate(link.id)}
                    className="text-xs font-medium text-red-700 hover:underline"
                  >
                    Unlink
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1.5 text-xs text-muted">
            Unlinking removes only the connection — the evidence file and its audit log stay kept.
          </p>
        </div>

        {!item.removed_at && (
          <form onSubmit={handleAdd} className="space-y-3 border-t border-slate-100 pt-3" noValidate>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Attach to record</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="link-target-type" label="Record type">
                <SelectInput
                  id="link-target-type"
                  value={targetType}
                  onChange={(e) => {
                    setTargetType(e.target.value as EvidenceTargetTypeSlug);
                    setTargetId("");
                  }}
                >
                  <option value="invoice">Invoice</option>
                  <option value="payment">Payment</option>
                  <option value="transaction">Sale / transaction</option>
                  <option value="customer">Customer</option>
                </SelectInput>
              </Field>
              <Field id="link-target-id" label="Record">
                <SelectInput
                  id="link-target-id"
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                >
                  <option value="">Select…</option>
                  {options.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </SelectInput>
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={onClose}>
                Done
              </Button>
              <Button type="submit" disabled={linkMut.isPending}>
                {linkMut.isPending ? "Linking…" : "Add link"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
