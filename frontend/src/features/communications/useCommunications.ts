import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type CommunicationAmendPayload,
  type CommunicationCreatePayload,
  type CommunicationEntry,
  type CommunicationFilters,
  type CommunicationListResponse,
  type MessageTemplatesResponse,
  type ReminderCreatePayload,
  type ReminderFilters,
  type ReminderListResponse,
  amendCommunication,
  cancelReminder,
  completeReminder,
  createReminder,
  fetchCommunicationDetail,
  fetchCommunications,
  fetchMessageTemplates,
  fetchReminders,
  logCommunication,
} from "./api";

export const COMMUNICATIONS_ROOT_KEY = ["communications"] as const;
export const REMINDERS_ROOT_KEY = ["reminders"] as const;

function invalidateCommunicationCaches(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: COMMUNICATIONS_ROOT_KEY });
  qc.invalidateQueries({ queryKey: REMINDERS_ROOT_KEY });
  qc.invalidateQueries({ queryKey: ["workspace"] });
  qc.invalidateQueries({ queryKey: ["business", "audit"] });
}

export function useCommunications(filters: CommunicationFilters = {}, enabled = true) {
  return useQuery<CommunicationListResponse>({
    queryKey: [
      "communications",
      "list",
      filters.customerId ?? "",
      filters.invoiceId ?? "",
      filters.channel ?? "",
      filters.outcome ?? "",
      filters.query?.trim() ?? "",
    ],
    queryFn: () => fetchCommunications(filters),
    enabled,
    retry: false,
  });
}

export function useCommunicationDetail(entryId: string, enabled = true) {
  return useQuery<CommunicationEntry>({
    queryKey: ["communications", "detail", entryId],
    queryFn: () => fetchCommunicationDetail(entryId),
    enabled: Boolean(entryId) && enabled,
    retry: false,
  });
}

export function useLogCommunication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CommunicationCreatePayload) => logCommunication(payload),
    onSuccess: () => invalidateCommunicationCaches(qc),
  });
}

export function useAmendCommunication(entryId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CommunicationAmendPayload) => amendCommunication(entryId, payload),
    onSuccess: () => invalidateCommunicationCaches(qc),
  });
}

export function useReminders(filters: ReminderFilters = {}, enabled = true) {
  return useQuery<ReminderListResponse>({
    queryKey: [
      "reminders",
      "list",
      filters.status ?? "open",
      filters.bucket ?? "",
      filters.customerId ?? "",
      filters.invoiceId ?? "",
    ],
    queryFn: () => fetchReminders(filters),
    enabled,
    retry: false,
  });
}

export function useCreateReminder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ReminderCreatePayload) => createReminder(payload),
    onSuccess: () => invalidateCommunicationCaches(qc),
  });
}

export function useCompleteReminder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ reminderId, completionEntryId }: { reminderId: string; completionEntryId?: string }) =>
      completeReminder(reminderId, completionEntryId),
    onSuccess: () => invalidateCommunicationCaches(qc),
  });
}

export function useCancelReminder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reminderId: string) => cancelReminder(reminderId),
    onSuccess: () => invalidateCommunicationCaches(qc),
  });
}

export function useMessageTemplates(invoiceId: string, enabled = true) {
  return useQuery<MessageTemplatesResponse>({
    queryKey: ["communications", "message-templates", invoiceId],
    queryFn: () => fetchMessageTemplates(invoiceId),
    enabled: Boolean(invoiceId) && enabled,
    retry: false,
  });
}
