import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { ChevronRightIcon } from "@/components/ui/icons";
import { TextInput } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { CustomerFormModal } from "./CustomerFormModal";
import { useCustomers } from "./useCustomers";

export function CustomersPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filterText, setFilterText] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [modalOpen, setModalOpen] = useState(() => searchParams.get("new") === "1");

  const isCreateOpen = modalOpen || searchParams.get("new") === "1";
  const customersQuery = useCustomers(filterText, includeArchived);

  function closeModal() {
    setModalOpen(false);
    if (searchParams.get("new") === "1") {
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      setSearchParams(next, { replace: true });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        description="People and companies your business sells to."
        primaryAction={
          <Button type="button" onClick={() => setModalOpen(true)}>
            Add customer
          </Button>
        }
      />

      <Card>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex-1 min-w-[220px] max-w-md">
              <label htmlFor="customer-filter" className="sr-only">
                Search customers
              </label>
              <TextInput
                id="customer-filter"
                type="search"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Search by name, GSTIN, PAN, or contact…"
              />
            </div>

            <div className="flex items-center gap-4 text-sm">
              <label className="flex items-center gap-2 text-ink">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => setIncludeArchived(e.target.checked)}
                />
                <span>Show archived</span>
              </label>
              {customersQuery.data && (
                <span className="text-xs font-medium text-muted">
                  {customersQuery.data.total}{" "}
                  {customersQuery.data.total === 1 ? "customer" : "customers"}
                </span>
              )}
            </div>
          </div>

          {customersQuery.isPending && <p className="text-sm text-muted">Loading customers…</p>}
          {customersQuery.isError && (
            <Alert variant="error">Could not load your customers. Try refreshing.</Alert>
          )}

          {customersQuery.data && customersQuery.data.items.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300/80 bg-white/55 px-4 py-8 text-center">
              <p className="text-base font-medium text-ink">
                {filterText.trim()
                  ? "No customers match that search."
                  : "No customers recorded yet."}
              </p>
              <p className="mt-1 text-sm text-muted">
                Add your first customer to keep their contacts and sales terms in one place.
              </p>
              {!filterText.trim() && (
                <Button
                  type="button"
                  variant="secondary"
                  className="mt-4"
                  onClick={() => setModalOpen(true)}
                >
                  Add customer
                </Button>
              )}
            </div>
          )}

          {customersQuery.data && customersQuery.data.items.length > 0 && (
            <ul className="divide-y divide-slate-200/60">
              {customersQuery.data.items.map((c) => (
                <li key={c.id}>
                  <Link
                    to={`/customers/${c.id}`}
                    className="-mx-2 flex items-center justify-between gap-4 rounded-xl px-3 py-3.5 transition-colors hover:bg-blue-50/50"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-semibold text-ink">{c.name}</span>
                        {c.is_archived && (
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-muted">
                            Archived
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                        {c.primary_contact ? (
                          <span>
                            Main contact:{" "}
                            <span className="font-medium text-ink">{c.primary_contact.name}</span>
                            {c.primary_contact.role ? ` (${c.primary_contact.role})` : ""}
                            {c.primary_contact.phone ? ` · ${c.primary_contact.phone}` : ""}
                          </span>
                        ) : (
                          <span>No contact added</span>
                        )}
                        {c.gstin && <span>GSTIN: {c.gstin}</span>}
                        {c.pan && <span>PAN: {c.pan}</span>}
                      </div>
                    </div>
                    <ChevronRightIcon className="h-5 w-5 shrink-0 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <CustomerFormModal
        open={isCreateOpen}
        onClose={closeModal}
        onCreated={(id) => navigate(`/customers/${id}`)}
      />
    </div>
  );
}
