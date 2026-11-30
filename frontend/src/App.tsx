import { Route, Routes } from "react-router-dom";
import { StatusPage } from "@/features/status/StatusPage";

export function App() {
  return (
    <div className="mx-auto max-w-4xl p-6">
      <header className="mb-6 border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-bold text-brand">DueDossier</h1>
        <p className="text-sm text-muted">Delayed-payment records and evidence workspace</p>
      </header>
      <main>
        <Routes>
          <Route path="*" element={<StatusPage />} />
        </Routes>
      </main>
    </div>
  );
}
