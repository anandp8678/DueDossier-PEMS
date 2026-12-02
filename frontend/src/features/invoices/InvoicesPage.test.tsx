import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OVERDUE_INVOICE } from "@/test/receivables-fixtures";
import { InvoicesPage } from "./InvoicesPage";

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = "csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
});

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

const CUSTOMER = { id: "c1", name: "Narmada Distributors" };
const TX = {
  id: "t1",
  customer_id: "c1",
  description: "Brass fittings",
  amount_inr: "15000.00",
  occurred_on: "2026-11-01",
  credit_days: 30,
};

describe("InvoicesPage", () => {
  it("lists balances with overdue status and records an invoice from computed lines", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://x");
      const method = init?.method ?? "GET";
      if (url.pathname === "/api/customers") return json({ items: [CUSTOMER], total: 1 });
      if (url.pathname === "/api/transactions") {
        return json({ items: [TX], total: 1, total_amount_inr: "15000.00", past_due_count: 0 });
      }
      if (url.pathname === "/api/receivables/summary") {
        return json({ owed_inr: "1000.00", overdue_inr: "1000.00", credit_inr: "0.00" });
      }
      if (url.pathname === "/api/invoices" && method === "GET") {
        return json({ items: [OVERDUE_INVOICE], total: 1, total_balance_inr: "1000.00" });
      }
      if (url.pathname === "/api/invoices" && method === "POST") {
        return json({ ...OVERDUE_INVOICE, id: "i2" }, 201);
      }
      return json({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/invoices"]}>
          <Routes>
            <Route path="/invoices" element={<InvoicesPage />} />
            <Route path="/invoices/:id" element={<p>detail page</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("INV-7")).toBeInTheDocument();
    expect(screen.getByText("Overdue 32 days · part paid")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Record invoice" }));
    const dialog = await screen.findByRole("dialog");
    const d = within(dialog);
    fireEvent.change(d.getByLabelText(/Customer/), { target: { value: "c1" } });
    await d.findByRole("option", { name: /Brass fittings/ });
    fireEvent.change(d.getByLabelText(/^Sale/), { target: { value: "t1" } });
    fireEvent.change(d.getByLabelText(/Invoice number/), { target: { value: "INV-8" } });
    fireEvent.change(d.getByLabelText(/Invoice date/), { target: { value: "2026-11-05" } });
    expect(d.getByText(/Due 05-12-2026/)).toBeInTheDocument();
    fireEvent.change(d.getByLabelText("Line 1 description"), { target: { value: "Valves" } });
    fireEvent.change(d.getByLabelText("Line 1 quantity"), { target: { value: "3" } });
    fireEvent.change(d.getByLabelText("Line 1 rate"), { target: { value: "33.33" } });
    expect(d.getByTestId("invoice-total")).toHaveTextContent("₹117.99"); // 99.99 + 18.00 tax

    fireEvent.click(d.getByRole("button", { name: "Record invoice" }));
    expect(await screen.findByText("detail page")).toBeInTheDocument();
    const post = fetchSpy.mock.calls.find(([, i]) => i?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      transaction_id: "t1",
      invoice_number: "INV-8",
      invoice_date: "2026-11-05",
      notes: "",
      lines: [{ description: "Valves", quantity: "3", rate: "33.33", tax_rate: "18" }],
    });
  });
});
