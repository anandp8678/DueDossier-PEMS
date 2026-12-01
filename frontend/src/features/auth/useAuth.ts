import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type AuthSession,
  type LoginPayload,
  type SignupPayload,
  fetchAuthSession,
  loginRequest,
  logoutRequest,
  signupRequest,
} from "./api";

export const AUTH_QUERY_KEY = ["auth", "me"] as const;

export function useAuthSession() {
  return useQuery<AuthSession | null>({
    queryKey: AUTH_QUERY_KEY,
    queryFn: fetchAuthSession,
    retry: false,
    staleTime: 30_000,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: LoginPayload) => loginRequest(payload),
    onSuccess: (session) => {
      queryClient.removeQueries({ queryKey: ["business"] });
      queryClient.removeQueries({ queryKey: ["workspace"] });
      queryClient.setQueryData(AUTH_QUERY_KEY, session);
    },
  });
}

export function useSignup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: SignupPayload) => signupRequest(payload),
    onSuccess: (session) => {
      queryClient.removeQueries({ queryKey: ["business"] });
      queryClient.removeQueries({ queryKey: ["workspace"] });
      queryClient.setQueryData(AUTH_QUERY_KEY, session);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logoutRequest,
    onSuccess: () => {
      queryClient.clear();
      queryClient.setQueryData(AUTH_QUERY_KEY, null);
    },
  });
}
