import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "./HomePage";

afterEach(() => {
  vi.restoreAllMocks();
});

function jsonResp(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const BASE_BIZ = {
  id: "22222222-2222-2222-2222-222222222222",
  name: "Kaveri Components",
  enterprise_type: "micro",
  gstin: "",
  udyam_number: "",
  recorded_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

describe("HomePage", () => {
  it("renders welcome and three onboarding steps with no empty dashboard clutter", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResp({
        mode: "onboarding",
        business: BASE_BIZ,
        capabilities: {
          parties: false,
          commerce: false,
          receivables: false,
          evidence: false,
          cases: false,
          reporting: false,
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
      }),
    );

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Welcome, Kaveri Components")).toBeInTheDocument();
    expect(screen.getByText("Add your business details")).toBeInTheDocument();
    expect(screen.getByText("Add your first customer")).toBeInTheDocument();
    expect(screen.getByText("Record your first sale")).toBeInTheDocument();
    expect(screen.queryByText("Total owed")).not.toBeInTheDocument();
    expect(screen.queryByText("Ageing breakdown")).not.toBeInTheDocument();
  });

  it("renders Stage 3 customers and transactions with IST dates and INR amounts", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResp({
        mode: "stage3_overview",
        business: BASE_BIZ,
        capabilities: {
          parties: true,
          commerce: true,
          receivables: false,
          evidence: false,
          cases: false,
          reporting: false,
        },
        onboarding: {
          has_business_details: true,
          has_customers: true,
          has_transactions: true,
          customer_count: 1,
          transaction_count: 1,
        },
        stage3: {
          customers: [
            {
              id: "33333333-3333-3333-3333-333333333333",
              name: "Narmada Distributors",
              subtitle: "Pune, Maharashtra",
            },
          ],
          upcoming_transactions: [
            {
              id: "44444444-4444-4444-4444-444444444444",
              customer_name: "Narmada Distributors",
              reference: "SALE-2026-09",
              amount_inr: "125000.50",
              due_date: "2026-12-15",
              is_overdue: false,
            },
          ],
          customer_count: 1,
          transaction_count: 1,
        },
        dashboard: null,
      }),
    );

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Customers")).toBeInTheDocument();
    expect(screen.getByText("Transactions & due dates")).toBeInTheDocument();
    expect(screen.getAllByText("Narmada Distributors")).toHaveLength(2);
    expect(screen.getByText("₹1,25,000.50")).toBeInTheDocument();
    expect(screen.getByText(/Due 15-12-2026/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add customer" })).toHaveAttribute(
      "href",
      "/customers?new=1",
    );
  });

  it("renders Stage 4 dashboard with totals, ageing bars, top debtors and overdue items", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResp({
        mode: "stage4_dashboard",
        business: BASE_BIZ,
        capabilities: {
          parties: true,
          commerce: true,
          receivables: true,
          evidence: false,
          cases: false,
          reporting: false,
        },
        onboarding: {
          has_business_details: true,
          has_customers: true,
          has_transactions: true,
          customer_count: 2,
          transaction_count: 3,
        },
        stage3: null,
        dashboard: {
          total_owed_inr: "250000.00",
          total_overdue_inr: "75000.00",
          due_this_week_inr: "12000.00",
          received_last_30_days_inr: "40000.00",
          ageing_buckets: [
            { key: "not_due", label: "Not yet due", amount_inr: "175000.00", count: 2 },
            { key: "1_30", label: "1–30 days", amount_inr: "75000.00", count: 1 },
            { key: "31_60", label: "31–60 days", amount_inr: "0.00", count: 0 },
            { key: "61_90", label: "61–90 days", amount_inr: "0.00", count: 0 },
            { key: "90_plus", label: "90+ days", amount_inr: "0.00", count: 0 },
          ],
          top_debtors: [
            {
              customer_id: "66666666-6666-6666-6666-666666666666",
              customer_name: "Krishna Traders",
              balance_inr: "175000.00",
              overdue_inr: "0.00",
            },
          ],
          overdue_items: [
            {
              id: "55555555-5555-5555-5555-555555555555",
              customer_name: "Godavari Hardware",
              reference: "INV-104",
              due_date: "2026-11-10",
              days_overdue: 21,
              amount_inr: "75000.00",
            },
          ],
        },
      }),
    );

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("₹2,50,000.00")).toBeInTheDocument();
    expect(screen.getByText("₹12,000.00")).toBeInTheDocument(); // due this week
    expect(screen.getByText("₹40,000.00")).toBeInTheDocument(); // received last 30 days
    expect(screen.getByTitle("1–30 days: ₹75,000.00 on 1 invoice")).toHaveAttribute(
      "href",
      "/overdue?bucket=1_30",
    );
    expect(screen.getByRole("link", { name: "Krishna Traders" })).toHaveAttribute(
      "href",
      "/customers/66666666-6666-6666-6666-666666666666",
    );
    expect(screen.getByRole("link", { name: "See all overdue" })).toHaveAttribute("href", "/overdue");
    expect(screen.getByText("Godavari Hardware")).toBeInTheDocument();
    expect(screen.getByText(/Due 10-11-2026/)).toBeInTheDocument();
    expect(screen.getByText("21 days overdue")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Record payment" })).toHaveAttribute(
      "href",
      "/payments?new=1",
    );
    expect(screen.getByText("Log payment")).toBeInTheDocument();
    expect(screen.getByText("Collection queue")).toBeInTheDocument();

    // Toggling Breakdown still keeps clickable ageing links accessible
    fireEvent.click(screen.getByRole("button", { name: "Breakdown" }));
    expect(screen.getByTitle("1–30 days: ₹75,000.00 on 1 invoice")).toHaveAttribute(
      "href",
      "/overdue?bucket=1_30",
    );
  });
});
