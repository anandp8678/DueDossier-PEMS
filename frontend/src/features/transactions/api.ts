import { api } from "@/api/client";
import type { components } from "@/api/schema";

export type TransactionItem = components["schemas"]["TransactionOut"];
export type TransactionListResponse = components["schemas"]["TransactionListOut"];
export type TransactionCreatePayload = components["schemas"]["TransactionCreateIn"];
export type TransactionCorrectPayload = components["schemas"]["TransactionCorrectIn"];
export type TransactionHistoryResponse = components["schemas"]["TransactionHistoryOut"];

export function fetchTransactions({
  customerId,
  overdueOnly = false,
  query = "",
}: {
  customerId?: string;
  overdueOnly?: boolean;
  query?: string;
} = {}): Promise<TransactionListResponse> {
  const params = new URLSearchParams();
  if (customerId) params.set("customer_id", customerId);
  if (overdueOnly) params.set("overdue_only", "true");
  if (query.trim()) params.set("q", query.trim());
  const qs = params.toString();
  return api<TransactionListResponse>(`/transactions${qs ? `?${qs}` : ""}`);
}

export function createTransaction(payload: TransactionCreatePayload): Promise<TransactionItem> {
  return api<TransactionItem>("/transactions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function correctTransaction(
  txId: string,
  payload: TransactionCorrectPayload,
): Promise<TransactionItem> {
  return api<TransactionItem>(`/transactions/${txId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function fetchTransactionHistory(txId: string): Promise<TransactionHistoryResponse> {
  return api<TransactionHistoryResponse>(`/transactions/${txId}/history`);
}
