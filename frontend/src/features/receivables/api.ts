import { api } from "@/api/client";
import type { components } from "@/api/schema";

type S = components["schemas"];
export type Invoice = S["InvoiceOut"];
export type InvoiceDetail = S["InvoiceDetailOut"];
export type InvoiceList = S["InvoiceListOut"];
export type InvoiceCreatePayload = S["InvoiceCreateIn"];
export type InvoiceCorrectPayload = S["InvoiceCorrectIn"];
export type CreditNotePayload = S["CreditNoteIn"];
export type InvoiceHistory = S["InvoiceHistoryOut"];
export type Payment = S["PaymentOut"];
export type PaymentList = S["PaymentListOut"];
export type PaymentCreatePayload = S["PaymentCreateIn"];
export type PaymentAllocationPayload = S["PaymentAllocationIn"];
export type OverdueList = S["OverdueListOut"];
export type ReceivablesSummary = S["ReceivablesSummaryOut"];

export type InvoiceStatusFilter = "open" | "paid" | "part_paid" | "not_due" | "overdue";
export type OverdueBucket = "1_30" | "31_60" | "61_90" | "90_plus";

function withQuery(path: string, params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value && value.trim()) qs.set(key, value.trim());
  }
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}

function post<T>(path: string, body: unknown, method = "POST"): Promise<T> {
  return api<T>(path, { method, body: JSON.stringify(body) });
}

export interface InvoiceFilters {
  customerId?: string;
  status?: InvoiceStatusFilter;
  query?: string;
}

export const fetchInvoices = (f: InvoiceFilters = {}) =>
  api<InvoiceList>(
    withQuery("/invoices", { customer_id: f.customerId, status: f.status, q: f.query }),
  );
export const fetchInvoice = (id: string) => api<InvoiceDetail>(`/invoices/${id}`);
export const fetchInvoiceHistory = (id: string) => api<InvoiceHistory>(`/invoices/${id}/history`);
export const createInvoice = (p: InvoiceCreatePayload) => post<InvoiceDetail>("/invoices", p);
export const correctInvoice = (id: string, p: InvoiceCorrectPayload) =>
  post<InvoiceDetail>(`/invoices/${id}`, p, "PATCH");
export const addCreditNote = (id: string, p: CreditNotePayload) =>
  post<InvoiceDetail>(`/invoices/${id}/credit-notes`, p);

export const fetchPayments = (f: { customerId?: string; query?: string } = {}) =>
  api<PaymentList>(withQuery("/payments", { customer_id: f.customerId, q: f.query }));
export const createPayment = (p: PaymentCreatePayload) => post<Payment>("/payments", p);
export const allocatePayment = (id: string, allocations: PaymentAllocationPayload[]) =>
  post<Payment>(`/payments/${id}/allocations`, { allocations });
export const reversePayment = (id: string, reason: string) =>
  post<Payment>(`/payments/${id}/reverse`, { reason });

export interface OverdueFilters {
  customerId?: string;
  bucket?: OverdueBucket;
  query?: string;
}

export const fetchOverdue = (f: OverdueFilters = {}) =>
  api<OverdueList>(
    withQuery("/receivables/overdue", { customer_id: f.customerId, bucket: f.bucket, q: f.query }),
  );
export const fetchSummary = (customerId?: string) =>
  api<ReceivablesSummary>(withQuery("/receivables/summary", { customer_id: customerId }));
