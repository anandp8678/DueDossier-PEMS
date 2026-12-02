import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OVERDUE_INVOICE } from "@/test/receivables-fixtures";
import { PaymentsPage } from "./PaymentsPage";

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = "csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
});

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

const OLDER = { ...OVERDUE_INVOICE, id: "old", invoice_number: "OLD-1", due_date: "2026-09-30", balance_inr: "400.00" };
const NEWER = { ...OVERDUE_INVOICE, id: "new", invoice_number: "NEW-2", due_date: "2026-11-30", balance_inr: "1000.00" };
const PAYMENT = {
  id: "p1",
  customer_id: "c1",
  customer_name: "Narmada Distributors",
  kind: "receipt",
  amount_inr: "500.00",
  received_on: "2026-11-20",
  method: "upi",
  reference: "UTR123",
  notes: "",
  recorded_at: "2026-11-20T06:00:00Z",
  reverses_id: null,
  reversed_by_id: null,
  allocated_inr: "500.00",
  unapplied_inr: "0.00",
  allocations: [{ invoice_id: "old", invoice_number: "OLD-1", amount_inr: "500.00", recorded_at: "2026-11-20T06:00:00Z" }],
};

describe("PaymentsPage", () => {
  it("splits a payment oldest invoice first, keeps the rest as credit, and reverses with a reason", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://x");
      const method = init?.method ?? "GET";
      if (url.pathname === "/api/customers") {
        return json({ items: [{ id: "c1", name: "Narmada Distributors" }], total: 1 });
      }
      if (url.pathname === "/api/invoices") {
        return json({ items: [NEWER, OLDER], total: 2, total_balance_inr: "1400.00" });
      }
      if (url.pathname === "/api/payments" && method === "GET") return json({ items: [PAYMENT], total: 1 });
      if (method === "POST") return json(PAYMENT, url.pathname === "/api/payments" ? 201 : 200);
      return json({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/payments"]}>
          <PaymentsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/UTR123/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
    const d = within(await screen.findByRole("dialog"));
    fireEvent.change(d.getByLabelText(/Customer/), { target: { value: "c1" } });
    await d.findByText("OLD-1");
    fireEvent.change(d.getByLabelText(/Amount received/), { target: { value: "1500" } });
    expect(d.getByLabelText(/OLD-1/)).toHaveValue("400.00");
    expect(d.getByLabelText(/NEW-2/)).toHaveValue("1000.00");
    expect(d.getByText("₹100.00 left over stays as customer credit.")).toBeInTheDocument();
    fireEvent.click(d.getByRole("button", { name: "Record payment" }));

    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const created = fetchSpy.mock.calls.find(
      ([u, i]) => i?.method === "POST" && new URL(String(u), "http://x").pathname === "/api/payments",
    );
    expect(JSON.parse(String(created?.[1]?.body))).toMatchObject({
      customer_id: "c1",
      amount: "1500",
      method: "bank_transfer",
      allocations: [
        { invoice_id: "old", amount: "400.00" },
        { invoice_id: "new", amount: "1000.00" },
      ],
    });

    fireEvent.click(screen.getByRole("button", { name: "Reverse" }));
    const r = within(await screen.findByRole("dialog"));
    fireEvent.click(r.getByRole("button", { name: "Reverse payment" }));
    expect(await r.findByText("Say why this payment is being reversed.")).toBeInTheDocument();
    fireEvent.change(r.getByLabelText(/Reason/), { target: { value: "Cheque bounced" } });
    fireEvent.click(r.getByRole("button", { name: "Reverse payment" }));
    await vi.waitFor(() => {
      const call = fetchSpy.mock.calls.find(([u]) => String(u).includes("/api/payments/p1/reverse"));
      expect(JSON.parse(String(call?.[1]?.body))).toEqual({ reason: "Cheque bounced" });
    });
  });
});
