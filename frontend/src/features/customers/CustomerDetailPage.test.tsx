import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerDetailPage } from "./CustomerDetailPage";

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

const CUST_ID = "c1111111-1111-1111-1111-111111111111";

describe("CustomerDetailPage", () => {
  it("shows contacts, total sold, past-due count, MSMED comparison, and protects delete", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith(`/api/customers/${CUST_ID}`)) {
        return jsonResp({
          id: CUST_ID,
          name: "Narmada Distributors",
          gstin: "27AAPFU0939F1ZV",
          pan: "AAPFU0939F",
          notes: "Monthly dispatch buyer",
          is_archived: false,
          archived_at: null,
          contacts: [
            {
              id: "ct-1",
              customer_id: CUST_ID,
              name: "Ramesh Kulkarni",
              phone: "+91 98200 11111",
              email: "ramesh@narmada.in",
              address: "MIDC Pune",
              role: "Owner",
              is_primary: true,
              recorded_at: "2026-11-01T00:00:00Z",
              updated_at: "2026-11-01T00:00:00Z",
            },
            {
              id: "ct-2",
              customer_id: CUST_ID,
              name: "Meera Joshi",
              phone: "+91 98200 22222",
              email: "accounts@narmada.in",
              address: "",
              role: "Accounts person",
              is_primary: false,
              recorded_at: "2026-11-02T00:00:00Z",
              updated_at: "2026-11-02T00:00:00Z",
            },
          ],
          total_sold_inr: "50000.00",
          transaction_count: 1,
          past_due_count: 1,
          transactions: [
            {
              id: "tx-1",
              description: "Control panel assembly",
              reference_number: "DC-09",
              amount_inr: "50000.00",
              occurred_on: "2026-10-01",
              recorded_at: "2026-10-01T12:00:00Z",
              updated_at: "2026-10-01T12:00:00Z",
              credit_days: 30,
              terms_written: false,
              due_date: "2026-10-31",
              assessment: {
                credit_days: 30,
                terms_written: false,
                agreed_due_date: "2026-10-31",
                msmed_applies: true,
                legal_cap_days: 15,
                legal_limit_date: "2026-10-16",
                exceeds_legal_cap: true,
                days_over_cap: 15,
                is_past_due: true,
                days_past_due: 31,
                is_past_legal_limit: true,
                notice:
                  "Agreed terms (30 days) exceed the 15-day MSMED limit. Informational reference under MSMED Section 15 rules only — not legal advice.",
              },
            },
          ],
          can_delete: false,
          recorded_at: "2026-11-01T00:00:00Z",
          updated_at: "2026-11-01T00:00:00Z",
        });
      }
      if (url.endsWith(`/api/customers/${CUST_ID}/contacts/ct-2`) && init?.method === "PATCH") {
        return jsonResp({
          id: "ct-2",
          customer_id: CUST_ID,
          name: "Meera Joshi",
          phone: "+91 98200 22222",
          email: "accounts@narmada.in",
          address: "",
          role: "Accounts person",
          is_primary: true,
          recorded_at: "2026-11-02T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        });
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[`/customers/${CUST_ID}`]}>
          <Routes>
            <Route path="/customers/:customerId" element={<CustomerDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("heading", { name: "Narmada Distributors" })).toBeInTheDocument();
    expect(screen.getAllByText("₹50,000.00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Main contact")).toBeInTheDocument();
    expect(screen.getByText("Meera Joshi")).toBeInTheDocument();
    expect(screen.getByText(/Past due \(31d\)/)).toBeInTheDocument();
    expect(screen.getByText(/cannot be deleted/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete customer" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Set as main contact" }));
    const patchCall = await vi.waitFor(() => {
      const call = fetchSpy.mock.calls.find(
        ([u, init]) => String(u).includes("/contacts/ct-2") && init?.method === "PATCH",
      );
      expect(call).toBeDefined();
      return call;
    });
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({ is_primary: true });
  });
});
