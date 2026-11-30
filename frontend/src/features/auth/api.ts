import { ApiError, api } from "@/api/client";
import type { components } from "@/api/schema";

export type AuthSession = components["schemas"]["AuthSessionOut"];
export type SignupPayload = components["schemas"]["SignupIn"];
export type LoginPayload = components["schemas"]["LoginIn"];

export async function fetchAuthSession(): Promise<AuthSession | null> {
  try {
    return await api<AuthSession>("/auth/me");
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      return null;
    }
    throw err;
  }
}

export function loginRequest(payload: LoginPayload): Promise<AuthSession> {
  return api<AuthSession>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function signupRequest(payload: SignupPayload): Promise<AuthSession> {
  return api<AuthSession>("/auth/signup", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function logoutRequest(): Promise<{ status: string }> {
  return api<{ status: string }>("/auth/logout", {
    method: "POST",
  });
}
