import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = "csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
});

function jsonResp(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SAMPLE_SESSION = {
  user: {
    id: "11111111-1111-1111-1111-111111111111",
    email: "owner@kaveri.in",
    role: "owner",
    recorded_at: "2026-12-01T00:00:00Z",
  },
  business: {
    id: "22222222-2222-2222-2222-222222222222",
    name: "Kaveri Components",
    enterprise_type: "micro",
    gstin: "",
    udyam_number: "",
    recorded_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
};

function makeHomeResponse(overrides: Record<string, boolean> = {}) {
  return {
    mode: "onboarding",
    business: SAMPLE_SESSION.business,
    capabilities: {
      parties: false,
      commerce: false,
      receivables: false,
      evidence: false,
      cases: false,
      reporting: false,
      ...overrides,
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
  };
}

describe("AppShell", () => {
  it("renders stage-gated left nav, profile menu, quick-add popover, and search results", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/auth/me")) return jsonResp(SAMPLE_SESSION);
      if (url.endsWith("/api/business/home")) return jsonResp(makeHomeResponse());
      if (url.includes("/api/business/search")) {
        return jsonResp({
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
        });
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/home"]}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/home" element={<div>Home Content</div>} />
              <Route path="/settings" element={<div>Settings Page</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const sidebar = await screen.findByLabelText("Primary sidebar");
    expect(within(sidebar).getByText("Home")).toBeInTheDocument();
    expect(within(sidebar).getByText("Settings")).toBeInTheDocument();
    expect(within(sidebar).getByText("Overview")).toBeInTheDocument();
    expect(within(sidebar).getByText("System")).toBeInTheDocument();
    expect(await within(sidebar).findByText("0 of 3 steps")).toBeInTheDocument();
    expect(within(sidebar).queryByText("Customers")).not.toBeInTheDocument();
    expect(within(sidebar).queryByText("Invoices")).not.toBeInTheDocument();

    // Keyboard shortcut Cmd/Ctrl+K focuses the global search field
    const searchInputForShortcut = screen.getByPlaceholderText("Search customers, invoices…");
    expect(document.activeElement).not.toBe(searchInputForShortcut);
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(document.activeElement).toBe(searchInputForShortcut);

    // Open quick add menu in the top bar
    const topBar = screen.getByRole("banner");
    fireEvent.click(within(topBar).getByRole("button", { name: "Add" }));
    const addMenu = screen.getByRole("menu", { name: "Quick add actions" });
    expect(within(addMenu).getByText("New customer")).toBeInTheDocument();
    expect(within(addMenu).getAllByText("Stage 3")).toHaveLength(2);
    expect(within(addMenu).getByText("Stage 4")).toBeInTheDocument();
    expect(within(addMenu).getByText("Business details")).toBeInTheDocument();

    // Open profile menu & verify business details + logout
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    const profileMenu = screen.getByRole("menu", { name: "Account options" });
    expect(await within(profileMenu).findByText("Kaveri Components")).toBeInTheDocument();
    expect(within(profileMenu).getByText("owner@kaveri.in")).toBeInTheDocument();

    // Search top bar navigates on click
    const searchInput = screen.getByPlaceholderText("Search customers, invoices…");
    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: "Kaveri" } });

    const hitButton = await screen.findByRole("button", { name: /Business profile \(micro\)/ });
    fireEvent.click(hitButton);
    expect(await screen.findByText("Settings Page")).toBeInTheDocument();
  });

  it("reveals stage links when backend capabilities enable them and handles mobile More drawer + logout", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/auth/me")) return jsonResp(SAMPLE_SESSION);
      if (url.endsWith("/api/business/home")) {
        return jsonResp(makeHomeResponse({ parties: true, commerce: true }));
      }
      if (url.endsWith("/api/auth/logout") && init?.method === "POST") {
        return jsonResp({ status: "ok" });
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/home"]}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/home" element={<div>Home Content</div>} />
            </Route>
            <Route path="/login" element={<div>Login Screen</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const sidebar = await screen.findByLabelText("Primary sidebar");
    await waitFor(() => expect(within(sidebar).getByText("Customers")).toBeInTheDocument());
    expect(within(sidebar).getByText("Transactions")).toBeInTheDocument();
    expect(within(sidebar).queryByText("Cases")).not.toBeInTheDocument();

    const mobileNav = screen.getByLabelText("Mobile navigation");
    expect(within(mobileNav).getByText("Customers")).toBeInTheDocument();

    fireEvent.click(within(mobileNav).getByRole("button", { name: "More" }));
    const dialog = screen.getByRole("dialog", { name: "More navigation" });
    expect(within(dialog).getByText("Transactions")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Log out" }));
    expect(await screen.findByText("Login Screen")).toBeInTheDocument();
  });
});
