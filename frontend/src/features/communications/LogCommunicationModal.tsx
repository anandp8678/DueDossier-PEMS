import { type FormEvent, useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextInput } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useCustomerDetail } from "@/features/customers/useCustomers";
import { useEvidenceList } from "@/features/evidence/useEvidence";
import { useInvoices } from "@/features/receivables/useReceivables";
import { mutationErrors } from "@/features/receivables/shared";
import {
  isFutureIstDatetimeInput,
  istDatetimeInputToUtcIso,
  nowIstDatetimeInput,
  todayIstIsoDate,
} from "@/lib/dates";
import { formatInr } from "@/lib/money";
import {
  CHANNEL_OPTIONS,
  type ChannelSlug,
  DIRECTION_OPTIONS,
  type DirectionSlug,
  OUTCOME_OPTIONS,
  type OutcomeSlug,
  RECORDING_CONSENT_NOTICE,
} from "./api";
import { useCreateReminder, useLogCommunication } from "./useCommunications";

export function LogCommunicationModal({
  open,
  onClose,
  customerId,
  customerName,
  preselectInvoiceIds = [],
  defaultChannel = "phone_call",
  defaultSummary = "",
  reminderId,
}: {
  open: boolean;
  onClose: () => void;
  customerId: string;
  customerName?: string;
  preselectInvoiceIds?: string[];
  defaultChannel?: ChannelSlug;
  defaultSummary?: string;
  reminderId?: string;
}) {
  const customerQuery = useCustomerDetail(open ? customerId : "");
  const invoicesQuery = useInvoices(open ? { customerId } : {});
  const evidenceQuery = useEvidenceList({});
  const logMut = useLogCommunication();
  const reminderMut = useCreateReminder();

  const [channel, setChannel] = useState<ChannelSlug>(defaultChannel);
  const [direction, setDirection] = useState<DirectionSlug>("outbound");
  const [contactId, setContactId] = useState("");
  const [occurredInput, setOccurredInput] = useState(() => nowIstDatetimeInput());
  const [outcome, setOutcome] = useState<OutcomeSlug>("promised_to_pay");
  const [summary, setSummary] = useState(defaultSummary);
  const [selectedInvoices, setSelectedInvoices] = useState<string[]>(preselectInvoiceIds);
  const [selectedEvidence, setSelectedEvidence] = useState<string[]>([]);
  const [addNextReminder, setAddNextReminder] = useState(false);
  const [nextDueDate, setNextDueDate] = useState(() => todayIstIsoDate());
  const [nextNote, setNextNote] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const preselectKey = preselectInvoiceIds.join(",");

  useEffect(() => {
    if (!open) return;
    setChannel(defaultChannel);
    setDirection("outbound");
    setContactId("");
    setOccurredInput(nowIstDatetimeInput());
    setOutcome("promised_to_pay");
    setSummary(defaultSummary);
    setSelectedInvoices(preselectKey ? preselectKey.split(",") : []);
    setSelectedEvidence([]);
    setAddNextReminder(false);
    setNextDueDate(todayIstIsoDate());
    setNextNote("");
    setLocalError(null);
  }, [open, customerId, defaultChannel, defaultSummary, preselectKey]);

  const contacts = customerQuery.data?.contacts ?? [];
  const invoices = invoicesQuery.data?.items ?? [];
  const evidenceItems = (evidenceQuery.data?.items ?? []).filter((ev) => !ev.removed_at);
  const hasFutureWarning = isFutureIstDatetimeInput(occurredInput);
  const hasAudioSelected = selectedEvidence.some(
    (id) => evidenceItems.find((ev) => ev.id === id)?.is_audio,
  );
  const errors = mutationErrors(
    logMut.error ?? reminderMut.error,
    localError,
    "Could not save follow-up entry.",
  );

  function toggleId(list: string[], id: string, setter: (next: string[]) => void) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    const utcIso = istDatetimeInputToUtcIso(occurredInput);
    if (!utcIso) {
      setLocalError("Enter when the call or message happened (date and time).");
      return;
    }
    if (isFutureIstDatetimeInput(occurredInput)) {
      setLocalError(
        "When it happened cannot be in the future — use a follow-up reminder for upcoming calls.",
      );
      return;
    }
    if (!summary.trim()) {
      setLocalError("Enter a brief factual summary of what happened or was agreed.");
      return;
    }
    if (addNextReminder && !nextNote.trim()) {
      setLocalError("Enter a short note for the next follow-up reminder, or uncheck it.");
      return;
    }

    try {
      await logMut.mutateAsync({
        customer_id: customerId,
        channel,
        direction,
        outcome,
        occurred_at: utcIso,
        summary: summary.trim(),
        contact_id: contactId || null,
        invoice_ids: selectedInvoices,
        evidence_ids: selectedEvidence,
        reminder_id: reminderId ?? null,
      });
      if (addNextReminder) {
        await reminderMut.mutateAsync({
          customer_id: customerId,
          invoice_id: selectedInvoices[0] ?? null,
          due_date: nextDueDate,
          note: nextNote.trim(),
        });
      }
      onClose();
    } catch {
      // Displayed via errors.general / errors.fields.
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Log follow-up"
      subtitle={`Record a call, message, or visit${customerName ? ` with ${customerName}` : ""}. Saved entries cannot be silently overwritten.`}
    >
      {errors.general && (
        <Alert variant="error" className="mb-4">
          {errors.general}
        </Alert>
      )}
      {hasFutureWarning && (
        <Alert variant="warning" className="mb-4">
          This date and time is in the future. Log entries record what already happened; create a
          Follow-up Reminder instead for upcoming calls.
        </Alert>
      )}
      {hasAudioSelected && (
        <Alert variant="warning" className="mb-4">
          {RECORDING_CONSENT_NOTICE}
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="comm-channel" label="Type" error={errors.fields.channel} required>
            <SelectInput
              id="comm-channel"
              value={channel}
              onChange={(e) => setChannel(e.target.value as ChannelSlug)}
            >
              {CHANNEL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field id="comm-direction" label="Direction" error={errors.fields.direction} required>
            <SelectInput
              id="comm-direction"
              value={direction}
              onChange={(e) => setDirection(e.target.value as DirectionSlug)}
            >
              {DIRECTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field id="comm-outcome" label="Outcome" error={errors.fields.outcome} required>
            <SelectInput
              id="comm-outcome"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value as OutcomeSlug)}
            >
              {OUTCOME_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </SelectInput>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="comm-contact" label="Contact person" hint="Optional (from customer's contacts)">
            <SelectInput
              id="comm-contact"
              value={contactId}
              onChange={(e) => setContactId(e.target.value)}
            >
              <option value="">General / not specified</option>
              {contacts.map((ct) => (
                <option key={ct.id} value={ct.id}>
                  {ct.name}
                  {ct.role ? ` · ${ct.role}` : ""}
                  {ct.phone ? ` (${ct.phone})` : ""}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field
            id="comm-occurred"
            label="When it happened (IST)"
            hint="Kept separate from when you entered it"
            error={errors.fields.occurred_at}
            required
          >
            <TextInput
              id="comm-occurred"
              type="datetime-local"
              value={occurredInput}
              onChange={(e) => setOccurredInput(e.target.value)}
            />
          </Field>
        </div>

        <Field
          id="comm-summary"
          label="What happened / what was said"
          error={errors.fields.summary}
          required
        >
          <textarea
            id="comm-summary"
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            maxLength={2000}
            placeholder="Accounts manager said payment will be released after the 15th."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-ink shadow-xs focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
          />
        </Field>

        {invoices.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">
              Linked invoices (optional)
            </p>
            <div className="grid max-h-32 gap-1.5 overflow-y-auto rounded-md border border-slate-200 bg-surface p-2.5 sm:grid-cols-2">
              {invoices.map((inv) => (
                <label key={inv.id} className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={selectedInvoices.includes(inv.id)}
                    onChange={() => toggleId(selectedInvoices, inv.id, setSelectedInvoices)}
                    className="h-4 w-4 rounded border-slate-300 text-brand"
                  />
                  <span className="truncate">
                    {inv.invoice_number} ({formatInr(inv.balance_inr)} owed)
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {evidenceItems.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">
              Attach stored evidence (optional)
            </p>
            <div className="grid max-h-32 gap-1.5 overflow-y-auto rounded-md border border-slate-200 bg-surface p-2.5 sm:grid-cols-2">
              {evidenceItems.map((ev) => (
                <label key={ev.id} className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={selectedEvidence.includes(ev.id)}
                    onChange={() => toggleId(selectedEvidence, ev.id, setSelectedEvidence)}
                    className="h-4 w-4 rounded border-slate-300 text-brand"
                  />
                  <span className="truncate">
                    {ev.title}
                    {ev.is_audio ? " (audio)" : ""}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-md border border-slate-200 bg-surface p-3">
          <label className="flex items-center gap-2 text-sm font-medium text-ink">
            <input
              type="checkbox"
              checked={addNextReminder}
              onChange={(e) => setAddNextReminder(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-brand"
            />
            <span>Also set a follow-up reminder</span>
          </label>
          {addNextReminder && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field id="comm-next-date" label="Remind on (IST)">
                <TextInput
                  id="comm-next-date"
                  type="date"
                  value={nextDueDate}
                  onChange={(e) => setNextDueDate(e.target.value)}
                />
              </Field>
              <Field id="comm-next-note" label="Reminder note">
                <TextInput
                  id="comm-next-note"
                  value={nextNote}
                  onChange={(e) => setNextNote(e.target.value)}
                  maxLength={300}
                  placeholder="Call again if UTR not received"
                />
              </Field>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={logMut.isPending || reminderMut.isPending}>
            {logMut.isPending ? "Saving…" : "Save follow-up"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
