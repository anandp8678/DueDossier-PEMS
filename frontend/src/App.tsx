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
      <div className="mx-auto max-w-4xl p-6">
        <p className="text-sm text-muted">Loading…</p>
      </div>
    );
  }
  return <Navigate to={auth.data ? "/home" : "/login"} replace />;
}

function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-4xl p-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <Link to="/" className="text-2xl font-bold text-brand">
            DueDossier
          </Link>
          <p className="text-sm text-muted">Delayed-payment records and evidence workspace</p>
        </div>

        <nav aria-label="Public navigation" className="flex flex-wrap items-center gap-4 text-sm">
          <Link to="/login" className="font-medium text-brand hover:underline">
            Log in
          </Link>
          <Link to="/signup" className="font-medium text-brand hover:underline">
            Sign up
          </Link>
          <Link to="/status" className="text-muted hover:text-ink">
            Status
          </Link>
        </nav>
      </header>

      <main>{children}</main>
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
