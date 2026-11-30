import { api } from "@/api/client";
import type { components } from "@/api/schema";

export type BusinessProfile = components["schemas"]["BusinessOut"];
export type BusinessUpdatePayload = components["schemas"]["BusinessUpdateIn"];
export type AuditEventItem = components["schemas"]["AuditEventOut"];
export type AuditListResponse = components["schemas"]["AuditListOut"];

export function fetchBusiness(): Promise<BusinessProfile> {
  return api<BusinessProfile>("/business");
}

export function updateBusiness(payload: BusinessUpdatePayload): Promise<BusinessProfile> {
  return api<BusinessProfile>("/business", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function fetchBusinessAudit(limit = 50, offset = 0): Promise<AuditListResponse> {
  return api<AuditListResponse>(`/business/audit?limit=${limit}&offset=${offset}`);
}
