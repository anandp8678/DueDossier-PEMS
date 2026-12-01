import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceHome, useWorkspaceSearch } from "./useWorkspace";

afterEach(() => {
  vi.restoreAllMocks();
});

function jsonResp(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createWrapper(qc = new QueryClient()) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };
}

describe("workspace hooks", () => {
  it("fetches /api/business/home", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResp({
        mode: "onboarding",
        business: {
          id: "22222222-2222-2222-2222-222222222222",
          name: "Kaveri Components",
          enterprise_type: "micro",
          gstin: "",
          udyam_number: "",
          recorded_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
        capabilities: {
          parties: false,
          commerce: false,
          receivables: false,
          evidence: false,
          cases: false,
          reporting: false,
        },
        onboarding: {
          has_business_details: false,
          has_customers: false,
          has_transactions: false,
          customer_count: 0,
          transaction_count: 0,
        },
        stage3: null,
        dashboard: null,
      }),
    );

    const { result } = renderHook(() => useWorkspaceHome(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.mode).toBe("onboarding");
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/business/home",
      expect.objectContaining({ credentials: "same-origin" }),
    );
  });

  it("skips search when query is under 2 characters and queries /api/business/search cleanly", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResp({
        query: "Kaveri",
        items: [
          {
            kind: "business",
            title: "Kaveri Components",
            subtitle: "Business profile (micro)",
            path: "/settings",
          },
        ],
        total: 1,
      }),
    );

    const { result: shortRes } = renderHook(() => useWorkspaceSearch("a"), {
      wrapper: createWrapper(),
    });
    expect(shortRes.current.fetchStatus).toBe("idle");
    expect(fetchSpy).not.toHaveBeenCalled();

    const { result: fullRes } = renderHook(() => useWorkspaceSearch(" Kaveri "), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(fullRes.current.isSuccess).toBe(true));
    expect(fullRes.current.data?.items[0].title).toBe("Kaveri Components");
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/business/search?q=Kaveri&limit=10",
      expect.objectContaining({ credentials: "same-origin" }),
    );
  });
});
