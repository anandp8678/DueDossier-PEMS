export interface ApiErrorBody {
  error: { code: string; message: string; details: unknown; request_id: string };
}

export class ApiError extends Error {
  constructor(public status: number, public body: ApiErrorBody["error"]) {
    super(body.message);
  }
}

function csrfToken(): string {
  const m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export async function ensureCsrf(): Promise<void> {
  if (!csrfToken()) await fetch("/api/csrf", { credentials: "same-origin" });
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (method !== "GET" && method !== "HEAD") {
    await ensureCsrf();
    headers.set("X-CSRFToken", csrfToken());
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
  return (await res.json()) as T;
}
