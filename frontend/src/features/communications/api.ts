import { api } from "@/api/client";
import type { components } from "@/api/schema";

export type CommunicationEntry = components["schemas"]["CommunicationEntryOut"];
export type CommunicationListResponse = components["schemas"]["CommunicationListOut"];
export type CommunicationCreatePayload = components["schemas"]["CommunicationCreateIn"];
export type CommunicationAmendPayload = components["schemas"]["CommunicationAmendIn"];
export type FollowUpReminder = components["schemas"]["ReminderOut"];
export type ReminderListResponse = components["schemas"]["ReminderListOut"];
export type ReminderCreatePayload = components["schemas"]["ReminderCreateIn"];
export type MessageDraft = components["schemas"]["MessageDraftOut"];
export type MessageTemplatesResponse = components["schemas"]["MessageTemplatesOut"];

export type ChannelSlug =
  | "phone_call"
  | "whatsapp"
  | "sms"
  | "email"
  | "in_person"
  | "letter"
  | "other";

export type DirectionSlug = "outbound" | "inbound";

export type OutcomeSlug =
  | "no_answer"
  | "promised_to_pay"
  | "disputed"
  | "asked_for_documents"
  | "refused"
  | "paid";

export const CHANNEL_OPTIONS: readonly { value: ChannelSlug; label: string }[] = [
  { value: "phone_call", label: "Phone call" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "sms", label: "SMS" },
  { value: "email", label: "Email" },
  { value: "in_person", label: "In-person visit" },
  { value: "letter", label: "Letter" },
  { value: "other", label: "Other" },
];

export const DIRECTION_OPTIONS: readonly { value: DirectionSlug; label: string }[] = [
  { value: "outbound", label: "We contacted them" },
  { value: "inbound", label: "They contacted us" },
];

export const OUTCOME_OPTIONS: readonly { value: OutcomeSlug; label: string }[] = [
  { value: "no_answer", label: "No answer" },
  { value: "promised_to_pay", label: "Promised to pay" },
  { value: "disputed", label: "Disputed" },
  { value: "asked_for_documents", label: "Asked for documents" },
  { value: "refused", label: "Refused" },
  { value: "paid", label: "Paid" },
];

export const RECORDING_CONSENT_NOTICE =
  "DueDossier does not record calls. Call recordings may require the other party's consent under applicable law — have this wording and admissibility reviewed by a lawyer.";

export function channelLabel(value: string): string {
  return CHANNEL_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

export function directionLabel(value: string): string {
  return DIRECTION_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

export function outcomeLabel(value: string): string {
  return OUTCOME_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

export interface CommunicationFilters {
  customerId?: string;
  invoiceId?: string;
  channel?: string;
  outcome?: string;
  query?: string;
  recordView?: boolean;
}

export function fetchCommunications(filters: CommunicationFilters = {}): Promise<CommunicationListResponse> {
  const params = new URLSearchParams();
  if (filters.customerId) params.set("customer_id", filters.customerId);
  if (filters.invoiceId) params.set("invoice_id", filters.invoiceId);
  if (filters.channel) params.set("channel", filters.channel);
  if (filters.outcome) params.set("outcome", filters.outcome);
  if (filters.query?.trim()) params.set("q", filters.query.trim());
  if (filters.recordView) params.set("record_view", "true");
  const qs = params.toString();
  return api<CommunicationListResponse>(`/communications${qs ? `?${qs}` : ""}`);
}

export function fetchCommunicationDetail(entryId: string): Promise<CommunicationEntry> {
  return api<CommunicationEntry>(`/communications/${entryId}`);
}

export function logCommunication(payload: CommunicationCreatePayload): Promise<CommunicationEntry> {
  return api<CommunicationEntry>("/communications", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function amendCommunication(
  entryId: string,
  payload: CommunicationAmendPayload,
): Promise<CommunicationEntry> {
  return api<CommunicationEntry>(`/communications/${entryId}/amend`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface ReminderFilters {
  status?: "open" | "done" | "cancelled" | "all";
  bucket?: "overdue" | "due_today" | "due_tomorrow" | "upcoming" | "";
  customerId?: string;
  invoiceId?: string;
}

export function fetchReminders(filters: ReminderFilters = {}): Promise<ReminderListResponse> {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.bucket) params.set("bucket", filters.bucket);
  if (filters.customerId) params.set("customer_id", filters.customerId);
  if (filters.invoiceId) params.set("invoice_id", filters.invoiceId);
  const qs = params.toString();
  return api<ReminderListResponse>(`/communications/reminders${qs ? `?${qs}` : ""}`);
}

export function createReminder(payload: ReminderCreatePayload): Promise<FollowUpReminder> {
  return api<FollowUpReminder>("/communications/reminders", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function completeReminder(
  reminderId: string,
  completionEntryId?: string,
): Promise<FollowUpReminder> {
  return api<FollowUpReminder>(`/communications/reminders/${reminderId}/complete`, {
    method: "POST",
    body: JSON.stringify({ completion_entry_id: completionEntryId ?? null }),
  });
}

export function cancelReminder(reminderId: string): Promise<FollowUpReminder> {
  return api<FollowUpReminder>(`/communications/reminders/${reminderId}/cancel`, {
    method: "POST",
  });
}

export function fetchMessageTemplates(invoiceId: string): Promise<MessageTemplatesResponse> {
  return api<MessageTemplatesResponse>(
    `/communications/message-templates?invoice_id=${encodeURIComponent(invoiceId)}`,
  );
}
