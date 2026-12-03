import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { formatDateIn, formatDateTimeIn } from "@/lib/dates";
import {
  type EvidenceItem,
  evidenceContentUrl,
  evidenceTypeLabel,
  formatByteSize,
  targetTypeLabel,
} from "./api";
import { useEvidenceHistory, useUnlinkEvidence, useVerifyEvidence } from "./useEvidence";

export function EvidencePreviewModal({
  item,
  onClose,
  onUploadDerived,
}: {
  item: EvidenceItem;
  onClose: () => void;
  onUploadDerived?: (original: EvidenceItem) => void;
}) {
  const verify = useVerifyEvidence();
  const unlink = useUnlinkEvidence(item.id);
  const [showHistory, setShowHistory] = useState(false);
  const history = useEvidenceHistory(item.id, showHistory);

  const isPdf = item.detected_mime === "application/pdf";
  const isImage = item.detected_mime.startsWith("image/") && item.can_preview_inline;
  const verifyResult = verify.data && verify.data.item.id === item.id ? verify.data : null;

  return (
    <Modal open onClose={onClose} wide title={item.title} subtitle={item.original_filename}>
      <div className="space-y-4">
        {item.removed_at && (
          <Alert variant="warning">
            Marked removed on {formatDateTimeIn(item.removed_at)} by{" "}
            {item.removed_by_email || "owner"}: {item.removal_reason}
          </Alert>
        )}

        {verify.isError && (
          <Alert variant="error">Could not verify this file right now. Try again.</Alert>
        )}

        {verifyResult && (
          <Alert variant={verifyResult.verified ? "success" : "error"}>
            {verifyResult.verified ? (
              <span>
                Verified intact at {formatDateTimeIn(verifyResult.verified_at)}: stored bytes match
                SHA-256 cleanly.
              </span>
            ) : (
              <span>
                Integrity mismatch at {formatDateTimeIn(verifyResult.verified_at)}: expected{" "}
                <code className="font-mono">{verifyResult.expected_sha256}</code>, got{" "}
                <code className="font-mono">{verifyResult.computed_sha256 ?? "missing"}</code>.
              </span>
            )}
          </Alert>
        )}

        <div className="rounded-md border border-slate-200 bg-surface p-3">
          {isImage ? (
            <div className="flex max-h-[55vh] items-center justify-center overflow-auto bg-white p-2">
              <img
                src={evidenceContentUrl(item.id, "inline")}
                alt={item.title}
                className="max-h-[50vh] max-w-full rounded object-contain"
              />
            </div>
          ) : isPdf ? (
            <iframe
              title={`Preview of ${item.title}`}
              src={evidenceContentUrl(item.id, "inline")}
              className="h-[55vh] w-full rounded border border-slate-200 bg-white"
            />
          ) : (
            <div className="px-4 py-8 text-center">
              <p className="text-sm font-medium text-ink">
                In-browser preview is shown for PDFs and images ({item.detected_mime}).
              </p>
              <p className="mt-1 text-xs text-muted">
                Use Download below to inspect this file safely in its native application.
              </p>
            </div>
          )}
        </div>

        <dl className="grid gap-3 rounded-md border border-slate-200 bg-white p-3.5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted">Type & size</dt>
            <dd className="font-medium text-ink">
              {evidenceTypeLabel(item.evidence_type)} · {formatByteSize(item.byte_size)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Document date · Uploaded</dt>
            <dd className="font-medium text-ink">
              {formatDateIn(item.document_date)} · {formatDateTimeIn(item.recorded_at)}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted">SHA-256 fingerprint</dt>
            <dd className="mt-0.5 break-all font-mono text-xs text-ink">{item.sha256}</dd>
          </div>
          {item.notes && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">Notes</dt>
              <dd className="mt-0.5 whitespace-pre-wrap text-ink">{item.notes}</dd>
            </div>
          )}
          {item.derived_from_id && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">Derived from original</dt>
              <dd className="text-ink">
                {item.derived_from_title}
                {item.derivation_note ? ` — ${item.derivation_note}` : ""}
              </dd>
            </div>
          )}
        </dl>

        <Alert variant="info">{item.integrity_notice}</Alert>

        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">Linked records</p>
          {item.links.length === 0 ? (
            <p className="text-xs text-muted">Not linked to any customer, sale, invoice, or payment yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {item.links.map((link) => (
                <span
                  key={link.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-surface px-2.5 py-1 text-xs"
                >
                  <Link to={link.target_path} onClick={onClose} className="text-brand hover:underline">
                    {targetTypeLabel(link.target_type)}: {link.target_label || link.target_id}
                  </Link>
                  <button
                    type="button"
                    disabled={unlink.isPending}
                    onClick={() => unlink.mutate(link.id)}
                    aria-label={`Unlink ${link.target_label}`}
                    className="ml-1 text-muted hover:text-red-700"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={verify.isPending}
              onClick={() => verify.mutate(item.id)}
            >
              {verify.isPending ? "Verifying…" : "Verify SHA-256 now"}
            </Button>
            <a
              href={evidenceContentUrl(item.id, "attachment")}
              download={item.original_filename}
              className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-ink hover:bg-slate-50"
            >
              Download
            </a>
            {!item.removed_at && onUploadDerived && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  onClose();
                  onUploadDerived(item);
                }}
              >
                Upload cropped/rotated copy
              </Button>
            )}
          </div>
          <button
            type="button"
            className="text-sm font-medium text-brand hover:underline"
            onClick={() => setShowHistory((v) => !v)}
          >
            {showHistory ? "Hide custody log" : "Show custody log"}
          </button>
        </div>

        {showHistory && (
          <div className="rounded-md border border-slate-200 bg-surface p-3 text-sm">
            {history.isPending && <p className="text-xs text-muted">Loading custody trail…</p>}
            {history.isError && <p className="text-xs text-red-700">Could not load custody trail.</p>}
            {history.data && (
              <ul className="space-y-2">
                {history.data.items.map((ev) => (
                  <li key={ev.id} className="border-b border-slate-200/70 pb-1.5 last:border-0 last:pb-0">
                    <p className="text-ink">{ev.summary}</p>
                    <p className="text-xs text-muted">
                      {formatDateTimeIn(ev.recorded_at)} · {ev.actor_email || "system"} ·{" "}
                      <code>{ev.action}</code>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
