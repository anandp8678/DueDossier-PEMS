import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ApiError, extractRetryAfterSeconds, formatApiErrorMessage } from "@/api/client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/input";
import { useLogin } from "./useAuth";

function formatLockoutRemaining(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function LoginPage() {
  const navigate = useNavigate();
  const login = useLogin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);
  const [lockSeconds, setLockSeconds] = useState<number>(0);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockSeconds]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setClientError(null);

    if (!email.trim() || !password) {
      setClientError("Enter both your email and password.");
      return;
    }

    try {
      await login.mutateAsync({ email: email.trim(), password });
      navigate("/home", { replace: true });
    } catch (err) {
      const retryAfter = extractRetryAfterSeconds(err);
      if (err instanceof ApiError && err.body.code === "account_locked" && retryAfter) {
        setLockSeconds(retryAfter);
      }
    }
  }

  const serverErr = login.error instanceof ApiError ? login.error : null;
  const isLocked = serverErr?.body.code === "account_locked" && lockSeconds > 0;
  const bannerMessage = clientError
    ? clientError
    : isLocked
      ? `Too many wrong passwords. Please wait ${formatLockoutRemaining(lockSeconds)} before trying again.`
      : serverErr
        ? formatApiErrorMessage(serverErr)
        : login.isError
          ? "Unable to sign in right now. Please try again."
          : null;

  return (
    <section className="dd-canvas-frosted mx-auto max-w-md rounded-3xl p-6 shadow-2xl sm:p-8">
      <div className="mb-5 space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand">
          Workspace Sign-In
        </p>
        <h2 className="text-xl font-bold tracking-tight text-ink">Sign in to your business</h2>
        <p className="text-sm text-muted">
          Access is private to your business account.
        </p>
      </div>

      {bannerMessage && (
        <Alert variant={isLocked ? "warning" : "error"} className="mb-4">
          {bannerMessage}
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Field id="login-email" label="Email address" required>
          <TextInput
            id="login-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="owner@company.in"
            required
          />
        </Field>

        <Field id="login-password" label="Password" required>
          <TextInput
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>

        <Button type="submit" className="w-full" disabled={login.isPending || isLocked}>
          {login.isPending ? "Signing in…" : "Log in"}
        </Button>
      </form>

      <p className="mt-5 border-t border-slate-100 pt-4 text-center text-sm text-muted">
        New to DueDossier?{" "}
        <Link to="/signup" className="font-medium text-brand hover:underline">
          Create your business account
        </Link>
      </p>
    </section>
  );
}
