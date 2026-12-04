import { type DragEvent, type FormEvent, useId, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextInput } from "@/components/ui/input";
import { RECORDING_CONSENT_NOTICE } from "@/features/communications/api";
import { mutationErrors } from "@/features/receivables/shared";
import { todayIstIsoDate } from "@/lib/dates";
import {
  EVIDENCE_FILE_ACCEPT,
  EVIDENCE_MAX_BYTES,
  EVIDENCE_TYPE_OPTIONS,
  type EvidenceItem,
  type EvidenceTargetTypeSlug,
  type EvidenceTypeSlug,
  formatByteSize,
} from "./api";
import { useUploadEvidence } from "./useEvidence";

export interface EvidenceUploadPanelProps {
  targetType?: EvidenceTargetTypeSlug;
  targetId?: string;
  targetLabel?: string;
  derivedFrom?: Pick<EvidenceItem, "id" | "title" | "evidence_type" | "document_date"> | null;
  onUploaded?: (item: EvidenceItem) => void;
  onCancel?: () => void;
}

export function EvidenceUploadPanel({
  targetType,
  targetId,
  targetLabel,
  derivedFrom = null,
  onUploaded,
  onCancel,
}: EvidenceUploadPanelProps) {
  const upload = useUploadEvidence();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const headingId = useId();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState(() => (derivedFrom ? `${derivedFrom.title} (edited copy)` : ""));
  const [evidenceType, setEvidenceType] = useState<EvidenceTypeSlug>(
    () => (derivedFrom?.evidence_type as EvidenceTypeSlug | undefined) ?? "purchase_order",
  );
  const [documentDate, setDocumentDate] = useState(
    () => derivedFrom?.document_date ?? todayIstIsoDate(),
  );
  const [notes, setNotes] = useState("");
  const [derivationNote, setDerivationNote] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<string | null>(null);
  const [uploadedAudio, setUploadedAudio] = useState(false);

  const selectedIsAudio =
    selectedFile !== null &&
    (selectedFile.type.startsWith("audio/") ||
      /\.(mp3|m4a|wav|ogg|amr)$/i.test(selectedFile.name));

  const errors = mutationErrors(upload.error, localError, "Could not upload evidence file.");

  function pickFile(file: File | null) {
    setLocalError(null);
    setSuccessInfo(null);
    setUploadedAudio(false);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size === 0) {
      setSelectedFile(null);
      setLocalError("The selected file is empty.");
      return;
    }
    if (file.size > EVIDENCE_MAX_BYTES) {
      setSelectedFile(null);
      setLocalError("File is too large. Maximum allowed size is 25 MB.");
      return;
    }
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, ""));
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    pickFile(dropped);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    setSuccessInfo(null);
    if (!selectedFile) {
      setLocalError("Choose a file or take a photo first.");
      return;
    }
    try {
      const created = await upload.mutateAsync({
        file: selectedFile,
        title: title.trim() || selectedFile.name,
        evidenceType,
        documentDate,
        notes: notes.trim(),
        targetType,
        targetId,
        derivedFromId: derivedFrom?.id,
        derivationNote: derivationNote.trim(),
      });
      setSelectedFile(null);
      setNotes("");
      setDerivationNote("");
      if (!derivedFrom) setTitle("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
      setUploadedAudio(Boolean(created.is_audio));
      setSuccessInfo(
        created.reused_blob
          ? `Saved "${created.title}" (${created.short_sha256}). Identical bytes already existed in private storage and were reused.`
          : `Saved "${created.title}" with SHA-256 ${created.short_sha256}.`,
      );
      onUploaded?.(created);
    } catch {
      // Rendered through upload.error / errors.
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" aria-labelledby={headingId} noValidate>
      {derivedFrom && (
        <Alert variant="info">
          Uploading a cropped or rotated copy of <strong>{derivedFrom.title}</strong>. The original
          file and its SHA-256 fingerprint stay unchanged.
        </Alert>
      )}
      {targetType && targetId && targetLabel && !derivedFrom && (
        <p className="text-xs text-muted">
          Attached to: <span className="font-medium text-ink">{targetLabel}</span>
        </p>
      )}
      {errors.general && <Alert variant="error">{errors.general}</Alert>}
      {successInfo && <Alert variant="success">{successInfo}</Alert>}
      {(selectedIsAudio || uploadedAudio) && (
        <Alert variant="warning">{RECORDING_CONSENT_NOTICE}</Alert>
      )}

      <div
        onDragEnter={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`rounded-md border-2 border-dashed px-4 py-5 text-center transition-colors ${
          dragging ? "border-brand bg-brand/5" : "border-slate-300 bg-surface"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={EVIDENCE_FILE_ACCEPT}
          onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          className="sr-only"
          aria-label="Choose evidence file"
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          className="sr-only"
          aria-label="Take photo with camera"
        />
        <p id={headingId} className="text-sm font-medium text-ink">
          Drag and drop a file here, or choose an option below
        </p>
        <p className="mt-1 text-xs text-muted">
          PDF, photos/screenshots (PNG, JPG, WEBP), audio recordings (MP3, M4A, WAV, OGG, AMR),
          Office files (DOCX, XLSX, ODT), EML, or CSV. Max 25 MB.
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            Choose file
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => cameraInputRef.current?.click()}
          >
            Take photo
          </Button>
        </div>
        {selectedFile && (
          <p className="mt-3 text-xs font-medium text-ink">
            Ready to upload: {selectedFile.name} ({formatByteSize(selectedFile.size)})
          </p>
        )}
        {errors.fields.file && <p className="mt-2 text-xs text-red-700">{errors.fields.file}</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="ev-title" label="Document title" error={errors.fields.title}>
          <TextInput
            id="ev-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder="Signed PO #104 or WhatsApp chat"
          />
        </Field>
        <Field id="ev-type" label="Evidence type" error={errors.fields.evidence_type} required>
          <SelectInput
            id="ev-type"
            value={evidenceType}
            onChange={(e) => setEvidenceType(e.target.value as EvidenceTypeSlug)}
          >
            {EVIDENCE_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </SelectInput>
        </Field>
        <Field
          id="ev-doc-date"
          label="Document date"
          hint="Date on the document (upload timestamp is kept separately)"
          error={errors.fields.document_date}
          required
        >
          <TextInput
            id="ev-doc-date"
            type="date"
            value={documentDate}
            onChange={(e) => setDocumentDate(e.target.value)}
          />
        </Field>
      </div>

      {derivedFrom && (
        <Field id="ev-deriv-note" label="Change note" hint="Optional (e.g., cropped or rotated 90 deg)">
          <TextInput
            id="ev-deriv-note"
            value={derivationNote}
            onChange={(e) => setDerivationNote(e.target.value)}
            maxLength={200}
            placeholder="Rotated upright and cropped margins"
          />
        </Field>
      )}

      <Field id="ev-notes" label="Notes" hint="Optional context">
        <TextInput
          id="ev-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={2000}
          placeholder="Sent by the buyer's accounts person on WhatsApp"
        />
      </Field>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          Stored privately by SHA-256 fingerprint — never exposed at a public URL.
        </p>
        <div className="flex gap-2">
          {onCancel && (
            <Button type="button" variant="secondary" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button type="submit" disabled={upload.isPending || !selectedFile}>
            {upload.isPending ? "Uploading & fingerprinting…" : "Upload evidence"}
          </Button>
        </div>
      </div>
    </form>
  );
}
