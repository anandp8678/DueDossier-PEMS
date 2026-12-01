import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import type { TermsAssessment } from "@/features/customers/api";
import { formatDateIn, formatDateTimeIn } from "@/lib/dates";
import { formatInr } from "@/lib/money";
import type { EditableTransactionShape } from "./TransactionFormModal";
import { useTransactionHistory } from "./useTransactions";

export interface DisplayTransactionRow {
  id: string;
  customer_id?: string;
  customer_name?: string;
  description: string;
  reference_number: string;
  amount_inr: string;
  occurred_on: string;
  recorded_at: string;
  updated_at: string;
  credit_days: number;
  terms_written: boolean;
  due_date: string;
  assessment: TermsAssessment;
}

function TransactionHistoryPanel({ txId }: { txId: string }) {
  const history = useTransactionHistory(txId, true);

  if (history.isPending) return <p className="mt-2 text-xs text-muted">Loading diary history…</p>;
  if (history.isError || !history.data) {
    return <p className="mt-2 text-xs text-red-700">Could not load change history.</p>;
  }

  return (
    <div className="mt-3 rounded-md border border-slate-200 bg-surface p-3">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
        Visible change history ({history.data.total})
      </p>
      <ul className="space-y-2 text-xs">
        {history.data.items.map((ev) => (
          <li key={ev.id} className="border-b border-slate-200/70 pb-2 last:border-b-0 last:pb-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium text-ink">{ev.summary}</span>
              <span className="text-muted">{formatDateTimeIn(ev.recorded_at)}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TransactionRowCard({
  tx,
  showCustomerLink = false,
  onCorrect,
}: {
  tx: DisplayTransactionRow;
  showCustomerLink?: boolean;
  onCorrect: (tx: EditableTransactionShape) => void;
}) {
  const [showHistory, setShowHistory] = useState(false);

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-ink">{tx.description}</span>
            {tx.reference_number && (
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-muted">
                Ref: {tx.reference_number}
              </span>
            )}
            {tx.assessment.is_past_due && (
              <span className="rounded bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800">
                Past due ({tx.assessment.days_past_due}d)
              </span>
            )}
          </div>

          {showCustomerLink && tx.customer_id && tx.customer_name && (
            <p className="text-sm text-muted">
              Customer:{" "}
              <Link
                to={`/customers/${tx.customer_id}`}
                className="font-medium text-brand hover:underline"
              >
                {tx.customer_name}
              </Link>
            </p>
          )}

          <p className="text-xs text-muted">
            Sale date: <span className="font-medium text-ink">{formatDateIn(tx.occurred_on)}</span>
            {" · "}
            Entered: <span>{formatDateTimeIn(tx.recorded_at)}</span>
          </p>
        </div>

        <div className="text-right">
          <p className="text-lg font-semibold tabular-nums text-ink">{formatInr(tx.amount_inr)}</p>
          <p className="text-xs text-muted">
            {tx.terms_written ? "Written" : "Verbal"} · {tx.credit_days} days
          </p>
        </div>
      </div>

      <div className="mt-3 grid gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs sm:grid-cols-2">
        <div>
          <span className="text-muted">Agreed due date: </span>
          <span className="font-semibold tabular-nums text-ink">
            {formatDateIn(tx.assessment.agreed_due_date)}
          </span>
        </div>
        {tx.assessment.msmed_applies && tx.assessment.legal_limit_date && (
          <div>
            <span className="text-muted">
              MSMED limit ({tx.assessment.legal_cap_days}d):{" "}
            </span>
            <span className="font-semibold tabular-nums text-ink">
              {formatDateIn(tx.assessment.legal_limit_date)}
            </span>
          </div>
        )}
      </div>

      {tx.assessment.exceeds_legal_cap && (
        <Alert variant="warning" className="mt-2 text-xs">
          {tx.assessment.notice}
        </Alert>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs">
        <button
          type="button"
          onClick={() =>
            onCorrect({
              id: tx.id,
              customer_id: tx.customer_id ?? "",
              description: tx.description,
              reference_number: tx.reference_number,
              amount_inr: tx.amount_inr,
              occurred_on: tx.occurred_on,
              recorded_at: tx.recorded_at,
              credit_days: tx.credit_days,
              terms_written: tx.terms_written,
            })
          }
          className="font-medium text-brand hover:underline"
        >
          Correct entry
        </button>

        <button
          type="button"
          onClick={() => setShowHistory((prev) => !prev)}
          className="text-muted hover:text-ink hover:underline"
        >
          {showHistory ? "Hide change history" : "View change history"}
        </button>
      </div>

      {showHistory && <TransactionHistoryPanel txId={tx.id} />}
    </li>
  );
}
