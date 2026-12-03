export interface ApiErrorBody {
  error: { code: string; message: string; details: unknown; request_id: string };
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public body: ApiErrorBody["error"],
  ) {
    super(body.message);
  }
}

const VALID_CSRF_RE = /^(?:[A-Za-z0-9]{32}|[A-Za-z0-9]{64})$/;

function csrfToken(): string {
  const m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export async function ensureCsrf(force = false): Promise<void> {
  if (force || !VALID_CSRF_RE.test(csrfToken())) {
    const res = await fetch("/api/csrf", { credentials: "same-origin" });
    if (!res.ok) throw new Error("Unable to initialize CSRF protection");
  }
}

async function requestApi<T>(path: string, init: RequestInit, retried: boolean): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const isUnsafe = method !== "GET" && method !== "HEAD";
  const headers = new Headers(init.headers);
  if (isUnsafe) {
    await ensureCsrf();
    const token = csrfToken();
    if (token) headers.set("X-CSRFToken", token);
    const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
    if (init.body && !isFormData && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
  }
  const res = await fetch(`/api${path}`, { ...init, headers, credentials: "same-origin" });
  if (!res.ok) {
    let body: ApiErrorBody["error"];
    try {
      body = ((await res.json()) as ApiErrorBody).error;
    } catch {
      body = {
        code: res.status === 413 ? "payload_too_large" : "unknown",
        message: res.status === 413 ? "File is too large for upload." : res.statusText,
        details: {},
        request_id: "-",
      };
    }
    if (
      !retried &&
      isUnsafe &&
      res.status === 403 &&
      body.code === "permission_denied" &&
      body.message.toLowerCase().includes("csrf")
    ) {
      await ensureCsrf(true);
      return requestApi<T>(path, init, true);
    }
    throw new ApiError(res.status, body);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  return requestApi<T>(path, init, false);
}

export function extractFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  const details = error.body.details;
  if (!details || typeof details !== "object") return {};

  const out: Record<string, string> = {};
  const fields = (details as { fields?: unknown }).fields;
  if (fields && typeof fields === "object") {
    for (const [key, val] of Object.entries(fields as Record<string, unknown>)) {
      if (typeof val === "string") out[key] = val;
    }
  }
  const pydanticErrors = (details as { errors?: unknown }).errors;
  if (Array.isArray(pydanticErrors)) {
    for (const item of pydanticErrors) {
      if (!item || typeof item !== "object") continue;
      const loc = (item as { loc?: unknown }).loc;
      const msg = (item as { msg?: unknown }).msg;
      if (Array.isArray(loc) && typeof msg === "string" && loc.length > 0) {
        const key = String(loc[loc.length - 1]);
        if (!out[key]) out[key] = msg;
      }
    }
  }
  return out;
}

export function extractRetryAfterSeconds(error: unknown): number | null {
  if (!(error instanceof ApiError)) return null;
  const details = error.body.details;
  if (!details || typeof details !== "object") return null;
  const sec = (details as { retry_after_seconds?: unknown }).retry_after_seconds;
  return typeof sec === "number" && Number.isFinite(sec) && sec > 0 ? Math.ceil(sec) : null;
}

export function formatApiErrorMessage(error: ApiError): string {
  const details = error.body.details;
  const hint =
    details && typeof details === "object" && typeof (details as { hint?: unknown }).hint === "string"
      ? (details as { hint: string }).hint
      : null;
  const ref =
    error.body.request_id && error.body.request_id !== "-"
      ? ` (Ref: ${error.body.request_id.slice(0, 12)})`
      : "";
  if (error.status >= 500) {
    return hint
      ? `${error.body.message}: ${hint}${ref}`
      : `${error.body.message}. Check /status or backend logs.${ref}`;
  }
  return error.body.message;
}
