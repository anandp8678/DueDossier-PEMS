import { useQuery } from "@tanstack/react-query";
import { type BusinessHomeData, type WorkspaceSearchData, fetchBusinessHome, searchWorkspace } from "./api";

export const WORKSPACE_ROOT_KEY = ["workspace"] as const;
export const WORKSPACE_HOME_KEY = ["workspace", "home"] as const;

export function useWorkspaceHome() {
  return useQuery<BusinessHomeData>({
    queryKey: WORKSPACE_HOME_KEY,
    queryFn: fetchBusinessHome,
    retry: false,
    staleTime: 30_000,
  });
}

export function useWorkspaceSearch(query: string, enabled = true) {
  const trimmed = query.trim();
  return useQuery<WorkspaceSearchData>({
    queryKey: ["workspace", "search", trimmed],
    queryFn: () => searchWorkspace(trimmed, 10),
    enabled: enabled && trimmed.length >= 2,
    retry: false,
    staleTime: 10_000,
  });
}
