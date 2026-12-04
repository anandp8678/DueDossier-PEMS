import { type FormEvent, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, TextInput } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { CommunicationSection } from "@/features/communications/CommunicationSection";
import { EntityEvidenceSection } from "@/features/evidence/EntityEvidenceSection";
import { PaymentFormModal } from "@/features/payments/PaymentFormModal";
import type { InvoiceDetail } from "@/features/receivables/api";
import { AMOUNT_RE, StatusBadge, methodLabel, mutationErrors } from "@/features/receivables/shared";
import {
  useAddCreditNote,
  useCorrectInvoice,
  useInvoice,
  useInvoiceHistory,
} from "@/features/receivables/useReceivables";
import { formatDateIn, formatDateTimeIn, todayIstIsoDate } from "@/lib/dates";
import { formatInr } from "@/lib/money";

function CreditNoteModal({ invoice, onClose }: { invoice: InvoiceDetail; onClose: () => void }) {
  const add = useAddCreditNote(invoice.id);
  const [amount, setAmount] = useState("");
  const [issuedOn, setIssuedOn] = useState(todayIstIsoDate);
  const [reason, setReason] = useState("");
  const [number, setNumber] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const errors = mutationErrors(add.error, localError, "Could not add credit note.");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    if (!AMOUNT_RE.test(amount.trim())) return setLocalError("Enter the amount in rupees.");
    if (!reason.trim()) return setLocalError("Say why the amount is reduced.");
    try {
      await add.mutateAsync({ amount: amount.trim(), issued_on: issuedOn, reason: reason.trim(), number: number.trim() });
      onClose();
    } catch {
      // Shown through the mutation state.
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Add credit note"
      subtitle={`Reduces what is owed on ${invoice.invoice_number}. At most ${formatInr(invoice.balance_inr)}.`}
    >
      {errors.general && <Alert variant="error" className="mb-4">{errors.general}</Alert>}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="cn-amount" label="Amount (₹)" error={errors.fields.amount} required>
            <TextInput id="cn-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field id="cn-date" label="Date" error={errors.fields.issued_on} required>
            <TextInput id="cn-date" type="date" value={issuedOn} onChange={(e) => setIssuedOn(e.target.value)} />
          </Field>
        </div>
        <Field id="cn-reason" label="Reason" error={errors.fields.reason} required>
          <TextInput id="cn-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Damaged goods returned" />
        </Field>
        <Field id="cn-number" label="Credit note number" hint="Optional">
          <TextInput id="cn-number" value={number} onChange={(e) => setNumber(e.target.value)} maxLength={50} />
        </Field>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={add.isPending}>{add.isPending ? "Saving…" : "Add credit note"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function CorrectInvoiceModal({ invoice, onClose }: { invoice: InvoiceDetail; onClose: () => void }) {
  const correct = useCorrectInvoice(invoice.id);
  const [invoiceNumber, setInvoiceNumber] = useState(invoice.invoice_number);
  const [invoiceDate, setInvoiceDate] = useState(invoice.invoice_date);
  const [notes, setNotes] = useState(invoice.notes);
  const [reason, setReason] = useState("");
  const errors = mutationErrors(correct.error, null, "Could not save correction.");

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await correct.mutateAsync({
        invoice_number: invoiceNumber.trim(),
        invoice_date: invoiceDate,
        notes: notes.trim(),
        correction_reason: reason.trim(),
      });
      onClose();
    } catch {
      // Shown through the mutation state.
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Correct invoice details"
      subtitle="Changes are logged in the Action Diary. To reduce the amount, add a credit note instead."
    >
      {errors.general && <Alert variant="error" className="mb-4">{errors.general}</Alert>}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="ci-number" label="Invoice number" error={errors.fields.invoice_number} required>
            <TextInput id="ci-number" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} maxLength={50} />
          </Field>
          <Field id="ci-date" label="Invoice date" hint="The due date moves with it" required>
            <TextInput id="ci-date" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
          </Field>
        </div>
        <Field id="ci-notes" label="Notes">
          <TextInput id="ci-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </Field>
        <Field id="ci-reason" label="Reason for correction" hint="Optional, saved in the diary">
          <TextInput id="ci-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
        </Field>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={correct.isPending}>{correct.isPending ? "Saving…" : "Save correction"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function HistoryPanel({ invoiceId }: { invoiceId: string }) {
  const history = useInvoiceHistory(invoiceId, true);
  if (history.isPending) return <p className="text-sm text-muted">Loading history…</p>;
  if (!history.data) return <p className="text-sm text-red-700">Could not load history.</p>;
  return (
    <ul className="space-y-2 text-sm">
      {history.data.items.map((ev) => (
        <li key={ev.id}>
          <p className="text-ink">{ev.summary}</p>
          <p className="text-xs text-muted">
            {formatDateTimeIn(ev.recorded_at)} · {ev.actor_email}
          </p>
        </li>
      ))}
    </ul>
  );
}

type Dialog = "payment" | "credit" | "correct" | null;

export function InvoiceDetailPage() {
  const { invoiceId = "" } = useParams();
  const query = useInvoice(invoiceId);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [showHistory, setShowHistory] = useState(false);

  if (query.isPending) return <p className="text-sm text-muted">Loading invoice…</p>;
  if (query.isError || !query.data) {
    return <Alert variant="error">Invoice not found, or it belongs to another business.</Alert>;
  }
  const inv = query.data;
  const owed = inv.balance_inr !== "0.00";

  const amounts = [
    { label: "Taxable", value: inv.subtotal_inr },
    { label: "Tax", value: inv.tax_total_inr },
    { label: "Invoice total", value: inv.total_inr },
    { label: "Credit notes", value: inv.credited_inr },
    { label: "Paid (net)", value: inv.paid_inr },
    { label: "Still owed", value: inv.balance_inr },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Invoice ${inv.invoice_number}`}
        description={`${inv.customer_name} · ${inv.transaction_description}`}
        primaryAction={
          owed ? (
            <Button type="button" onClick={() => setDialog("payment")}>
              Record payment
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <StatusBadge invoice={inv} />
            <span className="text-muted">
              Dated {formatDateIn(inv.invoice_date)} · due {formatDateIn(inv.due_date)} (
              {inv.credit_days} days)
            </span>
            <Link to={`/customers/${inv.customer_id}`} className="text-brand hover:underline">
              View customer
            </Link>
          </div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-6">
            {amounts.map((a) => (
              <div
                key={a.label}
                className="rounded-xl border border-slate-200/70 bg-[#f6f8fd] px-3 py-2"
              >
                <dt className="text-xs text-muted">{a.label}</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-ink">{formatInr(a.value)}</dd>
              </div>
            ))}
          </dl>
          {inv.assessment.exceeds_legal_cap && <Alert variant="warning">{inv.assessment.notice}</Alert>}
          <div className="flex flex-wrap gap-3">
            {owed && (
              <Button type="button" variant="secondary" onClick={() => setDialog("credit")}>
                Add credit note
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={() => setDialog("correct")}>
              Correct details
            </Button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Lines" />
        <CardBody>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-1">Description</th>
                <th className="py-1 text-right">Qty</th>
                <th className="py-1 text-right">Rate</th>
                <th className="py-1 text-right">Tax %</th>
                <th className="py-1 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {inv.lines.map((l) => (
                <tr key={l.position} className="border-t border-slate-100">
                  <td className="py-1.5">{l.description}</td>
                  <td className="py-1.5 text-right">{l.quantity}</td>
                  <td className="py-1.5 text-right">{formatInr(l.rate_inr)}</td>
                  <td className="py-1.5 text-right">{l.tax_rate}</td>
                  <td className="py-1.5 text-right">{formatInr(l.total_inr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Payments and credit notes" />
        <CardBody>
          {inv.allocations.length === 0 && inv.credit_notes.length === 0 ? (
            <p className="text-sm text-muted">Nothing received against this invoice yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {inv.allocations.map((a, i) => (
                <li key={`a${i}`} className="flex justify-between gap-3 py-2">
                  <span>
                    {a.payment_kind === "reversal" ? "Reversal of payment" : "Payment"} ·{" "}
                    {methodLabel(a.method)}
                    {a.reference && ` · ${a.reference}`} · received {formatDateIn(a.received_on)}
                  </span>
                  <span className={`tabular-nums ${a.amount_inr.startsWith("-") ? "text-red-800" : ""}`}>
                    {formatInr(a.amount_inr)}
                  </span>
                </li>
              ))}
              {inv.credit_notes.map((c) => (
                <li key={c.id} className="flex justify-between gap-3 py-2">
                  <span>
                    Credit note{c.number && ` ${c.number}`} · {c.reason} · {formatDateIn(c.issued_on)}
                  </span>
                  <span className="tabular-nums">{formatInr(c.amount_inr)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <EntityEvidenceSection
        targetType="invoice"
        targetId={inv.id}
        targetLabel={`Invoice ${inv.invoice_number}`}
        showUploadByDefault
      />

      <CommunicationSection
        targetType="invoice"
        customerId={inv.customer_id}
        customerName={inv.customer_name}
        invoiceId={inv.id}
      />

      <Card>
        <CardBody className="space-y-3">
          <button
            type="button"
            className="text-sm font-medium text-brand hover:underline"
            onClick={() => setShowHistory((v) => !v)}
          >
            {showHistory ? "Hide change history" : "Show change history"}
          </button>
          {showHistory && <HistoryPanel invoiceId={inv.id} />}
        </CardBody>
      </Card>

      {dialog === "credit" && <CreditNoteModal invoice={inv} onClose={() => setDialog(null)} />}
      {dialog === "correct" && <CorrectInvoiceModal invoice={inv} onClose={() => setDialog(null)} />}
      <PaymentFormModal
        open={dialog === "payment"}
        onClose={() => setDialog(null)}
        fixedCustomerId={inv.customer_id}
        preselectInvoiceId={inv.id}
      />
    </div>
  );
}
