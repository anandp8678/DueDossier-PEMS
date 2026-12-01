import { type FormEvent, useState } from "react";
import { ApiError, extractFieldErrors, formatApiErrorMessage } from "@/api/client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, TextInput } from "@/components/ui/input";
import type { ContactItem } from "./api";
import { useAddContact, useDeleteContact, useUpdateContact } from "./useCustomers";

export function ContactSection({
  customerId,
  contacts,
}: {
  customerId: string;
  contacts: ContactItem[];
}) {
  const addContact = useAddContact(customerId);
  const updateContact = useUpdateContact(customerId);
  const deleteContact = useDeleteContact(customerId);

  const [formMode, setFormMode] = useState<"closed" | "add" | ContactItem>("closed");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [isPrimary, setIsPrimary] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  function openAdd() {
    setFormMode("add");
    setName("");
    setRole("");
    setPhone("");
    setEmail("");
    setAddress("");
    setIsPrimary(contacts.length === 0);
    setLocalError(null);
  }

  function openEdit(c: ContactItem) {
    setFormMode(c);
    setName(c.name);
    setRole(c.role);
    setPhone(c.phone);
    setEmail(c.email);
    setAddress(c.address);
    setIsPrimary(c.is_primary);
    setLocalError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    if (!name.trim()) {
      setLocalError("Contact name is required.");
      return;
    }

    try {
      if (formMode === "add") {
        await addContact.mutateAsync({
          name: name.trim(),
          role: role.trim(),
          phone: phone.trim(),
          email: email.trim(),
          address: address.trim(),
          is_primary: isPrimary,
        });
      } else if (formMode !== "closed") {
        await updateContact.mutateAsync({
          contactId: formMode.id,
          payload: {
            name: name.trim(),
            role: role.trim(),
            phone: phone.trim(),
            email: email.trim(),
            address: address.trim(),
            is_primary: isPrimary,
          },
        });
      }
      setFormMode("closed");
    } catch {
      // Handled via mutation error state
    }
  }

  const activeMutation = formMode === "add" ? addContact : updateContact;
  const fieldErrors = extractFieldErrors(activeMutation.error);
  const generalError = localError
    ? localError
    : activeMutation.error instanceof ApiError && Object.keys(fieldErrors).length === 0
      ? formatApiErrorMessage(activeMutation.error)
      : null;

  return (
    <Card>
      <CardHeader
        title="Contacts"
        subtitle="Save people at this customer so reminders and messages reach the right person."
        meta={
          formMode === "closed" ? (
            <Button type="button" variant="secondary" onClick={openAdd}>
              Add contact
            </Button>
          ) : null
        }
      />

      <CardBody className="space-y-4">
        {formMode !== "closed" && (
          <form
            onSubmit={handleSubmit}
            className="space-y-3 rounded-md border border-slate-200 bg-surface p-4"
            noValidate
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">
                {formMode === "add" ? "New contact" : `Edit contact: ${formMode.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setFormMode("closed")}
                className="text-xs text-muted hover:underline"
              >
                Cancel
              </button>
            </div>

            {generalError && <Alert variant="error">{generalError}</Alert>}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="ct-name" label="Contact name" error={fieldErrors.name} required>
                <TextInput
                  id="ct-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  hasError={Boolean(fieldErrors.name)}
                />
              </Field>
              <Field id="ct-role" label="Role" error={fieldErrors.role}>
                <TextInput
                  id="ct-role"
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="Accounts person, Owner…"
                />
              </Field>
              <Field id="ct-phone" label="Phone" error={fieldErrors.phone}>
                <TextInput
                  id="ct-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  hasError={Boolean(fieldErrors.phone)}
                />
              </Field>
              <Field id="ct-email" label="Email" error={fieldErrors.email}>
                <TextInput
                  id="ct-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  hasError={Boolean(fieldErrors.email)}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field id="ct-addr" label="Address" error={fieldErrors.address}>
                  <TextInput
                    id="ct-addr"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </Field>
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={isPrimary}
                onChange={(e) => setIsPrimary(e.target.checked)}
              />
              <span>Mark as main contact</span>
            </label>

            <div className="flex justify-end gap-2">
              <Button type="submit" disabled={activeMutation.isPending}>
                {activeMutation.isPending ? "Saving…" : "Save contact"}
              </Button>
            </div>
          </form>
        )}

        {contacts.length === 0 ? (
          <p className="text-sm text-muted">
            No contacts added yet. Add a contact person (accounts, owner, or buyer) above.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {contacts.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-medium text-ink">{c.name}</span>
                    {c.role && <span className="text-xs text-muted">({c.role})</span>}
                    {c.is_primary && (
                      <span className="rounded bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand">
                        Main contact
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted">
                    {c.phone && <span>Phone: {c.phone}</span>}
                    {c.email && <span>Email: {c.email}</span>}
                    {c.address && <span>Address: {c.address}</span>}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {!c.is_primary && (
                    <button
                      type="button"
                      disabled={updateContact.isPending}
                      onClick={() =>
                        updateContact.mutate({ contactId: c.id, payload: { is_primary: true } })
                      }
                      className="font-medium text-brand hover:underline"
                    >
                      Set as main contact
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(c)}
                    className="text-muted hover:text-ink hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={deleteContact.isPending}
                    onClick={() => deleteContact.mutate(c.id)}
                    className="text-red-700 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
