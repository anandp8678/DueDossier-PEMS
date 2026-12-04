import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SelectInput, TextInput } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { formatDateIn } from "@/lib/dates";
import { AmendCommunicationModal } from "./AmendCommunicationModal";
import {
  CHANNEL_OPTIONS,
  type CommunicationEntry,
  type FollowUpReminder,
  OUTCOME_OPTIONS,
} from "./api";
import { CommunicationTimelineRows, reminderBucketBadge } from "./CommunicationSection";
import { LogCommunicationModal } from "./LogCommunicationModal";
import { ReminderFormModal } from "./ReminderFormModal";
import {
  useCancelReminder,
  useCommunications,
  useCompleteReminder,
  useReminders,
} from "./useCommunications";

export function FollowUpsPage() {
  const [bucketFilter, setBucketFilter] = useState<
    "" | "overdue" | "due_today" | "due_tomorrow" | "upcoming"
  >("");
  const [channel, setChannel] = useState("");
  const [outcome, setOutcome] = useState("");
  const [query, setQuery] = useState("");
  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const [amending, setAmending] = useState<CommunicationEntry | null>(null);
  const [promptForRem, setPromptForRem] = useState<FollowUpReminder | null>(null);
  const [loggingReminder, setLoggingReminder] = useState<FollowUpReminder | null>(null);

  const remQuery = useReminders({ status: "open", bucket: bucketFilter });
  const commQuery = useCommunications({ channel, outcome, query, recordView: true });
  const completeMut = useCompleteReminder();
  const cancelMut = useCancelReminder();

  async function handleComplete(rem: FollowUpReminder) {
    await completeMut.mutateAsync({ reminderId: rem.id });
    setPromptForRem(rem);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Follow-ups & reminders"
        description="In-app follow-up schedule in India time and full chronological contact log."
        primaryAction={
          <Button type="button" onClick={() => setReminderModalOpen(true)}>
            Add reminder
          </Button>
        }
      />

      {remQuery.data && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardBody>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Overdue</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-red-800">
                {remQuery.data.overdue_count}
              </p>
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Due today ({formatDateIn(remQuery.data.today_ist)})
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                {remQuery.data.due_today_count}
              </p>
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Due tomorrow</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                {remQuery.data.due_tomorrow_count}
              </p>
            </CardBody>
          </Card>
        </div>
      )}

      {promptForRem && (
        <Alert variant="success">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Marked reminder for <strong>{promptForRem.customer_name}</strong> done. Log what
              happened on the call?
            </span>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setLoggingReminder(promptForRem);
                setPromptForRem(null);
              }}
            >
              Log follow-up
            </Button>
          </div>
        </Alert>
      )}

      <Card>
        <CardHeader
          title="Open reminders"
          meta={
            <div className="w-40">
              <label htmlFor="rem-bucket-filter" className="sr-only">
                Filter reminder due window
              </label>
              <SelectInput
                id="rem-bucket-filter"
                value={bucketFilter}
                onChange={(e) =>
                  setBucketFilter(
                    e.target.value as "" | "overdue" | "due_today" | "due_tomorrow" | "upcoming",
                  )
                }
              >
                <option value="">All open</option>
                <option value="overdue">Overdue</option>
                <option value="due_today">Due today</option>
                <option value="due_tomorrow">Due tomorrow</option>
                <option value="upcoming">Later</option>
              </SelectInput>
            </div>
          }
        />
        <CardBody>
          {remQuery.isPending && <p className="text-sm text-muted">Loading reminders…</p>}
          {remQuery.isError && <Alert variant="error">Could not load reminders.</Alert>}
          {remQuery.data && remQuery.data.items.length === 0 && (
            <p className="text-sm text-muted">No open reminders matching this filter.</p>
          )}
          {remQuery.data && remQuery.data.items.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {remQuery.data.items.map((rem) => {
                const badge = reminderBucketBadge(rem.bucket);
                return (
                  <li
                    key={rem.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 text-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-xs font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <Link
                          to={`/customers/${rem.customer_id}`}
                          className="font-semibold text-brand hover:underline"
                        >
                          {rem.customer_name}
                        </Link>
                        {rem.invoice_id && rem.invoice_label && (
                          <Link
                            to={`/invoices/${rem.invoice_id}`}
                            className="text-xs text-brand hover:underline"
                          >
                            {rem.invoice_label}
                          </Link>
                        )}
                      </div>
                      <p className="mt-1 text-ink">{rem.note}</p>
                      <p className="text-xs text-muted">Due {formatDateIn(rem.due_date)}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={completeMut.isPending}
                        onClick={() => handleComplete(rem)}
                      >
                        Mark done
                      </Button>
                      <button
                        type="button"
                        disabled={cancelMut.isPending}
                        onClick={() => cancelMut.mutate(rem.id)}
                        className="px-2 py-1 text-xs text-muted hover:underline"
                      >
                        Dismiss
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="All communication history" />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-[200px] flex-1">
              <label htmlFor="all-comm-q" className="sr-only">
                Search communication logs
              </label>
              <TextInput
                id="all-comm-q"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search customer, summary, or invoice…"
              />
            </div>
            <div className="w-full sm:w-44">
              <SelectInput value={channel} onChange={(e) => setChannel(e.target.value)}>
                <option value="">All types</option>
                {CHANNEL_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </SelectInput>
            </div>
            <div className="w-full sm:w-44">
              <SelectInput value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                <option value="">All outcomes</option>
                {OUTCOME_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </SelectInput>
            </div>
          </div>

          {commQuery.isPending && <p className="text-sm text-muted">Loading logs…</p>}
          {commQuery.isError && <Alert variant="error">Could not load communication logs.</Alert>}
          {commQuery.data && commQuery.data.items.length === 0 && (
            <p className="text-sm text-muted">No follow-ups logged yet.</p>
          )}
          {commQuery.data && commQuery.data.items.length > 0 && (
            <CommunicationTimelineRows
              items={commQuery.data.items}
              showCustomer
              onAmend={(entry) => setAmending(entry)}
            />
          )}
        </CardBody>
      </Card>

      <ReminderFormModal open={reminderModalOpen} onClose={() => setReminderModalOpen(false)} />
      {amending && <AmendCommunicationModal entry={amending} onClose={() => setAmending(null)} />}
      {loggingReminder && (
        <LogCommunicationModal
          open
          onClose={() => setLoggingReminder(null)}
          customerId={loggingReminder.customer_id}
          customerName={loggingReminder.customer_name}
          preselectInvoiceIds={loggingReminder.invoice_id ? [loggingReminder.invoice_id] : []}
          defaultSummary={`Follow-up (${loggingReminder.note}): `}
        />
      )}
    </div>
  );
}
