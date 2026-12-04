import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { CheckCircleIcon } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import type { FollowUpReminder } from "@/features/communications/api";
import { reminderBucketBadge } from "@/features/communications/CommunicationSection";
import { LogCommunicationModal } from "@/features/communications/LogCommunicationModal";
import { useCompleteReminder, useReminders } from "@/features/communications/useCommunications";
import type {
  BusinessHomeData,
  DashboardSummary,
  Stage3Summary,
} from "@/features/workspace/api";
import { useWorkspaceHome } from "@/features/workspace/useWorkspace";
import { formatDateIn } from "@/lib/dates";
import { inrToPaise } from "@/lib/invoice";
import { formatInr } from "@/lib/money";

function PrimaryLinkButton({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center justify-center rounded-md bg-brand px-4 py-2.5 text-sm font-medium text-brand-fg hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      {children}
    </Link>
  );
}

function OnboardingHome({ home }: { home: BusinessHomeData }) {
  const { business, capabilities, onboarding } = home;

  const primaryAction =
    onboarding.has_business_details && capabilities.parties ? (
      <PrimaryLinkButton to="/customers?new=1">Add customer</PrimaryLinkButton>
    ) : (
      <PrimaryLinkButton to="/settings">
        {onboarding.has_business_details ? "Review business details" : "Add business details"}
      </PrimaryLinkButton>
    );

  return (
    <div>
      <PageHeader
        title={`Welcome, ${business.name}`}
        description="Start with three simple steps so your payment records and due dates stay organised."
        primaryAction={primaryAction}
      />

      <Card>
        <CardHeader
          title="Getting started"
          subtitle="Complete these steps at your own pace."
        />
        <CardBody className="p-0 sm:p-0">
          <ol className="divide-y divide-slate-100">
            <li className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-300 text-sm font-semibold text-ink"
                >
                  {onboarding.has_business_details ? (
                    <CheckCircleIcon className="h-5 w-5 text-emerald-700" />
                  ) : (
                    "1"
                  )}
                </span>
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-ink">
                      Add your business details
                    </h3>
                    {onboarding.has_business_details && (
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                        Completed
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-muted">
                    {onboarding.has_business_details
                      ? "Business profile and optional tax details are saved."
                      : "Confirm your enterprise details and add GSTIN or Udyam number if applicable."}
                  </p>
                </div>
              </div>
              <Link
                to="/settings"
                className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-ink hover:bg-slate-50"
              >
                {onboarding.has_business_details ? "View in Settings" : "Open Settings"}
              </Link>
            </li>

            <li className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-300 text-sm font-semibold text-ink"
                >
                  {onboarding.has_customers ? (
                    <CheckCircleIcon className="h-5 w-5 text-emerald-700" />
                  ) : (
                    "2"
                  )}
                </span>
                <div className="space-y-0.5">
                  <h3 className="text-base font-semibold text-ink">Add your first customer</h3>
                  <p className="text-sm text-muted">
                    Keep buyer names, phone numbers, and GSTIN in one private workspace.
                  </p>
                </div>
              </div>
              {capabilities.parties ? (
                <Link
                  to="/customers?new=1"
                  className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-ink hover:bg-slate-50"
                >
                  Add customer
                </Link>
              ) : (
                <span className="rounded bg-slate-100 px-2.5 py-1 text-xs font-medium text-muted">
                  Available in Stage 3
                </span>
              )}
            </li>

            <li className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-300 text-sm font-semibold text-ink"
                >
                  {onboarding.has_transactions ? (
                    <CheckCircleIcon className="h-5 w-5 text-emerald-700" />
                  ) : (
                    "3"
                  )}
                </span>
                <div className="space-y-0.5">
                  <h3 className="text-base font-semibold text-ink">Record your first sale</h3>
                  <p className="text-sm text-muted">
                    Track delivery dates, credit terms, and payment due dates cleanly.
                  </p>
                </div>
              </div>
              {capabilities.commerce ? (
                <Link
                  to="/transactions?new=1"
                  className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-ink hover:bg-slate-50"
                >
                  Record sale
                </Link>
              ) : (
                <span className="rounded bg-slate-100 px-2.5 py-1 text-xs font-medium text-muted">
                  Available in Stage 3
                </span>
              )}
            </li>
          </ol>
        </CardBody>
      </Card>
    </div>
  );
}

function Stage3Overview({
  home,
  stage3,
}: {
  home: BusinessHomeData;
  stage3: Stage3Summary;
}) {
  return (
    <div>
      <PageHeader
        title="Home"
        description={`${home.business.name} — customers and transaction due dates`}
        primaryAction={
          home.capabilities.parties ? (
            <PrimaryLinkButton to="/customers?new=1">Add customer</PrimaryLinkButton>
          ) : undefined
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Customers"
            subtitle="Active buyer accounts"
            meta={`${stage3.customer_count} total`}
          />
          <CardBody>
            {stage3.customers.length === 0 ? (
              <p className="text-sm text-muted">No customers recorded yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {stage3.customers.map((customer) => (
                  <li key={customer.id} className="py-3 first:pt-0 last:pb-0">
                    <Link
                      to={`/customers/${customer.id}`}
                      className="text-base font-medium text-brand hover:underline"
                    >
                      {customer.name}
                    </Link>
                    {customer.subtitle && (
                      <p className="text-sm text-muted">{customer.subtitle}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Transactions & due dates"
            subtitle="All dates in Asia/Kolkata (DD-MM-YYYY)"
            meta={`${stage3.transaction_count} total`}
          />
          <CardBody>
            {stage3.upcoming_transactions.length === 0 ? (
              <p className="text-sm text-muted">No transactions recorded yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {stage3.upcoming_transactions.map((tx) => (
                  <li
                    key={tx.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="text-base font-medium text-ink">{tx.customer_name}</p>
                      <p className="text-sm text-muted">
                        {tx.reference} · Due {formatDateIn(tx.due_date)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-semibold tabular-nums text-ink">
                        {formatInr(tx.amount_inr)}
                      </p>
                      <span
                        className={
                          tx.is_overdue
                            ? "inline-block rounded bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800"
                            : "inline-block rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-muted"
                        }
                      >
                        {tx.is_overdue ? "Overdue" : "Upcoming"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function FollowUpsDuePanel() {
  const reminders = useReminders({ status: "open" });
  const complete = useCompleteReminder();
  const [promptRem, setPromptRem] = useState<FollowUpReminder | null>(null);
  const [logRem, setLogRem] = useState<FollowUpReminder | null>(null);

  const dueRows = (reminders.data?.items ?? []).filter(
    (r) => r.bucket === "overdue" || r.bucket === "due_today",
  );

  async function handleDone(rem: FollowUpReminder) {
    await complete.mutateAsync({ reminderId: rem.id });
    setPromptRem(rem);
  }

  return (
    <Card>
      <CardHeader
        title="Follow-ups due today"
        subtitle={
          reminders.data
            ? `${reminders.data.overdue_count} overdue · ${reminders.data.due_today_count} due today · ${reminders.data.due_tomorrow_count} due tomorrow`
            : "Reminders scheduled for today or overdue in India time"
        }
        meta={
          <Link to="/follow-ups" className="font-medium text-brand hover:underline">
            See all follow-ups
          </Link>
        }
      />
      <CardBody className="space-y-3">
        {promptRem && (
          <Alert variant="success">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Marked reminder for <strong>{promptRem.customer_name}</strong> done. Log the call
                you just made?
              </span>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setLogRem(promptRem);
                  setPromptRem(null);
                }}
              >
                Log follow-up
              </Button>
            </div>
          </Alert>
        )}

        {reminders.isPending && <p className="text-sm text-muted">Loading follow-ups…</p>}
        {reminders.isError && <Alert variant="error">Could not load reminders.</Alert>}
        {reminders.data && dueRows.length === 0 && (
          <p className="text-sm text-muted">No follow-ups due today or overdue right now.</p>
        )}
        {dueRows.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {dueRows.map((rem) => {
              const badge = reminderBucketBadge(rem.bucket);
              return (
                <li
                  key={rem.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-sm"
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
                    <p className="mt-0.5 text-ink">{rem.note}</p>
                    <p className="text-xs text-muted">Due {formatDateIn(rem.due_date)}</p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={complete.isPending}
                    onClick={() => handleDone(rem)}
                  >
                    Mark done
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </CardBody>

      {logRem && (
        <LogCommunicationModal
          open
          onClose={() => setLogRem(null)}
          customerId={logRem.customer_id}
          customerName={logRem.customer_name}
          preselectInvoiceIds={logRem.invoice_id ? [logRem.invoice_id] : []}
          defaultSummary={`Follow-up (${logRem.note}): `}
        />
      )}
    </Card>
  );
}

function Stage4Dashboard({
  home,
  dashboard,
}: {
  home: BusinessHomeData;
  dashboard: DashboardSummary;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Home"
        description={`${home.business.name} — receivables and overdue summary`}
        primaryAction={
          home.capabilities.receivables ? (
            <PrimaryLinkButton to="/payments?new=1">Record payment</PrimaryLinkButton>
          ) : undefined
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Total owed", value: dashboard.total_owed_inr, tone: "text-ink" },
          { label: "Total overdue", value: dashboard.total_overdue_inr, tone: "text-red-800" },
          { label: "Due this week", value: dashboard.due_this_week_inr, tone: "text-ink" },
          {
            label: "Received, last 30 days",
            value: dashboard.received_last_30_days_inr,
            tone: "text-emerald-800",
          },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardBody>
              <p className="text-sm font-medium text-muted">{stat.label}</p>
              <p className={`mt-1 text-2xl font-semibold tabular-nums ${stat.tone}`}>
                {formatInr(stat.value)}
              </p>
            </CardBody>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Ageing" subtitle="What is still owed, by days past the due date" />
          <CardBody>
            <AgeingBars buckets={dashboard.ageing_buckets} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Customers who owe the most" />
          <CardBody>
            {dashboard.top_debtors.length === 0 ? (
              <p className="text-sm text-muted">Nobody owes anything right now.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {dashboard.top_debtors.map((d) => (
                  <li key={d.customer_id} className="flex items-center justify-between gap-3 py-2.5">
                    <Link
                      to={`/customers/${d.customer_id}`}
                      className="font-medium text-ink hover:underline"
                    >
                      {d.customer_name}
                    </Link>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums text-ink">
                        {formatInr(d.balance_inr)}
                      </p>
                      {d.overdue_inr !== "0.00" && (
                        <p className="text-xs text-red-700">
                          {formatInr(d.overdue_inr)} overdue
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Most overdue"
          subtitle="Most days late first"
          meta={
            <Link to="/overdue" className="font-medium text-brand hover:underline">
              See all overdue
            </Link>
          }
        />
        <CardBody>
          {dashboard.overdue_items.length === 0 ? (
            <p className="text-sm text-muted">No overdue invoices right now.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {dashboard.overdue_items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="text-base font-medium text-ink">{item.customer_name}</p>
                    <p className="text-sm text-muted">
                      <Link to={`/invoices/${item.id}`} className="text-brand hover:underline">
                        {item.reference}
                      </Link>{" "}
                      · Due {formatDateIn(item.due_date)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-base font-semibold tabular-nums text-ink">
                      {formatInr(item.amount_inr)}
                    </p>
                    <p className="text-xs font-medium text-red-700">
                      {item.days_overdue} {item.days_overdue === 1 ? "day" : "days"} overdue
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {home.capabilities.communications && <FollowUpsDuePanel />}
    </div>
  );
}

/** One series (amount per bucket): one hue, values printed beside each bar, no legend. */
function AgeingBars({ buckets }: { buckets: DashboardSummary["ageing_buckets"] }) {
  if (buckets.length === 0) return <p className="text-sm text-muted">Nothing owed right now.</p>;
  const paise = buckets.map((b) => inrToPaise(b.amount_inr) ?? 0n);
  const max = paise.reduce((a, b) => (b > a ? b : a), 0n);
  return (
    <ul className="space-y-3">
      {buckets.map((b, i) => {
        const width = max > 0n ? Number((paise[i] * 1000n) / max) / 10 : 0;
        const to = b.key === "not_due" ? "/invoices" : `/overdue?bucket=${b.key}`;
        return (
          <li key={b.key || b.label}>
            <Link
              to={to}
              title={`${b.label}: ${formatInr(b.amount_inr)} on ${b.count} ${b.count === 1 ? "invoice" : "invoices"}`}
              className="group block rounded-md px-1 py-0.5 hover:bg-slate-50"
            >
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-ink">{b.label}</span>
                <span className="tabular-nums text-ink">
                  {formatInr(b.amount_inr)}{" "}
                  <span className="text-xs text-muted">({b.count})</span>
                </span>
              </div>
              <div className="mt-1 h-2.5 w-full rounded-full bg-slate-100">
                <div
                  className="h-2.5 rounded-full bg-brand group-hover:opacity-80"
                  style={{ width: `${width}%`, minWidth: paise[i] > 0n ? "4px" : 0 }}
                />
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function HomePage() {
  const homeQuery = useWorkspaceHome();

  if (homeQuery.isPending) {
    return <p className="text-base text-muted">Loading workspace…</p>;
  }

  if (homeQuery.isError || !homeQuery.data) {
    return (
      <div className="space-y-4">
        <Alert variant="error">Could not load your workspace summary.</Alert>
        <Button type="button" variant="secondary" onClick={() => homeQuery.refetch()}>
          Retry
        </Button>
      </div>
    );
  }

  const home = homeQuery.data;
  if (home.mode === "stage4_dashboard" && home.dashboard) {
    return <Stage4Dashboard home={home} dashboard={home.dashboard} />;
  }
  if (home.mode === "stage3_overview" && home.stage3) {
    return <Stage3Overview home={home} stage3={home.stage3} />;
  }
  return <OnboardingHome home={home} />;
}
