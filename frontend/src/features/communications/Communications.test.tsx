import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EvidenceUploadPanel } from "@/features/evidence/EvidenceUploadPanel";
import { HomePage } from "@/features/home/HomePage";
import { type CommunicationEntry, RECORDING_CONSENT_NOTICE } from "./api";
import { CommunicationSection } from "./CommunicationSection";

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

function makeEntry(overrides: Partial<CommunicationEntry> = {}): CommunicationEntry {
  return {
    id: "comm-1",
    customer_id: "cust-1",
    customer_name: "Sharma Traders",
    contact_id: "ct-1",
    contact_name: "Rajesh Sharma",
    contact_phone: "+91 98200 11111",
    contact_role: "Accounts manager",
    channel: "phone_call",
    direction: "outbound",
    outcome: "promised_to_pay",
    occurred_at: "2026-12-04T06:00:00Z",
    recorded_at: "2026-12-04T07:00:00Z",
    summary: "Accounts manager said payment will be released after the 15th.",
    effective_channel: "phone_call",
    effective_direction: "outbound",
    effective_outcome: "promised_to_pay",
    effective_occurred_at: "2026-12-04T06:00:00Z",
    effective_summary: "Accounts manager said payment will be released after the 15th.",
    effective_contact_id: "ct-1",
    effective_contact_name: "Rajesh Sharma",
    has_amendments: false,
    has_audio_recording: false,
    recording_consent_notice: "",
    created_by_email: "owner@kaveri.in",
    invoice_links: [{ id: "cl-1", invoice_id: "inv-1", invoice_number: "INV-014" }],
    evidence_links: [],
    amendments: [],
    ...overrides,
  };
}

describe("Stage 6 Communications, Reminders & Message Helpers", () => {
  it("logs follow-up with future-date guard, preserves original on amendment, and copies message helper", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    let entries: CommunicationEntry[] = [makeEntry()];

    const clipboardMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: clipboardMock },
      configurable: true,
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      const method = (init?.method ?? "GET").toUpperCase();

      if (url.includes("/api/communications/reminders") && method === "GET") {
        return jsonResp({
          items: [],
          total: 0,
          today_ist: "2026-12-04",
          overdue_count: 0,
          due_today_count: 0,
          due_tomorrow_count: 0,
        });
      }
      if (url.includes("/api/communications/message-templates")) {
        return jsonResp({
          invoice_id: "inv-1",
          invoice_number: "INV-014",
          customer_id: "cust-1",
          customer_name: "Sharma Traders",
          balance_inr: "15000.00",
          due_date: "2026-12-01",
          days_late: 3,
          drafts: [
            {
              key: "polite_overdue",
              label: "Polite overdue follow-up",
              subject: "Follow-up on Invoice INV-014",
              body: "Hello Sharma Traders, Invoice INV-014 for ₹15,000.00 is 3 days past due.",
              lang: "en",
            },
          ],
        });
      }
      if (url.includes("/api/communications/comm-1/amend") && method === "POST") {
        const body = JSON.parse(String(init?.body)) as { reason: string; summary?: string };
        const updated = makeEntry({
          has_amendments: true,
          effective_summary: body.summary ?? entries[0].effective_summary,
          amendments: [
            {
              id: "am-1",
              reason: body.reason,
              corrected_channel: "",
              corrected_direction: "",
              corrected_outcome: "",
              corrected_contact_id: null,
              corrected_contact_name: "",
              corrected_occurred_at: null,
              corrected_summary: body.summary ?? "",
              amended_by_email: "owner@kaveri.in",
              recorded_at: "2026-12-04T07:30:00Z",
            },
          ],
        });
        entries = [updated];
        return jsonResp(updated, 201);
      }
      if (url.includes("/api/communications") && method === "GET") {
        return jsonResp({ items: entries, total: entries.length });
      }
      if (url.endsWith("/api/customers/cust-1")) {
        return jsonResp({
          id: "cust-1",
          name: "Sharma Traders",
          gstin: "",
          pan: "",
          notes: "",
          is_archived: false,
          archived_at: null,
          contacts: [
            {
              id: "ct-1",
              customer_id: "cust-1",
              name: "Rajesh Sharma",
              phone: "+91 98200 11111",
              email: "",
              address: "",
              role: "Accounts manager",
              is_primary: true,
              recorded_at: "2026-12-01T00:00:00Z",
              updated_at: "2026-12-01T00:00:00Z",
            },
          ],
          total_sold_inr: "15000.00",
          transaction_count: 1,
          past_due_count: 1,
          transactions: [],
          can_delete: false,
          recorded_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        });
      }
      if (url.includes("/api/invoices")) {
        return jsonResp({
          items: [
            {
              id: "inv-1",
              invoice_number: "INV-014",
              balance_inr: "15000.00",
            },
          ],
          total: 1,
        });
      }
      if (url.includes("/api/evidence")) {
        return jsonResp({
          items: [
            {
              id: "ev-audio",
              title: "Call recording",
              is_audio: true,
              removed_at: null,
              short_sha256: "1234…5678",
            },
          ],
          total: 1,
        });
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <CommunicationSection
            targetType="invoice"
            customerId="cust-1"
            customerName="Sharma Traders"
            invoiceId="inv-1"
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText("Accounts manager said payment will be released after the 15th."),
    ).toBeInTheDocument();

    // Open Correct entry -> add visible amendment keeping original visible
    fireEvent.click(screen.getByRole("button", { name: "Correct entry" }));
    fireEvent.change(screen.getByLabelText(/Reason for correction/), {
      target: { value: "Confirmed exact release date" },
    });
    fireEvent.change(screen.getByLabelText(/Amended summary/), {
      target: { value: "Accounts manager promised NEFT on 18th." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save amendment" }));

    expect(await screen.findByText(/Original saved text/)).toBeInTheDocument();
    expect(screen.getByText("Accounts manager promised NEFT on 18th.")).toBeInTheDocument();
    expect(
      screen.getByText(/Accounts manager said payment will be released after the 15th\./),
    ).toBeInTheDocument();

    // Open Message helper, copy text, then open Log follow-up
    fireEvent.click(screen.getByRole("button", { name: "Message helper" }));
    expect(await screen.findByLabelText("Draft message text")).toHaveValue(
      "Hello Sharma Traders, Invoice INV-014 for ₹15,000.00 is 3 days past due.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy message" }));
    await waitFor(() => expect(clipboardMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "I sent this — log follow-up" }));
    // Attaching audio evidence surfaces consent notice and future date warns cleanly
    expect(await screen.findByLabelText(/When it happened/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Call recording/));
    expect(await screen.findByText(RECORDING_CONSENT_NOTICE)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/When it happened/), {
      target: { value: "2099-01-01T10:00" },
    });
    expect(await screen.findByText(/date and time is in the future/i)).toBeInTheDocument();
  });

  it("renders Home Follow-ups due today panel with overdue badge and prompts to log after Mark done", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    let reminders = [
      {
        id: "rem-1",
        customer_id: "cust-1",
        customer_name: "Sharma Traders",
        invoice_id: "inv-1",
        invoice_label: "INV-014",
        due_date: "2026-12-03",
        bucket: "overdue",
        note: "Call Sharma Traders about INV-014",
        status: "open",
        completed_at: null,
        completed_by_email: "",
        completion_entry_id: null,
        created_by_email: "owner@kaveri.in",
        recorded_at: "2026-12-01T00:00:00Z",
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : "";
      const method = (init?.method ?? "GET").toUpperCase();
      if (url.endsWith("/api/business/home")) {
        return jsonResp({
          mode: "stage4_dashboard",
          business: {
            id: "biz-1",
            name: "Kaveri Components",
            enterprise_type: "micro",
            gstin: "",
            udyam_number: "",
            recorded_at: "2026-12-01T00:00:00Z",
            updated_at: "2026-12-01T00:00:00Z",
          },
          capabilities: {
            parties: true,
            commerce: true,
            receivables: true,
            evidence: true,
            communications: true,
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
          stage3: null,
          dashboard: {
            total_owed_inr: "15000.00",
            total_overdue_inr: "15000.00",
            ageing_buckets: [],
            overdue_items: [],
            due_this_week_inr: "0.00",
            received_last_30_days_inr: "0.00",
            top_debtors: [],
          },
        });
      }
      if (url.includes("/api/communications/reminders/rem-1/complete") && method === "POST") {
        const done = { ...reminders[0], status: "done" };
        reminders = [];
        return jsonResp(done);
      }
      if (url.includes("/api/communications/reminders")) {
        return jsonResp({
          items: reminders,
          total: reminders.length,
          today_ist: "2026-12-04",
          overdue_count: reminders.length,
          due_today_count: 0,
          due_tomorrow_count: 1,
        });
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/home"]}>
          <Routes>
            <Route path="/home" element={<HomePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Follow-ups due today")).toBeInTheDocument();
    expect(await screen.findByText("Call Sharma Traders about INV-014")).toBeInTheDocument();
    expect(screen.getByText("Overdue")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Mark done" }));
    expect(await screen.findByText(/Log the call you just made\?/i)).toBeInTheDocument();
  });

  it("shows lawyer-review recording consent warning when picking an audio upload", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <EvidenceUploadPanel />
      </QueryClientProvider>,
    );

    const mp3 = new File([new Uint8Array([0x49, 0x44, 0x33, 0x03])], "call.mp3", {
      type: "audio/mpeg",
    });
    fireEvent.change(screen.getByLabelText("Choose evidence file"), {
      target: { files: [mp3] },
    });

    expect(await screen.findByText(RECORDING_CONSENT_NOTICE)).toBeInTheDocument();
  });
});
