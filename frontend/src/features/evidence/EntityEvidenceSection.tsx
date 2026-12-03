import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { formatDateIn } from "@/lib/dates";
import {
  type EvidenceItem,
  type EvidenceTargetTypeSlug,
  evidenceTypeLabel,
} from "./api";
import { EvidenceList } from "./EvidenceListCard";
import { EvidencePreviewModal } from "./EvidencePreviewModal";
import { EvidenceRemoveModal } from "./EvidenceRemoveModal";
import { EvidenceUploadPanel } from "./EvidenceUploadPanel";
import {
  useEvidenceList,
  useLinkAnyEvidence,
  useUnlinkAnyEvidence,
} from "./useEvidence";

function AttachExistingEvidenceModal({
  targetType,
  targetId,
  targetLabel,
  onClose,
}: {
  targetType: EvidenceTargetTypeSlug;
  targetId: string;
  targetLabel: string;
  onClose: () => void;
}) {
  const allEvidence = useEvidenceList({});
  const attach = useLinkAnyEvidence();

  const candidates = (allEvidence.data?.items ?? []).filter(
    (item) =>
      !item.removed_at &&
      !item.links.some((l) => l.target_type === targetType && l.target_id === targetId),
  );

  return (
    <Modal
      open
      onClose={onClose}
      title="Attach existing evidence"
      subtitle={`Link a previously uploaded file to ${targetLabel}`}
    >
      <div className="space-y-3">
        {attach.isError && <Alert variant="error">Could not link that file right now.</Alert>}
        {allEvidence.isPending && <p className="text-sm text-muted">Loading stored evidence…</p>}
        {allEvidence.data && candidates.length === 0 && (
          <p className="text-sm text-muted">
            Every active evidence file is already linked here, or none have been uploaded yet.
          </p>
        )}
        {candidates.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-surface">
            {candidates.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{item.title}</p>
                  <p className="text-xs text-muted">
                    {evidenceTypeLabel(item.evidence_type)} · {formatDateIn(item.document_date)} ·{" "}
                    <code className="font-mono">{item.short_sha256}</code>
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={attach.isPending}
                  onClick={async () => {
                    await attach.mutateAsync({ evidenceId: item.id, targetType, targetId });
                    onClose();
                  }}
                >
                  Attach
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

function EvidenceSectionInner({
  targetType,
  targetId,
  targetLabel,
  showUploadByDefault,
}: {
  targetType: EvidenceTargetTypeSlug;
  targetId: string;
  targetLabel: string;
  showUploadByDefault: boolean;
}) {
  const listQuery = useEvidenceList({ targetType, targetId });
  const unlink = useUnlinkAnyEvidence();
  const [uploadOpen, setUploadOpen] = useState(showUploadByDefault);
  const [attachOpen, setAttachOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [removeItem, setRemoveItem] = useState<EvidenceItem | null>(null);
  const [deriveFrom, setDeriveFrom] = useState<EvidenceItem | null>(null);

  const items = listQuery.data?.items ?? [];
  const previewItem = previewId ? (items.find((i) => i.id === previewId) ?? null) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          Attached files show their shortened SHA-256 fingerprint and verification status.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => setAttachOpen(true)}>
            Attach existing
          </Button>
          {!showUploadByDefault && (
            <Button type="button" onClick={() => setUploadOpen((v) => !v)}>
              {uploadOpen ? "Hide upload" : "Upload evidence"}
            </Button>
          )}
        </div>
      </div>

      {(uploadOpen || showUploadByDefault) && (
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <EvidenceUploadPanel
            targetType={targetType}
            targetId={targetId}
            targetLabel={targetLabel}
            onUploaded={() => {
              if (!showUploadByDefault) setUploadOpen(false);
            }}
          />
        </div>
      )}

      {listQuery.isPending && <p className="text-sm text-muted">Loading attached evidence…</p>}
      {listQuery.isError && <Alert variant="error">Could not load attached evidence.</Alert>}
      {unlink.isError && <Alert variant="error">Could not remove link. Try again.</Alert>}

      {listQuery.data && items.length === 0 && (
        <p className="rounded-md border border-dashed border-slate-200 bg-surface px-4 py-6 text-center text-sm text-muted">
          No evidence attached to {targetLabel} yet.
        </p>
      )}

      {listQuery.data && items.length > 0 && (
        <EvidenceList
          items={items}
          unlinkContext={{ targetType, targetId }}
          onUnlinkLinkId={(evidenceId, linkId) => unlink.mutate({ evidenceId, linkId })}
          onPreview={(item) => setPreviewId(item.id)}
          onRemove={(item) => setRemoveItem(item)}
        />
      )}

      {attachOpen && (
        <AttachExistingEvidenceModal
          targetType={targetType}
          targetId={targetId}
          targetLabel={targetLabel}
          onClose={() => setAttachOpen(false)}
        />
      )}
      {previewItem && (
        <EvidencePreviewModal
          item={previewItem}
          onClose={() => setPreviewId(null)}
          onUploadDerived={(orig) => setDeriveFrom(orig)}
        />
      )}
      {removeItem && <EvidenceRemoveModal item={removeItem} onClose={() => setRemoveItem(null)} />}
      {deriveFrom && (
        <Modal
          open
          onClose={() => setDeriveFrom(null)}
          wide
          title="Upload cropped or rotated copy"
          subtitle={`Linked back to "${deriveFrom.title}"`}
        >
          <EvidenceUploadPanel
            targetType={targetType}
            targetId={targetId}
            targetLabel={targetLabel}
            derivedFrom={deriveFrom}
            onUploaded={() => setDeriveFrom(null)}
            onCancel={() => setDeriveFrom(null)}
          />
        </Modal>
      )}
    </div>
  );
}

export function EntityEvidenceSection({
  targetType,
  targetId,
  targetLabel,
  showUploadByDefault = false,
}: {
  targetType: EvidenceTargetTypeSlug;
  targetId: string;
  targetLabel: string;
  showUploadByDefault?: boolean;
}) {
  return (
    <Card>
      <CardHeader
        title="Evidence"
        subtitle="Supporting proof with private SHA-256 verification and custody logging."
      />
      <CardBody>
        <EvidenceSectionInner
          targetType={targetType}
          targetId={targetId}
          targetLabel={targetLabel}
          showUploadByDefault={showUploadByDefault}
        />
      </CardBody>
    </Card>
  );
}

export function EntityEvidenceModal({
  open,
  onClose,
  targetType,
  targetId,
  targetLabel,
}: {
  open: boolean;
  onClose: () => void;
  targetType: EvidenceTargetTypeSlug;
  targetId: string;
  targetLabel: string;
}) {
  return (
    <Modal open={open} onClose={onClose} wide title="Evidence" subtitle={targetLabel}>
      <EvidenceSectionInner
        targetType={targetType}
        targetId={targetId}
        targetLabel={targetLabel}
        showUploadByDefault
      />
    </Modal>
  );
}
