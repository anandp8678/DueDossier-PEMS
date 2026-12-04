import { type FormEvent, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextInput } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { mutationErrors } from "@/features/receivables/shared";
import { formatDateTimeIn } from "@/lib/dates";
import {
  CHANNEL_OPTIONS,
  type ChannelSlug,
  type CommunicationEntry,
  OUTCOME_OPTIONS,
  type OutcomeSlug,
  channelLabel,
  outcomeLabel,
} from "./api";
import { useAmendCommunication } from "./useCommunications";

export function AmendCommunicationModal({
  entry,
  onClose,
}: {
  entry: CommunicationEntry;
  onClose: () => void;
}) {
  const amend = useAmendCommunication(entry.id);
  const [reason, setReason] = useState("");
  const [summary, setSummary] = useState(entry.effective_summary);
  const [outcome, setOutcome] = useState<OutcomeSlug>(entry.effective_outcome as OutcomeSlug);
  const [channel, setChannel] = useState<ChannelSlug>(entry.effective_channel as ChannelSlug);
  const [localError, setLocalError] = useState<string | null>(null);

  const errors = mutationErrors(amend.error, localError, "Could not add amendment.");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    if (!reason.trim()) {
      setLocalError("Say why this follow-up entry is being amended.");
      return;
    }
    const payload: {
      reason: string;
      summary?: string;
      outcome?: string;
      channel?: string;
    } = { reason: reason.trim() };
    if (summary.trim() !== entry.effective_summary) payload.summary = summary.trim();
    if (outcome !== entry.effective_outcome) payload.outcome = outcome;
    if (channel !== entry.effective_channel) payload.channel = channel;

    if (!payload.summary && !payload.outcome && !payload.channel) {
      setLocalError("Change at least the summary, outcome, or channel before saving an amendment.");
      return;
    }

    try {
      await amend.mutateAsync(payload);
      onClose();
    } catch {
      // Displayed via errors.
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title="Correct follow-up entry"
      subtitle="Saved logs cannot be overwritten. Adding an amendment preserves the original text and writes to the Action Diary."
    >
      <div className="mb-4 rounded-md border border-slate-200 bg-surface p-3.5 text-sm">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">
          Locked original entry ({formatDateTimeIn(entry.occurred_at)})
        </p>
        <p className="mt-1 text-ink">{entry.summary}</p>
        <p className="mt-1 text-xs text-muted">
          {channelLabel(entry.channel)} · {outcomeLabel(entry.outcome)} · Entered{" "}
          {formatDateTimeIn(entry.recorded_at)}
        </p>
      </div>

      {errors.general && (
        <Alert variant="error" className="mb-4">
          {errors.general}
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Field id="amend-reason" label="Reason for correction" error={errors.fields.reason} required>
          <TextInput
            id="amend-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            placeholder="Buyer later confirmed 18th instead of 15th"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="amend-channel" label="Channel">
            <SelectInput
              id="amend-channel"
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
          <Field id="amend-outcome" label="Outcome">
            <SelectInput
              id="amend-outcome"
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
        <Field id="amend-summary" label="Amended summary" error={errors.fields.summary}>
          <textarea
            id="amend-summary"
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            maxLength={2000}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-ink shadow-xs focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
          />
        </Field>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={amend.isPending}>
            {amend.isPending ? "Saving amendment…" : "Save amendment"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
