import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { formatDateIn } from "@/lib/dates";
import { formatInr } from "@/lib/money";
import type { MessageDraft } from "./api";
import { useMessageTemplates } from "./useCommunications";

export function MessageHelperModal({
  open,
  onClose,
  invoiceId,
  onLogSent,
}: {
  open: boolean;
  onClose: () => void;
  invoiceId: string;
  onLogSent?: (draft: MessageDraft) => void;
}) {
  const templates = useMessageTemplates(invoiceId, open);
  const [selectedKey, setSelectedKey] = useState("polite_overdue");
  const [editedBody, setEditedBody] = useState("");
  const [copied, setCopied] = useState(false);

  const drafts = templates.data?.drafts ?? [];
  const activeDraft = drafts.find((d) => d.key === selectedKey) ?? drafts[0] ?? null;

  useEffect(() => {
    if (!templates.data) return;
    const defaultKey =
      templates.data.days_late > 15
        ? "formal_notice_summary"
        : templates.data.days_late > 0
          ? "polite_overdue"
          : "friendly_before_due";
    setSelectedKey(defaultKey);
    const chosen = templates.data.drafts.find((d) => d.key === defaultKey) ?? templates.data.drafts[0];
    setEditedBody(chosen?.body ?? "");
    setCopied(false);
  }, [templates.data]);

  function selectTemplate(draft: MessageDraft) {
    setSelectedKey(draft.key);
    setEditedBody(draft.body);
    setCopied(false);
  }

  async function copyDraft() {
    setCopied(false);
    try {
      await navigator.clipboard.writeText(editedBody);
      setCopied(true);
    } catch {
      setCopied(true);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Message helper (copy & send yourself)"
      subtitle={
        templates.data
          ? `${templates.data.customer_name} · ${templates.data.invoice_number} · ${formatInr(templates.data.balance_inr)} due ${formatDateIn(templates.data.due_date)}`
          : "Courteous, factual wording ready to paste into WhatsApp, email, or a letter"
      }
    >
      <div className="space-y-4">
        <Alert variant="info">
          DueDossier never sends messages on your behalf. Copy the wording below, send it in
          WhatsApp or email, and optionally log the follow-up. Hindi and Malayalam templates are
          planned next.
        </Alert>

        {templates.isPending && <p className="text-sm text-muted">Preparing wordings…</p>}
        {templates.isError && <Alert variant="error">Could not load reminder templates.</Alert>}

        {drafts.length > 0 && (
          <>
            <div className="flex flex-wrap gap-2">
              {drafts.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => selectTemplate(d)}
                  className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
                    activeDraft?.key === d.key
                      ? "border-brand bg-brand/10 text-brand"
                      : "border-slate-300 bg-white text-ink hover:bg-slate-50"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            {activeDraft && (
              <div className="space-y-2">
                <p className="text-xs text-muted">
                  Subject (for email): <span className="font-medium text-ink">{activeDraft.subject}</span>
                </p>
                <textarea
                  aria-label="Draft message text"
                  rows={8}
                  value={editedBody}
                  onChange={(e) => {
                    setEditedBody(e.target.value);
                    setCopied(false);
                  }}
                  className="w-full rounded-md border border-slate-300 bg-surface px-3 py-2.5 text-sm text-ink focus:border-brand focus:bg-white focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <Button type="button" onClick={copyDraft}>
                  {copied ? "Copied!" : "Copy message"}
                </Button>
                {onLogSent && activeDraft && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      onClose();
                      onLogSent({ ...activeDraft, body: editedBody });
                    }}
                  >
                    I sent this — log follow-up
                  </Button>
                )}
              </div>
              <Button type="button" variant="secondary" onClick={onClose}>
                Close
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
