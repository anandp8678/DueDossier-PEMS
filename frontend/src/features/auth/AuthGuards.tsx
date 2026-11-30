import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAuthSession } from "./useAuth";

export function RequireAuth({ children }: { children: ReactNode }) {
  const auth = useAuthSession();

  if (auth.isPending) {
    return <p className="text-sm text-muted">Checking session…</p>;
  }
  if (auth.isError) {
    return (
      <div className="space-y-3">
        <Alert variant="error">Could not verify your session. Check that the backend is running.</Alert>
        <Button variant="secondary" onClick={() => auth.refetch()}>
          Retry
        </Button>
      </div>
    );
  }
  if (!auth.data) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export function RedirectIfAuthenticated({ children }: { children: ReactNode }) {
  const auth = useAuthSession();

  if (auth.isPending) {
    return <p className="text-sm text-muted">Checking session…</p>;
  }
  if (auth.data) {
    return <Navigate to="/business" replace />;
  }
  return <>{children}</>;
}
