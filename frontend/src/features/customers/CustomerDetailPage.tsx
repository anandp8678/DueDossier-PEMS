import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiError, extractFieldErrors, formatApiErrorMessage } from "@/api/client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, TextInput } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { CommunicationSection } from "@/features/communications/CommunicationSection";
import { EntityEvidenceSection } from "@/features/evidence/EntityEvidenceSection";
import {
  type EditableTransactionShape,
  TransactionFormModal,
} from "@/features/transactions/TransactionFormModal";
import { CustomerReceivablesSection } from "@/features/invoices/CustomerReceivablesSection";
import { useInvoices } from "@/features/receivables/useReceivables";
import { TransactionRowCard } from "@/features/transactions/TransactionListSection";
import { formatInr } from "@/lib/money";
import { MSMED_INFORMATIONAL_NOTICE } from "@/lib/msmed";
import { ContactSection } from "./ContactSection";
import {
  useArchiveCustomer,
  useCustomerDetail,
  useDeleteCustomer,
  useRestoreCustomer,
  useUpdateCustomer,
} from "./useCustomers";

export function CustomerDetailPage() {
  const { customerId = "" } = useParams<{ customerId: string }>();
  const navigate = useNavigate();

  const detailQuery = useCustomerDetail(customerId);
  const customerInvoices = useInvoices(customerId ? { customerId } : {});
  const updateCustomer = useUpdateCustomer(customerId);
  const archive = useArchiveCustomer(customerId);
  const restore = useRestoreCustomer(customerId);
  const remove = useDeleteCustomer(customerId);

  const [editingInfo, setEditingInfo] = useState(false);
  const [name, setName] = useState("");
  const [gstin, setGstin] = useState("");
  const [pan, setPan] = useState("");
  const [notes, setNotes] = useState("");
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<EditableTransactionShape | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!detailQuery.data) return;
    setName(detailQuery.data.name);
    setGstin(detailQuery.data.gstin);
    setPan(detailQuery.data.pan);
    setNotes(detailQuery.data.notes);
  }, [detailQuery.data]);

  if (detailQuery.isPending) {
    return <p className="text-base text-muted">Loading customer workspace…</p>;
  }
  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="space-y-4">
        <Alert variant="error">Customer record could not be loaded.</Alert>
        <Link to="/customers" className="text-sm font-medium text-brand hover:underline">
          Back to customers
        </Link>
      </div>
    );
  }

  const detail = detailQuery.data;
  const fieldErrors = extractFieldErrors(updateCustomer.error);

  async function handleSaveCustomer(e: FormEvent) {
    e.preventDefault();
    setActionError(null);
    try {
      await updateCustomer.mutateAsync({
        name: name.trim(),
        gstin: gstin.trim(),
        pan: pan.trim(),
        notes: notes.trim(),
      });
      setEditingInfo(false);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(extractFieldErrors(err)).length === 0) {
        setActionError(formatApiErrorMessage(err));
      }
    }
  }

  async function handleDelete() {
    setActionError(null);
    try {
      await remove.mutateAsync();
      navigate("/customers", { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setActionError(formatApiErrorMessage(err));
      }
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to="/customers" className="text-sm font-medium text-brand hover:underline">
          ← All customers
        </Link>
      </div>

      <PageHeader
        title={detail.name}
        description={
          detail.is_archived
            ? "Archived customer — restore before recording new sales."
            : "Contacts, sales history, agreed due dates, and MSMED limits."
        }
        primaryAction={
          !detail.is_archived ? (
            <Button
              type="button"
              onClick={() => {
                setEditingTx(null);
                setTxModalOpen(true);
              }}
            >
              Record sale
            </Button>
          ) : (
            <Button type="button" variant="secondary" onClick={() => restore.mutate()}>
              Restore customer
            </Button>
          )
        }
      />

      {actionError && <Alert variant="error">{actionError}</Alert>}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardBody>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">
              Total amount sold
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
              {formatInr(detail.total_sold_inr)}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">
              Transactions
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
              {detail.transaction_count}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">
              Passed due date
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-red-800">
              {detail.past_due_count}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              Sales past their due date. Invoices below show what is still owed.
            </p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Customer details"
          meta={
            !editingInfo && (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="secondary" onClick={() => setEditingInfo(true)}>
                  Edit details
                </Button>
                {!detail.is_archived ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={archive.isPending}
                    onClick={() => archive.mutate()}
                  >
                    Archive customer
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={restore.isPending}
                    onClick={() => restore.mutate()}
                  >
                    Restore customer
                  </Button>
                )}
              </div>
            )
          }
        />
        <CardBody>
          {editingInfo ? (
            <form onSubmit={handleSaveCustomer} className="space-y-4" noValidate>
              <Field id="edit-cust-name" label="Customer name" error={fieldErrors.name} required>
                <TextInput
                  id="edit-cust-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  hasError={Boolean(fieldErrors.name)}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="edit-cust-gstin" label="GST number (GSTIN)" error={fieldErrors.gstin}>
                  <TextInput
                    id="edit-cust-gstin"
                    type="text"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    hasError={Boolean(fieldErrors.gstin)}
                    maxLength={15}
                  />
                </Field>
                <Field id="edit-cust-pan" label="PAN" error={fieldErrors.pan}>
                  <TextInput
                    id="edit-cust-pan"
                    type="text"
                    value={pan}
                    onChange={(e) => setPan(e.target.value.toUpperCase())}
                    hasError={Boolean(fieldErrors.pan)}
                    maxLength={10}
                  />
                </Field>
              </div>
              <Field id="edit-cust-notes" label="Notes" error={fieldErrors.notes}>
                <textarea
                  id="edit-cust-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-ink shadow-xs focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
                />
              </Field>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setEditingInfo(false);
                    setName(detail.name);
                    setGstin(detail.gstin);
                    setPan(detail.pan);
                    setNotes(detail.notes);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={updateCustomer.isPending}>
                  {updateCustomer.isPending ? "Saving…" : "Save changes"}
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <dl className="grid gap-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted">GSTIN</dt>
                  <dd className="mt-1 font-medium text-ink">{detail.gstin || "Not provided"}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted">PAN</dt>
                  <dd className="mt-1 font-medium text-ink">{detail.pan || "Not provided"}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted">Status</dt>
                  <dd className="mt-1 font-medium text-ink">
                    {detail.is_archived ? "Archived" : "Active"}
                  </dd>
                </div>
              </dl>

              {detail.notes && (
                <div className="border-t border-slate-100 pt-3 text-sm">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">Notes</p>
                  <p className="mt-1 whitespace-pre-wrap text-ink">{detail.notes}</p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-muted">
                {detail.can_delete ? (
                  <>
                    <span>No transactions recorded for this customer yet.</span>
                    <button
                      type="button"
                      disabled={remove.isPending}
                      onClick={handleDelete}
                      className="font-medium text-red-700 hover:underline"
                    >
                      Delete customer
                    </button>
                  </>
                ) : (
                  <span>
                    Customers with recorded transactions cannot be deleted — archive them to hide
                    from active lists while keeping the ledger intact.
                  </span>
                )}
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <ContactSection customerId={detail.id} contacts={detail.contacts} />

      <EntityEvidenceSection
        targetType="customer"
        targetId={detail.id}
        targetLabel={detail.name}
      />

      <CustomerReceivablesSection customerId={detail.id} />

      <CommunicationSection
        targetType="customer"
        customerId={detail.id}
        customerName={detail.name}
        availableInvoices={(customerInvoices.data?.items ?? []).map((inv) => ({
          id: inv.id,
          invoice_number: inv.invoice_number,
        }))}
      />

      <Card>
        <CardHeader
          title="Transactions"
          subtitle="All recorded sales with agreed due dates and statutory MSMED caps."
          meta={`${detail.transaction_count} ${detail.transaction_count === 1 ? "sale" : "sales"}`}
        />
        <CardBody className="space-y-4">
          {detail.transactions.length === 0 ? (
            <p className="text-sm text-muted">No sales recorded for this customer yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {detail.transactions.map((tx) => (
                <TransactionRowCard
                  key={tx.id}
                  tx={{ ...tx, customer_id: detail.id, customer_name: detail.name }}
                  onCorrect={(editable) => setEditingTx(editable)}
                />
              ))}
            </ul>
          )}
          <p className="border-t border-slate-100 pt-3 text-xs text-muted">
            {MSMED_INFORMATIONAL_NOTICE}
          </p>
        </CardBody>
      </Card>

      <TransactionFormModal
        open={txModalOpen || editingTx !== null}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
        }}
        fixedCustomerId={detail.id}
        editingTx={editingTx}
      />
    </div>
  );
}
