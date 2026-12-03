import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "./client";

const VALID_TOK_1 = "AbCdEfGhIjKlMnOpQrStUvWxYz123456";
const VALID_TOK_2 = "ZyXwVuTsRqPoNmLkJiHgFeDcBa654321";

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

describe("api CSRF handling", () => {
  it("fetches /api/csrf when csrftoken cookie is missing or malformed", async () => {
    document.cookie = "csrftoken=bad-short";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : "";
      if (url === "/api/csrf") {
        document.cookie = `csrftoken=${VALID_TOK_1}`;
        return jsonResp({ status: "ok" });
      }
      return jsonResp({ ok: true });
    });

    const out = await api<{ ok: boolean }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: "a@b.in", password: "x" }),
    });
    expect(out.ok).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[0][0]).toBe("/api/csrf");
    const headers = fetchSpy.mock.calls[1][1]?.headers as Headers;
    expect(headers.get("X-CSRFToken")).toBe(VALID_TOK_1);
  });

  it("refreshes /api/csrf once and retries on 403 CSRF rejection", async () => {
    document.cookie = `csrftoken=${VALID_TOK_1}`;
    let postAttempts = 0;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : "";
      if (url === "/api/csrf") {
        document.cookie = `csrftoken=${VALID_TOK_2}`;
        return jsonResp({ status: "ok" });
      }
      postAttempts += 1;
      if (postAttempts === 1) {
        return jsonResp(
          {
            error: {
              code: "permission_denied",
              message: "CSRF check failed",
              details: {},
              request_id: "r1",
            },
          },
          403,
        );
      }
      return jsonResp({ ok: true });
    });

    const out = await api<{ ok: boolean }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: "a@b.in", password: "x" }),
    });
    expect(out.ok).toBe(true);
    expect(postAttempts).toBe(2);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    const retryHeaders = fetchSpy.mock.calls[2][1]?.headers as Headers;
    expect(retryHeaders.get("X-CSRFToken")).toBe(VALID_TOK_2);
  });

  it("does not retry non-CSRF 403 responses", async () => {
    document.cookie = `csrftoken=${VALID_TOK_1}`;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResp(
        {
          error: {
            code: "permission_denied",
            message: "Access denied",
            details: {},
            request_id: "r2",
          },
        },
        403,
      ),
    );

    await expect(
      api("/auth/login", { method: "POST", body: JSON.stringify({}) }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("omits Content-Type header for FormData uploads while sending X-CSRFToken", async () => {
    document.cookie = `csrftoken=${VALID_TOK_1}`;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResp({ id: "ev-1" }, 201));
    const form = new FormData();
    form.append("title", "Signed PO");

    const out = await api<{ id: string }>("/evidence", { method: "POST", body: form });
    expect(out.id).toBe("ev-1");
    const headers = fetchSpy.mock.calls[0][1]?.headers as Headers;
    expect(headers.get("X-CSRFToken")).toBe(VALID_TOK_1);
    expect(headers.has("Content-Type")).toBe(false);
  });
});
