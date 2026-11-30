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

function csrfToken(): string {
  const m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export async function ensureCsrf(): Promise<void> {
  if (!csrfToken()) {
    const res = await fetch("/api/csrf", { credentials: "same-origin" });
    if (!res.ok) throw new Error("Unable to initialize CSRF protection");
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (method !== "GET" && method !== "HEAD") {
    await ensureCsrf();
    const token = csrfToken();
    if (token) headers.set("X-CSRFToken", token);
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  }
  const res = await fetch(`/api${path}`, { ...init, headers, credentials: "same-origin" });
  if (!res.ok) {
    let body: ApiErrorBody["error"];
    try {
      body = ((await res.json()) as ApiErrorBody).error;
    } catch {
      body = { code: "unknown", message: res.statusText, details: {}, request_id: "-" };
    }
    throw new ApiError(res.status, body);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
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
