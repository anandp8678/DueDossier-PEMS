import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SelectInput } from "@/components/ui/input";
import { formatDateIn, formatDateTimeIn } from "@/lib/dates";
import { AmendCommunicationModal } from "./AmendCommunicationModal";
import {
  CHANNEL_OPTIONS,
  type CommunicationEntry,
  type FollowUpReminder,
  OUTCOME_OPTIONS,
  channelLabel,
  directionLabel,
  outcomeLabel,
} from "./api";
import { LogCommunicationModal } from "./LogCommunicationModal";
import { MessageHelperModal } from "./MessageHelperModal";
import { ReminderFormModal } from "./ReminderFormModal";
import {
  useCancelReminder,
  useCommunications,
  useCompleteReminder,
  useReminders,
} from "./useCommunications";

export function reminderBucketBadge(bucket: string): { label: string; className: string } {
  switch (bucket) {
    case "overdue":
      return { label: "Overdue", className: "border-red-200 bg-red-50 text-red-800" };
    case "due_today":
      return { label: "Due today", className: "border-amber-300 bg-amber-50 text-amber-950" };
    case "due_tomorrow":
      return { label: "Due tomorrow", className: "border-sky-200 bg-sky-50 text-sky-900" };
    default:
      return { label: "Upcoming", className: "border-slate-200 bg-slate-50 text-muted" };
  }
}

export function CommunicationTimelineRows({
  items,
  showCustomer = false,
  onAmend,
}: {
  items: CommunicationEntry[];
  showCustomer?: boolean;
  onAmend: (entry: CommunicationEntry) => void;
}) {
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((entry) => (
        <li key={entry.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-ink">
                {channelLabel(entry.effective_channel)}
              </span>
              <span className="rounded border border-slate-200 px-2 py-0.5 text-muted">
                {directionLabel(entry.effective_direction)}
              </span>
              <span className="rounded border border-slate-200 bg-surface px-2 py-0.5 font-medium text-ink">
                {outcomeLabel(entry.effective_outcome)}
              </span>
              {entry.has_amendments && (
                <span className="rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-900">
                  Amended ({entry.amendments.length})
                </span>
              )}
              {showCustomer && (
                <Link
                  to={`/customers/${entry.customer_id}`}
                  className="font-semibold text-brand hover:underline"
                >
                  {entry.customer_name}
                </Link>
              )}
            </div>
            <button
              type="button"
              onClick={() => onAmend(entry)}
              className="text-xs font-medium text-brand hover:underline"
            >
              Correct entry
            </button>
          </div>

          <p className="text-sm text-ink whitespace-pre-wrap">{entry.effective_summary}</p>

          <div className="text-xs text-muted space-y-1">
            <p>
              Happened: <span className="text-ink">{formatDateTimeIn(entry.effective_occurred_at)}</span>
              {" · "}Entered: {formatDateTimeIn(entry.recorded_at)}
              {entry.contact_name && (
                <>
                  {" · "}With: <span className="text-ink">{entry.contact_name}</span>
                  {entry.contact_phone && ` (${entry.contact_phone})`}
                </>
              )}
            </p>

            {(entry.invoice_links.length > 0 || entry.evidence_links.length > 0) && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {entry.invoice_links.map((inv) => (
                  <Link
                    key={inv.id}
                    to={`/invoices/${inv.invoice_id}`}
                    className="rounded border border-slate-200 bg-surface px-2 py-0.5 text-brand hover:underline"
                  >
                    Invoice {inv.invoice_number}
                  </Link>
                ))}
                {entry.evidence_links.map((ev) => (
                  <Link
                    key={ev.id}
                    to={`/evidence?highlight=${ev.evidence_id}`}
                    className="rounded border border-slate-200 bg-surface px-2 py-0.5 text-ink hover:underline"
                  >
                    Evidence: {ev.evidence_title} ({ev.short_sha256})
                  </Link>
                ))}
              </div>
            )}
          </div>

          {entry.has_audio_recording && entry.recording_consent_notice && (
            <Alert variant="warning" className="text-xs">
              {entry.recording_consent_notice}
            </Alert>
          )}

          {entry.has_amendments && (
            <div className="rounded border border-slate-200 bg-surface px-3 py-2 text-xs">
              <p className="font-medium text-muted">
                Original saved text ({formatDateTimeIn(entry.occurred_at)}):{" "}
                <span className="font-normal text-ink">{entry.summary}</span>
              </p>
              <ul className="mt-1.5 space-y-1 border-t border-slate-200/70 pt-1.5">
                {entry.amendments.map((am) => (
                  <li key={am.id} className="text-muted">
                    <span className="font-medium text-ink">Amendment</span> (
                    {formatDateTimeIn(am.recorded_at)} · {am.amended_by_email || "owner"}):{" "}
                    {am.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export function CommunicationSection({
  targetType,
  customerId,
  customerName,
  invoiceId,
  availableInvoices = [],
}: {
  targetType: "customer" | "invoice";
  customerId: string;
  customerName: string;
  invoiceId?: string;
  availableInvoices?: { id: string; invoice_number: string }[];
}) {
  const [channelFilter, setChannelFilter] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("");
  const [logOpen, setLogOpen] = useState(false);
  const [logInitialSummary, setLogInitialSummary] = useState("");
  const [logPreselectInvoiceIds, setLogPreselectInvoiceIds] = useState<string[]>(
    invoiceId ? [invoiceId] : [],
  );
  const [reminderOpen, setReminderOpen] = useState(false);
  const [helperInvoiceId, setHelperInvoiceId] = useState<string | null>(null);
  const [amending, setAmending] = useState<CommunicationEntry | null>(null);
  const [completedPrompt, setCompletedPrompt] = useState<FollowUpReminder | null>(null);

  const commQuery = useCommunications({
    customerId: targetType === "customer" ? customerId : undefined,
    invoiceId: targetType === "invoice" ? invoiceId : undefined,
    channel: channelFilter,
    outcome: outcomeFilter,
    recordView: true,
  });
  const remQuery = useReminders({
    status: "open",
    customerId: targetType === "customer" ? customerId : undefined,
    invoiceId: targetType === "invoice" ? invoiceId : undefined,
  });
  const completeMut = useCompleteReminder();
  const cancelMut = useCancelReminder();

  const helperTargetInvoiceId = invoiceId ?? availableInvoices[0]?.id ?? "";

  async function handleMarkDone(rem: FollowUpReminder) {
    await completeMut.mutateAsync({ reminderId: rem.id });
    setCompletedPrompt(rem);
  }

  return (
    <Card>
      <CardHeader
        title="Follow-ups & reminders"
        subtitle="Recording-only contact log (immutable originals with visible amendments)."
        meta={
          <div className="flex flex-wrap gap-2">
            {helperTargetInvoiceId && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setHelperInvoiceId(helperTargetInvoiceId)}
              >
                Message helper
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={() => setReminderOpen(true)}>
              Add reminder
            </Button>
            <Button
              type="button"
              onClick={() => {
                setLogInitialSummary("");
                setLogPreselectInvoiceIds(invoiceId ? [invoiceId] : []);
                setLogOpen(true);
              }}
            >
              Log follow-up
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-5">
        {completedPrompt && (
          <Alert variant="success">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Reminder marked done ({completedPrompt.note}). Want to log what happened on that
                follow-up?
              </span>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setLogInitialSummary(`Follow-up (${completedPrompt.note}): `);
                  setLogPreselectInvoiceIds(
                    completedPrompt.invoice_id
                      ? [completedPrompt.invoice_id]
                      : invoiceId
                        ? [invoiceId]
                        : [],
                  );
                  setCompletedPrompt(null);
                  setLogOpen(true);
                }}
              >
                Log follow-up now
              </Button>
            </div>
          </Alert>
        )}

        {remQuery.data && remQuery.data.items.length > 0 && (
          <div className="rounded-md border border-slate-200 bg-surface p-3.5">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
              Open reminders
            </p>
            <ul className="divide-y divide-slate-200/70">
              {remQuery.data.items.map((rem) => {
                const badge = reminderBucketBadge(rem.bucket);
                return (
                  <li
                    key={rem.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0 text-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-xs font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="font-medium text-ink">{rem.note}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        Due {formatDateIn(rem.due_date)}
                        {rem.invoice_label ? ` · ${rem.invoice_label}` : ""}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={completeMut.isPending}
                        onClick={() => handleMarkDone(rem)}
                      >
                        Mark done
                      </Button>
                      <button
                        type="button"
                        disabled={cancelMut.isPending}
                        onClick={() => cancelMut.mutate(rem.id)}
                        className="px-2 py-1 text-xs text-muted hover:text-ink hover:underline"
                      >
                        Dismiss
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-48">
            <label htmlFor={`comm-ch-${targetType}`} className="sr-only">
              Filter by channel
            </label>
            <SelectInput
              id={`comm-ch-${targetType}`}
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
            >
              <option value="">All types</option>
              {CHANNEL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectInput>
          </div>
          <div className="w-full sm:w-48">
            <label htmlFor={`comm-out-${targetType}`} className="sr-only">
              Filter by outcome
            </label>
            <SelectInput
              id={`comm-out-${targetType}`}
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value)}
            >
              <option value="">All outcomes</option>
              {OUTCOME_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectInput>
          </div>
        </div>

        {commQuery.isPending && <p className="text-sm text-muted">Loading follow-ups…</p>}
        {commQuery.isError && <Alert variant="error">Could not load communication logs.</Alert>}
        {commQuery.data && commQuery.data.items.length === 0 && (
          <p className="rounded-md border border-dashed border-slate-200 bg-surface px-4 py-6 text-center text-sm text-muted">
            No follow-ups logged yet.
          </p>
        )}
        {commQuery.data && commQuery.data.items.length > 0 && (
          <CommunicationTimelineRows
            items={commQuery.data.items}
            onAmend={(entry) => setAmending(entry)}
          />
        )}
      </CardBody>

      <LogCommunicationModal
        open={logOpen}
        onClose={() => setLogOpen(false)}
        customerId={customerId}
        customerName={customerName}
        preselectInvoiceIds={logPreselectInvoiceIds}
        defaultSummary={logInitialSummary}
      />
      <ReminderFormModal
        open={reminderOpen}
        onClose={() => setReminderOpen(false)}
        fixedCustomerId={customerId}
        fixedInvoiceId={invoiceId}
      />
      {helperInvoiceId && (
        <MessageHelperModal
          open
          onClose={() => setHelperInvoiceId(null)}
          invoiceId={helperInvoiceId}
          onLogSent={(draft) => {
            setLogInitialSummary(`Sent follow-up reminder (${draft.label})`);
            setLogPreselectInvoiceIds([helperInvoiceId]);
            setLogOpen(true);
          }}
        />
      )}
      {amending && <AmendCommunicationModal entry={amending} onClose={() => setAmending(null)} />}
    </Card>
  );
}
