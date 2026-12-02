import { ApiError, extractFieldErrors, formatApiErrorMessage } from "@/api/client";
import { cn } from "@/lib/cn";
import type { Invoice } from "./api";

/** Rupees with up to 2 decimals, as the API expects (sent as a string, never a float). */
export const AMOUNT_RE = /^\d{1,12}(\.\d{1,2})?$/;

export const PAYMENT_METHODS = [
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "upi", label: "UPI" },
  { value: "cheque", label: "Cheque" },
  { value: "cash", label: "Cash" },
] as const;

export function methodLabel(value: string): string {
  return PAYMENT_METHODS.find((m) => m.value === value)?.label ?? value;
}

const STATUS_STYLE: Record<Invoice["status"], string> = {
  paid: "bg-emerald-50 text-emerald-800 border-emerald-200",
  part_paid: "bg-sky-50 text-sky-800 border-sky-200",
  not_due: "bg-slate-50 text-slate-700 border-slate-200",
  overdue: "bg-red-50 text-red-800 border-red-200",
};

export function statusText(inv: Pick<Invoice, "status" | "days_late" | "part_paid">): string {
  switch (inv.status) {
    case "paid":
      return "Paid";
    case "part_paid":
      return "Part paid";
    case "not_due":
      return "Not yet due";
    case "overdue":
      return `Overdue ${inv.days_late} ${inv.days_late === 1 ? "day" : "days"}${inv.part_paid ? " · part paid" : ""}`;
  }
}

export function StatusBadge({ invoice }: { invoice: Pick<Invoice, "status" | "days_late" | "part_paid"> }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full border px-2 py-0.5 text-xs font-medium",
        STATUS_STYLE[invoice.status],
      )}
    >
      {statusText(invoice)}
    </span>
  );
}

/** Field errors plus one general message, the same way the other forms show them. */
export function mutationErrors(
  error: unknown,
  localError: string | null,
  fallback: string,
): { fields: Record<string, string>; general: string | null } {
  const fields = extractFieldErrors(error);
  if (localError) return { fields, general: localError };
  if (!error || Object.keys(fields).length > 0) return { fields, general: null };
  return { fields, general: error instanceof ApiError ? formatApiErrorMessage(error) : fallback };
}
