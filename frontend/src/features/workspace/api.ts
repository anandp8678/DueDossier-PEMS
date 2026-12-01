import { api } from "@/api/client";
import type { components } from "@/api/schema";

export type BusinessHomeData = components["schemas"]["BusinessHomeOut"];
export type StageCapabilities = components["schemas"]["StageCapabilitiesOut"];
export type OnboardingProgress = components["schemas"]["OnboardingOut"];
export type Stage3Summary = components["schemas"]["Stage3SummaryOut"];
export type DashboardSummary = components["schemas"]["DashboardSummaryOut"];
export type WorkspaceSearchData = components["schemas"]["WorkspaceSearchOut"];
export type SearchHit = components["schemas"]["SearchHitOut"];

export function fetchBusinessHome(): Promise<BusinessHomeData> {
  return api<BusinessHomeData>("/business/home");
}

export function searchWorkspace(query: string, limit = 10): Promise<WorkspaceSearchData> {
  const params = new URLSearchParams({
    q: query.trim(),
    limit: String(limit),
  });
  return api<WorkspaceSearchData>(`/business/search?${params.toString()}`);
}
