import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TransactionsPage } from "./TransactionsPage";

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

const CUSTOMER_ID = "c1111111-1111-1111-1111-111111111111";

describe("TransactionsPage", () => {
  it("renders sales with MSMED comparison, opens form preview, and submits correction", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    const tx = {
      id: "t1111111-1111-1111-1111-111111111111",
      customer_id: CUSTOMER_ID,
      customer_name: "Narmada Distributors",
      customer_archived: false,
      description: "Brass fittings batch 1",
      reference_number: "DC-01",
      amount_inr: "15000.00",
      occurred_on: "2026-11-01",
      recorded_at: "2026-11-01T10:00:00Z",
      updated_at: "2026-11-01T10:00:00Z",
      credit_days: 60,
      terms_written: true,
      due_date: "2026-12-31",
      assessment: {
        credit_days: 60,
        terms_written: true,
        agreed_due_date: "2026-12-31",
        msmed_applies: true,
        legal_cap_days: 45,
        legal_limit_date: "2026-12-16",
        exceeds_legal_cap: true,
        days_over_cap: 15,
        is_past_due: false,
        days_past_due: 0,
        is_past_legal_limit: false,
        notice:
          "Agreed terms (60 days) exceed the 45-day MSMED limit. Informational reference under MSMED Section 15 rules only — not legal advice.",
      },
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/auth/me")) return jsonResp(SAMPLE_SESSION);
      if (url.endsWith("/api/customers")) {
        return jsonResp({
          items: [
            {
              id: CUSTOMER_ID,
              name: "Narmada Distributors",
              gstin: "",
              pan: "",
              notes: "",
              is_archived: false,
              archived_at: null,
              primary_contact: null,
              contact_count: 0,
              recorded_at: "2026-11-01T00:00:00Z",
              updated_at: "2026-11-01T00:00:00Z",
            },
          ],
          total: 1,
        });
      }
      if (url.includes("/api/transactions") && (!init?.method || init.method === "GET")) {
        return jsonResp({
          items: [tx],
          total: 1,
          total_amount_inr: "15000.00",
          past_due_count: 0,
        });
      }
      if (url.endsWith(`/api/transactions/${tx.id}`) && init?.method === "PATCH") {
        return jsonResp({ ...tx, amount_inr: "18000.00" });
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/transactions"]}>
          <TransactionsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Brass fittings batch 1")).toBeInTheDocument();
    expect(screen.getAllByText("₹15,000.00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/31-12-2026/)).toBeInTheDocument();
    expect(screen.getByText(/16-12-2026/)).toBeInTheDocument();

    // Open visible correction dialog and submit a corrected amount with reason
    fireEvent.click(screen.getByRole("button", { name: "Correct entry" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Agreed amount/), { target: { value: "18000.00" } });
    fireEvent.change(screen.getByLabelText(/Reason for correction/), {
      target: { value: "Added freight charge" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save correction" }));

    const patchCall = await vi.waitFor(() => {
      const found = fetchSpy.mock.calls.find(
        ([u, init]) => String(u).includes(`/api/transactions/${tx.id}`) && init?.method === "PATCH",
      );
      expect(found).toBeDefined();
      return found;
    });
    expect(JSON.parse(String(patchCall?.[1]?.body))).toMatchObject({
      amount: "18000.00",
      correction_reason: "Added freight charge",
    });
    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});
