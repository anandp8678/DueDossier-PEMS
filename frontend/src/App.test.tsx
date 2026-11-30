import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
        <MemoryRouter initialEntries={["/business"]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Sign in to your business")).toBeInTheDocument();
  });

  it("logs out authenticated owner, clears cache, and navigates to /login", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    const qc = new QueryClient();
    const clearSpy = vi.spyOn(qc, "clear");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/auth/me")) return jsonResp(SAMPLE_SESSION);
      if (url.endsWith("/api/business")) return jsonResp(SAMPLE_SESSION.business);
      if (url.endsWith("/api/business/audit")) return jsonResp({ items: [], total: 0 });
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

    expect(await screen.findByText("Business Profile")).toBeInTheDocument();
    expect(screen.getByText("owner@kaveri.in")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    expect(await screen.findByText("Sign in to your business")).toBeInTheDocument();
    await waitFor(() => expect(clearSpy).toHaveBeenCalled());
  });
});
