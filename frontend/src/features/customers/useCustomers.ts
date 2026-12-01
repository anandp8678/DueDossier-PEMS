import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type ContactCreatePayload,
  type ContactUpdatePayload,
  type CustomerCreatePayload,
  type CustomerDetail,
  type CustomerListResponse,
  type CustomerUpdatePayload,
  addCustomerContact,
  archiveCustomer,
  createCustomer,
  deleteCustomer,
  deleteCustomerContact,
  fetchCustomerDetail,
  fetchCustomers,
  restoreCustomer,
  updateCustomer,
  updateCustomerContact,
} from "./api";

export const CUSTOMERS_ROOT_KEY = ["customers"] as const;

export function customerDetailKey(customerId: string) {
  return ["customers", "detail", customerId] as const;
}

function invalidateLedgerCaches(
  queryClient: ReturnType<typeof useQueryClient>,
  customerId?: string,
) {
  queryClient.invalidateQueries({ queryKey: CUSTOMERS_ROOT_KEY });
  if (customerId) {
    queryClient.invalidateQueries({ queryKey: customerDetailKey(customerId) });
  }
  queryClient.invalidateQueries({ queryKey: ["workspace"] });
  queryClient.invalidateQueries({ queryKey: ["business", "audit"] });
}

export function useCustomers(query = "", includeArchived = false) {
  return useQuery<CustomerListResponse>({
    queryKey: ["customers", "list", query.trim(), includeArchived],
    queryFn: () => fetchCustomers(query, includeArchived),
    retry: false,
  });
}

export function useCustomerDetail(customerId: string) {
  return useQuery<CustomerDetail>({
    queryKey: customerDetailKey(customerId),
    queryFn: () => fetchCustomerDetail(customerId),
    enabled: Boolean(customerId),
    retry: false,
  });
}

export function useCreateCustomer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CustomerCreatePayload) => createCustomer(payload),
    onSuccess: (created) => {
      invalidateLedgerCaches(qc, created.id);
    },
  });
}

export function useUpdateCustomer(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CustomerUpdatePayload) => updateCustomer(customerId, payload),
    onSuccess: () => {
      invalidateLedgerCaches(qc, customerId);
    },
  });
}

export function useArchiveCustomer(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => archiveCustomer(customerId),
    onSuccess: () => {
      invalidateLedgerCaches(qc, customerId);
    },
  });
}

export function useRestoreCustomer(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => restoreCustomer(customerId),
    onSuccess: () => {
      invalidateLedgerCaches(qc, customerId);
    },
  });
}

export function useDeleteCustomer(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deleteCustomer(customerId),
    onSuccess: () => {
      invalidateLedgerCaches(qc, customerId);
    },
  });
}

export function useAddContact(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ContactCreatePayload) => addCustomerContact(customerId, payload),
    onSuccess: () => {
      invalidateLedgerCaches(qc, customerId);
    },
  });
}

export function useUpdateContact(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ contactId, payload }: { contactId: string; payload: ContactUpdatePayload }) =>
      updateCustomerContact(customerId, contactId, payload),
    onSuccess: () => {
      invalidateLedgerCaches(qc, customerId);
    },
  });
}

export function useDeleteContact(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (contactId: string) => deleteCustomerContact(customerId, contactId),
    onSuccess: () => {
      invalidateLedgerCaches(qc, customerId);
    },
  });
}
