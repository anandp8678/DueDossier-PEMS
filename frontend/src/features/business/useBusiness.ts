import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AUTH_QUERY_KEY } from "@/features/auth/useAuth";
import type { AuthSession } from "@/features/auth/api";
import {
  type BusinessProfile,
  type BusinessUpdatePayload,
  fetchBusiness,
  fetchBusinessAudit,
  updateBusiness,
} from "./api";

export const BUSINESS_QUERY_KEY = ["business", "profile"] as const;
export const BUSINESS_AUDIT_KEY = ["business", "audit"] as const;

export function useBusiness() {
  return useQuery({
    queryKey: BUSINESS_QUERY_KEY,
    queryFn: fetchBusiness,
    retry: false,
  });
}

export function useUpdateBusiness() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: BusinessUpdatePayload) => updateBusiness(payload),
    onSuccess: (updated: BusinessProfile) => {
      queryClient.setQueryData(BUSINESS_QUERY_KEY, updated);
      queryClient.setQueryData<AuthSession | null>(AUTH_QUERY_KEY, (prev) =>
        prev ? { ...prev, business: updated } : prev,
      );
      queryClient.invalidateQueries({ queryKey: BUSINESS_AUDIT_KEY });
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
}

export function useBusinessAudit() {
  return useQuery({
    queryKey: BUSINESS_AUDIT_KEY,
    queryFn: () => fetchBusinessAudit(50, 0),
    retry: false,
  });
}
