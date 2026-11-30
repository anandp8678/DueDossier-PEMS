import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "./App";

afterEach(() => vi.restoreAllMocks());

it("shows backend status on /status", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
    if (url.endsWith("/api/ready")) {
      return new Response(JSON.stringify({ status: "ready" }), { status: 200 });
    }
    if (url.endsWith("/api/auth/me")) {
      return new Response(JSON.stringify({ error: { code: "unauthenticated", message: "Auth required", details: {}, request_id: "-" } }), { status: 401 });
    }
    return new Response("{}", { status: 404 });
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
