import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SelectInput, TextInput } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import {
  EVIDENCE_INTEGRITY_NOTICE,
  EVIDENCE_TYPE_OPTIONS,
  type EvidenceItem,
} from "./api";
import { EvidenceLinksModal } from "./EvidenceLinksModal";
import { EvidenceList } from "./EvidenceListCard";
import { EvidencePreviewModal } from "./EvidencePreviewModal";
import { EvidenceRemoveModal } from "./EvidenceRemoveModal";
import { EvidenceUploadPanel } from "./EvidenceUploadPanel";
import { useEvidenceList } from "./useEvidence";

export function EvidencePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [evidenceType, setEvidenceType] = useState("");
  const [includeRemoved, setIncludeRemoved] = useState(false);
  const [showUpload, setShowUpload] = useState(() => searchParams.get("new") === "1");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [linksId, setLinksId] = useState<string | null>(null);
  const [removeItem, setRemoveItem] = useState<EvidenceItem | null>(null);
  const [deriveFrom, setDeriveFrom] = useState<EvidenceItem | null>(null);

  const highlightId = searchParams.get("highlight") ?? undefined;

  const listQuery = useEvidenceList({
    query,
    evidenceType,
    includeRemoved,
  });

  const items = listQuery.data?.items ?? [];
  const previewItem = previewId ? (items.find((i) => i.id === previewId) ?? null) : null;
  const linksItem = linksId ? (items.find((i) => i.id === linksId) ?? null) : null;

  function closeUpload() {
    setShowUpload(false);
    if (searchParams.get("new") === "1") {
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      setSearchParams(next, { replace: true });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Evidence vault"
        description="Private, fingerprinted proof behind dues claims. Origin authenticity is never automatically assumed."
        primaryAction={
          <Button type="button" onClick={() => setShowUpload((prev) => !prev)}>
            {showUpload ? "Hide upload panel" : "Upload evidence"}
          </Button>
        }
      />

      <Alert variant="info">{EVIDENCE_INTEGRITY_NOTICE}</Alert>

      {showUpload && (
        <Card>
          <CardHeader
            title="Upload new evidence"
            subtitle="Files are inspected on arrival, fingerprinted with SHA-256, and kept off public URLs."
          />
          <CardBody>
            <EvidenceUploadPanel
              onUploaded={() => closeUpload()}
              onCancel={closeUpload}
            />
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Stored evidence"
          subtitle="Click any file to inspect its SHA-256 fingerprint, linked records, and custody log."
          meta={
            listQuery.data
              ? `${listQuery.data.total} ${listQuery.data.total === 1 ? "file" : "files"}`
              : undefined
          }
        />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-[200px] flex-1">
              <label htmlFor="ev-filter-q" className="sr-only">
                Search evidence
              </label>
              <TextInput
                id="ev-filter-q"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, filename, notes, or SHA-256…"
              />
            </div>
            <div className="w-full sm:w-48">
              <label htmlFor="ev-filter-type" className="sr-only">
                Filter by evidence type
              </label>
              <SelectInput
                id="ev-filter-type"
                value={evidenceType}
                onChange={(e) => setEvidenceType(e.target.value)}
              >
                <option value="">All types</option>
                {EVIDENCE_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </SelectInput>
            </div>
            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={includeRemoved}
                onChange={(e) => setIncludeRemoved(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-brand"
              />
              <span>Show removed</span>
            </label>
          </div>

          {listQuery.isPending && <p className="text-sm text-muted">Loading evidence…</p>}
          {listQuery.isError && (
            <Alert variant="error">Could not load evidence items. Try refreshing.</Alert>
          )}
          {listQuery.data && items.length === 0 && (
            <div className="rounded-md border border-dashed border-slate-200 bg-surface px-4 py-8 text-center">
              <p className="text-base font-medium text-ink">No matching evidence files yet.</p>
              <p className="mt-1 text-sm text-muted">
                Upload purchase orders, delivery proofs, screenshots, or bank statements from here or
                directly from any invoice, payment, or customer page.
              </p>
              {!showUpload && (
                <Button
                  type="button"
                  variant="secondary"
                  className="mt-4"
                  onClick={() => setShowUpload(true)}
                >
                  Upload first file
                </Button>
              )}
            </div>
          )}

          {listQuery.data && items.length > 0 && (
            <EvidenceList
              items={items}
              highlightId={highlightId}
              onPreview={(item) => setPreviewId(item.id)}
              onManageLinks={(item) => setLinksId(item.id)}
              onRemove={(item) => setRemoveItem(item)}
            />
          )}
        </CardBody>
      </Card>

      {previewItem && (
        <EvidencePreviewModal
          item={previewItem}
          onClose={() => setPreviewId(null)}
          onUploadDerived={(orig) => setDeriveFrom(orig)}
        />
      )}
      {linksItem && <EvidenceLinksModal item={linksItem} onClose={() => setLinksId(null)} />}
      {removeItem && <EvidenceRemoveModal item={removeItem} onClose={() => setRemoveItem(null)} />}
      {deriveFrom && (
        <Modal
          open
          onClose={() => setDeriveFrom(null)}
          wide
          title="Upload cropped or rotated copy"
          subtitle={`Linked back to original "${deriveFrom.title}"`}
        >
          <EvidenceUploadPanel
            derivedFrom={deriveFrom}
            onUploaded={() => setDeriveFrom(null)}
            onCancel={() => setDeriveFrom(null)}
          />
        </Modal>
      )}
    </div>
  );
}
