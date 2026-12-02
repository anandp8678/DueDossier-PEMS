import type { Invoice } from "@/features/receivables/api";

/** A part-paid invoice 32 days overdue, shared by the Stage 4 page tests. */
export const OVERDUE_INVOICE: Invoice = {
  id: "i1",
  transaction_id: "t1",
  transaction_description: "Brass fittings",
  customer_id: "c1",
  customer_name: "Narmada Distributors",
  invoice_number: "INV-7",
  invoice_date: "2026-10-01",
  credit_days: 30,
  due_date: "2026-10-31",
  notes: "",
  subtotal_inr: "1000.00",
  tax_total_inr: "180.00",
  total_inr: "1180.00",
  credited_inr: "0.00",
  paid_inr: "180.00",
  balance_inr: "1000.00",
  status: "overdue",
  part_paid: true,
  days_late: 32,
  recorded_at: "2026-10-01T00:00:00Z",
  updated_at: "2026-10-01T00:00:00Z",
};
