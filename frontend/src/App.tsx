import type { ReactNode } from "react";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { RedirectIfAuthenticated, RequireAuth } from "@/features/auth/AuthGuards";
import { LoginPage } from "@/features/auth/LoginPage";
import { SignupPage } from "@/features/auth/SignupPage";
import { useAuthSession } from "@/features/auth/useAuth";
import { CustomerDetailPage } from "@/features/customers/CustomerDetailPage";
import { CustomersPage } from "@/features/customers/CustomersPage";
import { FollowUpsPage } from "@/features/communications/FollowUpsPage";
import { EvidencePage } from "@/features/evidence/EvidencePage";
import { HomePage } from "@/features/home/HomePage";
import { InvoiceDetailPage } from "@/features/invoices/InvoiceDetailPage";
import { InvoicesPage } from "@/features/invoices/InvoicesPage";
import { OverduePage } from "@/features/overdue/OverduePage";
import { PaymentsPage } from "@/features/payments/PaymentsPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { AppShell } from "@/features/shell/AppShell";
import { StatusPage } from "@/features/status/StatusPage";
import { TransactionsPage } from "@/features/transactions/TransactionsPage";

function HomeRedirect() {
  const auth = useAuthSession();
  if (auth.isPending) {
    return (
      <div className="dd-ambient-bg flex min-h-screen items-center justify-center p-6">
        <div className="dd-glass-dark rounded-2xl px-5 py-3 text-sm text-slate-200">
          Loading…
        </div>
      </div>
    );
  }
  return <Navigate to={auth.data ? "/home" : "/login"} replace />;
}

function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="dd-ambient-bg min-h-screen px-4 py-6 text-ink sm:px-6 sm:py-10">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
        <header className="dd-glass-dark flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-3.5 text-white">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#3b82f6] to-[#1d4ed8] text-white shadow-[0_6px_18px_rgba(47,107,255,0.45)]"
            >
              <svg viewBox="0 0 24 24" fill="none" className="h-4.5 w-4.5" stroke="currentColor" strokeWidth={2}>
                <path d="M7 4h8l4 4v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" />
                <path d="M14 4v4h4" />
                <path d="M9.5 13h5" />
                <path d="M9.5 16.5h3.5" />
              </svg>
            </span>
            <div>
              <Link to="/" className="text-xl font-bold tracking-tight text-white hover:text-blue-200">
                DueDossier
              </Link>
              <p className="text-xs text-slate-300">
                Delayed-payment records and evidence workspace
              </p>
            </div>
          </div>

          <nav aria-label="Public navigation" className="flex flex-wrap items-center gap-2 text-sm">
            <Link
              to="/login"
              className="rounded-full px-3.5 py-1.5 font-medium text-slate-200 transition hover:bg-white/10 hover:text-white"
            >
              Log in
            </Link>
            <Link
              to="/signup"
              className="rounded-full bg-gradient-to-r from-[#2962ff] to-[#4b83ff] px-3.5 py-1.5 font-medium text-white shadow-[0_4px_12px_rgba(41,98,255,0.4)] transition hover:brightness-110"
            >
              Sign up
            </Link>
            <Link
              to="/status"
              className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-slate-300 transition hover:bg-white/12 hover:text-white"
            >
              Status
            </Link>
          </nav>
        </header>

        <main>{children}</main>
      </div>
    </div>
  );
}

function StatusRoute() {
  const auth = useAuthSession();
  if (auth.data) {
    return (
      <AppShell>
        <StatusPage />
      </AppShell>
    );
  }
  return (
    <PublicLayout>
      <StatusPage />
    </PublicLayout>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />

      <Route
        path="/login"
        element={
          <PublicLayout>
            <RedirectIfAuthenticated>
              <LoginPage />
            </RedirectIfAuthenticated>
          </PublicLayout>
        }
      />
      <Route
        path="/signup"
        element={
          <PublicLayout>
            <RedirectIfAuthenticated>
              <SignupPage />
            </RedirectIfAuthenticated>
          </PublicLayout>
        }
      />

      <Route path="/status" element={<StatusRoute />} />

      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route path="/home" element={<HomePage />} />
        <Route path="/customers" element={<CustomersPage />} />
        <Route path="/customers/:customerId" element={<CustomerDetailPage />} />
        <Route path="/transactions" element={<TransactionsPage />} />
        <Route path="/invoices" element={<InvoicesPage />} />
        <Route path="/invoices/:invoiceId" element={<InvoiceDetailPage />} />
        <Route path="/payments" element={<PaymentsPage />} />
        <Route path="/evidence" element={<EvidencePage />} />
        <Route path="/follow-ups" element={<FollowUpsPage />} />
        <Route path="/overdue" element={<OverduePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/business" element={<Navigate to="/settings" replace />} />
      </Route>

      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
