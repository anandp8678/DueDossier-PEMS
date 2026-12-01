import { Link } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { CheckCircleIcon } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import type {
  BusinessHomeData,
  DashboardSummary,
  Stage3Summary,
} from "@/features/workspace/api";
import { useWorkspaceHome } from "@/features/workspace/useWorkspace";
import { formatDateIn } from "@/lib/dates";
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

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardBody>
            <p className="text-sm font-medium text-muted">Total owed</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums text-ink">
              {formatInr(dashboard.total_owed_inr)}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-sm font-medium text-muted">Total overdue</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums text-red-800">
              {formatInr(dashboard.total_overdue_inr)}
            </p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Ageing breakdown" subtitle="Overdue balances grouped by days past due" />
        <CardBody>
          {dashboard.ageing_buckets.length === 0 ? (
            <p className="text-sm text-muted">No ageing buckets to display.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {dashboard.ageing_buckets.map((bucket) => (
                <div
                  key={bucket.label}
                  className="rounded-md border border-slate-200 bg-surface px-4 py-3"
                >
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">
                    {bucket.label}
                  </p>
                  <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                    {formatInr(bucket.amount_inr)}
                  </p>
                  <p className="text-xs text-muted">
                    {bucket.count} {bucket.count === 1 ? "item" : "items"}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Overdue receivables" subtitle="Sorted by urgency" />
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
                      {item.reference} · Due {formatDateIn(item.due_date)}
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
