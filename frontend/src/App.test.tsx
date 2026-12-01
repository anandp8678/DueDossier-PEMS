import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = "csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
});

const SAMPLE_SESSION = {
  user: {
    id: "11111111-1111-1111-1111-111111111111",
    email: "owner@kaveri.in",
    role: "owner",
    recorded_at: "2026-11-30T07:00:00Z",
  },
  business: {
    id: "22222222-2222-2222-2222-222222222222",
    name: "Kaveri Components",
    enterprise_type: "micro",
    gstin: "27AAPFU0939F1ZV",
    udyam_number: "UDYAM-MH-01-0000123",
    recorded_at: "2026-11-30T07:00:00Z",
    updated_at: "2026-11-30T07:00:00Z",
  },
};

const SAMPLE_HOME = {
  mode: "onboarding",
  business: SAMPLE_SESSION.business,
  capabilities: {
    parties: false,
    commerce: false,
    receivables: false,
    evidence: false,
    cases: false,
    reporting: false,
  },
  onboarding: {
    has_business_details: true,
    has_customers: false,
    has_transactions: false,
    customer_count: 0,
    transaction_count: 0,
  },
  stage3: null,
  dashboard: null,
};

function jsonResp(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("App routing and session lifecycle", () => {
  it("shows backend status on /status", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/ready")) return jsonResp({ status: "ready" });
      if (url.endsWith("/api/auth/me")) {
        return jsonResp(
          { error: { code: "unauthenticated", message: "Auth required", details: {}, request_id: "-" } },
          401,
        );
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/status"]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText("DueDossier")).toBeInTheDocument();
    expect(await screen.findByText("Backend: ready")).toBeInTheDocument();
  });

  it("shows migration guidance on /status when /api/ready returns 503 migrations_pending", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/ready")) return jsonResp({ status: "migrations_pending" }, 503);
      if (url.endsWith("/api/auth/me")) {
        return jsonResp(
          { error: { code: "unauthenticated", message: "Auth required", details: {}, request_id: "-" } },
          401,
        );
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/status"]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Backend: migrations_pending")).toBeInTheDocument();
    expect(screen.getByText(/Database migrations are pending/)).toBeInTheDocument();
  });

  it("redirects unauthenticated users to /login", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/auth/me")) {
        return jsonResp(
          { error: { code: "unauthenticated", message: "Auth required", details: {}, request_id: "-" } },
          401,
        );
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/home"]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Sign in to your business")).toBeInTheDocument();
  });

  it("renders AppShell and HomePage after login, supports /business -> /settings, and logs out cleanly", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    const qc = new QueryClient();
    const clearSpy = vi.spyOn(qc, "clear");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/auth/me")) return jsonResp(SAMPLE_SESSION);
      if (url.endsWith("/api/business/home")) return jsonResp(SAMPLE_HOME);
      if (url.endsWith("/api/business")) return jsonResp(SAMPLE_SESSION.business);
      if (url.includes("/api/business/audit")) return jsonResp({ items: [], total: 0 });
      if (url.endsWith("/api/auth/logout") && init?.method === "POST") {
        return jsonResp({ status: "ok" });
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/"]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Welcome, Kaveri Components")).toBeInTheDocument();

    const sidebar = screen.getByLabelText("Primary sidebar");
    fireEvent.click(within(sidebar).getByRole("link", { name: "Settings" }));
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(await screen.findByDisplayValue("Kaveri Components")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    const profileMenu = screen.getByRole("menu", { name: "Account options" });
    expect(within(profileMenu).getByText("owner@kaveri.in")).toBeInTheDocument();
    fireEvent.click(within(profileMenu).getByRole("menuitem", { name: "Log out" }));

    expect(await screen.findByText("Sign in to your business")).toBeInTheDocument();
    await waitFor(() => expect(clearSpy).toHaveBeenCalled());
  });

  it("redirects legacy /business route into /settings inside AppShell", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/auth/me")) return jsonResp(SAMPLE_SESSION);
      if (url.endsWith("/api/business/home")) return jsonResp(SAMPLE_HOME);
      if (url.endsWith("/api/business")) return jsonResp(SAMPLE_SESSION.business);
      if (url.includes("/api/business/audit")) return jsonResp({ items: [], total: 0 });
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/business"]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByLabelText("Primary sidebar")).toBeInTheDocument();
  });

  it("navigates to Customers and Transactions inside AppShell when Stage 3 is enabled", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/auth/me")) return jsonResp(SAMPLE_SESSION);
      if (url.endsWith("/api/business/home")) {
        return jsonResp({
          ...SAMPLE_HOME,
          capabilities: { ...SAMPLE_HOME.capabilities, parties: true, commerce: true },
        });
      }
      if (url.endsWith("/api/customers")) return jsonResp({ items: [], total: 0 });
      if (url.endsWith("/api/transactions")) {
        return jsonResp({ items: [], total: 0, total_amount_inr: "0.00", past_due_count: 0 });
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/home"]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const sidebar = await screen.findByLabelText("Primary sidebar");
    const customersLink = await within(sidebar).findByRole("link", { name: "Customers" });
    fireEvent.click(customersLink);
    expect(await screen.findByRole("heading", { name: "Customers" })).toBeInTheDocument();

    fireEvent.click(within(sidebar).getByRole("link", { name: "Transactions" }));
    expect(await screen.findByRole("heading", { name: "Transactions" })).toBeInTheDocument();
  });
});
