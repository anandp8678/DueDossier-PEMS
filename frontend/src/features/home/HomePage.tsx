import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import {
  BellIcon,
  CheckCircleIcon,
  ClockIcon,
  CustomersIcon,
  EvidenceIcon,
  InvoicesIcon,
  PaymentsIcon,
  TransactionsIcon,
} from "@/components/ui/icons";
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
import { formatDateIn, istGreeting, istHeroDateBanner } from "@/lib/dates";
import { inrToPaise } from "@/lib/invoice";
import { formatInr } from "@/lib/money";

function PrimaryLinkButton({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-[#2563eb] to-[#3b82f6] px-4 py-2.5 text-sm font-medium text-white shadow-[0_6px_16px_rgba(37,99,235,0.28)] transition hover:from-[#1d4ed8] hover:to-[#2563eb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      {children}
    </Link>
  );
}

function StatusEyebrow({ text }: { text: string }) {
  return (
    <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
      <span>{istHeroDateBanner()}</span>
      <span aria-hidden="true" className="text-slate-400">
        ·
      </span>
      <span className="inline-flex items-center gap-1.5 text-emerald-700">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-500" />
        {text}
      </span>
    </div>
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
    <div className="space-y-6">
      <PageHeader
        eyebrow={<StatusEyebrow text="Workspace setup" />}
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
          <ol className="divide-y divide-slate-200/60">
            <li className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-sm font-semibold text-ink shadow-xs"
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
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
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
                className="rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-sm font-medium text-ink shadow-xs hover:bg-slate-50"
              >
                {onboarding.has_business_details ? "View in Settings" : "Open Settings"}
              </Link>
            </li>

            <li className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-sm font-semibold text-ink shadow-xs"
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
                  className="rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-sm font-medium text-ink shadow-xs hover:bg-slate-50"
                >
                  Add customer
                </Link>
              ) : (
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-muted">
                  Available in Stage 3
                </span>
              )}
            </li>

            <li className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-sm font-semibold text-ink shadow-xs"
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
                  className="rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-sm font-medium text-ink shadow-xs hover:bg-slate-50"
                >
                  Record sale
                </Link>
              ) : (
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-muted">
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <StatusEyebrow text="Workspace active" />
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {istGreeting()}, <span className="text-brand">{home.business.name}</span>
          </h1>
          <p className="text-sm text-muted sm:text-base">
            Tracking{" "}
            <span className="font-semibold text-brand">{stage3.customer_count}</span>{" "}
            {stage3.customer_count === 1 ? "customer" : "customers"} and{" "}
            <span className="font-semibold text-brand">{stage3.transaction_count}</span> recorded{" "}
            {stage3.transaction_count === 1 ? "sale" : "sales"}.
          </p>
        </div>
        {home.capabilities.parties && (
          <div className="shrink-0">
            <PrimaryLinkButton to="/customers?new=1">Add customer</PrimaryLinkButton>
          </div>
        )}
      </div>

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
              <ul className="divide-y divide-slate-200/60">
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
              <ul className="divide-y divide-slate-200/60">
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
                            ? "inline-block rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-800"
                            : "inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-muted"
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
    <Card variant="dark" className="flex flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>Live</span>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-white">Follow-ups due today</h2>
          <p className="text-xs text-slate-300">
            {reminders.data
              ? `${reminders.data.overdue_count} overdue · ${reminders.data.due_today_count} due today · ${reminders.data.due_tomorrow_count} due tomorrow`
              : "Reminders scheduled for today or overdue in India time"}
          </p>
        </div>
        <Link
          to="/follow-ups"
          className="shrink-0 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white transition hover:bg-white/20"
        >
          See all follow-ups
        </Link>
      </div>

      <CardBody className="flex-1 space-y-3 p-5">
        <div className="flex items-baseline gap-2">
          <p className="text-3xl font-bold tabular-nums text-white">{dueRows.length}</p>
          <span className="text-xs text-slate-300">
            {dueRows.length === 1 ? "action pending now" : "actions pending now"}
          </span>
        </div>

        {promptRem && (
          <div
            role="status"
            className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 p-3 text-xs text-emerald-100"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Marked reminder for <strong>{promptRem.customer_name}</strong> done. Log the call
                you just made?
              </span>
              <Button
                type="button"
                variant="dark"
                className="px-2.5 py-1 text-xs"
                onClick={() => {
                  setLogRem(promptRem);
                  setPromptRem(null);
                }}
              >
                Log follow-up
              </Button>
            </div>
          </div>
        )}

        {reminders.isPending && <p className="text-sm text-slate-300">Loading follow-ups…</p>}
        {reminders.isError && (
          <Alert variant="error">Could not load reminders.</Alert>
        )}
        {reminders.data && dueRows.length === 0 && (
          <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-6 text-center text-sm text-slate-300">
            No follow-ups due today or overdue right now.
          </div>
        )}
        {dueRows.length > 0 && (
          <ul className="space-y-2.5">
            {dueRows.map((rem) => {
              const badge = reminderBucketBadge(rem.bucket);
              return (
                <li
                  key={rem.id}
                  className="flex flex-col gap-2.5 rounded-xl border border-white/10 bg-white/6 p-3.5 text-sm transition hover:bg-white/10"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <Link
                          to={`/customers/${rem.customer_id}`}
                          className="truncate font-semibold text-blue-200 hover:underline"
                        >
                          {rem.customer_name}
                        </Link>
                        {rem.invoice_id && rem.invoice_label && (
                          <Link
                            to={`/invoices/${rem.invoice_id}`}
                            className="rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-slate-200 hover:bg-white/20"
                          >
                            {rem.invoice_label}
                          </Link>
                        )}
                      </div>
                      <p className="text-sm text-white">{rem.note}</p>
                      <p className="text-xs text-slate-400">Due {formatDateIn(rem.due_date)}</p>
                    </div>
                    <Button
                      type="button"
                      variant="dark"
                      className="shrink-0 rounded-lg px-2.5 py-1 text-xs"
                      disabled={complete.isPending}
                      onClick={() => handleDone(rem)}
                    >
                      Mark done
                    </Button>
                  </div>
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

function LiveOverdueDarkCard({ dashboard }: { dashboard: DashboardSummary }) {
  return (
    <Card variant="dark" className="flex flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>Live</span>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-white">Collection queue</h2>
          <p className="text-xs text-slate-300">Priority overdue invoices</p>
        </div>
        <Link
          to="/overdue"
          className="shrink-0 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white transition hover:bg-white/20"
        >
          Open queue
        </Link>
      </div>
      <CardBody className="flex-1 space-y-3 p-5">
        <div>
          <p className="text-3xl font-bold tabular-nums text-white">
            {dashboard.overdue_items.length}
          </p>
          <p className="text-xs text-slate-300">
            {dashboard.overdue_items.length === 1 ? "invoice" : "invoices"} currently past due
          </p>
        </div>

        {dashboard.overdue_items.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-6 text-center text-sm text-slate-300">
            All open invoices are within credit terms.
          </div>
        ) : (
          <ul className="space-y-2">
            {dashboard.overdue_items.slice(0, 4).map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/6 px-3.5 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <Link
                    to={`/invoices/${item.id}`}
                    className="block truncate font-semibold text-blue-200 hover:underline"
                  >
                    {item.reference}
                  </Link>
                  <p className="truncate text-xs text-slate-300">{item.days_overdue}d late</p>
                </div>
                <span className="shrink-0 font-semibold tabular-nums text-white">
                  {formatInr(item.amount_inr)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

interface QuickTileDef {
  title: string;
  subtitle: string;
  to: string;
  enabled: boolean;
  icon: ReactNode;
}

function Stage4Dashboard({
  home,
  dashboard,
}: {
  home: BusinessHomeData;
  dashboard: DashboardSummary;
}) {
  const [chartView, setChartView] = useState<"bars" | "breakdown">("bars");
  const overdueCount = dashboard.overdue_items.length;

  const quickTiles: QuickTileDef[] = [
    {
      title: "Log payment",
      subtitle: "Allocate to invoices",
      to: "/payments?new=1",
      enabled: Boolean(home.capabilities.receivables),
      icon: <PaymentsIcon className="h-4.5 w-4.5" />,
    },
    {
      title: "Add an invoice",
      subtitle: "Track credit & balance",
      to: "/invoices?new=1",
      enabled: Boolean(home.capabilities.receivables),
      icon: <InvoicesIcon className="h-4.5 w-4.5" />,
    },
    {
      title: "Record a sale",
      subtitle: "Apply 45-day rule",
      to: "/transactions?new=1",
      enabled: Boolean(home.capabilities.commerce),
      icon: <TransactionsIcon className="h-4.5 w-4.5" />,
    },
    {
      title: "Add a customer",
      subtitle: `${home.onboarding.customer_count} saved buyers`,
      to: "/customers?new=1",
      enabled: Boolean(home.capabilities.parties),
      icon: <CustomersIcon className="h-4.5 w-4.5" />,
    },
    {
      title: "Evidence vault",
      subtitle: "SHA-256 tamper proof",
      to: "/evidence",
      enabled: Boolean(home.capabilities.evidence),
      icon: <EvidenceIcon className="h-4.5 w-4.5" />,
    },
    {
      title: "Follow-up tracker",
      subtitle: "Reminders & drafts",
      to: "/follow-ups",
      enabled: Boolean(home.capabilities.communications),
      icon: <BellIcon className="h-4.5 w-4.5" />,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <StatusEyebrow text="Workspace active" />
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {istGreeting()}, <span className="text-brand">{home.business.name}</span>
          </h1>
          <p className="text-sm text-muted sm:text-base">
            <span className="font-semibold text-brand">{overdueCount}</span>{" "}
            {overdueCount === 1 ? "invoice" : "invoices"} overdue,{" "}
            <span className="font-semibold text-brand">{dashboard.top_debtors.length}</span>{" "}
            open {dashboard.top_debtors.length === 1 ? "account" : "accounts"} owed across your
            receivables ledger.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Analytics view mode"
            className="inline-flex rounded-xl border border-white/80 bg-white/75 p-1 shadow-xs"
          >
            <button
              type="button"
              onClick={() => setChartView("bars")}
              className={
                chartView === "bars"
                  ? "rounded-lg bg-white px-3 py-1 text-xs font-semibold text-ink shadow-xs"
                  : "rounded-lg px-3 py-1 text-xs font-medium text-muted hover:text-ink"
              }
            >
              Vertical chart
            </button>
            <button
              type="button"
              onClick={() => setChartView("breakdown")}
              className={
                chartView === "breakdown"
                  ? "rounded-lg bg-white px-3 py-1 text-xs font-semibold text-ink shadow-xs"
                  : "rounded-lg px-3 py-1 text-xs font-medium text-muted hover:text-ink"
              }
            >
              Breakdown
            </button>
          </div>

          <Link
            to="/settings"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/80 bg-white/85 px-3 py-2 text-xs font-medium text-ink shadow-xs hover:bg-white"
          >
            <ClockIcon className="h-3.5 w-3.5 text-brand" />
            <span>Business details</span>
          </Link>

          {home.capabilities.receivables && (
            <PrimaryLinkButton to="/payments?new=1">Record payment</PrimaryLinkButton>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {quickTiles.map((tile) =>
          tile.enabled ? (
            <Link
              key={tile.title}
              to={tile.to}
              className="group flex items-center gap-3 rounded-2xl border border-white/80 bg-white/80 px-3.5 py-2.5 shadow-xs backdrop-blur-sm transition hover:-translate-y-0.5 hover:bg-white hover:shadow-md"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-brand transition group-hover:bg-brand group-hover:text-white">
                {tile.icon}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink">{tile.title}</span>
                <span className="block truncate text-xs text-muted">{tile.subtitle}</span>
              </span>
            </Link>
          ) : (
            <div
              key={tile.title}
              className="flex items-center gap-3 rounded-2xl border border-white/60 bg-white/50 px-4 py-3 opacity-65"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-muted">
                {tile.icon}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink">{tile.title}</span>
                <span className="block truncate text-xs text-muted">Next stage</span>
              </span>
            </div>
          ),
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardBody className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-brand" />
                  <span>Total owed · current receivables</span>
                </div>
                <div className="flex flex-wrap items-baseline gap-3">
                  <p className="text-3xl font-bold tracking-tight tabular-nums text-ink sm:text-4xl">
                    {formatInr(dashboard.total_owed_inr)}
                  </p>
                  <span
                    className={
                      dashboard.total_overdue_inr === "0.00"
                        ? "rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800"
                        : "rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-800"
                    }
                  >
                    {dashboard.total_overdue_inr === "0.00"
                      ? "None overdue"
                      : `${formatInr(dashboard.total_overdue_inr)} overdue`}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <div className="rounded-xl border border-slate-200/80 bg-[#f6f8fd] px-3 py-1.5">
                  <p className="text-[11px] font-medium text-muted">Due this week</p>
                  <p className="text-sm font-semibold tabular-nums text-ink">
                    {formatInr(dashboard.due_this_week_inr)}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-3 py-1.5">
                  <p className="text-[11px] font-medium text-emerald-800">Received, last 30 days</p>
                  <p className="text-sm font-semibold tabular-nums text-emerald-900">
                    {formatInr(dashboard.received_last_30_days_inr)}
                  </p>
                </div>
              </div>
            </div>

            {chartView === "bars" ? (
              <AgeingVerticalBars buckets={dashboard.ageing_buckets} />
            ) : (
              <AgeingBars buckets={dashboard.ageing_buckets} />
            )}

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { label: "Total owed", caption: `${dashboard.ageing_buckets.length} buckets` },
                { label: "Active debtors", caption: `${dashboard.top_debtors.length} buyers` },
                { label: "Customers", caption: `${home.onboarding.customer_count} total` },
                { label: "Transactions", caption: `${home.onboarding.transaction_count} sales` },
              ].map((pill) => (
                <div
                  key={pill.label}
                  className="rounded-xl border border-slate-200/70 bg-[#f5f7fc] px-3 py-2"
                >
                  <p className="text-[11px] text-muted">{pill.label}</p>
                  <p className="text-sm font-semibold text-ink">{pill.caption}</p>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>

        <div className="xl:col-span-1">
          {home.capabilities.communications ? (
            <FollowUpsDuePanel />
          ) : (
            <LiveOverdueDarkCard dashboard={dashboard} />
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Customers who owe the most"
            subtitle="Open receivable balance by customer"
          />
          <CardBody>
            {dashboard.top_debtors.length === 0 ? (
              <p className="text-sm text-muted">Nobody owes anything right now.</p>
            ) : (
              <ul className="divide-y divide-slate-200/60">
                {dashboard.top_debtors.map((d, idx) => (
                  <li key={d.customer_id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        aria-hidden="true"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-brand"
                      >
                        {idx + 1}
                      </span>
                      <Link
                        to={`/customers/${d.customer_id}`}
                        className="truncate font-medium text-ink hover:text-brand hover:underline"
                      >
                        {d.customer_name}
                      </Link>
                    </div>
                    <div className="text-right shrink-0">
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
              <ul className="divide-y divide-slate-200/60">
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
      </div>
    </div>
  );
}

/** Vertical bento bar chart matching the sample canvas, clickable per bucket. */
function AgeingVerticalBars({ buckets }: { buckets: DashboardSummary["ageing_buckets"] }) {
  if (buckets.length === 0) return <p className="text-sm text-muted">Nothing owed right now.</p>;
  const paise = buckets.map((b) => inrToPaise(b.amount_inr) ?? 0n);
  const max = paise.reduce((a, b) => (b > a ? b : a), 0n);
  const nonZeroCount = paise.filter((v) => v > 0n).length;

  return (
    <div className="rounded-2xl border border-slate-200/70 bg-[#f2f5fc] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>Ageing buckets (click a column to filter overdue)</span>
        <span className="font-medium text-ink">{nonZeroCount} active buckets</span>
      </div>

      <div className="relative grid grid-cols-2 gap-3 pt-4 sm:grid-cols-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 hidden border-t border-dashed border-blue-300/70 sm:block"
        />

        {buckets.map((b, i) => {
          const pct = max > 0n ? Math.round(Number((paise[i] * 100n) / max)) : 0;
          const isPeak = max > 0n && paise[i] === max;
          const to = b.key === "not_due" ? "/invoices" : `/overdue?bucket=${b.key}`;
          return (
            <Link
              key={b.key || b.label}
              to={to}
              title={`${b.label}: ${formatInr(b.amount_inr)} on ${b.count} ${b.count === 1 ? "invoice" : "invoices"}`}
              className="group relative flex flex-col items-center rounded-xl p-2 transition hover:bg-white/80"
            >
              {isPeak && (
                <span className="mb-1 rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white shadow-xs">
                  Peak
                </span>
              )}
              <div className="flex h-28 w-full items-end justify-center gap-1.5 px-2">
                <div className="flex h-full w-3.5 items-end overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    className="w-full rounded-full bg-gradient-to-t from-[#2563eb] to-[#60a5fa] transition-all group-hover:brightness-110"
                    style={{ height: `${pct}%`, minHeight: paise[i] > 0n ? "8px" : "0px" }}
                  />
                </div>
                <div className="flex h-full w-2 items-end overflow-hidden rounded-full bg-slate-200/60">
                  <div
                    className="w-full rounded-full bg-blue-300/80"
                    style={{
                      height: `${b.count > 0 ? Math.max(16, Math.round(pct * 0.72)) : 0}%`,
                    }}
                  />
                </div>
              </div>

              <span className="mt-2 text-center text-xs font-medium text-ink">{b.label}</span>
              <span className="text-[11px] font-semibold tabular-nums text-brand">
                {formatInr(b.amount_inr)}
              </span>
              <span className="text-[10px] text-muted">
                {b.count} {b.count === 1 ? "inv" : "invs"}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/** One series (amount per bucket): horizontal bar fallback toggle. */
function AgeingBars({ buckets }: { buckets: DashboardSummary["ageing_buckets"] }) {
  if (buckets.length === 0) return <p className="text-sm text-muted">Nothing owed right now.</p>;
  const paise = buckets.map((b) => inrToPaise(b.amount_inr) ?? 0n);
  const max = paise.reduce((a, b) => (b > a ? b : a), 0n);
  return (
    <ul className="space-y-3 rounded-2xl border border-slate-200/70 bg-[#f2f5fc] p-4">
      {buckets.map((b, i) => {
        const width = max > 0n ? Number((paise[i] * 1000n) / max) / 10 : 0;
        const to = b.key === "not_due" ? "/invoices" : `/overdue?bucket=${b.key}`;
        return (
          <li key={b.key || b.label}>
            <Link
              to={to}
              title={`${b.label}: ${formatInr(b.amount_inr)} on ${b.count} ${b.count === 1 ? "invoice" : "invoices"}`}
              className="group block rounded-lg px-2 py-1 hover:bg-white/80"
            >
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium text-ink">{b.label}</span>
                <span className="tabular-nums text-ink">
                  {formatInr(b.amount_inr)}{" "}
                  <span className="text-xs text-muted">({b.count})</span>
                </span>
              </div>
              <div className="mt-1 h-2.5 w-full rounded-full bg-slate-200/80">
                <div
                  className="h-2.5 rounded-full bg-gradient-to-r from-[#2563eb] to-[#60a5fa] group-hover:opacity-85"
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
