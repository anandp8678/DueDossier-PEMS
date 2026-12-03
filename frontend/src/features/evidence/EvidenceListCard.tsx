import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { formatDateIn, formatDateTimeIn } from "@/lib/dates";
import {
  type EvidenceItem,
  evidenceContentUrl,
  evidenceTypeLabel,
  formatByteSize,
  targetTypeLabel,
} from "./api";
import { useRestoreEvidence, useVerifyEvidence } from "./useEvidence";

function VerificationPill({ item }: { item: EvidenceItem }) {
  if (item.last_verified_ok === true) {
    return (
      <span
        title={`Verified ${item.last_verified_at ? formatDateTimeIn(item.last_verified_at) : ""}`}
        className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800"
      >
        <span aria-hidden="true">✓</span> Verified
      </span>
    );
  }
  if (item.last_verified_ok === false) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800">
        ! Integrity mismatch
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-muted">
      Unverified
    </span>
  );
}

function RestoreActionButton({ item }: { item: EvidenceItem }) {
  const restore = useRestoreEvidence(item.id);
  return (
    <Button
      type="button"
      variant="secondary"
      disabled={restore.isPending}
      onClick={() => restore.mutate()}
    >
      {restore.isPending ? "Restoring…" : "Restore"}
    </Button>
  );
}

export function EvidenceList({
  items,
  highlightId,
  unlinkContext,
  onUnlinkLinkId,
  onPreview,
  onManageLinks,
  onRemove,
}: {
  items: EvidenceItem[];
  highlightId?: string;
  unlinkContext?: { targetType: string; targetId: string };
  onUnlinkLinkId?: (evidenceId: string, linkId: string) => void;
  onPreview: (item: EvidenceItem) => void;
  onManageLinks?: (item: EvidenceItem) => void;
  onRemove: (item: EvidenceItem) => void;
}) {
  const verify = useVerifyEvidence();
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  async function handleVerify(id: string) {
    setVerifyingId(id);
    try {
      await verify.mutateAsync(id);
    } finally {
      setVerifyingId(null);
    }
  }

  return (
    <ul className="divide-y divide-slate-100">
      {items.map((item) => {
        const contextLink = unlinkContext
          ? item.links.find(
              (l) =>
                l.target_type === unlinkContext.targetType && l.target_id === unlinkContext.targetId,
            )
          : undefined;
        const isHighlighted = highlightId === item.id;

        return (
          <li
            key={item.id}
            className={`space-y-2 py-3.5 first:pt-0 last:pb-0 ${
              isHighlighted ? "rounded bg-brand/5 px-2" : ""
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onPreview(item)}
                    className="text-left text-base font-semibold text-ink hover:text-brand hover:underline"
                  >
                    {item.title}
                  </button>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-ink">
                    {evidenceTypeLabel(item.evidence_type)}
                  </span>
                  <VerificationPill item={item} />
                  {item.removed_at && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                      Marked removed
                    </span>
                  )}
                </div>

                <p className="text-xs text-muted">
                  {item.original_filename} · {formatByteSize(item.byte_size)} · Document{" "}
                  {formatDateIn(item.document_date)} · Uploaded {formatDateTimeIn(item.recorded_at)}
                </p>

                <p className="text-xs text-muted">
                  SHA-256:{" "}
                  <code title={item.sha256} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-ink">
                    {item.short_sha256}
                  </code>
                  {item.derived_from_id && (
                    <span className="ml-2">
                      · Derived from <span className="text-ink">{item.derived_from_title}</span>
                    </span>
                  )}
                  {item.derived_versions.length > 0 && (
                    <span className="ml-2">
                      · {item.derived_versions.length} derived{" "}
                      {item.derived_versions.length === 1 ? "copy" : "copies"}
                    </span>
                  )}
                </p>

                {item.links.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {item.links.map((link) => (
                      <Link
                        key={link.id}
                        to={link.target_path}
                        className="rounded border border-slate-200 bg-surface px-2 py-0.5 text-xs text-brand hover:underline"
                      >
                        {targetTypeLabel(link.target_type)}: {link.target_label || link.target_id}
                      </Link>
                    ))}
                  </div>
                )}

                {item.removal_reason && (
                  <p className="text-xs text-amber-900">Removal reason: {item.removal_reason}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Button type="button" variant="secondary" onClick={() => onPreview(item)}>
                  {item.can_preview_inline ? "Preview" : "Inspect"}
                </Button>
                <a
                  href={evidenceContentUrl(item.id, "attachment")}
                  download={item.original_filename}
                  className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-ink hover:bg-slate-50"
                >
                  Download
                </a>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={verify.isPending && verifyingId === item.id}
                  onClick={() => handleVerify(item.id)}
                >
                  {verify.isPending && verifyingId === item.id ? "Checking…" : "Verify"}
                </Button>
                {onManageLinks && !item.removed_at && (
                  <Button type="button" variant="secondary" onClick={() => onManageLinks(item)}>
                    Links ({item.links.length})
                  </Button>
                )}
                {contextLink && onUnlinkLinkId && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => onUnlinkLinkId(item.id, contextLink.id)}
                  >
                    Unlink
                  </Button>
                )}
                {item.removed_at ? (
                  <RestoreActionButton item={item} />
                ) : (
                  <button
                    type="button"
                    onClick={() => onRemove(item)}
                    className="px-2 py-1 text-sm font-medium text-red-700 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
