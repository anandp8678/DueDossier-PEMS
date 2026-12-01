import { type FormEvent, useEffect, useState } from "react";
import { ApiError, extractFieldErrors, formatApiErrorMessage } from "@/api/client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/input";
import { useCreateCustomer } from "./useCustomers";

export function CustomerFormModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (customerId: string) => void;
}) {
  const create = useCreateCustomer();

  const [name, setName] = useState("");
  const [gstin, setGstin] = useState("");
  const [pan, setPan] = useState("");
  const [notes, setNotes] = useState("");
  const [addMainContact, setAddMainContact] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactRole, setContactRole] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactAddress, setContactAddress] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    if (!name.trim()) {
      setLocalError("Customer name is required.");
      return;
    }
    if (addMainContact && !contactName.trim()) {
      setLocalError("Enter the contact person's name or uncheck adding a contact.");
      return;
    }

    try {
      const created = await create.mutateAsync({
        name: name.trim(),
        gstin: gstin.trim(),
        pan: pan.trim(),
        notes: notes.trim(),
        initial_contact: addMainContact
          ? {
              name: contactName.trim(),
              role: contactRole.trim(),
              phone: contactPhone.trim(),
              email: contactEmail.trim(),
              address: contactAddress.trim(),
              is_primary: true,
            }
          : null,
      });
      setName("");
      setGstin("");
      setPan("");
      setNotes("");
      setAddMainContact(false);
      setContactName("");
      setContactRole("");
      setContactPhone("");
      setContactEmail("");
      setContactAddress("");
      onClose();
      onCreated?.(created.id);
    } catch {
      // Handled via create.error
    }
  }

  const fieldErrors = extractFieldErrors(create.error);
  const generalError = localError
    ? localError
    : create.error instanceof ApiError && Object.keys(fieldErrors).length === 0
      ? formatApiErrorMessage(create.error)
      : create.isError && Object.keys(fieldErrors).length === 0
        ? "Could not save customer."
        : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-customer-heading"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 id="add-customer-heading" className="text-lg font-semibold text-ink">
              Add customer
            </h2>
            <p className="text-sm text-muted">
              Save the buyer or company details for your private records.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-1 text-sm text-muted hover:bg-slate-100"
          >
            Close
          </button>
        </div>

        {generalError && (
          <Alert variant="error" className="mb-4">
            {generalError}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Field id="cust-name" label="Customer name" error={fieldErrors.name} required>
            <TextInput
              id="cust-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              hasError={Boolean(fieldErrors.name)}
              placeholder="Narmada Distributors"
              required
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="cust-gstin"
              label="GST number (GSTIN)"
              hint="Optional (15 characters)"
              error={fieldErrors.gstin}
            >
              <TextInput
                id="cust-gstin"
                type="text"
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                hasError={Boolean(fieldErrors.gstin)}
                placeholder="27AAPFU0939F1ZV"
                maxLength={15}
              />
            </Field>

            <Field
              id="cust-pan"
              label="PAN"
              hint="Optional (10 characters)"
              error={fieldErrors.pan}
            >
              <TextInput
                id="cust-pan"
                type="text"
                value={pan}
                onChange={(e) => setPan(e.target.value.toUpperCase())}
                hasError={Boolean(fieldErrors.pan)}
                placeholder="AAPFU0939F"
                maxLength={10}
              />
            </Field>
          </div>

          <Field id="cust-notes" label="Notes" error={fieldErrors.notes}>
            <textarea
              id="cust-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional delivery or billing notes"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-ink shadow-xs focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
            />
          </Field>

          <div className="border-t border-slate-100 pt-3">
            <label className="flex items-center gap-2 text-sm font-medium text-ink">
              <input
                type="checkbox"
                checked={addMainContact}
                onChange={(e) => setAddMainContact(e.target.checked)}
              />
              <span>Add main contact person now</span>
            </label>

            {addMainContact && (
              <div className="mt-3 grid gap-3 rounded-md border border-slate-200 bg-surface p-3.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field id="init-contact-name" label="Contact name" required>
                    <TextInput
                      id="init-contact-name"
                      type="text"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Meera Joshi"
                    />
                  </Field>
                </div>
                <Field id="init-contact-role" label="Role">
                  <TextInput
                    id="init-contact-role"
                    type="text"
                    value={contactRole}
                    onChange={(e) => setContactRole(e.target.value)}
                    placeholder="Accounts person"
                  />
                </Field>
                <Field id="init-contact-phone" label="Phone" error={fieldErrors.phone}>
                  <TextInput
                    id="init-contact-phone"
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    hasError={Boolean(fieldErrors.phone)}
                    placeholder="+91 98200 12345"
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Field id="init-contact-email" label="Email" error={fieldErrors.email}>
                    <TextInput
                      id="init-contact-email"
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      hasError={Boolean(fieldErrors.email)}
                      placeholder="accounts@buyer.in"
                    />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field id="init-contact-addr" label="Address">
                    <TextInput
                      id="init-contact-addr"
                      type="text"
                      value={contactAddress}
                      onChange={(e) => setContactAddress(e.target.value)}
                      placeholder="MIDC Industrial Area, Pune"
                    />
                  </Field>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Saving…" : "Save customer"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
