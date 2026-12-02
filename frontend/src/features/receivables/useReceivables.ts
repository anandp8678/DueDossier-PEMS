import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type CreditNotePayload,
  type InvoiceCorrectPayload,
  type InvoiceCreatePayload,
  type InvoiceFilters,
  type OverdueFilters,
  type PaymentAllocationPayload,
  type PaymentCreatePayload,
  addCreditNote,
  allocatePayment,
  correctInvoice,
  createInvoice,
  createPayment,
  fetchInvoice,
  fetchInvoiceHistory,
  fetchInvoices,
  fetchOverdue,
  fetchPayments,
  fetchSummary,
  reversePayment,
} from "./api";

/** Every invoice, payment, overdue and summary query lives under this key. */
export const RECEIVABLES_ROOT_KEY = ["receivables"] as const;

/** Any write changes balances everywhere: refetch all of it, plus Home and the diary. */
function useInvalidateAll() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: RECEIVABLES_ROOT_KEY });
    qc.invalidateQueries({ queryKey: ["customers"] });
    qc.invalidateQueries({ queryKey: ["workspace"] });
    qc.invalidateQueries({ queryKey: ["business", "audit"] });
  };
}

export function useInvoices(f: InvoiceFilters = {}, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["receivables", "invoices", f.customerId ?? "", f.status ?? "", (f.query ?? "").trim()],
    queryFn: () => fetchInvoices(f),
    retry: false,
  });
}

export function useInvoice(id: string) {
  return useQuery({
    queryKey: ["receivables", "invoice", id],
    queryFn: () => fetchInvoice(id),
    enabled: Boolean(id),
    retry: false,
  });
}

export function useInvoiceHistory(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["receivables", "invoice-history", id],
    queryFn: () => fetchInvoiceHistory(id),
    enabled: Boolean(id) && enabled,
    retry: false,
  });
}

export function usePayments(f: { customerId?: string; query?: string } = {}) {
  return useQuery({
    queryKey: ["receivables", "payments", f.customerId ?? "", (f.query ?? "").trim()],
    queryFn: () => fetchPayments(f),
    retry: false,
  });
}

export function useOverdue(f: OverdueFilters = {}) {
  return useQuery({
    queryKey: ["receivables", "overdue", f.customerId ?? "", f.bucket ?? "", (f.query ?? "").trim()],
    queryFn: () => fetchOverdue(f),
    retry: false,
  });
}

export function useReceivablesSummary(customerId?: string) {
  return useQuery({
    queryKey: ["receivables", "summary", customerId ?? ""],
    queryFn: () => fetchSummary(customerId),
    retry: false,
  });
}

export function useCreateInvoice() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (p: InvoiceCreatePayload) => createInvoice(p),
    onSuccess: invalidate,
  });
}

export function useCorrectInvoice(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (p: InvoiceCorrectPayload) => correctInvoice(id, p),
    onSuccess: invalidate,
  });
}

export function useAddCreditNote(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (p: CreditNotePayload) => addCreditNote(id, p),
    onSuccess: invalidate,
  });
}

export function useCreatePayment() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (p: PaymentCreatePayload) => createPayment(p),
    onSuccess: invalidate,
  });
}

export function useAllocatePayment(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (allocations: PaymentAllocationPayload[]) => allocatePayment(id, allocations),
    onSuccess: invalidate,
  });
}

export function useReversePayment(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (reason: string) => reversePayment(id, reason),
    onSuccess: invalidate,
  });
}
