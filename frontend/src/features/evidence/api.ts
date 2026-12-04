import { api } from "@/api/client";
import type { components } from "@/api/schema";

export type EvidenceItem = components["schemas"]["EvidenceItemOut"];
export type EvidenceListResponse = components["schemas"]["EvidenceListOut"];
export type EvidenceLinkItem = components["schemas"]["EvidenceLinkOut"];
export type EvidenceHistoryItem = components["schemas"]["EvidenceHistoryItemOut"];
export type EvidenceHistoryResponse = components["schemas"]["EvidenceHistoryOut"];
export type EvidenceVerifyResponse = components["schemas"]["EvidenceVerifyOut"];
export type EvidenceDerivedSummary = components["schemas"]["EvidenceDerivedSummaryOut"];

export type EvidenceTypeSlug =
  | "purchase_order"
  | "delivery_proof"
  | "chat_screenshot"
  | "email"
  | "bank_statement"
  | "other";

export type EvidenceTargetTypeSlug = "customer" | "transaction" | "invoice" | "payment";

export const EVIDENCE_MAX_BYTES = 25 * 1024 * 1024; // 25 MiB

export const EVIDENCE_FILE_ACCEPT =
  ".pdf,image/*,audio/*,.mp3,.m4a,.wav,.ogg,.amr,.docx,.xlsx,.pptx,.odt,.ods,.doc,.xls,.ppt,.eml,.csv,.tsv,.txt,.msg";

export const EVIDENCE_TYPE_OPTIONS: readonly { value: EvidenceTypeSlug; label: string }[] = [
  { value: "purchase_order", label: "Purchase order" },
  { value: "delivery_proof", label: "Delivery proof" },
  { value: "chat_screenshot", label: "Chat screenshot" },
  { value: "email", label: "Email" },
  { value: "bank_statement", label: "Bank statement" },
  { value: "other", label: "Other" },
];

export const EVIDENCE_INTEGRITY_NOTICE =
  "A SHA-256 fingerprint proves the file has not changed since upload. It does not prove the document was genuine when created or sent.";

export function evidenceTypeLabel(value: string): string {
  return EVIDENCE_TYPE_OPTIONS.find((opt) => opt.value === value)?.label ?? value;
}

export function targetTypeLabel(value: string): string {
  switch (value) {
    case "invoice":
      return "Invoice";
    case "payment":
      return "Payment";
    case "transaction":
      return "Sale";
    case "customer":
      return "Customer";
    default:
      return value;
  }
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function evidenceContentUrl(
  evidenceId: string,
  disposition: "inline" | "attachment" = "attachment",
): string {
  return `/api/evidence/${evidenceId}/content?disposition=${disposition}`;
}

export interface EvidenceListFilters {
  query?: string;
  evidenceType?: string;
  targetType?: EvidenceTargetTypeSlug;
  targetId?: string;
  includeRemoved?: boolean;
}

export function fetchEvidenceList(filters: EvidenceListFilters = {}): Promise<EvidenceListResponse> {
  const params = new URLSearchParams();
  if (filters.query?.trim()) params.set("q", filters.query.trim());
  if (filters.evidenceType?.trim()) params.set("evidence_type", filters.evidenceType.trim());
  if (filters.targetType && filters.targetId) {
    params.set("target_type", filters.targetType);
    params.set("target_id", filters.targetId);
  }
  if (filters.includeRemoved) params.set("include_removed", "true");
  const qs = params.toString();
  return api<EvidenceListResponse>(`/evidence${qs ? `?${qs}` : ""}`);
}

export function fetchEvidenceDetail(evidenceId: string): Promise<EvidenceItem> {
  return api<EvidenceItem>(`/evidence/${evidenceId}`);
}

export function fetchEvidenceHistory(evidenceId: string): Promise<EvidenceHistoryResponse> {
  return api<EvidenceHistoryResponse>(`/evidence/${evidenceId}/history`);
}

export interface UploadEvidenceInput {
  file: File;
  title?: string;
  evidenceType: EvidenceTypeSlug;
  documentDate?: string;
  notes?: string;
  targetType?: EvidenceTargetTypeSlug;
  targetId?: string;
  derivedFromId?: string;
  derivationNote?: string;
}

export function uploadEvidence(input: UploadEvidenceInput): Promise<EvidenceItem> {
  const form = new FormData();
  form.append("file", input.file);
  if (input.title?.trim()) form.append("title", input.title.trim());
  form.append("evidence_type", input.evidenceType);
  if (input.documentDate) form.append("document_date", input.documentDate);
  if (input.notes?.trim()) form.append("notes", input.notes.trim());
  if (input.targetType && input.targetId) {
    form.append("target_type", input.targetType);
    form.append("target_id", input.targetId);
  }
  if (input.derivedFromId) {
    form.append("derived_from_id", input.derivedFromId);
    if (input.derivationNote?.trim()) form.append("derivation_note", input.derivationNote.trim());
  }
  return api<EvidenceItem>("/evidence", { method: "POST", body: form });
}

export function verifyEvidence(evidenceId: string): Promise<EvidenceVerifyResponse> {
  return api<EvidenceVerifyResponse>(`/evidence/${evidenceId}/verify`, { method: "POST" });
}

export function linkEvidence(
  evidenceId: string,
  targetType: EvidenceTargetTypeSlug,
  targetId: string,
): Promise<EvidenceItem> {
  return api<EvidenceItem>(`/evidence/${evidenceId}/links`, {
    method: "POST",
    body: JSON.stringify({ target_type: targetType, target_id: targetId }),
  });
}

export function unlinkEvidence(evidenceId: string, linkId: string): Promise<EvidenceItem> {
  return api<EvidenceItem>(`/evidence/${evidenceId}/links/${linkId}`, { method: "DELETE" });
}

export function removeEvidence(
  evidenceId: string,
  reason: string,
  confirmRemoved: boolean,
): Promise<EvidenceItem> {
  return api<EvidenceItem>(`/evidence/${evidenceId}/remove`, {
    method: "POST",
    body: JSON.stringify({ reason, confirm_removed: confirmRemoved }),
  });
}

export function restoreEvidence(evidenceId: string): Promise<EvidenceItem> {
  return api<EvidenceItem>(`/evidence/${evidenceId}/restore`, { method: "POST" });
}
