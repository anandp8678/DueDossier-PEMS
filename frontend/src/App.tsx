import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { RedirectIfAuthenticated, RequireAuth } from "@/features/auth/AuthGuards";
import { LoginPage } from "@/features/auth/LoginPage";
import { SignupPage } from "@/features/auth/SignupPage";
import { useAuthSession, useLogout } from "@/features/auth/useAuth";
import { BusinessProfilePage } from "@/features/business/BusinessProfilePage";
import { StatusPage } from "@/features/status/StatusPage";

function HomeRedirect() {
  const auth = useAuthSession();
  if (auth.isPending) {
    return <p className="text-sm text-muted">Loading…</p>;
  }
  return <Navigate to={auth.data ? "/business" : "/login"} replace />;
}

export function App() {
  const auth = useAuthSession();
  const logout = useLogout();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout.mutateAsync();
    navigate("/login", { replace: true });
  }

  return (
    <div className="mx-auto max-w-4xl p-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <Link to="/" className="text-2xl font-bold text-brand">
            DueDossier
          </Link>
          <p className="text-sm text-muted">Delayed-payment records and evidence workspace</p>
        </div>

        <nav aria-label="Primary" className="flex flex-wrap items-center gap-3 text-sm">
          {auth.data ? (
            <>
              <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-ink">
                {auth.data.business.name} ·{" "}
                <span className="capitalize">{auth.data.business.enterprise_type}</span>
              </span>
              <span className="text-xs text-muted">{auth.data.user.email}</span>
              <Link to="/business" className="font-medium text-brand hover:underline">
                Business profile
              </Link>
              <Link to="/status" className="text-muted hover:text-ink">
                Status
              </Link>
              <Button
                variant="secondary"
                type="button"
                onClick={handleLogout}
                disabled={logout.isPending}
              >
                {logout.isPending ? "Logging out…" : "Log out"}
              </Button>
            </>
          ) : (
            <>
              <Link to="/login" className="font-medium text-brand hover:underline">
                Log in
              </Link>
              <Link to="/signup" className="font-medium text-brand hover:underline">
                Sign up
              </Link>
              <Link to="/status" className="text-muted hover:text-ink">
                Status
              </Link>
            </>
          )}
        </nav>
      </header>

      <main>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route
            path="/login"
            element={
              <RedirectIfAuthenticated>
                <LoginPage />
              </RedirectIfAuthenticated>
            }
          />
          <Route
            path="/signup"
            element={
              <RedirectIfAuthenticated>
                <SignupPage />
              </RedirectIfAuthenticated>
            }
          />
          <Route
            path="/business"
            element={
              <RequireAuth>
                <BusinessProfilePage />
              </RequireAuth>
            }
          />
          <Route path="/status" element={<StatusPage />} />
          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </main>
    </div>
  );
}
