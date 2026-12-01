import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomersPage } from "./CustomersPage";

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

describe("CustomersPage", () => {
  it("lists customers, filters archived, and submits a new customer with main contact", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/customers") && (!init?.method || init.method === "GET")) {
        return jsonResp({
          items: [
            {
              id: "c1111111-1111-1111-1111-111111111111",
              name: "Surya Agro Ltd",
              gstin: "27AAPFU0939F1ZV",
              pan: "AAPFU0939F",
              notes: "",
              is_archived: false,
              archived_at: null,
              primary_contact: {
                id: "ct-1",
                customer_id: "c1111111-1111-1111-1111-111111111111",
                name: "Ravi Verma",
                phone: "+91 98200 11111",
                email: "ravi@surya.in",
                address: "",
                role: "Accounts person",
                is_primary: true,
                recorded_at: "2026-12-01T00:00:00Z",
                updated_at: "2026-12-01T00:00:00Z",
              },
              contact_count: 1,
              recorded_at: "2026-12-01T00:00:00Z",
              updated_at: "2026-12-01T00:00:00Z",
            },
          ],
          total: 1,
        });
      }
      if (url.includes("include_archived=true")) {
        return jsonResp({ items: [], total: 0 });
      }
      if (url.endsWith("/api/customers") && init?.method === "POST") {
        return jsonResp(
          {
            id: "c2222222-2222-2222-2222-222222222222",
            name: "Narmada Pumps",
            gstin: "",
            pan: "AAPFU0939F",
            notes: "",
            is_archived: false,
            archived_at: null,
            primary_contact: null,
            contact_count: 1,
            recorded_at: "2026-12-01T00:00:00Z",
            updated_at: "2026-12-01T00:00:00Z",
          },
          201,
        );
      }
      return jsonResp({}, 404);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/customers"]}>
          <Routes>
            <Route path="/customers" element={<CustomersPage />} />
            <Route path="/customers/:customerId" element={<div>Customer Detail Route</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Surya Agro Ltd")).toBeInTheDocument();
    expect(screen.getByText(/Ravi Verma/)).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Show archived"));
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("include_archived=true"),
        expect.anything(),
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Add customer" }));
    fireEvent.change(screen.getByLabelText(/Customer name/), {
      target: { value: "Narmada Pumps" },
    });
    fireEvent.change(screen.getByLabelText(/^PAN/), { target: { value: "aapfu0939f" } });
    fireEvent.click(screen.getByLabelText("Add main contact person now"));
    fireEvent.change(screen.getByLabelText(/Contact name/), {
      target: { value: "Meera Joshi" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save customer" }));

    expect(await screen.findByText("Customer Detail Route")).toBeInTheDocument();
    const postCall = fetchSpy.mock.calls.find(
      ([u, init]) => String(u).endsWith("/api/customers") && init?.method === "POST",
    );
    expect(JSON.parse(String(postCall?.[1]?.body))).toMatchObject({
      name: "Narmada Pumps",
      pan: "AAPFU0939F",
      initial_contact: expect.objectContaining({ name: "Meera Joshi", is_primary: true }),
    });
  });
});
