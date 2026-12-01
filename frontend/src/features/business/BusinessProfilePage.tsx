import { type FormEvent, useEffect, useState } from "react";
import { ApiError, extractFieldErrors, formatApiErrorMessage } from "@/api/client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextInput } from "@/components/ui/input";
import { formatDateTimeIn } from "@/lib/dates";
import type { AuditEventItem } from "./api";
import { useBusiness, useBusinessAudit, useUpdateBusiness } from "./useBusiness";

const ACTION_LABELS: Record<string, string> = {
  "business.created": "Business registered",
  "business.updated": "Business profile updated",
  "auth.signed_up": "Owner account created",
  "auth.logged_in": "Signed in",
  "auth.logged_out": "Signed out",
  "auth.login_failed": "Failed sign-in attempt",
  "auth.account_locked": "Account temporarily locked",
};

const FIELD_LABELS: Record<string, string> = {
  name: "Business name",
  enterprise_type: "Enterprise type",
  gstin: "GST number",
  udyam_number: "Udyam number",
};

function isDiffRecord(val: unknown): val is { before: string; after: string } {
  return (
    Boolean(val) &&
    typeof val === "object" &&
    "before" in (val as Record<string, unknown>) &&
    "after" in (val as Record<string, unknown>)
  );
}

function DiaryEntryRow({ event }: { event: AuditEventItem }) {
  const changeEntries = Object.entries(event.changes ?? {});
  return (
    <li className="border-b border-slate-100 py-3.5 last:border-b-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-ink">
            {ACTION_LABELS[event.action] ?? event.action}
          </span>
          <span className="text-sm font-medium text-ink">{event.summary}</span>
        </div>
        <time
          dateTime={event.recorded_at}
          className="text-xs text-muted"
        >
          {formatDateTimeIn(event.recorded_at)}
        </time>
      </div>

      <p className="mt-1 text-xs text-muted">
        By <span className="font-medium text-ink">{event.actor_email || "System"}</span>
        {event.request_id ? ` · Ref ${event.request_id.slice(0, 12)}` : ""}
      </p>

      {changeEntries.length > 0 && (
        <dl className="mt-2 grid gap-1.5 rounded bg-slate-50 px-3 py-2 text-xs">
          {changeEntries.map(([key, value]) => (
            <div key={key} className="flex flex-wrap gap-1.5">
              <dt className="font-medium text-muted">{FIELD_LABELS[key] ?? key}:</dt>
              {isDiffRecord(value) ? (
                <dd className="text-ink">
                  <span className="line-through opacity-70">{value.before || "(blank)"}</span>
                  {" → "}
                  <span className="font-medium">{value.after || "(blank)"}</span>
                </dd>
              ) : (
                <dd className="text-ink">{String(value)}</dd>
              )}
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

export function BusinessProfilePage() {
  const businessQuery = useBusiness();
  const auditQuery = useBusinessAudit();
  const update = useUpdateBusiness();

  const [name, setName] = useState("");
  const [enterpriseType, setEnterpriseType] = useState<"micro" | "small">("micro");
  const [gstin, setGstin] = useState("");
  const [udyamNumber, setUdyamNumber] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!businessQuery.data) return;
    setName(businessQuery.data.name);
    setEnterpriseType(businessQuery.data.enterprise_type === "small" ? "small" : "micro");
    setGstin(businessQuery.data.gstin);
    setUdyamNumber(businessQuery.data.udyam_number);
  }, [businessQuery.data]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSavedNotice(false);
    try {
      await update.mutateAsync({
        name: name.trim(),
        enterprise_type: enterpriseType,
        gstin: gstin.trim(),
        udyam_number: udyamNumber.trim(),
      });
      setSavedNotice(true);
    } catch {
      // Handled via update.error
    }
  }

  if (businessQuery.isPending) {
    return <p className="text-sm text-muted">Loading business profile…</p>;
  }
  if (businessQuery.isError) {
    return (
      <Alert variant="error">
        Unable to load your business profile. Please refresh or sign in again.
      </Alert>
    );
  }

  const biz = businessQuery.data;
  const fieldErrors = extractFieldErrors(update.error);
  const generalError =
    update.error instanceof ApiError && Object.keys(fieldErrors).length === 0
      ? formatApiErrorMessage(update.error)
      : update.isError && Object.keys(fieldErrors).length === 0
        ? "Could not save business changes."
        : null;

  return (
    <div className="space-y-8">
      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-xl font-semibold text-ink">Business Profile</h2>
            <p className="text-sm text-muted">
              Only your business account can view or update these details.
            </p>
          </div>
          <div className="text-right text-xs text-muted">
            <p>Created: {formatDateTimeIn(biz.recorded_at)}</p>
            <p>Last updated: {formatDateTimeIn(biz.updated_at)}</p>
          </div>
        </div>

        {savedNotice && (
          <Alert variant="success" className="mb-4">
            Business profile saved and recorded in your action diary.
          </Alert>
        )}
        {generalError && (
          <Alert variant="error" className="mb-4">
            {generalError}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <div className="sm:col-span-2">
            <Field id="biz-name" label="Business name" error={fieldErrors.name} required>
              <TextInput
                id="biz-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setSavedNotice(false);
                }}
                hasError={Boolean(fieldErrors.name)}
                required
              />
            </Field>
          </div>

          <Field
            id="biz-type"
            label="Enterprise type"
            error={fieldErrors.enterprise_type}
            required
          >
            <SelectInput
              id="biz-type"
              value={enterpriseType}
              onChange={(e) => {
                setEnterpriseType(e.target.value as "micro" | "small");
                setSavedNotice(false);
              }}
              hasError={Boolean(fieldErrors.enterprise_type)}
            >
              <option value="micro">Micro</option>
              <option value="small">Small</option>
            </SelectInput>
          </Field>

          <Field
            id="biz-gstin"
            label="GST number (GSTIN)"
            hint="Optional (15 characters, e.g. 27AAPFU0939F1ZV)."
            error={fieldErrors.gstin}
          >
            <TextInput
              id="biz-gstin"
              type="text"
              value={gstin}
              onChange={(e) => {
                setGstin(e.target.value.toUpperCase());
                setSavedNotice(false);
              }}
              hasError={Boolean(fieldErrors.gstin)}
              placeholder="Not registered"
              maxLength={15}
            />
          </Field>

          <div className="sm:col-span-2">
            <Field
              id="biz-udyam"
              label="Udyam registration number"
              hint="Optional (format: UDYAM-XX-00-0000000)."
              error={fieldErrors.udyam_number}
            >
              <TextInput
                id="biz-udyam"
                type="text"
                value={udyamNumber}
                onChange={(e) => {
                  setUdyamNumber(e.target.value.toUpperCase());
                  setSavedNotice(false);
                }}
                hasError={Boolean(fieldErrors.udyam_number)}
                placeholder="UDYAM-MH-01-0000123"
                maxLength={19}
              />
            </Field>
          </div>

          <div className="sm:col-span-2 flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setName(biz.name);
                setEnterpriseType(biz.enterprise_type === "small" ? "small" : "micro");
                setGstin(biz.gstin);
                setUdyamNumber(biz.udyam_number);
                setSavedNotice(false);
                update.reset();
              }}
              disabled={update.isPending}
            >
              Reset
            </Button>
            <Button type="submit" disabled={update.isPending}>
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </section>

      <section
        id="action-diary"
        aria-labelledby="action-diary-heading"
        className="rounded-lg border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 id="action-diary-heading" className="text-lg font-semibold text-ink">
              Action Diary
            </h3>
            <p className="text-xs text-muted">
              Immutable append-only record of every account and business change. Entries cannot be
              edited or deleted.
            </p>
          </div>
          {auditQuery.data && (
            <span className="text-xs font-medium text-muted">
              {auditQuery.data.total} {auditQuery.data.total === 1 ? "entry" : "entries"}
            </span>
          )}
        </div>

        {auditQuery.isPending && <p className="text-sm text-muted">Loading action diary…</p>}
        {auditQuery.isError && (
          <Alert variant="error">Could not load action diary entries.</Alert>
        )}
        {auditQuery.data && auditQuery.data.items.length === 0 && (
          <p className="text-sm text-muted">No recorded actions yet.</p>
        )}
        {auditQuery.data && auditQuery.data.items.length > 0 && (
          <ul>
            {auditQuery.data.items.map((item) => (
              <DiaryEntryRow key={item.id} event={item} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
