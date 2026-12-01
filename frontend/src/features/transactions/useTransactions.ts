import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type TransactionCorrectPayload,
  type TransactionCreatePayload,
  type TransactionHistoryResponse,
  type TransactionListResponse,
  correctTransaction,
  createTransaction,
  fetchTransactionHistory,
  fetchTransactions,
} from "./api";

export const TRANSACTIONS_ROOT_KEY = ["transactions"] as const;

function invalidateAllCommerceCaches(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: TRANSACTIONS_ROOT_KEY });
  qc.invalidateQueries({ queryKey: ["customers"] });
  qc.invalidateQueries({ queryKey: ["workspace"] });
  qc.invalidateQueries({ queryKey: ["business", "audit"] });
}

export function useTransactions(filters: {
  customerId?: string;
  overdueOnly?: boolean;
  query?: string;
} = {}) {
  return useQuery<TransactionListResponse>({
    queryKey: [
      "transactions",
      "list",
      filters.customerId ?? "",
      Boolean(filters.overdueOnly),
      (filters.query ?? "").trim(),
    ],
    queryFn: () => fetchTransactions(filters),
    retry: false,
  });
}

export function useTransactionHistory(txId: string, enabled: boolean) {
  return useQuery<TransactionHistoryResponse>({
    queryKey: ["transactions", "history", txId],
    queryFn: () => fetchTransactionHistory(txId),
    enabled: Boolean(txId) && enabled,
    retry: false,
  });
}

export function useCreateTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: TransactionCreatePayload) => createTransaction(payload),
    onSuccess: () => {
      invalidateAllCommerceCaches(qc);
    },
  });
}

export function useCorrectTransaction(txId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: TransactionCorrectPayload) => correctTransaction(txId, payload),
    onSuccess: () => {
      invalidateAllCommerceCaches(qc);
    },
  });
}
