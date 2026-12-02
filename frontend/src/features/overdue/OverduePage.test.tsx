import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OVERDUE_INVOICE } from "@/test/receivables-fixtures";
import { OverduePage } from "./OverduePage";

afterEach(() => vi.restoreAllMocks());

const json = (data: unknown) =>
  new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });

describe("OverduePage", () => {
  it("lists overdue invoices with days late and uses the bucket from the link", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input), "http://x");
      if (url.pathname === "/api/customers") return json({ items: [], total: 0 });
      return json({
        items: [OVERDUE_INVOICE],
        total: 1,
        total_overdue_inr: "1000.00",
        as_of: "2026-12-02",
      });
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/overdue?bucket=31_60"]}>
          <OverduePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("link", { name: "INV-7" })).toHaveAttribute("href", "/invoices/i1");
    expect(screen.getByText("32 days")).toBeInTheDocument();
    expect(screen.getByText("part paid")).toBeInTheDocument();
    expect(screen.getByText("As of 02-12-2026")).toBeInTheDocument();
    const overdueCall = fetchSpy.mock.calls.find(([u]) => String(u).includes("/receivables/overdue"));
    expect(String(overdueCall?.[0])).toContain("bucket=31_60");
  });
});
