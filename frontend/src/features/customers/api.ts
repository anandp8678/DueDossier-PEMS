import { api } from "@/api/client";
import type { components } from "@/api/schema";

export type CustomerListItem = components["schemas"]["CustomerListItemOut"];
export type CustomerListResponse = components["schemas"]["CustomerListOut"];
export type CustomerDetail = components["schemas"]["CustomerDetailOut"];
export type CustomerCreatePayload = components["schemas"]["CustomerCreateIn"];
export type CustomerUpdatePayload = components["schemas"]["CustomerUpdateIn"];
export type ContactItem = components["schemas"]["ContactOut"];
export type ContactCreatePayload = components["schemas"]["ContactIn"];
export type ContactUpdatePayload = components["schemas"]["ContactUpdateIn"];
export type CustomerTransactionSummary = components["schemas"]["CustomerTransactionSummaryOut"];
export type TermsAssessment = components["schemas"]["TermsAssessmentOut"];

export function fetchCustomers(query = "", includeArchived = false): Promise<CustomerListResponse> {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (includeArchived) params.set("include_archived", "true");
  const qs = params.toString();
  return api<CustomerListResponse>(`/customers${qs ? `?${qs}` : ""}`);
}

export function fetchCustomerDetail(customerId: string): Promise<CustomerDetail> {
  return api<CustomerDetail>(`/customers/${customerId}`);
}

export function createCustomer(payload: CustomerCreatePayload): Promise<CustomerListItem> {
  return api<CustomerListItem>("/customers", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateCustomer(
  customerId: string,
  payload: CustomerUpdatePayload,
): Promise<CustomerListItem> {
  return api<CustomerListItem>(`/customers/${customerId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function archiveCustomer(customerId: string): Promise<CustomerListItem> {
  return api<CustomerListItem>(`/customers/${customerId}/archive`, {
    method: "POST",
  });
}

export function restoreCustomer(customerId: string): Promise<CustomerListItem> {
  return api<CustomerListItem>(`/customers/${customerId}/restore`, {
    method: "POST",
  });
}

export function deleteCustomer(customerId: string): Promise<void> {
  return api<void>(`/customers/${customerId}`, {
    method: "DELETE",
  });
}

export function addCustomerContact(
  customerId: string,
  payload: ContactCreatePayload,
): Promise<ContactItem> {
  return api<ContactItem>(`/customers/${customerId}/contacts`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateCustomerContact(
  customerId: string,
  contactId: string,
  payload: ContactUpdatePayload,
): Promise<ContactItem> {
  return api<ContactItem>(`/customers/${customerId}/contacts/${contactId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteCustomerContact(customerId: string, contactId: string): Promise<void> {
  return api<void>(`/customers/${customerId}/contacts/${contactId}`, {
    method: "DELETE",
  });
}
