import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsPage } from "./SettingsPage";

afterEach(() => {
  vi.restoreAllMocks();
});

function jsonResp(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("SettingsPage", () => {
  it("renders business profile, action diary, planned language options, and status link", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/business")) {
        return jsonResp({
          id: "22222222-2222-2222-2222-222222222222",
          name: "Kaveri Components",
          enterprise_type: "micro",
          gstin: "",
          udyam_number: "",
          recorded_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        });
      }
      if (url.includes("/api/business/audit")) {
        return jsonResp({ items: [], total: 0 });
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SettingsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(await screen.findByDisplayValue("Kaveri Components")).toBeInTheDocument();
    expect(screen.getByText("English")).toBeInTheDocument();
    expect(screen.getByText("हिन्दी (Hindi)")).toBeInTheDocument();
    expect(screen.getByText("മലയാളം (Malayalam)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View system status" })).toHaveAttribute(
      "href",
      "/status",
    );
  });
});
