import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuditEventItem } from "./api";
import { BusinessProfilePage } from "./BusinessProfilePage";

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

describe("BusinessProfilePage", () => {
  it("edits business details and renders read-only action diary diffs", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    let biz = {
      id: "22222222-2222-2222-2222-222222222222",
      name: "Kaveri Components",
      enterprise_type: "micro",
      gstin: "",
      udyam_number: "",
      recorded_at: "2026-11-30T07:00:00Z",
      updated_at: "2026-11-30T07:00:00Z",
    };
    let events: AuditEventItem[] = [
      {
        id: "33333333-3333-3333-3333-333333333333",
        action: "business.created",
        target_type: "business",
        target_id: biz.id,
        actor_email: "owner@kaveri.in",
        summary: "Registered business Kaveri Components",
        changes: { name: { before: "", after: "Kaveri Components" } },
        request_id: "req-create-1",
        recorded_at: "2026-11-30T07:00:00Z",
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/business") && (!init?.method || init.method === "GET")) {
        return jsonResp(biz);
      }
      if (url.endsWith("/api/business") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        biz = { ...biz, ...body, updated_at: "2026-11-30T07:10:00Z" };
        events = [
          {
            id: "44444444-4444-4444-4444-444444444444",
            action: "business.updated",
            target_type: "business",
            target_id: biz.id,
            actor_email: "owner@kaveri.in",
            summary: "Updated business profile (name, enterprise_type)",
            changes: {
              name: { before: "Kaveri Components", after: body.name },
              enterprise_type: { before: "micro", after: body.enterprise_type },
            },
            request_id: "req-patch-2",
            recorded_at: "2026-11-30T07:10:00Z",
          },
          ...events,
        ];
        return jsonResp(biz);
      }
      if (url.includes("/api/business/audit")) {
        return jsonResp({ items: events, total: events.length });
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <BusinessProfilePage />
      </QueryClientProvider>,
    );

    expect(await screen.findByDisplayValue("Kaveri Components")).toBeInTheDocument();
    expect(await screen.findByText("Registered business Kaveri Components")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Business name/), {
      target: { value: "Kaveri Precision LLP" },
    });
    fireEvent.change(screen.getByLabelText(/Enterprise type/), {
      target: { value: "small" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText("Business profile saved and recorded in your action diary."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText("Updated business profile (name, enterprise_type)")).toBeInTheDocument(),
    );
    expect(screen.getByText("Kaveri Precision LLP")).toBeInTheDocument();
  });

  it("shows server field errors when GSTIN is invalid or duplicate", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/business") && (!init?.method || init.method === "GET")) {
        return jsonResp({
          id: "22222222-2222-2222-2222-222222222222",
          name: "Kaveri Components",
          enterprise_type: "micro",
          gstin: "",
          udyam_number: "",
          recorded_at: "2026-11-30T07:00:00Z",
          updated_at: "2026-11-30T07:00:00Z",
        });
      }
      if (url.endsWith("/api/business") && init?.method === "PATCH") {
        return jsonResp(
          {
            error: {
              code: "validation_failed",
              message: "Invalid GSTIN",
              details: { fields: { gstin: "Enter a valid 15-character GSTIN" } },
              request_id: "req-err",
            },
          },
          422,
        );
      }
      if (url.includes("/api/business/audit")) {
        return jsonResp({ items: [], total: 0 });
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <BusinessProfilePage />
      </QueryClientProvider>,
    );

    expect(await screen.findByDisplayValue("Kaveri Components")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/GST number/), { target: { value: "BADGSTIN" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Enter a valid 15-character GSTIN")).toBeInTheDocument();
  });
});
