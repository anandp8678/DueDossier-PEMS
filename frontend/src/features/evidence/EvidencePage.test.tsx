import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InvoiceDetailPage } from "@/features/invoices/InvoiceDetailPage";
import { EVIDENCE_INTEGRITY_NOTICE, EVIDENCE_MAX_BYTES, type EvidenceItem } from "./api";
import { EvidencePage } from "./EvidencePage";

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

const SAMPLE_SHA = "a1b2c3d4".repeat(8);

function makeItem(overrides: Partial<EvidenceItem> = {}): EvidenceItem {
  return {
    id: "ev-11111111-1111-1111-1111-111111111111",
    title: "Signed PO 104",
    evidence_type: "purchase_order",
    original_filename: "signed-po-104.pdf",
    detected_mime: "application/pdf",
    byte_size: 2048,
    sha256: SAMPLE_SHA,
    short_sha256: "a1b2c3d4…a1b2c3d4",
    document_date: "2026-12-01",
    recorded_at: "2026-12-03T10:00:00Z",
    updated_at: "2026-12-03T10:00:00Z",
    notes: "Sent by accounts on WhatsApp",
    can_preview_inline: true,
    is_audio: false,
    consent_notice: "",
    derived_from_id: null,
    derived_from_title: "",
    derivation_note: "",
    derived_versions: [],
    last_verified_at: "2026-12-03T10:00:00Z",
    last_verified_ok: true,
    removed_at: null,
    removed_by_email: "",
    removal_reason: "",
    reused_blob: false,
    integrity_notice: EVIDENCE_INTEGRITY_NOTICE,
    links: [
      {
        id: "lnk-1",
        target_type: "invoice",
        target_id: "inv-1",
        target_label: "Invoice INV-104 (₹11,800.00)",
        target_path: "/invoices/inv-1",
        recorded_at: "2026-12-03T10:00:00Z",
      },
    ],
    ...overrides,
  };
}

describe("EvidencePage & invoice embed", () => {
  it("lists evidence with shortened SHA-256, verified tick, preview/download and enforces >25MB + hard removal", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    let items: EvidenceItem[] = [makeItem()];

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      const method = (init?.method ?? "GET").toUpperCase();

      if (url.includes("/api/evidence") && method === "GET" && !url.includes("/history")) {
        return jsonResp({ items, total: items.length });
      }
      if (url.endsWith("/history")) {
        return jsonResp({ items: [], total: 0 });
      }
      if (url.endsWith("/verify") && method === "POST") {
        const failed = makeItem({ last_verified_ok: false });
        items = [failed];
        return jsonResp({
          item: failed,
          verified: false,
          expected_sha256: SAMPLE_SHA,
          computed_sha256: "f".repeat(64),
          verified_at: "2026-12-03T10:05:00Z",
          integrity_notice: EVIDENCE_INTEGRITY_NOTICE,
        });
      }
      if (url.endsWith("/remove") && method === "POST") {
        const parsed = JSON.parse(String(init?.body)) as { reason: string; confirm_removed: boolean };
        expect(parsed.confirm_removed).toBe(true);
        items = [];
        return jsonResp(
          makeItem({ removed_at: "2026-12-03T10:10:00Z", removal_reason: parsed.reason }),
        );
      }
      if (url.endsWith("/api/evidence") && method === "POST") {
        expect(init?.body).toBeInstanceOf(FormData);
        const added = makeItem({
          id: "ev-2",
          title: "Delivery photo",
          evidence_type: "delivery_proof",
          original_filename: "challan.jpg",
          detected_mime: "image/jpeg",
        });
        items = [added, ...items];
        return jsonResp(added, 201);
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/evidence"]}>
          <Routes>
            <Route path="/evidence" element={<EvidencePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Signed PO 104")).toBeInTheDocument();
    expect(screen.getByText("a1b2c3d4…a1b2c3d4")).toBeInTheDocument();
    expect(screen.getByText(/Verified/)).toBeInTheDocument();
    expect(screen.getByText(/does not prove the document was genuine/i)).toBeInTheDocument();

    // Open preview modal and verify PDF iframe + download link
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByTitle("Preview of Signed PO 104")).toBeInTheDocument();
    const dlLinks = screen.getAllByRole("link", { name: "Download" });
    expect(dlLinks[0]).toHaveAttribute(
      "href",
      "/api/evidence/ev-11111111-1111-1111-1111-111111111111/content?disposition=attachment",
    );
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    // Trigger Verify -> mismatch updates badge
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(await screen.findByText(/Integrity mismatch/)).toBeInTheDocument();

    // Hard removal warning requires REMOVE confirmation word
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText(/Deleting evidence is intentionally hard/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Reason for removal/), {
      target: { value: "Wrong scan uploaded" },
    });
    fireEvent.change(screen.getByLabelText(/Type "REMOVE" to confirm/), {
      target: { value: "wrong" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Mark removed" }));
    expect(await screen.findByText(/Type "REMOVE" in the confirmation box/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Type "REMOVE" to confirm/), {
      target: { value: "REMOVE" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Mark removed" }));
    await waitFor(() => expect(screen.queryByText("Signed PO 104")).not.toBeInTheDocument());

    // Open upload panel and check >25 MB file is refused client-side before calling fetch
    fireEvent.click(screen.getByRole("button", { name: "Upload evidence" }));
    const tooBigFile = new File(["x"], "huge.pdf", { type: "application/pdf" });
    Object.defineProperty(tooBigFile, "size", { value: EVIDENCE_MAX_BYTES + 1 });
    const postCountBefore = fetchSpy.mock.calls.filter(
      ([u, i]) => String(u).endsWith("/api/evidence") && i?.method === "POST",
    ).length;

    fireEvent.change(screen.getByLabelText("Choose evidence file"), {
      target: { files: [tooBigFile] },
    });
    expect(await screen.findByText(/Maximum allowed size is 25 MB/i)).toBeInTheDocument();
    const postCountAfter = fetchSpy.mock.calls.filter(
      ([u, i]) => String(u).endsWith("/api/evidence") && i?.method === "POST",
    ).length;
    expect(postCountAfter).toBe(postCountBefore);
  });

  it("renders drag-and-drop and camera upload panel right on the Invoice detail page", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : "";
      if (url.endsWith("/api/invoices/inv-1")) {
        return jsonResp({
          id: "inv-1",
          transaction_id: "tx-1",
          transaction_description: "Copper coils",
          customer_id: "cust-1",
          customer_name: "Narmada Pumps",
          invoice_number: "INV-104",
          invoice_date: "2026-12-01",
          credit_days: 30,
          due_date: "2026-12-31",
          subtotal_inr: "10000.00",
          tax_total_inr: "1800.00",
          total_inr: "11800.00",
          credited_inr: "0.00",
          paid_inr: "0.00",
          balance_inr: "11800.00",
          status: "not_due",
          days_late: 0,
          part_paid: false,
          notes: "",
          assessment: {
            agreed_days: 30,
            terms_written: true,
            legal_cap_days: 45,
            exceeds_legal_cap: false,
            agreed_due_date: "2026-12-31",
            legal_limit_date: "2027-01-15",
            is_past_due: false,
            is_past_legal_limit: false,
            notice: "Informational only.",
          },
          lines: [
            {
              position: 1,
              description: "Copper coils",
              quantity: "1",
              rate_inr: "10000.00",
              tax_rate: "18.00",
              taxable_amount_inr: "10000.00",
              tax_amount_inr: "1800.00",
              total_inr: "11800.00",
            },
          ],
          credit_notes: [],
          allocations: [],
          recorded_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        });
      }
      if (url.includes("/api/evidence")) {
        return jsonResp({ items: [makeItem()], total: 1 });
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/invoices/inv-1"]}>
          <Routes>
            <Route path="/invoices/:invoiceId" element={<InvoiceDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole("heading", { name: "Invoice INV-104" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Take photo" })).toBeInTheDocument();
    expect(screen.getByLabelText("Take photo with camera")).toHaveAttribute("capture", "environment");
    expect(await screen.findByText("Signed PO 104")).toBeInTheDocument();
  });
});
