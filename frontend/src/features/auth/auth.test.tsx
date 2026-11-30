import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginPage } from "./LoginPage";
import { SignupPage } from "./SignupPage";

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

describe("Auth pages", () => {
  it("validates password confirmation and submits signup payload", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResp(
        {
          user: {
            id: "11111111-1111-1111-1111-111111111111",
            email: "owner@alpha.in",
            role: "owner",
            recorded_at: "2026-11-30T07:00:00Z",
          },
          business: {
            id: "22222222-2222-2222-2222-222222222222",
            name: "Alpha Works",
            enterprise_type: "small",
            gstin: "27AAPFU0939F1ZV",
            udyam_number: "UDYAM-MH-01-0000123",
            recorded_at: "2026-11-30T07:00:00Z",
            updated_at: "2026-11-30T07:00:00Z",
          },
        },
        201,
      ),
    );

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/signup"]}>
          <Routes>
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/business" element={<div>Business Workspace</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText(/Email address/), {
      target: { value: "owner@alpha.in" },
    });
    fireEvent.change(screen.getByLabelText(/^Password/), {
      target: { value: "StrongPass#2026" },
    });
    fireEvent.change(screen.getByLabelText(/Confirm password/), {
      target: { value: "Mismatch#2026" },
    });
    fireEvent.change(screen.getByLabelText(/Business name/), {
      target: { value: "Alpha Works" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create account/ }));

    expect(await screen.findByText("Passwords do not match")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Confirm password/), {
      target: { value: "StrongPass#2026" },
    });
    fireEvent.change(screen.getByLabelText(/Enterprise type/), {
      target: { value: "small" },
    });
    fireEvent.change(screen.getByLabelText(/GST number/), {
      target: { value: "27aapfu0939f1zv" },
    });
    fireEvent.change(screen.getByLabelText(/Udyam registration number/), {
      target: { value: "udyam-mh-01-0000123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create account/ }));

    expect(await screen.findByText("Business Workspace")).toBeInTheDocument();
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    const [, init] = fetchSpy.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toEqual({
      email: "owner@alpha.in",
      password: "StrongPass#2026",
      business_name: "Alpha Works",
      enterprise_type: "small",
      gstin: "27AAPFU0939F1ZV",
      udyam_number: "UDYAM-MH-01-0000123",
    });
  });

  it("displays lockout countdown and disables submit on 429 account_locked", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResp(
        {
          error: {
            code: "account_locked",
            message: "Too many failed login attempts. Try again later.",
            details: { retry_after_seconds: 900 },
            request_id: "req-1",
          },
        },
        429,
      ),
    );

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/login"]}>
          <LoginPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText(/Email address/), {
      target: { value: "owner@alpha.in" },
    });
    fireEvent.change(screen.getByLabelText(/Password/), {
      target: { value: "wrong-pass" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(
      await screen.findByText(/Too many wrong passwords\. Please wait 15:00 before trying again\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log in" })).toBeDisabled();
  });

  it("shows hint and request reference on 500 internal_error", async () => {
    document.cookie = "csrftoken=AbCdEfGhIjKlMnOpQrStUvWxYz123456";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResp(
        {
          error: {
            code: "internal_error",
            message: "Something went wrong",
            details: { hint: "Run database migrations (python manage.py migrate)." },
            request_id: "abcdef1234567890",
          },
        },
        500,
      ),
    );

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/login"]}>
          <LoginPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText(/Email address/), {
      target: { value: "owner@alpha.in" },
    });
    fireEvent.change(screen.getByLabelText(/Password/), {
      target: { value: "StrongPass#2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(
      await screen.findByText(
        "Something went wrong: Run database migrations (python manage.py migrate). (Ref: abcdef123456)",
      ),
    ).toBeInTheDocument();
  });
});
