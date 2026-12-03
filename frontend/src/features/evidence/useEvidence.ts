import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type EvidenceHistoryResponse,
  type EvidenceItem,
  type EvidenceListFilters,
  type EvidenceListResponse,
  type EvidenceTargetTypeSlug,
  type UploadEvidenceInput,
  fetchEvidenceDetail,
  fetchEvidenceHistory,
  fetchEvidenceList,
  linkEvidence,
  removeEvidence,
  restoreEvidence,
  unlinkEvidence,
  uploadEvidence,
  verifyEvidence,
} from "./api";

export const EVIDENCE_ROOT_KEY = ["evidence"] as const;

export function evidenceHistoryKey(evidenceId: string) {
  return ["evidence", "history", evidenceId] as const;
}

function invalidateEvidenceCaches(qc: ReturnType<typeof useQueryClient>, evidenceId?: string) {
  qc.invalidateQueries({ queryKey: EVIDENCE_ROOT_KEY });
  if (evidenceId) {
    qc.invalidateQueries({ queryKey: evidenceHistoryKey(evidenceId) });
    qc.invalidateQueries({ queryKey: ["evidence", "detail", evidenceId] });
  }
  qc.invalidateQueries({ queryKey: ["workspace"] });
  qc.invalidateQueries({ queryKey: ["business", "audit"] });
}

export function useEvidenceList(filters: EvidenceListFilters = {}) {
  return useQuery<EvidenceListResponse>({
    queryKey: [
      "evidence",
      "list",
      filters.query?.trim() ?? "",
      filters.evidenceType ?? "",
      filters.targetType ?? "",
      filters.targetId ?? "",
      Boolean(filters.includeRemoved),
    ],
    queryFn: () => fetchEvidenceList(filters),
    retry: false,
  });
}

export function useEvidenceDetail(evidenceId: string, enabled = true) {
  return useQuery<EvidenceItem>({
    queryKey: ["evidence", "detail", evidenceId],
    queryFn: () => fetchEvidenceDetail(evidenceId),
    enabled: Boolean(evidenceId) && enabled,
    retry: false,
  });
}

export function useEvidenceHistory(evidenceId: string, enabled = true) {
  return useQuery<EvidenceHistoryResponse>({
    queryKey: evidenceHistoryKey(evidenceId),
    queryFn: () => fetchEvidenceHistory(evidenceId),
    enabled: Boolean(evidenceId) && enabled,
    retry: false,
  });
}

export function useUploadEvidence() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UploadEvidenceInput) => uploadEvidence(input),
    onSuccess: (created) => invalidateEvidenceCaches(qc, created.id),
  });
}

export function useVerifyEvidence() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (evidenceId: string) => verifyEvidence(evidenceId),
    onSuccess: (res) => invalidateEvidenceCaches(qc, res.item.id),
  });
}

export function useLinkEvidence(evidenceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      targetType,
      targetId,
    }: {
      targetType: EvidenceTargetTypeSlug;
      targetId: string;
    }) => linkEvidence(evidenceId, targetType, targetId),
    onSuccess: () => invalidateEvidenceCaches(qc, evidenceId),
  });
}

export function useUnlinkEvidence(evidenceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (linkId: string) => unlinkEvidence(evidenceId, linkId),
    onSuccess: () => invalidateEvidenceCaches(qc, evidenceId),
  });
}

export function useUnlinkAnyEvidence() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ evidenceId, linkId }: { evidenceId: string; linkId: string }) =>
      unlinkEvidence(evidenceId, linkId),
    onSuccess: (_res, vars) => invalidateEvidenceCaches(qc, vars.evidenceId),
  });
}

export function useLinkAnyEvidence() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      evidenceId,
      targetType,
      targetId,
    }: {
      evidenceId: string;
      targetType: EvidenceTargetTypeSlug;
      targetId: string;
    }) => linkEvidence(evidenceId, targetType, targetId),
    onSuccess: (_res, vars) => invalidateEvidenceCaches(qc, vars.evidenceId),
  });
}

export function useRemoveEvidence(evidenceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ reason, confirmRemoved }: { reason: string; confirmRemoved: boolean }) =>
      removeEvidence(evidenceId, reason, confirmRemoved),
    onSuccess: () => invalidateEvidenceCaches(qc, evidenceId),
  });
}

export function useRestoreEvidence(evidenceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => restoreEvidence(evidenceId),
    onSuccess: () => invalidateEvidenceCaches(qc, evidenceId),
  });
}
